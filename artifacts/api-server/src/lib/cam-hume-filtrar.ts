/**
 * Projeção mínima de tempos informados pelo SDK oficial da Hume.
 * Não chama o provedor, não autentica locutor e não valida qualidade do áudio.
 * Resultado do modelo é estimativa, não prova fisiológica nem diagnóstico.
 */
export type JanelaFala = { inicioMs: number; fimMs: number; pausaAnteriorMs: number | null };
export type IntervalosHume =
  | { ok: true; duracaoMs: number; janelas: JanelaFala[] }
  | { ok: false; motivo: "RESPOSTA_INVALIDA" };

const inteiro = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const objeto = (n: unknown): n is Record<string, unknown> => n !== null && typeof n === "object" && !Array.isArray(n);

export function filtrarIntervalosHume(resposta: unknown): IntervalosHume {
  if (!objeto(resposta) || !objeto(resposta.received)
      || !inteiro(resposta.received.audioDurationMs)
      || !Array.isArray(resposta.utterances) || resposta.utterances.length > 1000)
    return { ok: false, motivo: "RESPOSTA_INVALIDA" };
  const duracaoMs = resposta.received.audioDurationMs;
  const janelas: JanelaFala[] = [];
  let ultimoFim: number | null = null;
  for (const item of resposta.utterances) {
    if (!objeto(item) || !inteiro(item.audioStartMs) || !inteiro(item.audioEndMs)
        || item.audioEndMs <= item.audioStartMs || item.audioEndMs > duracaoMs
        || (ultimoFim !== null && item.audioStartMs < ultimoFim))
      return { ok: false, motivo: "RESPOSTA_INVALIDA" };
    janelas.push({
      inicioMs: item.audioStartMs,
      fimMs: item.audioEndMs,
      pausaAnteriorMs: ultimoFim === null ? null : item.audioStartMs - ultimoFim,
    });
    ultimoFim = item.audioEndMs;
  }
  return { ok: true, duracaoMs, janelas };
}
