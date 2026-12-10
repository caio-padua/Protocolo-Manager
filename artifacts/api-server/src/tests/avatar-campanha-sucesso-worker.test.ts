import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  sendMessage: vi.fn(),
  postSlackAlert: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: { execute: mocks.execute },
}));
vi.mock("drizzle-orm", () => ({
  sql: { raw: (query: string) => query },
}));
vi.mock("../lib/messaging/engine", () => ({
  enviarMensagemPaxter: mocks.sendMessage,
}));
vi.mock("../lib/slack-reporter", () => ({
  postSlackAlert: mocks.postSlackAlert,
}));
vi.mock("../lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { processarFilaCampanha } from "../lib/avatar-campanha-worker";

const campaignId = "camp-worker-success-505";
const completedAt = new Date("2026-12-10T20:00:00.000Z").toISOString();

function setupSingleSuccessfulItem() {
  mocks.execute.mockImplementation(async (query: string) => {
    if (query.includes("SELECT id, lote_por_tick")) {
      return { rows: [{ id: campaignId, lote_por_tick: 10 }] };
    }
    if (query.includes("WITH claimed AS")) {
      return {
        rows: [{
          id: 101,
          campanha_id: campaignId,
          cliente_id: 42,
          telefone: "+15555550100",
          email: null,
          nome: "Cliente Sandbox",
          tentativas: 0,
          empresa_id: 5,
          avatar_id: 7,
          canal: "VOICE",
          texto: "Mensagem de teste sem dado clínico.",
        }],
      };
    }
    if (query.includes("RETURNING id, canal, total, enviados, erros, concluido_at")) {
      return {
        rows: [{
          id: campaignId,
          canal: "VOICE",
          total: 1,
          enviados: 1,
          erros: 0,
          concluido_at: completedAt,
        }],
      };
    }
    return { rows: [] };
  });
  mocks.sendMessage.mockResolvedValue({
    algumEnviado: true,
    resultados: [{ canal: "VOICE", sent: true }],
  });
}

describe("processarFilaCampanha — alerta de conclusão com sucesso", () => {
  beforeEach(() => {
    vi.stubEnv("PADAXOR_ALERTA_CAMPANHA_SUCESSO", "true");
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", "C-SANDBOX-TEST");
    mocks.execute.mockReset();
    mocks.sendMessage.mockReset();
    mocks.postSlackAlert.mockReset().mockResolvedValue(undefined);
    setupSingleSuccessfulItem();
  });

  it("processa um item bem-sucedido e envia o alerta com campanha, canal, total e BRT", async () => {
    const result = await processarFilaCampanha();

    expect(result).toMatchObject({ processadas: 1, enviadas: 1, erros: 0 });
    expect(mocks.sendMessage).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(mocks.postSlackAlert).toHaveBeenCalledOnce());

    const [channel, text] = mocks.postSlackAlert.mock.calls[0];
    expect(channel).toBe("C-SANDBOX-TEST");
    expect(text).toContain(":white_check_mark:");
    expect(text).toContain(campaignId);
    expect(text).toContain("VOICE");
    expect(text).toContain("1 de 1");
    expect(text).toContain("10/12/2026 17:00 (BRT)");
  });

  it("processa o item, mas não envia Slack quando o toggle está desligado", async () => {
    vi.stubEnv("PADAXOR_ALERTA_CAMPANHA_SUCESSO", "false");

    const result = await processarFilaCampanha();

    expect(result).toMatchObject({ processadas: 1, enviadas: 1, erros: 0 });
    expect(mocks.sendMessage).toHaveBeenCalledOnce();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.postSlackAlert).not.toHaveBeenCalled();
  });
});
