/**
 * Armazenamento da Central de Atendimento determinística (por clínica).
 * Migração ADITIVA (nunca remove nem altera dados existentes), configuração institucional,
 * log de decisões (regra/alias, uso de IA, custo por canal) e deduplicação por mensagem.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";

interface Exec { execute(q: SQL): Promise<{ rows: unknown[] }> }

export async function migrarCentralDeterministica(exec: Exec): Promise<void> {
  await exec.execute(sql`ALTER TABLE orientacoes_aprovadas ADD COLUMN IF NOT EXISTS assunto TEXT`);
  await exec.execute(sql`ALTER TABLE orientacoes_aprovadas ADD COLUMN IF NOT EXISTS tipo_intencao TEXT`);
  await exec.execute(sql`ALTER TABLE orientacoes_aprovadas ADD COLUMN IF NOT EXISTS prioridade INTEGER NOT NULL DEFAULT 100`);
  await exec.execute(sql`ALTER TABLE orientacoes_aprovadas ADD COLUMN IF NOT EXISTS anexos JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS atendimento_clinica_config (
    empresa_id INTEGER PRIMARY KEY,
    medico_titular TEXT, assinatura TEXT, equipe TEXT, telefone TEXT, link_mapa TEXT, curriculo_medico TEXT,
    ia_classificacao_habilitada BOOLEAN NOT NULL DEFAULT FALSE,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_por INTEGER)`);
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS atendimento_decisao_log (
    id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, canal TEXT NOT NULL, mensagem_ref TEXT NOT NULL,
    cliente_id INTEGER, regra TEXT NOT NULL, alias_usado TEXT, orientacao_ids INTEGER[] NOT NULL DEFAULT '{}',
    perguntas INTEGER NOT NULL DEFAULT 1, assunto TEXT, ia_usada BOOLEAN NOT NULL DEFAULT FALSE,
    ia_chamadas INTEGER NOT NULL DEFAULT 0, ia_custo_micro BIGINT NOT NULL DEFAULT 0, motivo TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (empresa_id, canal, mensagem_ref))`);
  await exec.execute(sql`CREATE INDEX IF NOT EXISTS ix_decisao_log_cliente ON atendimento_decisao_log (empresa_id, cliente_id, criado_em DESC)`);
}

let pronto: Promise<void> | null = null;
export function garantirCentral(): Promise<void> {
  pronto ??= migrarCentralDeterministica(db).catch((e) => { pronto = null; throw e; });
  return pronto;
}

export interface ConfigClinicaAtendimento {
  empresaId: number; medicoTitular: string | null; assinatura: string | null; equipe: string | null;
  telefone: string | null; linkMapa: string | null; curriculoMedico: string | null; iaClassificacaoHabilitada: boolean;
}

export async function lerConfigClinica(empresaId: number): Promise<ConfigClinicaAtendimento> {
  await garantirCentral();
  const r = await db.execute(sql`SELECT * FROM atendimento_clinica_config WHERE empresa_id=${empresaId}`);
  const x = r.rows[0] as Record<string, unknown> | undefined;
  return {
    empresaId, medicoTitular: (x?.medico_titular as string) ?? null, assinatura: (x?.assinatura as string) ?? null,
    equipe: (x?.equipe as string) ?? null, telefone: (x?.telefone as string) ?? null, linkMapa: (x?.link_mapa as string) ?? null,
    curriculoMedico: (x?.curriculo_medico as string) ?? null, iaClassificacaoHabilitada: x?.ia_classificacao_habilitada === true,
  };
}

const limpa = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 4000) : null);

export async function salvarConfigClinica(empresaId: number, d: Partial<Omit<ConfigClinicaAtendimento, "empresaId">>, por: number | null): Promise<void> {
  await garantirCentral();
  await db.execute(sql`INSERT INTO atendimento_clinica_config
      (empresa_id, medico_titular, assinatura, equipe, telefone, link_mapa, curriculo_medico, ia_classificacao_habilitada, atualizado_por)
    VALUES (${empresaId}, ${limpa(d.medicoTitular)}, ${limpa(d.assinatura)}, ${limpa(d.equipe)}, ${limpa(d.telefone)}, ${limpa(d.linkMapa)},
      ${limpa(d.curriculoMedico)}, ${d.iaClassificacaoHabilitada === true}, ${por})
    ON CONFLICT (empresa_id) DO UPDATE SET medico_titular=EXCLUDED.medico_titular, assinatura=EXCLUDED.assinatura, equipe=EXCLUDED.equipe,
      telefone=EXCLUDED.telefone, link_mapa=EXCLUDED.link_mapa, curriculo_medico=EXCLUDED.curriculo_medico,
      ia_classificacao_habilitada=EXCLUDED.ia_classificacao_habilitada, atualizado_em=NOW(), atualizado_por=EXCLUDED.atualizado_por`);
}

/** Variáveis institucionais DA clínica: cadastro da empresa + configuração da central. Nada fixo no código. */
export async function variaveisDaClinica(empresaId: number): Promise<Record<string, string | null>> {
  const cfg = await lerConfigClinica(empresaId);
  const r = await db.execute(sql`SELECT nome,endereco,bairro,cidade,estado,cep FROM empresas WHERE id=${empresaId}`);
  const x = r.rows[0] as { nome?: string | null; endereco?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null; cep?: string | null } | undefined;
  const cidade = [x?.cidade?.trim(), x?.estado?.trim()].filter(Boolean).join("/");
  const endereco = x?.endereco?.trim()
    ? [x.endereco.trim(), x.bairro?.trim(), cidade, x.cep?.trim() ? `CEP ${x.cep.trim()}` : ""].filter(Boolean).join("\n")
    : null;
  return {
    clinica: x?.nome?.trim() || null, medico_titular: cfg.medicoTitular, assinatura: cfg.assinatura, equipe: cfg.equipe,
    telefone: cfg.telefone, endereco, link_mapa: cfg.linkMapa,
  };
}

export async function ultimoAssunto(empresaId: number, clienteId: number, janelaMin = 10): Promise<string | null> {
  await garantirCentral();
  const r = await db.execute(sql`SELECT assunto FROM atendimento_decisao_log WHERE empresa_id=${empresaId} AND cliente_id=${clienteId}
    AND regra<>'equipe' AND criado_em>NOW()-(${janelaMin}::int * interval '1 minute') ORDER BY id DESC LIMIT 1`);
  return (r.rows[0] as { assunto?: string | null } | undefined)?.assunto ?? null;
}

/** Idempotente por (empresa, canal, mensagem): reentrega do provedor nunca duplica o registro. */
export async function registrarDecisaoLog(p: {
  empresaId: number; canal: string; mensagemRef: string; clienteId: number | null; regra: string; aliasUsado: string | null;
  orientacaoIds: number[]; perguntas: number; assunto: string | null; iaUsada: boolean; iaChamadas?: number; iaCustoMicro?: number; motivo?: string;
}): Promise<boolean> {
  await garantirCentral();
  const ids = `{${p.orientacaoIds.join(",")}}`;
  const r = await db.execute(sql`INSERT INTO atendimento_decisao_log
    (empresa_id,canal,mensagem_ref,cliente_id,regra,alias_usado,orientacao_ids,perguntas,assunto,ia_usada,ia_chamadas,ia_custo_micro,motivo)
    VALUES (${p.empresaId},${p.canal},${p.mensagemRef},${p.clienteId},${p.regra},${p.aliasUsado},${ids}::int[],${p.perguntas},${p.assunto},
      ${p.iaUsada},${p.iaChamadas ?? (p.iaUsada ? 1 : 0)},${p.iaCustoMicro ?? 0},${p.motivo ?? null})
    ON CONFLICT (empresa_id,canal,mensagem_ref) DO NOTHING RETURNING id`);
  return r.rows.length > 0;
}

/** Contadores por canal: respostas determinísticas, encaminhamentos, uso e custo de IA. */
export async function resumoCentral(empresaId: number, dias = 30) {
  await garantirCentral();
  const r = await db.execute(sql`SELECT canal,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE regra<>'equipe' AND NOT ia_usada)::int AS deterministicas,
      COUNT(*) FILTER (WHERE regra='equipe')::int AS encaminhadas,
      COALESCE(SUM(ia_chamadas),0)::int AS ia_chamadas,
      COALESCE(SUM(ia_custo_micro),0)::bigint AS ia_custo_micro
    FROM atendimento_decisao_log WHERE empresa_id=${empresaId} AND criado_em>NOW()-(${dias}::int * interval '1 day') GROUP BY canal`);
  const regras = await db.execute(sql`SELECT regra,COUNT(*)::int AS total FROM atendimento_decisao_log
    WHERE empresa_id=${empresaId} AND criado_em>NOW()-(${dias}::int * interval '1 day') GROUP BY regra ORDER BY 2 DESC`);
  // Custo real de IA por canal: tokens e custo informado gravados pelo provedor (chave começa com o canal).
  const custo = await db.execute(sql`SELECT split_part(chave,':',1) AS canal, COUNT(*)::int AS chamadas,
      COALESCE(SUM(input_tokens),0)::bigint AS tokens_entrada, COALESCE(SUM(output_tokens),0)::bigint AS tokens_saida,
      COALESCE(SUM(custo_informado),0) AS custo_informado
    FROM msg_custos_provedor WHERE empresa_id=${empresaId} AND criado_em>NOW()-(${dias}::int * interval '1 day')
      AND etapa IN ('whatsapp_intencao','telegram_intencao','interprete','conferente','aprendiz') GROUP BY 1`).catch(() => ({ rows: [] as unknown[] }));
  return { porCanal: r.rows, porRegra: regras.rows, custoIA: custo.rows };
}

/** Registra a decisão de planos que não passaram pela biblioteca (operacionais, IA de classificação, equipe). Idempotente. */
export async function registrarDecisaoDoPlano(e: { empresaId: number; clienteId: number; inboxMessageId: number; canal?: string; simulacao?: boolean },
  plano: { origemIntencao?: string; caminhoResolucao?: string; fonteOperacional?: { chave?: string } | null; intencao?: string; desfecho?: string; pausa?: string | null; orientacaoId?: number | null; interpreteChamado?: boolean; conferenteChamado?: boolean }): Promise<void> {
  if (e.simulacao) return;
  const ia = plano.origemIntencao === "ia" || Boolean(plano.interpreteChamado) || Boolean(plano.conferenteChamado);
  const regra = plano.origemIntencao === "ia" ? "ia_classificacao"
    : plano.caminhoResolucao === "equipe" ? "equipe"
    : plano.fonteOperacional?.chave ? "operacional" : plano.caminhoResolucao === "documento" ? "documento" : plano.caminhoResolucao === "cardapio" ? "faq" : "operacional";
  await registrarDecisaoLog({
    empresaId: e.empresaId, canal: e.canal ?? "whatsapp", mensagemRef: String(e.inboxMessageId), clienteId: e.clienteId, regra,
    aliasUsado: null, orientacaoIds: plano.orientacaoId ? [plano.orientacaoId] : [], perguntas: 1, assunto: plano.intencao ?? null,
    iaUsada: ia, motivo: plano.pausa ?? plano.fonteOperacional?.chave ?? plano.desfecho,
  }).catch(() => undefined);
}
