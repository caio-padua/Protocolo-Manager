// Persistência privada do Estúdio Facial: arquivos reais do cliente, por clínica, via API autenticada.
import { BASE } from "@/pages/comunicacao/_shared";
import { collabAuthHeaders } from "@/lib/collab-auth";
import type { Vista } from "./tipos";

export type SlotApi = "antes" | "depois" | "cenario" | "exame" | "referencia" | "modelo" | "implante";
export interface ArquivoApi { id: number; slot: SlotApi; vista: Vista | "unica"; tipo: "imagem" | "video" | "modelo3d"; mime: string; nome: string; tomadaEm: string | null; origem: string; bytes: number; sha256: string }

const raiz = (clientId: number) => `${BASE}/api/clients/${clientId}/estudio-facial`;
async function erro(r: Response, padrao: string): Promise<Error> {
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  return new Error(j.error || padrao);
}

export async function listar(clientId: number): Promise<ArquivoApi[]> {
  const r = await fetch(raiz(clientId), { headers: collabAuthHeaders() });
  if (!r.ok) throw await erro(r, "Não foi possível ler os arquivos guardados.");
  return ((await r.json()) as { arquivos: ArquivoApi[] }).arquivos;
}
export async function baixar(clientId: number, id: number): Promise<ArrayBuffer> {
  const r = await fetch(`${raiz(clientId)}/${id}/arquivo`, { headers: collabAuthHeaders() });
  if (!r.ok) throw await erro(r, "Não foi possível abrir o arquivo guardado.");
  return r.arrayBuffer();
}
export async function enviar(clientId: number, slot: SlotApi, vista: Vista | "unica", bytes: ArrayBuffer, nome: string, extra: { tomadaEm?: string; origem?: string } = {}): Promise<ArquivoApi> {
  const f = new FormData();
  f.append("slot", slot); f.append("vista", vista);
  if (extra.tomadaEm) f.append("tomadaEm", extra.tomadaEm);
  if (extra.origem) f.append("origem", extra.origem);
  f.append("file", new Blob([bytes]), nome);
  const r = await fetch(raiz(clientId), { method: "POST", headers: collabAuthHeaders(), body: f });
  if (!r.ok) throw await erro(r, "Não foi possível guardar o arquivo.");
  return r.json();
}
export async function atualizar(clientId: number, id: number, p: { tomadaEm?: string; origem?: string }): Promise<void> {
  const r = await fetch(`${raiz(clientId)}/${id}`, { method: "PATCH", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(p) });
  if (!r.ok) throw await erro(r, "Não foi possível atualizar.");
}
export async function remover(clientId: number, id: number): Promise<void> {
  const r = await fetch(`${raiz(clientId)}/${id}`, { method: "DELETE", headers: collabAuthHeaders() });
  if (!r.ok) throw await erro(r, "Não foi possível remover.");
}
