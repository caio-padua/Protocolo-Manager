/**
 * Monetização e Retorno (titular). Base ativa de empresas licenciadas, 12 meses de retorno, metas e planejamento.
 * - Valores nascem do catálogo de planos (cat_planos) e da tabela de licenças (monetizacao_licencas), ambos editáveis.
 * - Nada aqui cria cobrança, link, contrato, pagamento ou recebimento. Os valores mensais são CALCULADOS na leitura.
 * - "Recebido de fato" vem só do Asaas (origem de plano). Avulso e teste nunca entram como mensalidade de plano.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { somaMes } from "./transicao-comercial";
import { classificarCobranca } from "./transicao-governanca";

type Linha = Record<string, unknown>;
const rows = (r: unknown): Linha[] => ((r as { rows?: Linha[] }).rows ?? []);
const LIMITE = 2_000_000_000;
export const centavosOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LIMITE;
export const mesOk = (s: unknown): s is string => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

export const METAS = ["baixa", "media", "alta"] as const;
export type CodigoMeta = (typeof METAS)[number];
export const ROTULO_META: Record<CodigoMeta, string> = { baixa: "Meta baixa", media: "Meta média", alta: "Meta alta" };

/** Licenças: só a mediana (R$ 5.000,00) veio do CEO; as outras duas são pontos de partida editáveis. */
const LICENCAS_INICIAIS = [
  { codigo: "basica", nome: "Licença Básica", valor: 250_000, ordem: 1 },
  { codigo: "mediana", nome: "Licença Mediana", valor: 500_000, ordem: 2 },
  { codigo: "alta", nome: "Licença Alta", valor: 1_000_000, ordem: 3 },
];
const METAS_INICIAIS: Record<CodigoMeta, { qtd: number; plano: string }> = {
  baixa: { qtd: 2, plano: "nucleo" }, media: { qtd: 2, plano: "operacao" }, alta: { qtd: 2, plano: "automacao" },
};
/** Base ativa inicial (empresas existentes no cadastro). Plano pela mesma regra de faixa: Medicina = Automação, Odontologia e Fisioterapia = Operação. */
const BASE_INICIAL: { empresaId: number; plano: string; licenca: string }[] = [
  { empresaId: 5, plano: "automacao", licenca: "mediana" }, // Instituto Pádua: licença mediana, mensalidade alta
  { empresaId: 15, plano: "operacao", licenca: "mediana" }, // Odontologia Esteves
  { empresaId: 16, plano: "automacao", licenca: "mediana" }, // Medicina
  { empresaId: 17, plano: "automacao", licenca: "mediana" }, // Medicina
  { empresaId: 76, plano: "operacao", licenca: "mediana" }, // Fisioterapia
];

export async function ensureMonetizacaoTables(): Promise<void> {
  await db.execute(sql`CREATE TABLE IF NOT EXISTS monetizacao_licencas (
    codigo TEXT PRIMARY KEY, nome TEXT NOT NULL, valor_centavos BIGINT NOT NULL CHECK (valor_centavos >= 0), ordem INTEGER NOT NULL DEFAULT 0)`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS monetizacao_base (
    empresa_id INTEGER PRIMARY KEY, plano_codigo TEXT NOT NULL, licenca_codigo TEXT NOT NULL,
    licenca_centavos BIGINT NOT NULL CHECK (licenca_centavos >= 0), mensalidade_centavos BIGINT NOT NULL CHECK (mensalidade_centavos >= 0),
    inicio_mes TEXT NOT NULL CHECK (inicio_mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), atualizado_por TEXT, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS monetizacao_metas (
    codigo TEXT PRIMARY KEY CHECK (codigo IN ('baixa','media','alta')), qtd INTEGER NOT NULL CHECK (qtd >= 0 AND qtd <= 1000),
    plano_codigo TEXT NOT NULL, licenca_codigo TEXT NOT NULL, atualizado_por TEXT, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS monetizacao_hist (
    id BIGSERIAL PRIMARY KEY, tipo TEXT NOT NULL, referencia TEXT, antes JSONB, depois JSONB NOT NULL, por TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.execute(sql`CREATE TABLE IF NOT EXISTS monetizacao_aportes (
    empresa_id INTEGER PRIMARY KEY, licenca_codigo TEXT NOT NULL, pct_centi INTEGER NOT NULL CHECK (pct_centi >= 0 AND pct_centi <= 100000),
    periodico_centavos BIGINT NOT NULL CHECK (periodico_centavos >= 0), periodicidade_meses INTEGER NOT NULL CHECK (periodicidade_meses IN (1,3,6,12)),
    inicio_mes TEXT NOT NULL CHECK (inicio_mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), atualizado_por TEXT, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}

/** Semeia licenças e metas ausentes (idempotente; nunca sobrescreve). */
export async function semearPadroes(por: string): Promise<void> {
  await ensureMonetizacaoTables();
  for (const l of LICENCAS_INICIAIS)
    await db.execute(sql`INSERT INTO monetizacao_licencas (codigo, nome, valor_centavos, ordem) VALUES (${l.codigo}, ${l.nome}, ${l.valor}, ${l.ordem}) ON CONFLICT (codigo) DO NOTHING`);
  for (const c of METAS) {
    const m = METAS_INICIAIS[c];
    await db.execute(sql`INSERT INTO monetizacao_metas (codigo, qtd, plano_codigo, licenca_codigo, atualizado_por) VALUES (${c}, ${m.qtd}, ${m.plano}, 'mediana', ${por}) ON CONFLICT (codigo) DO NOTHING`);
  }
}

/** Coloca na base ativa as empresas iniciais que ainda não estão nela. Início = 12 meses terminando em mesBase. */
export async function semearBaseAtiva(por: string, mesBase: string): Promise<{ inseridas: number; jaNaBase: number }> {
  await semearPadroes(por);
  const planos = new Map(rows(await db.execute(sql`SELECT codigo, preco_mensal_centavos FROM cat_planos`)).map((p) => [String(p.codigo), Number(p.preco_mensal_centavos)]));
  const lics = new Map(rows(await db.execute(sql`SELECT codigo, valor_centavos FROM monetizacao_licencas`)).map((p) => [String(p.codigo), Number(p.valor_centavos)]));
  const inicio = somaMes(mesBase, -11);
  let inseridas = 0; let jaNaBase = 0;
  await db.transaction(async (tx) => {
    for (const b of BASE_INICIAL) {
      const mens = planos.get(b.plano); const lic = lics.get(b.licenca);
      if (mens === undefined || lic === undefined) throw new Error(`Plano ou licença ausente: ${b.plano}/${b.licenca}`);
      const existe = rows(await tx.execute(sql`SELECT 1 FROM empresas WHERE id = ${b.empresaId} AND status = 'ATIVO'`));
      if (!existe.length) throw new Error(`Empresa ${b.empresaId} não encontrada ou inativa.`);
      const r = rows(await tx.execute(sql`INSERT INTO monetizacao_base (empresa_id, plano_codigo, licenca_codigo, licenca_centavos, mensalidade_centavos, inicio_mes, atualizado_por)
        VALUES (${b.empresaId}, ${b.plano}, ${b.licenca}, ${lic}, ${mens}, ${inicio}, ${por}) ON CONFLICT (empresa_id) DO NOTHING RETURNING empresa_id`));
      if (!r.length) { jaNaBase++; continue; }
      await tx.execute(sql`INSERT INTO monetizacao_hist (tipo, referencia, antes, depois, por) VALUES ('base', ${String(b.empresaId)}, NULL, ${JSON.stringify({ ...b, licencaCentavos: lic, mensalidadeCentavos: mens, inicioMes: inicio })}::jsonb, ${por})`);
      inseridas++;
    }
  });
  return { inseridas, jaNaBase };
}

const media3 = (v: number[], i: number): number | null => (i < 2 ? null : Math.round((v[i] + v[i - 1] + v[i - 2]) / 3));

export async function montarMonetizacao(mesBase: string) {
  await ensureMonetizacaoTables();
  const janela = Array.from({ length: 12 }, (_, i) => somaMes(mesBase, i - 11));
  const futuros = Array.from({ length: 12 }, (_, i) => somaMes(mesBase, i + 1));
  const planos = rows(await db.execute(sql`SELECT codigo, nome, preco_mensal_centavos FROM cat_planos ORDER BY ordem, id`))
    .map((p) => ({ codigo: String(p.codigo), nome: String(p.nome), precoMensalCentavos: Number(p.preco_mensal_centavos) }));
  const licencas = rows(await db.execute(sql`SELECT codigo, nome, valor_centavos FROM monetizacao_licencas ORDER BY ordem, codigo`))
    .map((l) => ({ codigo: String(l.codigo), nome: String(l.nome), valorCentavos: Number(l.valor_centavos) }));
  const cats = new Map<number, string>();
  for (const r of rows(await db.execute(sql`SELECT es.empresa_id, s.nome AS seg FROM empresa_segmentos es JOIN segmentos_catalogo s ON s.id = es.segmento_id ORDER BY es.id`))) {
    const id = Number(r.empresa_id); if (!cats.has(id)) cats.set(id, String(r.seg));
  }
  const nomes = new Map(rows(await db.execute(sql`SELECT id, nome FROM empresas WHERE status = 'ATIVO'`)).map((e) => [Number(e.id), String(e.nome)]));
  const nomePlano = (c: string) => planos.find((p) => p.codigo === c)?.nome ?? c;
  const nomeLic = (c: string) => licencas.find((l) => l.codigo === c)?.nome ?? c;

  const baseRaw = rows(await db.execute(sql`SELECT * FROM monetizacao_base ORDER BY inicio_mes, empresa_id`));
  const base = baseRaw.filter((b) => nomes.has(Number(b.empresa_id))).map((b) => {
    const id = Number(b.empresa_id); const lic = Number(b.licenca_centavos); const men = Number(b.mensalidade_centavos); const ini = String(b.inicio_mes);
    const meses = janela.map((m) => ({ licenca: m === ini ? lic : 0, mensalidade: m >= ini ? men : 0 }));
    return {
      empresaId: id, nome: nomes.get(id)!, categoria: cats.get(id) ?? "Sem categoria", planoCodigo: String(b.plano_codigo), planoNome: nomePlano(String(b.plano_codigo)),
      licencaCodigo: String(b.licenca_codigo), licencaNome: nomeLic(String(b.licenca_codigo)), licencaCentavos: lic, mensalidadeCentavos: men, inicioMes: ini, meses,
    };
  });

  const licMes = janela.map((_, i) => base.reduce((s, e) => s + e.meses[i].licenca, 0));
  const menMes = janela.map((_, i) => base.reduce((s, e) => s + e.meses[i].mensalidade, 0));
  const totMes = janela.map((_, i) => licMes[i] + menMes[i]);

  let fonte = true; const real = Array(12).fill(0) as number[];
  try {
    for (const p of rows(await db.execute(sql`SELECT origem_tabela, bruto_centavos, left(data_pagamento::text, 7) AS mes FROM asaas_cobranca_financeiro
        WHERE NOT deletada AND status_asaas IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH') AND data_pagamento IS NOT NULL`))) {
      const i = janela.indexOf(String(p.mes));
      if (i >= 0 && classificarCobranca((p.origem_tabela as string | null) ?? null) === "plano") real[i] += Number(p.bruto_centavos);
    }
  } catch { fonte = false; }

  const meses = janela.map((m, i) => ({
    mes: m, licencas: licMes[i], mensalidades: menMes[i], total: totMes[i], media3m: media3(totMes, i),
    empresasAtivas: base.filter((e) => e.inicioMes <= m).length, recebidoDeFato: fonte ? real[i] : null,
  }));
  const ult3 = (v: number[]) => Math.round(v.slice(-3).reduce((s, x) => s + x, 0) / 3);
  const mrr = menMes[11];

  const metasRaw = rows(await db.execute(sql`SELECT codigo, qtd, plano_codigo, licenca_codigo FROM monetizacao_metas`));
  const metas = METAS.map((c) => {
    const m = metasRaw.find((x) => x.codigo === c);
    const qtd = m ? Number(m.qtd) : 0; const plano = m ? String(m.plano_codigo) : "nucleo"; const lc = m ? String(m.licenca_codigo) : "mediana";
    const preco = planos.find((p) => p.codigo === plano)?.precoMensalCentavos ?? 0; const lic = licencas.find((l) => l.codigo === lc)?.valorCentavos ?? 0;
    const proximos = futuros.map((_, i) => (i === 0 ? qtd * lic : 0) + qtd * preco);
    return {
      codigo: c, rotulo: ROTULO_META[c], qtd, planoCodigo: plano, planoNome: nomePlano(plano), licencaCodigo: lc, licencaNome: nomeLic(lc),
      mensalidadeAdicionalCentavos: qtd * preco, licencaAdicionalCentavos: qtd * lic, novoMensalCentavos: mrr + qtd * preco,
      proximos12: proximos, total12AdicionalCentavos: proximos.reduce((s, x) => s + x, 0),
    };
  });
  const candidatas = [...nomes.entries()].filter(([id]) => !base.some((b) => b.empresaId === id)).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
    .map(([id, nome]) => ({ empresaId: id, nome, categoria: cats.get(id) ?? "Sem categoria" }));

  return {
    mesBase, janela, futuros, planos, licencas, base, meses, metas, candidatas,
    resumo: {
      mrrCentavos: mrr, media3mCentavos: ult3(totMes), total12mCentavos: totMes.reduce((s, x) => s + x, 0),
      licencas12mCentavos: licMes.reduce((s, x) => s + x, 0), mensalidades12mCentavos: menMes.reduce((s, x) => s + x, 0),
      recebidoDeFato12mCentavos: fonte ? real.reduce((s, x) => s + x, 0) : null, projecao12Centavos: mrr * 12,
    },
  };
}

type Atual = Awaited<ReturnType<typeof montarMonetizacao>>;
export type MonetizacaoDados = Atual;

/** Investidoras iniciais: empresas já na base; valores diferentes entre si, todos editáveis na tela. pct em centésimos de por cento (4000 = 40,00%). */
const APORTES_INICIAIS = [
  { empresaId: 5, pct: 4000, periodico: 100_000, cada: 1 }, // Instituto Pádua
  { empresaId: 15, pct: 2500, periodico: 80_000, cada: 1 }, // Odontologia Esteves
  { empresaId: 16, pct: 3000, periodico: 150_000, cada: 3 }, // Instituto Begônia
  { empresaId: 17, pct: 1500, periodico: 300_000, cada: 6 }, // Instituto Terra
];

/** Coloca as investidoras iniciais que ainda não existem (idempotente; nunca sobrescreve edição). */
export async function semearAportes(por: string, mesBase: string): Promise<number> {
  await semearPadroes(por);
  let n = 0;
  for (const a of APORTES_INICIAIS) {
    const emp = rows(await db.execute(sql`SELECT 1 FROM empresas WHERE id = ${a.empresaId} AND status = 'ATIVO'`));
    if (!emp.length) continue;
    const b = rows(await db.execute(sql`SELECT licenca_codigo, inicio_mes FROM monetizacao_base WHERE empresa_id = ${a.empresaId}`))[0];
    const r = rows(await db.execute(sql`INSERT INTO monetizacao_aportes (empresa_id, licenca_codigo, pct_centi, periodico_centavos, periodicidade_meses, inicio_mes, atualizado_por)
      VALUES (${a.empresaId}, ${b ? String(b.licenca_codigo) : "mediana"}, ${a.pct}, ${a.periodico}, ${a.cada}, ${b ? String(b.inicio_mes) : somaMes(mesBase, -11)}, ${por}) ON CONFLICT (empresa_id) DO NOTHING RETURNING empresa_id`));
    if (r.length) n++;
  }
  return n;
}

/** Aportes: valor da licença vem da base (se a empresa já está nela) ou da tabela de licenças. Aporte inicial = pct da licença. */
export async function montarAportes(mesBase: string) {
  await ensureMonetizacaoTables();
  const licencas = rows(await db.execute(sql`SELECT codigo, nome, valor_centavos FROM monetizacao_licencas ORDER BY ordem, codigo`))
    .map((l) => ({ codigo: String(l.codigo), nome: String(l.nome), valorCentavos: Number(l.valor_centavos) }));
  const cats = new Map<number, string>();
  for (const r of rows(await db.execute(sql`SELECT es.empresa_id, s.nome AS seg FROM empresa_segmentos es JOIN segmentos_catalogo s ON s.id = es.segmento_id ORDER BY es.id`))) {
    const id = Number(r.empresa_id); if (!cats.has(id)) cats.set(id, String(r.seg));
  }
  const nomes = new Map(rows(await db.execute(sql`SELECT id, nome FROM empresas WHERE status = 'ATIVO'`)).map((e) => [Number(e.id), String(e.nome)]));
  const baseLic = new Map(rows(await db.execute(sql`SELECT empresa_id, licenca_centavos FROM monetizacao_base`)).map((b) => [Number(b.empresa_id), Number(b.licenca_centavos)]));
  const investidoras = rows(await db.execute(sql`SELECT * FROM monetizacao_aportes ORDER BY inicio_mes, empresa_id`)).filter((a) => nomes.has(Number(a.empresa_id))).map((a) => {
    const id = Number(a.empresa_id); const cod = String(a.licenca_codigo);
    const licencaCentavos = baseLic.get(id) ?? licencas.find((l) => l.codigo === cod)?.valorCentavos ?? 0;
    return { empresaId: id, nome: nomes.get(id)!, categoria: cats.get(id) ?? "Sem categoria", licencaCodigo: cod, licencaCentavos, pctCenti: Number(a.pct_centi),
      periodicoCentavos: Number(a.periodico_centavos), periodicidadeMeses: Number(a.periodicidade_meses), inicioMes: String(a.inicio_mes) };
  });
  const candidatas = [...nomes.entries()].filter(([id]) => !investidoras.some((i) => i.empresaId === id)).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
    .map(([id, nome]) => ({ empresaId: id, nome, categoria: cats.get(id) ?? "Sem categoria", licencaCentavos: baseLic.get(id) ?? null }));
  return { mesBase, licencas, investidoras, candidatas };
}
