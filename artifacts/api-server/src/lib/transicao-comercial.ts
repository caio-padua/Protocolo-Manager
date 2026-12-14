/**
 * Transição comercial (configuração INTERNA do titular). Nada aqui é contrato, cobrança ou recebimento.
 * - Valores nascem dos padrões editáveis (licença e mensalidade) e podem ser alterados por empresa.
 * - Só linhas editadas são gravadas; empresa sem edição aparece com o padrão, marcada "padrão não editado".
 * - Contratado = cat_contratos com status ativo. Cobrado/recebido = asaas_cobranca_financeiro ligado à empresa.
 *   Fonte ausente = "sem comprovação" (nunca zero inventado, nunca estimativa).
 * - Nenhuma função daqui cria cobrança, link, contrato ou toca em paciente/permissão clínica.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

export const MESES_PROJECAO = 36;
export const LICENCA_PADRAO_CENTAVOS = 500_000; // ponto de partida pedido pelo CEO: R$ 5.000,00 (editável)
export const MENSALIDADE_PADRAO_CENTAVOS = 49_900; // ponto de partida pedido pelo CEO: R$ 499,00 (editável)
export const PLANO_TRANSICAO = "transicao";
const LIMITE = 2_000_000_000;

export function ensureTransicaoTables(): Promise<void> {
  return (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS transicao_comercial_padroes (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      licenca_centavos BIGINT NOT NULL CHECK (licenca_centavos >= 0),
      mensalidade_centavos BIGINT NOT NULL CHECK (mensalidade_centavos >= 0),
      atualizado_por TEXT, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS transicao_comercial_empresa (
      empresa_id INTEGER PRIMARY KEY,
      categoria_rotulo TEXT,
      plano_codigo TEXT NOT NULL DEFAULT 'transicao',
      licenca_centavos BIGINT NOT NULL CHECK (licenca_centavos >= 0),
      mensalidade_centavos BIGINT NOT NULL CHECK (mensalidade_centavos >= 0),
      inicio_mes TEXT NOT NULL CHECK (inicio_mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
      modulos JSONB NOT NULL DEFAULT '[]'::jsonb,
      celulas JSONB NOT NULL DEFAULT '[]'::jsonb,
      situacao_cobranca TEXT NOT NULL DEFAULT 'desligada' CHECK (situacao_cobranca = 'desligada'),
      observacao TEXT,
      atualizado_por TEXT, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS transicao_comercial_hist (
      id BIGSERIAL PRIMARY KEY, empresa_id INTEGER, antes JSONB, depois JSONB NOT NULL,
      por TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  })();
}

export function somaMes(ym: string, n: number): string {
  const [a, m] = ym.split("-").map(Number);
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export const mesValido = (s: unknown): s is string => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const centavosValidos = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LIMITE;

/** Potencial por mês: licença inteira no mês de início; mensalidade do mês de início em diante. */
export function potencialDaEmpresa(cfg: { licenca: number; mensalidade: number; inicioMes: string }, meses: string[]): { licenca: number; mensalidade: number }[] {
  return meses.map((m) => {
    if (m < cfg.inicioMes) return { licenca: 0, mensalidade: 0 };
    return { licenca: m === cfg.inicioMes ? cfg.licenca : 0, mensalidade: cfg.mensalidade };
  });
}

type Linha = Record<string, unknown>;
const rows = (r: unknown): Linha[] => ((r as { rows?: Linha[] }).rows ?? []);
async function tentar(q: ReturnType<typeof sql>): Promise<Linha[] | null> {
  try { return rows(await db.execute(q)); } catch { return null; }
}

export interface EmpresaTransicao {
  empresaId: number; nome: string; tipoUnidade: string | null; categoria: string; planoCodigo: string;
  licencaCentavos: number; mensalidadeCentavos: number; inicioMes: string; modulos: string[]; celulas: string[];
  editada: boolean; situacaoCobranca: "desligada"; observacao: string | null;
  contratado: { status: string; mensalidadeCentavos: number } | null;
  potencial: { licenca: number; mensalidade: number }[];
  cobradoCentavos: (number | null)[]; recebidoCentavos: (number | null)[];
}

export async function montarTransicao(mesBase: string) {
  const meses = Array.from({ length: MESES_PROJECAO }, (_, i) => somaMes(mesBase, i));
  const pad = (await tentar(sql`SELECT licenca_centavos, mensalidade_centavos FROM transicao_comercial_padroes WHERE id = 1`))?.[0];
  const padroes = {
    licencaCentavos: pad ? Number(pad.licenca_centavos) : LICENCA_PADRAO_CENTAVOS,
    mensalidadeCentavos: pad ? Number(pad.mensalidade_centavos) : MENSALIDADE_PADRAO_CENTAVOS,
    editado: Boolean(pad),
  };
  const emp = rows(await db.execute(sql`SELECT id, nome, tipo_unidade FROM empresas WHERE COALESCE(ativa, TRUE) AND status = 'ATIVO' ORDER BY nome, id`));
  const edit = new Map(rows(await db.execute(sql`SELECT * FROM transicao_comercial_empresa`)).map((r) => [Number(r.empresa_id), r]));
  const cats = new Map<number, string>();
  for (const r of (await tentar(sql`SELECT es.empresa_id, s.nome AS seg, e.nome AS esp FROM empresa_segmentos es
      JOIN segmentos_catalogo s ON s.id = es.segmento_id LEFT JOIN segmentos_especialidades e ON e.id = es.especialidade_id ORDER BY es.id`)) ?? []) {
    const id = Number(r.empresa_id); if (cats.has(id)) continue;
    cats.set(id, r.esp ? `${r.seg} > ${r.esp}` : String(r.seg));
  }
  const contratos = new Map<number, { status: string; mensalidadeCentavos: number }>();
  for (const r of (await tentar(sql`SELECT empresa_id, status, preco_mensal_centavos FROM cat_contratos WHERE status = 'ativo'`)) ?? [])
    contratos.set(Number(r.empresa_id), { status: String(r.status), mensalidadeCentavos: Number(r.preco_mensal_centavos) });
  const planos = ((await tentar(sql`SELECT codigo, nome, modulos FROM cat_planos ORDER BY ordem, id`)) ?? [])
    .map((p) => ({ codigo: String(p.codigo), nome: String(p.nome), modulos: Array.isArray(p.modulos) ? (p.modulos as string[]) : [] }));
  const cob = await tentar(sql`SELECT empresa_id, status_asaas, bruto_centavos, data_criacao, data_pagamento FROM asaas_cobranca_financeiro
      WHERE empresa_id IS NOT NULL AND NOT deletada`);
  const fonteCobranca = cob !== null;
  const cobrado = new Map<string, number>(); const recebido = new Map<string, number>();
  for (const c of cob ?? []) {
    const id = Number(c.empresa_id);
    const mc = String(c.data_criacao ?? "").slice(0, 7);
    if (mc) cobrado.set(`${id}|${mc}`, (cobrado.get(`${id}|${mc}`) ?? 0) + Number(c.bruto_centavos));
    if (["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(String(c.status_asaas))) {
      const mp = String(c.data_pagamento ?? "").slice(0, 7);
      if (mp) recebido.set(`${id}|${mp}`, (recebido.get(`${id}|${mp}`) ?? 0) + Number(c.bruto_centavos));
    }
  }
  const empresas: EmpresaTransicao[] = emp.map((e) => {
    const id = Number(e.id); const ed = edit.get(id);
    const licenca = ed ? Number(ed.licenca_centavos) : padroes.licencaCentavos;
    const mensalidade = ed ? Number(ed.mensalidade_centavos) : padroes.mensalidadeCentavos;
    const inicioMes = ed ? String(ed.inicio_mes) : mesBase;
    const planoCodigo = ed ? String(ed.plano_codigo) : PLANO_TRANSICAO;
    const modulosPlano = planos.find((p) => p.codigo === planoCodigo)?.modulos ?? [];
    const modulos = ed && Array.isArray(ed.modulos) && (ed.modulos as string[]).length ? (ed.modulos as string[]) : modulosPlano;
    return {
      empresaId: id, nome: String(e.nome), tipoUnidade: (e.tipo_unidade as string | null) ?? null,
      categoria: (ed?.categoria_rotulo as string | null) || cats.get(id) || "Sem categoria cadastrada",
      planoCodigo, licencaCentavos: licenca, mensalidadeCentavos: mensalidade, inicioMes, modulos,
      celulas: ed && Array.isArray(ed.celulas) ? (ed.celulas as string[]) : [], editada: Boolean(ed),
      situacaoCobranca: "desligada", observacao: (ed?.observacao as string | null) ?? null,
      contratado: contratos.get(id) ?? null,
      potencial: potencialDaEmpresa({ licenca, mensalidade, inicioMes }, meses),
      cobradoCentavos: meses.map((m) => (fonteCobranca ? cobrado.get(`${id}|${m}`) ?? 0 : null)),
      recebidoCentavos: meses.map((m) => (fonteCobranca ? recebido.get(`${id}|${m}`) ?? 0 : null)),
    };
  });
  const totaisMes = meses.map((_, i) => ({
    licenca: empresas.reduce((s, e) => s + e.potencial[i].licenca, 0),
    mensalidade: empresas.reduce((s, e) => s + e.potencial[i].mensalidade, 0),
  }));
  return { meses, padroes, planos, empresas, totaisMes, fontes: { cobranca: fonteCobranca, contratos: contratos.size } };
}
