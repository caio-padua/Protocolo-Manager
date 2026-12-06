import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  ctx: { authenticated: true, empresaId: 5, professionalId: 101, isPlatformOwner: false },
  execute: vi.fn(),
  permission: vi.fn(),
}));

vi.mock("@workspace/db", async (original) => ({
  ...await original<typeof import("@workspace/db")>(),
  db: { execute: state.execute },
}));
vi.mock("../middleware/moduleGuard", () => ({
  moduleGuard: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("../lib/clinical-access", async (original) => ({
  ...await original<typeof import("../lib/clinical-access")>(),
  clinicManagementPermission: state.permission,
  currentResponsibleDoctor: vi.fn(async () => null),
}));

import agendaRouter from "../routes/agenda";

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.tenantContext = state.ctx as typeof req.tenantContext;
  next();
});
app.use("/api", agendaRouter);

describe("montagem real da guarda de agenda", () => {
  beforeEach(() => {
    state.ctx = { authenticated: true, empresaId: 5, professionalId: 101, isPlatformOwner: false };
    state.execute.mockReset().mockResolvedValue({ rows: [] });
    state.permission.mockReset().mockResolvedValue({ allowed: true });
  });

  it.each(["/agenda/book-avulsa", "/AGENDA/BOOK-AVULSA", "/agenda/book-avulsa/"])("recusa marcação sem autenticação em %s", async (path) => {
    state.ctx.authenticated = false;
    const r = await request(app).post(`/api${path}`).send({
      resourceId: 1, clientId: 1, date: "2030-03-06", time: "09:00",
    });
    expect(r.status).toBe(401);
    expect(state.execute).not.toHaveBeenCalled();
  });

  it.each(["/agenda/settings", "/AGENDA/SETTINGS", "/agenda/settings/", "/Agenda/Settings/"])("administrador local não muda regra global em %s", async (path) => {
    const r = await request(app).put(`/api${path}`).send({ triggerPercent: 1, locationId: 88 });
    expect(r.status).toBe(403);
    expect(state.execute).not.toHaveBeenCalled();
  });

  it.each(["/AGENDA/EXCEPTIONS", "/agenda/exceptions/"])("exceção global continua restrita em %s", async (path) => {
    const r = await request(app).post(`/api${path}`).send({ locationId: 88 });
    expect(r.status).toBe(403);
    expect(state.execute).not.toHaveBeenCalled();
  });

  it.each(["/AGENDA/LIMPAR-SIMULACAO", "/agenda/limpar-simulacao/"])("limpeza continua restrita em %s", async (path) => {
    const r = await request(app).post(`/api${path}`).send({});
    expect(r.status).toBe(403);
    expect(state.execute).not.toHaveBeenCalled();
  });

  it.each([[5, 14], [14, 5]])(
    "empresa sintética %i não altera recurso da empresa %i",
    async (sessionCompany, resourceCompany) => {
      state.ctx.empresaId = sessionCompany;
      state.execute
        .mockResolvedValueOnce({ rows: [{ location_id: 88, empresa_id: resourceCompany }] })
        .mockResolvedValueOnce({ rows: [{ empresa_id: resourceCompany }] });
      const r = await request(app).put("/api/agenda/resources/90").send({ name: "Alteração negada" });
      expect(r.status).toBe(403);
      expect(state.permission).not.toHaveBeenCalled();
      expect(state.execute).toHaveBeenCalledTimes(2);
    },
  );
});
