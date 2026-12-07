/**
 * ras-fap-email-isolation.test.ts
 *
 * Confirma a separação entre download do PDF físico e reenvio de e-mail no RAS FAP:
 *
 *  GET  /api/ras/physical/:protocolId
 *    → Download puro: retorna o PDF e NÃO chama sendProtocolEmail.
 *      Abrir ou baixar o PDF físico NÃO deve enviar e-mail ao paciente.
 *
 *  POST /api/ras/physical/:protocolId/reenviar-email
 *    → Entrega explícita: chama sendProtocolEmail exatamente uma vez.
 *      O botão "Reenviar RAS FAP" dispara um único e-mail, sem duplicatas.
 *
 * Esse contrato é CRÍTICO: uma regressão no GET enviaria e-mail ao paciente
 * toda vez que o CEO baixasse o PDF para conferência ou impressão.
 *
 * Também verifica estaticamente que o botão na UI (detail.tsx) usa GET
 * para download e POST para o reenvio — sem nenhum efeito colateral no GET.
 */

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { postSlackAlert } from "../lib/slack-reporter";

vi.mock("../lib/slack-reporter", () => ({
  postSlackAlert: vi.fn().mockResolvedValue(undefined),
}));

// ── Mocks ANTES de qualquer import de rota ───────────────────────────────────

vi.mock("../middleware/moduleGuard", () => ({
  moduleGuard: () => (_req: any, _res: any, next: any) => next(),
}));

// Esta suíte verifica a entrega após autorização; a recusa sem autorização
// é exercitada em protocol-drive-email-isolation.test.ts.
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: any, _res: any, next: any) => {
    req.collaborator = { professionalId: 1, role: "executor", credentialVersion: 0 };
    next();
  },
}));

vi.mock("../middleware/tenantContext", () => ({
  resolveEmpresaId: () => 5,
  tenantContextMiddleware: (_req: any, _res: any, next: any) => next(),
}));

vi.mock("@workspace/db", () => {
  const makeT = (name: string) => ({ __mockName: name });
  return {
    db: {
      select: vi.fn(),
      insert: vi.fn(),
    execute: vi.fn(),
    },
    eq:      vi.fn((col: any, val: any) => ({ col, val })),
    and:     vi.fn((...args: any[]) => args),
    inArray: vi.fn((col: any, vals: any[]) => ({ col, vals })),
    desc:    vi.fn((col: any) => ({ col, dir: "desc" })),
    rasTable:                    makeT("ras"),
    sessionsTable:               makeT("sessions"),
    substanceApplicationsTable:  makeT("substance_applications"),
    substancesTable:             makeT("substances"),
    professionalsTable:          makeT("professionals"),
    clientsTable:                makeT("clients"),
    protocolsTable:              makeT("protocols"),
    protocolItemsTable:          makeT("protocol_items"),
    locationProfessionalsTable:  makeT("location_professionals"),
    locationsTable:              makeT("locations"),
    assinaturaSolicitacoesTable: makeT("assinatura_solicitacoes"),
    assinaturaTemplatesTable:    makeT("assinatura_templates"),
    emailLogTable:               makeT("email_log"),
  };
});

vi.mock("@workspace/api-zod", () => ({
  ListRASQueryParams: { safeParse: (x: any) => ({ success: true, data: x }) },
  CreateRASBody:      { safeParse: (x: any) => ({ success: true, data: x }) },
  GetRASParams:       { safeParse: (x: any) => ({ success: true, data: x }) },
}));

vi.mock("../lib/google-drive", () => ({
  isDriveConnected:            vi.fn(),
  uploadToFolderById:          vi.fn(),
  uploadFileToDrive:           vi.fn(),
  ensureClientFolderStructure: vi.fn(),
  shareWithClient:             vi.fn(),
  formatRASFileName:           vi.fn().mockReturnValue("RAS_TEST.pdf"),
  formatPhysicalRASFileName:   vi.fn().mockReturnValue("RAS_FAP_TEST.pdf"),
}));

vi.mock("../lib/email-service", () => ({
  sendProtocolEmail:           vi.fn(),
  sendProtocolOnboardingEmail: vi.fn(),
  sendCartaTratamentoEmail:    vi.fn(),
}));

vi.mock("../lib/google-gmail", () => ({
  isGmailConnected: vi.fn(),
}));

// A identidade/certificado do médico logado é testada em prescription-signing e
// doctor-certificate-context; aqui a geração do documento é o foco.
vi.mock("../lib/prescription-signing", () => ({
  withLoggedDoctorCertificate: (_req: unknown, _clientId: unknown, fn: () => Promise<unknown>) => fn(),
  resolveProtocolDoctor: vi.fn(async (_req: unknown, _clientId: unknown, expectedProfessionalId: number | null) => ({
    professional: {
      id: expectedProfessionalId ?? 1,
      name: "Médico sintético",
      crm: "12345",
      uf: "SP",
    },
  })),
}));

vi.mock("../lib/pdf-signer", () => ({
  generateSignedRASPdf:    vi.fn(),
  generatePhysicalRASPdf: vi.fn(),
  getCertInfo:             vi.fn(),
}));

vi.mock("../lib/ras-fap-alert", () => ({
  notifySlackRasFapFailure: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/cadernos-resolver", () => ({
  resolverCodigosCadernos: vi.fn().mockReturnValue({ codigos: new Set() }),
}));

vi.mock("../lib/assinatura/service", () => ({
  enviarAssinatura: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/messaging/index.js", () => ({
  enviarMensagemPaxter: vi.fn().mockResolvedValue(undefined),
  absoluteBaseUrl:      vi.fn().mockReturnValue("http://localhost"),
}));

// ── Imports APÓS os mocks ────────────────────────────────────────────────────

import express from "express";
import request from "supertest";
import { db } from "@workspace/db";
import * as driveLib  from "../lib/google-drive";
import * as emailSvc  from "../lib/email-service";
import * as gmailLib from "../lib/google-gmail";
import * as messaging from "../lib/messaging/index.js";
import * as pdfSigner from "../lib/pdf-signer";
import rasRouter from "../routes/ras";

// ── Fixtures ─────────────────────────────────────────────────────────────────

const FAKE_PROTOCOL = {
  id:             42,
  clientId:       7,
  empresaId:      5,
  professionalId: 1,
  nurseId: null,
  title:          "Longevidade IV",
  status:         "active",
  startDate:      "2026-08-01",
  endDate:        null,
  totalSessions:  4,
  completedSessions: 0,
  totalValue:     5000,
  unit:           "Clínica sintética",
  serviceType:    "iv",
  notes:          null,
  createdAt:      new Date("2026-08-01T12:00:00Z"),
  updatedAt:      new Date("2026-08-01T12:00:00Z"),
};

const FAKE_CLIENT = {
  id:        7,
  name:      "Ana Silva",
  cpf:       "12345678901",
  email:     "ana@example.com",
  phone:     "11999990000",
  birthDate: "1990-05-15",
  empresaId: 5,
  locationId: 31,
  status:    "active",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
};
const FAKE_PROFESSIONAL = {
  id: 1, name: "Médico sintético", cpf: "12345678900", active: true,
  professionalType: "medico", category: "medico", specialty: "Cardiologia",
};
const FAKE_LOCATION = { id: 31, name: "Clínica sintética", active: "true", empresaId: 5 };

const FAKE_PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46]); // "%PDF"
let clinicMembershipAllowed = true;
let lastRasInsertValues: Record<string, unknown> | null = null;
let rasCatalogRows: Array<Record<string, unknown>> = [];
const FAKE_RAS = {
  id: 99,
  sessionId: 77,
  protocolId: 42,
  clientId: 7,
  clientName: FAKE_CLIENT.name,
  clientCpf: FAKE_CLIENT.cpf,
  professionalName: FAKE_PROFESSIONAL.name,
  professionalCrm: "CRM/SP 12345",
  unit: FAKE_LOCATION.name,
  serviceDate: "2026-11-02",
  serviceType: "clinic",
  substances: [] as Array<Record<string, unknown>>,
  observations: null,
  empresaId: 5,
  createdAt: new Date("2026-11-02T12:00:00Z"),
};
const FAKE_SESSION = {
  id: 77,
  clientId: 7,
  protocolId: 42,
  professionalId: 1,
  scheduledDate: "2026-11-02",
  serviceType: "clinic",
  unit: FAKE_LOCATION.name,
};

// ── Thenable-chain mock para drizzle ─────────────────────────────────────────

class DbChain {
  constructor(private rows: any[]) {}

  then(onFulfilled: (v: any[]) => any, onRejected?: (r: any) => any) {
    return Promise.resolve(this.rows).then(onFulfilled, onRejected);
  }

  from(table: any): DbChain {
    const name: string = table?.__mockName ?? "";
    switch (name) {
      case "protocols":             return new DbChain([FAKE_PROTOCOL]);
      case "ras":                   return new DbChain([FAKE_RAS]);
      case "clients":               return new DbChain([FAKE_CLIENT]);
      case "professionals":         return new DbChain([FAKE_PROFESSIONAL]);
      case "locations":             return new DbChain([FAKE_LOCATION]);
      case "location_professionals":return new DbChain(clinicMembershipAllowed ? [{ id: 1 }] : []);
      case "protocol_items":        return new DbChain([]);
      case "substances":            return new DbChain(rasCatalogRows);
      case "sessions":              return new DbChain([FAKE_SESSION]);
      case "substance_applications":return new DbChain([]);
      case "email_log":             return new DbChain([]);
      default:                      return new DbChain([]);
    }
  }

  where(..._a: any[]): DbChain     { return this; }
  innerJoin(..._a: any[]): DbChain { return this; }
  orderBy(..._a: any[]): DbChain   { return this; }
  limit(..._a: any[]): DbChain     { return this; }
  select(..._a: any[]): DbChain    { return this; }
}

// ── App Express de teste ──────────────────────────────────────────────────────

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantContext = {
      empresaId: 5,
      isPlatformOwner: false,
      perfilPlataforma: "recepcionista",
      authenticated: true,
      professionalId: 1,
    };
    req.log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as any;
    next();
  });
  app.use("/api", rasRouter);
  return app;
}

// ── Configuração base dos mocks ───────────────────────────────────────────────

function setupMocks() {
  clinicMembershipAllowed = true;
  lastRasInsertValues = null;
  FAKE_RAS.substances = [];
  rasCatalogRows = [];
  vi.mocked(gmailLib.isGmailConnected).mockResolvedValue(true);
  vi.mocked(db.select).mockReturnValue(new DbChain([]) as any);
  vi.mocked(db.execute).mockResolvedValue({
    rows: [{ drive_clientes_folder_id: "company-clients-root-5" }],
  } as any);
  vi.mocked(db.insert).mockImplementation(() => ({
    values: (values: Record<string, unknown>) => {
      lastRasInsertValues = values;
      return { returning: async () => [{ ...FAKE_RAS, ...values, createdAt: new Date("2026-11-02T12:00:00Z") }] };
    },
  } as any));
  vi.mocked(pdfSigner.generatePhysicalRASPdf).mockResolvedValue(FAKE_PDF_BYTES as any);
  vi.mocked(pdfSigner.generateSignedRASPdf).mockResolvedValue({ pdfBytes: FAKE_PDF_BYTES } as any);
  vi.mocked(driveLib.isDriveConnected).mockResolvedValue(false);
  vi.mocked(driveLib.ensureClientFolderStructure).mockResolvedValue({
    clientFolderId: "f1",
    subfolders: { PROTOCOLOS: "pf1", EXAMES: "ef1", "FOTO PERFIL": "ff1" },
  } as any);
  vi.mocked(driveLib.uploadFileToDrive).mockResolvedValue({ fileId: "x2", webViewLink: "http://drive/x2" } as any);
  vi.mocked(emailSvc.sendProtocolEmail).mockResolvedValue({
    success: true, messageId: "msg-1",
  } as any);
  vi.mocked(messaging.enviarMensagemPaxter).mockResolvedValue({
    resultados: [{ sent: true, mock: true }],
  } as any);
}

// ════════════════════════════════════════════════════════════════════════════
// Bloco 1 — GET /api/ras/physical/:protocolId — download puro, sem e-mail
// ════════════════════════════════════════════════════════════════════════════

describe("GET /api/ras/physical/:protocolId — download puro (sem e-mail)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMocks();
  });

  it("NÃO chama sendProtocolEmail — baixar o PDF não dispara e-mail ao paciente", async () => {
    await request(buildApp()).get("/api/ras/physical/42")
      .set("Authorization", "Bearer test-collaborator");

    // Aguarda qualquer IIFE residual que pudesse rodar em background
    await new Promise(r => setTimeout(r, 300));

    expect(vi.mocked(emailSvc.sendProtocolEmail)).not.toHaveBeenCalled();
  });

  it("NÃO chama sendProtocolOnboardingEmail — nenhum e-mail de qualquer tipo", async () => {
    await request(buildApp()).get("/api/ras/physical/42")
      .set("Authorization", "Bearer test-collaborator");
    await new Promise(r => setTimeout(r, 300));

    expect(vi.mocked(emailSvc.sendProtocolOnboardingEmail)).not.toHaveBeenCalled();
  });

  it("retorna 404 quando o protocolo não existe — sem side effects de e-mail", async () => {
    // Protocolo não encontrado → chain retorna []
    vi.mocked(db.select).mockReturnValue(
      new Proxy(new DbChain([]) as any, {
        get(target: any, prop: string) {
          if (prop === "from") {
            return (table: any) => {
              const name: string = table?.__mockName ?? "";
              if (name === "protocols") return new DbChain([]);
              return (target.from as Function).call(target, table);
            };
          }
          return (target as any)[prop];
        },
      }),
    );

    const res = await request(buildApp()).get("/api/ras/physical/42")
      .set("Authorization", "Bearer test-collaborator");
    expect(res.status).toBe(404);

    await new Promise(r => setTimeout(r, 300));
    expect(vi.mocked(emailSvc.sendProtocolEmail)).not.toHaveBeenCalled();
  });
});

describe("RAS clínico — identidade e vínculo antes de ler ou produzir documentos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMocks();
  });

  it("lista somente RAS do cliente ao qual o profissional está vinculado", async () => {
    const response = await request(buildApp())
      .get("/api/ras")
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].id).toBe(FAKE_RAS.id);
  });

  it("oculta RAS de cliente sem vínculo clínico", async () => {
    clinicMembershipAllowed = false;
    const response = await request(buildApp())
      .get("/api/ras")
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it("permite ler o RAS individual após validar o vínculo", async () => {
    const response = await request(buildApp())
      .get(`/api/ras/${FAKE_RAS.id}`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(FAKE_RAS.id);
  });

  it("remove volume da leitura e do PDF sem modificar os dados armazenados", async () => {
    const originalSubstances = [
      {
        substanceName: "Coenzima Q10 100 MG / 2 ML",
        dose: "100 MG / 2 ML",
        route: "IM",
        sessionNumber: 1,
        totalSessions: 4,
        lot: null,
        validity: null,
        appliedAt: null,
        status: "pending",
      },
      {
        substanceName: "ADEK 2 ML",
        dose: "A 25.000 UI + D3 100.000 UI + E 200 UI + K2 1.300 MCG / 2 ML",
        route: "IM",
        sessionNumber: 1,
        totalSessions: 4,
        lot: null,
        validity: null,
        appliedAt: null,
        status: "pending",
      },
    ];
    FAKE_RAS.substances = originalSubstances;
    rasCatalogRows = [
      {
        name: "Coenzima Q10 100 MG / 2 ML",
        description: "Apresentação em ampola de 2 mL",
        mainFunction: "Informação de cadastro sem volume",
      },
      {
        name: "ADEK 2 ML",
        description: "Composição em 2 mL",
        mainFunction: "Revisar a dose antes de exibir",
      },
    ];

    const response = await request(buildApp())
      .get(`/api/ras/${FAKE_RAS.id}`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(200);
    expect(response.body.substances).toMatchObject([
      { substanceName: "Coenzima Q10", dose: "100 mg" },
      { substanceName: "ADEK", dose: "" },
    ]);
    expect(JSON.stringify(response.body)).not.toMatch(/2\s*ml/i);
    expect(originalSubstances[0].dose).toBe("100 MG / 2 ML");
    expect(originalSubstances[1].dose).toContain("/ 2 ML");

    const pdfResponse = await request(buildApp())
      .get(`/api/ras/${FAKE_RAS.id}/pdf`)
      .set("Authorization", "Bearer test-collaborator");
    expect(pdfResponse.status).toBe(200);
    const pdfInput = vi.mocked(pdfSigner.generateSignedRASPdf).mock.calls[0]?.[0] as any;
    expect(pdfInput.substances).toMatchObject([
      { substanceName: "Coenzima Q10", dose: "100 mg", description: undefined },
      { substanceName: "ADEK", dose: "", description: undefined },
    ]);
    expect(JSON.stringify(pdfInput.substances)).not.toMatch(/2\s*ml/i);
    expect(originalSubstances[0].dose).toBe("100 MG / 2 ML");
    expect(originalSubstances[1].dose).toContain("/ 2 ML");
  });

  it("permite consultar o histórico de envios após validar o vínculo", async () => {
    const response = await request(buildApp())
      .get("/api/ras/physical/42/email-logs");

    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([]);
  });

  it("nega leitura individual sem vínculo e não revela se o registro existe", async () => {
    clinicMembershipAllowed = false;
    const response = await request(buildApp())
      .get(`/api/ras/${FAKE_RAS.id}`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Registro não encontrado");
  });

  it("gera PDF somente depois de validar vínculo e não envia mensagem", async () => {
    const response = await request(buildApp())
      .get(`/api/ras/${FAKE_RAS.id}/pdf`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(200);
    expect(vi.mocked(pdfSigner.generateSignedRASPdf)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(emailSvc.sendProtocolEmail)).not.toHaveBeenCalled();
    expect(vi.mocked(messaging.enviarMensagemPaxter)).not.toHaveBeenCalled();
  });

  it("nega PDF sem vínculo antes de gerar ou compartilhar o arquivo", async () => {
    clinicMembershipAllowed = false;
    const response = await request(buildApp())
      .get(`/api/ras/${FAKE_RAS.id}/pdf`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(404);
    expect(vi.mocked(pdfSigner.generateSignedRASPdf)).not.toHaveBeenCalled();
    expect(vi.mocked(driveLib.uploadFileToDrive)).not.toHaveBeenCalled();
    expect(vi.mocked(driveLib.shareWithClient)).not.toHaveBeenCalled();
  });

  it("cria o RAS a partir de sessão autorizada da clínica", async () => {
    const response = await request(buildApp())
      .post("/api/ras")
      .set("Authorization", "Bearer test-collaborator")
      .send({ sessionId: FAKE_SESSION.id, observations: "Observação sintética" });

    expect(response.status).toBe(201);
    expect(response.body.clientId).toBe(FAKE_CLIENT.id);
    expect(vi.mocked(db.insert)).toHaveBeenCalledTimes(1);
    expect(lastRasInsertValues).toEqual(expect.objectContaining({
      professionalName: FAKE_PROFESSIONAL.name,
      unit: FAKE_LOCATION.name,
      empresaId: 5,
    }));
  });

  it("nega criação de RAS sem vínculo e não grava registro", async () => {
    clinicMembershipAllowed = false;
    const response = await request(buildApp())
      .post("/api/ras")
      .set("Authorization", "Bearer test-collaborator")
      .send({ sessionId: FAKE_SESSION.id });

    expect(response.status).toBe(404);
    expect(vi.mocked(db.insert)).not.toHaveBeenCalled();
  });

  it("envia ao Drive somente após validar vínculo clínico", async () => {
    vi.mocked(driveLib.isDriveConnected).mockResolvedValue(true);
    const response = await request(buildApp())
      .post(`/api/ras/${FAKE_RAS.id}/upload-drive`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(200);
    expect(vi.mocked(driveLib.uploadFileToDrive)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(driveLib.ensureClientFolderStructure)).toHaveBeenCalledWith(
      FAKE_CLIENT.name,
      FAKE_CLIENT.cpf,
      "company-clients-root-5",
    );
  });

  it("não usa a raiz global do Drive quando a empresa não tem pasta própria", async () => {
    vi.mocked(driveLib.isDriveConnected).mockResolvedValue(true);
    vi.mocked(db.execute).mockResolvedValue({ rows: [] } as any);
    const response = await request(buildApp())
      .post(`/api/ras/${FAKE_RAS.id}/upload-drive`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(409);
    expect(response.body.error).toContain("pasta de clientes configurada");
    expect(vi.mocked(driveLib.ensureClientFolderStructure)).not.toHaveBeenCalled();
    expect(vi.mocked(driveLib.uploadFileToDrive)).not.toHaveBeenCalled();
  });

  it("nega upload ao Drive sem vínculo antes de chamar integração externa", async () => {
    clinicMembershipAllowed = false;
    const response = await request(buildApp())
      .post(`/api/ras/${FAKE_RAS.id}/upload-drive`)
      .set("Authorization", "Bearer test-collaborator");

    expect(response.status).toBe(404);
    expect(vi.mocked(driveLib.isDriveConnected)).not.toHaveBeenCalled();
    expect(vi.mocked(driveLib.uploadFileToDrive)).not.toHaveBeenCalled();
  });
});

// ════════════════════════════════════════════════════════════════════════════
// Bloco 2 — POST /api/ras/physical/:protocolId/reenviar-email
//           chama sendProtocolEmail exatamente uma vez
// ════════════════════════════════════════════════════════════════════════════

describe("POST /api/ras/physical/:protocolId/reenviar-email — chama e-mail exatamente uma vez", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["recusa do serviço", false, 502],
    ["exceção no envio", true, 500],
  ] as const)("preserva PADAXOR_SLACK_CHANNEL_ID no alerta por %s", async (_label, throws, status) => {
    const channel = "C_TEST_RAS_RESEND_CHANNEL";
    const error = "SMTP connection refused";
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", channel);
    if (throws) {
      vi.mocked(emailSvc.sendProtocolEmail).mockRejectedValueOnce(new Error(error));
    } else {
      vi.mocked(emailSvc.sendProtocolEmail).mockResolvedValueOnce({ success: false, error });
    }

    const response = await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email")
      .send({});

    expect(response.status).toBe(status);
    expect(emailSvc.sendProtocolEmail).toHaveBeenCalledTimes(1);
    expect(pdfSigner.generatePhysicalRASPdf).toHaveBeenCalledTimes(1);
    expect(postSlackAlert).toHaveBeenCalledExactlyOnceWith(channel, expect.stringContaining(error));
    const text = vi.mocked(postSlackAlert).mock.calls[0][1];
    expect(text).toContain(FAKE_CLIENT.name);
    expect(text).toContain(`Protocolo #${FAKE_PROTOCOL.id}`);
    expect(text).toContain(FAKE_PROTOCOL.title);
  });

  it("alerta uma vez e preserva o 502 mesmo quando a gravação do email_log falha", async () => {
    const channel = "C_TEST_RAS_RESEND_CHANNEL";
    const error = "SMTP connection refused";
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", channel);
    vi.mocked(emailSvc.sendProtocolEmail).mockResolvedValueOnce({ success: false, error });
    const valuesDoLog = vi.fn().mockRejectedValue(new Error("falha sintética ao gravar email_log"));
    vi.mocked(db.insert).mockImplementation(() => ({ values: valuesDoLog }) as any);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const response = await request(buildApp())
        .post("/api/ras/physical/42/reenviar-email").send({});

      expect(response.status).toBe(502);
      expect(response.body.error).toContain(error);
      expect(emailSvc.sendProtocolEmail).toHaveBeenCalledTimes(1);
      expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ __mockName: "email_log" }));
      expect(valuesDoLog).toHaveBeenCalledTimes(1);
      expect(valuesDoLog.mock.calls[0][0]).toMatchObject({ tipo: "ras_fap_reenviado", status: "falhou", erro: error, protocolId: FAKE_PROTOCOL.id });
      expect(postSlackAlert).toHaveBeenCalledExactlyOnceWith(channel, expect.stringContaining(error));
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("email_log do reenvio RAS FAP"), expect.any(Error));
    } finally {
      consoleError.mockRestore();
    }
  });

  it("não alerta no Slack quando o reenvio tem sucesso", async () => {
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", "C_TEST_RAS_RESEND_CHANNEL");
    const response = await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email").send({});

    expect(response.status).toBe(200);
    expect(postSlackAlert).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "   "])("usa o canal padrão se PADAXOR_SLACK_CHANNEL_ID é %j", async (channel) => {
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", channel);
    vi.mocked(emailSvc.sendProtocolEmail).mockResolvedValueOnce({ success: false, error: "SMTP refused" });
    const response = await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email").send({});

    expect(response.status).toBe(502);
    expect(postSlackAlert).toHaveBeenCalledExactlyOnceWith("C0BLW5S7GQL", expect.stringContaining("SMTP refused"));
    expect(vi.mocked(postSlackAlert).mock.calls[0][1]).toContain(FAKE_CLIENT.name);
  });

  it("preserva o 502 de e-mail quando o alerta Slack rejeita", async () => {
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", "C_TEST_RAS_RESEND_CHANNEL");
    vi.mocked(emailSvc.sendProtocolEmail).mockResolvedValueOnce({ success: false, error: "Quota exceeded" });
    vi.mocked(postSlackAlert).mockRejectedValueOnce(new Error("Slack unavailable"));

    const response = await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email").send({});

    expect(response.status).toBe(502);
    expect(response.body.error).toContain("Quota exceeded");
    expect(emailSvc.sendProtocolEmail).toHaveBeenCalledTimes(1);
    expect(postSlackAlert).toHaveBeenCalledExactlyOnceWith(
      "C_TEST_RAS_RESEND_CHANNEL", expect.stringContaining("Quota exceeded"),
    );
  });

  it("chama sendProtocolEmail exatamente uma vez por acionamento", async () => {
    await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email")
      .send({});

    await new Promise(r => setTimeout(r, 300));

    expect(vi.mocked(emailSvc.sendProtocolEmail)).toHaveBeenCalledTimes(1);
  });

  it("não chama sendProtocolEmail se o protocolo não existe", async () => {
    vi.mocked(db.select).mockReturnValue(
      new Proxy(new DbChain([]) as any, {
        get(target: any, prop: string) {
          if (prop === "from") {
            return (table: any) => {
              const name: string = table?.__mockName ?? "";
              if (name === "protocols") return new DbChain([]);
              return (target.from as Function).call(target, table);
            };
          }
          return (target as any)[prop];
        },
      }),
    );

    const res = await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email")
      .send({});

    expect(res.status).toBe(404);
    await new Promise(r => setTimeout(r, 300));
    expect(vi.mocked(emailSvc.sendProtocolEmail)).not.toHaveBeenCalled();
  });

  it("não chama sendProtocolEmail se o cliente não existe", async () => {
    vi.mocked(db.select).mockReturnValue(
      new Proxy(new DbChain([]) as any, {
        get(target: any, prop: string) {
          if (prop === "from") {
            return (table: any) => {
              const name: string = table?.__mockName ?? "";
              if (name === "clients") return new DbChain([]);
              return (target.from as Function).call(target, table);
            };
          }
          return (target as any)[prop];
        },
      }),
    );

    const res = await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email")
      .send({});

    expect(res.status).toBe(404);
    await new Promise(r => setTimeout(r, 300));
    expect(vi.mocked(emailSvc.sendProtocolEmail)).not.toHaveBeenCalled();
  });

  it("não dispara segundo e-mail se o CEO clicar duas vezes seguidas (dois requests separados)", async () => {
    // Simula dois cliques consecutivos — cada request deve gerar exatamente 1 e-mail
    const app = buildApp();
    await request(app).post("/api/ras/physical/42/reenviar-email").send({});
    await request(app).post("/api/ras/physical/42/reenviar-email").send({});
    await new Promise(r => setTimeout(r, 300));

    // 2 requests → 2 chamadas, uma por request (não duplica internamente)
    expect(vi.mocked(emailSvc.sendProtocolEmail)).toHaveBeenCalledTimes(2);
  });

  it("bloqueia reenvio quando o colaborador não pertence à clínica do cliente", async () => {
    clinicMembershipAllowed = false;

    const response = await request(buildApp())
      .post("/api/ras/physical/42/reenviar-email")
      .send({});

    expect(response.status).toBe(404);
    expect(vi.mocked(emailSvc.sendProtocolEmail)).not.toHaveBeenCalled();
    expect(vi.mocked(pdfSigner.generatePhysicalRASPdf)).not.toHaveBeenCalled();
  });

  it("bloqueia o histórico de envios quando o colaborador não pertence à clínica", async () => {
    clinicMembershipAllowed = false;

    const response = await request(buildApp())
      .get("/api/ras/physical/42/email-logs");

    expect(response.status).toBe(404);
  });

  it("encerra a rota legada sem gerar PDF, enviar mensagem ou consultar vínculo", async () => {
    clinicMembershipAllowed = false;

    const response = await request(buildApp())
      .post("/api/ras-fap/entregar-protocolo")
      .send({
        clientId: FAKE_CLIENT.id,
        titulo: "Protocolo sintético",
        substancias: [{ nome: "Substância sintética", dose: "1 mg", via: "IV", sessoes: 1, frequenciaDias: 7, inicio: "2026-11-02" }],
      });

    expect(response.status).toBe(410);
    expect(vi.mocked(pdfSigner.generatePhysicalRASPdf)).not.toHaveBeenCalled();
    expect(vi.mocked(messaging.enviarMensagemPaxter)).not.toHaveBeenCalled();
  });

  it("informa que a emissão exige protocolo persistido", async () => {
    const response = await request(buildApp())
      .post("/api/ras-fap/entregar-protocolo")
      .send({
        clientId: FAKE_CLIENT.id,
        titulo: "Protocolo sintético",
        incluirCadernosJuridicos: false,
        substancias: [{ nome: "Substância sintética", dose: "1 mg", via: "IV", sessoes: 1, frequenciaDias: 7, inicio: "2026-11-02" }],
      });

    expect(response.status).toBe(410);
    expect(response.body.code).toBe("rota_legada_desativada");
    expect(vi.mocked(pdfSigner.generatePhysicalRASPdf)).not.toHaveBeenCalled();
    expect(vi.mocked(messaging.enviarMensagemPaxter)).not.toHaveBeenCalled();
  });
});

// ════════════════════════════════════════════════════════════════════════════
// Bloco 3 — Verificação estática do componente React (detail.tsx)
//
// Confirma que o botão "RAS FAP (Imprimir)" usa GET (sem efeito colateral)
// e o botão "Reenviar RAS FAP" usa POST — separação garantida na camada de UI.
// ════════════════════════════════════════════════════════════════════════════

import fs from "fs";
import path from "path";

describe("Botões de RAS FAP — separação GET/POST na UI (detail.tsx)", () => {
  const detailSrc = fs.readFileSync(
    path.resolve(__dirname, "../../../../artifacts/padcom/src/pages/protocols/detail.tsx"),
    "utf8",
  );

  it("o botão 'RAS FAP (Imprimir)' usa fetch sem method — implica GET puro", () => {
    // O fetch para ras/physical/:id não especifica method → GET por padrão
    const printFetch = detailSrc.match(
      /fetch\([^)]*ras\/physical\/\${id}`[^)]*\)/s,
    );
    expect(printFetch).not.toBeNull();
    // A chamada de fetch para o botão de impressão não deve ter method: "POST"
    const fetchCall = printFetch![0];
    expect(fetchCall).not.toContain("POST");
  });

  it("o botão 'Reenviar RAS FAP' usa method: \"POST\" — entrega explícita", () => {
    // O fetch para reenviar-email especifica method: "POST"
    expect(detailSrc).toContain("reenviar-email");
    const reenvirarBlock = detailSrc.slice(
      detailSrc.indexOf("reenviar-email"),
      detailSrc.indexOf("reenviar-email") + 500,
    );
    expect(reenvirarBlock).toContain("method: \"POST\"");
  });

  it("o estado reenviarRasLoading existe — botão tem guard contra double-click", () => {
    expect(detailSrc).toContain("reenviarRasLoading");
    expect(detailSrc).toContain("setReenviarRasLoading");
  });

  it("o botão 'Reenviar RAS FAP' fica desabilitado durante o envio (disabled={reenviarRasLoading})", () => {
    expect(detailSrc).toContain("disabled={reenviarRasLoading}");
  });
});

// A identidade da clínica (empresas.nome) e a pertença da unidade têm teste próprio em clinic-unit.test.ts;
// aqui o foco é outro, então o módulo fica fixo e sem consulta ao banco simulado.
vi.mock("../lib/clinic-unit", () => ({
  comNomeDaClinica: async (m: any) => ({ ...m, clinic: { ...m.clinic, name: m.clinic.name ?? "Clínica sintética" } }),
  nomeDaClinica: async () => "Clínica sintética",
  unidadePertenceAClinica: async () => true,
  MENSAGEM_UNIDADE_FORA_DA_CLINICA: "A unidade salva no protocolo pertence a outra clínica e não corresponde à clínica vinculada ao cliente.",
}));
