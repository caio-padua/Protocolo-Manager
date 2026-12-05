/** DANFSe (documento auxiliar) gerado a partir do XML autorizado da NFS-e Nacional: brasão do município à esquerda. */
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";
import { readFileSync } from "node:fs";
import path from "node:path";

const tag = (x: string, t: string) => new RegExp(`<${t}>([^<]*)</${t}>`).exec(x)?.[1]?.trim() ?? "";
const dec = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
const brl = (v: string) => `R$ ${Number(v || 0).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const cnpj = (d: string) => d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const cpf = (d: string) => d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
// Brasão e QR Code ocupam a mesma faixa: mesma margem superior e mesma margem inferior.
const CAB_H = 60, CAB_Y = 748;
const brasaoPath = () => [path.resolve(process.cwd(), "assets/brasao-sao-paulo.png"), path.resolve(process.cwd(), "artifacts/api-server/assets/brasao-sao-paulo.png")];

export function linkConsultaPublica(chave: string) { return `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`; }

export async function gerarDanfse(xml: string, chave: string): Promise<Buffer> {
  const emitX = /<emit>[\s\S]*?<\/emit>/.exec(xml)?.[0] ?? "", tomaX = /<toma>[\s\S]*?<\/toma>/.exec(xml)?.[0] ?? "";
  const emitDoc = tag(emitX, "CNPJ"), tomaDoc = tag(tomaX, "CNPJ") || tag(tomaX, "CPF");
  const dh = tag(xml, "dhProc"); const d = dh ? `${dh.slice(8, 10)}/${dh.slice(5, 7)}/${dh.slice(0, 4)} ${dh.slice(11, 19)}` : "";
  const producao = tag(xml, "tpAmb") === "1";
  const pdf = await PDFDocument.create(); const pg = pdf.addPage([595, 842]);
  const f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const azul = rgb(0.09, 0.16, 0.29), cinza = rgb(0.4, 0.45, 0.52);
  const t = (s: string, x: number, y: number, o: { b?: boolean; sz?: number; c?: ReturnType<typeof rgb> } = {}) => pg.drawText(s, { x, y, size: o.sz ?? 9, font: o.b ? b : f, color: o.c ?? rgb(0.1, 0.1, 0.1) });
  const linhas = (s: string, max: number) => { const out: string[] = []; let cur = ""; for (const w of s.split(/\s+/)) { if ((cur + " " + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; } if (cur) out.push(cur); return out; };
  // Cabeçalho: brasão à esquerda
  for (const p of brasaoPath()) { try { const img = await pdf.embedPng(readFileSync(p)); const w = (img.width / img.height) * CAB_H; pg.drawImage(img, { x: 40, y: CAB_Y, width: w, height: CAB_H }); break; } catch { /* tenta o próximo caminho */ } }
  t("DANFSe v1.0", 150, 790, { b: true, sz: 16, c: azul });
  t("Documento Auxiliar da Nota Fiscal de Serviço Eletrônica", 150, 774, { sz: 10, c: azul });
  t(`Prefeitura do Município de ${dec(tag(xml, "xLocEmi")) || "São Paulo"}`, 150, 760, { sz: 9, c: cinza });
  t(producao ? "AMBIENTE DE PRODUÇÃO" : "AMBIENTE DE HOMOLOGAÇÃO - SEM VALIDADE FISCAL", 150, 746, { b: true, sz: 8, c: producao ? rgb(0.05, 0.45, 0.2) : rgb(0.7, 0.1, 0.1) });
  const qr = await pdf.embedPng(Buffer.from((await QRCode.toDataURL(linkConsultaPublica(chave), { margin: 0, width: 220 })).split(",")[1], "base64"));
  pg.drawImage(qr, { x: 555 - CAB_H, y: CAB_Y, width: CAB_H, height: CAB_H });
  pg.drawLine({ start: { x: 40, y: 735 }, end: { x: 555, y: 735 }, thickness: 1, color: azul });
  let y = 718;
  const campo = (rot: string, val: string, x: number, yy: number) => { t(rot.toUpperCase(), x, yy, { b: true, sz: 7, c: cinza }); t(val, x, yy - 11, { sz: 9 }); };
  t("Chave de acesso", 40, y, { b: true, sz: 7, c: cinza }); t(chave, 40, y - 11, { sz: 9 }); y -= 34;
  campo("Número da NFS-e", tag(xml, "nNFSe"), 40, y); campo("Competência", `${tag(xml, "dCompet").slice(8, 10)}/${tag(xml, "dCompet").slice(5, 7)}/${tag(xml, "dCompet").slice(0, 4)}`, 180, y);
  campo("Emissão", d, 320, y); campo("Número da DPS", tag(xml, "nDPS"), 470, y); y -= 36;
  const secao = (s: string) => { pg.drawRectangle({ x: 40, y: y - 4, width: 515, height: 16, color: rgb(0.86, 0.9, 0.96) }); t(s.toUpperCase(), 46, y, { b: true, sz: 8, c: azul }); y -= 24; };
  secao("Prestador do serviço");
  campo("Nome / razão social", dec(tag(emitX, "xNome")), 40, y); campo("CNPJ", cnpj(emitDoc), 400, y); y -= 30;
  campo("Endereço", dec(`${tag(emitX, "xLgr")}, ${tag(emitX, "nro")} - ${tag(emitX, "xBairro")} - ${tag(emitX, "UF")}`), 40, y); campo("Telefone", tag(emitX, "fone"), 400, y); y -= 30;
  campo("E-mail", tag(emitX, "email").toLowerCase(), 40, y); campo("Simples Nacional", /<opSimpNac>3<\/opSimpNac>/.test(xml) ? "Optante - ME/EPP" : "Não optante", 400, y); y -= 36;
  secao("Tomador do serviço");
  campo("Nome / razão social", dec(tag(tomaX, "xNome")), 40, y); campo(tomaDoc.length === 14 ? "CNPJ" : "CPF", tomaDoc.length === 14 ? cnpj(tomaDoc) : cpf(tomaDoc), 400, y); y -= 36;
  secao("Serviço prestado");
  campo("Código de tributação nacional", `${tag(xml, "cTribNac")} - ${dec(tag(xml, "xTribNac"))}`, 40, y); campo("Local da prestação", dec(tag(xml, "xLocPrestacao")), 400, y); y -= 30;
  t("DESCRIÇÃO DO SERVIÇO", 40, y, { b: true, sz: 7, c: cinza }); y -= 12;
  for (const l of linhas(dec(tag(xml, "xDescServ")), 100)) { t(l, 40, y); y -= 12; } y -= 14;
  secao("Valores");
  campo("Valor do serviço", brl(tag(xml, "vServ")), 40, y); campo("Valor líquido", brl(tag(xml, "vLiq")), 220, y); campo("ISS retido", "Não", 400, y); y -= 44;
  pg.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.5, color: cinza }); y -= 14;
  t("Consulte a autenticidade desta nota pelo QR Code ou em:", 40, y, { sz: 8, c: cinza }); y -= 11;
  t(linkConsultaPublica(chave), 40, y, { sz: 7.5, c: azul }); y -= 14;
  t("Documento gerado pela PaxMed a partir do XML autorizado pela Sefin Nacional. A versão oficial está no portal nacional da NFS-e.", 40, y, { sz: 7, c: cinza });
  return Buffer.from(await pdf.save());
}
