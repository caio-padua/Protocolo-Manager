import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";
import { isDietaPdfExpired, DIETA_PDF_RETENTION_MS } from "../lib/dieta-pdf-retention";

const state = vi.hoisted(() => ({
  db: undefined as any,
  deleteObject: vi.fn().mockResolvedValue(undefined),
  slack: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@workspace/db", async () => ({
  ...await import("../../../../lib/db/src/schema"),
  db: state.db,
}));
vi.mock("../lib/objectStorage", () => ({
  ObjectStorageService: class { deletePrivateObject = state.deleteObject; },
}));
vi.mock("../lib/slack-reporter", () => ({ postSlackAlertChecked: state.slack }));

let isolated: ReturnType<typeof iniciarPgDescartavel>;
let pool: pg.Pool;
let storage: typeof import("../lib/dieta-planos-storage");

beforeAll(async () => {
  isolated = iniciarPgDescartavel();
  pool = new pg.Pool({ connectionString: isolated.url });
  state.db = drizzle(pool);
  storage = await import("../lib/dieta-planos-storage");
  await storage.ensureDietaPlanosTable();
  vi.stubEnv("PADAXOR_SLACK_CHANNEL_ID", "C-SYNTHETIC");
}, 30_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await pool?.end();
  isolated?.parar();
});

describe("retenção de PDFs de dieta com PostgreSQL descartável", () => {
  it("limpa só o PDF antigo, preserva os dados e isola o histórico por clínica e unidade", async () => {
    const now = Date.now();
    const old = new Date(now - DIETA_PDF_RETENTION_MS - 86_400_000);
    const recent = new Date(now - 86_400_000);
    const values = [
      [901, 21, 31, "synthetic/old.pdf", old],
      [902, 21, 31, "synthetic/recent.pdf", recent],
      [903, 21, 31, null, recent],
      [904, 22, 32, null, old],
      [905, 21, 33, null, old],
    ];
    for (const [id, empresa, location, key, date] of values) {
      await pool.query(
        `INSERT INTO dieta_planos_emitidos
          (id, cliente_id, empresa_id, location_id, nome_paciente,
           calorias_alvo, pdf_storage_key, pdf_bytes, emitido_em)
         VALUES ($1, 71, $2, $3, 'Cliente Sintetico', 2200, $4, 1234, $5)`,
        [id, empresa, location, key, date],
      );
    }
    const before = (await pool.query("SELECT * FROM dieta_planos_emitidos WHERE id = 901")).rows[0];
    await expect(storage.purgeOldDietaPdfs()).resolves.toBe(1);
    expect(state.deleteObject).toHaveBeenCalledExactlyOnceWith("synthetic/old.pdf");
    const after = (await pool.query("SELECT * FROM dieta_planos_emitidos WHERE id = 901")).rows[0];
    expect(after).toEqual({ ...before, pdf_storage_key: null });
    expect((await pool.query("SELECT count(*)::int AS n FROM dieta_planos_emitidos")).rows[0].n).toBe(5);

    const rows = await storage.listPlanosByCliente(71, 21, 31);
    expect(rows.map((row) => row.id).sort()).toEqual([901, 902, 903]);
    expect(rows.find((row) => row.id === 902)?.pdfStorageKey).toBe("synthetic/recent.pdf");
    expect(isDietaPdfExpired(rows.find((row) => row.id === 901)!)).toBe(true);
    expect(isDietaPdfExpired(rows.find((row) => row.id === 903)!)).toBe(false);
    await expect(storage.getPlanoById(901, 22, 32)).resolves.toBeNull();
    await expect(storage.getPlanoById(901, 21, 33)).resolves.toBeNull();
    await expect(storage.purgeOldDietaPdfs()).resolves.toBe(0);
    expect(state.deleteObject).toHaveBeenCalledTimes(1);
  });

  it("não expira antes ou exatamente no limite de 180 dias", () => {
    const now = Date.now();
    for (const offset of [-1, 0, 1]) {
      expect(isDietaPdfExpired({
        pdfStorageKey: null,
        emitidoEm: new Date(now - DIETA_PDF_RETENTION_MS + offset),
      }, now)).toBe(offset < 0);
    }
  });
});
