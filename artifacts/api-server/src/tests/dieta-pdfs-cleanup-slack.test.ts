import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  select: vi.fn(),
  update: vi.fn(),
  deleteObject: vi.fn(),
  postSlack: vi.fn(),
  rows: [] as { id: number; pdfStorageKey: string | null }[],
  updatedIds: [] as number[],
}));

vi.mock("@workspace/db", () => ({
  db: { execute: mocks.execute, select: mocks.select, update: mocks.update },
  dietaPlanosEmitidosTable: {
    id: "id", pdfStorageKey: "pdf_storage_key", emitidoEm: "emitido_em",
  },
}));
vi.mock("../lib/objectStorage", () => ({
  ObjectStorageService: class { deletePrivateObject = mocks.deleteObject; },
}));
vi.mock("../lib/slack-reporter", () => ({ postSlackAlertChecked: mocks.postSlack }));

import { purgeOldDietaPdfs } from "../lib/dieta-planos-storage";

describe("alerta Slack após limpeza dos PDFs de dieta", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-07T01:15:00Z"));
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", " C-CEO-TEST ");
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.rows = [];
    mocks.updatedIds = [];
    mocks.execute.mockResolvedValue({});
    mocks.select.mockImplementation(() => ({
      from: () => ({ where: () => Promise.resolve(mocks.rows) }),
    }));
    mocks.update.mockImplementation(() => ({
      set: (value: unknown) => {
        expect(value).toEqual({ pdfStorageKey: null });
        return { where: () => {
          mocks.updatedIds.push(mocks.updatedIds.length + 1);
          return Promise.resolve();
        } };
      },
    }));
    mocks.deleteObject.mockResolvedValue(undefined);
    mocks.postSlack.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("envia contagem, IDs e horário BRT depois de concluir as remoções", async () => {
    mocks.rows = [
      { id: 21, pdfStorageKey: "dieta-planos/21.pdf" },
      { id: 34, pdfStorageKey: "dieta-planos/34.pdf" },
    ];
    mocks.postSlack.mockImplementation(async () => {
      expect(mocks.deleteObject).toHaveBeenCalledTimes(2);
      expect(mocks.update).toHaveBeenCalledTimes(2);
      expect(mocks.updatedIds).toHaveLength(2);
    });
    await expect(purgeOldDietaPdfs()).resolves.toBe(2);
    expect(mocks.postSlack).toHaveBeenCalledExactlyOnceWith(
      "C-CEO-TEST",
      "*Dieta — limpeza de PDFs antigos*\nPDFs removidos: 2\nIDs dos planos: 21, 34\nData da limpeza: 06/12/2026 22:15 (BRT)",
    );
  });

  it("não alerta quando não há PDFs antigos", async () => {
    await expect(purgeOldDietaPdfs()).resolves.toBe(0);
    expect(mocks.deleteObject).not.toHaveBeenCalled();
    expect(mocks.postSlack).not.toHaveBeenCalled();
  });

  it("não conta falha de storage nem inclui seu ID no alerta", async () => {
    mocks.rows = [
      { id: 21, pdfStorageKey: "dieta-planos/21.pdf" },
      { id: 34, pdfStorageKey: "dieta-planos/34.pdf" },
    ];
    mocks.deleteObject.mockRejectedValueOnce(new Error("storage offline"));
    await expect(purgeOldDietaPdfs()).resolves.toBe(1);
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.postSlack).toHaveBeenCalledWith(
      "C-CEO-TEST", expect.stringContaining("PDFs removidos: 1\nIDs dos planos: 34\n"),
    );
  });

  it("não alerta quando nenhuma remoção tem sucesso", async () => {
    mocks.rows = [{ id: 21, pdfStorageKey: "dieta-planos/21.pdf" }];
    mocks.deleteObject.mockRejectedValue(new Error("storage offline"));
    await expect(purgeOldDietaPdfs()).resolves.toBe(0);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.postSlack).not.toHaveBeenCalled();
  });

  it.each(["network timeout", "Slack API rejeitou o alerta: channel_not_found"])(
    "preserva o resultado e permite novo ciclo quando Slack falha: %s",
    async (message) => {
      mocks.rows = [{ id: 21, pdfStorageKey: "dieta-planos/21.pdf" }];
      mocks.postSlack.mockRejectedValueOnce(new Error(message));
      await expect(purgeOldDietaPdfs()).resolves.toBe(1);
      expect(console.error).toHaveBeenCalledWith(
        "[dieta-pdfs] Falha ao alertar CEO no Slack sobre limpeza de PDFs",
      );
      mocks.rows = [{ id: 34, pdfStorageKey: "dieta-planos/34.pdf" }];
      await expect(purgeOldDietaPdfs()).resolves.toBe(1);
      expect(mocks.postSlack).toHaveBeenCalledTimes(2);
      expect(mocks.update).toHaveBeenCalledTimes(2);
    },
  );

  it.each([undefined, "   "])("não bloqueia limpeza sem canal: %s", async (channel) => {
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", channel);
    mocks.rows = [{ id: 21, pdfStorageKey: "dieta-planos/21.pdf" }];
    await expect(purgeOldDietaPdfs()).resolves.toBe(1);
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.postSlack).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      "[dieta-pdfs] Falha ao alertar CEO no Slack sobre limpeza de PDFs",
    );
  });
});
