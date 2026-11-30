import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { bancoAtendimentoIsolado } from "./helpers/pg-atendimento-isolado";
import { createTableFromSchema } from "./helpers/schema-ddl";

const estado = vi.hoisted(() => ({ db: null as any, pool: null as any }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const ponte = (k: "db" | "pool") => new Proxy({}, {
    get(_target, key) {
      const value = estado[k]?.[key];
      return typeof value === "function" ? value.bind(estado[k]) : value;
    },
  });
  return { ...schema, db: ponte("db"), pool: ponte("pool") };
});

import {
  clientsTable,
  nursingAssessmentsTable,
  professionalsTable,
  sessionsTable,
  sncrRangesTable,
} from "@workspace/db/schema";
import { createCollaboratorToken } from "../lib/collaborator-auth";
import nursingAssessmentsRouter from "../routes/nursing-assessments";
import sncrRouter from "../routes/sncr";

let iso: Awaited<ReturnType<typeof bancoAtendimentoIsolado>>;
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => {
  req.tenantContext = {
    empresaId: Number(req.headers["x-empresa"] ?? 5),
    isPlatformOwner: false,
    authenticated: true,
  };
  next();
});
app.use("/api", nursingAssessmentsRouter);
app.use("/api", sncrRouter);
app.use((err: Error, _req: any, res: any, _next: any) => res.status(500).json({ error: err.message }));

const token = createCollaboratorToken({ professionalId: 10, role: "medico" });
const auth = { Authorization: `Bearer ${token}` };

const query = (text: string, values?: unknown[]) => iso.pool.query(text, values);

beforeAll(async () => {
  iso = await bancoAtendimentoIsolado();
  estado.pool = iso.pool;
  estado.db = drizzle(iso.pool);
  for (const table of [
    professionalsTable,
    clientsTable,
    sessionsTable,
    nursingAssessmentsTable,
    sncrRangesTable,
  ]) {
    await query(createTableFromSchema(table));
  }

  await query(`
    INSERT INTO professionals (id, name, category, role, active)
    VALUES (10, 'Profissional 10', 'medico', 'medico', true),
           (20, 'Profissional 20', 'medico', 'medico', true)
  `);
  await query(`
    INSERT INTO clients (id, name, empresa_id)
    VALUES (1, 'Cliente da clínica 5', 5), (2, 'Cliente da clínica 9', 9)
  `);
  await query(`
    INSERT INTO sessions (id, client_id, protocol_id, scheduled_date, scheduled_time)
    VALUES (101, 1, 1001, '2026-11-30', '10:00'),
           (303, 1, 1001, '2026-11-30', '12:00'),
           (202, 2, 2002, '2026-11-30', '11:00')
  `);
  await query(`
    INSERT INTO nursing_assessments
      (id, session_id, client_id, protocol_id, professional_id, weekly_question)
    VALUES (1, 101, 1, 1001, 10, 'Registro clínica 5'),
           (2, 202, 2, 2002, 20, 'Registro clínica 9')
  `);
  await query(`
    INSERT INTO sncr_ranges
      (id, professional_id, professional_name, uf, controlled_type, start_number, end_number, next_number)
    VALUES (1, 10, 'Profissional 10', 'SP', 'A', 100, 199, 100),
           (2, 20, 'Profissional 20', 'RJ', 'B', 200, 299, 200)
  `);
  await query("SELECT setval(pg_get_serial_sequence('nursing_assessments','id'), 2)");
  await query("SELECT setval(pg_get_serial_sequence('sncr_ranges','id'), 2)");
}, 90_000);

afterAll(async () => iso?.fechar());

describe("isolamento de avaliações de enfermagem por clínica", () => {
  it("lista somente avaliações de clientes da clínica ativa", async () => {
    const response = await request(app).get("/api/nursing-assessments")
      .set(auth).set("x-empresa", "5");
    expect(response.status).toBe(200);
    expect(response.body.map((item: { id: number }) => item.id)).toEqual([1]);
  });

  it("não revela uma avaliação de outra clínica por identificador direto", async () => {
    const response = await request(app).get("/api/nursing-assessments/2")
      .set(auth).set("x-empresa", "5");
    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain("clínica 9");
  });

  it("recusa sessão de outra clínica e grava a identidade autenticada", async () => {
    const recusada = await request(app).post("/api/nursing-assessments")
      .set(auth).set("x-empresa", "5")
      .send({
        sessionId: 202,
        clientId: 2,
        protocolId: 2002,
        professionalId: 20,
        weeklyQuestion: "Tentativa cruzada",
      });
    expect(recusada.status).toBe(404);

    const aceita = await request(app).post("/api/nursing-assessments")
      .set(auth).set("x-empresa", "5")
      .send({
        sessionId: 303,
        clientId: 1,
        protocolId: 1001,
        professionalId: 20,
        weeklyQuestion: "Avaliação válida",
      });
    expect(aceita.status).toBe(201);
    const saved = (await query(
      "SELECT professional_id FROM nursing_assessments WHERE session_id=303",
    )).rows[0];
    expect(saved.professional_id).toBe(10);
  });
});

describe("faixas SNCR isoladas por profissional", () => {
  it("não mostra faixas nem saldos de outro profissional", async () => {
    const ranges = await request(app).get("/api/sncr/ranges").set(auth);
    const quota = await request(app).get("/api/sncr/quota").set(auth);
    expect(ranges.status).toBe(200);
    expect(quota.status).toBe(200);
    expect(ranges.body.map((item: { professionalId: number }) => item.professionalId)).toEqual([10]);
    expect(quota.body.map((item: { professionalId: number }) => item.professionalId)).toEqual([10]);
  });

  it("ignora a identidade enviada pelo navegador e usa o profissional autenticado", async () => {
    const response = await request(app).post("/api/sncr/ranges")
      .set(auth)
      .send({
        professionalId: 20,
        professionalName: "Identidade falsa",
        uf: "SP",
        controlledType: "C",
        startNumber: 300,
        endNumber: 399,
      });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      professionalId: 10,
      professionalName: "Profissional 10",
    });
  });
});
