/**
 * PAX MEMBER — vitrine da clínica, recomendações ao titular e nota dos clientes.
 * Monetização: só aparece como recomendação a clínica com o módulo ATIVO (decisão do dono da plataforma), vitrine publicada e conteúdo mínimo.
 * Tudo vem do banco: categorias e especialidades do cadastro, região da tabela brasil_ufs, nota das avaliações. Nada de preço aqui.
 * Só dado público sai para o titular: nome, local, diferencial, nota. Nunca cliente, contato interno ou dado clínico.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirVitrine } from "./vitrine-schema";
import { ErroMember } from "./servico";
import { origensDoCliente } from "./diretorio";

type Linhas<T> = { rows: T[] };
const rows = async <T>(q: SQL): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;
const um = async <T>(q: SQL): Promise<T | undefined> => (await rows<T>(q))[0];
const cmp = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });
/** Minúsculas e sem acento: "São Paulo" e "sao paulo" são a mesma cidade. */
export const normalizar = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// ------------------------------------------------------------------ nota (funções puras)
export interface AgregadoNota { total: number; somaAtendimento: number; somaQualidade: number; distribuicao: [number, number, number, number, number] }
export interface NotaDto {
  total: number; geral: number | null; atendimento: number | null; qualidade: number | null;
  /** Quantas avaliações caíram em 1, 2, 3, 4 e 5 estrelas (média dos dois quesitos arredondada, meio sobe). */
  distribuicao: [number, number, number, number, number];
}
const umaCasa = (x: number): number => Math.round((x + Number.EPSILON) * 10) / 10;
export const SEM_NOTA: NotaDto = { total: 0, geral: null, atendimento: null, qualidade: null, distribuicao: [0, 0, 0, 0, 0] };

/** Sem avaliação = sem nota (nunca zero). Nota geral = média simples dos dois quesitos de todas as avaliações ativas. */
export function montarNota(a: AgregadoNota): NotaDto {
  if (!a.total || a.total < 1) return { ...SEM_NOTA };
  return {
    total: a.total,
    geral: umaCasa((a.somaAtendimento + a.somaQualidade) / (2 * a.total)),
    atendimento: umaCasa(a.somaAtendimento / a.total),
    qualidade: umaCasa(a.somaQualidade / a.total),
    distribuicao: a.distribuicao,
  };
}
/** Agrega avaliações já lidas (usado nos testes e na lista de comentários). */
export function agregarAvaliacoes(av: Array<{ atendimento: number; qualidade: number }>): AgregadoNota {
  const dist: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sa = 0; let sq = 0;
  for (const x of av) { sa += x.atendimento; sq += x.qualidade; dist[Math.min(5, Math.max(1, Math.round((x.atendimento + x.qualidade) / 2))) - 1] += 1; }
  return { total: av.length, somaAtendimento: sa, somaQualidade: sq, distribuicao: dist };
}

async function notas(empresaIds: number[]): Promise<Map<number, NotaDto>> {
  const mapa = new Map<number, NotaDto>();
  if (empresaIds.length === 0) return mapa;
  const r = await rows<{ empresa_id: number; total: string; sa: string; sq: string; d1: string; d2: string; d3: string; d4: string; d5: string }>(sql`
    SELECT empresa_id, COUNT(*) AS total, SUM(atendimento) AS sa, SUM(qualidade) AS sq,
           COUNT(*) FILTER (WHERE ROUND((atendimento + qualidade) / 2.0) = 1) AS d1, COUNT(*) FILTER (WHERE ROUND((atendimento + qualidade) / 2.0) = 2) AS d2,
           COUNT(*) FILTER (WHERE ROUND((atendimento + qualidade) / 2.0) = 3) AS d3, COUNT(*) FILTER (WHERE ROUND((atendimento + qualidade) / 2.0) = 4) AS d4,
           COUNT(*) FILTER (WHERE ROUND((atendimento + qualidade) / 2.0) = 5) AS d5
      FROM empresa_avaliacoes WHERE ativa AND empresa_id IN (${sql.join(empresaIds.map((i) => sql`${i}`), sql`, `)}) GROUP BY empresa_id`);
  for (const x of r) mapa.set(x.empresa_id, montarNota({ total: Number(x.total), somaAtendimento: Number(x.sa), somaQualidade: Number(x.sq), distribuicao: [Number(x.d1), Number(x.d2), Number(x.d3), Number(x.d4), Number(x.d5)] }));
  return mapa;
}

// ------------------------------------------------------------------ vitrine: edição pela clínica
export const LIMITES = { chamada: 120, diferencial: 600, sobre: 2000, destaques: 6, destaque: 80 } as const;
export interface VitrineConteudo { chamada: string; diferencial: string; sobre: string; destaques: string[]; publicada: boolean }
export interface VitrineAdminDto extends VitrineConteudo {
  empresaId: number; clinica: string; moduloAtivo: boolean; moduloAtivadoEm: string | null; nota: NotaDto;
}

/** Texto puro: tira caracteres de controle e espaços das pontas. Nunca interpreta marcação. */
export const limparTexto = (v: unknown, max: number): string =>
  String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\r\n/g, "\n").trim().slice(0, max);

export function validarConteudo(b: { chamada?: unknown; diferencial?: unknown; sobre?: unknown; destaques?: unknown; publicada?: unknown }): VitrineConteudo {
  const brutos = Array.isArray(b.destaques) ? b.destaques : [];
  if (brutos.length > LIMITES.destaques) throw new ErroMember(400, "destaques", `No máximo ${LIMITES.destaques} destaques.`);
  const destaques = brutos.map((x) => limparTexto(x, LIMITES.destaque)).filter(Boolean);
  const c: VitrineConteudo = {
    chamada: limparTexto(b.chamada, LIMITES.chamada), diferencial: limparTexto(b.diferencial, LIMITES.diferencial),
    sobre: limparTexto(b.sobre, LIMITES.sobre), destaques, publicada: b.publicada === true,
  };
  if (c.publicada && (!c.chamada || !c.diferencial)) throw new ErroMember(422, "conteudo_minimo", "Preencha a chamada e o diferencial para publicar a vitrine.");
  return c;
}

async function clinicaAtiva(empresaId: number): Promise<{ id: number; nome: string }> {
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) throw new ErroMember(400, "empresa", "Clínica inválida.");
  const e = await um<{ id: number; nome: string }>(sql`SELECT id, nome FROM empresas WHERE id=${empresaId} AND ativa=true AND status='ATIVO' AND tipo='clinic'`);
  if (!e) throw new ErroMember(404, "empresa", "Clínica inválida ou inativa.");
  return e;
}

type VitrineRow = { modulo_ativo: boolean; modulo_ativado_em: string | null; publicada: boolean; chamada: string; diferencial: string; sobre: string; destaques: string[] };
export async function lerVitrineAdmin(empresaId: number): Promise<VitrineAdminDto> {
  await garantirVitrine();
  const e = await clinicaAtiva(empresaId);
  const v = await um<VitrineRow>(sql`SELECT modulo_ativo, modulo_ativado_em, publicada, chamada, diferencial, sobre, destaques FROM empresa_vitrine WHERE empresa_id=${empresaId}`);
  const nota = (await notas([empresaId])).get(empresaId) ?? { ...SEM_NOTA };
  return {
    empresaId, clinica: e.nome, moduloAtivo: v?.modulo_ativo ?? false, moduloAtivadoEm: v?.modulo_ativado_em ?? null, publicada: v?.publicada ?? false,
    chamada: v?.chamada ?? "", diferencial: v?.diferencial ?? "", sobre: v?.sobre ?? "", destaques: v?.destaques ?? [], nota,
  };
}

const arrT = (a: string[]): SQL => a.length ? sql`ARRAY[${sql.join(a.map((x) => sql`${x}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;

export async function salvarVitrine(empresaId: number, dados: unknown): Promise<VitrineAdminDto> {
  await garantirVitrine();
  await clinicaAtiva(empresaId);
  const c = validarConteudo((dados ?? {}) as Record<string, unknown>);
  await db.execute(sql`INSERT INTO empresa_vitrine (empresa_id, publicada, chamada, diferencial, sobre, destaques)
    VALUES (${empresaId}, ${c.publicada}, ${c.chamada}, ${c.diferencial}, ${c.sobre}, ${arrT(c.destaques)})
    ON CONFLICT (empresa_id) DO UPDATE SET publicada=EXCLUDED.publicada, chamada=EXCLUDED.chamada, diferencial=EXCLUDED.diferencial,
      sobre=EXCLUDED.sobre, destaques=EXCLUDED.destaques, atualizado_em=NOW()`);
  return lerVitrineAdmin(empresaId);
}

/** Liga ou desliga o módulo pago. Só o dono da plataforma chega aqui (a rota confere). Desligar não apaga o conteúdo. */
export async function definirModulo(empresaId: number, ativo: boolean, ator: string): Promise<VitrineAdminDto> {
  await garantirVitrine();
  await clinicaAtiva(empresaId);
  await db.execute(sql`INSERT INTO empresa_vitrine (empresa_id, modulo_ativo, modulo_ativado_em, modulo_ativado_por)
    VALUES (${empresaId}, ${ativo}, ${ativo ? sql`NOW()` : sql`NULL`}, ${ator})
    ON CONFLICT (empresa_id) DO UPDATE SET modulo_ativo=EXCLUDED.modulo_ativo, modulo_ativado_por=EXCLUDED.modulo_ativado_por, atualizado_em=NOW(),
      modulo_ativado_em=CASE WHEN EXCLUDED.modulo_ativo THEN COALESCE(empresa_vitrine.modulo_ativado_em, NOW()) ELSE empresa_vitrine.modulo_ativado_em END`);
  return lerVitrineAdmin(empresaId);
}

// ------------------------------------------------------------------ recomendações
export interface RecomendacaoDto {
  empresaId: number; nome: string; cidade: string | null; estado: string | null; regiao: string | null;
  categorias: { slug: string; nome: string }[]; especialidades: string[]; chamada: string; diferencial: string; nota: NotaDto;
}
export interface FacetasDto {
  categorias: { slug: string; nome: string }[]; especialidades: string[]; regioes: string[]; estados: { uf: string; nome: string }[]; cidades: string[];
}
export interface FiltroRecomendacao { categoria?: string; especialidade?: string; regiao?: string; estado?: string; cidade?: string }
export interface LinhaRecomendacao {
  empresaId: number; nome: string; cidade: string | null; estado: string | null; regiao: string | null; ufNome: string | null; chamada: string; diferencial: string;
  segSlug: string | null; segNome: string | null; segOrdem: number | null; espNome: string | null;
}

/** Monta a lista (uma entrada por clínica), tira onde a pessoa já é cliente e ordena: nota maior, mais avaliações, nome. */
export function montarRecomendacoes(linhas: LinhaRecomendacao[], jaCliente: Set<number>, notaDe: Map<number, NotaDto>): RecomendacaoDto[] {
  const por = new Map<number, RecomendacaoDto & { _cats: Map<string, string>; _esp: Set<string> }>();
  for (const l of linhas) {
    if (jaCliente.has(l.empresaId)) continue;
    let r = por.get(l.empresaId);
    if (!r) {
      r = { empresaId: l.empresaId, nome: l.nome, cidade: l.cidade, estado: l.estado, regiao: l.regiao, categorias: [], especialidades: [], chamada: l.chamada, diferencial: l.diferencial,
        nota: notaDe.get(l.empresaId) ?? { ...SEM_NOTA }, _cats: new Map(), _esp: new Set() };
      por.set(l.empresaId, r);
    }
    if (l.segSlug && l.segNome) r._cats.set(l.segSlug, l.segNome);
    if (l.espNome) r._esp.add(l.espNome);
  }
  return [...por.values()].map(({ _cats, _esp, ...r }) => ({
    ...r, categorias: [..._cats].map(([slug, nome]) => ({ slug, nome })).sort((a, b) => cmp(a.nome, b.nome)), especialidades: [..._esp].sort(cmp),
  })).sort((a, b) => (b.nota.geral ?? -1) - (a.nota.geral ?? -1) || b.nota.total - a.nota.total || cmp(a.nome, b.nome));
}

/** Opções de cada filtro, tiradas só do que realmente está na lista (nunca uma opção que leve a lista vazia). */
export function montarFacetas(lista: RecomendacaoDto[], ufNome: Map<string, string>): FacetasDto {
  const cats = new Map<string, string>(); const esp = new Set<string>(); const reg = new Set<string>(); const uf = new Set<string>(); const cid = new Map<string, string>();
  for (const r of lista) {
    for (const c of r.categorias) cats.set(c.slug, c.nome);
    for (const e of r.especialidades) esp.add(e);
    if (r.regiao) reg.add(r.regiao);
    if (r.estado) uf.add(r.estado.trim().toUpperCase());
    if (r.cidade?.trim() && !cid.has(normalizar(r.cidade))) cid.set(normalizar(r.cidade), r.cidade.trim());
  }
  return {
    categorias: [...cats].map(([slug, nome]) => ({ slug, nome })).sort((a, b) => cmp(a.nome, b.nome)), especialidades: [...esp].sort(cmp), regioes: [...reg].sort(cmp),
    estados: [...uf].map((u) => ({ uf: u, nome: ufNome.get(u) ?? u })).sort((a, b) => cmp(a.nome, b.nome)), cidades: [...cid.values()].sort(cmp),
  };
}

/** Filtros combináveis (E). Cidade, região e especialidade comparam sem acento e sem diferença de maiúscula. */
export function filtrarRecomendacoes(lista: RecomendacaoDto[], f: FiltroRecomendacao): RecomendacaoDto[] {
  const q = (v?: string) => (v && v.trim() ? normalizar(v) : null);
  const cat = f.categoria?.trim() || null; const esp = q(f.especialidade); const reg = q(f.regiao); const uf = q(f.estado); const cid = q(f.cidade);
  return lista.filter((r) =>
    (cat === null || r.categorias.some((c) => c.slug === cat))
    && (esp === null || r.especialidades.some((e) => normalizar(e) === esp))
    && (reg === null || (r.regiao !== null && normalizar(r.regiao) === reg))
    && (uf === null || (r.estado !== null && normalizar(r.estado) === uf))
    && (cid === null || (r.cidade !== null && normalizar(r.cidade) === cid)));
}

async function linhasElegiveis(empresaId?: number): Promise<LinhaRecomendacao[]> {
  const so = empresaId ? sql`AND e.id = ${empresaId}` : sql``;
  const r = await rows<{ empresa_id: number; nome: string; cidade: string | null; estado: string | null; regiao: string | null; uf_nome: string | null; chamada: string; diferencial: string; seg_slug: string | null; seg_nome: string | null; seg_ordem: number | null; esp_nome: string | null }>(sql`
    SELECT e.id AS empresa_id, e.nome, e.cidade, e.estado, u.regiao, u.nome AS uf_nome, v.chamada, v.diferencial,
           sc.slug AS seg_slug, sc.nome AS seg_nome, sc.ordem AS seg_ordem, se.nome AS esp_nome
      FROM empresas e
      JOIN empresa_vitrine v ON v.empresa_id = e.id AND v.modulo_ativo AND v.publicada AND btrim(v.chamada) <> '' AND btrim(v.diferencial) <> ''
      LEFT JOIN brasil_ufs u ON u.uf = upper(btrim(e.estado))
      LEFT JOIN empresa_segmentos es ON es.empresa_id = e.id
      LEFT JOIN segmentos_catalogo sc ON sc.id = es.segmento_id AND sc.ativo
      LEFT JOIN segmentos_especialidades se ON se.id = es.especialidade_id
     WHERE e.ativa AND e.status = 'ATIVO' AND e.tipo = 'clinic' ${so}`);
  return r.map((x) => ({ empresaId: x.empresa_id, nome: x.nome, cidade: x.cidade, estado: x.estado, regiao: x.regiao, ufNome: x.uf_nome, chamada: x.chamada, diferencial: x.diferencial,
    segSlug: x.seg_slug, segNome: x.seg_nome, segOrdem: x.seg_ordem, espNome: x.esp_nome }));
}

export interface RecomendacoesDto { total: number; facetas: FacetasDto; recomendacoes: RecomendacaoDto[] }

export async function recomendacoesDoTitular(clientId: number, filtro: FiltroRecomendacao): Promise<RecomendacoesDto> {
  await garantirVitrine();
  const linhas = await linhasElegiveis();
  const cliente = new Set((await origensDoCliente(clientId)).keys());
  const ids = [...new Set(linhas.map((l) => l.empresaId))].filter((i) => !cliente.has(i));
  const todas = montarRecomendacoes(linhas, cliente, await notas(ids));
  const ufNome = new Map<string, string>(); for (const l of linhas) if (l.estado && l.ufNome) ufNome.set(l.estado.trim().toUpperCase(), l.ufNome);
  return { total: todas.length, facetas: montarFacetas(todas, ufNome), recomendacoes: filtrarRecomendacoes(todas, filtro) };
}

// ------------------------------------------------------------------ tela cheia da vitrine
export interface VitrineTelaDto {
  empresaId: number; nome: string; cidade: string | null; estado: string | null; regiao: string | null;
  categorias: { slug: string; nome: string }[]; especialidades: string[];
  chamada: string; diferencial: string; sobre: string; destaques: string[]; nota: NotaDto;
  avaliacoes: { em: string; atendimento: number; qualidade: number; comentario: string }[]; souCliente: boolean;
}

export async function vitrineParaTitular(clientId: number, empresaId: number): Promise<VitrineTelaDto> {
  await garantirVitrine();
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) throw new ErroMember(404, "vitrine", "Vitrine não disponível.");
  const linhas = await linhasElegiveis(empresaId);
  if (linhas.length === 0) throw new ErroMember(404, "vitrine", "Vitrine não disponível.");
  const v = (await um<{ sobre: string; destaques: string[] }>(sql`SELECT sobre, destaques FROM empresa_vitrine WHERE empresa_id=${empresaId}`))!;
  const [rec] = montarRecomendacoes(linhas, new Set(), await notas([empresaId]));
  const av = await rows<{ criado_em: string; atendimento: number; qualidade: number; comentario: string }>(sql`
    SELECT criado_em, atendimento, qualidade, comentario FROM empresa_avaliacoes WHERE empresa_id=${empresaId} AND ativa AND btrim(comentario) <> '' ORDER BY criado_em DESC, id DESC LIMIT 10`);
  const souCliente = (await origensDoCliente(clientId)).has(empresaId);
  return {
    empresaId, nome: rec!.nome, cidade: rec!.cidade, estado: rec!.estado, regiao: rec!.regiao, categorias: rec!.categorias, especialidades: rec!.especialidades,
    chamada: rec!.chamada, diferencial: rec!.diferencial, sobre: v.sobre, destaques: v.destaques, nota: rec!.nota,
    avaliacoes: av.map((a) => ({ em: a.criado_em, atendimento: a.atendimento, qualidade: a.qualidade, comentario: a.comentario })), souCliente,
  };
}

// ------------------------------------------------------------------ avaliação do cliente
export interface AvaliacaoEntrada { atendimento: number; qualidade: number; comentario: string }
export function validarAvaliacao(b: { atendimento?: unknown; qualidade?: unknown; comentario?: unknown }): AvaliacaoEntrada {
  const nota = (v: unknown, rotulo: string): number => {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 5) throw new ErroMember(400, "nota", `Dê uma nota de 1 a 5 para ${rotulo}.`);
    return v;
  };
  const comentario = limparTexto(b.comentario, 501);
  if (comentario.length > 500) throw new ErroMember(400, "comentario", "O comentário pode ter até 500 caracteres.");
  return { atendimento: nota(b.atendimento, "o atendimento"), qualidade: nota(b.qualidade, "a qualidade"), comentario };
}

export interface AvaliacaoTitularDto {
  empresaId: number; clinica: string; podeAvaliar: boolean; minha: AvaliacaoEntrada | null; nota: NotaDto;
}
export async function avaliacaoDoTitular(clientId: number, empresaId: number): Promise<AvaliacaoTitularDto> {
  await garantirVitrine();
  const e = await clinicaAtiva(empresaId);
  const pode = (await origensDoCliente(clientId)).has(empresaId);
  const minha = pode ? await um<AvaliacaoEntrada>(sql`SELECT atendimento, qualidade, comentario FROM empresa_avaliacoes WHERE empresa_id=${empresaId} AND client_id=${clientId} AND ativa`) : undefined;
  return { empresaId, clinica: e.nome, podeAvaliar: pode, minha: minha ?? null, nota: (await notas([empresaId])).get(empresaId) ?? { ...SEM_NOTA } };
}

/** A nova avaliação substitui a anterior do mesmo cliente: a antiga fica inativa (histórico preservado), nunca é apagada. */
export async function avaliarClinica(clientId: number, empresaId: number, dados: unknown): Promise<AvaliacaoTitularDto> {
  await garantirVitrine();
  await clinicaAtiva(empresaId);
  const a = validarAvaliacao((dados ?? {}) as Record<string, unknown>);
  if (!(await origensDoCliente(clientId)).has(empresaId)) throw new ErroMember(403, "nao_cliente", "Só quem é cliente desta clínica pode avaliá-la.");
  await db.transaction(async (tx) => {
    // Duas respostas ao mesmo tempo do mesmo cliente: a segunda espera a primeira e a substitui (nunca estoura o índice único).
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${empresaId}::int, ${clientId}::int)`);
    await tx.execute(sql`UPDATE empresa_avaliacoes SET ativa=FALSE WHERE empresa_id=${empresaId} AND client_id=${clientId} AND ativa`);
    await tx.execute(sql`INSERT INTO empresa_avaliacoes (empresa_id, client_id, atendimento, qualidade, comentario) VALUES (${empresaId}, ${clientId}, ${a.atendimento}, ${a.qualidade}, ${a.comentario})`);
  });
  return avaliacaoDoTitular(clientId, empresaId);
}
