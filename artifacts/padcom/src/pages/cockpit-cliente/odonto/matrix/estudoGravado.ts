// Estudos do MATRIX gravados no servidor (lente e implante de ESTUDO, por cliente e arcada). Só parâmetros, nunca malha.
// Cada gravação é uma versão nova; nada é apagado. Sem cobrança, sem envio, sem IA.
import { createContext, useContext } from "react";
import type { BufferGeometry } from "three";
import type { Draft } from "@/motor-dresteves/components/odontogram/piece-state";
import { BASE_REFORM } from "@/motor-dresteves/lib/veneer-reform";
import type { PlacedImplant } from "@/motor-dresteves/lib/implants";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
/** Quem é o cliente aberto (vem da tela do odontograma). Sem cliente, o MATRIX funciona sem gravar. */
export const ClienteOdontoContexto = createContext<number | null>(null);
export const useClienteOdonto = (): number | null => useContext(ClienteOdontoContexto);

export interface EstudoMatrix { rascunhos: Record<string, Draft>; implantes: Record<string, PlacedImplant> }
export interface VersaoGravada { id: number; versao: number; nome: string; criado_em: string; payload: EstudoMatrix }

async function impressao(g: BufferGeometry | undefined): Promise<string> {
  if (!g) return "nenhum";
  const a = g.getAttribute("position").array as Float32Array;
  const h = await crypto.subtle.digest("SHA-256", new Float32Array(a).buffer as ArrayBuffer);
  return Array.from(new Uint8Array(h).slice(0, 8), (x) => x.toString(16).padStart(2, "0")).join("");
}
/** Identifica a arcada pelo CONTEÚDO do STL (não pelo nome): outro exame nunca recebe estudo alheio. */
export async function chaveDaArcada(sup: BufferGeometry | undefined, inf: BufferGeometry | undefined): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) throw new Error("Este navegador não permite identificar a arcada com segurança.");
  return `sup:${await impressao(sup)}|inf:${await impressao(inf)}`;
}

const igualAoBase = (d: Draft): boolean => d.versions.length === 0 && JSON.stringify(d.design) === JSON.stringify(BASE_REFORM);
/** Só o que foi mexido: rascunho que ainda é o desenho base e sem versões não vira linha gravada. */
export function montarEstudo(rascunhos: Record<string, Draft>, implantes: Record<number, PlacedImplant>): EstudoMatrix {
  const r: Record<string, Draft> = {};
  for (const [k, d] of Object.entries(rascunhos)) if (!igualAoBase(d)) r[k] = { design: d.design, versions: [...d.versions] };
  const i: Record<string, PlacedImplant> = {};
  for (const [k, v] of Object.entries(implantes)) i[k] = v;
  return { rascunhos: r, implantes: i };
}
export const estudoVazio = (e: EstudoMatrix): boolean => Object.keys(e.rascunhos).length === 0 && Object.keys(e.implantes).length === 0;

async function ler(r: Response): Promise<unknown> {
  const corpo = await r.json().catch(() => null) as { error?: string } | null;
  if (!r.ok) throw new Error(corpo?.error ?? `Falha ${String(r.status)} ao falar com o servidor.`);
  return corpo;
}
export async function listarEstudos(clienteId: number, chave: string): Promise<VersaoGravada[]> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${String(clienteId)}/estudos-matrix?arcada=${encodeURIComponent(chave)}`, { headers: collabAuthHeaders() });
  return ((await ler(r)) as { estudos: VersaoGravada[] }).estudos;
}
export async function gravarEstudo(clienteId: number, chave: string, estudo: EstudoMatrix): Promise<{ versao: number; repetido: boolean }> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${String(clienteId)}/estudos-matrix`, { method: "POST", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ arcada: chave, estudo }) });
  return (await ler(r)) as { versao: number; repetido: boolean };
}
export const dataBR = (iso: string): string => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
