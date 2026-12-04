/**
 * Cópia ilustrativa da NFS-e de São Paulo em PDF (layout inspirado na nota oficial), com o CARIMBO ao final
 * do corpo da nota. É uma PRÉVIA/cópia da clínica: não substitui o PDF oficial emitido pela prefeitura.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export type DadosNotaPdf = {
  prestador: { nome: string; cnpj: string; ccm: string; endereco: string; municipio: string; email: string };
  tomador: { nome: string; documento: string; email: string };
  numero: string; emissao: string; codigoVerificacao: string;
  codigoServico: string; descricaoServico: string; valorCentavos: number; aliquota: number;
  discriminacao: string; simulacao: boolean;
};

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const limpa = (t: string) => t.replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF]/g, "?");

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
  const page: PDFPage = pdf.addPage([595.28, 841.89]);
  const f = await pdf.embedFont(StandardFonts.Helvetica);
  const b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 36, W = 595.28 - 2 * M;
  const cinza = rgb(0.93, 0.93, 0.93), linha = rgb(0.2, 0.2, 0.2);
  let y = 841.89 - M;

  const txt = (t: string, x: number, yy: number, s = 9, bold = false) => page.drawText(limpa(t), { x, y: yy, size: s, font: bold ? b : f, color: rgb(0, 0, 0) });
  const caixa = (yTopo: number, h: number, titulo?: string) => {
    page.drawRectangle({ x: M, y: yTopo - h, width: W, height: h, borderColor: linha, borderWidth: 0.7 });
    if (titulo) { page.drawRectangle({ x: M, y: yTopo - 14, width: W, height: 14, color: cinza, borderColor: linha, borderWidth: 0.7 }); txt(titulo, M + 6, yTopo - 10.5, 8, true); }
  };

  // Cabeçalho
  caixa(y, 62);
  txt("PREFEITURA DO MUNICIPIO DE SAO PAULO", M + 90, y - 18, 11, true);
  txt("SECRETARIA MUNICIPAL DA FAZENDA", M + 90, y - 32, 9);
  txt("NOTA FISCAL DE SERVICOS ELETRONICA - NFS-e", M + 90, y - 48, 10, true);
  page.drawRectangle({ x: M + 12, y: y - 52, width: 62, height: 42, borderColor: linha, borderWidth: 0.7 });
  txt("SP", M + 33, y - 38, 16, true);
  const xr = M + W - 150;
  txt("Numero da Nota", xr, y - 14, 7); txt(d.numero, xr, y - 25, 10, true);
  txt("Emissao", xr, y - 37, 7); txt(d.emissao, xr, y - 47, 9, true);
  txt("Cod. verificacao", xr, y - 56, 6.5); txt(d.codigoVerificacao, xr + 62, y - 56, 7, true);
  y -= 62;

  // Prestador
  caixa(y, 84, "PRESTADOR DE SERVICOS"); 
  txt(d.prestador.nome, M + 6, y - 28, 9, true);
  txt(`CPF/CNPJ: ${d.prestador.cnpj}     Inscricao Municipal: ${d.prestador.ccm}`, M + 6, y - 41);
  txt(`Endereco: ${d.prestador.endereco}`, M + 6, y - 54);
  txt(`Municipio: ${d.prestador.municipio}     E-mail: ${d.prestador.email}`, M + 6, y - 67);
  y -= 84;

  // Tomador
  caixa(y, 58, "TOMADOR DE SERVICOS");
  txt(d.tomador.nome, M + 6, y - 28, 9, true);
  txt(`CPF/CNPJ: ${d.tomador.documento || "nao informado"}`, M + 6, y - 41);
  txt(`E-mail: ${d.tomador.email || "nao informado"}`, M + 6, y - 53);
  y -= 58;

  // Discriminação (com carimbo no fim)
  const corpoTop = y;
  const corpoH = 330;
  caixa(corpoTop, corpoH, "DISCRIMINACAO DOS SERVICOS");
  const linhas = quebra(d.discriminacao, f, 9, W - 14);
  let ty = corpoTop - 28;
  const limite = carimbo ? corpoTop - corpoH + 100 : corpoTop - corpoH + 10;
  for (const l of linhas) { if (ty < limite) { txt("(texto continua...)", M + 6, ty, 8); break; } txt(l, M + 6, ty); ty -= 11.5; }
  if (carimbo) {
    const img = await pdf.embedPng(carimbo);
    const escala = Math.min(150 / img.width, 80 / img.height);
    const w = img.width * escala, h = img.height * escala;
    page.drawImage(img, { x: M + 10, y: corpoTop - corpoH + 10, width: w, height: h });
  }
  y -= corpoH;

  // Valores
  caixa(y, 24); txt("VALOR TOTAL DO SERVICO", M + 6, y - 15, 9, true); txt(`R$ ${brl(d.valorCentavos)}`, M + W - 90, y - 15, 11, true);
  y -= 24;
  caixa(y, 54, "TRIBUTOS");
  const iss = Math.round(d.valorCentavos * d.aliquota);
  txt(`Codigo do servico: ${d.codigoServico} - ${d.descricaoServico}`, M + 6, y - 28);
  txt(`Base de calculo: R$ ${brl(d.valorCentavos)}    Aliquota: ${(d.aliquota * 100).toFixed(2).replace(".", ",")}%    Valor do ISS: R$ ${brl(iss)}`, M + 6, y - 41);
  y -= 54;

  if (d.simulacao) {
    page.drawText("SIMULACAO - SEM VALOR FISCAL", { x: 130, y: 300, size: 26, font: b, color: rgb(0.85, 0.2, 0.2), opacity: 0.18, rotate: { type: "degrees" as never, angle: 28 } as never });
  }
  txt("Copia ilustrativa gerada pelo PaxMed. O documento fiscal valido e o emitido pela Prefeitura de Sao Paulo.", M, 30, 7);
  return Buffer.from(await pdf.save());
}
