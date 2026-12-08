/**
 * Confirma que o backend recusa (422) qualquer vínculo empresa-mãe via API direta,
 * inclusive apontando para empresa de profundidade 2 (neto) ou ligando um filho que já tem filhos.
 * A recusa ocorre antes de qualquer acesso ao banco.
 */
import { vi, describe, it, expect } from "vitest";

const { dbMock } = vi.hoisted(() => {
  const fail = () => { throw new Error("banco não deveria ser acessado"); };
  return { dbMock: { select: vi.fn(fail), insert: vi.fn(fail), update: vi.fn(fail), delete: vi.fn(fail), execute: vi.fn(async () => ({ rows: [] })) } };
});

vi.mock("@workspace/db", () => ({ db: dbMock }));
vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (_q: any, _r: any, n: any) => n() }));
vi.mock("../middleware/tenantContext.js", () => ({ requirePlatformOwner: (_q: any, _r: any, n: any) => n() }));
vi.mock("../lib/google-drive", () => ({ isDriveConnected: vi.fn(), uploadFileToDrive: vi.fn(), driveListChildren: vi.fn(), removeDiacritics: (s: string) => s, driveDownloadFile: vi.fn() }));
vi.mock("googleapis", () => ({ google: {} }));
vi.mock("@workspace/integrations-gemini-ai", () => ({ ai: {} }));
vi.mock("../lib/ai-central", () => ({ requireAiTenant: vi.fn(), logAiUsage: vi.fn() }));

import express from "express";
import request from "supertest";
import router from "../routes/empresas.js";

const app = express();
app.use(express.json());
app.use("/api", router);

const base = { nome: "Clínica Teste", cnae: "86.30-5/04", regimeTributario: "simples_nacional", tipo: "clinic" };

describe("trava anti-pirâmide (empresas)", () => {
  for (const campo of ["empresaMaeId", "empresa_mae_id", "parentEmpresaId", "parent_empresa_id"]) {
    it(`POST com ${campo} apontando para empresa de profundidade 2 retorna 422`, async () => {
      const res = await request(app).post("/api/empresas").send({ ...base, [campo]: 999 });
      expect(res.status).toBe(422);
    });
    it(`PUT com ${campo} (filho que já tem filhos sob empresa de profundidade 1) retorna 422`, async () => {
      const res = await request(app).put("/api/empresas/10").send({ [campo]: 20 });
      expect(res.status).toBe(422);
    });
  }
  it("nenhum acesso ao banco ocorre nas recusas", () => {
    expect(dbMock.insert).not.toHaveBeenCalled();
    expect(dbMock.update).not.toHaveBeenCalled();
  });
});
