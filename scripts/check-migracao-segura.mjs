// Radar de Pré-Voo: confere, SOMENTE EM LEITURA, se o banco apontado por DATABASE_URL tem linhas que
// violariam restrições antes de uma publicação (NOT NULL, UNIQUE, chave estrangeira).
// Uso: DATABASE_URL=... pnpm run check:preflight [arquivo.sql]
//   - sem argumento: confere a lista fixa abaixo (restrições conhecidas que já travaram uma publicação);
//   - com arquivo.sql: também lê os comandos de migração gerados pela plataforma (um por bloco) e confere
//     `ALTER COLUMN x SET NOT NULL`, `CREATE UNIQUE INDEX` simples e `FOREIGN KEY` de tabelas já existentes.
// Tudo roda em transação READ ONLY; nunca grava. Código de saída 1 se houver violação.
// LIMITE: não prova que a publicação passa (CHECK com expressão, tipos, permissões não são avaliados).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { Pool } = createRequire(resolve(raiz, "lib/db/package.json"))("pg");

const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
const FIXAS = [
  { tabela: "budgets", tipo: "NOT NULL", colunas: ["empresa_id"] },
];

function lerMigracao(arquivo) {
  const sql = readFileSync(arquivo, "utf8");
  const achados = [];
  const re = /ALTER TABLE "([^"]+)"\s+ALTER COLUMN "([^"]+)" SET NOT NULL/gi;
  for (let m; (m = re.exec(sql)); ) achados.push({ tabela: m[1], tipo: "NOT NULL", colunas: [m[2]] });
  const ru = /CREATE UNIQUE INDEX "[^"]+" ON "([^"]+)" \(((?:"[^"]+"\s*,?\s*)+)\)\s*;/gi;
  for (let m; (m = ru.exec(sql)); ) achados.push({ tabela: m[1], tipo: "UNIQUE", colunas: [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]) });
  const rf = /ALTER TABLE "([^"]+)" ADD CONSTRAINT "[^"]+" FOREIGN KEY \("([^"]+)"\) REFERENCES "([^"]+)"\("([^"]+)"\)/gi;
  for (let m; (m = rf.exec(sql)); ) achados.push({ tabela: m[1], tipo: "FK", colunas: [m[2]], ref: [m[3], m[4]] });
  return achados;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL ausente. Nada foi conferido.");
    process.exit(2);
  }
  const checks = [...FIXAS, ...(process.argv[2] ? lerMigracao(process.argv[2]) : [])];
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const cli = await pool.connect();
  let falhas = 0;
  try {
    await cli.query("BEGIN READ ONLY");
    for (const c of checks) {
      const existe = await cli.query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1", [c.tabela]);
      if (!existe.rowCount) { console.log(`PULADO  ${c.tipo} ${c.tabela}(${c.colunas}): tabela ainda não existe (será criada vazia)`); continue; }
      let sql;
      const cols = c.colunas.map(ident);
      if (c.tipo === "NOT NULL") sql = `SELECT count(*)::int AS n FROM ${ident(c.tabela)} WHERE ${cols[0]} IS NULL`;
      else if (c.tipo === "UNIQUE") sql = `SELECT count(*)::int AS n FROM (SELECT 1 FROM ${ident(c.tabela)} GROUP BY ${cols.join(",")} HAVING count(*)>1) d`;
      else {
        const refOk = await cli.query("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1", [c.ref[0]]);
        if (!refOk.rowCount) { console.log(`PULADO  FK ${c.tabela}(${c.colunas}): tabela referenciada inexistente`); continue; }
        sql = `SELECT count(*)::int AS n FROM ${ident(c.tabela)} t WHERE t.${cols[0]} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${ident(c.ref[0])} r WHERE r.${ident(c.ref[1])} = t.${cols[0]})`;
      }
      try {
        const n = (await cli.query(sql)).rows[0].n;
        console.log(`${n === 0 ? "VERDE  " : "VERMELHO"} ${c.tipo} ${c.tabela}(${c.colunas}) violações=${n}`);
        if (n > 0) falhas++;
      } catch (e) {
        console.log(`PULADO  ${c.tipo} ${c.tabela}(${c.colunas}): coluna ainda não existe (${e.message})`);
        await cli.query("ROLLBACK"); await cli.query("BEGIN READ ONLY");
      }
    }
  } finally {
    await cli.query("ROLLBACK").catch(() => {});
    cli.release();
    await pool.end();
  }
  console.log(falhas === 0 ? "PRÉ-VOO: VERDE" : `PRÉ-VOO: VERMELHO (${falhas} restrição(ões) seriam violadas)`);
  process.exit(falhas === 0 ? 0 : 1);
}
main().catch((e) => { console.error("Falha no pré-voo:", e.message); process.exit(2); });
