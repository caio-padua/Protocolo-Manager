/** PM-MED-01B — homologação fecha por padrão e nasce em banco VAZIO (sem depender de empresa específica). */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (_q: any, _r: any, n: any) => n() }));
vi.mock("../middleware/messageClinic.js", () => ({ requireMessageClinic: (_q: any, _r: any, n: any) => n() }));
vi.mock("../lib/professional-empresas", () => ({ empresaIdsDoProfissional: async () => new Set<number>() }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url; process.env.SESSION_SECRET = "x".repeat(32);
let app: express.Express; let pool: any;
const ENV0 = process.env.NODE_ENV;

beforeAll(async () => {
  const m = await import("@workspace/db"); pool = m.pool;
  // Esquema mínimo com as colunas obrigatórias reais; NENHUMA linha (nem empresa 15).
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text not null, tipo text not null, status text not null, ativa boolean not null, tipo_licenciamento text not null, tipo_relacionamento text not null, pode_sublicenciar boolean not null, is_platform_owner boolean not null)`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text not null, cpf text, birth_date text, email text, phone text, pais text, address text, complemento text, empresa_id int, status text not null default 'active', deleted_at timestamptz)`);
  await pool.query(`CREATE TABLE professionals (id serial primary key, name text not null, role text not null default 'executor', active boolean not null default true, professional_type text default 'medico', locked_until timestamptz, empresa_id int)`);
  await (await import("../lib/ensure-paxcare")).ensurePaxcareTables();
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/pax-member-cadastro")).default);
}, 90_000);
afterAll(async () => { process.env.NODE_ENV = ENV0; try { await pool?.end(); } catch { /* */ } pg.parar(); });
const H = "/api/pax-member/homologacao";

describe("falha fechada por padrão", () => {
  it("sem PM_HOMOLOGACAO_ATIVA=1 todas as rotas dão 404 e nada é criado no banco", async () => {
    process.env.NODE_ENV = "test"; delete process.env.PM_HOMOLOGACAO_ATIVA;
    expect((await request(app).get(`${H}/perfis`)).status).toBe(404);
    expect((await request(app).post(`${H}/entrar`).send({ perfil: "marina" })).status).toBe(404);
    expect((await request(app).post(`${H}/reiniciar`)).status).toBe(404);
    expect((await request(app).get(`${H}/profissional/leitura?perfil=marina&clinica=horizonte`)).status).toBe(404);
    expect(Number((await pool.query(`SELECT count(*)::int n FROM empresas`)).rows[0].n)).toBe(0);
  });
  it("em produção, mesmo com a variável ligada, continua 404", async () => {
    process.env.NODE_ENV = "production"; process.env.PM_HOMOLOGACAO_ATIVA = "1";
    expect((await request(app).get(`${H}/perfis`)).status).toBe(404); expect((await request(app).post(`${H}/entrar`).send({ perfil: "marina" })).status).toBe(404);
  });
});

describe("autorizada (development/test + variável) em banco sintético vazio", () => {
  it("GET perfis = 200 sem empresa 15; só 3 clientes e 2 clínicas sintéticas; token só para perfil do registro", async () => {
    process.env.NODE_ENV = "test"; process.env.PM_HOMOLOGACAO_ATIVA = "1";
    expect((await pool.query(`SELECT count(*)::int n FROM empresas WHERE id=15`)).rows[0].n).toBe(0);
    const r = await request(app).get(`${H}/perfis`); expect(r.status).toBe(200);
    expect(r.body.perfis.map((p: any) => p.chave)).toEqual(["marina", "rafael", "elisa"]);
    expect(JSON.stringify(r.body)).not.toMatch(/sint[ée]tic|fict[ií]ci/i);          // a tela não rotula como sintético
    expect(Number((await pool.query(`SELECT count(*)::int n FROM clients`)).rows[0].n)).toBe(3);
    expect(Number((await pool.query(`SELECT count(*)::int n FROM empresas`)).rows[0].n)).toBe(3);
    expect((await request(app).post(`${H}/entrar`).send({ perfil: "marina" })).status).toBe(200);
    expect((await request(app).post(`${H}/entrar`).send({ perfil: "1" })).status).toBe(404);
    expect((await request(app).post(`${H}/entrar`).send({ perfil: "../clients/44" })).status).toBe(404);
  });
  it("leitura e reinício funcionam e só mexem nos 3 perfis; Elisa termina com zero na clínica Horizonte e 1 campo na Aurora", async () => {
    await pool.query(`INSERT INTO clients (name, empresa_id) VALUES ('Cadastro Alheio', 1)`);
    expect((await request(app).post(`${H}/reiniciar`)).status).toBe(200);
    expect(Number((await pool.query(`SELECT count(*)::int n FROM clients WHERE name='Cadastro Alheio'`)).rows[0].n)).toBe(1);
    const h = await request(app).get(`${H}/profissional/leitura?perfil=elisa&clinica=horizonte`); expect(h.status).toBe(200); expect(h.body.itens).toEqual([]);
    const a = await request(app).get(`${H}/profissional/leitura?perfil=elisa&clinica=aurora`); expect(a.body.itens.map((i: any) => i.campo)).toEqual(["altura"]);
    const rf = await request(app).get(`${H}/profissional/leitura?perfil=rafael&clinica=horizonte`); expect(rf.body.itens.map((i: any) => i.campo)).toEqual(["altura", "peso"]);
  });
});
