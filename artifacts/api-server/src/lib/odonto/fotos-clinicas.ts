// Fotos Clínicas odontológicas. Reaproveita odonto_exames (categoria "photo"); nenhuma tabela nova.
// A clínica vem sempre da sessão. Foto de outra clínica ou de outro cliente nunca é revelada (404).
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { ErroOdonto, exigirCliente, type ArmazenamentoOdonto, type Executor } from "./odonto-servico";
import { visivelParaEmpresa } from "../exames-cofre/visibilidade";

export const MAX_FOTO_BYTES = 20 * 1024 * 1024;

export interface VistaFoto { id: string; rotulo: string }
export interface GrupoFotos { id: string; rotulo: string; vistas: VistaFoto[] }

export const GRUPOS_FOTOS: readonly GrupoFotos[] = [
  { id: "dentes-gengiva", rotulo: "Dentes e gengiva", vistas: [
    { id: "frontal-oclusao", rotulo: "Frontal em oclusão" },
    { id: "lateral-direita", rotulo: "Lateral direita" },
    { id: "lateral-esquerda", rotulo: "Lateral esquerda" },
    { id: "oclusal-superior", rotulo: "Oclusal superior" },
    { id: "oclusal-inferior", rotulo: "Oclusal inferior" },
  ] },
  { id: "rosto-sorriso", rotulo: "Rosto e sorriso", vistas: [
    { id: "rosto-repouso", rotulo: "Rosto em repouso" },
    { id: "sorriso-posado", rotulo: "Sorriso posado" },
    { id: "sorriso-largo", rotulo: "Sorriso largo" },
  ] },
  { id: "perfis-giro", rotulo: "Perfis e giro", vistas: [
    { id: "perfil-direito", rotulo: "Perfil direito" },
    { id: "perfil-esquerdo", rotulo: "Perfil esquerdo" },
    { id: "giro-direito", rotulo: "Giro 45° direito" },
    { id: "giro-esquerdo", rotulo: "Giro 45° esquerdo" },
  ] },
];

const VISTAS = new Map<string, { vista: VistaFoto; grupo: GrupoFotos }>(
  GRUPOS_FOTOS.flatMap((g) => g.vistas.map((v) => [v.id, { vista: v, grupo: g }] as const)),
);
const IDS_VISTAS = [...VISTAS.keys()];

export type FormatoFoto = "jpg" | "png" | "webp";
const MIME: Record<FormatoFoto, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Formato real pelos primeiros bytes; a extensão do nome nunca decide. */
export function formatoDaImagem(b: Buffer): FormatoFoto | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "webp";
  return null;
}

/** Data AAAA-MM-DD real, não futura (hoje em Brasília). */
export function dataFotoValida(v: string, hojeBR: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return false;
  return v <= hojeBR && v >= "1990-01-01";
}

export const hojeBrasilia = (): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export interface FotoClinica {
  id: number; vista: string; vistaRotulo: string; grupo: string; dataFoto: string; nomeOrigem: string | null; bytes: number; criadoEm: string;
}

export interface EntradaFoto { clientId: number; vista: string; dataFoto: string; nomeOrigem?: string; bytes: Buffer; criadoPor?: number | null }

export async function registrarFotoClinica(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, e: EntradaFoto): Promise<{ id: number; duplicado: boolean; vista: string; dataFoto: string }> {
  await exigirCliente(exec, empresaId, e.clientId);
  const v = VISTAS.get(e.vista);
  if (!v) throw new ErroOdonto(400, "Vista fotográfica inválida.");
  if (!dataFotoValida(e.dataFoto, hojeBrasilia())) throw new ErroOdonto(400, "Data da foto inválida ou futura.");
  if (e.bytes.byteLength === 0 || e.bytes.byteLength > MAX_FOTO_BYTES) throw new ErroOdonto(400, "Envie uma foto de até 20 MB, não vazia.");
  const formato = formatoDaImagem(e.bytes);
  if (formato === null) throw new ErroOdonto(400, "Formato aceito: JPG, PNG ou WebP (o conteúdo do arquivo não confere).");
  const hash = createHash("sha256").update(e.bytes).digest("hex");
  const nomeArquivo = `foto-clinica-${hash.slice(0, 24)}.${formato}`;
  const caminho = `odonto/${empresaId}/${e.clientId}/fotos/${randomUUID()}.${formato}`;
  const origem = (e.nomeOrigem ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, 200) || null;
  // Reserva no banco primeiro: o índice único (clínica, cliente, SHA-256, nome) barra repetição, inclusive simultânea.
  const r = await exec(sql`INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, notas, criado_por, nome_origem, data_exame, papel, subtipo)
    VALUES (${empresaId}, ${e.clientId}, 'photo', ${v.vista.rotulo}, ${nomeArquivo}, ${caminho}, ${e.bytes.byteLength}, ${hash}, '', ${e.criadoPor ?? null}, ${origem}, ${e.dataFoto}, ${v.grupo.rotulo}, ${e.vista})
    ON CONFLICT (empresa_id, client_id, sha256, nome_arquivo) DO NOTHING RETURNING id`);
  if (r.rows.length === 0) {
    const igual = await exec(sql`SELECT id, subtipo, data_exame FROM odonto_exames WHERE empresa_id = ${empresaId} AND client_id = ${e.clientId} AND sha256 = ${hash} AND nome_arquivo = ${nomeArquivo} ORDER BY id LIMIT 1`);
    return { id: Number(igual.rows[0].id), duplicado: true, vista: igual.rows[0].subtipo ?? e.vista, dataFoto: igual.rows[0].data_exame ?? e.dataFoto };
  }
  const id = Number(r.rows[0].id);
  try {
    await arm.gravar(caminho, e.bytes, MIME[formato]);
  } catch (erro) {
    await exec(sql`DELETE FROM odonto_exames WHERE id = ${id} AND empresa_id = ${empresaId}`); // sem registro sem objeto
    throw erro;
  }
  return { id, duplicado: false, vista: e.vista, dataFoto: e.dataFoto };
}

export interface VistaDaFotoDoCofre { vista: string; rotulo: string; grupo: string }
/** Envio de foto pelo cofre (cliente no PaxCare ou equipe): a vista é OBRIGATÓRIA e tem de existir no catálogo; assim a foto cai no campo exato da aba Arquivos, nunca num monte.
 *  Vista só vale para categoria "photo". Devolve null quando a categoria não é foto. Lança 400 em vista ausente/inválida, imagem falsa ou data inválida/futura. */
export function vistaDaFotoDoCofre(categoria: string | undefined, subtipo: string | undefined, bytes: Buffer, dataExame: string | undefined): VistaDaFotoDoCofre | null {
  const v = subtipo ? VISTAS.get(subtipo) : undefined;
  if (categoria !== "photo") { if (v) throw new ErroOdonto(400, "Vista fotográfica só vale para fotografia clínica."); return null; }
  if (!v) throw new ErroOdonto(400, "Escolha a vista da foto (por exemplo, lateral direita) antes de enviar.");
  if (formatoDaImagem(bytes) === null) throw new ErroOdonto(400, "Formato aceito: JPG, PNG ou WebP (o conteúdo do arquivo não confere).");
  if (!dataExame || !dataFotoValida(dataExame, hojeBrasilia())) throw new ErroOdonto(400, "Data da foto inválida ou futura.");
  return { vista: v.vista.id, rotulo: v.vista.rotulo, grupo: v.grupo.rotulo };
}
/** Grava a vista na foto já registrada SÓ se ela ainda não tem vista: nunca sobrescreve a classificação que o dentista já fez (foto repetida mantém o campo atual). */
export async function aplicarVistaDaFotoDoCofre(exec: Executor, empresaId: number, clientId: number, exameId: number, v: VistaDaFotoDoCofre, por: string): Promise<{ aplicada: boolean; vistaAtual: string }> {
  const nota = `\n[${hojeBrasilia()}] vista escolhida no envio: "${v.rotulo}" (${por.slice(0, 40)})`;
  const r = await exec(sql`UPDATE odonto_exames x SET subtipo = ${v.vista}, titulo = ${v.rotulo}, papel = ${v.grupo}, notas = x.notas || ${nota}
    WHERE x.id = ${exameId} AND x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo' AND x.subtipo IS NULL RETURNING x.id`);
  if (r.rows.length > 0) return { aplicada: true, vistaAtual: v.vista };
  const a = await exec(sql`SELECT subtipo FROM odonto_exames WHERE id = ${exameId} AND empresa_id = ${empresaId} AND client_id = ${clientId} AND categoria = 'photo'`);
  return { aplicada: false, vistaAtual: a.rows[0]?.subtipo ?? v.vista };
}

export interface PropostaIaFoto { vista: string; vistaRotulo: string | null; confianca: number; evidencia: string; ambigua: boolean; alternativa: string | null; estado: string }
export interface FotoNaoClassificada { id: number; dataFoto: string | null; nomeOrigem: string | null; bytes: number; criadoEm: string; propostaIa: PropostaIaFoto | null }
/** Fotos odontológicas importadas SEM vista (ex.: ZIP do estudo real): ficam visíveis como "não classificadas"; a vista nunca é inventada. */
export async function listarFotosNaoClassificadas(exec: Executor, empresaId: number, clientId: number): Promise<FotoNaoClassificada[]> {
  await exigirCliente(exec, empresaId, clientId);
  const r = await exec(sql`SELECT x.id, x.data_exame, x.nome_origem, x.bytes, x.created_at::text AS criado_em FROM odonto_exames x
    WHERE x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo' AND x.area = 'odontologia' AND x.subtipo IS NULL AND ${visivelParaEmpresa("x", empresaId)}
    ORDER BY x.data_exame DESC NULLS LAST, x.id DESC LIMIT 500`);
  // última proposta da IA 1 (tabela pode não existir em ambiente que ainda não recebeu a migração: sem proposta, nunca erro)
  const props = new Map<number, any>();
  try {
    const q = await exec(sql`SELECT DISTINCT ON (exame_id) exame_id, vista_proposta, confianca, evidencia, ambigua, alternativa, estado FROM odonto_fotos_propostas_vista WHERE empresa_id = ${empresaId} AND client_id = ${clientId} ORDER BY exame_id, criado_em DESC, id DESC`);
    for (const x of q.rows as any[]) props.set(Number(x.exame_id), x);
  } catch (e) { if (!/odonto_fotos_propostas_vista/.test(String((e as Error)?.message ?? e))) throw e; }
  return r.rows.map((x: any) => { const q = props.get(Number(x.id)); return { id: Number(x.id), dataFoto: x.data_exame ?? null, nomeOrigem: x.nome_origem ?? null, bytes: Number(x.bytes), criadoEm: x.criado_em,
    propostaIa: q ? { vista: q.vista_proposta, vistaRotulo: VISTAS.get(q.vista_proposta)?.vista.rotulo ?? null, confianca: Number(q.confianca), evidencia: q.evidencia, ambigua: !!q.ambigua, alternativa: q.alternativa ?? null, estado: q.estado } : null }; });
}
/** Classifica (ou corrige) a vista de uma foto JÁ gravada: mesma linha, mesmo arquivo, mesmo hash; nada é duplicado. A decisão é humana e fica na nota. */
export async function classificarFotoClinica(exec: Executor, empresaId: number, clientId: number, fotoId: number, vista: string, por: string): Promise<{ id: number; vista: string; vistaRotulo: string }> {
  await exigirCliente(exec, empresaId, clientId);
  const v = VISTAS.get(vista);
  if (!v) throw new ErroOdonto(400, "Vista fotográfica inválida.");
  const nota = `\n[${hojeBrasilia()}] vista definida como "${v.vista.rotulo}" por ${por.slice(0, 80)}`;
  const r = await exec(sql`UPDATE odonto_exames x SET subtipo = ${vista}, titulo = ${v.vista.rotulo}, papel = ${v.grupo.rotulo}, notas = x.notas || ${nota}
    WHERE x.id = ${fotoId} AND x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo' AND x.area = 'odontologia' AND ${visivelParaEmpresa("x", empresaId)} RETURNING x.id`);
  if (r.rows.length === 0) throw new ErroOdonto(404, "Foto não encontrada nesta clínica.");
  return { id: fotoId, vista, vistaRotulo: v.vista.rotulo };
}

/** Só fotos clínicas odontológicas do cliente: scan, laudo, foto corporal e estúdio facial nunca entram. */
export async function listarFotosClinicas(exec: Executor, empresaId: number, clientId: number): Promise<FotoClinica[]> {
  await exigirCliente(exec, empresaId, clientId);
  const r = await exec(sql`SELECT x.id, x.subtipo, x.data_exame, x.nome_origem, x.bytes, x.created_at::text AS criado_em
    FROM odonto_exames x
    WHERE x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo' AND x.area = 'odontologia'
      AND x.subtipo IN (${sql.join(IDS_VISTAS.map((i) => sql`${i}`), sql`, `)}) AND ${visivelParaEmpresa("x", empresaId)}
    ORDER BY x.data_exame DESC, x.id DESC LIMIT 500`);
  return r.rows.map((x: any) => {
    const v = VISTAS.get(x.subtipo)!;
    return { id: Number(x.id), vista: x.subtipo, vistaRotulo: v.vista.rotulo, grupo: v.grupo.id, dataFoto: x.data_exame, nomeOrigem: x.nome_origem, bytes: Number(x.bytes), criadoEm: x.criado_em };
  });
}

export async function lerImagemFotoClinica(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, clientId: number, fotoId: number): Promise<{ bytes: Buffer; mime: string }> {
  await exigirCliente(exec, empresaId, clientId);
  const r = await exec(sql`SELECT x.storage_path, x.nome_arquivo FROM odonto_exames x
    WHERE x.id = ${fotoId} AND x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo' AND x.area = 'odontologia'
      AND (x.subtipo IS NULL OR x.subtipo IN (${sql.join(IDS_VISTAS.map((i) => sql`${i}`), sql`, `)})) AND ${visivelParaEmpresa("x", empresaId)} LIMIT 1`);
  if (r.rows.length === 0) throw new ErroOdonto(404, "Foto não encontrada nesta clínica.");
  const bytes = await arm.ler(r.rows[0].storage_path);
  const formato = formatoDaImagem(bytes);
  if (formato === null) throw new ErroOdonto(500, "Arquivo da foto não é uma imagem válida.");
  return { bytes, mime: MIME[formato] };
}
