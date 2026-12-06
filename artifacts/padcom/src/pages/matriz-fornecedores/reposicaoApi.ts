import { chamar, type ItemReposicao, type Pedido, type ResumoPedido } from "../compras/api";

export type { ItemReposicao, Pedido, ResumoPedido };
export { chamar };

/** Nomes internos do código: dinamico = Estoque Comprometido; estatico = Estoque Real (livre); fisico = Estoque Vendável. */
export type SaldoLimites = { substanciaId: number; nome: string; fisico: number; dinamico: number; estatico: number; minimo: number; maximo: number };

export type Alternativa = {
  fornecedorId: number; fornecedor: string; varianteId: number; caixaCentavos: number; quantidadeEmbalagem: number; unitarioCentavos: number; precoEm: string | null;
};
export type Alternativas = {
  porItem: Record<number, Alternativa[]>;
  destinos: { fornecedorId: number; fornecedor: string; cobre: number; de: number; rascunhoId: number | null; freteAtualCentavos: number | null }[];
};
export type ResumoMover = {
  id: number | null; fornecedorId: number; fornecedor: string; itens: number; subtotalCentavos: number; freteCentavos: number; totalCentavos: number; cancelado: boolean; novo: boolean;
};
export type ResultadoMover = {
  simulado: boolean; movidos: number; naoMovidos: { itemId: number; descricao: string; motivo: string }[];
  antesCentavos: number; depoisCentavos: number; diferencaCentavos: number; veredito: "ganho" | "prejuizo" | "igual";
  origem: ResumoMover; destino: ResumoMover;
};
export type ParteMover = "todos" | { id: number; caixas: number }[];

export const lerLimites = () => chamar<{ itens: SaldoLimites[] }>("limites");
export const gravarLimites = (id: number, minimo: number, maximo: number) => chamar<{ substanciaId: number; minimo: number; maximo: number }>(`limites/${id}`, "PUT", { minimo, maximo });
export const lerReposicao = () => chamar<{ itens: ItemReposicao[] }>("reposicao");
export const lerRascunhos = async (): Promise<Pedido[]> => {
  const lista = await chamar<ResumoPedido[]>("pedidos?status=rascunho");
  return Promise.all(lista.map((p) => chamar<Pedido>(`pedidos/${p.id}`)));
};
export const gerarTodos = () => chamar<{ pedidos: number[]; itensIncluidos: number; ignorados: { substanciaId: number; nome: string; motivo: string }[] }>("pedidos/gerar-rascunhos", "POST", {});
export const gravarFrete = (p: Pedido, freteCentavos: number) => chamar<Pedido>(`pedidos/${p.id}`, "PUT", { versao: p.versao, freteCentavos });
export const lerAlternativas = (id: number) => chamar<Alternativas>(`pedidos/${id}/alternativas`);
export const moverItens = (p: Pedido, destinoFornecedorId: number, itens: ParteMover, freteDestinoCentavos: number | undefined, simular: boolean) =>
  chamar<ResultadoMover>(`pedidos/${p.id}/mover`, "POST", { versao: p.versao, destinoFornecedorId, itens, freteDestinoCentavos, simular });
