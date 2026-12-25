// PX-E1-24F: transportes de IA por serviço (Anthropic, Gemini, OpenAI, OpenRouter) pelas integrações já autorizadas do Replit.
// Cada transporte devolve texto + RECIBO REAL do serviço (id da resposta, modelo resolvido, uso em tokens). Nada aqui decide limite de custo, escopo ou gravação:
// isso é da rodada (rodada-e1.ts). Chaves e endereços vêm só do ambiente; nada é lido do corpo de requisição e nada é escrito em log.
import { requireAiTenant } from "../ai-central";

export type ServicoIA = "anthropic" | "gemini" | "openai" | "openrouter";
export const SERVICOS_IA: readonly ServicoIA[] = ["anthropic", "gemini", "openai", "openrouter"];
export interface ImagemIA { mime: string; base64: string }
export interface PedidoTransporte { empresaId: number; modelo: string; sistema: string; usuario: string; imagens: ImagemIA[]; maxTokens: number; sinal: AbortSignal }
export interface RespostaTransporte { texto: string; modeloResolvido: string; reciboId: string | null; tokensEntrada: number | null; tokensSaida: number | null; /** Opcionais (Gemini): motivo de término e tokens de raciocínio cobrados como saída. */ finalizacao?: string | null; tokensRaciocinio?: number | null;
  /** Campos de uso para o recibo (recibo-uso.ts). Ausente = o transporte não repassou; null = o provedor não informou. Nunca vale zero. */
  tokensTotal?: number | null; tokensFerramenta?: number | null; tokensCachePrecoProprio?: number | null }
export type Transporte = (p: PedidoTransporte) => Promise<RespostaTransporte>;

/** `definitivo` = o serviço respondeu que NÃO processou (credencial, cota, pedido inválido): nada foi cobrado, a reserva pode ser devolvida. Sem `definitivo` o resultado é INCERTO. */
export class ErroTransporte extends Error {
  constructor(message: string, public readonly definitivo: boolean, public readonly http?: number) { super(message); }
}
const trecho = (t: string) => t.replace(/[A-Za-z0-9_\-]{24,}/g, "[oculto]").slice(0, 200);

// PX-E1-24G: ORIGEM OFICIAL por serviço e ambiente. Só destinos desta lista contam como inferência real. O endereço vem do ambiente, mas é CONFERIDO contra a lista (comparação exata):
// um servidor local, um stub ou qualquer outro destino nunca é promovido a "real". Em produção nenhuma origem está aprovada para este ensaio (lista vazia = bloqueado).
export type AmbienteIA = "desenvolvimento" | "producao";
export const ambienteIA = (env: NodeJS.ProcessEnv = process.env): AmbienteIA => (env.REPLIT_DEPLOYMENT === "1" ? "producao" : "desenvolvimento");
export const ORIGENS_OFICIAIS: Readonly<Record<AmbienteIA, Partial<Record<ServicoIA, string>>>> = {
  desenvolvimento: {
    anthropic: "http://localhost:1106/modelfarm/anthropic", gemini: "http://localhost:1106/modelfarm/gemini",
    openai: "http://localhost:1106/modelfarm/openai", openrouter: "http://localhost:1106/modelfarm/openrouter",
  },
  producao: {},
};
export interface OrigemIA { tipo: "oficial" | "nao_oficial" | "ausente"; ambiente: AmbienteIA; destino: string | null; loopback: boolean }
const sanear = (u: string): string => { try { const x = new URL(u); return `${x.protocol}//${x.host}${x.pathname.replace(/\/+$/, "")}`; } catch { return "[endereço inválido]"; } };
export function classificarOrigem(servico: ServicoIA, env: NodeJS.ProcessEnv = process.env): OrigemIA {
  const S = servico.toUpperCase(), base = env[`AI_INTEGRATIONS_${S}_BASE_URL`], amb = ambienteIA(env);
  if (!env[`AI_INTEGRATIONS_${S}_API_KEY`] || !base) return { tipo: "ausente", ambiente: amb, destino: null, loopback: false };
  const destino = sanear(base);
  let loopback = false; try { const h = new URL(base).hostname; loopback = h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1"; } catch { /* endereço inválido */ }
  return { tipo: ORIGENS_OFICIAIS[amb][servico] === destino ? "oficial" : "nao_oficial", ambiente: amb, destino, loopback };
}
/** `permitirLocal` só existe para ensaio offline contra servidor LOCAL declarado; a rota nunca o liga. */
function ambiente(servico: ServicoIA, permitirLocal = false): { chave: string; base: string } {
  const S = servico.toUpperCase(), o = classificarOrigem(servico);
  const chave = process.env[`AI_INTEGRATIONS_${S}_API_KEY`], base = process.env[`AI_INTEGRATIONS_${S}_BASE_URL`];
  if (!chave || !base || o.tipo === "ausente") throw new ErroTransporte(`integração ${servico} não configurada neste ambiente`, true);
  if (o.tipo !== "oficial" && !(permitirLocal && o.loopback)) throw new ErroTransporte(`destino de ${servico} não é uma origem oficial autorizada para este ambiente (${o.destino}): nada foi enviado`, true);
  return { chave, base: base.replace(/\/+$/, "") };
}
/** Rejeição explícita (4xx, inclusive 429) = o serviço disse que NÃO processou: definitivo. 408, 409 e qualquer 5xx (503 inclusive) = INCERTO: pode ter processado e cobrado. */
const classificar = (http: number, corpo: string): ErroTransporte => new ErroTransporte(`${http}: ${trecho(corpo)}`, http >= 400 && http < 500 && http !== 408 && http !== 409, http);

async function anthropic(p: PedidoTransporte, permitirLocal = false): Promise<RespostaTransporte> {
  const { chave, base } = ambiente("anthropic", permitirLocal);
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const c = new Anthropic({ apiKey: chave, baseURL: base, maxRetries: 0 });
  const { headers } = requireAiTenant(p.empresaId, "other");
  try {
    const msg = await c.messages.create({
      model: p.modelo, max_tokens: p.maxTokens, system: p.sistema,
      messages: [{ role: "user", content: [...p.imagens.map((i) => ({ type: "image" as const, source: { type: "base64" as const, media_type: i.mime as "image/png", data: i.base64 } })), { type: "text" as const, text: p.usuario }] }],
    }, { headers, signal: p.sinal });
    return { texto: (msg.content as any[]).flatMap((b) => (b.type === "text" ? [b.text as string] : [])).join(""), modeloResolvido: msg.model, reciboId: msg.id, tokensEntrada: msg.usage.input_tokens, tokensSaida: msg.usage.output_tokens, tokensRaciocinio: null, tokensTotal: null,
      // cache fica FORA de input_tokens e tem preço próprio (campos conferidos no SDK instalado 0.78.0)
      tokensCachePrecoProprio: msg.usage.cache_creation_input_tokens == null && msg.usage.cache_read_input_tokens == null ? null : (msg.usage.cache_creation_input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0) };
  } catch (e: any) {
    if (typeof e?.status === "number") throw classificar(e.status, String(e.message ?? ""));
    throw new ErroTransporte(`falha de rede ou tempo esgotado (${trecho(String(e?.message ?? e))})`, false);
  }
}

async function gemini(p: PedidoTransporte, permitirLocal = false): Promise<RespostaTransporte> {
  const { chave, base } = ambiente("gemini", permitirLocal);
  const { GoogleGenAI } = await import("@google/genai");
  // UM único envio, SEM retryOptions: no @google/genai 1.52.0 qualquer retryOptions (mesmo attempts: 1) troca o fetch nativo por um laço que jogava o status HTTP fora
  // (429 virava Error genérico e 400 virava AbortError), o que prendia a reserva. Sem a opção, o SDK faz um fetch só e devolve ApiError com `status`. Prova: tests/odonto-transporte-falhas.test.ts
  const ai = new GoogleGenAI({ apiKey: chave, httpOptions: { apiVersion: "", baseUrl: base } });
  const { headers } = requireAiTenant(p.empresaId, "other");
  try {
    const r: any = await ai.models.generateContent({
      model: p.modelo,
      contents: [{ role: "user", parts: [...p.imagens.map((i) => ({ inlineData: { mimeType: i.mime, data: i.base64 } })), { text: p.usuario }] }],
      config: { systemInstruction: p.sistema, maxOutputTokens: p.maxTokens, abortSignal: p.sinal, httpOptions: { headers } },
    });
    return { texto: String(r.text ?? ""), modeloResolvido: String(r.modelVersion ?? p.modelo), reciboId: r.responseId ?? null, tokensEntrada: r.usageMetadata?.promptTokenCount ?? null, tokensSaida: r.usageMetadata?.candidatesTokenCount ?? null, finalizacao: r.candidates?.[0]?.finishReason ?? (r.promptFeedback?.blockReason ? `BLOQUEADO:${r.promptFeedback.blockReason}` : null), tokensRaciocinio: r.usageMetadata?.thoughtsTokenCount ?? null, tokensTotal: r.usageMetadata?.totalTokenCount ?? null, tokensFerramenta: r.usageMetadata?.toolUsePromptTokenCount ?? null };
  } catch (e: any) {
    // só o status que o SDK devolveu (ApiError.status). Nunca se adivinha status por texto de mensagem: sem número = resultado INCERTO
    const http = typeof e?.status === "number" ? e.status : null;
    if (http) throw classificar(http, String(e.message ?? ""));
    throw new ErroTransporte(`falha de rede ou tempo esgotado (${trecho(String(e?.message ?? e))})`, false);
  }
}

function compativelComOpenAI(servico: "openai" | "openrouter", permitirLocal = false): Transporte {
  return async (p) => {
    const { chave, base } = ambiente(servico, permitirLocal);
    const { headers } = requireAiTenant(p.empresaId, "other");
    let r: Response;
    try {
      r = await fetch(`${base}/chat/completions`, {
        method: "POST", signal: p.sinal,
        headers: { "content-type": "application/json", authorization: `Bearer ${chave}`, ...headers },
        body: JSON.stringify({
          model: p.modelo, max_completion_tokens: p.maxTokens,
          messages: [{ role: "system", content: p.sistema }, { role: "user", content: [...p.imagens.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mime};base64,${i.base64}` } })), { type: "text", text: p.usuario }] }],
        }),
      });
    } catch (e: any) { throw new ErroTransporte(`falha de rede ou tempo esgotado (${trecho(String(e?.message ?? e))})`, false); }
    const corpo = await r.text().catch(() => "");
    if (!r.ok) throw classificar(r.status, corpo);
    let j: any; try { j = JSON.parse(corpo); } catch { throw new ErroTransporte("resposta do serviço ilegível", false, r.status); }
    return { texto: String(j.choices?.[0]?.message?.content ?? ""), modeloResolvido: String(j.model ?? p.modelo), reciboId: j.id ?? null, tokensEntrada: j.usage?.prompt_tokens ?? null, tokensSaida: j.usage?.completion_tokens ?? null,
      tokensRaciocinio: j.usage?.completion_tokens_details?.reasoning_tokens ?? null, tokensTotal: j.usage?.total_tokens ?? null,
      // OpenAI é REST sem SDK aqui: o campo de escrita de cache NÃO foi conferido. Sem bloco de detalhes = não repassado (undefined); com bloco e sem o campo = o provedor não informou (null).
      ...(j.usage?.prompt_tokens_details ? { tokensCachePrecoProprio: j.usage.prompt_tokens_details.cache_write_tokens ?? null } : {}) };
  };
}

export const transporteReal = (servico: ServicoIA, permitirLocal = false): Transporte => (servico === "anthropic" ? (p) => anthropic(p, permitirLocal) : servico === "gemini" ? (p) => gemini(p, permitirLocal) : compativelComOpenAI(servico, permitirLocal));
/** As integrações estão presentes no ambiente? (não prova cota nem saldo). */
export function integracaoPresente(servico: ServicoIA): boolean {
  const S = servico.toUpperCase();
  return !!process.env[`AI_INTEGRATIONS_${S}_API_KEY`] && !!process.env[`AI_INTEGRATIONS_${S}_BASE_URL`];
}
