import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock("@workspace/db", () => ({
  db: { execute },
  clinicAvatarsTable: {},
  clientsTable: {},
}));
vi.mock("drizzle-orm", () => ({
  eq: vi.fn(),
  and: vi.fn(),
  sql: Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) =>
      strings.reduce((result, part, index) => `${result}${part}${values[index] ?? ""}`, ""),
    {
      raw: (value: string) => value,
      join: (parts: string[], separator: string) => parts.join(separator),
    },
  ),
}));
vi.mock("../lib/elevenlabs", () => ({ listarVozes: vi.fn(), gerarAudio: vi.fn(), checkElevenLabsStatus: vi.fn() }));
vi.mock("../lib/heygen", () => ({ listarAvatares: vi.fn(), gerarVideo: vi.fn(), buscarStatusVideo: vi.fn(), checkHeyGenStatus: vi.fn() }));
vi.mock("../lib/avatar-messenger", () => ({ getAudioTemp: vi.fn(), enviarVozManual: vi.fn() }));
vi.mock("../lib/avatar-metering", () => ({ resumoUsoMes: vi.fn() }));
vi.mock("../lib/avatar-envios", () => ({ buscarHistoricoAvatar: vi.fn() }));
vi.mock("../lib/messaging/engine", () => ({ enviarMensagemPaxter: vi.fn() }));
vi.mock("../lib/avatar-campanha-worker", () => ({
  criarCampanha: vi.fn(),
  buscarProgressoCampanha: vi.fn(),
  ensureCampanhaSchema: vi.fn().mockResolvedValue(undefined),
  lerAlertaCampanhaSucessoAtivo: vi.fn(),
  salvarAlertaCampanhaSucessoAtivo: vi.fn(),
  VELOCIDADE_LOTE: { lenta: 5, normal: 10, rapida: 25 },
}));
vi.mock("../lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../middleware/tenantContext.js", () => ({ requirePlatformOwner: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("./collaborator.js", () => ({ requireCollaborator: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (_req: unknown, _res: unknown, next: () => void) => next() }));

import router from "../routes/avatares";

function createApp() {
  const app = express();
  app.use((req: any, _res, next) => {
    req.tenantContext = { empresaId: 42 };
    next();
  });
  app.use(router);
  return app;
}

describe("GET /api/avatares/campanhas filtros", () => {
  beforeEach(() => {
    execute.mockReset()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ total: "0" }] });
  });

  it.each([
    ["canal Voz", "?canal=VOICE", "c.canal = VOICE"],
    ["canal Vídeo", "?canal=VIDEO", "c.canal = VIDEO"],
    ["status em andamento", "?status=em_andamento", "c.status = em_andamento"],
    ["status concluída", "?status=concluida", "c.status = concluida"],
    ["status com erros", "?status=com_erros", "item_com_erro.status = 'erro'"],
  ])("aplica %s na lista e na contagem", async (_name, query, predicate) => {
    const response = await request(createApp()).get(`/api/avatares/campanhas${query}`);

    expect(response.status).toBe(200);
    expect(execute).toHaveBeenCalledTimes(2);
    for (const [sqlQuery] of execute.mock.calls) {
      expect(sqlQuery).toContain(predicate);
      expect(sqlQuery).toContain("c.empresa_id = 42");
    }
  });

  it("combina canal e situação na mesma consulta", async () => {
    const response = await request(createApp()).get("/api/avatares/campanhas?canal=VOICE&status=com_erros");

    expect(response.status).toBe(200);
    for (const [sqlQuery] of execute.mock.calls) {
      expect(sqlQuery).toContain("c.canal = VOICE");
      expect(sqlQuery).toContain("item_com_erro.status = 'erro'");
      expect(sqlQuery).toContain("c.empresa_id = 42");
    }
  });

  it.each([
    "?canal=EMAIL",
    "?status=desconhecido",
    "?canal=VOICE&status=desconhecido",
  ])("recusa filtros inválidos (%s)", async (query) => {
    const response = await request(createApp()).get(`/api/avatares/campanhas${query}`);

    expect(response.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });
});
