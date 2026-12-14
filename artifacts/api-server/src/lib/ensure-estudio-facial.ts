import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

/** Boot: cria estudio_facial_arquivos se ainda nao existir (idempotente). */
export async function ensureEstudioFacialTable(): Promise<void> {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS estudio_facial_arquivos (
      id serial PRIMARY KEY,
      client_id integer NOT NULL,
      empresa_id integer NOT NULL,
      slot text NOT NULL,
      vista text NOT NULL,
      tipo text NOT NULL,
      mime text NOT NULL,
      nome_original text NOT NULL,
      tomada_em text,
      origem text NOT NULL DEFAULT 'Importação local',
      bytes integer NOT NULL,
      sha256 text NOT NULL,
      storage_path text NOT NULL,
      profissional_id integer,
      created_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    )`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS estudio_facial_cliente_idx ON estudio_facial_arquivos (client_id, empresa_id)`);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS estudio_facial_slot_ativo_uq ON estudio_facial_arquivos (client_id, slot, vista) WHERE deleted_at IS NULL`);
}
