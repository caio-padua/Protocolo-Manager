import { pgTable, text, serial, timestamp, integer, index } from "drizzle-orm/pg-core";

// Arquivos do Estudio Facial (HOF / Bucomaxilo) do Cockpit. Original preservado em armazenamento PRIVADO.
// Nunca se apaga: substituir/remover = preencher deleted_at. Indice unico parcial
// (client_id, slot, vista) onde deleted_at IS NULL vive no ensure de boot.
export const estudioFacialArquivosTable = pgTable("estudio_facial_arquivos", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull(),
  empresaId: integer("empresa_id").notNull(),
  // antes | depois | cenario | exame | referencia | modelo | implante
  slot: text("slot").notNull(),
  // frente | perfil_dir | perfil_esq | unica
  vista: text("vista").notNull(),
  tipo: text("tipo").notNull(), // imagem | video | modelo3d
  mime: text("mime").notNull(),
  nomeOriginal: text("nome_original").notNull(),
  tomadaEm: text("tomada_em"), // AAAA-MM-DD informado pela equipe; pode ficar vazio
  origem: text("origem").notNull().default("Importação local"),
  bytes: integer("bytes").notNull(),
  sha256: text("sha256").notNull(),
  storagePath: text("storage_path").notNull(),
  profissionalId: integer("profissional_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
}, (t) => ({
  porCliente: index("estudio_facial_cliente_idx").on(t.clientId, t.empresaId),
}));
export type EstudioFacialArquivo = typeof estudioFacialArquivosTable.$inferSelect;
