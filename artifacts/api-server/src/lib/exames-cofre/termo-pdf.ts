import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { TermoMontado } from "./termo";

export interface AssinaturaTermo {
  consentimentoId: number; nomeDigitado: string; nomeCadastro: string; cpf: string | null;
  quando: string; ip: string | null; dispositivo: string | null; hashTexto: string; codigo: string; clinica: string;
}

// PDF A4 da via assinada: texto integral do termo + quadro de assinatura digital. Fonte padrão (Latin-1).
export async function gerarTermoPdf(t: TermoMontado, a: AssinaturaTermo): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const reg = await pdf.embedFont(StandardFonts.TimesRoman);
  const neg = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const W = 595.28, H = 841.89, MX = 54, MT = 60, MB = 56, LARG = W - 2 * MX;
  const INK = rgb(0.08, 0.13, 0.22), GOLD = rgb(0.72, 0.55, 0.25), MUTED = rgb(0.4, 0.42, 0.48);
  const paginas: PDFPage[] = [];
  let page = pdf.addPage([W, H]); paginas.push(page);
  let y = H - MT;
  const nova = () => { page = pdf.addPage([W, H]); paginas.push(page); y = H - MT; };
  const quebrar = (txt: string, f: PDFFont, size: number, larg: number): string[] => {
    const linhas: string[] = []; let atual = "";
    for (const palavra of txt.split(/\s+/)) {
      const tent = atual ? `${atual} ${palavra}` : palavra;
      if (f.widthOfTextAtSize(tent, size) > larg && atual) { linhas.push(atual); atual = palavra; } else atual = tent;
    }
    if (atual) linhas.push(atual);
    return linhas;
  };
  const bloco = (txt: string, f: PDFFont, size: number, o?: { cor?: ReturnType<typeof rgb>; recuo?: number; depois?: number }) => {
    const lh = size * 1.32;
    for (const l of quebrar(txt, f, size, LARG - (o?.recuo ?? 0))) {
      if (y - lh < MB) nova();
      page.drawText(l, { x: MX + (o?.recuo ?? 0), y: y - size, size, font: f, color: o?.cor ?? INK });
      y -= lh;
    }
    y -= o?.depois ?? 0;
  };
  page.drawRectangle({ x: 0, y: H - 20, width: W, height: 20, color: INK });
  page.drawRectangle({ x: 0, y: H - 23, width: W, height: 3, color: GOLD });
  bloco("PAXCARE · PAXMED", neg, 9, { cor: GOLD, depois: 4 });
  bloco(t.titulo, neg, 13, { depois: 10 });
  for (const c of t.clausulas) {
    if (y - 40 < MB) nova();
    bloco(`CLÁUSULA ${c.numero} — ${c.titulo}`, neg, 10.5, { cor: INK, depois: 2 });
    for (const it of c.itens) bloco(it, reg, 10, { depois: 3 });
    y -= 4;
  }
  bloco(t.fecho, neg, 10.5, { depois: 12 });
  // Quadro de assinatura digital
  const linhasQuadro: Array<[string, string]> = [
    ["ASSINADO DIGITALMENTE POR", a.nomeDigitado.toUpperCase()],
    ["NOME NO CADASTRO", a.nomeCadastro.toUpperCase()],
    ["CPF", a.cpf ?? "—"],
    ["DATA E HORA (BRASÍLIA)", a.quando],
    ["ENDEREÇO DE REDE (IP)", a.ip ?? "—"],
    ["DISPOSITIVO", (a.dispositivo ?? "—").slice(0, 90)],
    ["CLÍNICA", a.clinica],
    ["REGISTRO Nº", String(a.consentimentoId)],
    ["CÓDIGO DE AUTENTICIDADE", a.codigo],
    ["HASH SHA-256 DO TEXTO", a.hashTexto.slice(0, 32) + "\n" + a.hashTexto.slice(32)],
  ];
  const altura = linhasQuadro.length * 15 + 40;
  if (y - altura < MB) nova();
  page.drawRectangle({ x: MX, y: y - altura, width: LARG, height: altura, borderColor: GOLD, borderWidth: 1, color: rgb(0.975, 0.965, 0.94) });
  page.drawText("ASSINATURA DIGITAL", { x: MX + 10, y: y - 18, size: 10, font: neg, color: INK });
  let yy = y - 34;
  for (const [k, v] of linhasQuadro) {
    page.drawText(k, { x: MX + 10, y: yy, size: 7.5, font: neg, color: MUTED });
    const partes = v.split("\n");
    page.drawText(partes[0], { x: MX + 150, y: yy, size: k.startsWith("HASH") || k.startsWith("CÓDIGO") ? 8 : 9, font: k.startsWith("HASH") || k.startsWith("CÓDIGO") ? mono : reg, color: INK });
    if (partes[1]) { yy -= 11; page.drawText(partes[1], { x: MX + 150, y: yy, size: 8, font: mono, color: INK }); }
    yy -= 15;
  }
  paginas.forEach((p, i) => p.drawText(`Termo nº ${a.consentimentoId} · página ${i + 1} de ${paginas.length} · código ${a.codigo}`, { x: MX, y: 30, size: 7.5, font: reg, color: MUTED }));
  pdf.setTitle(`Termo de envio ao cofre - registro ${a.consentimentoId}`);
  return Buffer.from(await pdf.save());
}
