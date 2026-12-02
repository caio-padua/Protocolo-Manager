/**
 * Aprendizado das orientações: apelidos (aliases) e perguntas sem resposta (lacunas).
 * Regras: o apelido só ajuda a ACHAR a orientação; nunca muda o texto aprovado enviado ao cliente.
 * Orientação em rascunho entra na sugestão (para medir cobertura), mas só a aprovada responde de verdade.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { candidatas, escolhaDeterministica, type OrientacaoAprovada } from "./atendimento-telegram";

/** Apelidos: jeitos diferentes de o cliente perguntar a mesma coisa. Só ajudam a achar a orientação; não mudam o texto enviado. */
export async function aplicarMigracaoAliases(exec: { execute(q: ReturnType<typeof sql>): Promise<unknown> }): Promise<void> {
  await exec.execute(sql`ALTER TABLE orientacoes_aprovadas ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}'`);
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS orientacoes_alias_log (
    id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, orientacao_id BIGINT NOT NULL, alias TEXT NOT NULL,
    origem TEXT NOT NULL, lote TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS orientacoes_simulacoes (
    id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, lote TEXT NOT NULL, rodada INTEGER NOT NULL DEFAULT 1,
    pergunta TEXT NOT NULL, categoria_esperada TEXT, orientacao_esperada_id BIGINT, orientacao_achada_id BIGINT,
    pontos INTEGER NOT NULL DEFAULT 0, resultado TEXT NOT NULL CHECK (resultado IN ('acerto','erro','sem_resposta','ambigua')),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}

export interface OrientacaoBusca extends OrientacaoAprovada { status: string; categoria: string | null; subcategoria: string | null; }

export async function carregarParaBusca(empresaId: number, incluirRascunhos: boolean): Promise<OrientacaoBusca[]> {
  const r = await db.execute(sql`SELECT id, tema, perguntas_exemplo || ' ' || array_to_string(aliases, ' | ') AS pe, resposta, status, categoria, subcategoria
    FROM orientacoes_aprovadas WHERE empresa_id=${empresaId}
      AND ${incluirRascunhos ? sql`status IN ('aprovada','rascunho')` : sql`status='aprovada'`} ORDER BY id`);
  return (r.rows as { id: number | string; tema: string; pe: string; resposta: string; status: string; categoria: string | null; subcategoria: string | null }[])
    .map((x) => ({ id: Number(x.id), tema: x.tema, perguntasExemplo: x.pe, resposta: x.resposta, status: x.status, categoria: x.categoria, subcategoria: x.subcategoria }));
}

export interface Sugestao {
  achada: { id: number; tema: string; status: string; categoria: string | null; pontos: number } | null;
  ambigua: boolean;
  candidatas: { id: number; tema: string; status: string; pontos: number }[];
}

export function avaliarPergunta(pergunta: string, base: OrientacaoBusca[]): Sugestao {
  const c = candidatas(pergunta, base, 5);
  const escolhida = escolhaDeterministica(c);
  const mapa = new Map(base.map((o) => [o.id, o]));
  const lista = c.map((x) => ({ id: x.orientacao.id, tema: x.orientacao.tema, status: mapa.get(x.orientacao.id)!.status, pontos: x.pontos }));
  const ambigua = c.length > 1 && c[0].pontos >= 2 && c[0].pontos === c[1].pontos;
  const o = escolhida ? mapa.get(escolhida.id)! : null;
  return {
    achada: o ? { id: o.id, tema: o.tema, status: o.status, categoria: o.categoria, pontos: c[0].pontos } : null,
    ambigua, candidatas: lista,
  };
}

export async function sugerirOrientacao(empresaId: number, pergunta: string): Promise<Sugestao> {
  return avaliarPergunta(pergunta, await carregarParaBusca(empresaId, true));
}

/** Acrescenta um apelido (sem duplicar, sem diferenciar maiúsculas) e registra a origem. */
export async function adicionarAlias(empresaId: number, orientacaoId: number, alias: string, origem: string, lote: string | null): Promise<boolean> {
  const r = await db.execute(sql`UPDATE orientacoes_aprovadas
    SET aliases = CASE WHEN EXISTS (SELECT 1 FROM unnest(aliases) a WHERE lower(a)=lower(${alias})) THEN aliases ELSE array_append(aliases, ${alias}) END
    WHERE id=${orientacaoId} AND empresa_id=${empresaId} RETURNING id, (SELECT count(*) FROM unnest(aliases) a WHERE lower(a)=lower(${alias})) AS n`);
  if (!r.rows.length) return false;
  await db.execute(sql`INSERT INTO orientacoes_alias_log (empresa_id, orientacao_id, alias, origem, lote) VALUES (${empresaId}, ${orientacaoId}, ${alias}, ${origem}, ${lote})`);
  return true;
}

export interface Lacuna { pergunta: string; vezes: number; ultimaEm: string; sugestao: { id: number; tema: string; status: string } | null; }

/** Perguntas reais que ficaram sem orientação, agrupadas, com a melhor candidata para o médico aceitar como apelido. */
export async function listarLacunas(empresaId: number): Promise<Lacuna[]> {
  const r = await db.execute(sql`SELECT lower(btrim(texto_resumo)) AS p, count(*)::int AS n, max(processado_em) AS ultima
    FROM atendimento_ficha WHERE empresa_id=${empresaId} AND regra='atendimento_nao_reconhecida' AND texto_resumo IS NOT NULL AND length(btrim(texto_resumo))>=3
    GROUP BY 1 ORDER BY n DESC, ultima DESC LIMIT 100`);
  const base = await carregarParaBusca(empresaId, true);
  return (r.rows as { p: string; n: number; ultima: string | Date }[]).map((x) => {
    const s = avaliarPergunta(x.p, base);
    const top = s.achada ?? (s.candidatas[0] ? s.candidatas[0] : null);
    return { pergunta: x.p, vezes: x.n, ultimaEm: new Date(x.ultima).toISOString(), sugestao: top ? { id: top.id, tema: top.tema, status: top.status } : null };
  });
}
