import { afterEach, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

const require = createRequire(new URL("../../../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const script = readFileSync(new URL("../../../../scripts/migrations.sql", import.meta.url), "utf8");
const marker = "-- Preserva o histórico de acesso e o consentimento da vitrine PAXMED.";
const start = script.indexOf(marker);
if (start < 0) throw new Error("Migração de preservação PAXMED não encontrada em scripts/migrations.sql");
const migration = script.slice(start);

const databases: Array<{ pool: any; parar: () => void }> = [];

async function bancoDescartavel() {
  const pg = iniciarPgDescartavel();
  const pool = new Pool({ connectionString: pg.url });
  databases.push({ pool, parar: pg.parar });
  return pool;
}

afterEach(async () => {
  for (const database of databases.splice(0)) {
    await database.pool.end();
    database.parar();
  }
});

describe("migração aditiva de preservação PAXMED", () => {
  it("cria estruturas ausentes sem perder contatos e pode ser repetida", async () => {
    const pool = await bancoDescartavel();
    await pool.query(`
      CREATE TABLE vitrine_contatos (
        id SERIAL PRIMARY KEY, nome TEXT NOT NULL, email TEXT NOT NULL,
        telefone TEXT, clinica TEXT NOT NULL, especialidade TEXT NOT NULL,
        volume_protocolos TEXT, necessidade TEXT NOT NULL, user_agent TEXT,
        utm JSONB, source TEXT, contatado BOOLEAN NOT NULL DEFAULT false,
        contatado_em TIMESTAMPTZ, observacao TEXT,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query(`
      INSERT INTO vitrine_contatos (nome, email, clinica, especialidade, necessidade)
      VALUES
        ('Contato sintético um', 'um@example.invalid', 'Clínica teste', 'Teste', 'Necessidade um'),
        ('Contato sintético dois', 'dois@example.invalid', 'Clínica teste', 'Teste', 'Necessidade dois'),
        ('Contato sintético três', 'tres@example.invalid', 'Clínica teste', 'Teste', 'Necessidade três')
    `);

    await pool.query(migration);
    await pool.query(`
      INSERT INTO acesso_primeiro_registro (tipo, pessoa_id, primeira_origem)
      VALUES ('profissional', 901, 'login_teste'), ('cliente', 902, 'login_teste')
    `);
    await pool.query(migration);

    const contacts = await pool.query(`
      SELECT count(*)::int AS total, bool_and(consentimento IS NULL) AS consentimento_preservado
      FROM vitrine_contatos
    `);
    const access = await pool.query(`
      SELECT count(*)::int AS total
      FROM acesso_primeiro_registro
      WHERE pessoa_id IN (901, 902)
    `);
    expect(contacts.rows[0]).toEqual({ total: 3, consentimento_preservado: true });
    expect(access.rows[0].total).toBe(2);
  }, 30_000);

  it("preserva valores de consentimento e histórico já existentes", async () => {
    const pool = await bancoDescartavel();
    await pool.query(`
      CREATE TABLE acesso_primeiro_registro (
        id SERIAL PRIMARY KEY, tipo TEXT NOT NULL, pessoa_id INTEGER NOT NULL,
        primeiro_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), primeira_origem TEXT NOT NULL,
        ultimo_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), total INTEGER NOT NULL DEFAULT 1,
        CONSTRAINT acesso_primeiro_tipo_ck CHECK (tipo IN ('cliente','profissional')),
        CONSTRAINT acesso_primeiro_unico UNIQUE (tipo, pessoa_id)
      )
    `);
    await pool.query(`
      CREATE TABLE vitrine_contatos (
        id SERIAL PRIMARY KEY, nome TEXT NOT NULL, email TEXT NOT NULL,
        telefone TEXT, clinica TEXT NOT NULL, especialidade TEXT NOT NULL,
        volume_protocolos TEXT, necessidade TEXT NOT NULL, user_agent TEXT,
        utm JSONB, source TEXT, contatado BOOLEAN NOT NULL DEFAULT false,
        contatado_em TIMESTAMPTZ, observacao TEXT,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        consentimento BOOLEAN, consentimento_em TIMESTAMPTZ
      )
    `);
    await pool.query(`
      INSERT INTO acesso_primeiro_registro (tipo, pessoa_id, primeira_origem, total)
      VALUES ('profissional', 911, 'login_teste', 4), ('cliente', 912, 'login_teste', 2)
    `);
    await pool.query(`
      INSERT INTO vitrine_contatos
        (nome, email, clinica, especialidade, necessidade, consentimento, consentimento_em)
      VALUES
        ('Contato sintético um', 'um@example.invalid', 'Clínica teste', 'Teste', 'Necessidade um', TRUE, '2026-11-01T12:00:00Z'),
        ('Contato sintético dois', 'dois@example.invalid', 'Clínica teste', 'Teste', 'Necessidade dois', FALSE, NULL),
        ('Contato sintético três', 'tres@example.invalid', 'Clínica teste', 'Teste', 'Necessidade três', NULL, NULL)
    `);

    await pool.query(migration);
    await pool.query(migration);

    const contacts = await pool.query(`
      SELECT email, consentimento, consentimento_em IS NOT NULL AS tem_data
      FROM vitrine_contatos ORDER BY email
    `);
    const access = await pool.query(`
      SELECT tipo, pessoa_id, total FROM acesso_primeiro_registro ORDER BY pessoa_id
    `);
    expect(contacts.rows).toEqual([
      { email: "dois@example.invalid", consentimento: false, tem_data: false },
      { email: "tres@example.invalid", consentimento: null, tem_data: false },
      { email: "um@example.invalid", consentimento: true, tem_data: true },
    ]);
    expect(access.rows).toEqual([
      { tipo: "profissional", pessoa_id: 911, total: 4 },
      { tipo: "cliente", pessoa_id: 912, total: 2 },
    ]);
  }, 30_000);

  it("não inclui operações de exclusão", () => {
    expect(migration).not.toMatch(/\b(DROP|TRUNCATE|DELETE)\b/i);
  });
});
