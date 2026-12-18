import { collabAuthHeaders } from "@/lib/collab-auth";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
export type Papel = "paciente" | "dentista" | "protetico" | "gestor" | "lab_b";
export const PAPEIS: { id: Papel; rotulo: string }[] = [
  { id: "paciente", rotulo: "Paciente fictícia" }, { id: "dentista", rotulo: "Dentista (CARA)" },
  { id: "protetico", rotulo: "Protético Anderson (COROA)" }, { id: "gestor", rotulo: "Gestor" }, { id: "lab_b", rotulo: "Laboratório B" },
];
export async function chamar<T = any>(papel: Papel, metodo: "GET" | "POST", caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`${BASE}/api/odonto4d/demo/${caminho}`, { method: metodo, headers: { ...collabAuthHeaders(), "x-odonto4d-papel": papel, ...(corpo ? { "Content-Type": "application/json" } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
  return j as T;
}
