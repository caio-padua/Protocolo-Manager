// Decide se o recibo de uso do provedor permite calcular o custo real. Puro, sem rede nem banco.
// Parcela desconhecida NUNCA vale zero: o recibo fica "incompleto" e a reserva não é liberada.
export type ServicoIA = "gemini" | "anthropic" | "openai";
export interface UsoBruto {
  reciboId: string | null;
  tokensEntrada: number | null;
  /** Gemini: candidatesTokenCount. Anthropic: output_tokens. OpenAI: completion_tokens. */
  tokensSaida: number | null;
  /** Gemini: thoughtsTokenCount, cobrado À PARTE. OpenAI: já está DENTRO de tokensSaida, só informativo. Anthropic: null. */
  tokensRaciocinio: number | null;
  /** Total declarado pelo provedor (Gemini e OpenAI). */
  tokensTotal: number | null;
  /** Gemini: toolUsePromptTokenCount; demais: null. */
  tokensFerramenta?: number | null;
  /** Tokens de cache com preço próprio. Anthropic: cache_creation + cache_read (fora de input_tokens). OpenAI: cache_write_tokens, nos modelos que o cobram.
   *  Null = o provedor não informou cache. Ausente = o transporte não repassou o campo. */
  tokensCachePrecoProprio?: number | null;
}
export interface Precos { entradaUsdMtok: number; saidaUsdMtok: number }
export interface ReciboAvaliado {
  estado: "completo" | "incompleto";
  faltas: string[];
  /** Só existe com recibo completo. Leitura de cache com desconto entra a preço cheio: pode ficar acima da fatura, nunca abaixo por isso. */
  custoUsd: number | null;
  /** Soma apenas do que é conhecido: piso, nunca custo final. */
  custoMinimoUsd: number;
}
const tok = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function avaliarRecibo(servico: ServicoIA, u: UsoBruto | null, preco: Precos): ReciboAvaliado {
  const precoOk = [preco.entradaUsdMtok, preco.saidaUsdMtok].every((v) => Number.isFinite(v) && v >= 0);
  if (!u) return { estado: "incompleto", faltas: ["recibo ausente", ...(precoOk ? [] : ["preço inválido"])], custoUsd: null, custoMinimoUsd: 0 };
  const faltas: string[] = [];
  if (!precoOk) faltas.push("preço inválido");
  if (typeof u.reciboId !== "string" || !u.reciboId.trim()) faltas.push("identificador do recibo");
  if (!tok(u.tokensEntrada)) faltas.push("tokensEntrada");
  if (!tok(u.tokensSaida)) faltas.push("tokensSaida");
  const entrada = tok(u.tokensEntrada) ? u.tokensEntrada : 0, saida = tok(u.tokensSaida) ? u.tokensSaida : 0;
  const pensou = tok(u.tokensRaciocinio) ? u.tokensRaciocinio : 0, ferramenta = tok(u.tokensFerramenta) ? u.tokensFerramenta : 0;
  if (u.tokensRaciocinio !== null && !tok(u.tokensRaciocinio)) faltas.push("tokensRaciocinio inválido");
  let entradaCobrada = entrada, saidaCobrada = saida;
  if (servico === "gemini") {
    entradaCobrada += ferramenta; saidaCobrada += pensou;
    // Raciocínio omitido só pode valer zero se o total do provedor fechar sem ele.
    if (!tok(u.tokensTotal)) faltas.push("tokensTotal"); else if (u.tokensTotal !== entradaCobrada + saidaCobrada) faltas.push("total não fecha com as parcelas");
  } else if (servico === "openai") {
    if (pensou > saida) faltas.push("raciocínio maior que a saída");
    if (!tok(u.tokensTotal)) faltas.push("tokensTotal"); else if (u.tokensTotal !== entrada + saida) faltas.push("total não fecha com as parcelas");
  }
  if (servico !== "gemini") {
    if (u.tokensCachePrecoProprio === undefined) faltas.push("cache não repassado pelo transporte");
    else if (u.tokensCachePrecoProprio !== null && u.tokensCachePrecoProprio !== 0) faltas.push("cache com preço próprio não calculado");
  }
  const minimo = precoOk ? (entradaCobrada * preco.entradaUsdMtok + saidaCobrada * preco.saidaUsdMtok) / 1e6 : 0;
  return { estado: faltas.length ? "incompleto" : "completo", faltas, custoUsd: faltas.length ? null : minimo, custoMinimoUsd: minimo };
}

export interface Liquidacao { pagoUsd: number; manterReservadoUsd: number; liberarUsd: number; excedenteUsd: number; bloquearNovasChamadas: boolean }
/** Completo: paga o custo real, mesmo acima da reserva. Incompleto: não paga nem libera; mantém a reserva, ou o piso se for maior. */
export function liquidarReserva(reservadoUsd: number, r: ReciboAvaliado): Liquidacao {
  if (!Number.isFinite(reservadoUsd) || reservadoUsd < 0) throw new RangeError("reservadoUsd inválido");
  const conhecido = r.custoUsd ?? r.custoMinimoUsd, excedenteUsd = Math.max(0, conhecido - reservadoUsd);
  if (r.estado === "completo" && r.custoUsd !== null) return { pagoUsd: r.custoUsd, manterReservadoUsd: 0, liberarUsd: Math.max(0, reservadoUsd - r.custoUsd), excedenteUsd, bloquearNovasChamadas: excedenteUsd > 0 };
  return { pagoUsd: 0, manterReservadoUsd: Math.max(reservadoUsd, r.custoMinimoUsd), liberarUsd: 0, excedenteUsd, bloquearNovasChamadas: excedenteUsd > 0 };
}

