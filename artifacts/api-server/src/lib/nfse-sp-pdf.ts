/**
 * Cópia da NFS-e de São Paulo em PDF, reproduzindo o layout do modelo oficial da prefeitura (cabeçalho com brasão,
 * Prestador, Tomador, Intermediário, Discriminação, Valor total, tributos, Outras informações), com o CARIMBO ao
 * final do corpo da nota. É uma cópia/prévia da clínica: não substitui o PDF oficial emitido pela prefeitura.
 * Coordenadas em "unidades do modelo" (largura 668), convertidas para a página A4.
 */
import fs from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont } from "pdf-lib";

export type DadosNotaPdf = {
  prestador: { nome: string; cnpj: string; ccm: string; endereco: string; municipio: string; email: string };
  tomador: { nome: string; documento: string; email: string; endereco?: string };
  numero: string; emissao: string; hora?: string; codigoVerificacao: string;
  codigoServico: string; descricaoServico: string; valorCentavos: number; aliquota: number;
  discriminacao: string; simulacao: boolean;
};

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const limpa = (t: string) => t.replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF]/g, "?");

function lerAsset(nome: string): Buffer | null {
  for (const base of [path.join(__dirname, "assets"), path.join(__dirname, "../assets"), path.join(__dirname, "../../assets")]) {
    try { return fs.readFileSync(path.join(base, nome)); } catch { /* tenta o próximo */ }
  }
  return null;
}

function quebra(texto: string, font: PDFFont, size: number, largura: number): string[] {
  const linhas: string[] = [];
  for (const par of limpa(texto).split(/\r?\n/)) {
    let atual = "";
    for (const palavra of par.split(/\s+/)) {
      const t = atual ? `${atual} ${palavra}` : palavra;
      if (font.widthOfTextAtSize(t, size) > largura && atual) { linhas.push(atual); atual = palavra; } else atual = t;
    }
    linhas.push(atual);
  }
  return linhas;
}

export async function gerarPdfNota(d: DadosNotaPdf, carimbo: Buffer | null): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("NFS-e - cópia ilustrativa");
  const PW = 595.28, PH = 841.89, MX = 20, MT = 22;
  const page = pdf.addPage([PW, PH]);
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const S = (PW - 2 * MX) / 664;          // escala do modelo
  const X = (x: number) => MX + (x - 2) * S;
  const Y = (y: number) => PH - MT - y * S;
  const preto = rgb(0, 0, 0);

  const linha = (x1: number, y1: number, x2: number, y2: number, w = 1) =>
    page.drawLine({ start: { x: X(x1), y: Y(y1) }, end: { x: X(x2), y: Y(y2) }, thickness: w * S * 1.1, color: preto });
  const t = (txt: string, x: number, y: number, size: number, bold = false) =>
    page.drawText(limpa(txt), { x: X(x), y: Y(y), size: size * S, font: bold ? b : f, color: preto });
  const tc = (txt: string, x1: number, x2: number, y: number, size: number, bold = false) => {
    const w = (bold ? b : f).widthOfTextAtSize(limpa(txt), size * S) / S;
    t(txt, x1 + (x2 - x1 - w) / 2, y, size, bold);
  };
  const tr = (txt: string, xDir: number, y: number, size: number, bold = false) => {
    const w = (bold ? b : f).widthOfTextAtSize(limpa(txt), size * S) / S;
    t(txt, xDir - w, y, size, bold);
  };

  const L = 2, R = 666;
  let y = 0;

  // Marca d'água diagonal
  if (d.simulacao) {
    page.drawText("SIMULAÇÃO", { x: X(120), y: Y(780), size: 120 * S, font: b, color: rgb(0.8, 0.8, 0.8), opacity: 0.35, rotate: degrees(52) });
  }

  // 1. Cabeçalho
  const hH = 98;
  page.drawRectangle({ x: X(L), y: Y(y + hH), width: (R - L) * S, height: hH * S, borderColor: preto, borderWidth: 1.2 * S });
  const brasao = lerAsset("brasao-sp.png");
  if (brasao) { const img = await pdf.embedPng(brasao); page.drawImage(img, { x: X(14), y: Y(y + 90), width: 56 * S, height: 71 * S }); }
  tc("PREFEITURA DO MUNICÍPIO DE SÃO PAULO", 70, 530, y + 30, 19, true);
  tc("SECRETARIA MUNICIPAL DA FAZENDA", 70, 530, y + 54, 13, true);
  tc("NOTA FISCAL ELETRÔNICA DE SERVIÇOS - NFS-e", 70, 530, y + 82, 16, true);
  linha(530, y, 530, y + hH);
  linha(530, y + 33, R, y + 33, 0.8); linha(530, y + 66, R, y + 66, 0.8);
  t("Número da Nota", 535, y + 11, 9.5); tc(d.numero, 530, R, y + 28, 14, true);
  t("Data e Hora de Emissão", 535, y + 44, 9.5); tc(`${d.emissao}${d.hora ? " " + d.hora : ""}`, 530, R, y + 60, 12, true);
  t("Código de Verificação", 535, y + 77, 9.5); tc(d.codigoVerificacao, 530, R, y + 93, 12, true);
  y += hH;

  const secao = (titulo: string, h: number) => {
    page.drawRectangle({ x: X(L), y: Y(y + h), width: (R - L) * S, height: h * S, borderColor: preto, borderWidth: 1.2 * S });
    tc(titulo, L, R, y + 21, 14, true);
  };
  const rot = (rotulo: string, valor: string, x: number, yy: number, bold = true) => {
    t(rotulo, x, yy, 11);
    const w = f.widthOfTextAtSize(limpa(rotulo + " "), 11 * S) / S;
    t(valor, x + w, yy, 11, bold);
  };

  // 2. Prestador
  secao("PRESTADOR DE SERVIÇOS", 118);
  rot("CPF/CNPJ:", d.prestador.cnpj, 100, y + 44); rot("Inscrição Municipal:", d.prestador.ccm, 440, y + 44);
  rot("Nome/Razão Social:", d.prestador.nome, 100, y + 64);
  rot("Endereço:", d.prestador.endereco, 100, y + 84);
  rot("Município:", d.prestador.municipio, 100, y + 104); rot("E-mail:", d.prestador.email, 280, y + 104);
  y += 118;

  // 3. Tomador
  secao("TOMADOR DE SERVIÇOS", 112);
  rot("Nome/Razão Social:", d.tomador.nome, 10, y + 44);
  rot("CPF/CNPJ:", d.tomador.documento || "----", 10, y + 64); rot("Inscrição Municipal:", "----", 400, y + 64, false);
  rot("Endereço:", d.tomador.endereco || "", 10, y + 84);
  rot("Município:", "", 10, y + 104); rot("E-mail:", d.tomador.email || "", 280, y + 104);
  y += 112;

  // 4. Intermediário
  secao("INTERMEDIÁRIO DE SERVIÇOS", 46);
  rot("CPF/CNPJ:", "----", 10, y + 38, false); rot("Nome/Razão Social:", "----", 170, y + 38, false);
  y += 46;

  // 5. Discriminação (carimbo ao final)
  const dH = 300;
  page.drawRectangle({ x: X(L), y: Y(y + dH), width: (R - L) * S, height: dH * S, borderColor: preto, borderWidth: 1.2 * S });
  tc("DISCRIMINAÇÃO DOS SERVIÇOS", L, R, y + 21, 14, true);
  const linhas = quebra(d.discriminacao, f, 11 * S, (R - L - 20) * S);
  let ty = y + 46;
  const limite = y + dH - (carimbo ? 105 : 12);
  for (const l of linhas) {
    if (ty > limite) { t("(texto continua...)", 10, ty, 11); break; }
    t(l, 10, ty, 11); ty += 15;
  }
  if (carimbo) {
    const img = await pdf.embedPng(carimbo);
    const esc = Math.min(210 / img.width, 95 / img.height);
    page.drawImage(img, { x: X(14), y: Y(y + dH - 8), width: img.width * esc * 0.9, height: img.height * esc * 0.9 });
  }
  y += dH;

  // 6. Valor total
  page.drawRectangle({ x: X(L), y: Y(y + 28), width: (R - L) * S, height: 28 * S, borderColor: preto, borderWidth: 1.2 * S });
  tc(`VALOR TOTAL DA NOTA = R$ ${brl(d.valorCentavos)}`, L, R, y + 20, 15, true);
  y += 28;

  // 7. Tributos federais
  const celulas = (rotulos: string[], valores: string[], h: number, wBold = true) => {
    const w = (R - L) / rotulos.length;
    page.drawRectangle({ x: X(L), y: Y(y + h), width: (R - L) * S, height: h * S, borderColor: preto, borderWidth: 1 * S });
    rotulos.forEach((r, i) => {
      const x1 = L + i * w, x2 = x1 + w;
      if (i > 0) linha(x1, y, x1, y + h, 0.8);
      tc(r, x1, x2, y + 13, rotulos.length === 5 && r.length > 24 ? 8.5 : 10);
      tc(valores[i], x1, x2, y + h - 6, 11, wBold);
    });
    y += h;
  };
  celulas(["INSS (R$)", "IRRF (R$)", "CSLL (R$)", "COFINS (R$)", "PIS/PASEP (R$)"], ["-", "-", "-", "-", "-"], 38);

  // 8. Código do serviço
  page.drawRectangle({ x: X(L), y: Y(y + 40), width: (R - L) * S, height: 40 * S, borderColor: preto, borderWidth: 1 * S });
  t("Código do Serviço", 6, y + 12, 9.5);
  t(`${d.codigoServico} - ${d.descricaoServico}`, 6, y + 30, 11, true);
  y += 40;

  // 9. Deduções, base, alíquota, ISS, crédito
  const iss = Math.round(d.valorCentavos * d.aliquota);
  celulas(["Valor Total das Deduções (R$)", "Base de Cálculo (R$)", "Alíquota (%)", "Valor do ISS (R$)", "Crédito (R$)"],
    ["0,00", brl(d.valorCentavos), (d.aliquota * 100).toFixed(2).replace(".", ",") + "%", brl(iss), "0,00"], 40);

  // 10. Município da prestação etc.
  celulas(["Município da Prestação do Serviço", "Número Inscrição da Obra", "Valor Aproximado dos Tributos / Fonte"], ["São Paulo", "-", "-"], 38, false);

  // 11. Outras informações
  secao("OUTRAS INFORMAÇÕES", 84);
  const info = "(1) Esta NFS-e foi emitida com respaldo na Lei nº 14.097/2005; (2) O crédito gerado estará disponível somente após o recolhimento do ISS desta NFS-e; (3) Data de vencimento do ISS desta NFS-e: dia 10 do mês seguinte.";
  let iy = y + 40;
  for (const l of quebra(info, f, 10.5 * S, (R - L - 16) * S)) { t(l, 8, iy, 10.5); iy += 14; }
  y += 84;

  page.drawText(limpa(d.simulacao ? "Cópia ilustrativa gerada pelo PaxMed, sem valor fiscal. O documento válido é o emitido pela Prefeitura de São Paulo." : "Cópia gerada pelo PaxMed."), { x: MX, y: 10, size: 7, font: f, color: rgb(0.3, 0.3, 0.3) });
  return Buffer.from(await pdf.save());
}
