// Linha Única gravada no servidor (casos sintéticos, uma versão por gravação; nada é apagado). Só envia o caso: o servidor recalcula a validação.
import { lerCaso, type CasoLinha, type Validacao } from "@workspace/linha-unica";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
export interface VersaoLinha { id: number; versao: number; nome: string; criado_em: string; impressao: string; caso: CasoLinha; validacao: Validacao }

async function ler(r: Response): Promise<unknown> {
  const corpo = await r.json().catch(() => null) as { error?: string } | null;
  if (!r.ok) throw new Error(corpo?.error ?? `Falha ${String(r.status)} ao falar com o servidor.`);
  return corpo;
}
/** Texto exato que o servidor devolve para caso ainda inexistente na clínica (lib/odonto/linha-unica.ts). */
export const CASO_NOVO = "Caso não encontrado nesta clínica.";
const rota = (chave: string) => `${BASE}/api/odonto/linha-unica/casos/${encodeURIComponent(chave)}/versoes`;

export async function listarVersoes(chave: string): Promise<VersaoLinha[]> {
  const r = await fetch(rota(chave), { headers: collabAuthHeaders() });
  if (r.status === 404 && ((await r.clone().json().catch(() => null)) as { error?: string } | null)?.error === CASO_NOVO) return []; // caso ainda não gravado nesta clínica (qualquer outro 404 é erro de verdade)
  const l = ((await ler(r)) as { versoes: Array<{ id: number; versao: number; nome: string; criado_em: string; impressao: string; payload: unknown; validacao: Validacao }> }).versoes;
  return l.map((v) => ({ id: v.id, versao: v.versao, nome: v.nome, criado_em: v.criado_em, impressao: v.impressao, caso: lerCaso(v.payload), validacao: v.validacao }));
}
export async function gravarVersao(caso: CasoLinha, nome?: string): Promise<{ versao: number; repetido: boolean; validacao: Validacao }> {
  const r = await fetch(rota(caso.chave), { method: "POST", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ nome, caso }) });
  return (await ler(r)) as { versao: number; repetido: boolean; validacao: Validacao };
}
export const dataBR = (iso: string): string => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
