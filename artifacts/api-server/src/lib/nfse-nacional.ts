/**
 * NFS-e Padrão Nacional (Sefin Nacional): motor próprio, paralelo ao motor da Prefeitura de São Paulo.
 * Monta a DPS (Declaração de Prestação de Serviço), assina em XML (e-CNPJ A1), envia por TLS com certificado
 * do cliente e devolve a nota (chave de acesso + XML). Ambiente "homologacao" = produção restrita (sem validade fiscal).
 */
import https from "node:https";
import { gzipSync, gunzipSync } from "node:zlib";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

export type AmbienteNfse = "homologacao" | "producao";
const HOSTS: Record<AmbienteNfse, { sefin: string; adn: string }> = {
  homologacao: { sefin: "sefin.producaorestrita.nfse.gov.br", adn: "adn.producaorestrita.nfse.gov.br" },
  producao: { sefin: "sefin.nfse.gov.br", adn: "adn.nfse.gov.br" },
};
const NS = "http://www.sped.fazenda.gov.br/nfse";
const dig = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface DpsEntrada {
  cnpjPrestador: string; inscricaoMunicipal?: string; codigoMunicipioIbge: string; // emissão e prestação (ex.: 3550308)
  opSimpNac: 1 | 2 | 3; regApTribSN?: 1 | 2 | 3; // 1 não optante, 2 MEI, 3 ME/EPP
  serie: string; numero: number; dataCompetencia: string; // AAAA-MM-DD
  valorCentavos: number; codigoTribNacional: string; // 6 dígitos (ex.: 040101)
  codigoTribMunicipal?: string; descricao: string;
  tomadorDocumento: string; tomadorNome: string; tomadorEmail?: string | null;
  aliquotaIssPercentual?: number; percTotalTribSN?: number; ambiente: AmbienteNfse; agora: Date;
}

export function idDps(e: DpsEntrada): string {
  return `DPS${e.codigoMunicipioIbge}2${dig(e.cnpjPrestador)}${e.serie.replace(/\D/g, "").padStart(5, "0")}${String(e.numero).padStart(15, "0")}`;
}

function dhEmi(d: Date): string {
  const b = new Date(d.getTime() - 3 * 3600 * 1000 - 120000).toISOString().slice(0, 19);
  return `${b}-03:00`;
}

export function montarDps(e: DpsEntrada): string {
  const doc = dig(e.tomadorDocumento);
  const tomaDoc = doc.length === 14 ? `<CNPJ>${doc}</CNPJ>` : `<CPF>${doc}</CPF>`;
  const reg = `<regTrib><opSimpNac>${e.opSimpNac}</opSimpNac>${e.opSimpNac === 3 ? `<regApTribSN>${e.regApTribSN ?? 1}</regApTribSN>` : ""}<regEspTrib>0</regEspTrib></regTrib>`;
  const aliq = e.opSimpNac !== 3 && e.aliquotaIssPercentual != null ? `<pAliq>${e.aliquotaIssPercentual.toFixed(2)}</pAliq>` : "";
  const totTrib = e.opSimpNac === 3 ? `<totTrib><pTotTribSN>${(e.percTotalTribSN ?? 0).toFixed(2)}</pTotTribSN></totTrib>` : `<totTrib><indTotTrib>0</indTotTrib></totTrib>`;
  return `<DPS xmlns="${NS}" versao="1.00"><infDPS Id="${idDps(e)}"><tpAmb>${e.ambiente === "producao" ? 1 : 2}</tpAmb><dhEmi>${dhEmi(e.agora)}</dhEmi><verAplic>PaxMed1.0</verAplic><serie>${Number(e.serie.replace(/\D/g, "") || 1)}</serie><nDPS>${e.numero}</nDPS><dCompet>${e.dataCompetencia}</dCompet><tpEmit>1</tpEmit>${e.ambiente === "homologacao" ? "<finNFSe>0</finNFSe>" : ""}<cLocEmi>${e.codigoMunicipioIbge}</cLocEmi>`
    + `<prest><CNPJ>${dig(e.cnpjPrestador)}</CNPJ>${e.inscricaoMunicipal ? `<IM>${dig(e.inscricaoMunicipal)}</IM>` : ""}${reg}</prest>`
    + `<toma>${tomaDoc}<xNome>${esc(e.tomadorNome)}</xNome>${e.tomadorEmail ? `<email>${esc(e.tomadorEmail)}</email>` : ""}</toma>${e.ambiente === "homologacao" ? "<indDest>0</indDest>" : ""}`
    + `<serv><locPrest><cLocPrestacao>${e.codigoMunicipioIbge}</cLocPrestacao></locPrest><cServ><cTribNac>${e.codigoTribNacional}</cTribNac>${e.codigoTribMunicipal ? `<cTribMun>${e.codigoTribMunicipal}</cTribMun>` : ""}<xDescServ>${esc(e.descricao)}</xDescServ></cServ></serv>`
    + `<valores><vServPrest><vServ>${(e.valorCentavos / 100).toFixed(2)}</vServ></vServPrest><trib><tribMun><tribISSQN>1</tribISSQN>${aliq}<tpRetISSQN>1</tpRetISSQN></tribMun>${totTrib}</trib></valores>`
    + `</infDPS></DPS>`;
}

function chaveECert(pfx: Buffer, senha: string) {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString("binary")), senha);
  const key = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0]?.key;
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert).filter(Boolean) as forge.pki.Certificate[];
  const folha = certs.find((c) => !((c.getExtension("basicConstraints") as { cA?: boolean } | null)?.cA)) ?? certs[0];
  if (!key || !folha) throw new Error("Certificado sem chave privada ou sem certificado do titular.");
  return { keyPem: forge.pki.privateKeyToPem(key as forge.pki.rsa.PrivateKey), certB64: forge.pki.certificateToPem(folha).replace(/-----[^-]+-----|\s/g, "") };
}

export function assinarDps(xml: string, id: string, pfx: Buffer, senha: string, sha: "sha1" | "sha256" = "sha256"): string {
  const { keyPem, certB64 } = chaveECert(pfx, senha);
  const sig = new SignedXml({
    privateKey: keyPem, publicCert: certB64,
    signatureAlgorithm: sha === "sha1" ? "http://www.w3.org/2000/09/xmldsig#rsa-sha1" : "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    getKeyInfoContent: () => `<X509Data><X509Certificate>${certB64}</X509Certificate></X509Data>`,
  });
  sig.addReference({
    xpath: `//*[@Id='${id}']`, uri: `#${id}`,
    transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/TR/2001/REC-xml-c14n-20010315"],
    digestAlgorithm: sha === "sha1" ? "http://www.w3.org/2000/09/xmldsig#sha1" : "http://www.w3.org/2001/04/xmlenc#sha256",
  });
  sig.computeSignature(xml, { location: { reference: "/*", action: "append" } });
  return sig.getSignedXml();
}

export interface RespostaNacional { httpStatus: number | null; json: any; bruto: string; erroRede?: string }

function chamar(amb: AmbienteNfse, metodo: "POST" | "GET", host: "sefin" | "adn", path: string, corpo: unknown, pfx: Buffer, senha: string): Promise<RespostaNacional> {
  const dados = corpo === undefined ? undefined : JSON.stringify(corpo);
  return new Promise((resolve) => {
    const req = https.request({
      host: HOSTS[amb][host], path, method: metodo, pfx, passphrase: senha, timeout: 30000,
      headers: { Accept: "application/json", ...(dados ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(dados) } : {}) },
    }, (res) => {
      const p: Buffer[] = []; res.on("data", (c) => p.push(c));
      res.on("end", () => { const bruto = Buffer.concat(p).toString("utf8"); let json: any = null; try { json = JSON.parse(bruto); } catch { /* não é JSON */ } resolve({ httpStatus: res.statusCode ?? null, json, bruto: bruto.slice(0, 4000) }); });
    });
    req.on("timeout", () => req.destroy(new Error("O serviço nacional não respondeu a tempo.")));
    req.on("error", (e) => resolve({ httpStatus: null, json: null, bruto: "", erroRede: e.message }));
    if (dados) req.write(dados); req.end();
  });
}

export async function garantirTabelaNacional(): Promise<void> {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS nfse_nacional_emissoes (
    id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, client_id INTEGER, ambiente TEXT NOT NULL, serie TEXT NOT NULL, n_dps INTEGER NOT NULL,
    valor_centavos INTEGER NOT NULL, status TEXT NOT NULL, chave_acesso TEXT, numero_nfse TEXT, xml_nfse TEXT, resposta JSONB,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (empresa_id, ambiente, serie, n_dps))`);
}

export async function proximoNumero(empresaId: number, ambiente: AmbienteNfse, serie: string): Promise<number> {
  await garantirTabelaNacional();
  const r = await db.execute(sql`SELECT COALESCE(MAX(n_dps),0)+1 AS n FROM nfse_nacional_emissoes WHERE empresa_id=${empresaId} AND ambiente=${ambiente} AND serie=${serie}`);
  return Number((r.rows[0] as { n: number }).n);
}

export async function emitirNacional(e: DpsEntrada, empresaId: number, clientId: number | null, pfx: Buffer, senha: string, sha: "sha1" | "sha256" = "sha256") {
  await garantirTabelaNacional();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>` + assinarDps(montarDps(e), idDps(e), pfx, senha, sha);
  const r = await chamar(e.ambiente, "POST", "sefin", "/SefinNacional/nfse", { dpsXmlGZipB64: gzipSync(Buffer.from(xml, "utf8")).toString("base64") }, pfx, senha);
  const ok = r.httpStatus === 201 || r.httpStatus === 200;
  const chave: string | null = r.json?.chaveAcesso ?? null;
  let xmlNfse: string | null = null;
  if (ok && r.json?.nfseXmlGZipB64) { try { xmlNfse = gunzipSync(Buffer.from(r.json.nfseXmlGZipB64, "base64")).toString("utf8"); } catch { /* mantém só a chave */ } }
  const numero = xmlNfse ? /<nNFSe>(\d+)<\/nNFSe>/.exec(xmlNfse)?.[1] ?? null : null;
  await db.execute(sql`INSERT INTO nfse_nacional_emissoes (empresa_id,client_id,ambiente,serie,n_dps,valor_centavos,status,chave_acesso,numero_nfse,xml_nfse,resposta)
    VALUES (${empresaId},${clientId},${e.ambiente},${e.serie},${e.numero},${e.valorCentavos},${ok ? "emitida" : "recusada"},${chave},${numero},${xmlNfse},${JSON.stringify(r.json ?? { bruto: r.bruto, erroRede: r.erroRede })}::jsonb)
    ON CONFLICT (empresa_id,ambiente,serie,n_dps) DO NOTHING`);
  return { ok, httpStatus: r.httpStatus, chave, numero, xmlNfse, resposta: r.json ?? r.bruto, erroRede: r.erroRede, xmlEnviado: xml };
}

/** DANFSe (PDF da nota) a partir da chave de acesso. */
export async function baixarDanfse(amb: AmbienteNfse, chave: string, pfx: Buffer, senha: string) {
  return chamar(amb, "GET", "adn", `/danfse/${chave}`, undefined, pfx, senha);
}
