/**
 * Segmentos e especialidades da EMPRESA (taxonomia própria, separada da profissão do colaborador e do cargo de acesso).
 * Aditivo e reversível: três tabelas novas, nenhuma coluna existente é alterada. `empresas.area_atuacao` (conselho) segue como está.
 * Reversão: DROP TABLE empresa_segmentos, segmentos_especialidades, segmentos_catalogo (nada mais depende delas).
 */
import type { Pool } from "pg";

/** Segmentos propostos pelo CEO. Especialidades: só as duas ordenadas até agora; o restante o CEO cadastra pela tela. */
export const SEGMENTOS_INICIAIS: { slug: string; nome: string }[] = [
  { slug: "medicina", nome: "Medicina" },
  { slug: "odontologia", nome: "Odontologia" },
  { slug: "educacao-fisica", nome: "Educação Física" },
  { slug: "nutricao", nome: "Nutrição" },
  { slug: "fisioterapia", nome: "Fisioterapia" },
  { slug: "biomedicina-estetica", nome: "Biomedicina e Estética" },
  { slug: "psicologia", nome: "Psicologia" },
  { slug: "fonoaudiologia", nome: "Fonoaudiologia" },
  { slug: "enfermagem", nome: "Enfermagem" },
  { slug: "farmacia", nome: "Farmácia" },
  { slug: "terapia-ocupacional", nome: "Terapia Ocupacional" },
  { slug: "terapias-integrativas", nome: "Terapias Integrativas" },
];
export const ESPECIALIDADES_INICIAIS: { segmento: string; slug: string; nome: string }[] = [
  { segmento: "medicina", slug: "medicina-integrativa", nome: "Medicina Integrativa" },
  { segmento: "odontologia", slug: "estetica-dental", nome: "Estética Dental" },
];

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
  // Catálogo inicial: só insere o que falta; nunca altera nem apaga o que o CEO já mudou.
  for (const [i, s] of SEGMENTOS_INICIAIS.entries()) {
    await pool.query("INSERT INTO segmentos_catalogo (slug, nome, ordem) VALUES ($1,$2,$3) ON CONFLICT (slug) DO NOTHING", [s.slug, s.nome, i + 1]);
  }
  for (const e of ESPECIALIDADES_INICIAIS) {
    await pool.query(
      `INSERT INTO segmentos_especialidades (segmento_id, slug, nome, ordem)
       SELECT id, $2, $3, 1 FROM segmentos_catalogo WHERE slug = $1 ON CONFLICT (segmento_id, slug) DO NOTHING`,
      [e.segmento, e.slug, e.nome],
    );
  }
}

export interface CatalogoSegmento { id: number; slug: string; nome: string; especialidades: { id: number; slug: string; nome: string }[] }

export async function listarCatalogo(pool: Pool): Promise<CatalogoSegmento[]> {
  const seg = await pool.query("SELECT id, slug, nome FROM segmentos_catalogo WHERE ativo ORDER BY ordem, id");
  const esp = await pool.query("SELECT id, segmento_id, slug, nome FROM segmentos_especialidades WHERE ativo ORDER BY ordem, nome");
  return seg.rows.map((s) => ({
    id: s.id, slug: s.slug, nome: s.nome,
    especialidades: esp.rows.filter((e) => e.segmento_id === s.id).map((e) => ({ id: e.id, slug: e.slug, nome: e.nome })),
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
