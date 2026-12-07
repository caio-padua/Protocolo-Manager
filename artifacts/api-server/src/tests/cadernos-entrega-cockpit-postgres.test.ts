import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { createTableFromSchema } from "./helpers/schema-ddl";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const state = vi.hoisted(() => ({
  database: null as any,
  emailSuccess: true,
  configured: true,
  envelope: vi.fn(async () => ({
    envelopeId: `synthetic-${crypto.randomUUID()}`,
    linksAssinatura: [{ email: "cliente@example.test", url: "https://assinatura.example.test/synthetic" }],
    rawProvider: {},
  })),
}));
vi.mock("@workspace/db", async importOriginal => ({
  ...await importOriginal<typeof import("@workspace/db")>(),
  db: new Proxy({}, { get: (_target, key) => {
    const value = state.database?.[key];
    return typeof value === "function" ? value.bind(state.database) : value;
  } }),
}));
// Somente fronteiras externas são simuladas; banco, emissão, serviço de
// assinatura, autenticação e seleção da clínica continuam sendo os reais.
vi.mock("../middleware/moduleGuard", () => ({
  moduleGuard: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("../lib/pdf-signer", () => ({
  generateProtocolDocumentPdf: vi.fn(async () => ({ pdfBytes: Buffer.from("%PDF-synthetic") })),
  generatePhysicalRASPdf: vi.fn(async () => Buffer.from("%PDF-synthetic-ras")),
  getCertInfo: vi.fn(() => null),
}));
vi.mock("../lib/prescription-signing", () => ({
  resolveProtocolDoctor: vi.fn(async () => ({
    professional: { id: 1, name: "Médico Sintético", crm: "TESTE", uf: "SP" },
  })),
  withLoggedDoctorCertificate: (_req: unknown, _id: unknown, generate: () => unknown) => generate(),
}));
vi.mock("../lib/clinical-document-archive", () => ({
  archiveClinicalDocument: vi.fn(async () => 1),
  finalizeArchivedClinicalDocument: vi.fn(async () => undefined),
}));
vi.mock("../lib/google-drive", () => ({
  isDriveConnected: vi.fn(async () => false),
  ensureClientFolderStructure: vi.fn(),
  uploadFileToDrive: vi.fn(),
  shareWithClient: vi.fn(),
  formatPhysicalRASFileName: vi.fn(),
}));
vi.mock("../lib/email-service", () => ({
  sendProtocolEmail: vi.fn(async () => ({
    success: state.emailSuccess, error: state.emailSuccess ? undefined : "synthetic-email-failure",
  })),
  sendProtocolOnboardingEmail: vi.fn(),
  sendCartaTratamentoEmail: vi.fn(),
}));
vi.mock("../lib/google-gmail", () => ({
  isGmailConnected: vi.fn(async () => true),
  sendGmailMessage: vi.fn(),
}));
vi.mock("../lib/slack-reporter", () => ({
  postSlackAlert: vi.fn(async () => undefined),
  postSlackReport: vi.fn(),
}));
vi.mock("../lib/ras-fap-alert", () => ({ notifySlackRasFapFailure: vi.fn() }));
vi.mock("../lib/secure-settings", () => ({ getSecret: vi.fn(async () => null) }));
vi.mock("../lib/assinatura/htmlParaPdf", () => ({
  htmlParaPdfBase64: vi.fn(async () => Buffer.from("%PDF-synthetic-caderno").toString("base64")),
}));
vi.mock("../lib/assinatura/adapters", () => ({
  getAdapter: () => ({
    isConfigured: () => state.configured,
    createDocumentEnvelope: state.envelope,
  }),
}));

import * as schema from "@workspace/db";
import protocolsRouter from "../routes/protocols";
import assinaturasRouter from "../routes/assinaturas";
import { tenantContextMiddleware } from "../middleware/tenantContext";
import { createCollaboratorToken } from "../lib/collaborator-auth";
import { eq } from "drizzle-orm";

let pg: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as any;
  next();
});
app.use(tenantContextMiddleware);
app.use("/api", protocolsRouter, assinaturasRouter);

const token = (id = 1) => `Bearer ${createCollaboratorToken({
  professionalId: id, role: "executor", credentialVersion: 0,
})}`;
const list = (clientId: number, doctorId = 1) =>
  request(app).get(`/api/assinaturas/solicitacoes-entrega?pacienteId=${clientId}`)
    .set("Authorization", token(doctorId));
const emit = (id: number) =>
  request(app).post(`/api/protocols/${id}/emit-document`).set("Authorization", token()).send({});

beforeAll(async () => {
  pg = await startIsolatedPostgres();
  state.database = drizzle(pg.pool);
  const tables = [
    schema.empresasTable, schema.locationsTable, schema.professionalsTable,
    schema.professionalEmpresasTable, schema.locationProfessionalsTable,
    schema.clientsTable, schema.protocolsTable, schema.protocolItemsTable,
    schema.substancesTable, schema.sessionsTable, schema.substanceApplicationsTable,
    schema.paymentsTable, schema.protocolEmissoesTable,
    schema.assinaturaTemplatesTable, schema.assinaturaSolicitacoesTable,
    schema.assinaturaSignatariosTable, schema.assinaturaNotificacoesTable,
    schema.assinaturaTogglesAdminTable,
  ];
  for (const table of tables) await pg.pool.query(createTableFromSchema(table));
  await pg.pool.query(`
    CREATE UNIQUE INDEX ON assinatura_notificacoes (solicitacao_id, canal, momento);
    CREATE UNIQUE INDEX ON assinatura_solicitacoes (zapsign_external_id) WHERE zapsign_external_id IS NOT NULL;
    ALTER TABLE empresas ADD COLUMN IF NOT EXISTS telegram_bot_username text;
    ALTER TABLE empresas ADD COLUMN IF NOT EXISTS area_url text;
  `);
  await state.database.insert(schema.empresasTable).values([
    { id: 5, nome: "Clínica Sintética A" }, { id: 6, nome: "Clínica Sintética B" },
  ]);
  await state.database.insert(schema.locationsTable).values({
    id: 8, name: "Local Sintético", empresaId: 5, active: "true",
  });
  await state.database.insert(schema.professionalsTable).values([
    { id: 1, name: "Médico Sintético A", empresaId: 5, role: "executor", category: "medico", active: true },
    { id: 2, name: "Médico Sintético B", empresaId: 6, role: "executor", category: "medico", active: true },
  ]);
  await state.database.insert(schema.locationProfessionalsTable).values({ locationId: 8, professionalId: 1 });
  await state.database.insert(schema.clientsTable).values([
    { id: 10, name: "Cliente Sintético A", empresaId: 5, locationId: 8, email: "cliente@example.test", phone: "11900000000" },
    { id: 11, name: "Cliente Sintético B", empresaId: 5, locationId: 8, email: "outro@example.test" },
    { id: 20, name: "Cliente Outra Clínica", empresaId: 6, email: "outra@example.test" },
  ]);
  await state.database.insert(schema.protocolsTable).values([100, 101, 102].map(id => ({
    id, clientId: 10, empresaId: 5, professionalId: 1, title: `Protocolo Sintético ${id}`,
    startDate: "2026-12-07", status: "active", unit: "Clínica Sintética A", serviceType: "iv",
  })));
  await state.database.insert(schema.substancesTable).values({
    id: 1, name: "Substância Sintética", category: "Teste", color: "#c2a05a",
    unit: "mg", procedureType: "iv", viaUso: "IV",
  });
  await state.database.insert(schema.protocolItemsTable).values([100, 101, 102].map(protocolId => ({
    protocolId, substanceId: 1, dose: "1 mg", totalSessions: 1, intervalDays: 7, startDate: "2026-12-07",
  })));
  await state.database.insert(schema.assinaturaTemplatesTable).values(
    ["CGLO", "TCLE", "RAS-JUR", "CEND"].map(codigo => ({
      codigo, titulo: `Caderno ${codigo}`, tipoDoc: "TERMO", corpoHtml: "<p>{{NOME}}</p>", ativo: true,
    })),
  );
}, 120_000);

afterAll(async () => { await pg?.stop(); });

describe("protocolo persistido → cadernos da entrega → lista do Cockpit", () => {
  it("emite, persiste ENVIADO e retorna título/data pelo endpoint real", async () => {
    const before = await list(10);
    expect(before.status).toBe(200);
    expect(before.body.cadernos).toEqual([]);
    const inicio = Date.now();
    const result = await emit(100);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body.emailSent).toBe(true);
    expect(result.body.rasFapGenerated).toBe(true);
    const response = await list(10);
    expect(response.status).toBe(200);
    expect(response.body.cadernos.length).toBeGreaterThanOrEqual(3);
    const stored = await state.database.select().from(schema.assinaturaSolicitacoesTable)
      .where(eq(schema.assinaturaSolicitacoesTable.pacienteId, 10));
    expect(response.body.cadernos).toHaveLength(stored.length);
    for (const item of response.body.cadernos) {
      expect(item.escopo).toBe("RAS_FAP_ENTREGA:100");
      expect(item.titulo).toMatch(/^Caderno /);
      expect(item.status).toBe("ENVIADO");
      expect(Date.parse(item.enviadoEm)).toBeGreaterThanOrEqual(inicio);
      expect(Date.parse(item.enviadoEm)).toBeLessThanOrEqual(Date.now());
      expect(stored.find((row: any) => row.id === item.id)?.enviadoEm.toISOString()).toBe(item.enviadoEm);
    }
    expect(state.envelope).toHaveBeenCalledTimes(stored.length);
    // Contrato obtido da emissão real sobre o banco descartável, consumido
    // pelo teste visual. Não é evidência de entrega a um provedor externo.
    const output = resolve(import.meta.dirname, "../../../../generated-artifacts/cadernos-entrega");
    await mkdir(output, { recursive: true });
    await writeFile(`${output}/emitidos.json`, JSON.stringify(response.body));
  });

  it("não mistura outro cliente nem registros de outra clínica", async () => {
    expect((await list(11)).body.cadernos).toEqual([]);
    expect((await list(20)).status).toBe(404);
    expect((await list(10, 2)).status).toBe(404);
    // Registro legado incoerente com mesmo paciente mas outra empresa.
    await state.database.insert(schema.assinaturaSolicitacoesTable).values({
      pacienteId: 10, empresaId: 6, tipoDoc: "TERMO", titulo: "Não pode aparecer",
      escopo: "RAS_FAP_ENTREGA:999", status: "ENVIADO",
    });
    const result = await list(10);
    expect(result.body.cadernos.some((c: any) => c.titulo === "Não pode aparecer")).toBe(false);
  });

  it("exige sessão válida e paciente válido", async () => {
    expect((await request(app).get("/api/assinaturas/solicitacoes-entrega?pacienteId=10")).status).toBe(401);
    expect((await list(0)).status).toBe(400);
    expect((await list(9999)).status).toBe(404);
  });

  it("não fabrica cadernos enviados quando o e-mail falha", async () => {
    state.emailSuccess = false;
    const calls = state.envelope.mock.calls.length;
    const result = await emit(101);
    expect(result.status).toBe(200);
    expect(result.body.emailSent).toBe(false);
    expect(state.envelope.mock.calls).toHaveLength(calls);
    expect((await list(10)).body.cadernos.some((c: any) => c.escopo === "RAS_FAP_ENTREGA:101")).toBe(false);
    state.emailSuccess = true;
  });

  it("distingue provedor não configurado de ENVIADO", async () => {
    state.configured = false;
    const result = await emit(102);
    expect(result.status).toBe(200);
    const cadernos = (await list(10)).body.cadernos.filter((c: any) => c.escopo === "RAS_FAP_ENTREGA:102");
    expect(cadernos.length).toBeGreaterThan(0);
    expect(cadernos.every((c: any) => c.status === "SIMULADO")).toBe(true);
  });
});
