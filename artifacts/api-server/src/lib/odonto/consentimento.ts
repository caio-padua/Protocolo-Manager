// PAX-MASTER-05, frente B: anamnese odontológica SEPARADA da médica e autorização opcional por FINALIDADE e CATEGORIA.
// Regras que valem para todo o arquivo:
//  - nada nasce pré-marcado: sem registro = "sem_decisao"; recusar não tira nenhuma assistência (a captura comum e o atendimento seguem iguais);
//  - cada decisão grava a versão do texto que a pessoa leu, o escopo, a data e o profissional; o banco recusa alterar ou apagar;
//  - revogar é uma linha NOVA que aponta para o aceite revogado; depois dela nenhum treino novo é permitido e os derivados ficam listados para exclusão;
//  - o estado de um escopo é SEMPRE o da última linha (falha fechada: na dúvida, não autorizado).
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { ErroOdonto, exigirCliente, type Executor } from "./odonto-servico";
import { GRUPOS_FOTOS } from "./fotos-clinicas";

export type Estado = "sem_decisao" | "autorizado" | "recusado" | "revogado";
export const FINALIDADES_DERIVADAS = ["treino_ia_clinica", "treino_ia_global", "estatistica_agregada"] as const;
export const TIPOS_DERIVADO = ["conjunto_treino", "modelo", "exportacao_agregada", "imagem_derivada"] as const;
const CHAVE = /^[A-Za-z0-9_.:-]{3,80}$/;
const ESTADO_DA_DECISAO: Record<string, Estado> = { autorizou: "autorizado", recusou: "recusado", revogou: "revogado" };

const chaveValida = (v: unknown, nome = "chave"): string => { if (typeof v !== "string" || !CHAVE.test(v)) throw new ErroOdonto(400, `Informe a ${nome} (3 a 80 letras, números, ponto, dois-pontos, hífen ou sublinhado).`); return v; };
/** O banco serializa as transições de um escopo e recusa a ordem errada ("consent_corrida"). Aqui isso vira uma resposta 409 clara, nunca um erro 500. */
function traduzirCorrida(e: unknown): never {
  const m = `${(e as { message?: string })?.message ?? ""} ${(e as { cause?: { message?: string } })?.cause?.message ?? ""}`;
  if (m.includes("consent_corrida")) throw new ErroOdonto(409, "Outra decisão sobre esta autorização aconteceu ao mesmo tempo (por exemplo, uma revogação). Recarregue e confira o estado atual.");
  throw e;
}
const inteiroPositivo = (v: unknown, nome: string): number => { if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1) throw new ErroOdonto(400, `${nome} inválido.`); return v; };

// ───────────────────────────── Anamnese odontológica ─────────────────────────────
export interface PerguntaAnamnese { chave: string; rotulo: string; tipo: "sim_nao" | "texto"; ordem: number }
const RESPOSTAS_SIM_NAO = ["sim", "nao", "nao_sei"];
const TEXTO_MAX = 1000;

async function perguntasAtivas(exec: Executor): Promise<PerguntaAnamnese[]> {
  const r = await exec(sql`SELECT chave, rotulo, tipo, ordem FROM odonto_anamnese_perguntas WHERE ativa ORDER BY ordem`);
  return r.rows.map((p: any) => ({ chave: p.chave, rotulo: p.rotulo, tipo: p.tipo, ordem: Number(p.ordem) }));
}

export async function lerAnamnese(exec: Executor, empresaId: number, clienteId: number) {
  await exigirCliente(exec, empresaId, clienteId);
  const perguntas = await perguntasAtivas(exec);
  const r = await exec(sql`SELECT versao, respostas, criado_em::text AS criado_em, profissional_id FROM odonto_anamnese_registros WHERE empresa_id = ${empresaId} AND cliente_id = ${clienteId} ORDER BY versao DESC LIMIT 20`);
  const [atual, ...anteriores] = r.rows as any[];
  return {
    perguntas,
    // Nada vem preenchido por padrão: pergunta sem resposta fica ausente (não respondida), nunca "não".
    atual: atual ? { versao: Number(atual.versao), respostas: atual.respostas as Record<string, string>, criadoEm: atual.criado_em as string, profissionalId: atual.profissional_id === null ? null : Number(atual.profissional_id) } : null,
    versoesAnteriores: anteriores.map((x) => ({ versao: Number(x.versao), criadoEm: x.criado_em as string })),
  };
}

export async function gravarAnamnese(exec: Executor, empresaId: number, profissionalId: number | null, clienteId: number, bruto: unknown) {
  await exigirCliente(exec, empresaId, clienteId);
  if (bruto === null || typeof bruto !== "object" || Array.isArray(bruto)) throw new ErroOdonto(400, "Envie as respostas da anamnese odontológica.");
  const perguntas = new Map((await perguntasAtivas(exec)).map((p) => [p.chave, p]));
  const norm: Record<string, string> = {};
  for (const [k, v] of Object.entries(bruto as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) {
    const p = perguntas.get(k);
    if (!p) throw new ErroOdonto(400, `Pergunta desconhecida na anamnese odontológica: ${k}.`);
    if (typeof v !== "string") throw new ErroOdonto(400, `Resposta inválida em "${p.rotulo}".`);
    const t = v.trim();
    if (t === "") continue; // resposta vazia = não respondida
    if (p.tipo === "sim_nao" && !RESPOSTAS_SIM_NAO.includes(t)) throw new ErroOdonto(400, `"${p.rotulo}": responda sim, nao ou nao_sei.`);
    if (p.tipo === "texto" && t.length > TEXTO_MAX) throw new ErroOdonto(400, `"${p.rotulo}" passa de ${TEXTO_MAX} caracteres.`);
    norm[k] = t;
  }
  if (Object.keys(norm).length === 0) throw new ErroOdonto(400, "Responda pelo menos uma pergunta.");
  const impressao = createHash("sha256").update(JSON.stringify(norm)).digest("hex");
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const ult = await exec(sql`SELECT versao, impressao FROM odonto_anamnese_registros WHERE empresa_id = ${empresaId} AND cliente_id = ${clienteId} ORDER BY versao DESC LIMIT 1`);
    if (ult.rows[0]?.impressao === impressao) return { versao: Number(ult.rows[0].versao), repetido: true };
    const novo = await exec(sql`INSERT INTO odonto_anamnese_registros (empresa_id, cliente_id, versao, respostas, impressao, profissional_id)
      VALUES (${empresaId}, ${clienteId}, ${ult.rows[0] ? Number(ult.rows[0].versao) + 1 : 1}, ${JSON.stringify(norm)}::jsonb, ${impressao}, ${profissionalId})
      ON CONFLICT (empresa_id, cliente_id, versao) DO NOTHING RETURNING versao`);
    if (novo.rows[0]) return { versao: Number(novo.rows[0].versao), repetido: false };
  }
  throw new ErroOdonto(409, "Outra gravação da anamnese aconteceu ao mesmo tempo. Recarregue e tente de novo.");
}

// ───────────────────────────── Autorização por finalidade e categoria ─────────────────────────────
export interface ItemConsentimento {
  finalidade: string; categoria: string; rotuloFinalidade: string; rotuloCategoria: string;
  textoVigente: { versao: number; texto: string }; estado: Estado;
  decididoEm: string | null; textoVersaoDecidida: number | null; textoDesatualizado: boolean;
}

async function ultimoDoEscopo(exec: Executor, empresaId: number, clienteId: number, finalidade: string, categoria: string) {
  const r = await exec(sql`SELECT a.id, a.decisao, a.texto_id, a.criado_em::text AS criado_em FROM odonto_consent_aceites a
    WHERE a.empresa_id = ${empresaId} AND a.cliente_id = ${clienteId} AND a.finalidade = ${finalidade} AND a.categoria = ${categoria} ORDER BY a.id DESC LIMIT 1`);
  return r.rows[0] as { id: number; decisao: string; texto_id: number | null; criado_em: string } | undefined;
}

export async function estadoDoEscopo(exec: Executor, empresaId: number, clienteId: number, finalidade: string, categoria: string): Promise<Estado> {
  const u = await ultimoDoEscopo(exec, empresaId, clienteId, finalidade, categoria);
  return u ? ESTADO_DA_DECISAO[u.decisao] ?? "sem_decisao" : "sem_decisao";
}

export async function catalogoConsentimento(exec: Executor, empresaId: number, clienteId: number): Promise<ItemConsentimento[]> {
  await exigirCliente(exec, empresaId, clienteId);
  const r = await exec(sql`SELECT c.finalidade, c.categoria, c.rotulo_finalidade, c.rotulo_categoria, t.versao AS texto_versao, t.texto,
      u.decisao, u.criado_em::text AS decidido_em, ut.versao AS texto_versao_decidida
    FROM odonto_consent_catalogo c
    JOIN LATERAL (SELECT versao, texto FROM odonto_consent_textos WHERE finalidade = c.finalidade AND categoria = c.categoria ORDER BY versao DESC LIMIT 1) t ON true
    LEFT JOIN LATERAL (SELECT decisao, texto_id, criado_em FROM odonto_consent_aceites WHERE empresa_id = ${empresaId} AND cliente_id = ${clienteId} AND finalidade = c.finalidade AND categoria = c.categoria ORDER BY id DESC LIMIT 1) u ON true
    LEFT JOIN odonto_consent_textos ut ON ut.id = u.texto_id
    WHERE c.ativo ORDER BY c.finalidade, c.categoria`);
  return r.rows.map((x: any) => {
    const estado: Estado = x.decisao ? ESTADO_DA_DECISAO[x.decisao] ?? "sem_decisao" : "sem_decisao";
    const decidida = x.texto_versao_decidida === null || x.texto_versao_decidida === undefined ? null : Number(x.texto_versao_decidida);
    return { finalidade: x.finalidade, categoria: x.categoria, rotuloFinalidade: x.rotulo_finalidade, rotuloCategoria: x.rotulo_categoria,
      textoVigente: { versao: Number(x.texto_versao), texto: x.texto }, estado, decididoEm: x.decidido_em ?? null, textoVersaoDecidida: decidida,
      textoDesatualizado: estado === "autorizado" && decidida !== null && decidida < Number(x.texto_versao) };
  });
}

async function itemDoCatalogo(exec: Executor, finalidade: unknown, categoria: unknown) {
  if (typeof finalidade !== "string" || typeof categoria !== "string") throw new ErroOdonto(400, "Informe a finalidade e a categoria.");
  const r = await exec(sql`SELECT c.finalidade, c.categoria, (SELECT id FROM odonto_consent_textos WHERE finalidade = c.finalidade AND categoria = c.categoria ORDER BY versao DESC LIMIT 1) AS texto_id,
      (SELECT versao FROM odonto_consent_textos WHERE finalidade = c.finalidade AND categoria = c.categoria ORDER BY versao DESC LIMIT 1) AS texto_versao
    FROM odonto_consent_catalogo c WHERE c.finalidade = ${finalidade} AND c.categoria = ${categoria} AND c.ativo`);
  if (!r.rows[0]) throw new ErroOdonto(404, "Essa combinação de finalidade e categoria não existe no catálogo de autorizações.");
  return { finalidade, categoria, textoId: Number(r.rows[0].texto_id), textoVersao: Number(r.rows[0].texto_versao) };
}

function exigirProfissional(profissionalId: number | null): number {
  if (profissionalId === null) throw new ErroOdonto(403, "A decisão precisa ser registrada por um profissional identificado.");
  return profissionalId;
}

export async function decidirConsentimento(exec: Executor, empresaId: number, profissionalId: number | null, clienteId: number,
  b: { finalidade?: unknown; categoria?: unknown; decisao?: unknown; textoVersao?: unknown; chave?: unknown }) {
  const prof = exigirProfissional(profissionalId);
  await exigirCliente(exec, empresaId, clienteId);
  if (b.decisao !== "autorizou" && b.decisao !== "recusou") throw new ErroOdonto(400, "Decisão inválida: use autorizou ou recusou. Para retirar uma autorização use a revogação.");
  const chave = chaveValida(b.chave);
  const item = await itemDoCatalogo(exec, b.finalidade, b.categoria);
  const textoVersao = inteiroPositivo(b.textoVersao, "Versão do texto");
  // Repetição da mesma chave devolve o que já foi gravado (duplo clique, rede lenta), desde que o conteúdo seja o mesmo.
  const ja = await exec(sql`SELECT id, cliente_id, finalidade, categoria, decisao FROM odonto_consent_aceites WHERE empresa_id = ${empresaId} AND chave = ${chave}`);
  if (ja.rows[0]) {
    const j = ja.rows[0];
    if (Number(j.cliente_id) !== clienteId || j.finalidade !== item.finalidade || j.categoria !== item.categoria || j.decisao !== b.decisao) throw new ErroOdonto(409, "Esta chave já foi usada com outro conteúdo. Use uma chave nova para uma decisão nova.");
    return { id: Number(j.id), repetido: true, estado: ESTADO_DA_DECISAO[j.decisao]! };
  }
  if (textoVersao !== item.textoVersao) throw new ErroOdonto(409, `O texto desta autorização mudou. Mostre a versão ${item.textoVersao} à pessoa antes de registrar a decisão.`);
  const ult = await ultimoDoEscopo(exec, empresaId, clienteId, item.finalidade, item.categoria);
  if (ult?.decisao === "autorizou" && b.decisao === "autorizou") return { id: Number(ult.id), repetido: true, estado: "autorizado" as Estado };
  if (ult?.decisao === "recusou" && b.decisao === "recusou") return { id: Number(ult.id), repetido: true, estado: "recusado" as Estado };
  if (ult?.decisao === "autorizou" && b.decisao === "recusou") throw new ErroOdonto(409, "Já existe autorização ativa neste escopo. Para retirá-la use a revogação, que também lista o que foi gerado a partir dela.");
  const novo = await exec(sql`INSERT INTO odonto_consent_aceites (empresa_id, cliente_id, finalidade, categoria, decisao, texto_id, profissional_id, chave)
    VALUES (${empresaId}, ${clienteId}, ${item.finalidade}, ${item.categoria}, ${b.decisao}, ${item.textoId}, ${prof}, ${chave}) ON CONFLICT (empresa_id, chave) DO NOTHING RETURNING id`).catch(traduzirCorrida);
  if (!novo.rows[0]) throw new ErroOdonto(409, "Outra decisão com a mesma chave aconteceu ao mesmo tempo. Recarregue e confira.");
  return { id: Number(novo.rows[0].id), repetido: false, estado: ESTADO_DA_DECISAO[b.decisao]! };
}

export interface DerivadoRastreado {
  id: number; aceiteId: number; clienteId: number; finalidade: string; categoria: string; tipo: string; referencia: string; criadoEm: string;
  estadoDoAceite: "ativo" | "revogado"; excluido: boolean; pendenteDeExclusao: boolean;
}

interface FiltroDerivados { clienteId?: number | null; finalidade?: string | null; categoria?: string | null; derivadoId?: number | null; somentePendentes?: boolean }
/** Filtros no SQL (nunca em memória depois de cortar a lista): pendência e busca por id enxergam TODOS os derivados da clínica. Só a lista geral de um cliente (sem escopo) tem teto de 500, para exibição. */
async function derivadosDoEscopo(exec: Executor, empresaId: number, f: FiltroDerivados = {}): Promise<DerivadoRastreado[]> {
  const clienteId = f.clienteId ?? null, finalidade = f.finalidade ?? null, categoria = f.categoria ?? null, derivadoId = f.derivadoId ?? null, pendentes = f.somentePendentes === true;
  const teto = !pendentes && derivadoId === null && finalidade === null ? sql`LIMIT 500` : sql``;
  const r = await exec(sql`SELECT * FROM (SELECT d.id, d.aceite_id, d.cliente_id, a.finalidade, a.categoria, d.tipo, d.referencia, d.criado_em::text AS criado_em,
      EXISTS (SELECT 1 FROM odonto_consent_aceites v WHERE v.revoga_id = a.id) AS revogado,
      EXISTS (SELECT 1 FROM odonto_consent_derivados_exclusoes e WHERE e.derivado_id = d.id) AS excluido
    FROM odonto_consent_derivados d JOIN odonto_consent_aceites a ON a.id = d.aceite_id
    WHERE d.empresa_id = ${empresaId} AND (${clienteId}::int IS NULL OR d.cliente_id = ${clienteId}::int)
      AND (${finalidade}::text IS NULL OR a.finalidade = ${finalidade}::text) AND (${categoria}::text IS NULL OR a.categoria = ${categoria}::text)
      AND (${derivadoId}::int IS NULL OR d.id = ${derivadoId}::int)) t
    WHERE (NOT ${pendentes}::boolean OR (t.revogado AND NOT t.excluido)) ORDER BY t.id ${teto}`);
  return r.rows.map((x: any) => ({ id: Number(x.id), aceiteId: Number(x.aceite_id), clienteId: Number(x.cliente_id), finalidade: x.finalidade, categoria: x.categoria, tipo: x.tipo,
    referencia: x.referencia, criadoEm: x.criado_em, estadoDoAceite: x.revogado ? "revogado" : "ativo", excluido: Boolean(x.excluido), pendenteDeExclusao: Boolean(x.revogado) && !x.excluido }));
}

export async function revogarConsentimento(exec: Executor, empresaId: number, profissionalId: number | null, clienteId: number, b: { finalidade?: unknown; categoria?: unknown; chave?: unknown }) {
  const prof = exigirProfissional(profissionalId);
  await exigirCliente(exec, empresaId, clienteId);
  const chave = chaveValida(b.chave);
  const item = await itemDoCatalogo(exec, b.finalidade, b.categoria);
  const replay = await exec(sql`SELECT count(*)::int AS n FROM odonto_consent_aceites WHERE empresa_id = ${empresaId} AND cliente_id = ${clienteId} AND finalidade = ${item.finalidade} AND categoria = ${item.categoria}
    AND decisao = 'revogou' AND starts_with(chave, ${chave + ":"})`);
  const derivadosAfetados = () => derivadosDoEscopo(exec, empresaId, { clienteId, finalidade: item.finalidade, categoria: item.categoria });
  if (Number(replay.rows[0].n) > 0) return { repetido: true, revogados: Number(replay.rows[0].n), estado: "revogado" as Estado, derivados: await derivadosAfetados() };
  const ult = await ultimoDoEscopo(exec, empresaId, clienteId, item.finalidade, item.categoria);
  if (ult?.decisao !== "autorizou") throw new ErroOdonto(409, "Não há autorização ativa neste escopo para revogar.");
  // Revoga TODA autorização do escopo que ainda não foi revogada (duas decisões simultâneas não deixam uma "esquecida").
  const novo = await exec(sql`INSERT INTO odonto_consent_aceites (empresa_id, cliente_id, finalidade, categoria, decisao, revoga_id, profissional_id, chave)
    SELECT a.empresa_id, a.cliente_id, a.finalidade, a.categoria, 'revogou', a.id, ${prof}, ${chave + ":"} || a.id::text FROM odonto_consent_aceites a
    WHERE a.empresa_id = ${empresaId} AND a.cliente_id = ${clienteId} AND a.finalidade = ${item.finalidade} AND a.categoria = ${item.categoria} AND a.decisao = 'autorizou'
      AND NOT EXISTS (SELECT 1 FROM odonto_consent_aceites v WHERE v.revoga_id = a.id)
    ORDER BY a.id ON CONFLICT DO NOTHING RETURNING id`).catch(traduzirCorrida);
  return { repetido: false, revogados: novo.rows.length, estado: "revogado" as Estado, derivados: await derivadosAfetados() };
}

// ───────────────────────────── Derivados e exclusão de novos treinos ─────────────────────────────
/** Contrato para qualquer rotina de treino ou estatística: só entram clientes com autorização ATIVA agora. Depois da revogação o cliente sai desta lista. */
export async function elegiveisParaTreino(exec: Executor, empresaId: number, finalidade: string, categoria: string): Promise<number[]> {
  if (!(FINALIDADES_DERIVADAS as readonly string[]).includes(finalidade)) throw new ErroOdonto(400, "Esta finalidade não gera treino nem estatística.");
  await itemDoCatalogo(exec, finalidade, categoria);
  const r = await exec(sql`SELECT cliente_id FROM (SELECT DISTINCT ON (cliente_id) cliente_id, decisao FROM odonto_consent_aceites
    WHERE empresa_id = ${empresaId} AND finalidade = ${finalidade} AND categoria = ${categoria} ORDER BY cliente_id, id DESC) u WHERE decisao = 'autorizou' ORDER BY cliente_id`);
  return r.rows.map((x: any) => Number(x.cliente_id));
}

export async function registrarDerivado(exec: Executor, empresaId: number, clienteId: number, b: { finalidade?: unknown; categoria?: unknown; tipo?: unknown; referencia?: unknown; chave?: unknown }) {
  await exigirCliente(exec, empresaId, clienteId);
  const item = await itemDoCatalogo(exec, b.finalidade, b.categoria);
  if (!(FINALIDADES_DERIVADAS as readonly string[]).includes(item.finalidade)) throw new ErroOdonto(400, "Captura guiada não gera derivado: as fotos pertencem ao prontuário da clínica.");
  if (typeof b.tipo !== "string" || !(TIPOS_DERIVADO as readonly string[]).includes(b.tipo)) throw new ErroOdonto(400, `Tipo de derivado inválido: use ${TIPOS_DERIVADO.join(", ")}.`);
  if (typeof b.referencia !== "string" || !b.referencia.trim() || b.referencia.length > 200) throw new ErroOdonto(400, "Informe a referência do derivado (até 200 caracteres).");
  const chave = chaveValida(b.chave);
  const ja = await exec(sql`SELECT id, cliente_id, tipo, referencia FROM odonto_consent_derivados WHERE empresa_id = ${empresaId} AND chave = ${chave}`);
  if (ja.rows[0]) {
    const j = ja.rows[0];
    if (Number(j.cliente_id) !== clienteId || j.tipo !== b.tipo || j.referencia !== b.referencia.trim()) throw new ErroOdonto(409, "Esta chave já foi usada com outro derivado.");
    return { id: Number(j.id), repetido: true };
  }
  const ult = await ultimoDoEscopo(exec, empresaId, clienteId, item.finalidade, item.categoria);
  if (ult?.decisao !== "autorizou") throw new ErroOdonto(409, "Sem autorização ativa neste escopo: nenhum treino, modelo ou estatística novo pode ser gerado.");
  const novo = await exec(sql`INSERT INTO odonto_consent_derivados (empresa_id, aceite_id, cliente_id, tipo, referencia, chave)
    VALUES (${empresaId}, ${ult.id}, ${clienteId}, ${b.tipo}, ${b.referencia.trim()}, ${chave}) ON CONFLICT (empresa_id, chave) DO NOTHING RETURNING id`).catch(traduzirCorrida);
  if (!novo.rows[0]) throw new ErroOdonto(409, "Outro registro com a mesma chave aconteceu ao mesmo tempo. Recarregue e confira.");
  return { id: Number(novo.rows[0].id), repetido: false };
}

export async function derivadosDoCliente(exec: Executor, empresaId: number, clienteId: number) {
  await exigirCliente(exec, empresaId, clienteId);
  return derivadosDoEscopo(exec, empresaId, { clienteId });
}

/** Tudo que ainda precisa ser excluído na clínica: derivado de aceite revogado e ainda sem registro de exclusão. */
export async function pendenciasDeExclusao(exec: Executor, empresaId: number): Promise<DerivadoRastreado[]> {
  return derivadosDoEscopo(exec, empresaId, { somentePendentes: true });
}

/** Registra que um operador excluiu o derivado. O sistema não apaga arquivo de treino sozinho: ele guarda a prova de que a exclusão foi feita e por quem. */
export async function marcarDerivadoExcluido(exec: Executor, empresaId: number, profissionalId: number | null, derivadoId: number, nota: unknown) {
  const prof = exigirProfissional(profissionalId);
  if (typeof nota !== "string" || !nota.trim() || nota.length > 500) throw new ErroOdonto(400, "Descreva como a exclusão foi feita (até 500 caracteres).");
  const d = (await derivadosDoEscopo(exec, empresaId, { derivadoId }))[0];
  if (!d) throw new ErroOdonto(404, "Derivado não encontrado nesta clínica.");
  if (d.estadoDoAceite !== "revogado") throw new ErroOdonto(409, "Só se registra exclusão de derivado cuja autorização foi revogada.");
  const r = await exec(sql`INSERT INTO odonto_consent_derivados_exclusoes (derivado_id, empresa_id, profissional_id, nota) VALUES (${derivadoId}, ${empresaId}, ${prof}, ${nota.trim()}) ON CONFLICT (derivado_id) DO NOTHING RETURNING derivado_id`);
  return { derivadoId, repetido: r.rows.length === 0 };
}

// ───────────────────────────── Captura guiada (PAXCARE) ─────────────────────────────
/** Cada vista pertence a UMA categoria de autorização. O teste confere que nenhuma vista do catálogo de fotos fica sem categoria. */
export const CATEGORIA_POR_VISTA: Readonly<Record<string, string>> = {
  "rosto-repouso": "rosto", "sorriso-posado": "rosto", "sorriso-largo": "rosto",
  "perfil-direito": "perfil", "perfil-esquerdo": "perfil", "giro-direito": "perfil", "giro-esquerdo": "perfil",
  "frontal-oclusao": "intraoral", "lateral-direita": "intraoral", "lateral-esquerda": "intraoral",
  "oclusal-superior": "oclusal", "oclusal-inferior": "oclusal",
};
const ORDEM_GRUPOS = ["rosto-sorriso", "perfis-giro", "dentes-gengiva"];

export async function roteiroCapturaGuiada(exec: Executor, empresaId: number, clienteId: number) {
  await exigirCliente(exec, empresaId, clienteId);
  const itens = new Map((await catalogoConsentimento(exec, empresaId, clienteId)).filter((i) => i.finalidade === "captura_guiada").map((i) => [i.categoria, i]));
  const fotos = await exec(sql`SELECT DISTINCT ON (subtipo) subtipo, id FROM odonto_exames WHERE empresa_id = ${empresaId} AND client_id = ${clienteId} AND categoria = 'photo' AND area = 'odontologia' AND nome_arquivo LIKE 'foto-clinica-%' ORDER BY subtipo, id DESC`);
  const foto = new Map(fotos.rows.map((f: any) => [f.subtipo as string, Number(f.id)]));
  const passos = [...GRUPOS_FOTOS].sort((a, b) => ORDEM_GRUPOS.indexOf(a.id) - ORDEM_GRUPOS.indexOf(b.id)).flatMap((g) => g.vistas.map((v) => ({ vista: v.id, rotulo: v.rotulo, grupo: g.id, categoria: CATEGORIA_POR_VISTA[v.id] ?? null })));
  return passos.map((p, i) => {
    const item = p.categoria ? itens.get(p.categoria) : undefined;
    const estado: Estado = item?.estado ?? "sem_decisao";
    return { ordem: i + 1, ...p, estadoAutorizacao: estado, liberado: estado === "autorizado", fotoId: foto.get(p.vista) ?? null };
  });
}

/** Cada etapa da captura guiada exige a autorização da CATEGORIA da vista. Sem ela: 403, e a captura comum (sem guia) segue disponível. */
export async function exigirAutorizacaoCaptura(exec: Executor, empresaId: number, clienteId: number, vista: string): Promise<void> {
  await exigirCliente(exec, empresaId, clienteId);
  const categoria = CATEGORIA_POR_VISTA[vista];
  if (!categoria) throw new ErroOdonto(400, "Vista fotográfica inválida.");
  const estado = await estadoDoEscopo(exec, empresaId, clienteId, "captura_guiada", categoria);
  if (estado !== "autorizado") throw new ErroOdonto(403, `A captura guiada desta etapa precisa de autorização (${categoria}). Estado atual: ${estado.replace("_", " ")}. A foto comum, fora do guia, continua disponível.`);
}
