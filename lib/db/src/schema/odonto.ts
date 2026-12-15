import { pgTable, text, serial, timestamp, integer, jsonb } from "drizzle-orm/pg-core";

// PAXMED Odonto — espelho Drizzle da migracao scripts/migrations/20261214_odonto_motor.sql.
export const odontoExamesTable = pgTable("odonto_exames", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  clientId: integer("client_id").notNull(),
  categoria: text("categoria").notNull(),
  titulo: text("titulo").notNull(),
  nomeArquivo: text("nome_arquivo").notNull(),
  storagePath: text("storage_path").notNull().unique(),
  bytes: integer("bytes").notNull(),
  sha256: text("sha256").notNull(),
  status: text("status").notNull().default("received"),
  notas: text("notas").notNull().default(""),
  criadoPor: integer("criado_por"),
  nomeOrigem: text("nome_origem"),
  grupoImportacao: text("grupo_importacao"),
  dataExame: text("data_exame"),
  papel: text("papel"),
  perfil: text("perfil").notNull().default("odontologico"),
  subtipo: text("subtipo"),
  origem: text("origem").notNull().default("clinica"),
  conferencia: text("conferencia"),
  conferenciaDetalhe: jsonb("conferencia_detalhe"),
  consentimentoId: integer("consentimento_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const odontoResultados3dTable = pgTable("odonto_resultados_3d", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  exameId: integer("exame_id").notNull(),
  tipo: text("tipo").notNull(),
  estado: text("estado").notNull().default("pronto"),
  storagePath: text("storage_path").notNull().unique(),
  bytes: integer("bytes").notNull(),
  sha256: text("sha256").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const odontoConsumoTable = pgTable("odonto_consumo", {
  id: serial("id").primaryKey(),
  empresaId: integer("empresa_id").notNull(),
  exameId: integer("exame_id"),
  operacao: text("operacao").notNull(),
  unidades: integer("unidades").notNull(),
  chaveIdempotencia: text("chave_idempotencia").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
