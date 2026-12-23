// PAX-MASTER-05, frente E: cronômetro por etapa e agregados para o PAX Invest.
// Regras: (1) o critério de elegibilidade do caso é FIXADO antes de qualquer tempo (coorte); (2) cada etapa tem um início e um fim, para o fluxo PaxMed e para o fluxo habitual;
// (3) agregado só aparece com grupo mínimo de casos E de clínicas (parâmetros no banco), e sem grupo suficiente o número simplesmente não existe ("não medido");
// (4) a meta de 7 dias é HIPÓTESE marcada "a testar": nenhum resultado a declara cumprida; (5) esta onda só aceita dado sintético; nada é inventado.
import { sql } from "drizzle-orm";
import { ErroOdonto, type Executor } from "./odonto-servico";

export const FLUXOS = ["paxmed", "habitual"] as const;
export type Fluxo = (typeof FLUXOS)[number];
const CHAVE = /^[A-Za-z0-9_.:-]{3,80}$/;
const chaveValida = (v: unknown, nome: string): string => { if (typeof v !== "string" || !CHAVE.test(v)) throw new ErroOdonto(400, `Informe ${nome} (3 a 80 letras, números, ponto, dois-pontos, hífen ou sublinhado).`); return v; };

export async function lerParametros(exec: Executor): Promise<{ grupoMinimoCasos: number; grupoMinimoEmpresas: number; metaPrazoDias: number }> {
  const r = await exec(sql`SELECT chave, valor FROM odonto_metricas_parametros`);
  const m = new Map(r.rows.map((x: any) => [x.chave as string, Number(x.valor)]));
  const pega = (c: string) => { const v = m.get(c); if (!v || v < 1) throw new ErroOdonto(500, `Parâmetro de métricas ausente ou inválido: ${c}.`); return v; };
  return { grupoMinimoCasos: pega("grupo_minimo_casos"), grupoMinimoEmpresas: pega("grupo_minimo_empresas"), metaPrazoDias: pega("meta_prazo_dias") };
}

export async function fixarCoorte(exec: Executor, empresaId: number, b: { casoChave?: unknown; criterioVersao?: unknown; criterioTexto?: unknown }) {
  const casoChave = chaveValida(b.casoChave, "a chave do caso");
  if (typeof b.criterioVersao !== "string" || !b.criterioVersao.trim() || b.criterioVersao.length > 40) throw new ErroOdonto(400, "Informe a versão do critério de elegibilidade (até 40 caracteres).");
  if (typeof b.criterioTexto !== "string" || !b.criterioTexto.trim() || b.criterioTexto.length > 1000) throw new ErroOdonto(400, "Descreva o critério de elegibilidade (até 1000 caracteres).");
  const criterioVersao = b.criterioVersao.trim(), criterioTexto = b.criterioTexto.trim();
  const novo = await exec(sql`INSERT INTO odonto_metricas_coortes (empresa_id, caso_chave, criterio_versao, criterio_texto) VALUES (${empresaId}, ${casoChave}, ${criterioVersao}, ${criterioTexto})
    ON CONFLICT (empresa_id, caso_chave) DO NOTHING RETURNING fixado_em::text AS fixado_em`);
  if (novo.rows[0]) return { casoChave, repetido: false, fixadoEm: novo.rows[0].fixado_em as string };
  const ja = (await exec(sql`SELECT criterio_versao, criterio_texto, fixado_em::text AS fixado_em FROM odonto_metricas_coortes WHERE empresa_id = ${empresaId} AND caso_chave = ${casoChave}`)).rows[0]!;
  if (ja.criterio_versao !== criterioVersao || ja.criterio_texto !== criterioTexto) throw new ErroOdonto(409, "A elegibilidade deste caso já foi fixada com outro critério e não pode ser trocada depois.");
  return { casoChave, repetido: true, fixadoEm: ja.fixado_em as string };
}

export async function marcarTempo(exec: Executor, empresaId: number, profissionalId: number | null,
  b: { casoChave?: unknown; fluxo?: unknown; etapa?: unknown; tipo?: unknown; em?: unknown; chave?: unknown }) {
  const casoChave = chaveValida(b.casoChave, "a chave do caso"), chave = chaveValida(b.chave, "a chave do registro");
  if (!(FLUXOS as readonly string[]).includes(String(b.fluxo))) throw new ErroOdonto(400, "Fluxo inválido: use paxmed ou habitual.");
  if (b.tipo !== "inicio" && b.tipo !== "fim") throw new ErroOdonto(400, "Tipo inválido: use inicio ou fim.");
  const cat = await exec(sql`SELECT 1 FROM odonto_metricas_etapas_catalogo WHERE etapa = ${String(b.etapa)} AND ativa`);
  if (!cat.rows[0]) throw new ErroOdonto(400, "Etapa desconhecida no catálogo de métricas.");
  let emIso: string | null = null;
  if (b.em !== undefined && b.em !== null) {
    const t = typeof b.em === "string" ? Date.parse(b.em) : NaN;
    if (!Number.isFinite(t) || !/^\d{4}-\d{2}-\d{2}T/.test(String(b.em))) throw new ErroOdonto(400, "Horário informado inválido: use o formato AAAA-MM-DDTHH:MM:SSZ.");
    if (t > Date.now()) throw new ErroOdonto(422, "Horário informado está no futuro.");
    emIso = new Date(t).toISOString();
  }
  const fluxo = String(b.fluxo), etapa = String(b.etapa), tipo = String(b.tipo);
  const ja = await exec(sql`SELECT caso_chave, fluxo, etapa, tipo FROM odonto_metricas_marcos WHERE empresa_id = ${empresaId} AND chave = ${chave}`);
  if (ja.rows[0]) {
    const j = ja.rows[0];
    if (j.caso_chave !== casoChave || j.fluxo !== fluxo || j.etapa !== etapa || j.tipo !== tipo) throw new ErroOdonto(409, "Esta chave já foi usada com outro conteúdo.");
    return { repetido: true };
  }
  const coorte = (await exec(sql`SELECT fixado_em FROM odonto_metricas_coortes WHERE empresa_id = ${empresaId} AND caso_chave = ${casoChave}`)).rows[0];
  if (!coorte) throw new ErroOdonto(409, "Antes de medir o tempo, fixe a elegibilidade deste caso (critério e versão). Sem isso o caso não entra na comparação.");
  // Relógio do servidor (sem "em"): o próprio banco carimba o horário, então nunca fica antes da coorte nem do início. Horário informado é conferido aqui.
  if (emIso !== null && new Date(emIso).getTime() < new Date(coorte.fixado_em).getTime()) throw new ErroOdonto(409, "O horário é anterior ao momento em que a elegibilidade do caso foi fixada. A elegibilidade precisa vir antes da medição.");
  if (tipo === "fim") {
    const ini = (await exec(sql`SELECT em FROM odonto_metricas_marcos WHERE empresa_id = ${empresaId} AND caso_chave = ${casoChave} AND fluxo = ${fluxo} AND etapa = ${etapa} AND tipo = 'inicio'`)).rows[0];
    if (!ini) throw new ErroOdonto(409, "Esta etapa ainda não foi iniciada neste fluxo.");
    if (emIso !== null && new Date(emIso).getTime() < new Date(ini.em).getTime()) throw new ErroOdonto(422, "O fim não pode ser anterior ao início da etapa.");
  }
  const r = await exec(sql`INSERT INTO odonto_metricas_marcos (empresa_id, caso_chave, fluxo, etapa, tipo, em, origem, profissional_id, chave)
    VALUES (${empresaId}, ${casoChave}, ${fluxo}, ${etapa}, ${tipo}, COALESCE(${emIso}::timestamptz, now()), ${emIso === null ? "cronometro" : "informado"}, ${profissionalId}, ${chave})
    ON CONFLICT DO NOTHING RETURNING em::text AS em`);
  if (!r.rows[0]) {
    // Corrida: a mesma chave chegou duas vezes ao mesmo tempo. Quem perdeu confere se o vencedor tem o mesmo conteúdo.
    const v = (await exec(sql`SELECT caso_chave, fluxo, etapa, tipo FROM odonto_metricas_marcos WHERE empresa_id = ${empresaId} AND chave = ${chave}`)).rows[0];
    if (v && v.caso_chave === casoChave && v.fluxo === fluxo && v.etapa === etapa && v.tipo === tipo) return { repetido: true };
  }
  if (!r.rows[0]) throw new ErroOdonto(409, `Esta etapa já tem ${tipo === "inicio" ? "início" : "fim"} registrado neste fluxo; cada etapa é medida uma única vez.`);
  return { repetido: false, em: r.rows[0].em as string, origem: emIso === null ? "cronometro" : "informado" };
}

export async function cronometroDoCaso(exec: Executor, empresaId: number, casoChave: string) {
  chaveValida(casoChave, "a chave do caso");
  const c = (await exec(sql`SELECT criterio_versao, criterio_texto, fixado_em::text AS fixado_em FROM odonto_metricas_coortes WHERE empresa_id = ${empresaId} AND caso_chave = ${casoChave}`)).rows[0];
  if (!c) throw new ErroOdonto(404, "Caso sem elegibilidade fixada nesta clínica.");
  const r = await exec(sql`SELECT e.etapa, e.rotulo, e.ordem, f.fluxo, i.em::text AS inicio, i.origem AS origem_inicio, t.em::text AS fim, t.origem AS origem_fim,
      CASE WHEN t.em IS NOT NULL THEN round((extract(epoch FROM (t.em - i.em)) / 60.0)::numeric, 2)::float8 END AS minutos
    FROM odonto_metricas_etapas_catalogo e CROSS JOIN (VALUES ('paxmed'), ('habitual')) AS f(fluxo)
    LEFT JOIN odonto_metricas_marcos i ON i.empresa_id = ${empresaId} AND i.caso_chave = ${casoChave} AND i.fluxo = f.fluxo AND i.etapa = e.etapa AND i.tipo = 'inicio'
    LEFT JOIN odonto_metricas_marcos t ON t.empresa_id = ${empresaId} AND t.caso_chave = ${casoChave} AND t.fluxo = f.fluxo AND t.etapa = e.etapa AND t.tipo = 'fim'
    WHERE e.ativa ORDER BY e.ordem, f.fluxo`);
  return {
    casoChave, elegibilidade: { versao: c.criterio_versao as string, texto: c.criterio_texto as string, fixadoEm: c.fixado_em as string },
    etapas: r.rows.map((x: any) => ({ etapa: x.etapa as string, rotulo: x.rotulo as string, ordem: Number(x.ordem), fluxo: x.fluxo as Fluxo, inicio: (x.inicio ?? null) as string | null, fim: (x.fim ?? null) as string | null,
      minutos: x.minutos === null || x.minutos === undefined ? null : Number(x.minutos), situacao: x.fim ? "concluida" : x.inicio ? "em_andamento" : "nao_iniciada" })),
  };
}

type Grupo = { suprimido: true; motivo: string } | { suprimido: false; casos: number; empresas: number; medianaMin: number; mediaMin: number; p25Min: number; p75Min: number };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** SÓ para o dono da plataforma (PAX Invest). Nunca devolve linha de caso, nome de clínica nem número de grupo pequeno. */
export async function agregadoPaxInvest(exec: Executor) {
  const par = await lerParametros(exec);
  const motivoDe = (casos: number, empresas: number) => casos < par.grupoMinimoCasos ? `menos de ${par.grupoMinimoCasos} casos concluídos` : empresas < par.grupoMinimoEmpresas ? `menos de ${par.grupoMinimoEmpresas} clínicas` : null;
  const linhas = (await exec(sql`WITH d AS (
      SELECT i.empresa_id, i.caso_chave, i.fluxo, i.etapa, extract(epoch FROM (t.em - i.em)) / 60.0 AS minutos
      FROM odonto_metricas_marcos i JOIN odonto_metricas_marcos t ON t.empresa_id = i.empresa_id AND t.caso_chave = i.caso_chave AND t.fluxo = i.fluxo AND t.etapa = i.etapa AND t.tipo = 'fim'
      WHERE i.tipo = 'inicio')
    SELECT fluxo, etapa, count(*)::int AS casos, count(DISTINCT empresa_id)::int AS empresas, percentile_cont(0.5) WITHIN GROUP (ORDER BY minutos) AS mediana,
      avg(minutos) AS media, percentile_cont(0.25) WITHIN GROUP (ORDER BY minutos) AS p25, percentile_cont(0.75) WITHIN GROUP (ORDER BY minutos) AS p75
    FROM d GROUP BY fluxo, etapa`)).rows as any[];
  const cat = (await exec(sql`SELECT etapa, rotulo, ordem FROM odonto_metricas_etapas_catalogo WHERE ativa ORDER BY ordem`)).rows as any[];
  const grupo = (fluxo: Fluxo, etapa: string): Grupo => {
    const l = linhas.find((x) => x.fluxo === fluxo && x.etapa === etapa);
    const casos = l ? Number(l.casos) : 0, empresas = l ? Number(l.empresas) : 0;
    const m = motivoDe(casos, empresas);
    if (m !== null || !l) return { suprimido: true, motivo: m ?? "nenhum caso medido" };
    return { suprimido: false, casos, empresas, medianaMin: r2(Number(l.mediana)), mediaMin: r2(Number(l.media)), p25Min: r2(Number(l.p25)), p75Min: r2(Number(l.p75)) };
  };
  const etapas = cat.map((e) => {
    const paxmed = grupo("paxmed", e.etapa), habitual = grupo("habitual", e.etapa);
    const ambos = !paxmed.suprimido && !habitual.suprimido;
    return { etapa: e.etapa as string, rotulo: e.rotulo as string, ordem: Number(e.ordem), paxmed, habitual,
      comparacao: ambos ? { diferencaMedianaMin: r2((paxmed as any).medianaMin - (habitual as any).medianaMin), leitura: "negativo = PaxMed mais rápido; dado sintético, não é resultado clínico" } : { diferencaMedianaMin: null, leitura: "não medido" } };
  });
  // Meta de prazo: caso concluído = todas as etapas ativas do catálogo com início e fim no fluxo PaxMed. Duração = do primeiro início ao último fim.
  const casos = (await exec(sql`WITH ativas AS (SELECT etapa FROM odonto_metricas_etapas_catalogo WHERE ativa),
      por_caso AS (SELECT i.empresa_id, i.caso_chave, count(*) AS n, min(i.em) AS ini, max(t.em) AS fim
        FROM odonto_metricas_marcos i JOIN odonto_metricas_marcos t ON t.empresa_id = i.empresa_id AND t.caso_chave = i.caso_chave AND t.fluxo = i.fluxo AND t.etapa = i.etapa AND t.tipo = 'fim'
        WHERE i.tipo = 'inicio' AND i.fluxo = 'paxmed' AND i.etapa IN (SELECT etapa FROM ativas) GROUP BY i.empresa_id, i.caso_chave)
    SELECT count(*)::int AS casos, count(DISTINCT empresa_id)::int AS empresas, count(*) FILTER (WHERE extract(epoch FROM (fim - ini)) / 86400.0 <= ${par.metaPrazoDias})::int AS no_prazo
    FROM por_caso WHERE n = (SELECT count(*) FROM ativas)`)).rows[0] as any;
  const nCasos = Number(casos.casos), nEmp = Number(casos.empresas), mMeta = motivoDe(nCasos, nEmp);
  return {
    origemDosDados: "sintetico" as const,
    aviso: "Todos os números abaixo vêm de casos sintéticos de teste. Não representam resultado real e não podem ser usados em proposta comercial.",
    parametros: par,
    etapas,
    meta: {
      dias: par.metaPrazoDias, estado: "a_testar" as const,
      definicao: "Hipótese do Dr. Caio: caso concluído em até 7 dias. Provisório: início = primeiro início de etapa, fim = último fim de etapa, só fluxo PaxMed e só casos com todas as etapas medidas. Definição final a confirmar com o Dr. Caio.",
      casosConcluidos: mMeta === null ? nCasos : null,
      proporcaoNoPrazo: mMeta === null && nCasos > 0 ? r2(Number(casos.no_prazo) / nCasos) : null,
      leitura: mMeta === null ? "amostra suficiente, mas a meta continua A TESTAR: este número não a declara cumprida" : `não medido (${mMeta})`,
    },
  };
}
