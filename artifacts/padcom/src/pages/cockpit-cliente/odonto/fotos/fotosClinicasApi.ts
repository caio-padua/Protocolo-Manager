// Cliente das rotas /api/odonto/clientes/:id/fotos-clinicas. A clínica vem da sessão no servidor, nunca daqui.
import { useQuery } from "@tanstack/react-query";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface VistaFoto { id: string; rotulo: string }
export interface GrupoFotos { id: string; rotulo: string; vistas: VistaFoto[] }
export interface FotoClinica {
  id: number; vista: string; vistaRotulo: string; grupo: string; dataFoto: string; nomeOrigem: string | null; bytes: number; criadoEm: string;
}
export interface PropostaIaFoto { vista: string; vistaRotulo: string | null; confianca: number; evidencia: string; ambigua: boolean; alternativa: string | null; estado: string }
export interface FotoNaoClassificada { id: number; dataFoto: string | null; nomeOrigem: string | null; bytes: number; criadoEm: string; propostaIa?: PropostaIaFoto | null }
export interface ListaFotos { grupos: GrupoFotos[]; fotos: FotoClinica[]; naoClassificadas?: FotoNaoClassificada[] }

export const TIPOS_ACEITOS = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_FOTO_MB = 20;

async function erro(r: Response): Promise<Error> {
  const c = await r.json().catch(() => ({})) as { error?: string };
  return new Error(c.error ?? `Erro ${r.status}`);
}

export async function listarFotosClinicas(clientId: number, signal?: AbortSignal): Promise<ListaFotos> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/fotos-clinicas`, { headers: collabAuthHeaders(), signal });
  if (!r.ok) throw await erro(r);
  return (await r.json()) as ListaFotos;
}

export function useFotosClinicas(clientId: number) {
  return useQuery<ListaFotos>({
    queryKey: ["odonto-fotos-clinicas", clientId],
    queryFn: ({ signal }) => listarFotosClinicas(clientId, signal),
    retry: false,
  });
}

export async function enviarFotoClinica(clientId: number, o: { arquivo: File; vista: string; dataFoto: string }): Promise<{ id: number; duplicado: boolean }> {
  const q = new URLSearchParams({ vista: o.vista, dataFoto: o.dataFoto, nomeOrigem: o.arquivo.name });
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/fotos-clinicas?${q}`, {
    method: "POST", headers: collabAuthHeaders({ "Content-Type": "application/octet-stream" }), body: await o.arquivo.arrayBuffer(),
  });
  if (!r.ok) throw await erro(r);
  return (await r.json()) as { id: number; duplicado: boolean };
}

export async function classificarVistaFoto(clientId: number, fotoId: number, vista: string): Promise<void> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/fotos-clinicas/${fotoId}/vista`, { method: "PATCH", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ vista }) });
  if (!r.ok) throw await erro(r);
}

/** Imagem autenticada: o navegador não envia o cabeçalho de sessão em <img>, então busca-se como blob. */
export async function baixarImagemFoto(clientId: number, fotoId: number, signal?: AbortSignal): Promise<Blob> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/fotos-clinicas/${fotoId}/imagem`, { headers: collabAuthHeaders(), signal });
  if (!r.ok) throw await erro(r);
  return r.blob();
}

/** AAAA-MM-DD -> DD/MM/AAAA (sem passar por Date, para não deslocar o dia por fuso). */
export function dataBR(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export const hojeISO = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Valida antes de enviar (o servidor valida de novo): devolve o motivo ou null. */
export function motivoRecusa(arquivo: File | null, vista: string, dataFoto: string): string | null {
  if (!vista) return "Escolha a vista da foto.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataFoto)) return "Informe a data da foto.";
  if (dataFoto > hojeISO()) return "A data da foto não pode ser futura.";
  if (!arquivo) return "Escolha o arquivo da foto.";
  if (!(TIPOS_ACEITOS as readonly string[]).includes(arquivo.type)) return "Formato aceito: JPG, PNG ou WebP.";
  if (arquivo.size === 0 || arquivo.size > MAX_FOTO_MB * 1024 * 1024) return `Envie uma foto de até ${MAX_FOTO_MB} MB.`;
  return null;
}
