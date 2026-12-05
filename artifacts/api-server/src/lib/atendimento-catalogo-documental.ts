/**
 * Catálogo documental determinístico por clínica, unidade e cliente.
 * Só entra o que está EMITIDO e tem arquivo ou link verificável: rascunho nunca entra, arquivo nunca é inventado.
 * PDFs vêm de listIssuedDocumentsForClient (assinatura, escopo e PDF íntegro já verificados lá).
 * Notas fiscais vêm de notas_fiscais (registros do provedor fiscal anterior); a integração municipal
 * própria só opera em modo de teste e não grava nota emitida, então não há o que listar dela.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { listIssuedDocumentsForClient, type IssuedDocumentSummary } from "./clinical-document-share";
import { listarPlanosEmitidos, type ItemPlano } from "./plano-prescricao-pdf";
import { selectClinicalDocuments, type DocumentoSelecionavel } from "./clinical-document-selection";

export interface ItemNotaFiscal extends DocumentoSelecionavel {
  documentType: "nota_fiscal";
  origem: "link_provedor";
  url: string;
  numero: string | null;
}
export type ItemCatalogo = IssuedDocumentSummary | ItemNotaFiscal | ItemPlano;

export const ROTULO_TIPO: Record<string, string> = {
  prescricao: "Prescrição", pedido_exames: "Pedido de exames", atestado: "Atestado", encaminhamento: "Encaminhamento",
  protocolo: "Protocolo", ras_fap: "Relatório RAS FAP", carta_tratamento: "Carta de Tratamento",
  documento_assinado: "Documento assinado", nota_fiscal: "Nota fiscal (NFS-e)", plano_alimentar: "Plano alimentar", treino: "Ficha de treino",
};

const STATUS_NOTA_EMITIDA = new Set(["authorized", "autorizada", "emitida", "issued"]);

export function normalizarDataNota(v: string | null): string | null {
  if (!v) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(v);
  return br ? `${br[3]}-${br[2]}-${br[1]}` : null;
}

export async function listarNotasFiscais(clienteId: number, empresaId: number): Promise<ItemNotaFiscal[]> {
  const r = await db.execute(sql`SELECT id,numero,status,data_emissao,pdf_url FROM notas_fiscais
    WHERE client_id=${clienteId} AND empresa_id=${empresaId} ORDER BY criado_em DESC,id DESC LIMIT 100`);
  const itens: ItemNotaFiscal[] = [];
  for (const x of r.rows as Array<{ id: number; numero: string | null; status: string | null; data_emissao: string | null; pdf_url: string | null }>) {
    const data = normalizarDataNota(x.data_emissao);
    if (!STATUS_NOTA_EMITIDA.has((x.status ?? "").toLowerCase()) || !data || !x.pdf_url || !/^https:\/\/\S+$/.test(x.pdf_url)) continue;
    itens.push({ documentType: "nota_fiscal", documentId: x.id, label: `NFS-e${x.numero ? ` nº ${x.numero}` : ""}`, issuedAt: data,
      origem: "link_provedor", url: x.pdf_url, numero: x.numero });
  }
  return itens;
}

export async function listarCatalogo(p: { clienteId: number; empresaId: number; locationId: number }): Promise<ItemCatalogo[]> {
  const [pdfs, notas, planos] = await Promise.all([
    listIssuedDocumentsForClient({ clientId: p.clienteId, empresaId: p.empresaId, locationId: p.locationId }),
    listarNotasFiscais(p.clienteId, p.empresaId),
    listarPlanosEmitidos(p),
  ]);
  return [...pdfs, ...notas, ...planos].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt) || b.documentId - a.documentId);
}

/** Substâncias das prescrições EMITIDAS do cliente (nunca de rascunho). */
export async function substanciasUtilizadas(clienteId: number, empresaId: number): Promise<string[]> {
  const r = await db.execute(sql`SELECT DISTINCT i.name FROM prescription_items i JOIN prescriptions p ON p.id=i.prescription_id
    WHERE p.client_id=${clienteId} AND p.empresa_id=${empresaId} AND p.status='emitted' AND p.emitted_at IS NOT NULL ORDER BY i.name LIMIT 100`);
  return (r.rows as Array<{ name: string }>).map((x) => x.name);
}

export function dataBR(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

/** Descreve, sem inventar, o que o catálogo entrega para um texto. Usado como "resposta esperada" da homologação. */
export function descreverSelecao(catalogo: ItemCatalogo[], texto: string): { itens: ItemCatalogo[]; descricao: string } {
  const itens = selectClinicalDocuments(catalogo, texto);
  if (!itens.length) return { itens, descricao: "Nenhum documento emitido corresponde. Esperado: encaminhar para a equipe, sem inventar arquivo." };
  if (itens.length > 1) return { itens, descricao: `Vários documentos correspondem (${itens.length}). Esperado: listar para o cliente escolher.` };
  const d = itens[0];
  return { itens, descricao: `${ROTULO_TIPO[d.documentType] ?? d.documentType}: ${d.label}, emitido em ${dataBR(d.issuedAt)} (documento ${d.documentId}).` };
}
