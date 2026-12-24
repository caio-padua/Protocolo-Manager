// PX-ODONTO-08 (E1): aplica a migração do elo clínica -> laboratório -> peça -> aceite num banco descartável. Duas vezes (repetível).
// Testes do laboratório antigo não têm a tabela de exames: cria só o mínimo que a chave estrangeira exige (a tabela real vem da migração do motor odontológico).
import { readFileSync } from "node:fs";
import type { Pool } from "pg";

export async function aplicarEloE1(pool: Pick<Pool, "query">, opcoes: { criarExamesMinimos?: boolean } = {}): Promise<void> {
  if (opcoes.criarExamesMinimos !== false) await pool.query("CREATE TABLE IF NOT EXISTS odonto_exames (id serial PRIMARY KEY)");
  const sql = readFileSync(new URL("../../../../../scripts/migrations/pax-odonto-e1-elo-aceite.sql", import.meta.url), "utf8");
  await pool.query(sql); await pool.query(sql);
  // R3: serialização do aceite por dente (sem duplicidade sob concorrência). Aditiva e repetível.
  const serial = readFileSync(new URL("../../../../../scripts/migrations/pax-odonto-e1-r3-aceite-serial.sql", import.meta.url), "utf8");
  await pool.query(serial); await pool.query(serial);
}
