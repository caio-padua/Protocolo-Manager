/**
 * PM-MED-01 — regressão do cofre: revogar o vínculo PaxCare precisa encerrar a liberação por categoria.
 * PostgreSQL descartável, dados 100% sintéticos, nenhum provedor. Cenário do relato: foto + STL liberados à clínica 2;
 * revogar -> 403 nas rotas; reativar sem novo aceite -> a clínica 2 deve ver ZERO (antes da correção voltava a ver 2).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { sql } from "drizzle-orm";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../lib/clinical-access", () => ({ isPlatformOwner: vi.fn(async () => false) }));
vi.mock("../routes/collaborator", () => ({ requireCollaborator: (req: any, _r: any, n: any) => { req.collaborator = { professionalId: 7 }; n(); } }));
vi.mock("../middleware/messageClinic.js", () => ({ requireMessageClinic: (req: any, _r: any, n: any) => { req.messageEmpresaId = 2; n(); } }));
vi.mock("../lib/objectStorage.js", () => ({ ObjectStorageService: class { async savePrivateObject() { return ""; } async readPrivateObject() { return Buffer.from(""); } } }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
process.env.SESSION_SECRET = "x".repeat(32);
let app: express.Express; let pool: any; let db: any; let tok: (id: number) => string; let visivel: any; let definir: any;

beforeAll(async () => {
  const m = await import("@workspace/db"); pool = m.pool; db = m.db;
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, empresa_id int)`);
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, ativa boolean default true, status text default 'ATIVO', tipo text default 'clinic', cidade text, estado text)`);
  await pool.query(`CREATE TABLE odonto_exames (id serial primary key, client_id int, empresa_id int, origem text, area text, natureza text, titulo text)`);
  await pool.query(`CREATE TABLE cofre_liberacao (id serial primary key, client_id int not null references clients(id), empresa_id int not null references empresas(id), area text not null, natureza text not null, liberado boolean not null default false, updated_at timestamptz not null default now(), unique (client_id, empresa_id, area, natureza))`);
  await pool.query(`CREATE TABLE cofre_liberacao_historico (id serial primary key, client_id int not null, empresa_id int not null, area text not null, natureza text not null, liberado boolean not null, por text not null, quando timestamptz not null default now())`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Clínica Origem Sintética'),('Clínica Horizonte Sintética'),('Clínica Aurora Sintética')`);
  await pool.query(`INSERT INTO clients (name, empresa_id) VALUES ('Paciente Sintético Um', 1),('Paciente Sintético Dois', 1)`);
  await (await import("../lib/ensure-paxcare")).ensurePaxcareTables();
  tok = (await import("../lib/portal-token")).createPortalToken;
  ({ visivelParaEmpresa: visivel } = await import("../lib/exames-cofre/visibilidade"));
  ({ definirLiberacao: definir } = await import("../lib/exames-cofre/liberacao"));
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/paxcare")).default);
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

const H = (id: number) => ({ Authorization: `Bearer ${tok(id)}` });
const todos = { historico: true, exames: true, documentos: true };
const nenhum = { historico: false, exames: false, documentos: false };
const vistosPela = async (empresaId: number, clientId: number): Promise<number> =>
  Number(((await db.execute(sql`SELECT count(*)::int AS n FROM odonto_exames x WHERE x.client_id = ${clientId} AND ${visivel("x", empresaId)}`)) as any).rows[0].n);

describe("PM-MED-01 regressão do cofre (revogar, reativar, zero)", () => {
  it("foto e STL do paciente: clínica 2 vê 2 só enquanto o vínculo está ativo e liberado; revogar zera; reativar sem novo aceite continua ZERO", async () => {
    await pool.query(`INSERT INTO odonto_exames (client_id, empresa_id, origem, area, natureza, titulo) VALUES (1,1,'paciente','odontologia','exame','STL sintético'),(1,1,'paciente','odontologia','exame','Foto sintética')`);
    const v = await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(1)).send({ empresaId: 2, compartilha: todos });
    expect(v.status).toBe(201);
    await definir({ clientId: 1, empresaId: 2, area: "odontologia", natureza: "exame", liberado: true, por: "cliente" });
    expect(await vistosPela(2, 1)).toBe(2);

    const rev = await request(app).delete(`/api/area-paciente/paxcare/vinculos/${v.body.id}`).set(H(1));
    expect(rev.status).toBe(200);
    expect((await request(app).get("/api/collaborator/paxcare/clientes/1/cofre")).status).toBe(403);
    expect(await vistosPela(2, 1)).toBe(0);                       // revogar encerra a liberação por categoria

    const re = await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(1)).send({ empresaId: 2, compartilha: nenhum });
    expect(re.status).toBe(201);
    expect(await vistosPela(2, 1)).toBe(0);                       // reativar desmarcando tudo: ZERO (antes da correção: 2)
  });
});
