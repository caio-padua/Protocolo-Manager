/**
 * carta-email-no-email.test.ts
 *
 * Confirma que POST /api/protocols/:id/carta-email retorna HTTP 422 com
 * { sent: false, error: "Cliente sem e-mail cadastrado" } quando o paciente
 * não tem e-mail cadastrado (null, vazio ou apenas espaços), sem gerar PDF,
 * arquivar documento ou chamar Gmail/e-mail.
 */

import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("../middleware/moduleGuard", () => ({
  moduleGuard: () => (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../middleware/tenantContext", () => ({
  resolveEmpresaId: () => 5,
  tenantContextMiddleware: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: any, _res: any, next: any) => {
    req.collaborator = { professionalId: 1, role: "executor", credentialVersion: 0 };
    next();
  },
}));

vi.mock("@workspace/db", () => {
  const makeT = (name: string) => ({ __mockName: name });
  return {
    db: {
      select: vi.fn(),
      insert: vi.fn(),
      execute: vi.fn().mockResolvedValue({ rows: [] }),
    },
    eq: vi.fn((col: any, val: any) => ({ col, val })),
    and: vi.fn((...args: any[]) => args),
    inArray: vi.fn((col: any, vals: any[]) => ({ col, vals })),
    desc: vi.fn((col: any) => ({ col, dir: "desc" })),
    sql: vi.fn((...args: any[]) => args),
    protocolsTable: makeT("protocols"),
    clientsTable: makeT("clients"),
    professionalsTable: makeT("professionals"),
    sessionsTable: makeT("sessions"),
    protocolItemsTable: makeT("protocol_items"),
    substancesTable: makeT("substances"),
    substanceBlendComponentsTable: makeT("substance_blend_components"),
    substanceApplicationsTable: makeT("substance_applications"),
    paymentsTable: makeT("payments"),
    assinaturaSolicitacoesTable: makeT("assinatura_solicitacoes"),
    assinaturaTemplatesTable: makeT("assinatura_templates"),
    protocolEmissoesTable: makeT("protocol_emissoes"),
    locationProfessionalsTable: makeT("location_professionals"),
    locationsTable: makeT("locations"),
    empresasTable: makeT("empresas"),
    pool: { query: vi.fn().mockResolvedValue(undefined) },
  };
});

vi.mock("@workspace/api-zod", () => ({
  ListProtocolsQueryParams: { safeParse: (x: any) => ({ success: true, data: x }) },
  CreateProtocolBody: { safeParse: (x: any) => ({ success: true, data: x }) },
  GetProtocolParams: { safeParse: (x: any) => ({ success: true, data: x }) },
  UpdateProtocolParams: { safeParse: (x: any) => ({ success: true, data: x }) },
  UpdateProtocolBody: { safeParse: (x: any) => ({ success: true, data: x }) },
  ValidateProtocolParams: { safeParse: (x: any) => ({ success: true, data: x }) },
  ValidateProtocolQueryParams: { safeParse: (x: any) => ({ success: true, data: x }) },
  GenerateProtocolICSParams: { safeParse: (x: any) => ({ success: true, data: x }) },
}));

vi.mock("../lib/google-drive", () => ({
  isDriveConnected: vi.fn().mockResolvedValue(false),
  uploadToFolderById: vi.fn(),
  uploadFileToDrive: vi.fn(),
  ensureClientFolderStructure: vi.fn(),
  shareWithClient: vi.fn(),
  formatPhysicalRASFileName: vi.fn().mockReturnValue("RAS_FAP_TEST.pdf"),
}));

vi.mock("../lib/email-service", () => ({
  sendProtocolEmail: vi.fn(),
  sendProtocolOnboardingEmail: vi.fn(),
  sendCartaTratamentoEmail: vi.fn(),
}));

vi.mock("../lib/google-gmail", () => ({
  isGmailConnected: vi.fn().mockResolvedValue(true),
}));

vi.mock("../lib/pdf-carta-tratamento", () => ({
  generateProtocolLetterPdf: vi.fn(),
  buildCartaTratamentoDto: vi.fn(),
}));

vi.mock("../lib/clinical-document-archive", () => ({
  archiveClinicalDocument: vi.fn(),
  finalizeArchivedClinicalDocument: vi.fn(),
}));

vi.mock("../lib/pdf-signer", () => ({
  generateProtocolDocumentPdf: vi.fn(),
  generatePhysicalRASPdf: vi.fn(),
  getCertInfo: vi.fn(),
}));

vi.mock("../lib/slack-reporter", () => ({
  postSlackAlert: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/ras-fap-alert", () => ({
  notifySlackRasFapFailure: vi.fn().mockResolvedValue(undefined),
}));

import express from "express";
import request from "supertest";
import { db } from "@workspace/db";
import * as gmailLib from "../lib/google-gmail";
import * as cartaLib from "../lib/pdf-carta-tratamento";
import * as emailLib from "../lib/email-service";
import * as archiveLib from "../lib/clinical-document-archive";
import * as pdfSignerLib from "../lib/pdf-signer";
import protocolsRouter from "../routes/protocols";

const FAKE_PROTOCOL = {
  id: 55,
  clientId: 3,
  empresaId: 5,
  professionalId: 1,
  title: "Protocolo Teste",
  status: "active",
  startDate: "2026-09-01",
  endDate: null,
  totalSessions: 2,
  completedSessions: 0,
  totalValue: 1000,
  unit: "Instituto Pádua",
  serviceType: "iv",
  notes: null,
  createdAt: new Date("2026-09-01T12:00:00Z"),
  updatedAt: new Date("2026-09-01T12:00:00Z"),
};

const FAKE_PROFESSIONAL = {
  id: 1,
  name: "Médico Sintético",
  cpf: "12345678900",
  active: true,
  professionalType: "medico",
  category: "medico",
  specialty: "Cardiologia",
};

const FAKE_LOCATION = { id: 31, name: "Clínica Sintética", active: "true", empresaId: 5 };

function setupDb(email: string | null) {
  const rows: Record<string, any[]> = {
    protocols: [FAKE_PROTOCOL],
    clients: [
      {
        id: 3,
        name: "Paciente Sem Email",
        cpf: "99988877766",
        email,
        phone: "11988880000",
        birthDate: "1985-03-10",
        empresaId: 5,
        locationId: 31,
        status: "active",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        updatedAt: new Date("2026-01-01T00:00:00Z"),
      },
    ],
    professionals: [FAKE_PROFESSIONAL],
    locations: [FAKE_LOCATION],
    location_professionals: [{ id: 1 }],
    empresas: [{ id: 5, nome: "Instituto Pádua", ativa: true }],
  };

  function chain(data: any[]): any {
    const obj: any = {
      then: (ok: (v: any[]) => any, fail?: (r: any) => any) => Promise.resolve(data).then(ok, fail),
      from: (t: any) => chain(rows[t?.__mockName ?? ""] ?? []),
      where: (..._: any[]) => obj,
      innerJoin: (..._: any[]) => obj,
      orderBy: (..._: any[]) => obj,
      limit: (..._: any[]) => obj,
      select: (..._: any[]) => obj,
    };
    return obj;
  }

  vi.mocked(db.select).mockImplementation((() => chain([])) as any);
}

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/api", protocolsRouter);
  return app;
}

describe("POST /api/protocols/:id/carta-email — paciente sem e-mail cadastrado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([null, "", "   "])(
    "retorna HTTP 422 com erro legível quando email=%j e não tenta gerar nem enviar a carta",
    async (email) => {
      setupDb(email);

      const res = await request(buildApp())
        .post("/api/protocols/55/carta-email")
        .set("Authorization", "Bearer synthetic-token");

      expect(res.status).toBe(422);
      expect(res.body).toEqual({
        sent: false,
        error: "Cliente sem e-mail cadastrado",
      });
      expect(gmailLib.isGmailConnected).not.toHaveBeenCalled();
      expect(cartaLib.generateProtocolLetterPdf).not.toHaveBeenCalled();
      expect(archiveLib.archiveClinicalDocument).not.toHaveBeenCalled();
      expect(emailLib.sendCartaTratamentoEmail).not.toHaveBeenCalled();
    },
  );
});

describe("GET /api/protocols/carta-pdf-certcheck — diagnóstico PAdES", () => {
  it("retorna o subject do certificado sem incluir o CPF extraído separadamente", async () => {
    vi.mocked(pdfSignerLib.getCertInfo).mockReturnValue({
      subject: "CN=Dr. Caio Augusto Pádua",
      issuer: "CN=Autoridade Sintética",
      serial: "123456",
      validFrom: "2026-01-01T00:00:00.000Z",
      validTo: "2099-01-01T00:00:00.000Z",
      cpf: "123.456.789-00",
    });

    const res = await request(buildApp())
      .get("/api/protocols/carta-pdf-certcheck")
      .set("Authorization", "Bearer synthetic-token");

    expect(res.status).toBe(200);
    expect(res.body.cert).toMatchObject({
      subject: "CN=Dr. Caio Augusto Pádua",
      issuer: "CN=Autoridade Sintética",
    });
    expect(res.body.cert).not.toHaveProperty("cpf");
  });

  it.each([
    {
      failure: "Certificado digital A1 nao configurado. Suba o arquivo .pfx.",
      detail: "Nenhum certificado A1 foi localizado.",
    },
    {
      failure: "Could not open PFX certificate with any known password",
      detail: "Não foi possível abrir o certificado com a senha disponível.",
    },
  ])("retorna 503 e orientação segura para erro de certificado", async ({ failure, detail }) => {
    vi.mocked(pdfSignerLib.getCertInfo).mockImplementation(() => {
      throw new Error(failure);
    });

    const res = await request(buildApp())
      .get("/api/protocols/carta-pdf-certcheck")
      .set("Authorization", "Bearer synthetic-token");

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      ok: false,
      state: "unavailable",
      message: "Certificado não configurado ou senha incorreta.",
    });
    expect(res.body.details).toContain(detail);
    expect(res.body.details).not.toContain(failure);
  });
});
