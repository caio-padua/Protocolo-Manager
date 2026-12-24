// PX-ODONTO-08 (E1): ELO clínica -> laboratório -> peça (por dente) -> versão -> aceite. A empresa é SEMPRE argumento vindo da sessão.
// Regras: a clínica só manda arquivo que é DELA para laboratório com vínculo ativo; o hash é SEMPRE recalculado pelo servidor lendo os bytes;
// peça e versão só se acrescentam; o aceite vigente é lido por UMA função do banco (protetico_aceite_vigente).
import { sql } from "drizzle-orm";
import { ErroProtetico } from "./servico";
import { sha256Hex, type ArmazenamentoOdonto, type Executor } from "../odonto/odonto-servico";
import { validarStlParaGravacao } from "../odonto/stl-sem-cor";
import { visivelParaEmpresa } from "../exames-cofre/visibilidade";

export const MAX_PECAS_POR_ORDEM = 32;
const ORDEM_REF = /^[A-Za-z0-9][A-Za-z0-9 ._:/-]{0,79}$/;
const fdiOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 11 && v <= 85;
const inteiroPos = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const txt = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const erroUnico = (e: unknown): boolean => (e as { code?: string })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505";

export interface PecaLida { exameId: number; nome: string; sha256: string; triangulos: number }

/** Lê o arquivo do exame DA CLÍNICA no armazenamento, recalcula o hash, confere com o registro e valida o STL de novo. Nada é gravado. */
export async function lerPecaDoExame(exec: Executor, arm: ArmazenamentoOdonto, clinicaId: number, exameId: number): Promise<PecaLida> {
  const r = await exec(sql`SELECT x.id, x.nome_arquivo, x.storage_path, x.sha256 FROM odonto_exames x WHERE x.id = ${exameId} AND x.empresa_id = ${clinicaId} AND ${visivelParaEmpresa("x", clinicaId)} LIMIT 1`);
  const x = r.rows[0];
  if (!x) throw new ErroProtetico(404, "Exame não encontrado nesta clínica.");
  if (!/\.stl$/i.test(String(x.nome_arquivo))) throw new ErroProtetico(400, "A peça precisa ser um arquivo STL.");
  let bytes: Buffer;
  try { bytes = await arm.ler(String(x.storage_path)); } catch { throw new ErroProtetico(503, "O arquivo da peça não está disponível no armazenamento.", { codigo: "arquivo_indisponivel" }); }
  const hash = sha256Hex(bytes);
  if (hash !== String(x.sha256)) throw new ErroProtetico(409, "O arquivo guardado não confere com o registro do exame (hash diferente). Nada foi vinculado.", { codigo: "arquivo_alterado" });
  const v = validarStlParaGravacao(bytes);
  if (!v.ok) throw new ErroProtetico(v.status === 413 ? 413 : 422, v.mensagem, { codigo: "stl_invalido" });
  return { exameId: Number(x.id), nome: String(x.nome_arquivo), sha256: hash, triangulos: v.inspecao.triangulos };
}

// ---------- vínculo clínica x laboratório (criado pelo dono da plataforma) ----------
export async function criarVinculo(exec: Executor, laboratorioId: unknown, clinicaId: unknown): Promise<{ id: number; laboratorioEmpresaId: number; clinicaEmpresaId: number; ativo: boolean }> {
  if (!inteiroPos(laboratorioId) || !inteiroPos(clinicaId)) throw new ErroProtetico(400, "Informe laboratorioEmpresaId e clinicaEmpresaId (números inteiros).");
  if (laboratorioId === clinicaId) throw new ErroProtetico(400, "Laboratório e clínica precisam ser empresas diferentes.");
  const e = await exec(sql`SELECT count(*)::int AS n FROM empresas WHERE id IN (${laboratorioId}, ${clinicaId})`);
  if (Number(e.rows[0]?.n) !== 2) throw new ErroProtetico(404, "Empresa não encontrada.");
  const r = await exec(sql`INSERT INTO protetico_clinica_vinculos (laboratorio_empresa_id, clinica_empresa_id) VALUES (${laboratorioId}, ${clinicaId})
    ON CONFLICT (laboratorio_empresa_id, clinica_empresa_id) DO UPDATE SET ativo = true, desativado_em = NULL RETURNING id, ativo`);
  return { id: Number(r.rows[0].id), laboratorioEmpresaId: laboratorioId, clinicaEmpresaId: clinicaId, ativo: Boolean(r.rows[0].ativo) };
}
export async function listarVinculos(exec: Executor, empresaId: number) {
  const r = await exec(sql`SELECT v.id, v.laboratorio_empresa_id, v.clinica_empresa_id, v.ativo, l.nome AS laboratorio_nome, c.nome AS clinica_nome
    FROM protetico_clinica_vinculos v JOIN empresas l ON l.id = v.laboratorio_empresa_id JOIN empresas c ON c.id = v.clinica_empresa_id
    WHERE v.laboratorio_empresa_id = ${empresaId} OR v.clinica_empresa_id = ${empresaId} ORDER BY v.id`);
  return r.rows.map((x) => ({ id: Number(x.id), laboratorioEmpresaId: Number(x.laboratorio_empresa_id), laboratorioNome: String(x.laboratorio_nome), clinicaEmpresaId: Number(x.clinica_empresa_id), clinicaNome: String(x.clinica_nome), ativo: Boolean(x.ativo) }));
}

// ---------- remessa (clínica -> laboratório): cria o caso e TODAS as peças na mesma instrução ----------
interface PecaPedida { fdi: number; exameId: number; dependeDe: number[] }
function pecasValidas(b: unknown): PecaPedida[] {
  if (!Array.isArray(b) || b.length < 1 || b.length > MAX_PECAS_POR_ORDEM) throw new ErroProtetico(400, `Informe de 1 a ${MAX_PECAS_POR_ORDEM} peças (dente e exame).`);
  const lista = b.map((x, i) => {
    const o = (x ?? {}) as Record<string, unknown>;
    if (!fdiOk(o.fdi)) throw new ErroProtetico(400, `Peça ${i + 1}: dente (FDI) inválido.`);
    if (!inteiroPos(o.exameId)) throw new ErroProtetico(400, `Peça ${i + 1}: informe o exameId do STL.`);
    const dep = o.dependeDe === undefined ? [] : o.dependeDe;
    if (!Array.isArray(dep) || !dep.every(fdiOk)) throw new ErroProtetico(400, `Peça ${i + 1}: dependeDe deve listar dentes (FDI) válidos.`);
    return { fdi: o.fdi, exameId: o.exameId, dependeDe: [...new Set(dep as number[])].sort((a, c) => a - c) };
  });
  const fdis = new Set(lista.map((p) => p.fdi));
  if (fdis.size !== lista.length) throw new ErroProtetico(400, "Há dente repetido na remessa: cada dente tem uma única peça por versão.");
  for (const p of lista) for (const d of p.dependeDe) {
    if (d === p.fdi) throw new ErroProtetico(400, `Dente ${p.fdi}: não pode depender de si mesmo.`);
    if (!fdis.has(d)) throw new ErroProtetico(400, `Dente ${p.fdi}: depende do ${d}, que não faz parte desta ordem.`);
  }
  return lista;
}

export interface ResultadoRemessa { casoId: number; repetido: boolean; pecas: Array<{ fdi: number; versao: number; sha256: string }> }

async function pecasAtivas(exec: Executor, labId: number, casoId: number) {
  const r = await exec(sql`SELECT DISTINCT ON (fdi) fdi, versao, arquivo_sha256, depende_de FROM protetico_caso_pecas WHERE empresa_id = ${labId} AND caso_id = ${casoId} ORDER BY fdi, versao DESC`);
  return r.rows.map((x) => ({ fdi: Number(x.fdi), versao: Number(x.versao), sha256: String(x.arquivo_sha256), dependeDe: (x.depende_de as number[]).map(Number) }));
}

export async function criarRemessa(exec: Executor, arm: ArmazenamentoOdonto, clinicaId: number, profissionalId: number | null, b: Record<string, unknown>): Promise<ResultadoRemessa> {
  const labId = b.laboratorioEmpresaId;
  if (!inteiroPos(labId)) throw new ErroProtetico(400, "Informe laboratorioEmpresaId.");
  if (labId === clinicaId) throw new ErroProtetico(400, "O laboratório precisa ser outra empresa.");
  const ordem = txt(b.ordemRef, 80);
  if (!ordem || !ORDEM_REF.test(ordem)) throw new ErroProtetico(400, "Informe ordemRef (até 80 letras, números, espaço, ponto, dois-pontos, barra, hífen ou sublinhado).");
  const clienteRef = txt(b.clienteRef, 80), servico = txt(b.servico, 80);
  if (!clienteRef || !servico) throw new ErroProtetico(400, "Informe clienteRef e servico.");
  const prazo = txt(b.prazo, 10);
  if (prazo && !/^\d{4}-\d{2}-\d{2}$/.test(prazo)) throw new ErroProtetico(400, "Prazo deve ser AAAA-MM-DD.");
  const pedidas = pecasValidas(b.pecas);
  const vinc = await exec(sql`SELECT 1 FROM protetico_clinica_vinculos WHERE laboratorio_empresa_id = ${labId} AND clinica_empresa_id = ${clinicaId} AND ativo LIMIT 1`);
  if (vinc.rows.length === 0) throw new ErroProtetico(403, "Esta clínica não está vinculada a este laboratório.", { codigo: "sem_vinculo" });
  const lidas = new Map<number, PecaLida>();
  for (const p of pedidas) lidas.set(p.fdi, await lerPecaDoExame(exec, arm, clinicaId, p.exameId));

  const igualAoExistente = async (): Promise<ResultadoRemessa | null> => {
    const ex = await exec(sql`SELECT id FROM protetico_casos WHERE empresa_id = ${labId} AND clinica_empresa_id = ${clinicaId} AND ordem_ref = ${ordem} LIMIT 1`);
    if (!ex.rows[0]) return null;
    const casoId = Number(ex.rows[0].id), ativas = await pecasAtivas(exec, labId, casoId);
    const mesma = ativas.length === pedidas.length && pedidas.every((p) => ativas.find((a) => a.fdi === p.fdi)?.sha256 === lidas.get(p.fdi)!.sha256);
    if (!mesma) throw new ErroProtetico(409, "Esta ordem já existe com outras peças. Para mudar uma peça, envie uma nova versão dela.", { codigo: "ordem_existente", casoId });
    return { casoId, repetido: true, pecas: ativas.map((a) => ({ fdi: a.fdi, versao: a.versao, sha256: a.sha256 })) };
  };
  const antes = await igualAoExistente(); if (antes) return antes;

  const json = JSON.stringify(pedidas.map((p) => ({ fdi: p.fdi, exameId: p.exameId, hash: lidas.get(p.fdi)!.sha256, dependeDe: p.dependeDe })));
  const dente = pedidas.map((p) => p.fdi).sort((a, c) => a - c).join(", ");
  // UMA instrução: o caso e todas as peças nascem juntos (nunca existe caso vinculado sem peça) e a ordem repetida não cria nada.
  const r = await exec(sql`WITH novo AS (
      INSERT INTO protetico_casos (empresa_id, clinica_empresa_id, ordem_ref, clinica_origem_nome, cliente_ref, dente, servico, material, cor, prazo, etapa_ordem, valor_centavos, quantidade)
      VALUES (${labId}, ${clinicaId}, ${ordem}, (SELECT nome FROM empresas WHERE id = ${clinicaId}), ${clienteRef}, ${dente}, ${servico}, ${txt(b.material, 60)}, ${txt(b.cor, 30)}, ${prazo}::date,
        COALESCE((SELECT min(ordem) FROM protetico_etapas WHERE empresa_id = ${labId} AND ativa), 0), 0, ${pedidas.length})
      ON CONFLICT (empresa_id, clinica_empresa_id, ordem_ref) WHERE ordem_ref IS NOT NULL DO NOTHING RETURNING id
    ), ins AS (
      INSERT INTO protetico_caso_pecas (empresa_id, caso_id, clinica_empresa_id, fdi, versao, exame_id, arquivo_sha256, depende_de, criado_por)
      SELECT ${labId}, novo.id, ${clinicaId}, (x->>'fdi')::int, 1, (x->>'exameId')::int, x->>'hash', ARRAY(SELECT jsonb_array_elements_text(x->'dependeDe')::int), ${profissionalId}
      FROM novo CROSS JOIN jsonb_array_elements(${json}::jsonb) x RETURNING id
    ) SELECT id FROM novo`);
  if (r.rows.length === 0) { const corrida = await igualAoExistente(); if (corrida) return corrida; throw new ErroProtetico(409, "Não foi possível criar a ordem. Tente de novo."); }
  const casoId = Number(r.rows[0].id);
  return { casoId, repetido: false, pecas: pedidas.map((p) => ({ fdi: p.fdi, versao: 1, sha256: lidas.get(p.fdi)!.sha256 })) };
}

// ---------- nova versão de uma peça (clínica). A versão anterior fica guardada; o aceite dela passa a "obsoleto" por consulta ----------
export async function novaVersaoDaPeca(exec: Executor, arm: ArmazenamentoOdonto, clinicaId: number, profissionalId: number | null, casoId: number, fdi: number, b: Record<string, unknown>) {
  if (!fdiOk(fdi)) throw new ErroProtetico(400, "Dente (FDI) inválido.");
  if (!inteiroPos(b.exameId)) throw new ErroProtetico(400, "Informe o exameId do novo STL.");
  const c = await exec(sql`SELECT id, empresa_id FROM protetico_casos WHERE id = ${casoId} AND clinica_empresa_id = ${clinicaId} LIMIT 1`);
  if (!c.rows[0]) throw new ErroProtetico(404, "Ordem não encontrada para esta clínica.");
  const labId = Number(c.rows[0].empresa_id);
  const ativas = await pecasAtivas(exec, labId, casoId);
  const atual = ativas.find((a) => a.fdi === fdi);
  // A ordem define os dentes: um dente fora dela (ex.: 48 no lugar do 11) é recusado, nunca vira peça nova.
  if (!atual) throw new ErroProtetico(400, `O dente ${fdi} não faz parte desta ordem (dentes da ordem: ${ativas.map((a) => a.fdi).join(", ")}).`, { codigo: "dente_fora_da_ordem" });
  const lida = await lerPecaDoExame(exec, arm, clinicaId, b.exameId);
  if (lida.sha256 === atual.sha256) return { casoId, fdi, versao: atual.versao, sha256: atual.sha256, repetido: true };
  const dep = b.dependeDe === undefined ? atual.dependeDe : b.dependeDe;
  if (!Array.isArray(dep) || !dep.every(fdiOk)) throw new ErroProtetico(400, "dependeDe deve listar dentes (FDI) válidos.");
  const dependeDe = [...new Set(dep as number[])].sort((a, d) => a - d);
  for (const d of dependeDe) if (d === fdi || !ativas.some((a) => a.fdi === d)) throw new ErroProtetico(400, `Dependência inválida: o dente ${d} não faz parte desta ordem ou é o próprio dente.`);
  try {
    // A nova versão é a ativa+1 calculada no banco, na mesma instrução: duas versões simultâneas não ocupam o mesmo número (a segunda recebe 409).
    const r = await exec(sql`INSERT INTO protetico_caso_pecas (empresa_id, caso_id, clinica_empresa_id, fdi, versao, exame_id, arquivo_sha256, depende_de, criado_por)
      SELECT p.empresa_id, p.caso_id, p.clinica_empresa_id, p.fdi, p.versao + 1, ${lida.exameId}, ${lida.sha256}, ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(dependeDe)}::jsonb)::int), ${profissionalId}
      FROM protetico_caso_pecas p WHERE p.empresa_id = ${labId} AND p.caso_id = ${casoId} AND p.fdi = ${fdi}
        AND p.versao = (SELECT max(z.versao) FROM protetico_caso_pecas z WHERE z.caso_id = p.caso_id AND z.fdi = p.fdi) AND p.versao = ${atual.versao}
      RETURNING versao`);
    if (!r.rows[0]) throw new ErroProtetico(409, "A peça mudou de versão em outra tela. Atualize.", { codigo: "versao_obsoleta" });
    return { casoId, fdi, versao: Number(r.rows[0].versao), sha256: lida.sha256, repetido: false };
  } catch (e) {
    if (erroUnico(e)) throw new ErroProtetico(409, "Outra versão desta peça chegou ao mesmo tempo. Atualize.", { codigo: "versao_obsoleta" });
    throw e;
  }
}

// ---------- leitura única do aceite por dente (painel) ----------
export interface PecaSituacao { fdi: number; versao: number; sha256: string; hashCurto: string; estado: string; valido: boolean; dependeDe: number[] }
export interface SituacaoDasPecas { vinculado: boolean; clinicaEmpresaId: number | null; clinicaNome: string | null; ordemRef: string | null; pecas: PecaSituacao[] }
export async function situacaoDasPecas(exec: Executor, empresaId: number, casoId: number): Promise<SituacaoDasPecas> {
  const c = await exec(sql`SELECT c.clinica_empresa_id, c.ordem_ref, e.nome AS clinica_nome FROM protetico_casos c LEFT JOIN empresas e ON e.id = c.clinica_empresa_id WHERE c.id = ${casoId} AND c.empresa_id = ${empresaId}`);
  if (!c.rows[0]) throw new ErroProtetico(404, "Caso não encontrado.");
  const v = await exec(sql`SELECT v.fdi, v.versao, v.arquivo_sha256, v.estado, v.valido, p.depende_de
    FROM protetico_aceite_vigente(${empresaId}, ${casoId}) v JOIN protetico_caso_pecas p ON p.caso_id = ${casoId} AND p.fdi = v.fdi AND p.versao = v.versao ORDER BY v.fdi`);
  return {
    vinculado: v.rows.length > 0, clinicaEmpresaId: c.rows[0].clinica_empresa_id === null ? null : Number(c.rows[0].clinica_empresa_id),
    clinicaNome: (c.rows[0].clinica_nome ?? null) as string | null, ordemRef: (c.rows[0].ordem_ref ?? null) as string | null,
    pecas: v.rows.map((x) => ({ fdi: Number(x.fdi), versao: Number(x.versao), sha256: String(x.arquivo_sha256), hashCurto: String(x.arquivo_sha256).slice(0, 12), estado: String(x.estado), valido: Boolean(x.valido), dependeDe: (x.depende_de as number[]).map(Number) })),
  };
}
export async function casoTemPecas(exec: Executor, empresaId: number, casoId: number): Promise<boolean> {
  const r = await exec(sql`SELECT EXISTS (SELECT 1 FROM protetico_caso_pecas WHERE empresa_id = ${empresaId} AND caso_id = ${casoId}) AS tem`);
  return Boolean(r.rows[0]?.tem);
}

// ---------- gravação do aceite ou recusa de UMA peça (laboratório) ----------
export interface PedidoAceitePeca { decisao: "aceita" | "recusada"; fdi: number; versao: number; sha256: string | null; nota: string | null }
export function pedidoDeAceitePeca(b: Record<string, unknown>, nota: string | null): PedidoAceitePeca {
  if (!fdiOk(b.fdi)) throw new ErroProtetico(400, "Dente (FDI) inválido.");
  if (!inteiroPos(b.versao)) throw new ErroProtetico(400, "Informe a versão da peça que você está vendo (versao).");
  const sha = b.sha256 === undefined || b.sha256 === null ? null : typeof b.sha256 === "string" && /^[0-9a-f]{64}$/.test(b.sha256) ? b.sha256 : "invalido";
  if (sha === "invalido") throw new ErroProtetico(400, "sha256 inválido (64 hexadecimais minúsculos).");
  return { decisao: b.decisao as "aceita" | "recusada", fdi: b.fdi, versao: b.versao, sha256: sha, nota };
}

/** Confere a peça ativa do dente com o que o protético viu. Devolve a peça ativa; recusa 409 se a versão, o hash ou o arquivo mudaram. */
export async function conferirPecaAtiva(exec: Executor, arm: ArmazenamentoOdonto | null, empresaId: number, casoId: number, pedido: PedidoAceitePeca): Promise<{ exameId: number; sha256: string }> {
  const r = await exec(sql`SELECT p.versao, p.exame_id, p.arquivo_sha256 FROM protetico_caso_pecas p WHERE p.empresa_id = ${empresaId} AND p.caso_id = ${casoId} AND p.fdi = ${pedido.fdi} ORDER BY p.versao DESC LIMIT 1`);
  const ativa = r.rows[0];
  if (!ativa) throw new ErroProtetico(400, `O dente ${pedido.fdi} não faz parte desta ordem.`, { codigo: "dente_fora_da_ordem" });
  if (Number(ativa.versao) !== pedido.versao) throw new ErroProtetico(409, `Esta tela mostra a versão ${pedido.versao}, mas a peça já está na versão ${Number(ativa.versao)}. Atualize antes de decidir.`, { codigo: "versao_obsoleta", versaoAtiva: Number(ativa.versao) });
  if (pedido.sha256 !== null && pedido.sha256 !== String(ativa.arquivo_sha256)) throw new ErroProtetico(409, "O arquivo visto nesta tela não é o arquivo desta versão. Atualize antes de decidir.", { codigo: "hash_diferente" });
  if (pedido.decisao === "aceita") {
    if (!arm) throw new ErroProtetico(500, "Armazenamento não configurado para conferir o arquivo.");
    const ex = await exec(sql`SELECT storage_path FROM odonto_exames WHERE id = ${Number(ativa.exame_id)} LIMIT 1`);
    if (!ex.rows[0]) throw new ErroProtetico(409, "O exame desta peça não existe mais.", { codigo: "arquivo_indisponivel" });
    let bytes: Buffer;
    try { bytes = await arm.ler(String(ex.rows[0].storage_path)); } catch { throw new ErroProtetico(503, "O arquivo da peça não está disponível para conferência.", { codigo: "arquivo_indisponivel" }); }
    // O hash que vale é o que o SERVIDOR calcula agora, lendo o arquivo: nunca o que o navegador diz.
    if (sha256Hex(bytes) !== String(ativa.arquivo_sha256)) throw new ErroProtetico(409, "O arquivo da peça foi alterado depois do envio (o hash não confere). O aceite foi recusado.", { codigo: "arquivo_alterado" });
    const v = validarStlParaGravacao(bytes);
    if (!v.ok) throw new ErroProtetico(422, v.mensagem, { codigo: "stl_invalido" });
  }
  return { exameId: Number(ativa.exame_id), sha256: String(ativa.arquivo_sha256) };
}
