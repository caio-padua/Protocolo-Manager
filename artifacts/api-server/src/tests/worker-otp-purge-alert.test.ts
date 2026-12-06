import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type pino from "pino";

const mocks = vi.hoisted(() => ({
  codes: vi.fn(),
  sessions: vi.fn(),
  alert: vi.fn(),
}));

vi.mock("../lib/device-throttle", () => ({
  purgeExpiredVerificationCodes: mocks.codes,
  purgeExpiredVerifiedSessions: mocks.sessions,
}));
vi.mock("../lib/slack-reporter", () => ({ postSlackAlertChecked: mocks.alert }));
// Barreira de segurança: mesmo se um import dinâmico escapar do mock acima,
// este teste jamais pode usar o conector real.
vi.mock("@replit/connectors-sdk", () => ({
  ReplitConnectors: class {
    proxy() { throw new Error("Conector externo proibido neste teste"); }
  },
}));

import { runDeviceVerificationPurge } from "../../../api-worker/src/worker";

function makeLogger() {
  const calls = { info: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { calls, logger: calls as unknown as pino.Logger };
}

describe("alerta de limpeza das verificações OTP", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", " CEO_CHANNEL ");
    mocks.codes.mockResolvedValue(0);
    mocks.sessions.mockResolvedValue(0);
    mocks.alert.mockResolvedValue(undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each([0, 3])("sucesso com %i remoções fica apenas no debug", async (removed) => {
    mocks.codes.mockResolvedValue(removed);
    mocks.sessions.mockResolvedValue(removed);
    const { logger, calls } = makeLogger();
    await runDeviceVerificationPurge(logger);
    expect(mocks.codes).toHaveBeenCalledOnce();
    expect(mocks.sessions).toHaveBeenCalledOnce();
    expect(mocks.alert).not.toHaveBeenCalled();
    expect(calls.info).not.toHaveBeenCalled();
    expect(calls.error).not.toHaveBeenCalled();
    expect(calls.debug).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["device_contact_verifications", "codes"],
    ["device_verified_sessions", "sessions"],
  ] as const)("identifica falha em %s sem impedir a outra limpeza", async (table, key) => {
    mocks[key].mockRejectedValue(new Error("permission denied for table"));
    const { logger, calls } = makeLogger();
    await runDeviceVerificationPurge(logger);
    expect(mocks.codes).toHaveBeenCalledOnce();
    expect(mocks.sessions).toHaveBeenCalledOnce();
    expect(mocks.alert).toHaveBeenCalledExactlyOnceWith(
      "CEO_CHANNEL",
      expect.stringContaining(`Tabela: ${table}\nErro: permission denied for table`),
    );
    expect(calls.error).toHaveBeenCalledWith(
      { table, err: "permission denied for table" },
      "Worker: falha na limpeza de verificações OTP",
    );
    expect(calls.debug).toHaveBeenCalledOnce();
  });

  it("alerta para as duas tabelas quando ambas falham, inclusive rejeição sem Error", async () => {
    mocks.codes.mockRejectedValue("codes unavailable");
    mocks.sessions.mockRejectedValue(new Error("sessions unavailable"));
    const { logger, calls } = makeLogger();
    await runDeviceVerificationPurge(logger);
    expect(calls.error.mock.calls).toEqual([
      [{ table: "device_contact_verifications", err: "codes unavailable" }, "Worker: falha na limpeza de verificações OTP"],
      [{ table: "device_verified_sessions", err: "sessions unavailable" }, "Worker: falha na limpeza de verificações OTP"],
    ]);
    expect(mocks.alert).toHaveBeenCalledTimes(2);
    expect(mocks.alert).toHaveBeenCalledWith("CEO_CHANNEL",
      expect.stringContaining("Tabela: device_contact_verifications\nErro: codes unavailable"));
    expect(mocks.alert).toHaveBeenCalledWith("CEO_CHANNEL",
      expect.stringContaining("Tabela: device_verified_sessions\nErro: sessions unavailable"));
  });

  it("protege segredos e escapa marcação de menção do Slack", async () => {
    mocks.codes.mockRejectedValue(new Error("denied <!channel> & token=private-value"));
    const { logger } = makeLogger();
    await runDeviceVerificationPurge(logger);
    const text = mocks.alert.mock.calls[0][1];
    expect(text).toContain("&lt;!channel&gt; &amp; token=[redacted]");
    expect(text).not.toContain("private-value");
  });

  it.each(["missing_channel", "slack_rejected"])("contém falha do alerta: %s", async (mode) => {
    mocks.codes.mockRejectedValue(new Error("database unavailable"));
    if (mode === "missing_channel") vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", " ");
    else mocks.alert.mockRejectedValue(new Error("Slack recusou a mensagem: channel_not_found"));
    const { logger, calls } = makeLogger();
    await expect(runDeviceVerificationPurge(logger)).resolves.toBeUndefined();
    expect(mocks.sessions).toHaveBeenCalledOnce();
    expect(calls.error).toHaveBeenCalledWith(
      { table: "device_contact_verifications", err: expect.any(String) },
      "Worker: falha ao alertar CEO no Slack sobre limpeza de verificações OTP",
    );
    expect(calls.debug).toHaveBeenCalledOnce();
    if (mode === "missing_channel") expect(mocks.alert).not.toHaveBeenCalled();
  });

  it("identifica ambas as tabelas quando a biblioteca de limpeza não carrega", async () => {
    vi.resetModules();
    vi.doMock("../lib/device-throttle", () => {
      throw new Error("cleanup module unavailable");
    });
    try {
      const worker = await import("../../../api-worker/src/worker");
      const { logger } = makeLogger();
      await worker.runDeviceVerificationPurge(logger);
      expect(mocks.codes).not.toHaveBeenCalled();
      expect(mocks.sessions).not.toHaveBeenCalled();
      expect(mocks.alert).toHaveBeenCalledExactlyOnceWith("CEO_CHANNEL", expect.stringContaining(
        "Tabela: device_contact_verifications e device_verified_sessions\nErro:",
      ));
    } finally {
      vi.doUnmock("../lib/device-throttle");
      vi.resetModules();
    }
  });
});
