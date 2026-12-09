// P0: a licença geral e a licença por módulo têm UMA regra efetiva (as duas precisam estar ativas), vale nas duas interfaces
// (painel do PAXMED e API v1 do Lovable), serializa alterações por empresa e não deixa acesso residual. PostgreSQL real e HTTP real.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ get pool() { return state.pool; }, get db() { return null; } }));
process.env.PAXMKT_SERVICE_KEY = "chave-de-servico-de-teste-123";
process.env.SESSION_SECRET ??= "segredo-de-teste-de-sessao-colaborador";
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
import paxmktV1Router from "../routes/paxmkt-v1";
import { createCollaboratorToken } from "../lib/collaborator-auth";
import { comEmpresa, definirLicenca } from "../lib/paxmkt";
import { exigirModuloAtivo } from "../lib/paxmkt-v11";
import { gravarEstado } from "../lib/paxmkt-v1";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
let server: Server; let base = "";
const q = (s: string, p: unknown[] = []) => state.pool.query(s, p);
const migracao = (n: string) => readFileSync(new URL(`../../../../lib/db/migrations/${n}`, import.meta.url), "utf8");
const tok = (id: number) => createCollaboratorToken({ professionalId: id, role: "executor", credentialVersion: 0 });
const KEY = process.env.PAXMKT_SERVICE_KEY!;
const v1 = async (m: string, c: string, token: string, corpo?: unknown) => {
  const r = await fetch(`${base}/api/paxmkt/v1${c}`, { method: m, headers: { "content-type": "application/json", "x-paxmkt-service-key": KEY, "x-paxmkt-contract": "v1", authorization: `Bearer ${token}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const painel = async (m: string, c: string, quem: string, corpo?: unknown) => {
  const r = await fetch(`${base}/api/paxmkt/${c}`, { method: m, headers: { "content-type": "application/json", "x-teste": quem }, body: corpo ? JSON.stringify(corpo) : undefined });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const DONO = "1:dono:6", ADMIN = "1:admin:11";
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  banco = await startIsolatedPostgres(); state.pool = banco.pool;
  await q(`CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean, status text DEFAULT 'ATIVO', cidade text, estado text, criado_em timestamptz DEFAULT '2026-01-15');
    INSERT INTO empresas(id,nome,ativa,cidade,estado) VALUES (1,'Clínica A',true,'São Paulo','SP'),(2,'Clínica B',true,'Santos','SP');
    CREATE TABLE professionals(id integer PRIMARY KEY, name text, category text, empresa_id integer, active boolean DEFAULT true, is_platform_owner boolean DEFAULT false, credential_version integer DEFAULT 0);
    INSERT INTO professionals VALUES (6,'Dono','medico',1,true,true,0),(11,'Admin A','administrativo',1,true,false,0);
    CREATE TABLE professional_empresas(id serial PRIMARY KEY, professional_id integer, empresa_id integer);
    CREATE TABLE locations(id integer PRIMARY KEY, empresa_id integer, active text); CREATE TABLE location_professionals(professional_id integer, location_id integer);
    CREATE TABLE sessions(id serial PRIMARY KEY, empresa_id integer, scheduled_date text, status text, agenda_archived boolean NOT NULL DEFAULT false);
    CREATE TABLE clients(id integer PRIMARY KEY, empresa_id integer, nome text);`);
  for (const n of ["20261209-paxmkt-base.sql", "20261209-paxmkt-rls.sql", "20261209-paxmkt-v1.sql", "20261209-paxmkt-v11.sql", "20261209-paxmkt-credits.sql", "20261209-paxmkt-kaizen.sql", "20261209-paxmkt-agenda.sql"]) await q(migracao(n));
  const app = express(); app.use(express.json()); app.use("/api", paxmktRouter); app.use("/api", paxmktV1Router);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as any).port}`;
}, 90_000);
afterAll(async () => { server?.close(); if (banco) await banco.stop(); }, 60_000);

const preparar = async () => {
  await comEmpresa(state.pool, 1, async (db) => { await definirLicenca(db, 1, "ativa", ["paxcrm"], 6); await gravarEstado(db, 1, "crm", "ativo", 6, "t"); });
};

describe("P0: licença geral e por módulo, uma regra efetiva nas duas interfaces", () => {
  it("revogação geral fecha a API v1 (dados e visão geral) e o painel; reativar reabre", async () => {
    await preparar();
    expect((await v1("GET", "/organizations/1/modules/crm/deals", tok(6))).status).toBe(200);
    expect((await v1("GET", "/organizations/1/overview", tok(6))).status).toBe(200);
    expect((await painel("PUT", "licenca/1", DONO, { status: "revogada", submodulos: [] })).status).toBe(200);
    for (const c of ["/modules/crm/deals", "/overview"]) expect((await v1("GET", `/organizations/1${c}`, tok(6))).status, `v1 ${c}`).toBe(403);
    expect((await v1("POST", "/organizations/1/modules/crm/deals", tok(6), { title: "x", contact: "y" })).status).toBe(403);
    for (const c of ["painel/crm", "painel/overview"]) expect((await painel("GET", c, ADMIN)).status, c).toBe(403);
    expect((await painel("PUT", "licenca/1", DONO, { status: "ativa", submodulos: ["paxcrm"] })).status).toBe(200);
    expect((await v1("GET", "/organizations/1/modules/crm/deals", tok(6))).status).toBe(200);
  });
  it("licença geral ativa sem o submódulo na lista não libera o módulo (interseção, falha fechada)", async () => {
    await painel("PUT", "licenca/1", DONO, { status: "ativa", submodulos: ["paxlead"] });
    expect((await v1("GET", "/organizations/1/modules/crm/deals", tok(6))).status).toBe(403);
    expect((await painel("GET", "painel/crm", ADMIN)).status).toBe(403);
  });
  it("mexer em módulo NÃO desfaz uma revogação geral", async () => {
    await painel("PUT", "licenca/1", DONO, { status: "revogada", submodulos: [] });
    await v1("POST", "/organizations/1/modules/traffic/activation-requests", tok(11));
    await v1("PUT", "/organizations/1/modules/lead/license", tok(6), { state: "ativo" });
    const l = (await q(`SELECT status FROM paxmkt_licencas WHERE empresa_id=1`)).rows[0];
    expect(l.status).toBe("revogada");
    expect((await v1("GET", "/organizations/1/overview", tok(6))).status).toBe(403);
  });
  it("corrida: revogação espera a leitura em andamento e, depois dela, nenhum acesso residual", async () => {
    await painel("PUT", "licenca/1", DONO, { status: "ativa", submodulos: ["paxcrm", "paxlead"] });
    let revogou = false; let revogacao: Promise<unknown> | null = null;
    await comEmpresa(state.pool, 1, async (db) => {
      await exigirModuloAtivo(db, 1, "crm"); // leitura autorizada, transação ainda aberta
      revogacao = comEmpresa(state.pool, 1, (d2) => definirLicenca(d2, 1, "revogada", [], 6)).then(() => { revogou = true; });
      await dormir(400);
      expect(revogou).toBe(false); // a revogação aguarda: não há janela entre autorizar e ler
    });
    await revogacao;
    expect(revogou).toBe(true);
    await expect(comEmpresa(state.pool, 1, (db) => exigirModuloAtivo(db, 1, "crm"))).rejects.toMatchObject({ status: 403 });
  });
  it("alterações simultâneas de licença da mesma empresa são serializadas e terminam coerentes", async () => {
    await painel("PUT", "licenca/1", DONO, { status: "ativa", submodulos: ["paxcrm"] });
    const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => v1("PUT", "/organizations/1/modules/crm/license", tok(6), { state: i % 2 ? "ativo" : "suspenso" })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    const m = (await q(`SELECT estado FROM paxmkt_licenca_modulo WHERE empresa_id=1 AND modulo='crm'`)).rows[0].estado;
    const g = (await q(`SELECT status FROM paxmkt_licencas WHERE empresa_id=1`)).rows[0].status;
    expect(["ativo", "suspenso"]).toContain(m); expect(g).toBe("ativa"); // suspenso ainda conta na mensalidade: licença geral permanece ativa
  });
});
