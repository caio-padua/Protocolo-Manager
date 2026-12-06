import { describe, expect, it, vi } from "vitest";
import {
  getCertBufferSync,
  getCertPasswordsSync,
  isDoctorCertificateActive,
  runWithDoctorCertificate,
  warnIfGlobalCertificateFallback,
} from "../lib/cert-source";
import { logger } from "../lib/logger";

describe("certificado do médico autenticado", () => {
  const doctorA = { buffer: Buffer.from("medico-a"), password: "Senha-A" };
  const doctorB = { buffer: Buffer.from("medico-b"), password: "Senha-B" };

  it("usa somente o certificado do médico dentro da chamada", async () => {
    expect(isDoctorCertificateActive()).toBe(false);
    await runWithDoctorCertificate(doctorA, async () => {
      expect(isDoctorCertificateActive()).toBe(true);
      expect(getCertBufferSync().toString()).toBe("medico-a");
      expect(getCertPasswordsSync()).toEqual(["Senha-A"]);
    });
    expect(isDoctorCertificateActive()).toBe(false);
  });

  it("isola chamadas simultâneas de médicos diferentes", async () => {
    const seen: string[] = [];
    const run = (c: typeof doctorA, delay: number) =>
      runWithDoctorCertificate(c, async () => {
        await new Promise((r) => setTimeout(r, delay));
        seen.push(getCertBufferSync().toString());
      });
    await Promise.all([run(doctorA, 20), run(doctorB, 1)]);
    expect(seen.sort()).toEqual(["medico-a", "medico-b"]);
  });

  it("avisa ao usar o certificado global e não avisa no contexto do médico", async () => {
    const warning = vi.spyOn(logger, "warn").mockImplementation(() => logger as never);
    try {
      warnIfGlobalCertificateFallback();
      expect(warning).toHaveBeenCalledWith(
        { certificateSource: "global_fallback" },
        expect.stringContaining("confira se o titular corresponde"),
      );

      warning.mockClear();
      await runWithDoctorCertificate(doctorA, async () => warnIfGlobalCertificateFallback());
      expect(warning).not.toHaveBeenCalled();
    } finally {
      warning.mockRestore();
    }
  });
});
