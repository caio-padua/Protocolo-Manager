/**
 * NFS-e da Prefeitura de São Paulo — motor próprio, FASE 1: montar e assinar o RPS (Recibo Provisório de Serviços)
 * SEM enviar nada à prefeitura. Funções puras; o envio (ambiente de teste da prefeitura) é a fase seguinte e
 * só existe com a inscrição municipal (CCM) do prestador preenchida.
 * Layout conferido de memória com o manual da prefeitura (Web Service de Lotes): precisa ser validado
 * contra o ambiente de teste (TesteEnvioLoteRPS) antes de qualquer emissão real.
 */
import { createSign } from "node:crypto";
import forge from "node-forge";

export type RpsEntrada = {
  inscricaoPrestador: string;       // CCM, só dígitos (até 8)
  cnpjPrestador: string;            // 14 dígitos
  serie: string;                    // até 5 caracteres
  numero: number;                   // numeração própria do RPS
  dataEmissao: string;              // AAAA-MM-DD
  valorCentavos: number;
  codigoServico: string;            // código de serviço da prefeitura, 5 dígitos
  aliquota: number;                 // ex.: 0.02 (2%); no Simples, a do anexo aplicável
  issRetido: boolean;
  tomadorDocumento: string | null;  // CPF (11) ou CNPJ (14); null = sem documento
  tomadorNome: string;
  tomadorEmail: string | null;
  discriminacao: string;
  tributacao?: "T" | "I" | "F" | "A" | "B" | "M" | "N" | "X" | "V" | "P"; // T = tributado em São Paulo
};

const dig = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
export const ehMomentoTeste = true; // fase 1: nunca marca nota como real

/** Lista o que falta antes de poder assinar/enviar. Vazia = pronto. */
export function pendenciasRps(e: Partial<RpsEntrada>): string[] {
  const p: string[] = [];
  if (!dig(e.inscricaoPrestador)) p.push("Inscrição municipal (CCM) do prestador não preenchida.");
  if (dig(e.cnpjPrestador).length !== 14) p.push("CNPJ do prestador inválido.");
  if (!e.codigoServico || !/^\d{5}$/.test(e.codigoServico)) p.push("Código de serviço da prefeitura (5 dígitos) não definido.");
  if (!Number.isInteger(e.valorCentavos) || (e.valorCentavos ?? 0) <= 0) p.push("Valor inválido.");
  if (!e.discriminacao?.trim()) p.push("Discriminação (corpo da nota) vazia.");
  if (!e.tomadorNome?.trim()) p.push("Nome do tomador vazio.");
  const t = dig(e.tomadorDocumento);
  if (t && t.length !== 11 && t.length !== 14) p.push("Documento do tomador deve ter 11 (CPF) ou 14 (CNPJ) dígitos.");
  if (!e.dataEmissao || !/^\d{4}-\d{2}-\d{2}$/.test(e.dataEmissao)) p.push("Data de emissão inválida.");
  if (typeof e.aliquota !== "number" || !(e.aliquota >= 0 && e.aliquota <= 0.05)) p.push("Alíquota fora de 0% a 5%.");
  return p;
}

/** Texto de 86 caracteres que a prefeitura exige assinar (SHA-1 + RSA) em cada RPS. */
export function textoAssinaturaRps(e: RpsEntrada): string {
  const doc = dig(e.tomadorDocumento);
  const ind = doc.length === 11 ? "1" : doc.length === 14 ? "2" : "3";
  const s =
    dig(e.inscricaoPrestador).padStart(8, "0") +
    e.serie.slice(0, 5).padEnd(5, " ") +
    String(e.numero).padStart(12, "0") +
    e.dataEmissao.replace(/-/g, "") +
    (e.tributacao ?? "T") + "N" + (e.issRetido ? "S" : "N") +
    String(e.valorCentavos).padStart(15, "0") +
    "0".padStart(15, "0") +
    e.codigoServico +
    ind + doc.padStart(14, "0");
  if (s.length !== 86) throw new Error(`Texto de assinatura do RPS com ${s.length} caracteres; esperado 86.`);
  return s;
}

/** Assina o texto com a chave privada do e-CNPJ A1 (arquivo .pfx). Devolve base64. */
export function assinarRps(e: RpsEntrada, pfx: Buffer, senha: string): string {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString("binary")), senha);
  const bag = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0];
  if (!bag?.key) throw new Error("Chave privada não encontrada no certificado.");
  const pem = forge.pki.privateKeyToPem(bag.key as forge.pki.rsa.PrivateKey);
  return createSign("RSA-SHA1").update(textoAssinaturaRps(e), "latin1").sign(pem, "base64");
}

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const reais = (c: number) => (c / 100).toFixed(2);

/** XML do pedido de envio de um RPS (sem a assinatura XML do lote, que é feita no envio). */
export function xmlRpsFragmento(e: RpsEntrada, assinatura: string, xmlnsVazio = false): string {
  const doc = dig(e.tomadorDocumento);
  const tomador = doc
    ? `<CPFCNPJTomador>${doc.length === 11 ? `<CPF>${doc}</CPF>` : `<CNPJ>${doc}</CNPJ>`}</CPFCNPJTomador>`
    : "";
  return `  <RPS${xmlnsVazio ? ' xmlns=""' : ""}>
    <Assinatura>${assinatura}</Assinatura>
    <ChaveRPS><InscricaoPrestador>${dig(e.inscricaoPrestador)}</InscricaoPrestador><SerieRPS>${esc(e.serie)}</SerieRPS><NumeroRPS>${e.numero}</NumeroRPS></ChaveRPS>
    <TipoRPS>RPS</TipoRPS>
    <DataEmissao>${e.dataEmissao}</DataEmissao>
    <StatusRPS>N</StatusRPS>
    <TributacaoRPS>${e.tributacao ?? "T"}</TributacaoRPS>
    <ValorServicos>${reais(e.valorCentavos)}</ValorServicos>
    <ValorDeducoes>0.00</ValorDeducoes>
    <CodigoServico>${e.codigoServico}</CodigoServico>
    <AliquotaServicos>${e.aliquota.toFixed(4)}</AliquotaServicos>
    <ISSRetido>${e.issRetido ? "true" : "false"}</ISSRetido>
    ${tomador}
    <RazaoSocialTomador>${esc(e.tomadorNome)}</RazaoSocialTomador>
    ${e.tomadorEmail ? `<EmailTomador>${esc(e.tomadorEmail)}</EmailTomador>` : ""}
    <Discriminacao>${esc(e.discriminacao)}</Discriminacao>
  </RPS>
`;
}

/** XML do pedido de envio de um único RPS (prévia). */
export function xmlPedidoRps(e: RpsEntrada, assinatura: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<PedidoEnvioRPS xmlns="http://www.prefeitura.sp.gov.br/nfe">
  <Cabecalho Versao="1"><CPFCNPJRemetente><CNPJ>${dig(e.cnpjPrestador)}</CNPJ></CPFCNPJRemetente></Cabecalho>
${xmlRpsFragmento(e, assinatura)}
</PedidoEnvioRPS>
`;
}
