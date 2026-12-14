// PAXMED Odonto — servico de exames, resultados 3D e medicao de consumo.
// A empresa e SEMPRE argumento vindo da sessao do Manager; nenhuma regra de login ou cadastro de empresa vive aqui.
// Sem tarifa, sem saldo e sem limite: o consumo so e MEDIDO (unidades), nunca cobrado nem bloqueado.
import { createHash, randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { classifyExam, maxExamBytes, scanPair, validBinaryStl, validateExamFile } from "./exam-catalog";
import type { ClinicalExam } from "./exam-catalog";

export type Executor = (query: SQL) => Promise<{ rows: any[] }>;
export interface ArmazenamentoOdonto {
  gravar(caminho: string, bytes: Buffer, contentType: string): Promise<void>;
  ler(caminho: string): Promise<Buffer>;
}

export class ErroOdonto extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

const TIPOS_3D = new Set(["glb", "stl_derivado", "segmentacao", "marcacao"]);
const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
const ext = (nome: string): string => (nome.split(".").at(-1) ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";

/** Cliente existe E pertence a empresa da sessao; senao 404 (sem revelar existencia em outra clinica). */
export async function exigirCliente(exec: Executor, empresaId: number, clientId: number): Promise<void> {
  const r = await exec(sql`SELECT 1 FROM clients WHERE id = ${clientId} AND empresa_id = ${empresaId} LIMIT 1`);
  if (r.rows.length === 0) throw new ErroOdonto(404, "Cliente não encontrado nesta clínica.");
}

async function exigirExame(exec: Executor, empresaId: number, exameId: number): Promise<any> {
  const r = await exec(sql`SELECT * FROM odonto_exames WHERE id = ${exameId} AND empresa_id = ${empresaId} LIMIT 1`);
  if (r.rows.length === 0) throw new ErroOdonto(404, "Exame não encontrado nesta clínica.");
  return r.rows[0];
}

export async function medirConsumo(exec: Executor, empresaId: number, exameId: number | null, operacao: string, chave: string, unidades = 1): Promise<void> {
  await exec(sql`INSERT INTO odonto_consumo (empresa_id, exame_id, operacao, unidades, chave_idempotencia)
    VALUES (${empresaId}, ${exameId}, ${operacao}, ${unidades}, ${chave}) ON CONFLICT (empresa_id, chave_idempotencia) DO NOTHING`);
}

export interface EntradaExame { clientId: number; nomeArquivo: string; categoria?: string; notas?: string; bytes: Buffer; criadoPor?: number | null; nomeOrigem?: string; grupoImportacao?: string; dataExame?: string; papel?: string }

export async function registrarExame(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, e: EntradaExame): Promise<{ id: number; categoria: string; sha256: string; duplicado: boolean }> {
  await exigirCliente(exec, empresaId, e.clientId);
  const invalido = validateExamFile(e.nomeArquivo, e.bytes.byteLength);
  if (invalido !== null) throw new ErroOdonto(400, invalido);
  const sugerida = classifyExam(e.nomeArquivo);
  const categoria = e.categoria ?? sugerida.category;
  if (/\.stl$/i.test(e.nomeArquivo)) {
    const ab = e.bytes.buffer.slice(e.bytes.byteOffset, e.bytes.byteOffset + e.bytes.byteLength) as ArrayBuffer;
    const ascii = e.bytes.subarray(0, 5).toString("latin1").toLowerCase() === "solid" && e.bytes.toString("latin1").includes("endsolid");
    if (!ascii && !validBinaryStl(ab)) throw new ErroOdonto(400, "Arquivo STL incompleto ou corrompido.");
  }
  const hash = sha(e.bytes);
  // Mesmo conteudo exato, mesmo cliente e mesmo nome: reenvio nao duplica nem regrava.
  const igual = await exec(sql`SELECT id, categoria FROM odonto_exames WHERE empresa_id = ${empresaId} AND client_id = ${e.clientId} AND sha256 = ${hash} AND nome_arquivo = ${e.nomeArquivo} ORDER BY id LIMIT 1`);
  if (igual.rows.length > 0) return { id: Number(igual.rows[0].id), categoria: igual.rows[0].categoria, sha256: hash, duplicado: true };
  const caminho = `odonto/${empresaId}/${e.clientId}/${randomUUID()}.${ext(e.nomeArquivo)}`;
  await arm.gravar(caminho, e.bytes, "application/octet-stream");
  const r = await exec(sql`INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, notas, criado_por, nome_origem, grupo_importacao, data_exame, papel)
    VALUES (${empresaId}, ${e.clientId}, ${categoria}, ${e.nomeArquivo}, ${e.nomeArquivo}, ${caminho}, ${e.bytes.byteLength}, ${hash}, ${e.notas ?? ""}, ${e.criadoPor ?? null}, ${e.nomeOrigem ?? null}, ${e.grupoImportacao ?? null}, ${e.dataExame ?? null}, ${e.papel ?? null}) RETURNING id`);
  const id = Number(r.rows[0].id);
  await medirConsumo(exec, empresaId, id, "exame_recebido", `exame:${id}`);
  return { id, categoria, sha256: hash, duplicado: false };
}

export async function listarExames(exec: Executor, empresaId: number, clientId: number): Promise<Array<ClinicalExam & { client_id: number; nome_origem: string | null; grupo_importacao: string | null; data_exame: string | null; papel: string | null }>> {
  await exigirCliente(exec, empresaId, clientId);
  const r = await exec(sql`SELECT id::text AS id, categoria AS category, titulo AS title, nome_arquivo AS file_name, storage_path, bytes AS byte_size, status, notas AS notes, created_at::text AS created_at, client_id, nome_origem, grupo_importacao, data_exame, papel
    FROM odonto_exames WHERE empresa_id = ${empresaId} AND client_id = ${clientId} ORDER BY created_at DESC, id DESC LIMIT 200`);
  return r.rows as Array<ClinicalExam & { client_id: number; nome_origem: string | null; grupo_importacao: string | null; data_exame: string | null; papel: string | null }>;
}

export async function lerArquivoExame(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, exameId: number): Promise<{ bytes: Buffer; nome: string }> {
  const ex = await exigirExame(exec, empresaId, exameId);
  return { bytes: await arm.ler(ex.storage_path), nome: ex.nome_arquivo };
}

export type EstadoArcada =
  | { estado: "sem_exame"; superior: null; inferior: null }
  | { estado: "parcial" | "completo"; superior: number | null; inferior: number | null };

/** Localiza o par STL sem inventar geometria faltante: sem exame devolve estado explicito. */
export async function arcadaDoCliente(exec: Executor, empresaId: number, clientId: number): Promise<EstadoArcada> {
  const exames = await listarExames(exec, empresaId, clientId);
  const par = scanPair(exames);
  if (par.upper === null && par.lower === null) return { estado: "sem_exame", superior: null, inferior: null };
  return {
    estado: par.upper !== null && par.lower !== null ? "completo" : "parcial",
    superior: par.upper === null ? null : Number(par.upper.id),
    inferior: par.lower === null ? null : Number(par.lower.id),
  };
}

export async function registrarResultado3d(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, exameId: number, tipo: string, bytes: Buffer): Promise<{ id: number }> {
  const ex = await exigirExame(exec, empresaId, exameId);
  if (!TIPOS_3D.has(tipo)) throw new ErroOdonto(400, "Tipo de resultado 3D inválido.");
  if (bytes.byteLength === 0 || bytes.byteLength > maxExamBytes) throw new ErroOdonto(400, "Resultado 3D vazio ou acima do limite de tamanho.");
  const caminho = `odonto/${empresaId}/${ex.client_id}/resultados/${exameId}-${randomUUID()}.${tipo === "glb" ? "glb" : "bin"}`;
  await arm.gravar(caminho, bytes, "application/octet-stream");
  const r = await exec(sql`INSERT INTO odonto_resultados_3d (empresa_id, exame_id, tipo, storage_path, bytes, sha256)
    VALUES (${empresaId}, ${exameId}, ${tipo}, ${caminho}, ${bytes.byteLength}, ${sha(bytes)}) RETURNING id`);
  const id = Number(r.rows[0].id);
  await medirConsumo(exec, empresaId, exameId, `resultado_3d_${tipo}`, `res3d:${id}`);
  return { id };
}

export async function listarResultados3d(exec: Executor, empresaId: number, exameId: number): Promise<Array<{ id: number; tipo: string; estado: string; bytes: number }>> {
  await exigirExame(exec, empresaId, exameId);
  const r = await exec(sql`SELECT id, tipo, estado, bytes FROM odonto_resultados_3d WHERE empresa_id = ${empresaId} AND exame_id = ${exameId} ORDER BY id`);
  return r.rows.map((x) => ({ id: Number(x.id), tipo: x.tipo, estado: x.estado, bytes: Number(x.bytes) }));
}

export async function lerResultado3d(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, resultadoId: number): Promise<Buffer> {
  const r = await exec(sql`SELECT storage_path FROM odonto_resultados_3d WHERE id = ${resultadoId} AND empresa_id = ${empresaId} LIMIT 1`);
  if (r.rows.length === 0) throw new ErroOdonto(404, "Resultado não encontrado nesta clínica.");
  return arm.ler(r.rows[0].storage_path);
}

export async function resumoConsumo(exec: Executor, empresaId: number): Promise<Array<{ operacao: string; operacoes: number; unidades: number }>> {
  const r = await exec(sql`SELECT operacao, count(*)::int AS operacoes, sum(unidades)::int AS unidades FROM odonto_consumo WHERE empresa_id = ${empresaId} GROUP BY operacao ORDER BY operacao`);
  return r.rows.map((x) => ({ operacao: x.operacao, operacoes: Number(x.operacoes), unidades: Number(x.unidades) }));
}
