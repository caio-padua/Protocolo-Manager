/**
 * PAX MEMBER — migração aditiva e idempotente (Regra de Ouro: nunca DROP, nunca altera tabelas existentes).
 * Fronteira independente: só referencia clients(id) e empresas(id); nenhuma coluna nova em tabelas clínicas.
 * Contém identidade, escolhas e vínculos CADASTRAIS. Nunca prontuário, exame, agenda ou financeiro.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { VERSOES_TERMO, TERMO_VERSAO, hashVersao } from "./termo";

let pronto: Promise<void> | null = null;
export function garantirPaxMember(): Promise<void> {
  pronto ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_identidades (
      id SERIAL PRIMARY KEY, pax_id TEXT NOT NULL UNIQUE, cpf_hash TEXT NOT NULL UNIQUE, cpf_mascarado TEXT NOT NULL,
      nome TEXT NOT NULL, nascimento TEXT, estado TEXT NOT NULL DEFAULT 'ativa', sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      verificado_metodo TEXT NOT NULL, verificado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT pmi_estado_ck CHECK (estado IN ('ativa','revogada')))`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_candidatos (
      id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL UNIQUE REFERENCES clients(id), empresa_origem_id INTEGER NOT NULL REFERENCES empresas(id),
      cpf_hash TEXT, estado TEXT NOT NULL, sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT pmc_estado_ck CHECK (estado IN ('candidato','sem_cpf','cpf_invalido','conflito_cpf')))`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS pmc_empresa ON pax_member_candidatos (empresa_origem_id, estado)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS pmc_hash ON pax_member_candidatos (cpf_hash) WHERE cpf_hash IS NOT NULL`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_pedidos (
      id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), empresa_id INTEGER NOT NULL REFERENCES empresas(id),
      empresas_solicitadas INTEGER[] NOT NULL, finalidade TEXT NOT NULL, canal TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
      estado TEXT NOT NULL DEFAULT 'pendente', expira_em TIMESTAMPTZ NOT NULL, criado_por TEXT NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), decidido_em TIMESTAMPTZ, doc_conferido JSONB, sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      tentativas_prova INTEGER NOT NULL DEFAULT 0, bloqueado_ate TIMESTAMPTZ, reenvios INTEGER NOT NULL DEFAULT 0,
      CONSTRAINT pmp_estado_ck CHECK (estado IN ('pendente','aceito','recusado','expirado','revogado','cancelado')),
      CONSTRAINT pmp_canal_ck CHECK (canal IN ('paxcare','email','whatsapp','telegram','presencial')))`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS pmp_pendente_unico ON pax_member_pedidos (client_id, empresa_id) WHERE estado = 'pendente'`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_decisoes (
      id SERIAL PRIMARY KEY, pedido_id INTEGER REFERENCES pax_member_pedidos(id), identidade_id INTEGER REFERENCES pax_member_identidades(id),
      client_id INTEGER NOT NULL REFERENCES clients(id), acao TEXT NOT NULL DEFAULT 'decisao', item TEXT NOT NULL, empresa_id INTEGER,
      decisao TEXT NOT NULL, termo_versao TEXT NOT NULL, termo_hash TEXT NOT NULL, canal TEXT NOT NULL, evidencia JSONB NOT NULL DEFAULT '{}'::jsonb,
      em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT pmd_decisao_ck CHECK (decisao IN ('SIM','NAO','NAO_SOLICITADO')),
      CONSTRAINT pmd_acao_ck CHECK (acao IN ('decisao','revogacao','alteracao')))`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS pmd_pedido ON pax_member_decisoes (pedido_id)`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_vinculos (
      id SERIAL PRIMARY KEY, identidade_id INTEGER NOT NULL REFERENCES pax_member_identidades(id), client_id INTEGER NOT NULL REFERENCES clients(id),
      empresa_id INTEGER NOT NULL REFERENCES empresas(id), estado TEXT NOT NULL DEFAULT 'ativo', pedido_id INTEGER REFERENCES pax_member_pedidos(id),
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), revogado_em TIMESTAMPTZ, sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      CONSTRAINT pmv_estado_ck CHECK (estado IN ('ativo','revogado')), CONSTRAINT pmv_unico UNIQUE (identidade_id, empresa_id))`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_preferencias (
      identidade_id INTEGER PRIMARY KEY REFERENCES pax_member_identidades(id), ofertas BOOLEAN NOT NULL DEFAULT FALSE,
      canais TEXT[] NOT NULL DEFAULT '{}', atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_formalizacoes (
      id SERIAL PRIMARY KEY, identidade_id INTEGER NOT NULL REFERENCES pax_member_identidades(id), pedido_id INTEGER REFERENCES pax_member_pedidos(id),
      termo_versao TEXT NOT NULL, status TEXT NOT NULL, provedor TEXT NOT NULL DEFAULT 'zapsign', doc_token TEXT, alerta TEXT,
      pdf_path TEXT, evidencia JSONB NOT NULL DEFAULT '{}'::jsonb, sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT pmf_status_ck CHECK (status IN ('PENDENTE_CONFIGURACAO','PENDENTE_ASSINATURA','ENVELOPE_CRIADO','ASSINATURA_PARCIAL','ASSINADO','RECUSADO','FALHA')))`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS pmf_aberta ON pax_member_formalizacoes (identidade_id, termo_versao) WHERE status NOT IN ('ASSINADO','RECUSADO')`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_eventos (
      id SERIAL PRIMARY KEY, tipo TEXT NOT NULL, pedido_id INTEGER, identidade_id INTEGER, client_id INTEGER, empresa_id INTEGER,
      ator TEXT NOT NULL, detalhe JSONB NOT NULL DEFAULT '{}'::jsonb, em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_outbox (
      id SERIAL PRIMARY KEY, pedido_id INTEGER REFERENCES pax_member_pedidos(id), tipo TEXT NOT NULL, canal TEXT NOT NULL, texto TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'NAO_ENVIADA_DEV', criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`ALTER TABLE pax_member_identidades ADD COLUMN IF NOT EXISTS reconhece_rede BOOLEAN NOT NULL DEFAULT FALSE`);
    await db.execute(sql`ALTER TABLE pax_member_identidades ADD COLUMN IF NOT EXISTS reconhecimento_em TIMESTAMPTZ`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_unidade_vinculos (
      id SERIAL PRIMARY KEY, identidade_id INTEGER NOT NULL REFERENCES pax_member_identidades(id), unidade_id TEXT NOT NULL,
      finalidade TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'pendente', solicitado_por TEXT NOT NULL, expira_em TIMESTAMPTZ NOT NULL,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), decidido_em TIMESTAMPTZ, associacao_local_em TIMESTAMPTZ, revogado_em TIMESTAMPTZ,
      sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      CONSTRAINT pmuv_estado_ck CHECK (estado IN ('pendente','ativo','recusado','revogado','cancelado')))`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS pmuv_pendente_unico ON pax_member_unidade_vinculos (identidade_id, unidade_id) WHERE estado = 'pendente'`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS pmuv_ativo_unico ON pax_member_unidade_vinculos (identidade_id, unidade_id) WHERE estado = 'ativo'`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_termo_versoes (
      versao TEXT PRIMARY KEY, hash_base TEXT NOT NULL, vigente BOOLEAN NOT NULL, registrado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), substituida_em TIMESTAMPTZ)`);
    for (const v of VERSOES_TERMO) {
      await db.execute(sql`INSERT INTO pax_member_termo_versoes (versao, hash_base, vigente) VALUES (${v.versao}, ${hashVersao(v.versao, v.clausulas)}, ${v.vigente}) ON CONFLICT (versao) DO NOTHING`);
    }
    await db.execute(sql`UPDATE pax_member_termo_versoes SET vigente = (versao = ${TERMO_VERSAO}), substituida_em = CASE WHEN versao <> ${TERMO_VERSAO} AND substituida_em IS NULL THEN NOW() ELSE substituida_em END`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}
