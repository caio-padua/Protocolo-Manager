/**
 * PAX MEMBER — vitrine das clínicas, avaliações dos clientes, pedidos de vínculo de clínica e tabela UF → região.
 * Migração aditiva e idempotente (Regra de Ouro: nunca DROP, nunca altera tabela clínica existente).
 * A tabela de UF é dado de referência (IBGE) guardado no banco: nenhuma tela ou rota escreve região no código.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirPaxMember } from "./schema";

/** Dado de referência (IBGE): 27 unidades da federação e a região de cada uma. Gravado no banco uma única vez. */
const UFS: ReadonlyArray<readonly [string, string, string]> = [
  ["AC", "Acre", "Norte"], ["AP", "Amapá", "Norte"], ["AM", "Amazonas", "Norte"], ["PA", "Pará", "Norte"], ["RO", "Rondônia", "Norte"], ["RR", "Roraima", "Norte"], ["TO", "Tocantins", "Norte"],
  ["AL", "Alagoas", "Nordeste"], ["BA", "Bahia", "Nordeste"], ["CE", "Ceará", "Nordeste"], ["MA", "Maranhão", "Nordeste"], ["PB", "Paraíba", "Nordeste"], ["PE", "Pernambuco", "Nordeste"], ["PI", "Piauí", "Nordeste"], ["RN", "Rio Grande do Norte", "Nordeste"], ["SE", "Sergipe", "Nordeste"],
  ["DF", "Distrito Federal", "Centro-Oeste"], ["GO", "Goiás", "Centro-Oeste"], ["MT", "Mato Grosso", "Centro-Oeste"], ["MS", "Mato Grosso do Sul", "Centro-Oeste"],
  ["ES", "Espírito Santo", "Sudeste"], ["MG", "Minas Gerais", "Sudeste"], ["RJ", "Rio de Janeiro", "Sudeste"], ["SP", "São Paulo", "Sudeste"],
  ["PR", "Paraná", "Sul"], ["RS", "Rio Grande do Sul", "Sul"], ["SC", "Santa Catarina", "Sul"],
];

let pronto: Promise<void> | null = null;
export function garantirVitrine(): Promise<void> {
  pronto ??= (async () => {
    await garantirPaxMember();
    await db.execute(sql`CREATE TABLE IF NOT EXISTS brasil_ufs (
      uf CHAR(2) PRIMARY KEY, nome TEXT NOT NULL, regiao TEXT NOT NULL)`);
    for (const [uf, nome, regiao] of UFS) {
      await db.execute(sql`INSERT INTO brasil_ufs (uf, nome, regiao) VALUES (${uf}, ${nome}, ${regiao}) ON CONFLICT (uf) DO NOTHING`);
    }
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pax_member_pedidos_clinica (
      id SERIAL PRIMARY KEY, identidade_id INTEGER NOT NULL REFERENCES pax_member_identidades(id), client_id INTEGER NOT NULL REFERENCES clients(id),
      empresa_id INTEGER NOT NULL REFERENCES empresas(id), finalidade TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'pendente',
      solicitado_por TEXT NOT NULL, expira_em TIMESTAMPTZ NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), decidido_em TIMESTAMPTZ,
      sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      CONSTRAINT pmpc_estado_ck CHECK (estado IN ('pendente','aceito','recusado','cancelado','expirado')))`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS pmpc_pendente_unico ON pax_member_pedidos_clinica (identidade_id, empresa_id) WHERE estado = 'pendente'`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS pmpc_empresa ON pax_member_pedidos_clinica (empresa_id, estado)`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS empresa_vitrine (
      empresa_id INTEGER PRIMARY KEY REFERENCES empresas(id), modulo_ativo BOOLEAN NOT NULL DEFAULT FALSE, modulo_ativado_em TIMESTAMPTZ, modulo_ativado_por TEXT,
      publicada BOOLEAN NOT NULL DEFAULT FALSE, chamada TEXT NOT NULL DEFAULT '', diferencial TEXT NOT NULL DEFAULT '', sobre TEXT NOT NULL DEFAULT '',
      destaques TEXT[] NOT NULL DEFAULT '{}', sintetico BOOLEAN NOT NULL DEFAULT FALSE,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS empresa_avaliacoes (
      id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL REFERENCES empresas(id), client_id INTEGER REFERENCES clients(id),
      atendimento SMALLINT NOT NULL, qualidade SMALLINT NOT NULL, comentario TEXT NOT NULL DEFAULT '', ativa BOOLEAN NOT NULL DEFAULT TRUE,
      sintetico BOOLEAN NOT NULL DEFAULT FALSE, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT ea_atend_ck CHECK (atendimento BETWEEN 1 AND 5), CONSTRAINT ea_qual_ck CHECK (qualidade BETWEEN 1 AND 5))`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS ea_ativa_por_cliente ON empresa_avaliacoes (empresa_id, client_id) WHERE ativa AND client_id IS NOT NULL`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS ea_empresa ON empresa_avaliacoes (empresa_id) WHERE ativa`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}
