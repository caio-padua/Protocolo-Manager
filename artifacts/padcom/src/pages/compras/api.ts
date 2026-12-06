import { collabAuthHeaders } from "@/lib/collab-auth";

export type Tipo = "manipulacao" | "injetavel" | "sem_tipo";
export type Oferta = {
  varianteId: number; descricao: string; fornecedorId: number; fornecedorNome: string; tipo: Tipo;
  caixaCentavos: number; quantidadeEmbalagem: number; unitarioCentavos: number; precoEm: string | null; documento: string | null;
  caixasNecessarias: number; menorNoTipo: boolean; menorGeral: boolean;
};
export type ItemReposicao = {
  substanciaId: number; nome: string; fisico: number; dinamico: number; estatico: number; minimo: number; maximo: number;
  necessidade: number; ofertas: Oferta[]; semOferta: boolean; emPedidoAberto: boolean;
};
export type FornecedorCompra = { id: number; nome: string; ativo: boolean; tipo: Tipo | null };
export type ResumoPedido = {
  id: number; fornecedorId: number; fornecedor: string; status: "rascunho" | "aprovado" | "exportado" | "recebido" | "cancelado";
  observacao: string | null; totalCentavos: number; freteCentavos: number; versao: number; criadoEm: string; itens: number;
};
export type ItemPedido = { id: number; descricao: string; caixas: number; quantidadeEmbalagem: number; caixaCentavos: number; precoEm: string | null };
export type Pedido = ResumoPedido & { itensLista: ItemPedido[]; eventos: { id: number; tipo: string; criadoEm: string }[] };

export async function chamar<T>(caminho: string, metodo = "GET", corpo?: unknown): Promise<T> {
  const r = await fetch(`/api/compras/${caminho}`, {
    method: metodo,
    headers: collabAuthHeaders(corpo === undefined ? {} : { "Content-Type": "application/json" }),
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados?.error ?? (r.status === 403 ? "Somente o proprietário pode usar Compras." : "Compras indisponível neste momento."));
  return dados as T;
}

export const dataBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "sem data");
export const TIPO_TXT: Record<Tipo, string> = { manipulacao: "Farmácias de manipulação", injetavel: "Laboratórios de injetáveis", sem_tipo: "Sem classificação" };
export const STATUS_TXT: Record<ResumoPedido["status"], string> = { rascunho: "Rascunho", aprovado: "Aprovado", exportado: "Exportado", recebido: "Recebido", cancelado: "Cancelado" };
