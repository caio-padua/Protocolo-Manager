/**
 * PAX MEMBER — PDF do termo vigente para leitura e download (texto genérico, sem dado de pessoa).
 * Fonte única: CLAUSULAS (termo.ts). Convenção "## " = seção, "!! " = destaque.
 */
import PDFDocument from "pdfkit";
import { CLAUSULAS, TERMO_TITULO, TERMO_VERSAO, DECLARACAO, anexoMarcas, type EmpresaTermo } from "./termo";
import { INSTITUTOS_IDS } from "./catalogo";
import { carregarEmpresa } from "./servico";

const NAVY = "#1B2A41", OURO = "#8A6D3B";

export async function gerarPdfTermoVigente(): Promise<Buffer> {
  const emp = (await Promise.all(INSTITUTOS_IDS.map((i) => carregarEmpresa(i)))).filter((x): x is EmpresaTermo => !!x);
  const anexo = anexoMarcas(emp);
  const doc = new PDFDocument({ size: "A4", margins: { top: 56, bottom: 56, left: 56, right: 56 }, info: { Title: `PAX MEMBER — Termo único ${TERMO_VERSAO}`, Author: "PAX MEMBER" }, bufferPages: true });
  const partes: Buffer[] = [];
  doc.on("data", (b: Buffer) => partes.push(b));
  const fim = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(partes))));
  const larg = doc.page.width - 112;

  doc.fillColor(OURO).font("Helvetica-Bold").fontSize(9).text("PAX MEMBER", { characterSpacing: 2 });
  doc.moveDown(0.3).fillColor(NAVY).fontSize(17).text(TERMO_TITULO, { width: larg });
  doc.moveDown(0.2).font("Helvetica").fontSize(9).fillColor("#555").text(`Versão ${TERMO_VERSAO}. Este é o texto que aparece na caixa de rolagem do cadastro. A identificação da pessoa e as escolhas são preenchidas no momento do aceite.`, { width: larg });
  doc.moveDown(0.8);

  for (const c of CLAUSULAS) {
    if (doc.y > doc.page.height - 110) doc.addPage();
    if (c.startsWith("## ")) {
      doc.moveDown(0.6).font("Helvetica-Bold").fontSize(11).fillColor(OURO).text(c.slice(3), { width: larg });
      doc.moveTo(56, doc.y + 1).lineTo(56 + larg, doc.y + 1).strokeColor(OURO).lineWidth(0.5).stroke();
      doc.moveDown(0.35);
    } else if (c.startsWith("!! ")) {
      doc.font("Helvetica-Bold").fontSize(10.5).fillColor(NAVY).text(c.slice(3), { width: larg, align: "left" }).moveDown(0.45);
    } else {
      doc.font("Helvetica").fontSize(9.5).fillColor("#222").text(c, { width: larg, align: "left" }).moveDown(0.3);
    }
  }
  doc.moveDown(0.6).font("Helvetica-Bold").fontSize(10).fillColor(NAVY).text(DECLARACAO, { width: larg });

  doc.addPage().font("Helvetica-Bold").fontSize(13).fillColor(NAVY).text("ANEXO I — Empresas e marcas do grupo PAX (apenas informação)");
  doc.moveDown(0.3).font("Helvetica").fontSize(9).fillColor("#555").text("Os nomes abaixo não significam contratação automática nem permissão de uso dos seus dados. \"00.000.000.000\" é marcador provisório e NÃO é CNPJ.", { width: larg });
  for (const g of anexo) {
    if (doc.y > doc.page.height - 120) doc.addPage();
    doc.moveDown(0.6).font("Helvetica-Bold").fontSize(10).fillColor(OURO).text(g.grupo.toUpperCase(), { width: larg });
    for (const i of g.itens) doc.font("Helvetica").fontSize(9).fillColor("#222").text(`${i.nome}  ·  CNPJ ${i.cnpj}  ·  ${i.situacao}${i.nota ? `  ·  ${i.nota}` : ""}`, { width: larg });
  }
  const n = doc.bufferedPageRange();
  for (let i = 0; i < n.count; i++) { doc.switchToPage(n.start + i); doc.font("Helvetica").fontSize(8).fillColor("#888").text(`PAX MEMBER · ${TERMO_VERSAO} · página ${i + 1} de ${n.count}`, 56, doc.page.height - 40, { width: larg, align: "center", lineBreak: false }); }
  doc.end();
  return fim;
}
