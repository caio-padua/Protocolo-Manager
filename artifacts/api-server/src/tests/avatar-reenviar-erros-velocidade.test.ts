/**
 * Confirma que POST /api/avatares/campanha/:id/reenviar-erros herda
 * lote_por_tick (velocidade) da campanha original.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const execute = vi.hoisted(() => vi.fn());
const criarCampanha = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock("@workspace/db", () => ({
  db: { execute },
  clinicAvatarsTable: {},
  clientsTable: {},
}));
vi.mock("drizzle-orm", () => ({
  eq: vi.fn(), and: vi.fn(),
  sql: Object.assign(vi.fn(() => ""), { raw: vi.fn(() => "") }),
}));
vi.mock("../lib/elevenlabs", () => ({ listarVozes: vi.fn(), gerarAudio: vi.fn(), checkElevenLabsStatus: vi.fn() }));
vi.mock("../lib/heygen", () => ({ listarAvatares: vi.fn(), gerarVideo: vi.fn(), buscarStatusVideo: vi.fn(), checkHeyGenStatus: vi.fn() }));
vi.mock("../lib/avatar-messenger", () => ({ getAudioTemp: vi.fn(), enviarVozManual: vi.fn() }));
vi.mock("../lib/avatar-metering", () => ({ resumoUsoMes: vi.fn() }));
vi.mock("../lib/avatar-envios", () => ({ buscarHistoricoAvatar: vi.fn() }));
vi.mock("../lib/messaging/engine", () => ({ enviarMensagemPaxter: vi.fn() }));
vi.mock("../lib/avatar-campanha-worker", () => ({
  criarCampanha,
  buscarProgressoCampanha: vi.fn(),
  ensureCampanhaSchema: vi.fn().mockResolvedValue(undefined),
  VELOCIDADE_LOTE: { lenta: 5, normal: 10, rapida: 25 },
}));
vi.mock("../lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../middleware/tenantContext.js", () => ({ requirePlatformOwner: (_q: any, _s: any, n: any) => n() }));
vi.mock("./collaborator.js", () => ({ requireCollaborator: (_q: any, _s: any, n: any) => n() }));
vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (_q: any, _s: any, n: any) => n() }));

import router from "../routes/avatares";

function app() {
  const a = express();
  a.use(express.json());
  a.use((req: any, _res, next) => { req.tenantContext = { empresaId: 5 }; next(); });
  a.use(router);
  return a;
}

function mockDb(lote: unknown) {
  execute
    .mockResolvedValueOnce({ rows: [{ id: "c1", empresa_id: 5, avatar_id: 1, canal: "VOICE", texto: "t", status: "concluida", lote_por_tick: lote }] })
    .mockResolvedValueOnce({ rows: [{ cliente_id: 7, telefone: "1", email: null, nome: "A" }] });
}

describe("reenviar-erros herda velocidade", () => {
  beforeEach(() => { execute.mockReset(); criarCampanha.mockClear(); });

  it("recusa com 409 quando a campanha original ainda está em andamento", async () => {
    execute.mockResolvedValueOnce({
      rows: [{
        id: "c1",
        empresa_id: 5,
        avatar_id: 1,
        canal: "VOICE",
        texto: "t",
        status: "em_andamento",
        lote_por_tick: 10,
      }],
    });

    const r = await request(app()).post("/api/avatares/campanha/c1/reenviar-erros");

    expect(r.status).toBe(409);
    expect(r.body.status).toBe("em_andamento");
    expect(criarCampanha).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it.each([[5], [10], [25]])("herda lote_por_tick=%i", async (lote) => {
    mockDb(lote);
    const r = await request(app()).post("/api/avatares/campanha/c1/reenviar-erros");
    expect(r.status).toBe(200);
    expect(criarCampanha.mock.calls[0][0].lotePorTick).toBe(lote);
    expect(criarCampanha.mock.calls[0][0].campanhaPaiId).toBe("c1");
  });

  it.each([[null], [0], [undefined]])("cai para Normal (10) quando lote=%s", async (lote) => {
    mockDb(lote);
    const r = await request(app()).post("/api/avatares/campanha/c1/reenviar-erros");
    expect(r.status).toBe(200);
    expect(criarCampanha.mock.calls[0][0].lotePorTick).toBe(10);
  });
});
