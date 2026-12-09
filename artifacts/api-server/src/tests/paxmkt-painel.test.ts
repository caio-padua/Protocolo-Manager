import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ get pool() { return state.pool; }, get db() { return null; } }));
// Autenticação SIMULADA (a real tem testes próprios): sem cabeçalho = 401; com cabeçalho monta o contexto.
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: any, res: any, next: any) => {
    const u = req.headers["x-teste"];
    if (!u) { res.status(401).json({ error: "login" }); return; }
    const [empresaId, perfil, prof] = String(u).split(":");
    req.tenantContext = { empresaId: Number(empresaId), isPlatformOwner: perfil === "dono", perfilPlataforma: perfil === "dono" ? "platform_owner" : perfil, authenticated: true, professionalId: Number(prof) };
    next();
  },
}));
import paxmktRouter from "../routes/paxmkt";
import { comEmpresa, definirLicenca } from "../lib/paxmkt";
import { gravarEstado } from "../lib/paxmkt-v1";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
let server: Server; let base = "";
const q = (s: string, p: unknown[] = []) => state.pool.query(s, p);
const migracao = (n: string) => readFileSync(new URL(`../../../../lib/db/migrations/${n}`, import.meta.url), "utf8");
const chamar = async (m: string, c: string, quem?: string, corpo?: unknown) => {
  const r = await fetch(`${base}/paxmkt/painel/${c}`, { method: m, headers: { "content-type": "application/json", ...(quem ? { "x-teste": quem } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const A_ADMIN = "1:admin:11", A_MEDICO = "1:medico:12", B_ADMIN = "2:admin:21", C_ADMIN = "3:admin:31";

beforeAll(async () => {
  banco = await startIsolatedPostgres(); state.pool = banco.pool;
  await q(`CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean, status text DEFAULT 'ATIVO');
    INSERT INTO empresas VALUES (1,'Clínica A',true),(2,'Clínica B',true),(3,'Clínica C',true);
    CREATE TABLE professionals(id integer PRIMARY KEY, empresa_id integer, active boolean DEFAULT true);
    CREATE TABLE professional_empresas(id serial PRIMARY KEY, professional_id integer, empresa_id integer);
    CREATE TABLE clients(id integer PRIMARY KEY, empresa_id integer, nome text DEFAULT 'sintetico');`);
  for (const n of ["20261209-paxmkt-base.sql", "20261209-paxmkt-rls.sql", "20261209-paxmkt-v1.sql", "20261209-paxmkt-v11.sql"]) await q(migracao(n));
  // A e B com produto ativo; A com crm e brand ativos; B só com crm solicitado; C sem produto.
  await comEmpresa(state.pool, 1, async (db) => { await definirLicenca(db, 1, "ativa", [], 1); await gravarEstado(db, 1, "crm", "ativo", 1, "t"); await gravarEstado(db, 1, "brand", "ativo", 1, "t"); });
  await comEmpresa(state.pool, 2, async (db) => { await definirLicenca(db, 2, "ativa", [], 1); await gravarEstado(db, 2, "crm", "solicitado", 1, "t"); await gravarEstado(db, 2, "brand", "em_implantacao", 1, "t"); });
  const app = express(); app.use(express.json()); app.use("/api", paxmktRouter);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as any).port}/api`;
}, 90_000);
afterAll(async () => { server?.close(); if (banco) await banco.stop(); }, 60_000);

describe("painel PAXMKT (telas do PAXMED)", () => {
  it("sem login 401; sem licença do produto 403", async () => {
    for (const c of ["overview", "modulos", "traffic", "lead", "crm", "brand"]) expect((await chamar("GET", c)).status, c).toBe(401);
    for (const c of ["overview", "crm"]) expect((await chamar("GET", c, C_ADMIN)).status, c).toBe(403);
  });
  it("módulo não ativo bloqueia leitura e escrita (traffic nunca ativado na A; crm só solicitado na B)", async () => {
    expect((await chamar("GET", "traffic", A_ADMIN)).status).toBe(403);
    expect((await chamar("GET", "overview", B_ADMIN)).status).toBe(200); // produto liberado na B: o bloqueio abaixo é do módulo, não da licença
    expect((await chamar("GET", "crm", B_ADMIN)).status).toBe(403);
    expect((await chamar("GET", "brand", B_ADMIN)).status).toBe(403);
    expect((await chamar("POST", "crm/deals", B_ADMIN, { title: "x", contact: "y" })).status).toBe(403);
  });
  it("módulos reflete os cinco estados reais", async () => {
    expect((await chamar("GET", "modulos", A_ADMIN)).json).toEqual({ traffic: "nao_contratado", lead: "nao_contratado", crm: "ativo", brand: "ativo" });
    expect((await chamar("GET", "modulos", B_ADMIN)).json.crm).toBe("solicitado");
  });
  it("cockpit sem fonte: null, nunca zero", async () => {
    expect((await chamar("GET", "overview", A_ADMIN)).json.totals.leads).toBeNull();
  });
  it("CRM: criar, mover e isolamento entre empresas", async () => {
    const c = await chamar("POST", "crm/deals", A_MEDICO, { title: "Consulta", contact: "Ana", value: 300 });
    expect(c.status).toBe(200);
    expect((await chamar("PATCH", `crm/deals/${c.json.id}`, A_MEDICO, { stage: "proposta" })).json.stage).toBe("proposta");
    expect((await chamar("PATCH", `crm/deals/${c.json.id}`, A_MEDICO, { stage: "nada" })).status).toBe(400);
    expect((await chamar("GET", "crm", A_ADMIN)).json.deals).toHaveLength(1);
    // a empresa B não tem crm ativo; ativa e confirma que não enxerga o negócio da A
    await comEmpresa(state.pool, 2, (db) => gravarEstado(db, 2, "crm", "ativo", 1, "t"));
    expect((await chamar("GET", "crm", B_ADMIN)).json.deals).toEqual([]);
    expect((await chamar("PATCH", `crm/deals/${c.json.id}`, B_ADMIN, { stage: "fechado" })).status).toBe(404);
  });
  it("marca: médico cadastra mas não aprova; administrador aprova", async () => {
    const p = await chamar("POST", "brand/creatives", A_MEDICO, { title: "Peça", format: "Stories 9:16" });
    expect(p.status).toBe(200);
    expect((await chamar("PUT", `brand/creatives/${p.json.id}/approval`, A_MEDICO, { status: "aprovado" })).status).toBe(403);
    expect((await chamar("PUT", `brand/creatives/${p.json.id}/approval`, A_ADMIN, { status: "aprovado" })).json.status).toBe("aprovado");
  });
});
