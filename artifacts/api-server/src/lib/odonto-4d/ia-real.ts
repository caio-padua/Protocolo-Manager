// Revisão por IA REAL (Anthropic via integração do Replit) dos PARÂMETROS sintéticos de uma lente.
// Entrada: apenas números fictícios do caso demonstrativo (texto estruturado, SEM imagem e SEM dado de paciente real).
// Saída: observações de engenharia de fabricação; NUNCA diagnóstico. Mede modelo, tokens e latência.
import { requireAiTenant, logAiUsage } from "../ai-central";

export const MODELO_IA = "claude-haiku-5-5";
export interface MedicaoIA { modelo: string; tokensEntrada: number; tokensSaida: number; latenciaMs: number; modo: "real" }
export interface RevisaoIA { observacoes: { regiao: string; severidade: "info" | "atencao" | "critico"; texto: string }[]; medicao: MedicaoIA }
export type MotorIA = (fdi: number, parametros: Record<string, unknown>, empresaId: number) => Promise<RevisaoIA>;

const PROMPT = `Você revisa PARÂMETROS de fabricação de uma lente de contato dental cerâmica FICTÍCIA (demonstração de software).
Não faça diagnóstico e não invente medidas. Compare apenas com a regra: espessura mínima validada da máquina = 0,30 mm.
No máximo 4 observações, cada uma com até 20 palavras. Responda SOMENTE JSON: {"observacoes":[{"regiao":"incisal|meio|cervical|distal|geral","severidade":"info|atencao|critico","texto":"frase curta em português"}]}`;

let cliente: any = null;
async function obter() {
  if (cliente) return cliente;
  const apiKey = process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY, baseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL;
  if (!apiKey || !baseURL) throw new Error("IA real indisponível: integração Anthropic não configurada neste ambiente.");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  cliente = new Anthropic({ apiKey, baseURL });
  return cliente;
}
export const motorIAReal: MotorIA = async (fdi, parametros, empresaId) => {
  const c = await obter();
  const { headers } = requireAiTenant(empresaId, "other");
  const t0 = Date.now();
  const msg = await c.messages.create({ model: MODELO_IA, max_tokens: 2000, messages: [{ role: "user", content: `${PROMPT}\n\nDente ${fdi}. Parâmetros (mm):\n${JSON.stringify(parametros)}` }] }, { headers });
  const latenciaMs = Date.now() - t0;
  void logAiUsage({ empresaId, provider: "anthropic", tipo: "other", inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens });
  const bruto = (msg.content as any[]).flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const ini = bruto.indexOf("{"), fim = bruto.lastIndexOf("}");
  let j: any; try { j = JSON.parse(bruto.slice(ini, fim + 1)); } catch { throw Object.assign(new Error("Resposta da IA ilegível; nada foi cobrado e nenhuma observação foi inventada."), { status: 502 }); }
  const obs = Array.isArray(j.observacoes) ? j.observacoes.filter((o: any) => o && typeof o.texto === "string").slice(0, 6).map((o: any) => ({ regiao: String(o.regiao ?? "geral"), severidade: ["info", "atencao", "critico"].includes(o.severidade) ? o.severidade : "info", texto: String(o.texto).slice(0, 300) })) : [];
  return { observacoes: obs, medicao: { modelo: MODELO_IA, tokensEntrada: msg.usage.input_tokens, tokensSaida: msg.usage.output_tokens, latenciaMs, modo: "real" } };
};
