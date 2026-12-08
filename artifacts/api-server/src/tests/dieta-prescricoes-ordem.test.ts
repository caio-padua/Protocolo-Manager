import { beforeEach, describe, expect, it, vi } from "vitest";

const { dbMock } = vi.hoisted(() => ({ dbMock: { select: vi.fn() } }));

vi.mock("@workspace/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@workspace/db")>(),
  db: dbMock,
}));
vi.mock("../lib/dieta-calc", () => ({
  calcularTdee: vi.fn(),
  calcularMacrosPorcao: vi.fn(),
  dentroDaJanela: vi.fn(),
}));
vi.mock("../lib/motor-anamnese", () => ({ computeMotor: vi.fn() }));
vi.mock("../lib/messaging", () => ({
  enviarMensagemPaxter: vi.fn(),
  absoluteBaseUrl: vi.fn(),
}));
vi.mock("../lib/whatsapp", () => ({ sendWhatsapp: vi.fn() }));
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("../middleware/tenantContext", () => ({ resolveEmpresaId: vi.fn() }));

import express from "express";
import request from "supertest";
import { dietaPrescricaoTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { protocoloIdAtivoMaisRecente } from "../../../padcom/src/pages/dieta/protocoloAtivo";
import dietaRouter from "../routes/dieta";

const respostasMaisRecentesPrimeiro = [
  {
    id: 30,
    status: "encerrada",
    protocoloId: 303,
    createdAt: new Date("2026-12-03T12:00:00Z"),
  },
  {
    id: 20,
    status: "ativa",
    protocoloId: 202,
    createdAt: new Date("2026-12-02T12:00:00Z"),
  },
  {
    id: 10,
    status: "ativa",
    protocoloId: 101,
    createdAt: new Date("2026-11-01T12:00:00Z"),
  },
];

describe("GET /api/dieta/prescricoes — ordenação do filtro de receitas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retorna primeiro a prescrição ativa mais recente e o filtro escolhe seu protocolo", async () => {
    let orderByArgument: unknown;
    dbMock.select.mockReturnValue({
      from: (table: unknown) => {
        expect(table).toBe(dietaPrescricaoTable);
        return {
          where: () => ({
            orderBy: (ordering: unknown) => {
              orderByArgument = ordering;
              return Promise.resolve(respostasMaisRecentesPrimeiro);
            },
          }),
        };
      },
    });

    const app = express().use("/api", dietaRouter);
    const response = await request(app)
      .get("/api/dieta/prescricoes?clientId=42")
      .expect(200);

    expect(orderByArgument).toEqual(desc(dietaPrescricaoTable.createdAt));
    expect(response.body.map((prescricao: { id: number }) => prescricao.id))
      .toEqual([30, 20, 10]);
    expect(protocoloIdAtivoMaisRecente(response.body)).toBe(202);
  });
});
