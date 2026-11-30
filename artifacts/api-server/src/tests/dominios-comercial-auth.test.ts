import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const fake = vi.hoisted(() => ({
  execute: vi.fn().mockResolvedValue({ rows: [] }),
  getSecret: vi.fn().mockResolvedValue("synthetic-webhook-secret"),
  createCustomer: vi.fn(),
  createCharge: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: { execute: fake.execute },
}));

vi.mock("../lib/secure-settings.js", () => ({
  getSecret: fake.getSecret,
}));

vi.mock("../lib/asaas.js", () => ({
  asaasCreateCustomer: fake.createCustomer,
  asaasCreateCharge: fake.createCharge,
}));

vi.mock("../routes/collaborator.js", () => ({
  requireCollaborator: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../middleware/tenantContext.js", () => ({
  requirePlatformOwner: (req: { tenantContext?: { isPlatformOwner?: boolean } }, res: {
    status: (code: number) => { json: (body: unknown) => void };
  }, next: () => void) => {
    if (!req.tenantContext?.isPlatformOwner) {
      res.status(403).json({ error: "Acesso restrito ao administrador da plataforma." });
      return;
    }
    next();
  },
}));

async function buildApp() {
  vi.resetModules();
  const { default: router } = await import("../routes/dominios-comercial");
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
    next();
  });
  app.use(router);
  await new Promise((resolve) => setImmediate(resolve));
  fake.execute.mockClear();
  return app;
}

describe("propostas comerciais de domínio", () => {
  beforeEach(() => {
    fake.execute.mockReset().mockResolvedValue({ rows: [] });
    fake.getSecret.mockReset().mockResolvedValue("synthetic-webhook-secret");
    fake.createCustomer.mockReset();
    fake.createCharge.mockReset();
  });

  it("bloqueia criação de cobrança para quem não é proprietário global", async () => {
    const app = await buildApp();
    const response = await request(app)
      .post("/dominios-comercial/propostas/1/gerar-cobranca")
      .send({});

    expect(response.status).toBe(403);
    expect(fake.createCustomer).not.toHaveBeenCalled();
    expect(fake.createCharge).not.toHaveBeenCalled();
    expect(fake.execute).not.toHaveBeenCalled();
  });

  it("recusa webhook sem token válido antes de tocar em propostas", async () => {
    const app = await buildApp();
    const response = await request(app)
      .post("/dominios-comercial/webhook-pago")
      .set("asaas-access-token", "token-incorreto")
      .send({ event: "PAYMENT_RECEIVED", payment: { externalReference: "proposta_1_adesao" } });

    expect(response.status).toBe(401);
    expect(fake.execute).not.toHaveBeenCalled();
  });

  it("falha fechado quando o segredo do webhook não está configurado", async () => {
    fake.getSecret.mockResolvedValueOnce(null);
    const app = await buildApp();
    const response = await request(app)
      .post("/dominios-comercial/webhook-pago")
      .send({ event: "PAYMENT_RECEIVED", payment: { externalReference: "proposta_1_adesao" } });

    expect(response.status).toBe(503);
    expect(fake.execute).not.toHaveBeenCalled();
  });
});
