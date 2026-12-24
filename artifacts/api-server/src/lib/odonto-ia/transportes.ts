// PX-E1-24F: transportes de IA por serviço (Anthropic, Gemini, OpenAI, OpenRouter) pelas integrações já autorizadas do Replit.
// Cada transporte devolve texto + RECIBO REAL do serviço (id da resposta, modelo resolvido, uso em tokens). Nada aqui decide limite de custo, escopo ou gravação:
// isso é da rodada (rodada-e1.ts). Chaves e endereços vêm só do ambiente; nada é lido do corpo de requisição e nada é escrito em log.
import { requireAiTenant } from "../ai-central";

export type ServicoIA = "anthropic" | "gemini" | "openai" | "openrouter";
export const SERVICOS_IA: readonly ServicoIA[] = ["anthropic", "gemini", "openai", "openrouter"];
export interface ImagemIA { mime: string; base64: string }
export interface PedidoTransporte { empresaId: number; modelo: string; sistema: string; usuario: string; imagens: ImagemIA[]; maxTokens: number; sinal: AbortSignal }
export interface RespostaTransporte { texto: string; modeloResolvido: string; reciboId: string | null; tokensEntrada: number | null; tokensSaida: number | null }
export type Transporte = (p: PedidoTransporte) => Promise<RespostaTransporte>;

/** `definitivo` = o serviço respondeu que NÃO processou (credencial, cota, pedido inválido): nada foi cobrado, a reserva pode ser devolvida. Sem `definitivo` o resultado é INCERTO. */
export class ErroTransporte extends Error {
  constructor(message: string, public readonly definitivo: boolean, public readonly http?: number) { super(message); }
}
const trecho = (t: string) => t.replace(/[A-Za-z0-9_\-]{24,}/g, "[oculto]").slice(0, 200);

function ambiente(servico: ServicoIA): { chave: string; base: string } {
  const S = servico.toUpperCase();
  const chave = process.env[`AI_INTEGRATIONS_${S}_API_KEY`], base = process.env[`AI_INTEGRATIONS_${S}_BASE_URL`];
  if (!chave || !base) throw new ErroTransporte(`integração ${servico} não configurada neste ambiente`, true);
  return { chave, base: base.replace(/\/+$/, "") };
}
const classificar = (http: number, corpo: string): ErroTransporte => new ErroTransporte(`${http}: ${trecho(corpo)}`, http >= 400 && http < 500 && http !== 408 && http !== 409 && http !== 429 ? true : http === 429 ? true : false, http);

async function anthropic(p: PedidoTransporte): Promise<RespostaTransporte> {
  const { chave, base } = ambiente("anthropic");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const c = new Anthropic({ apiKey: chave, baseURL: base, maxRetries: 0 });
  const { headers } = requireAiTenant(p.empresaId, "other");
  try {
    const msg = await c.messages.create({
      model: p.modelo, max_tokens: p.maxTokens, system: p.sistema,
      messages: [{ role: "user", content: [...p.imagens.map((i) => ({ type: "image" as const, source: { type: "base64" as const, media_type: i.mime as "image/png", data: i.base64 } })), { type: "text" as const, text: p.usuario }] }],
    }, { headers, signal: p.sinal });
    return { texto: (msg.content as any[]).flatMap((b) => (b.type === "text" ? [b.text as string] : [])).join(""), modeloResolvido: msg.model, reciboId: msg.id, tokensEntrada: msg.usage.input_tokens, tokensSaida: msg.usage.output_tokens };
  } catch (e: any) {
    if (typeof e?.status === "number") throw classificar(e.status, String(e.message ?? ""));
    throw new ErroTransporte(`falha de rede ou tempo esgotado (${trecho(String(e?.message ?? e))})`, false);
  }
}

async function gemini(p: PedidoTransporte): Promise<RespostaTransporte> {
  const { chave, base } = ambiente("gemini");
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: chave, httpOptions: { apiVersion: "", baseUrl: base } });
  const { headers } = requireAiTenant(p.empresaId, "other");
  try {
    const r: any = await ai.models.generateContent({
      model: p.modelo,
      contents: [{ role: "user", parts: [...p.imagens.map((i) => ({ inlineData: { mimeType: i.mime, data: i.base64 } })), { text: p.usuario }] }],
      config: { systemInstruction: p.sistema, maxOutputTokens: p.maxTokens, abortSignal: p.sinal, httpOptions: { headers } },
    });
    return { texto: String(r.text ?? ""), modeloResolvido: String(r.modelVersion ?? p.modelo), reciboId: r.responseId ?? null, tokensEntrada: r.usageMetadata?.promptTokenCount ?? null, tokensSaida: r.usageMetadata?.candidatesTokenCount ?? null };
  } catch (e: any) {
    const http = typeof e?.status === "number" ? e.status : typeof e?.code === "number" ? e.code : null;
    if (http) throw classificar(http, String(e.message ?? ""));
    throw new ErroTransporte(`falha de rede ou tempo esgotado (${trecho(String(e?.message ?? e))})`, false);
  }
}

function compativelComOpenAI(servico: "openai" | "openrouter"): Transporte {
  return async (p) => {
    const { chave, base } = ambiente(servico);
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
    return { texto: String(j.choices?.[0]?.message?.content ?? ""), modeloResolvido: String(j.model ?? p.modelo), reciboId: j.id ?? null, tokensEntrada: j.usage?.prompt_tokens ?? null, tokensSaida: j.usage?.completion_tokens ?? null };
  };
}

export const transporteReal = (servico: ServicoIA): Transporte => (servico === "anthropic" ? anthropic : servico === "gemini" ? gemini : compativelComOpenAI(servico));
/** As integrações estão presentes no ambiente? (não prova cota nem saldo). */
export function integracaoPresente(servico: ServicoIA): boolean {
  const S = servico.toUpperCase();
  return !!process.env[`AI_INTEGRATIONS_${S}_API_KEY`] && !!process.env[`AI_INTEGRATIONS_${S}_BASE_URL`];
}
