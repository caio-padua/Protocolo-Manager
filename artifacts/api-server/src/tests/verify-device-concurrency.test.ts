/**
 * HTTP real + motor real + transações Drizzle em PostgreSQL descartável.
 * A barreira é uma trava de linha no banco, não um mock de sincronização.
 *
 * Executar:
 * pnpm --filter @workspace/api-server exec vitest run src/tests/verify-device-concurrency.test.ts --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import pg from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel.js";

const isolated = vi.hoisted(() => ({ db: null as NodePgDatabase | null }));

// Só a conexão é substituída: execute/transaction e todo o SQL são reais.
// Não importar @workspace/db: a conexão configurada pode conter dados clínicos.
vi.mock("@workspace/db", () => ({
  get db() { return isolated.db!; },
  professionalsTable: {},
  agendaResourcesTable: {},
  schedulingRequestsTable: {},
  professionalAreasTable: {},
  professionalSpecialtiesTable: {},
  clientsTable: {},
}));
vi.mock("@workspace/api-zod", () => ({
  CreateSchedulingRequestBody: {},
  UpdateSchedulingRequestBody: {},
}));
vi.mock("../lib/portal-token.js", () => ({
  createSchedulingToken: vi.fn(),
  verifySchedulingToken: vi.fn(),
  verifyBookingStatusToken: vi.fn(),
}));
vi.mock("../lib/agenda-booking.js", () => ({ computeResourceSlots: vi.fn() }));
vi.mock("../lib/whatsapp.js", () => ({
  sendWhatsapp: vi.fn(),
  isWhatsappConfigured: vi.fn(),
}));
vi.mock("../lib/asaas.js", () => ({
  asaasCreateCustomer: vi.fn(),
  asaasCreateCharge: vi.fn(),
  asaasGetCharge: vi.fn(),
  asaasGetPixQrCode: vi.fn(),
}));
vi.mock("../lib/agenda-concierge.js", () => ({
  computeConciergeOffer: vi.fn(),
  pickConciergeResource: vi.fn(),
}));
vi.mock("../lib/secure-settings.js", () => ({ getSetting: vi.fn() }));
vi.mock("../lib/concierge-finalize.js", () => ({ finalizeConciergeBooking: vi.fn() }));
vi.mock("../lib/concierge-penalidade.js", () => ({
  getPenalidade: vi.fn(),
  registrarFalha: vi.fn(),
}));
vi.mock("../lib/concierge-block-alert.js", () => ({ notifyConciergeBlocked: vi.fn() }));

import schedulingRouter from "../routes/scheduling.js";
import { storeVerificationCode, verifyDeviceCode } from "../lib/device-throttle.js";
import { deriveFingerprint } from "../lib/concierge-device-throttle.js";
import { sendWhatsapp } from "../lib/whatsapp.js";

const CPF = "12345678901";
const CODE = "654321";
const USER_AGENT = "synthetic-otp-concurrency";
// Supertest envia as requisições pelo loopback IPv4.
const fingerprint = deriveFingerprint({
  headers: { "user-agent": USER_AGENT },
  ip: "127.0.0.1",
} as express.Request);
const errors = vi.fn();
const requestFingerprints = new Set<string>();
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.log = { error: errors } as unknown as typeof req.log;
  requestFingerprints.add(deriveFingerprint(req));
  next();
});
app.use(schedulingRouter);

let cluster: ReturnType<typeof iniciarPgDescartavel> | undefined;
let pool: pg.Pool | undefined;

beforeAll(async () => {
  cluster = iniciarPgDescartavel();
  // Dez transações, uma conexão bloqueadora e uma conexão observadora.
  pool = new pg.Pool({
    host: cluster.dir,
    user: "teste",
    database: "t",
    max: 12,
    application_name: "synthetic-otp-concurrency",
    statement_timeout: 15000,
  });
  isolated.db = drizzle(pool);
  // Bootstrap real antes da corrida, sem DDL concorrente mascarando o consumo.
  await verifyDeviceCode(CPF, CODE, 2147483647);
}, 30000);

afterAll(async () => {
  try {
    await pool?.end();
  } finally {
    cluster?.parar();
  }
});

describe("mesmo OTP em dez requisições concorrentes", () => {
  it("aceita exatamente uma, recusa nove com 422 e persiste uma única sessão", async () => {
    const { challengeId } = await storeVerificationCode({
      cpf: CPF, code: CODE, deviceFingerprint: fingerprint,
    });
    const blocker = await pool!.connect();
    const payload = { cpf: CPF, code: CODE, challengeId };
    const verify = () => request(app)
      .post("/scheduling/verify-device")
      .set("User-Agent", USER_AGENT)
      .send(payload)
      .timeout(20000);
    const pending: Promise<request.Response>[] = [];
    let simultaneousWaiters = 0;
    try {
      await blocker.query("BEGIN");
      await blocker.query(
        "SELECT id FROM device_contact_verifications WHERE id = $1 FOR UPDATE",
        [challengeId],
      );
      // .then inicia imediatamente os dez requests, sem aguardar um por vez.
      for (let i = 0; i < 10; i++) pending.push(verify().then(response => response));

      // Prova que os dez chegaram ao consumo em conexões distintas e estão
      // simultaneamente esperando a mesma linha antes de liberar a corrida.
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        const { rows } = await pool!.query<{ count: number }>(`
          SELECT COUNT(DISTINCT pid)::int AS count
          FROM pg_stat_activity
          WHERE application_name = 'synthetic-otp-concurrency'
            AND state = 'active'
            AND wait_event_type = 'Lock'
            AND query LIKE '%UPDATE device_contact_verifications%'
        `);
        simultaneousWaiters = rows[0].count;
        if (simultaneousWaiters === 10) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    } finally {
      // Nunca deixar requisições presas se a observação ou uma asserção falhar.
      try {
        await blocker.query("ROLLBACK");
      } finally {
        blocker.release();
        await Promise.allSettled(pending);
      }
    }

    expect(simultaneousWaiters, "dez conexões devem disputar o mesmo consumo").toBe(10);
    expect(requestFingerprints).toEqual(new Set([fingerprint]));
    const responses = await Promise.all(pending);
    expect(responses.filter(response => response.status === 200)).toHaveLength(1);
    expect(responses.filter(response => response.body.ok === true)).toHaveLength(1);
    expect(responses.filter(response => response.status === 422)).toHaveLength(9);
    const winner = responses.find(response => response.status === 200)!;
    expect(winner.body).toEqual({ ok: true, verified: true });
    for (const rejected of responses.filter(response => response.status === 422)) {
      expect(rejected.body.message).toMatch(/código inválido/i);
      expect(rejected.body.verified).toBeUndefined();
    }

    const sessions = await pool!.query(
      "SELECT device_fingerprint, expires_at > verified_at AS valid FROM device_verified_sessions",
    );
    expect(sessions.rows).toEqual([{ device_fingerprint: fingerprint, valid: true }]);
    const challenge = await pool!.query(
      "SELECT verified_at IS NOT NULL AS consumed, attempt_count FROM device_contact_verifications WHERE id = $1",
      [challengeId],
    );
    expect(challenge.rows).toEqual([{ consumed: true, attempt_count: 0 }]);
    const limits = await pool!.query("SELECT COUNT(*)::int AS count FROM device_offer_limits WHERE verified_at IS NOT NULL");
    expect(limits.rows).toEqual([{ count: 1 }]);

    await verify().expect(422);
    const afterReplay = await pool!.query("SELECT COUNT(*)::int AS count FROM device_verified_sessions");
    expect(afterReplay.rows).toEqual([{ count: 1 }]);
    expect(errors).not.toHaveBeenCalled();
    expect(sendWhatsapp).not.toHaveBeenCalled();
  }, 30000);
});
