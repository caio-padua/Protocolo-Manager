/**
 * Ciclo real do monitor (postSlackReport + postTelegramReport + salvarHistorico reais)
 * contra Postgres isolado: exatamente 3 linhas (slack, telegram, ambos) em llm_reports_history por ciclo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ database: null as any, telegramOk: true }));
vi.mock("@workspace/db", () => ({
  db: new Proxy({}, {
    get(_t, key) {
      const v = state.database?.[key];
      return typeof v === "function" ? v.bind(state.database) : v;
    },
  }),
}));
vi.mock("@replit/connectors-sdk", () => ({
  ReplitConnectors: class {
    async proxy() { return { json: async () => ({ ok: true }) }; }
  },
}));
vi.mock("../lib/google-drive", () => ({ getGoogleSheetsClient: vi.fn() }));
vi.mock("../lib/telegram", () => ({
  sendTelegram: vi.fn(async () =>
    state.telegramOk ? { sent: true } : { sent: false, error: "bot blocked" }),
}));

import { runLlmMonitorJob } from "../lib/llm-monitor-dispatch";
import { postSlackReport, postTelegramReport, salvarHistorico } from "../lib/slack-reporter";
import type { LlmReport } from "../lib/slack-reporter";

const report: LlmReport = {
  geradoEm: new Date().toISOString(), periodo: "última 1h", stats: [], specsAtivas: [],
  divergencias: [], totalCustoUsd: 0, totalChamadas: 0, mudancasPlanilha: [],
  totalItensPlanilha: 0, itensConcluidos: [], ultimoPreenchimento: null,
};
const silent = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

let isolated: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const linhas = async () => (await isolated.pool.query("SELECT canal, enviado_ok FROM llm_reports_history ORDER BY id")).rows;
const ciclo = () => runLlmMonitorJob(
  { channelId: "C_TESTE", telegramChatId: "123" },
  { buildLlmReport: async () => report, postSlackReport, postTelegramReport, salvarHistorico },
  silent,
);

beforeAll(async () => {
  isolated = await startIsolatedPostgres();
  await isolated.pool.query(`CREATE TABLE llm_reports_history (
    id serial PRIMARY KEY, gerado_em_brt text, periodo_horas int, total_chamadas int,
    total_custo_usd numeric, mudancas_planilha int, stats_json jsonb, divergencias jsonb,
    canal text, enviado_ok boolean, erro text)`);
  state.database = drizzle(isolated.pool);
}, 60_000);
afterAll(async () => { await isolated?.stop(); });
beforeEach(async () => { await isolated.pool.query("TRUNCATE llm_reports_history"); state.telegramOk = true; });

describe("histórico: três linhas por ciclo do monitor", () => {
  it("Slack + Telegram entregam → slack, telegram e ambos ok", async () => {
    await ciclo();
    expect(await linhas()).toEqual([
      { canal: "slack", enviado_ok: true },
      { canal: "telegram", enviado_ok: true },
      { canal: "ambos", enviado_ok: true },
    ]);
  });

  it("Telegram falha → slack ok, telegram falho, ambos falho", async () => {
    state.telegramOk = false;
    await ciclo();
    expect(await linhas()).toEqual([
      { canal: "slack", enviado_ok: true },
      { canal: "telegram", enviado_ok: false },
      { canal: "ambos", enviado_ok: false },
    ]);
  }, 20_000);
});
