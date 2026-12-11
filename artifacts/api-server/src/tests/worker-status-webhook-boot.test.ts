/**
 * worker-status-webhook-boot.test.ts
 *
 * Protege o contrato temporal de GET /worker/status no api-worker:
 *   1. Logo após o boot (antes dos 30s do primeiro ciclo do telegram-webhook-guard),
 *      responde HTTP não-5xx (200) com telegramWebhook: null.
 *   2. Após avançar o relógio controlado para disparar o primeiro ciclo sem esperar
 *      30 segundos reais, responde HTTP não-5xx (200) com os quatro campos obrigatórios:
 *      healthy, url, checkedAt e pendingUpdateCount.
 */

import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  dbExecute: vi.fn(),
  schedule: vi.fn(),
  getWebhookInfo: vi.fn(),
  sendTelegram: vi.fn(),
  slackProxy: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: { execute: mocks.dbExecute },
}));

vi.mock("../../../api-worker/node_modules/node-cron", () => ({
  default: { schedule: mocks.schedule },
}));

vi.mock("../lib/drive-watcher", () => ({
  processWatchedFolders: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/device-throttle", () => ({
  purgeExpiredVerificationCodes: vi.fn().mockResolvedValue(0),
  purgeExpiredVerifiedSessions: vi.fn().mockResolvedValue(0),
}));

vi.mock("../lib/cert-source", () => ({
  refreshCertCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/cert-expiry-alert", () => ({
  checkCertExpiryAndAlert: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/exclusividade-tarefas", () => ({
  executarUmaVezPorJanela: vi.fn(
    async (_nome: string, _janelaMs: number, fn: () => Promise<unknown>) => ({
      executou: true,
      valor: await fn(),
    })
  ),
}));

vi.mock("../lib/telegram", () => ({
  getWebhookInfo: mocks.getWebhookInfo,
  sendTelegram: mocks.sendTelegram,
}));

vi.mock("../lib/telegram-config", () => ({
  chatIdValido: () => true,
  chatAlertaOuNull: async () => null,
}));

vi.mock("@replit/connectors-sdk", () => ({
  ReplitConnectors: vi.fn(function (this: Record<string, unknown>) {
    this["proxy"] = mocks.slackProxy;
  }),
}));

interface WorkerStatusResponse {
  statusCode: number;
  body: {
    status: string;
    worker: string;
    profile: string;
    telegramWebhook: {
      healthy: boolean;
      url: string;
      checkedAt: string;
      pendingUpdateCount: number;
    } | null;
  };
}

function getWorkerStatus(port: number): Promise<WorkerStatusResponse> {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host: "127.0.0.1", port, path: "/worker/status" },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          try {
            const raw = Buffer.concat(chunks).toString("utf8");
            resolve({
              statusCode: res.statusCode ?? 0,
              body: JSON.parse(raw) as WorkerStatusResponse["body"],
            });
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on("error", reject);
  });
}

async function listenOnIsolatedPort(server: http.Server): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const addr = server.address() as AddressInfo | null;
  if (!addr || typeof addr === "string") {
    throw new Error("Porta isolada indisponível para o servidor do worker");
  }
  return addr.port;
}

async function closeServer(server: http.Server | null): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

describe("contrato temporal de /worker/status para telegramWebhook", () => {
  let server: http.Server | null = null;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.dbExecute.mockResolvedValue({ rows: [], rowCount: 0 });
    mocks.sendTelegram.mockResolvedValue({ sent: true });
    mocks.slackProxy.mockResolvedValue({
      json: vi.fn().mockResolvedValue({ ok: true }),
    });
    // Falsa apenas timers para controlar o atraso de 30s sem bloquear I/O HTTP em loopback.
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
  });

  afterEach(async () => {
    vi.clearAllTimers();
    vi.useRealTimers();
    await closeServer(server);
    server = null;
  });

  it("retorna telegramWebhook: null logo após o boot e popula os quatro campos obrigatórios após o primeiro ciclo (webhook saudável)", async () => {
    const webhookUrl = "https://padaxor.example.com/api/telegram/webhook";
    mocks.getWebhookInfo.mockResolvedValue({
      url: webhookUrl,
      hasCustomCertificate: false,
      pendingUpdateCount: 2,
    });

    const { createWorkerStatusServer } = await import("../../../api-worker/src/index");
    const { startWorkerJobs } = await import("../../../api-worker/src/worker");
    const { _resetGuardStateForTesting } = await import("../lib/telegram-webhook-guard");
    _resetGuardStateForTesting();

    server = createWorkerStatusServer("full");
    const port = await listenOnIsolatedPort(server);

    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    startWorkerJobs(logger as never, "full", { schedule: mocks.schedule } as never);
    await vi.dynamicImportSettled();

    // Logo após o boot: ainda antes do ciclo inicial de 30s.
    const initial = await getWorkerStatus(port);
    expect(initial.statusCode).toBeLessThan(500);
    expect(initial.statusCode).toBe(200);
    expect(initial.body.status).toBe("ok");
    expect(initial.body.telegramWebhook).toBeNull();

    // 1ms antes de completar 30s o primeiro ciclo ainda não disparou.
    await vi.advanceTimersByTimeAsync(29_999);
    const beforeFirstCycle = await getWorkerStatus(port);
    expect(beforeFirstCycle.statusCode).toBeLessThan(500);
    expect(beforeFirstCycle.body.telegramWebhook).toBeNull();
    expect(mocks.getWebhookInfo).not.toHaveBeenCalled();

    // Ao completar os 30s no relógio controlado, o primeiro ciclo executa sem espera real.
    await vi.advanceTimersByTimeAsync(1);
    await vi.dynamicImportSettled();
    expect(mocks.getWebhookInfo).toHaveBeenCalledTimes(1);

    const afterFirstCycle = await getWorkerStatus(port);
    expect(afterFirstCycle.statusCode).toBeLessThan(500);
    expect(afterFirstCycle.statusCode).toBe(200);
    expect(afterFirstCycle.body.telegramWebhook).not.toBeNull();

    const webhook = afterFirstCycle.body.telegramWebhook!;
    expect(webhook).toEqual(
      expect.objectContaining({
        healthy: true,
        url: webhookUrl,
        pendingUpdateCount: 2,
        checkedAt: expect.any(String),
      })
    );
    expect(Number.isNaN(Date.parse(webhook.checkedAt))).toBe(false);
  });

  it("mantém HTTP não-5xx e expõe os quatro campos obrigatórios mesmo quando o primeiro ciclo detecta webhook inativo", async () => {
    mocks.getWebhookInfo.mockResolvedValue({
      url: "",
      hasCustomCertificate: false,
      pendingUpdateCount: 7,
    });

    const { createWorkerStatusServer } = await import("../../../api-worker/src/index");
    const { startWorkerJobs } = await import("../../../api-worker/src/worker");
    const { _resetGuardStateForTesting } = await import("../lib/telegram-webhook-guard");
    _resetGuardStateForTesting();

    server = createWorkerStatusServer("full");
    const port = await listenOnIsolatedPort(server);

    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
    startWorkerJobs(logger as never, "full", { schedule: mocks.schedule } as never);
    await vi.dynamicImportSettled();

    const initial = await getWorkerStatus(port);
    expect(initial.statusCode).toBeLessThan(500);
    expect(initial.body.telegramWebhook).toBeNull();

    await vi.advanceTimersByTimeAsync(30_000);
    await vi.dynamicImportSettled();

    const afterFirstCycle = await getWorkerStatus(port);
    expect(afterFirstCycle.statusCode).toBeLessThan(500);
    expect(afterFirstCycle.statusCode).toBe(200);
    expect(afterFirstCycle.body.telegramWebhook).toEqual(
      expect.objectContaining({
        healthy: false,
        url: "",
        pendingUpdateCount: 7,
        checkedAt: expect.any(String),
      })
    );
    expect(Number.isNaN(Date.parse(afterFirstCycle.body.telegramWebhook!.checkedAt))).toBe(false);
  });
});
