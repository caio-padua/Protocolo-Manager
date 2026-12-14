import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

let schemaReady: Promise<void> | null = null;

/**
 * Migração somente aditiva: quais identificadores (CPF e/ou e-mail) valem para entrar.
 * O padrão verdadeiro nos dois preserva o acesso de todas as contas existentes.
 */
export async function ensureLoginMetodosSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const tabela of ["professionals", "clients"]) {
        await db.execute(sql.raw(`
          ALTER TABLE ${tabela}
            ADD COLUMN IF NOT EXISTS login_por_cpf BOOLEAN NOT NULL DEFAULT TRUE,
            ADD COLUMN IF NOT EXISTS login_por_email BOOLEAN NOT NULL DEFAULT TRUE
        `));
      }
    })().catch((error: unknown) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}
