/**
 * Planos PaxCare (B2C): catalogo configuravel, contratacao com aceite e franquia.
 * Separado do PAM/beneficios da clinica (client_member_beneficios): nada aqui concede beneficio de clinica.
 * Nenhum valor e inventado: preco, franquia, excedente e desconto nascem vazios (NULL).
 */
import { createHash } from "node:crypto";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { brtISODate } from "./brt";

export type PlanoStatus = "rascunho" | "ativo" | "encerrado";
export type Periodo = "mensal" | "anual";

export interface Plano {
  id: number; nome: string; descricao: string | null; status: PlanoStatus; gratuito: boolean;
  preco_centavos: number | null; periodicidade: Periodo | null;
  franquia_qtd: number | null; franquia_unidade: string | null; franquia_periodo: Periodo | null;
  preco_excedente_centavos: number | null; desconto_excedente_pct: string | number | null;
  beneficios: string[]; termo_aceite: string | null;
}

export async function ensurePaxcarePlanosTables(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS paxcare_planos (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      descricao TEXT,
      status TEXT NOT NULL DEFAULT 'rascunho',
      gratuito BOOLEAN NOT NULL DEFAULT FALSE,
      preco_centavos INTEGER,
      periodicidade TEXT,
      franquia_qtd INTEGER,
      franquia_unidade TEXT,
      franquia_periodo TEXT,
      preco_excedente_centavos INTEGER,
      desconto_excedente_pct NUMERIC(5,2),
      beneficios JSONB NOT NULL DEFAULT '[]'::jsonb,
      termo_aceite TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT paxcare_planos_status_ck CHECK (status IN ('rascunho','ativo','encerrado')),
      CONSTRAINT paxcare_planos_per_ck CHECK (periodicidade IS NULL OR periodicidade IN ('mensal','anual')),
      CONSTRAINT paxcare_planos_fper_ck CHECK (franquia_periodo IS NULL OR franquia_periodo IN ('mensal','anual')),
      CONSTRAINT paxcare_planos_valores_ck CHECK (
        (preco_centavos IS NULL OR preco_centavos >= 0) AND (franquia_qtd IS NULL OR franquia_qtd >= 0)
        AND (preco_excedente_centavos IS NULL OR preco_excedente_centavos >= 0)
        AND (desconto_excedente_pct IS NULL OR (desconto_excedente_pct >= 0 AND desconto_excedente_pct <= 100)))
    )`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS paxcare_assinaturas (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      plano_id INTEGER NOT NULL REFERENCES paxcare_planos(id),
      status TEXT NOT NULL DEFAULT 'ativa',
      ambiente TEXT NOT NULL DEFAULT 'teste',
      aceite_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      aceite_termo TEXT NOT NULL,
      aceite_hash TEXT NOT NULL,
      plano_snapshot JSONB NOT NULL,
      cobranca_status TEXT NOT NULL DEFAULT 'sem_cobranca',
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      cancelado_em TIMESTAMPTZ,
      CONSTRAINT paxcare_assin_status_ck CHECK (status IN ('ativa','cancelada')),
      CONSTRAINT paxcare_assin_amb_ck CHECK (ambiente IN ('teste','real')),
      CONSTRAINT paxcare_assin_cob_ck CHECK (cobranca_status IN ('sem_cobranca','pendente_integracao'))
    )`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS ux_paxcare_assin_ativa ON paxcare_assinaturas (client_id) WHERE status = 'ativa'`);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS paxcare_consumo (
      id SERIAL PRIMARY KEY,
      assinatura_id INTEGER NOT NULL REFERENCES paxcare_assinaturas(id),
      periodo_ref TEXT NOT NULL,
      qtd INTEGER NOT NULL,
      chave_idem TEXT NOT NULL,
      dentro_franquia INTEGER NOT NULL,
      excedente INTEGER NOT NULL,
      valor_excedente_centavos INTEGER,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT paxcare_consumo_qtd_ck CHECK (qtd > 0)
    )`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS ux_paxcare_consumo_idem ON paxcare_consumo (assinatura_id, chave_idem)`);
}

export const hashTermo = (t: string) => createHash("sha256").update(t).digest("hex");

/** Hash da oferta COMPLETA (preco, periodo, franquia, excedente, desconto, beneficios e termo): mudou qualquer condicao, o aceite antigo vale nada. */
export function hashOferta(p: Plano): string {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return hashTermo(JSON.stringify([p.id, p.nome, p.gratuito, p.preco_centavos, p.periodicidade, p.franquia_qtd, p.franquia_unidade,
    p.franquia_periodo, p.preco_excedente_centavos, num(p.desconto_excedente_pct), p.beneficios, p.termo_aceite ?? ""]));
}

/** Plano so pode ficar ativo com o que o paciente precisa ler: nome, termo e (gratuito OU preco+periodicidade). */
export function pendenciasParaAtivar(p: Pick<Plano, "nome" | "termo_aceite" | "gratuito" | "preco_centavos" | "periodicidade" | "franquia_qtd" | "franquia_unidade" | "franquia_periodo">): string[] {
  const m: string[] = [];
  if (!p.nome?.trim()) m.push("nome");
  if (!p.termo_aceite?.trim()) m.push("termo de aceite");
  if (p.gratuito) {
    if (p.preco_centavos) m.push("plano gratuito não pode ter preço");
  } else {
    if (p.preco_centavos === null) m.push("preço");
    if (!p.periodicidade) m.push("periodicidade");
  }
  if (p.franquia_qtd !== null && (!p.franquia_unidade?.trim() || !p.franquia_periodo)) m.push("unidade e período da franquia");
  return m;
}

export function periodoRef(periodo: Periodo, data = brtISODate()): string {
  return periodo === "anual" ? data.slice(0, 4) : data.slice(0, 7);
}

// Faixa técnica dos campos INTEGER já existentes; não é um teto comercial.
const MAX_INTEIRO_BANCO = 2_147_483_647;
type CamposCalculo = Pick<Plano, "franquia_qtd" | "preco_excedente_centavos" | "desconto_excedente_pct">
  & Partial<Pick<Plano, "preco_centavos">>;
type MotivoCalculo = "DADOS_INVALIDOS" | "VALOR_FORA_LIMITE" | "SEM_EXCEDENTE_PRECIFICADO";
const inteiroBanco = (v: unknown, minimo = 0): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= minimo && v <= MAX_INTEIRO_BANCO;
const dinheiroOpcional = (v: unknown): boolean => v === null || inteiroBanco(v);

/** NUMERIC(5,2) retorna texto pelo PostgreSQL; não coagir vazio, booleano ou notação arbitrária. */
function descontoCentesimos(v: unknown): number | null {
  if (v === null) return 0;
  if (typeof v !== "number" && typeof v !== "string") return null;
  const t = String(v);
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(t)) return null;
  const [inteiro, fracao = ""] = t.split(".");
  const n = Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
  return n <= 10_000 ? n : null;
}

function valoresPersistiveis(r: { dentro: number; excedente: number; valorCentavos: number | null }, qtd?: number): boolean {
  const soma = r.dentro + r.excedente;
  return inteiroBanco(r.dentro) && inteiroBanco(r.excedente) && inteiroBanco(soma, 1)
    && (qtd === undefined || soma === qtd) && dinheiroOpcional(r.valorCentavos)
    && (r.excedente > 0 ? r.valorCentavos !== null : r.valorCentavos === null || r.valorCentavos === 0);
}

/** Divide consumo válido; nenhum atalho de isenção ignora a validação da entrada. */
export function calcularConsumo(p: CamposCalculo, jaUsado: number, qtd: number):
  { ok: true; dentro: number; excedente: number; valorCentavos: number | null } | { ok: false; motivo: MotivoCalculo } {
  if (!inteiroBanco(qtd, 1) || !Number.isSafeInteger(jaUsado) || jaUsado < 0
    || !Number.isSafeInteger(jaUsado + qtd) || !p || typeof p !== "object" || Array.isArray(p)
    || !(p.franquia_qtd === null || inteiroBanco(p.franquia_qtd))
    || !dinheiroOpcional(p.preco_excedente_centavos)
    || ("preco_centavos" in p && !dinheiroOpcional(p.preco_centavos)))
    return { ok: false, motivo: "DADOS_INVALIDOS" };
  const desconto = descontoCentesimos(p.desconto_excedente_pct);
  if (desconto === null) return { ok: false, motivo: "DADOS_INVALIDOS" };
  if (p.franquia_qtd === null) return { ok: true, dentro: qtd, excedente: 0, valorCentavos: null }; // sem franquia: plano nao mede
  const restante = Math.max(0, p.franquia_qtd - jaUsado);
  const dentro = Math.min(qtd, restante);
  const excedente = qtd - dentro;
  if (excedente === 0) return { ok: true, dentro, excedente: 0, valorCentavos: null };
  if (p.preco_excedente_centavos === null) return { ok: false, motivo: "SEM_EXCEDENTE_PRECIFICADO" };
  const numerador = BigInt(excedente) * BigInt(p.preco_excedente_centavos) * BigInt(10_000 - desconto);
  const arredondado = (numerador + 5_000n) / 10_000n;
  if (arredondado > BigInt(MAX_INTEIRO_BANCO)) return { ok: false, motivo: "VALOR_FORA_LIMITE" };
  const valor = Number(arredondado);
  return { ok: true, dentro, excedente, valorCentavos: valor };
}

export type ResultadoConsumo =
  | { ok: true; repetido: boolean; dentro: number; excedente: number; valorCentavos: number | null }
  | { ok: false; motivo: "SEM_ASSINATURA" | "CHAVE_CONFLITANTE" | MotivoCalculo };

/** Registra consumo do paciente: idempotente por chave, serializado por assinatura (franquia nunca estoura em concorrencia). */
export async function registrarConsumo(clientId: number, qtd: number, chaveIdem: string): Promise<ResultadoConsumo> {
  if (!inteiroBanco(clientId, 1) || !inteiroBanco(qtd, 1) || typeof chaveIdem !== "string" || !chaveIdem.trim())
    return { ok: false, motivo: "DADOS_INVALIDOS" };
  return db.transaction(async (tx) => {
    // A mesma linha é travada pelo cancelamento: consumo não pode registrar
    // numa assinatura que foi cancelada enquanto aguardava a transação.
    const a = (await tx.execute(sql`SELECT id, plano_snapshot FROM paxcare_assinaturas WHERE client_id=${clientId} AND status='ativa' FOR UPDATE`)).rows[0] as { id: number; plano_snapshot: Plano } | undefined;
    if (!a) return { ok: false, motivo: "SEM_ASSINATURA" } as const;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"paxcare-consumo:" + a.id}))`);
    const rep = (await tx.execute(sql`SELECT qtd, dentro_franquia, excedente, valor_excedente_centavos FROM paxcare_consumo WHERE assinatura_id=${a.id} AND chave_idem=${chaveIdem}`)).rows[0] as
      { qtd: number; dentro_franquia: number; excedente: number; valor_excedente_centavos: number | null } | undefined;
    if (rep) {
      const salvo = { dentro: rep.dentro_franquia, excedente: rep.excedente, valorCentavos: rep.valor_excedente_centavos };
      if (!inteiroBanco(rep.qtd, 1) || !valoresPersistiveis(salvo, rep.qtd)) return { ok: false, motivo: "DADOS_INVALIDOS" } as const;
      if (rep.qtd !== qtd) return { ok: false, motivo: "CHAVE_CONFLITANTE" } as const;
      return { ok: true, repetido: true, ...salvo } as const;
    }
    const plano = a.plano_snapshot;
    if (!plano || typeof plano !== "object" || Array.isArray(plano)
      || !["mensal", "anual", null].includes(plano.franquia_periodo))
      return { ok: false, motivo: "DADOS_INVALIDOS" } as const;
    const ref = periodoRef(plano.franquia_periodo ?? "mensal");
    const usado = (await tx.execute(sql`SELECT COALESCE(SUM(qtd),0)::text AS n FROM paxcare_consumo WHERE assinatura_id=${a.id} AND periodo_ref=${ref} AND estornado_em IS NULL`)).rows[0] as { n: string };
    const c = calcularConsumo(plano, Number(usado.n), qtd);
    if (!c.ok) return c;
    if (!valoresPersistiveis(c, qtd)) return { ok: false, motivo: "DADOS_INVALIDOS" } as const;
    await tx.execute(sql`INSERT INTO paxcare_consumo (assinatura_id, periodo_ref, qtd, chave_idem, dentro_franquia, excedente, valor_excedente_centavos)
      VALUES (${a.id}, ${ref}, ${qtd}, ${chaveIdem}, ${c.dentro}, ${c.excedente}, ${c.valorCentavos})`);
    return { ok: true, repetido: false, dentro: c.dentro, excedente: c.excedente, valorCentavos: c.valorCentavos } as const;
  });
}

export type ResultadoEstornoConsumo =
  | { ok: true; repetido: boolean; qtdDevolvida: number; dentroFranquiaDevolvida: number; valorExcedenteEstornadoCentavos: number | null }
  | { ok: false; motivo: "DADOS_INVALIDOS" | "SEM_ASSINATURA" | "CONSUMO_NAO_ENCONTRADO" | "CHAVE_CONFLITANTE" };

/** Reversão atômica e idempotente de consumo na assinatura: devolve franquia no período sem apagar histórico. */
export async function estornarConsumo(
  clientId: number,
  chaveConsumoOriginal: string,
  chaveEstorno: string,
  motivo: string,
): Promise<ResultadoEstornoConsumo> {
  if (!inteiroBanco(clientId, 1) || !chaveConsumoOriginal.trim() || !chaveEstorno.trim() || !motivo.trim()) {
    return { ok: false, motivo: "DADOS_INVALIDOS" };
  }
  return db.transaction(async (tx) => {
    const a = (await tx.execute(sql`SELECT id FROM paxcare_assinaturas WHERE client_id=${clientId} AND status='ativa' FOR UPDATE`)).rows[0] as { id: number } | undefined;
    if (!a) return { ok: false, motivo: "SEM_ASSINATURA" } as const;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"paxcare-consumo:" + a.id}))`);
    const item = (await tx.execute(sql`
      SELECT id, qtd, dentro_franquia, valor_excedente_centavos, estornado_em, estorno_chave
      FROM paxcare_consumo WHERE assinatura_id=${a.id} AND chave_idem=${chaveConsumoOriginal} FOR UPDATE
    `)).rows[0] as { id: number; qtd: number; dentro_franquia: number; valor_excedente_centavos: number | null; estornado_em: string | null; estorno_chave: string | null } | undefined;
    if (!item) return { ok: false, motivo: "CONSUMO_NAO_ENCONTRADO" } as const;
    if (item.estornado_em) {
      if (item.estorno_chave === chaveEstorno) {
        return {
          ok: true, repetido: true, qtdDevolvida: item.qtd,
          dentroFranquiaDevolvida: item.dentro_franquia,
          valorExcedenteEstornadoCentavos: item.valor_excedente_centavos,
        } as const;
      }
      return { ok: false, motivo: "CHAVE_CONFLITANTE" } as const;
    }
    await tx.execute(sql`
      UPDATE paxcare_consumo SET estornado_em=NOW(), estorno_chave=${chaveEstorno}, estorno_motivo=${motivo.trim().slice(0, 200)}
      WHERE id=${item.id}
    `);
    return {
      ok: true, repetido: false, qtdDevolvida: item.qtd,
      dentroFranquiaDevolvida: item.dentro_franquia,
      valorExcedenteEstornadoCentavos: item.valor_excedente_centavos,
    } as const;
  });
}

/** Catálogo B2C Membership aprovado pelo CEO em valores-base (Essential eliminado; franquias e tarifas permanecem configuráveis/NULL até aprovação). */
export const PLANOS_MEMBERSHIP_B2C_BASE = [
  {
    codigo: "PAXCARE.SILVER",
    nome: "Silver",
    ordem: 1,
    precoCentavos: 990,
    descontoExcedentePct: 5,
    descricao: "Plano Membership B2C Silver com 5% de desconto em consumo elegível PAXCARE Credits. Franquia mensal configurável sujeita à aprovação.",
    beneficios: ["5% de desconto em consumo elegível PAXCARE Credits", "Atendimento essencial e documentos próprios preservados"],
  },
  {
    codigo: "PAXCARE.GOLD",
    nome: "Gold",
    ordem: 2,
    precoCentavos: 1990,
    descontoExcedentePct: 10,
    descricao: "Plano Membership B2C Gold com 10% de desconto em consumo elegível PAXCARE Credits. Recursos e franquia configuráveis sujeitos à aprovação.",
    beneficios: ["10% de desconto em consumo elegível PAXCARE Credits", "Atendimento essencial e documentos próprios preservados"],
  },
  {
    codigo: "PAXCARE.PLATINUM",
    nome: "Platinum",
    ordem: 3,
    precoCentavos: 3990,
    descontoExcedentePct: 20,
    descricao: "Plano Membership B2C Platinum com 20% de desconto em consumo elegível PAXCARE Credits. Recursos e franquia configuráveis sujeitos à aprovação.",
    beneficios: ["20% de desconto em consumo elegível PAXCARE Credits", "Atendimento essencial e documentos próprios preservados"],
  },
  {
    codigo: "PAXCARE.DIAMOND",
    nome: "Diamond",
    ordem: 4,
    precoCentavos: 7990,
    descontoExcedentePct: 40,
    descricao: "Plano Membership B2C Diamond com 40% de desconto em consumo elegível PAXCARE Credits. Franquia e diferenciais configuráveis sujeitos à aprovação.",
    beneficios: ["40% de desconto em consumo elegível PAXCARE Credits", "Atendimento essencial e documentos próprios preservados"],
  },
] as const;

/** Semeia os 4 planos B2C em status rascunho uma única vez (nunca ativa automaticamente nem sobrescreve edições). */
export async function semearPlanosMembershipRascunho(): Promise<{ inseridos: number }> {
  let inseridos = 0;
  for (const p of PLANOS_MEMBERSHIP_B2C_BASE) {
    const r = await db.execute(sql`
      INSERT INTO paxcare_planos
        (codigo, nome, descricao, status, gratuito, preco_centavos, periodicidade, franquia_qtd, franquia_unidade, franquia_periodo,
         preco_excedente_centavos, desconto_excedente_pct, beneficios, termo_aceite, versao, ordem)
      SELECT
        ${p.codigo}, ${p.nome}, ${p.descricao}, 'rascunho', FALSE, ${p.precoCentavos}, 'mensal',
        NULL, NULL, NULL, NULL, ${p.descontoExcedentePct}, ${JSON.stringify(p.beneficios)}::jsonb,
        ${`Termo de adesão PAXCARE Membership ${p.nome} (homologação). Franquias e tarifas por serviço seguem a versão publicada vigente no momento do consumo. A assinatura não se confunde com categoria de relacionamento da clínica.`},
        1, ${p.ordem}
      WHERE NOT EXISTS (SELECT 1 FROM paxcare_planos WHERE codigo=${p.codigo})
      RETURNING id
    `);
    if (r.rows.length > 0) inseridos++;
  }
  return { inseridos };
}
