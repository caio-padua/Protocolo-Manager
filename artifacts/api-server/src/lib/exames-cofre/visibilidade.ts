// Fragmento puro (sem acesso ao banco) para filtrar o cofre por liberação.
import { sql, type SQL } from "drizzle-orm";

/** Fragmento SQL: linha do cofre visível à clínica. Item da própria clínica sempre; item do cliente só se liberado agora. */
export const visivelParaEmpresa = (alias: string, empresaId: number, clientCol = "client_id"): SQL => sql`(
  (${sql.raw(alias)}.origem = 'clinica' AND ${sql.raw(alias)}.empresa_id = ${empresaId})
  OR EXISTS (SELECT 1 FROM cofre_liberacao l WHERE l.client_id = ${sql.raw(alias + "." + clientCol)} AND l.empresa_id = ${empresaId}
             AND l.area = ${sql.raw(alias)}.area AND l.natureza = ${sql.raw(alias)}.natureza AND l.liberado))`;
