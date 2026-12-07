import { listarCatalogo } from "./atendimento-catalogo-documental";
import { getIssuedDocument, type ClinicalDocumentType } from "./clinical-document-share";
import { lerPdfPlano } from "./plano-prescricao-pdf";

export type OriginalCatalogado =
  | { tipo: "arquivo"; bytes: Buffer; nome: string; contentType: "application/pdf" }
  | { tipo: "link_oficial"; url: string };

/** Ponte para as fontes existentes: não emite, assina, regrava nem copia o acervo. */
export async function lerOriginalCatalogado(
  escopo: { clienteId: number; empresaId: number; locationId: number },
  referencia: { tipo: string; id: number },
): Promise<OriginalCatalogado | null> {
  if (![escopo.clienteId, escopo.empresaId, escopo.locationId, referencia.id].every(n => Number.isSafeInteger(n) && n > 0)) return null;
  const lista = await listarCatalogo(escopo);
  const encontrados = lista.filter(d => d.documentType === referencia.tipo && d.documentId === referencia.id);
  if (encontrados.length !== 1) return null;
  const fonte = encontrados[0];
  if (fonte.documentType === "nota_fiscal") {
    try {
      const url = new URL(fonte.url);
      if (url.protocol !== "https:" || url.username || url.password) return null;
    } catch { return null; }
    return { tipo: "link_oficial", url: fonte.url };
  }
  if (fonte.documentType === "plano_alimentar" || fonte.documentType === "treino") {
    const bytes = await lerPdfPlano(fonte);
    return { tipo: "arquivo", bytes, nome: `${fonte.documentType}-${fonte.documentId}.pdf`, contentType: "application/pdf" };
  }
  const original = await getIssuedDocument(fonte.documentType as ClinicalDocumentType, fonte.documentId);
  if (!original || original.clientId !== escopo.clienteId || original.empresaId !== escopo.empresaId ||
      original.locationId !== escopo.locationId || original.status !== "emitted" || !original.pdfData) return null;
  const bytes = Buffer.from(original.pdfData, "base64");
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") return null;
  return { tipo: "arquivo", bytes, nome: original.fileName || `${fonte.documentType}-${fonte.documentId}.pdf`, contentType: "application/pdf" };
}
