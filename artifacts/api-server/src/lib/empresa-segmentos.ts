/**
 * Segmentos e especialidades da EMPRESA (taxonomia própria, separada da profissão do colaborador e do cargo de acesso).
 * Aditivo e reversível: três tabelas novas, nenhuma coluna existente é alterada. `empresas.area_atuacao` (conselho) segue como está.
 * Reversão: DROP TABLE empresa_segmentos, segmentos_especialidades, segmentos_catalogo (nada mais depende delas).
 */
import type { Pool } from "pg";

const CP = "Consulta Clínica Padrão";
const AM = "Anamnese Metabólica e Exames";
const MF = "Mapa Facial e Estética";
const AF = "Avaliação Física e Biomecânica";
const OD = "Odontograma Clínico";

interface EspSeed { nome: string; tela: string; descricao?: string }
interface SegSeed { slug: string; nome: string; conselho: string | null; observacao?: string; esp: EspSeed[] }

/**
 * Catálogo do CEO (especificação de 11/2026). `conselho` é só o conselho de REFERÊNCIA do segmento: a habilitação de cada
 * profissional é individual e não é deduzida daqui. `tela` é METADADO DE PLANEJAMENTO: não cria nem ativa anamnese,
 * odontograma ou qualquer tela, e não declara sigilo implementado.
 */
export const CATALOGO_INICIAL: SegSeed[] = [
  { slug: "medicina", nome: "Medicina", conselho: "CRM", esp: [
    { nome: "Medicina Integrativa", tela: AM }, { nome: "Endocrinologia", tela: AM }, { nome: "Cardiologia", tela: AM },
    { nome: "Ginecologia", tela: AM }, { nome: "Clínica Geral", tela: AM },
    { nome: "Ortopedia", tela: AF }, { nome: "Medicina do Esporte", tela: AF },
    { nome: "Oftalmologia", tela: CP }, { nome: "Cirurgia Plástica", tela: CP }, { nome: "Psiquiatria", tela: CP }, { nome: "Neurologia", tela: CP },
    { nome: "Dermatologia", tela: MF } ] },
  { slug: "odontologia", nome: "Odontologia", conselho: "CRO", esp: [
    { nome: "Estética Dental", tela: OD, descricao: "Lentes e facetas." }, { nome: "Implantodontia", tela: OD }, { nome: "Ortodontia", tela: OD },
    { nome: "Endodontia", tela: OD }, { nome: "Periodontia", tela: OD }, { nome: "Odontopediatria", tela: OD },
    { nome: "Cirurgia Bucomaxilofacial", tela: OD }, { nome: "Clínica Geral", tela: OD },
    { nome: "Harmonização Orofacial (HOF)", tela: MF } ] },
  { slug: "educacao-fisica", nome: "Educação Física", conselho: "CREF", esp: [
    { nome: "Personal Trainer", tela: "Avaliação Física e Treinos" }, { nome: "Pilates", tela: "Avaliação Física e Treinos" },
    { nome: "Performance Esportiva", tela: "Avaliação Física e Treinos" }, { nome: "Reabilitação Física", tela: "Avaliação Física e Treinos" } ] },
  { slug: "nutricao", nome: "Nutrição", conselho: "CRN", esp: [
    { nome: "Nutrição Esportiva", tela: AM }, { nome: "Emagrecimento", tela: AM }, { nome: "Nutrição Funcional", tela: AM },
    { nome: "Clínica Geral", tela: AM }, { nome: "Materno-Infantil", tela: CP } ] },
  { slug: "fisioterapia", nome: "Fisioterapia", conselho: "CREFITO", esp: [
    { nome: "Ortopédica & Esportiva", tela: "Avaliação Física e Reabilitação" }, { nome: "Pilates Clínico", tela: "Avaliação Física e Reabilitação" },
    { nome: "Quiropraxia & Osteopatia", tela: "Avaliação Física e Reabilitação" },
    { nome: "Dermatofuncional", tela: CP }, { nome: "Saúde Pélvica", tela: CP }, { nome: "Neurológica & Respiratória", tela: CP } ] },
  { slug: "biomedicina-estetica", nome: "Biomedicina e Estética", conselho: "CRBM", esp: [
    { nome: "Estética Avançada (Injetáveis)", tela: MF }, { nome: "Estética Facial", tela: CP }, { nome: "Estética Corporal", tela: CP },
    { nome: "Tricologia (Capilar)", tela: CP }, { nome: "Laser & Tecnologias", tela: CP }, { nome: "Análises Clínicas", tela: CP } ] },
  { slug: "psicologia", nome: "Psicologia", conselho: "CRP", observacao: "Sigilo Absoluto é requisito futuro; ainda não está implementado.", esp: [
    { nome: "Terapia Cognitiva (TCC)", tela: CP }, { nome: "Psicanálise", tela: CP }, { nome: "Neuropsicologia", tela: CP },
    { nome: "Infantil & Adolescente", tela: CP }, { nome: "Casal & Família", tela: CP } ] },
  { slug: "fonoaudiologia", nome: "Fonoaudiologia", conselho: "CRFa", esp: [
    { nome: "Motricidade Orofacial", tela: CP }, { nome: "Linguagem & Fala", tela: CP }, { nome: "Audiologia", tela: CP }, { nome: "Voz", tela: CP } ] },
  { slug: "enfermagem", nome: "Enfermagem", conselho: "COREN", esp: [
    { nome: "Enfermagem Estética", tela: MF }, { nome: "Terapia Injetável & Soroterapia", tela: CP },
    { nome: "Curativos & Pós-Operatório", tela: CP }, { nome: "Enfermagem Assistencial", tela: CP } ] },
  { slug: "farmacia", nome: "Farmácia Clínica e Estética", conselho: "CRF", esp: [
    { nome: "Farmácia Estética", tela: MF }, { nome: "Farmácia Clínica & Suplementação", tela: CP } ] },
  { slug: "terapia-ocupacional", nome: "Terapia Ocupacional", conselho: "CREFITO", esp: [
    { nome: "Integração Sensorial & Neuro", tela: CP }, { nome: "Reabilitação Funcional", tela: CP } ] },
  { slug: "terapias-integrativas", nome: "Terapias Integrativas e Bem-Estar", conselho: null, observacao: "Registro profissional livre ou opcional.", esp: [
    { nome: "Acupuntura", tela: CP }, { nome: "Massoterapia", tela: CP }, { nome: "Podologia", tela: CP }, { nome: "Ozonioterapia", tela: CP } ] },
];

export const slugify = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export class ErroSegmentos extends Error {
  constructor(public codigo: string, mensagem: string) { super(mensagem); }
}

export async function criarTabelasSegmentos(pool: Pool): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS segmentos_catalogo (
    id SERIAL PRIMARY KEY, slug TEXT NOT NULL UNIQUE, nome TEXT NOT NULL,
    ordem INTEGER NOT NULL DEFAULT 0, ativo BOOLEAN NOT NULL DEFAULT TRUE, criado_em TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await pool.query(`CREATE TABLE IF NOT EXISTS segmentos_especialidades (
    id SERIAL PRIMARY KEY, segmento_id INTEGER NOT NULL REFERENCES segmentos_catalogo(id),
    slug TEXT NOT NULL, nome TEXT NOT NULL, ordem INTEGER NOT NULL DEFAULT 0, ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (segmento_id, slug))`);
  await pool.query(`CREATE TABLE IF NOT EXISTS empresa_segmentos (
    id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id),
    segmento_id INTEGER NOT NULL REFERENCES segmentos_catalogo(id),
    especialidade_id INTEGER REFERENCES segmentos_especialidades(id),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS empresa_segmentos_uk
    ON empresa_segmentos (empresa_id, segmento_id, COALESCE(especialidade_id, 0))`);
  await pool.query(`CREATE INDEX IF NOT EXISTS empresa_segmentos_empresa_idx ON empresa_segmentos (empresa_id)`);
  await pool.query("ALTER TABLE segmentos_catalogo ADD COLUMN IF NOT EXISTS conselho TEXT");
  await pool.query("ALTER TABLE segmentos_catalogo ADD COLUMN IF NOT EXISTS observacao TEXT");
  await pool.query("ALTER TABLE segmentos_especialidades ADD COLUMN IF NOT EXISTS tela_planejada TEXT");
  await pool.query("ALTER TABLE segmentos_especialidades ADD COLUMN IF NOT EXISTS descricao TEXT");
  // Catálogo inicial: só insere o que falta; nunca apaga nem sobrescreve o que o CEO já mudou (metadado só preenche vazio).
  for (const [i, s] of CATALOGO_INICIAL.entries()) {
    await pool.query(
      `INSERT INTO segmentos_catalogo (slug, nome, ordem, conselho, observacao) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (slug) DO UPDATE SET conselho = COALESCE(segmentos_catalogo.conselho, EXCLUDED.conselho),
         observacao = COALESCE(segmentos_catalogo.observacao, EXCLUDED.observacao)`,
      [s.slug, s.nome, i + 1, s.conselho, s.observacao ?? null],
    );
    for (const [j, e] of s.esp.entries()) {
      await pool.query(
        `INSERT INTO segmentos_especialidades (segmento_id, slug, nome, ordem, tela_planejada, descricao)
         SELECT id, $2, $3, $4, $5, $6 FROM segmentos_catalogo WHERE slug = $1
         ON CONFLICT (segmento_id, slug) DO UPDATE SET tela_planejada = COALESCE(segmentos_especialidades.tela_planejada, EXCLUDED.tela_planejada),
           descricao = COALESCE(segmentos_especialidades.descricao, EXCLUDED.descricao)`,
        [s.slug, slugify(e.nome), e.nome, j + 1, e.tela, e.descricao ?? null],
      );
    }
  }
  // Nomes provisórios da primeira versão (ainda não editados) passam ao nome do catálogo do CEO.
  await pool.query("UPDATE segmentos_catalogo SET nome = 'Farmácia Clínica e Estética' WHERE slug = 'farmacia' AND nome = 'Farmácia'");
  await pool.query("UPDATE segmentos_catalogo SET nome = 'Terapias Integrativas e Bem-Estar' WHERE slug = 'terapias-integrativas' AND nome = 'Terapias Integrativas'");
}

export interface CatalogoSegmento {
  id: number; slug: string; nome: string; conselho: string | null; observacao: string | null;
  especialidades: { id: number; slug: string; nome: string; telaPlanejada: string | null; descricao: string | null }[];
}

export async function listarCatalogo(pool: Pool): Promise<CatalogoSegmento[]> {
  const seg = await pool.query("SELECT id, slug, nome, conselho, observacao FROM segmentos_catalogo WHERE ativo ORDER BY ordem, id");
  const esp = await pool.query("SELECT id, segmento_id, slug, nome, tela_planejada, descricao FROM segmentos_especialidades WHERE ativo ORDER BY ordem, nome");
  return seg.rows.map((s) => ({
    id: s.id, slug: s.slug, nome: s.nome, conselho: s.conselho, observacao: s.observacao,
    especialidades: esp.rows.filter((e) => e.segmento_id === s.id).map((e) => ({ id: e.id, slug: e.slug, nome: e.nome, telaPlanejada: e.tela_planejada, descricao: e.descricao })),
  }));
}

export interface ItemSegmentoEmpresa { segmentoId: number; especialidadeId: number | null }

export async function listarSegmentosDaEmpresa(pool: Pool, empresaId: number): Promise<ItemSegmentoEmpresa[]> {
  const r = await pool.query("SELECT segmento_id, especialidade_id FROM empresa_segmentos WHERE empresa_id = $1 ORDER BY segmento_id, especialidade_id NULLS FIRST", [empresaId]);
  return r.rows.map((x) => ({ segmentoId: x.segmento_id, especialidadeId: x.especialidade_id }));
}

/** Substitui o conjunto de segmentos da empresa, numa transação. Valida catálogo e coerência segmento x especialidade. */
export async function salvarSegmentosDaEmpresa(pool: Pool, empresaId: number, itens: unknown): Promise<ItemSegmentoEmpresa[]> {
  if (!Array.isArray(itens)) throw new ErroSegmentos("formato", "Envie a lista de segmentos.");
  const limpos: ItemSegmentoEmpresa[] = [];
  const vistos = new Set<string>();
  for (const bruto of itens) {
    const it = bruto as { segmentoId?: unknown; especialidadeId?: unknown };
    if (!Number.isInteger(it?.segmentoId)) throw new ErroSegmentos("segmento_invalido", "Segmento inválido.");
    if (it.especialidadeId !== null && it.especialidadeId !== undefined && !Number.isInteger(it.especialidadeId)) {
      throw new ErroSegmentos("especialidade_invalida", "Especialidade inválida.");
    }
    const item = { segmentoId: it.segmentoId as number, especialidadeId: (it.especialidadeId ?? null) as number | null };
    const chave = `${item.segmentoId}:${item.especialidadeId ?? 0}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    limpos.push(item);
  }
  const catalogo = await listarCatalogo(pool);
  for (const it of limpos) {
    const seg = catalogo.find((s) => s.id === it.segmentoId);
    if (!seg) throw new ErroSegmentos("segmento_invalido", "Segmento fora do catálogo ou desativado.");
    if (it.especialidadeId !== null && !seg.especialidades.some((e) => e.id === it.especialidadeId)) {
      throw new ErroSegmentos("especialidade_invalida", "A especialidade não pertence ao segmento escolhido.");
    }
  }
  // Segmento com especialidade escolhida não precisa também da linha "só segmento".
  const comEsp = new Set(limpos.filter((i) => i.especialidadeId !== null).map((i) => i.segmentoId));
  const finais = limpos.filter((i) => i.especialidadeId !== null || !comEsp.has(i.segmentoId));
  const cx = await pool.connect();
  try {
    await cx.query("BEGIN");
    const ex = await cx.query("SELECT 1 FROM empresas WHERE id = $1 FOR UPDATE", [empresaId]);
    if (!ex.rowCount) throw new ErroSegmentos("empresa_inexistente", "Empresa não encontrada.");
    await cx.query("DELETE FROM empresa_segmentos WHERE empresa_id = $1", [empresaId]);
    for (const it of finais) {
      await cx.query("INSERT INTO empresa_segmentos (empresa_id, segmento_id, especialidade_id) VALUES ($1,$2,$3)", [empresaId, it.segmentoId, it.especialidadeId]);
    }
    await cx.query("COMMIT");
  } catch (e) {
    await cx.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    cx.release();
  }
  return listarSegmentosDaEmpresa(pool, empresaId);
}

export interface PropostaClassificacao {
  candidatas: { id: number; nome: string }[];
  excluidas: { id: number; nome: string; motivo: string }[];
}

/**
 * SOMENTE LEITURA: quais empresas seriam classificadas como Medicina > Medicina Integrativa por ordem do CEO.
 * Entram só as clínicas ativas, de área "medicina", sem nenhuma classificação de segmento e sem marca de teste/técnica.
 * Nada é gravado aqui.
 */
export async function proporClassificacaoMedicina(pool: Pool): Promise<PropostaClassificacao> {
  const r = await pool.query(`SELECT e.id, e.nome, e.tipo, e.status, e.ativa, e.area_atuacao, COALESCE(e.is_platform_owner, false) AS dono,
      EXISTS (SELECT 1 FROM empresa_segmentos s WHERE s.empresa_id = e.id) AS ja
    FROM empresas e ORDER BY e.id`);
  const candidatas: PropostaClassificacao["candidatas"] = [];
  const excluidas: PropostaClassificacao["excluidas"] = [];
  for (const e of r.rows) {
    let motivo: string | null = null;
    if (e.dono) motivo = "registro técnico da plataforma";
    else if (e.tipo !== "clinic") motivo = "registro técnico (não é clínica independente)";
    else if (e.status === "ARQUIVADA" || e.ativa === false) motivo = "arquivada ou inativa";
    else if (/\b(teste|test|demo|sintetic[ao])\b/i.test(e.nome ?? "")) motivo = "parece registro de teste";
    else if (e.ja) motivo = "já tem classificação específica (preservada)";
    else if (e.area_atuacao !== "medicina") motivo = e.area_atuacao ? `área de atuação ${e.area_atuacao}` : "área de atuação não informada (não presumida)";
    if (motivo) excluidas.push({ id: e.id, nome: e.nome, motivo }); else candidatas.push({ id: e.id, nome: e.nome });
  }
  return { candidatas, excluidas };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────
// FONTE ÚNICA da classificação da empresa: empresa_segmentos (CATEGORIA + ESPECIALIDADES).
// Tudo abaixo DERIVA dela. `empresas.area_atuacao` é legado: não é mais lida nem gravada pelo sistema.
// REMOÇÃO DO LEGADO (a executar só com ordem do CEO, depois de homologar): DROP da coluna `area_atuacao` e do campo
// `areaAtuacao` do schema Drizzle; a resposta HTTP `areaAtuacao` (derivada) sai junto quando nenhum cliente a ler.
// ─────────────────────────────────────────────────────────────────────────────────────────────

export interface CategoriaDaEmpresa { slug: string; nome: string; especialidades: { slug: string; nome: string }[] }

/** Valores do campo legado `area_atuacao` que têm categoria equivalente EXATA no catálogo. */
export const AREA_LEGADA_EXATA = ["medicina", "odontologia", "fisioterapia", "nutricao", "psicologia", "enfermagem"] as const;

/** Valor legado DERIVADO da nova fonte (primeira categoria equivalente; "outra" se só houver categorias sem equivalente; null sem categoria). */
export function areaLegadaDerivada(categorias: { slug: string }[]): string | null {
  if (!categorias.length) return null;
  const achada = categorias.find((c) => (AREA_LEGADA_EXATA as readonly string[]).includes(c.slug));
  return achada ? achada.slug : "outra";
}

/** Categorias e especialidades de várias empresas (uma consulta). Empresa sem registro devolve lista vazia. */
export async function categoriasDasEmpresas(pool: Pool, ids: number[]): Promise<Map<number, CategoriaDaEmpresa[]>> {
  const mapa = new Map<number, CategoriaDaEmpresa[]>(ids.map((i) => [i, []]));
  if (!ids.length) return mapa;
  const r = await pool.query(
    `SELECT es.empresa_id, s.slug AS seg_slug, s.nome AS seg_nome, s.ordem AS seg_ordem, e.slug AS esp_slug, e.nome AS esp_nome, e.ordem AS esp_ordem
       FROM empresa_segmentos es
       JOIN segmentos_catalogo s ON s.id = es.segmento_id
       LEFT JOIN segmentos_especialidades e ON e.id = es.especialidade_id
      WHERE es.empresa_id = ANY($1::int[])
      ORDER BY es.empresa_id, s.ordem, e.ordem NULLS FIRST`, [ids]);
  for (const x of r.rows) {
    const lista = mapa.get(x.empresa_id)!;
    let c = lista.find((k) => k.slug === x.seg_slug);
    if (!c) { c = { slug: x.seg_slug, nome: x.seg_nome, especialidades: [] }; lista.push(c); }
    if (x.esp_slug) c.especialidades.push({ slug: x.esp_slug, nome: x.esp_nome });
  }
  return mapa;
}

/**
 * Habilitação do ATENDIMENTO (menu de ações) derivada da classificação da empresa. Mapeamento só onde o nome coincide ou é literal:
 * medicina, odontologia, fisioterapia e nutrição = mesmo nome; Biomedicina e Estética = estética; Educação Física só pelas
 * especialidades Personal Trainer e Pilates. Categoria sem módulo de atendimento (ex.: Psicologia) não habilita ação específica:
 * a empresa recebe apenas as ações gerais. Isto NÃO concede acesso a nada: é só o catálogo de ações do menu.
 */
export function habilitacaoAtendimentoDe(categorias: CategoriaDaEmpresa[]): { segmentos: string[]; especialidades: string[] } {
  const segmentos = new Set<string>();
  const especialidades: string[] = [];
  for (const c of categorias) {
    const direto = ({ medicina: "medicina", odontologia: "odontologia", fisioterapia: "fisioterapia", nutricao: "nutricao", "biomedicina-estetica": "estetica" } as Record<string, string>)[c.slug];
    if (direto) { segmentos.add(direto); for (const e of c.especialidades) especialidades.push(`${direto}/${e.slug}`); }
    if (c.slug === "educacao-fisica") {
      for (const e of c.especialidades) {
        if (e.slug === "personal-trainer") segmentos.add("personal_trainer");
        if (e.slug === "pilates") segmentos.add("pilates");
      }
    }
  }
  return { segmentos: [...segmentos], especialidades };
}

export async function habilitacaoAtendimentoDaEmpresa(pool: Pool, empresaId: number) {
  const cats = (await categoriasDasEmpresas(pool, [empresaId])).get(empresaId) ?? [];
  return { ...habilitacaoAtendimentoDe(cats), categorias: cats };
}

export interface RelatorioMigracaoLegada {
  migradas: { id: number; nome: string; areaLegada: string; categoria: string }[];
  semEquivalente: { id: number; nome: string; areaLegada: string | null; motivo: string }[];
  jaClassificadas: number;
}

/**
 * Migra `area_atuacao` -> classificação SÓ quando a empresa NÃO tem nenhuma categoria e o valor legado tem equivalente EXATO.
 * Grava a categoria sem especialidade (nada de especialidade inventada). Idempotente; nunca apaga nem sobrescreve; `aplicar=false` só relata.
 */
export async function migrarAreaLegadaParaCategoria(pool: Pool, aplicar: boolean): Promise<RelatorioMigracaoLegada> {
  const emp = await pool.query(`SELECT e.id, e.nome, e.area_atuacao,
      EXISTS (SELECT 1 FROM empresa_segmentos s WHERE s.empresa_id = e.id) AS ja FROM empresas e ORDER BY e.id`);
  const cat = await listarCatalogo(pool);
  const rel: RelatorioMigracaoLegada = { migradas: [], semEquivalente: [], jaClassificadas: 0 };
  for (const e of emp.rows) {
    if (e.ja) { rel.jaClassificadas++; continue; }
    const seg = cat.find((s) => s.slug === e.area_atuacao && (AREA_LEGADA_EXATA as readonly string[]).includes(s.slug));
    if (!seg) { rel.semEquivalente.push({ id: e.id, nome: e.nome, areaLegada: e.area_atuacao ?? null, motivo: e.area_atuacao ? "valor legado sem categoria equivalente exata" : "sem área legada e sem categoria (nada a migrar)" }); continue; }
    if (aplicar) await pool.query("INSERT INTO empresa_segmentos (empresa_id, segmento_id, especialidade_id) SELECT $1,$2,NULL WHERE NOT EXISTS (SELECT 1 FROM empresa_segmentos WHERE empresa_id=$1)", [e.id, seg.id]);
    rel.migradas.push({ id: e.id, nome: e.nome, areaLegada: e.area_atuacao, categoria: seg.nome });
  }
  return rel;
}
