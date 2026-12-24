/**
 * PX-E1-24G-L10 — administração confiável do servidor; NUNCA importado pelo servidor HTTP.
 * Eleva o teto cumulativo do ensaio px-e1-24g-ensaio (empresa 5) para US$ 10. Não ativa a campanha, não chama provedor, não altera pago/reservado/cota.
 * Uso: tsx src/scripts/aplicar-limite-10-ensaio.ts
 */
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { ajustarTetoAutorizado, lerCampanha } from "../lib/odonto-ia/campanha-e1";

const CHAVE = "px-e1-24g-ensaio", EMPRESA = 5;
const exec = (q: any) => db.execute(q) as any;
try {
  const antes = await lerCampanha(exec, CHAVE);
  const r = await ajustarTetoAutorizado(exec, { chave: CHAVE, empresaId: EMPRESA, novoTetoUsd: 10, autorizadoPor: "Dr. Caio (titular): Autorizo US$ 10 no total para as chamadas reais no Manager" });
  const depois = await lerCampanha(exec, CHAVE);
  const trilha = (await db.execute(sql`SELECT id, teto_anterior_usd::float8 AS de, teto_novo_usd::float8 AS para, pago_usd::float8 AS pago, reservado_usd::float8 AS res, criado_em FROM odonto_ia_campanha_autorizacoes WHERE chave = ${CHAVE} ORDER BY id`)).rows;
  console.log(JSON.stringify({ mudou: r.mudou, antes, depois, trilha }, null, 2));
} catch (error) {
  logger.error({ err: error }, "Não foi possível aplicar o limite do ensaio");
  process.exitCode = 1;
} finally {
  await pool.end();
}
