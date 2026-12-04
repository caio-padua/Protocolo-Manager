/**
 * NFS-e São Paulo, fase 2: envio do lote ao AMBIENTE DE TESTE da prefeitura (TesteEnvioLoteRPS).
 * Este arquivo NÃO tem caminho para emissão real: só a operação de teste existe.
 */
import https from "node:https";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";
import { xmlRpsFragmento, type RpsEntrada } from "./nfse-sp";

const dig = (v: string) => v.replace(/\D/g, "");
const NS = "http://www.prefeitura.sp.gov.br/nfe";

function chaveECertPem(pfx: Buffer, senha: string): { keyPem: string; certPem: string; certB64: string } {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString("binary")), senha);
  const key = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0]?.key;
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert).filter(Boolean) as forge.pki.Certificate[];
  const folha = certs.find((c) => !((c.getExtension("basicConstraints") as { cA?: boolean } | null)?.cA)) ?? certs[0];
  if (!key || !folha) throw new Error("Certificado sem chave privada ou sem certificado do titular.");
  const certPem = forge.pki.certificateToPem(folha);
  return { keyPem: forge.pki.privateKeyToPem(key as forge.pki.rsa.PrivateKey), certPem, certB64: certPem.replace(/-----[^-]+-----|\s/g, "") };
}

/** Lote com um RPS, assinado em XML (RSA-SHA1, assinatura envelopada do documento inteiro). */
export function loteAssinado(rps: RpsEntrada, assinaturaRps: string, pfx: Buffer, senha: string): string {
  const { keyPem, certB64 } = chaveECertPem(pfx, senha);
  const total = (rps.valorCentavos / 100).toFixed(2);
  const xml = `<?xml version="1.0" encoding="UTF-8"?><PedidoEnvioLoteRPS xmlns="${NS}"><Cabecalho Versao="1" xmlns=""><CPFCNPJRemetente><CNPJ>${dig(rps.cnpjPrestador)}</CNPJ></CPFCNPJRemetente><transacao>true</transacao><dtInicio>${rps.dataEmissao}</dtInicio><dtFim>${rps.dataEmissao}</dtFim><QtdRPS>1</QtdRPS><ValorTotalServicos>${total}</ValorTotalServicos><ValorTotalDeducoes>0.00</ValorTotalDeducoes></Cabecalho>${xmlRpsFragmento(rps, assinaturaRps, true).replace(/\n\s*/g, "")}</PedidoEnvioLoteRPS>`;
  const sig = new SignedXml({
    privateKey: keyPem,
    publicCert: certB64,
    signatureAlgorithm: "http://www.w3.org/2000/09/xmldsig#rsa-sha1",
    canonicalizationAlgorithm: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    getKeyInfoContent: () => `<X509Data><X509Certificate>${certB64}</X509Certificate></X509Data>`,
  });
  sig.addReference({
    xpath: "/*",
    uri: "",
    isEmptyUri: true,
    transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/TR/2001/REC-xml-c14n-20010315"],
    digestAlgorithm: "http://www.w3.org/2000/09/xmldsig#sha1",
  });
  sig.computeSignature(xml, { location: { reference: "/*", action: "append" } });
  return sig.getSignedXml();
}

function envelope(mensagem: string): string {
  const esc = mensagem.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"><soap:Body><TesteEnvioLoteRPSRequest xmlns="${NS}"><VersaoSchema>1</VersaoSchema><MensagemXML>${esc}</MensagemXML></TesteEnvioLoteRPSRequest></soap:Body></soap:Envelope>`;
}

export type RespostaTestePrefeitura = { httpStatus: number | null; corpo: string; erroRede?: string };

/** Envia ao método de TESTE da prefeitura, autenticando com o e-CNPJ (TLS com certificado do cliente). */
export function testarLote(loteXml: string, pfx: Buffer, senha: string, timeoutMs = 25000): Promise<RespostaTestePrefeitura> {
  const corpo = envelope(loteXml);
  return new Promise((resolve) => {
    const req = https.request({
      host: "nfe.prefeitura.sp.gov.br", path: "/ws/lotenfe.asmx", method: "POST", pfx, passphrase: senha, timeout: timeoutMs,
      headers: { "Content-Type": "text/xml; charset=utf-8", "Content-Length": Buffer.byteLength(corpo), SOAPAction: `"${NS}/ws/testeenvio"` },
    }, (res) => {
      const partes: Buffer[] = [];
      res.on("data", (c) => partes.push(c));
      res.on("end", () => resolve({ httpStatus: res.statusCode ?? null, corpo: Buffer.concat(partes).toString("utf8").slice(0, 6000) }));
    });
    req.on("timeout", () => { req.destroy(new Error("A prefeitura não respondeu a tempo.")); });
    req.on("error", (e) => resolve({ httpStatus: null, corpo: "", erroRede: e.message }));
    req.write(corpo); req.end();
  });
}
