// Decide, por provedor, quanto uma chamada de IA custou DE VERDADE e o que o livro-caixa faz com a reserva. Puro: sem rede nem banco.
// Corrige a soma antiga (saída + raciocínio para todos): na OpenAI o raciocínio já está dentro da saída e era cobrado duas vezes.
// Recibo completo = custo real (pago). Recibo incompleto = NÃO paga e NÃO libera: a reserva fica (ou sobe até o piso conhecido); o valor mostrado é estimativa, nunca fatura.
import { avaliarRecibo, liquidarReserva, type Liquidacao, type ReciboAvaliado, type UsoBruto } from "./recibo-uso";

export type CustoEstado = "liquidado" | "estimativa_reserva_mantida";
export interface RespostaDeUso { reciboId: string | null; tokensEntrada: number | null; tokensSaida: number | null; tokensRaciocinio?: number | null; tokensTotal?: number | null; tokensFerramenta?: number | null; tokensCachePrecoProprio?: number | null }
export interface ResultadoChamada { uso: UsoBruto; reciboAvaliacao: ReciboAvaliado; liquidacao: Liquidacao; /** Valor exibido: real se liquidado; senão a reserva (estimativa). */ custoUsd: number; custoEstado: CustoEstado }

/** Mínimo de tokens de saída do Gemini: o raciocínio conta dentro do teto e com 8192 a resposta saiu vazia (ensaio real de 24/12/2026). A configuração maior prevalece; o pior custo continua passando pelo teto da campanha. */
export const GEMINI_SAIDA_MINIMA = 24_000;
export const maxTokensEfetivo = (servico: string, configurado: number): number => (servico === "gemini" ? Math.max(configurado, GEMINI_SAIDA_MINIMA) : configurado);

export function liquidarChamada(servico: string, r: RespostaDeUso, preco: { precoIn: number | null; precoOut: number | null }, reservadoUsd: number): ResultadoChamada {
  const uso: UsoBruto = { reciboId: r.reciboId, tokensEntrada: r.tokensEntrada, tokensSaida: r.tokensSaida, tokensRaciocinio: r.tokensRaciocinio ?? null, tokensTotal: r.tokensTotal ?? null, tokensFerramenta: r.tokensFerramenta, tokensCachePrecoProprio: r.tokensCachePrecoProprio };
  const reciboAvaliacao: ReciboAvaliado = servico !== "gemini" && servico !== "anthropic" && servico !== "openai"
    ? { estado: "incompleto", faltas: [`serviço ${servico} sem regra de recibo`], custoUsd: null, custoMinimoUsd: 0 }
    : avaliarRecibo(servico, uso, { entradaUsdMtok: preco.precoIn ?? NaN, saidaUsdMtok: preco.precoOut ?? NaN });
  const liquidacao = liquidarReserva(reservadoUsd, reciboAvaliacao);
  const liquidado = reciboAvaliacao.estado === "completo" && reciboAvaliacao.custoUsd !== null;
  return { uso, reciboAvaliacao, liquidacao, custoUsd: liquidado ? reciboAvaliacao.custoUsd! : Math.max(reservadoUsd, liquidacao.manterReservadoUsd), custoEstado: liquidado ? "liquidado" : "estimativa_reserva_mantida" };
}
