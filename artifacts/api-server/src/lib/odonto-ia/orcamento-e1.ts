// PX-E1-24G: PIOR CUSTO de uma chamada, calculado no servidor ANTES de qualquer rede (tokens de entrada, imagens, raciocínio, saída, taxas, tentativas).
// Pior caso conservador: 1 token por byte de texto (limite superior), teto fixo por imagem, saída máxima configurada (com folga de raciocínio quando o serviço cobra raciocínio fora do teto),
// margem de taxas e UMA tentativa (não há retry automático). Preço por milhão de tokens vem da configuração conferida em fonte oficial; sem preço = sem estimativa = bloqueado.
import type { ServicoIA } from "./transportes";
export const TETO_TOKENS_POR_IMAGEM = 4000;
export const MARGEM_TAXAS = 0.1;
export const TENTATIVAS_AUTOMATICAS = 1;
/** Acima disto o preço de contexto longo muda de degrau em algum provedor (ex.: OpenAI acima de 272 mil): o ensaio recusa em vez de adivinhar. */
export const TETO_TOKENS_ENTRADA = 200_000;
/** Gemini cobra o raciocínio como saída; o teto de saída configurado pode não incluí-lo: reserva em dobro. Anthropic e OpenAI contam o raciocínio dentro do teto de saída. */
export const fatorRaciocinio = (servico: ServicoIA): number => (servico === "gemini" ? 2 : 1);
export interface EntradaCusto { servico: ServicoIA; bytesTexto: number; imagens: number; maxTokensSaida: number; precoEntradaUsdMtok: number | null; precoSaidaUsdMtok: number | null }
export type PiorCusto = { ok: true; usd: number; tokensEntradaMax: number; tokensSaidaMax: number } | { ok: false; motivo: string };
export function piorCustoUsd(e: EntradaCusto): PiorCusto {
  if (e.precoEntradaUsdMtok === null || e.precoSaidaUsdMtok === null || !(e.precoEntradaUsdMtok >= 0) || !(e.precoSaidaUsdMtok >= 0)) return { ok: false, motivo: "preço por milhão de tokens não informado: sem pior custo estimável" };
  const tokensEntradaMax = e.bytesTexto + e.imagens * TETO_TOKENS_POR_IMAGEM;
  if (tokensEntradaMax > TETO_TOKENS_ENTRADA) return { ok: false, motivo: `entrada estimada em ${tokensEntradaMax} tokens, acima de ${TETO_TOKENS_ENTRADA}: preço de contexto longo não conferido` };
  const tokensSaidaMax = e.maxTokensSaida * fatorRaciocinio(e.servico);
  const base = (tokensEntradaMax * e.precoEntradaUsdMtok + tokensSaidaMax * e.precoSaidaUsdMtok) / 1e6;
  const usd = Math.ceil(base * (1 + MARGEM_TAXAS) * TENTATIVAS_AUTOMATICAS * 1e4) / 1e4;
  return { ok: true, usd, tokensEntradaMax, tokensSaidaMax };
}
