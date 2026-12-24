// PAXMED Odonto — servico de exames, resultados 3D e medicao de consumo.
// A empresa e SEMPRE argumento vindo da sessao do Manager; nenhuma regra de login ou cadastro de empresa vive aqui.
// Sem tarifa, sem saldo e sem limite: o consumo so e MEDIDO (unidades), nunca cobrado nem bloqueado.
import { createHash, randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { validarStlParaGravacao } from "./stl-sem-cor";
import { lerGlb } from "./glb-leitura";
import { classifyExam, maxExamBytes, scanPair, validateExamFile } from "./exam-catalog";
import type { ClinicalExam } from "./exam-catalog";
import { visivelParaEmpresa } from "../exames-cofre/visibilidade";

export type Executor = (query: SQL) => Promise<{ rows: any[] }>;
export interface ArmazenamentoOdonto {
  gravar(caminho: string, bytes: Buffer, contentType: string): Promise<void>;
  ler(caminho: string): Promise<Buffer>;
}

export class ErroOdonto extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

const ZIP_MAX_ENTRADAS = 60;
const ZIP_MAX_DESCOMPACTADO = 300 * 1024 * 1024;

/** Confere a estrutura do ZIP sem descompactar: diretorio central legivel, limites e nomes seguros. */
export function validarZip(b: Buffer): void {
  const recusa = (m: string): never => { throw new ErroOdonto(400, `ZIP inválido: ${m}`); };
  if (b.byteLength < 22 || b.readUInt32LE(0) !== 0x04034b50) recusa("assinatura não reconhecida.");
  let eocd = -1;
  for (let i = b.byteLength - 22; i >= Math.max(0, b.byteLength - 22 - 65535); i--) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) recusa("fim do arquivo ausente ou truncado.");
  const total = b.readUInt16LE(eocd + 10), tamCd = b.readUInt32LE(eocd + 12), offCd = b.readUInt32LE(eocd + 16);
  if (total === 0 || total > ZIP_MAX_ENTRADAS) recusa(`número de entradas fora do limite (máximo ${ZIP_MAX_ENTRADAS}).`);
  if (offCd + tamCd > eocd) recusa("diretório central fora dos limites.");
  let pos = offCd, soma = 0;
  for (let n = 0; n < total; n++) {
    if (pos + 46 > b.byteLength || b.readUInt32LE(pos) !== 0x02014b50) recusa("diretório central corrompido.");
    const flags = b.readUInt16LE(pos + 8), comp = b.readUInt32LE(pos + 20), desc = b.readUInt32LE(pos + 24);
    const nl = b.readUInt16LE(pos + 28), el = b.readUInt16LE(pos + 30), cl = b.readUInt16LE(pos + 32), off = b.readUInt32LE(pos + 42);
    if (pos + 46 + nl > b.byteLength) recusa("nome de entrada truncado.");
    const nome = b.subarray(pos + 46, pos + 46 + nl).toString("utf8");
    if (flags & 1) recusa("arquivo protegido por senha.");
    if (nome.startsWith("/") || /(^|[\\/])\.\.([\\/]|$)/.test(nome) || /^[a-z]:/i.test(nome)) recusa("caminho de entrada inseguro.");
    if (off + comp > offCd) recusa("entrada fora dos limites.");
    soma += desc;
    if (soma > ZIP_MAX_DESCOMPACTADO) recusa("tamanho descompactado acima do limite.");
    pos += 46 + nl + el + cl;
  }
}

const TIPOS_3D = new Set(["glb", "stl_derivado", "segmentacao", "marcacao"]);
const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
/** Hash SHA-256 em hexadecimal minúsculo: o mesmo cálculo que grava o exame, reutilizado para conferir arquivo relido. */
export const sha256Hex = sha;
const ext = (nome: string): string => (nome.split(".").at(-1) ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8) || "bin";

/** Cliente existe E pertence a empresa da sessao; senao 404 (sem revelar existencia em outra clinica). */
export async function exigirCliente(exec: Executor, empresaId: number, clientId: number): Promise<void> {
  const r = await exec(sql`SELECT 1 FROM clients WHERE id = ${clientId} AND empresa_id = ${empresaId} LIMIT 1`);
  if (r.rows.length === 0) throw new ErroOdonto(404, "Cliente não encontrado nesta clínica.");
}

async function exigirExame(exec: Executor, empresaId: number, exameId: number): Promise<any> {
  const r = await exec(sql`SELECT * FROM odonto_exames x WHERE x.id = ${exameId} AND x.empresa_id = ${empresaId} AND ${visivelParaEmpresa('x', empresaId)} LIMIT 1`);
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
    // E1: porta única do STL, ANTES de reservar ou gravar qualquer coisa: geometria válida primeiro, política de cor depois (cor vai em PLY ou OBJ separado).
    const v = validarStlParaGravacao(e.bytes);
    if (!v.ok) throw new ErroOdonto(v.status, v.mensagem);
  }
  if (/\.zip$/i.test(e.nomeArquivo)) validarZip(e.bytes);
  const hash = sha(e.bytes);
  const caminho = `odonto/${empresaId}/${e.clientId}/${randomUUID()}.${ext(e.nomeArquivo)}`;
  // Reserva primeiro no banco (indice unico empresa+cliente+sha+nome): reenvio, inclusive simultaneo,
  // nao duplica e nao grava objeto novo; o objeto so e gravado por quem ganhou a reserva.
  const r = await exec(sql`INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, notas, criado_por, nome_origem, grupo_importacao, data_exame, papel)
    VALUES (${empresaId}, ${e.clientId}, ${categoria}, ${e.nomeArquivo}, ${e.nomeArquivo}, ${caminho}, ${e.bytes.byteLength}, ${hash}, ${e.notas ?? ""}, ${e.criadoPor ?? null}, ${e.nomeOrigem ?? null}, ${e.grupoImportacao ?? null}, ${e.dataExame ?? null}, ${e.papel ?? null})
    ON CONFLICT (empresa_id, client_id, sha256, nome_arquivo) DO NOTHING RETURNING id`);
  if (r.rows.length === 0) {
    const igual = await exec(sql`SELECT id, categoria FROM odonto_exames WHERE empresa_id = ${empresaId} AND client_id = ${e.clientId} AND sha256 = ${hash} AND nome_arquivo = ${e.nomeArquivo} ORDER BY id LIMIT 1`);
    return { id: Number(igual.rows[0].id), categoria: igual.rows[0].categoria, sha256: hash, duplicado: true };
  }
  const id = Number(r.rows[0].id);
  try {
    await arm.gravar(caminho, e.bytes, "application/octet-stream");
  } catch (erro) {
    await exec(sql`DELETE FROM odonto_exames WHERE id = ${id} AND empresa_id = ${empresaId}`); // sem registro sem objeto
    throw erro;
  }
  await medirConsumo(exec, empresaId, id, "exame_recebido", `exame:${id}`);
  return { id, categoria, sha256: hash, duplicado: false };
}

export async function listarExames(exec: Executor, empresaId: number, clientId: number): Promise<Array<ClinicalExam & { client_id: number; nome_origem: string | null; grupo_importacao: string | null; data_exame: string | null; papel: string | null }>> {
  await exigirCliente(exec, empresaId, clientId);
  const r = await exec(sql`SELECT id::text AS id, categoria AS category, titulo AS title, nome_arquivo AS file_name, storage_path, bytes AS byte_size, status, notas AS notes, created_at::text AS created_at, client_id, nome_origem, grupo_importacao, data_exame, papel
    FROM odonto_exames x WHERE x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND ${visivelParaEmpresa('x', empresaId)}
    AND NOT (x.categoria = 'photo' AND x.nome_arquivo LIKE 'foto-clinica-%') -- fotos clínicas têm galeria própria (Imagens → Fotos Clínicas)
    ORDER BY created_at DESC, id DESC LIMIT 200`);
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

export const FINALIDADES_GLB = ["glb1", "glb2", "glb3", "glb4"] as const;
/** PX-E1-24G: papel de cada camada REAL do GLB, declarado no envio autenticado e conferido pelo servidor contra o arquivo. glb2: dente + gengiva; glb4: uma peça + contexto. NOME de malha não vale como papel. */
export type PapelCamada = "dente" | "gengiva" | "peca" | "contexto";
export interface CamadaPapel { malha: number; papel: PapelCamada }
export interface OpcoesResultado3d { finalidade?: string; camadasPapeis?: CamadaPapel[] }
export function validarCamadasPapeis(finalidade: string | undefined, bytes: Buffer, papeis: CamadaPapel[]): string | null {
  if (finalidade !== "glb2" && finalidade !== "glb4") return "papéis de camada só existem para glb2 (dente e gengiva) e glb4 (peça e contexto)";
  if (!Array.isArray(papeis) || papeis.length === 0 || papeis.length > 16) return "lista de papéis vazia ou longa demais";
  const g = lerGlb(bytes, { incluirTriangulos: false });
  if (!g.valido) return `GLB não verificável para declarar camadas (${g.motivo})`;
  const reais = new Set(g.camadasReais.map((c) => c.malha));
  const vistos = new Set<number>();
  for (const x of papeis) {
    if (!x || !Number.isInteger(x.malha) || !reais.has(x.malha)) return `a malha ${String(x?.malha)} não é uma camada real deste arquivo`;
    if (vistos.has(x.malha)) return `a malha ${x.malha} foi declarada duas vezes`;
    vistos.add(x.malha);
    const validos = finalidade === "glb2" ? ["dente", "gengiva"] : ["peca", "contexto"];
    if (!validos.includes(x.papel)) return `papel "${String(x.papel)}" inválido para ${finalidade} (use ${validos.join(" ou ")})`;
  }
  if (vistos.size !== reais.size) return "toda camada real precisa de papel declarado (nenhuma fica sem papel)";
  const conta = (p: string) => papeis.filter((x) => x.papel === p).length;
  if (finalidade === "glb2" && (conta("dente") !== 1 || conta("gengiva") !== 1)) return "glb2 exige exatamente uma camada de dente e uma de gengiva";
  if (finalidade === "glb4" && conta("peca") !== 1) return "glb4 exige exatamente uma camada de peça";
  return null;
}

/** Parâmetros do manifesto que existem no banco; banco sem a tabela (ou sem a linha) devolve mapa vazio e o comportamento do E1 continua. */
async function parametrosOpcionais(exec: Executor): Promise<Map<string, number>> {
  const t = await exec(sql`SELECT to_regclass('odonto_manifesto_parametros') IS NOT NULL AS existe`);
  if (!t.rows[0]?.existe) return new Map();
  const r = await exec(sql`SELECT chave, valor::float8 AS valor FROM odonto_manifesto_parametros WHERE ativo`);
  return new Map(r.rows.map((x) => [String(x.chave), Number(x.valor)]));
}

/**
 * Grava um resultado 3D. PX-ODONTO-08-R3:
 *  - GLB cujo arquivo é INVÁLIDO (truncado, número não finito ou limites mínimo/máximo declarados que não batem com os vértices reais) é recusado ANTES de gravar
 *    e ANTES de medir consumo, enquanto o parâmetro glb_recusar_invalido_no_envio estiver em 1 (reversível). GLB só "não verificável" continua aceito (visualizável).
 *  - Com `finalidade` (glb1 a glb4): o servidor lê os bytes REAIS do exame pai (que precisa ser um STL válido do mesmo cliente e da mesma clínica), recalcula o hash
 *    e grava finalidade + origem_sha256. Nada disso vem do cliente além do nome da finalidade.
 */
export async function registrarResultado3d(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, exameId: number, tipo: string, bytes: Buffer, opcoes: OpcoesResultado3d = {}): Promise<{ id: number }> {
  const ex = await exigirExame(exec, empresaId, exameId);
  if (!TIPOS_3D.has(tipo)) throw new ErroOdonto(400, "Tipo de resultado 3D inválido.");
  if (bytes.byteLength === 0 || bytes.byteLength > maxExamBytes) throw new ErroOdonto(400, "Resultado 3D vazio ou acima do limite de tamanho.");
  const finalidade = opcoes.finalidade;
  if (finalidade !== undefined) {
    if (!(FINALIDADES_GLB as readonly string[]).includes(finalidade)) throw new ErroOdonto(400, `Finalidade inválida. Use uma de: ${FINALIDADES_GLB.join(", ")}.`);
    if (tipo !== "glb") throw new ErroOdonto(400, "Finalidade só existe para resultado do tipo glb.");
  }
  let origemSha: string | null = null;
  if (opcoes.camadasPapeis !== undefined) {
    if (tipo !== "glb") throw new ErroOdonto(400, "Papéis de camada só existem para resultado do tipo glb.");
    const motivo = validarCamadasPapeis(finalidade, bytes, opcoes.camadasPapeis);
    if (motivo) throw new ErroOdonto(400, `Papéis de camada recusados: ${motivo}.`);
  }
  if (tipo === "glb") {
    const params = await parametrosOpcionais(exec);
    if (params.get("glb_recusar_invalido_no_envio") === 1) {
      const g = lerGlb(bytes, { limites: {
        ...(params.has("glb_max_bytes") ? { maxBytes: params.get("glb_max_bytes")! } : {}), ...(params.has("glb_max_json_bytes") ? { maxJsonBytes: params.get("glb_max_json_bytes")! } : {}),
        ...(params.has("glb_max_nos") ? { maxNos: params.get("glb_max_nos")! } : {}), ...(params.has("glb_max_acessores") ? { maxAcessores: params.get("glb_max_acessores")! } : {}),
        ...(params.has("glb_max_vertices") ? { maxVertices: params.get("glb_max_vertices")! } : {}),
      } });
      if (g.estado === "invalido") throw new ErroOdonto(422, `GLB recusado: ${g.motivo}. Nada foi gravado e nenhum consumo foi medido.`);
    }
  }
  if (finalidade !== undefined) {
    let pai: Buffer;
    try { pai = await arm.ler(String(ex.storage_path)); } catch { throw new ErroOdonto(409, "O arquivo do exame de origem está indisponível: a origem do GLB não pode ser conferida."); }
    const v = validarStlParaGravacao(pai);
    if (!v.ok) throw new ErroOdonto(400, `O exame de origem não é um STL válido (${v.mensagem}): a finalidade ${finalidade} exige um STL de origem.`);
    origemSha = sha(pai);
    if (origemSha !== String(ex.sha256)) throw new ErroOdonto(409, "O arquivo do exame de origem não confere com o hash registrado: a origem do GLB não pode ser atestada.");
  }
  const caminho = `odonto/${empresaId}/${ex.client_id}/resultados/${exameId}-${randomUUID()}.${tipo === "glb" ? "glb" : "bin"}`;
  await arm.gravar(caminho, bytes, "application/octet-stream");
  const r = finalidade !== undefined && opcoes.camadasPapeis !== undefined
    ? await exec(sql`INSERT INTO odonto_resultados_3d (empresa_id, exame_id, tipo, storage_path, bytes, sha256, finalidade, origem_sha256, camadas_papeis)
        VALUES (${empresaId}, ${exameId}, ${tipo}, ${caminho}, ${bytes.byteLength}, ${sha(bytes)}, ${finalidade}, ${origemSha}, ${JSON.stringify(opcoes.camadasPapeis)}::jsonb) RETURNING id`)
    : finalidade !== undefined
    ? await exec(sql`INSERT INTO odonto_resultados_3d (empresa_id, exame_id, tipo, storage_path, bytes, sha256, finalidade, origem_sha256)
        VALUES (${empresaId}, ${exameId}, ${tipo}, ${caminho}, ${bytes.byteLength}, ${sha(bytes)}, ${finalidade}, ${origemSha}) RETURNING id`)
    : await exec(sql`INSERT INTO odonto_resultados_3d (empresa_id, exame_id, tipo, storage_path, bytes, sha256)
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
