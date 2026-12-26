// Cliente das rotas /api/odonto (sessão do colaborador; a clínica vem do servidor, nunca daqui).
import { collabAuthHeaders } from "@/lib/collab-auth";
import type { ItemImportado } from "./importacaoArcada";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface ExameSalvo {
  id: string; category: string; title: string; file_name: string | null; byte_size: number | null; created_at: string;
  nome_origem: string | null; data_exame: string | null; papel: string | null; grupo_importacao: string | null;
}

async function erro(r: Response): Promise<Error> {
  const c = await r.json().catch(() => ({})) as { error?: string };
  return new Error(c.error ?? `Erro ${r.status}`);
}

export async function listarSalvos(clientId: number): Promise<ExameSalvo[]> {
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/exames`, { headers: collabAuthHeaders() });
  if (!r.ok) throw await erro(r);
  return ((await r.json()) as { exames: ExameSalvo[] }).exames;
}

export async function gravarArquivo(clientId: number, o: {
  nome: string; bytes: ArrayBuffer; categoria?: string; nomeOrigem?: string; grupo: string; dataExame?: string; papel?: string;
}): Promise<{ id: number; duplicado: boolean }> {
  const q = new URLSearchParams({ nome: o.nome, grupo: o.grupo });
  if (o.categoria) q.set("categoria", o.categoria);
  if (o.nomeOrigem) q.set("nomeOrigem", o.nomeOrigem);
  if (o.dataExame) q.set("dataExame", o.dataExame);
  if (o.papel) q.set("papel", o.papel);
  const r = await fetch(`${BASE}/api/odonto/clientes/${clientId}/exames?${q}`, {
    method: "POST", headers: collabAuthHeaders({ "Content-Type": "application/octet-stream" }), body: o.bytes,
  });
  if (!r.ok) throw await erro(r);
  return (await r.json()) as { id: number; duplicado: boolean };
}

export async function baixarSalvo(id: string): Promise<ArrayBuffer> {
  const r = await fetch(`${BASE}/api/odonto/exames/${id}/arquivo`, { headers: collabAuthHeaders() });
  if (!r.ok) throw await erro(r);
  return r.arrayBuffer();
}

/** Grava o ZIP original inteiro e, em seguida, cada arquivo renomeado, todos no mesmo grupo de importação. */
export async function gravarImportacao(
  clientId: number, zip: { nome: string; bytes: ArrayBuffer } | null, itens: ItemImportado[],
  progresso: (feito: number, total: number) => void,
): Promise<{ gravados: number; jaExistiam: number; falhas: string[] }> {
  const grupo = crypto.randomUUID();
  const total = itens.length + (zip ? 1 : 0);
  let feito = 0, gravados = 0, jaExistiam = 0;
  const falhas: string[] = [];
  const conta = (d: boolean) => { if (d) jaExistiam++; else gravados++; progresso(++feito, total); };
  if (zip) conta((await gravarArquivo(clientId, { nome: zip.nome, bytes: zip.bytes, categoria: "scan", grupo, nomeOrigem: zip.nome, papel: "ZIP ORIGINAL" })).duplicado);
  for (const it of itens) {
    // Uma falha não aborta os demais: cada arquivo é tentado e a falha é declarada, nunca engolida.
    try {
      conta((await gravarArquivo(clientId, {
        nome: it.nomeNovo, bytes: it.bytes, categoria: it.extensao === "pdf" ? "request" : "scan",
        grupo, nomeOrigem: `${it.nomeOriginal} (dentro de ${it.origem})`, dataExame: it.dataExame, papel: it.papel,
      })).duplicado);
    } catch (e) { falhas.push(`${it.nomeNovo}: ${(e as Error).message}`); progresso(++feito, total); }
  }
  return { gravados, jaExistiam, falhas };
}
