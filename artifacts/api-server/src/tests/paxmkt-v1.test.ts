import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ pool: null as any, login: null as any }));
vi.mock("@workspace/db", () => ({ get pool() { return state.pool; }, get db() { return null; } }));
process.env.PAXMKT_SERVICE_KEY = "chave-de-servico-de-teste-123";
process.env.SESSION_SECRET ??= "segredo-de-teste-de-sessao-colaborador";

import paxmktV1Router from "../routes/paxmkt-v1";
import { createCollaboratorToken } from "../lib/collaborator-auth";
import { comEmpresa } from "../lib/paxmkt";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
let server: Server; let loginServer: Server; let base = "";
const q = (s: string, p: unknown[] = []) => state.pool.query(s, p);
const migracao = (n: string) => readFileSync(new URL(`../../../../lib/db/migrations/${n}`, import.meta.url), "utf8");
const tok = (id: number, cv = 0) => createCollaboratorToken({ professionalId: id, role: "executor", credentialVersion: cv });
const KEY = process.env.PAXMKT_SERVICE_KEY!;
const chamar = async (m: string, c: string, o: { token?: string; key?: string | null; contrato?: string | null; corpo?: unknown } = {}) => {
  const h: Record<string, string> = { "content-type": "application/json" };
  if (o.key !== null) h["x-paxmkt-service-key"] = o.key ?? KEY;
  if (o.contrato !== null) h["x-paxmkt-contract"] = o.contrato ?? "v1";
  if (o.token) h.authorization = `Bearer ${o.token}`;
  const r = await fetch(base + c, { method: m, headers: h, body: o.corpo ? JSON.stringify(o.corpo) : undefined });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
// 6 dono | 11 admin da A | 12 médico da A | 14 admin da B com vínculo extra na A | 13 inativo
beforeAll(async () => {
  banco = await startIsolatedPostgres(); state.pool = banco.pool;
  await q(`CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean, status text DEFAULT 'ATIVO', cidade text, estado text, criado_em timestamptz DEFAULT '2026-01-15');
    INSERT INTO empresas(id,nome,ativa,cidade,estado) VALUES (1,'Clínica A',true,'São Paulo','SP'),(2,'Clínica B',true,'Santos','SP'),(3,'Clínica C',true,'Campinas','SP'),(4,'Inativa',false,'X','SP');
    CREATE TABLE professionals(id integer PRIMARY KEY, name text, category text, empresa_id integer, active boolean DEFAULT true, is_platform_owner boolean DEFAULT false, credential_version integer DEFAULT 0);
    INSERT INTO professionals VALUES (6,'Dono Teste','medico',1,true,true,0),(11,'Admin A','administrativo',1,true,false,0),(12,'Medico A','medico',1,true,false,0),(14,'Admin B','administrativo',2,true,false,0),(13,'Inativo','medico',1,false,false,0);
    CREATE TABLE professional_empresas(id serial PRIMARY KEY, professional_id integer, empresa_id integer);
    INSERT INTO professional_empresas(professional_id,empresa_id) VALUES (14,1);
    CREATE TABLE locations(id integer PRIMARY KEY, empresa_id integer, active text); CREATE TABLE location_professionals(professional_id integer, location_id integer);
    CREATE TABLE clients(id integer PRIMARY KEY, empresa_id integer, nome text);`);
  for (const n of ["20261209-paxmkt-base.sql", "20261209-paxmkt-rls.sql", "20261209-paxmkt-v1.sql"]) { await q(migracao(n)); await q(migracao(n)); }
  const app = express(); app.use(express.json()); app.use("/api", paxmktV1Router);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as any).port}/api/paxmkt/v1`;
  // Login oficial simulado (o real tem testes próprios): devolve token para a senha certa.
  const l = express(); l.use(express.json());
  l.post("/api/collaborator/login", (req, res) => {
    if (req.body.password === "senha-certa" && req.body.identifier === "admin.a@teste") res.json({ token: tok(11) });
    else if (req.body.password === "trocar") res.json({ mustChangePassword: true });
    else if (req.body.password === "bloq") res.status(429).json({ error: "bloqueado" });
    else res.status(401).json({ error: "x" });
  });
  await new Promise<void>((ok) => { loginServer = l.listen(0, () => ok()); });
  process.env.PORT = String((loginServer.address() as any).port);
}, 90_000);
afterAll(async () => { server?.close(); loginServer?.close(); if (banco) await banco.stop(); }, 60_000);

describe("v1: credencial de serviço e versão antes de tudo", () => {
  it("sem chave, chave errada ou contrato errado: nada passa", async () => {
    expect((await chamar("GET", "/session", { key: null })).status).toBe(403);
    expect((await chamar("GET", "/session", { key: "outra-chave-qualquer-123" })).status).toBe(403);
    expect((await chamar("GET", "/session", { contrato: "v2" })).status).toBe(400);
    expect((await chamar("GET", "/organizations", { token: tok(6), key: "errada-errada-errada" })).status).toBe(403);
  });
  it("verificação do PAXMKT: GET /session sem Authorization = 401", async () => {
    expect((await chamar("GET", "/session")).status).toBe(401);
  });
  it("serviço sem chave configurada falha fechado (503)", async () => {
    const guardada = process.env.PAXMKT_SERVICE_KEY; process.env.PAXMKT_SERVICE_KEY = "curta";
    try { expect((await chamar("GET", "/session")).status).toBe(503); } finally { process.env.PAXMKT_SERVICE_KEY = guardada; }
  });
  it("sem sessão, todas as rotas protegidas dão 401", async () => {
    for (const [m, c] of [["GET", "/organizations"], ["GET", "/organizations/1"], ["POST", "/organizations/1/modules/traffic/activation-requests"], ["PUT", "/organizations/1/modules/traffic/license"], ["GET", "/organizations/1/sources"], ["GET", "/organizations/1/growth-plan"], ["GET", "/organizations/1/modules/traffic/metrics"], ["GET", "/organizations/1/subscription"], ["DELETE", "/session"]])
      expect((await chamar(m, c)).status, `${m} ${c}`).toBe(401);
    expect((await chamar("GET", "/organizations", { token: "lixo" })).status).toBe(401);
  });
});

describe("v1: login, sessão e encerramento", () => {
  it("login devolve token e validade sem envelope; senhas erradas, bloqueio e troca obrigatória são recusados", async () => {
    const ok = await chamar("POST", "/session", { corpo: { email: "admin.a@teste", password: "senha-certa" } });
    expect(ok.status).toBe(200); expect(typeof ok.json.token).toBe("string"); expect(ok.json.data).toBeUndefined();
    expect(new Date(ok.json.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect((await chamar("POST", "/session", { corpo: { email: "admin.a@teste", password: "errada" } })).status).toBe(401);
    expect((await chamar("POST", "/session", { corpo: { email: "admin.a@teste", password: "bloq" } })).status).toBe(403);
    expect((await chamar("POST", "/session", { corpo: { email: "admin.a@teste", password: "trocar" } })).status).toBe(403);
    expect((await chamar("POST", "/session", { corpo: { email: "", password: "" } })).status).toBe(400);
  });
  it("papéis: dono = corporate/proprietario; admin = titular da própria e gestor da vinculada; médico = colaborador", async () => {
    const e = (await chamar("GET", "/session", { token: tok(6) })).json;
    expect(e).toMatchObject({ origin: "manager", data: { kind: "corporate", name: "Dono Teste", role: "proprietario" } });
    expect(Number.isNaN(Date.parse(e.updatedAt))).toBe(false);
    expect((await chamar("GET", "/session", { token: tok(14) })).json.data).toEqual({ kind: "client", name: "Admin B", memberships: [{ organizationId: "2", role: "titular" }, { organizationId: "1", role: "gestor" }] });
    expect((await chamar("GET", "/session", { token: tok(12) })).json.data.memberships).toEqual([{ organizationId: "1", role: "colaborador" }]);
  });
  it("sessão é relida a cada chamada: inativo ou senha trocada (versão) derruba na hora", async () => {
    expect((await chamar("GET", "/session", { token: tok(13) })).status).toBe(401);
    expect((await chamar("GET", "/session", { token: tok(12, 5) })).status).toBe(401);
  });
  it("DELETE /session (204) invalida só aquele token", async () => {
    const t = tok(12), outro = tok(11);
    expect((await chamar("GET", "/session", { token: t })).status).toBe(200);
    expect((await chamar("DELETE", "/session", { token: t })).status).toBe(204);
    expect((await chamar("GET", "/session", { token: t })).status).toBe(401);
    expect((await chamar("GET", "/session", { token: outro })).status).toBe(200);
  });
});

describe("v1: empresas e isolamento", () => {
  it("cliente vê só as suas; corporate vê todas as ativas; forma exata do contrato", async () => {
    const a = (await chamar("GET", "/organizations", { token: tok(11) })).json.data;
    expect(a.map((o: any) => o.id)).toEqual(["1"]);
    expect(a[0]).toEqual({ id: "1", name: "Clínica A", legalType: "pj", categories: ["outras"], city: "São Paulo, SP", since: "jan/2026", licenses: { traffic: "nao_contratado", lead: "nao_contratado", crm: "nao_contratado", brand: "nao_contratado" } });
    expect((await chamar("GET", "/organizations", { token: tok(14) })).json.data.map((o: any) => o.id)).toEqual(["2", "1"]);
    expect((await chamar("GET", "/organizations", { token: tok(6) })).json.data.map((o: any) => o.id)).toEqual(["1", "2", "3"]);
  });
  it("empresa sem vínculo = 403 (sem revelar existência); corporate em inexistente/inativa/inválida = 404", async () => {
    for (const id of ["2", "3", "4", "99", "abc"]) expect((await chamar("GET", `/organizations/${id}`, { token: tok(11) })).status, id).toBe(403);
    for (const id of ["4", "99", "abc", "-1"]) expect((await chamar("GET", `/organizations/${id}`, { token: tok(6) })).status, id).toBe(404);
    expect((await chamar("GET", "/organizations/3", { token: tok(6) })).status).toBe(200);
  });
});

describe("v1: licenças, pedidos de ativação e papéis", () => {
  const ped = (t: number, org: string, mod = "traffic") => chamar("POST", `/organizations/${org}/modules/${mod}/activation-requests`, { token: tok(t), corpo: {} });
  const trocar = (t: number, org: string, state: unknown, mod = "traffic") => chamar("PUT", `/organizations/${org}/modules/${mod}/license`, { token: tok(t), corpo: { state } });
  it("titular pede ativação: vira 'solicitado'; repetir = 409; colaborador = 403; outra empresa = 403", async () => {
    expect((await ped(12, "1")).status).toBe(403);
    expect((await ped(11, "2")).status).toBe(403);
    const r = await ped(11, "1"); expect(r.status).toBe(201); expect(r.json.data).toBe("solicitado");
    expect((await ped(11, "1")).status).toBe(409);
    expect((await ped(14, "1", "lead")).status).toBe(201); // gestor da A
    expect((await ped(11, "1", "inventado")).status).toBe(404);
  });
  it("só a equipe PAXMKT troca licença; estado inválido = 400; cliente = 403", async () => {
    expect((await trocar(11, "1", "ativo")).status).toBe(403);
    expect((await trocar(6, "1", "gratis")).status).toBe(400);
    expect((await trocar(6, "99", "ativo")).status).toBe(404);
    expect((await trocar(6, "1", "em_implantacao")).json.data).toBe("em_implantacao");
  });
  it("cenários reversíveis ativo, suspenso e não contratado; a base anterior acompanha (uma só verdade)", async () => {
    await trocar(6, "1", "ativo");
    expect((await chamar("GET", "/organizations/1", { token: tok(11) })).json.data.licenses).toMatchObject({ traffic: "ativo", lead: "solicitado" });
    const antiga = async (e: number) => (await comEmpresa(state.pool, e, (db) => db.query(`SELECT status, submodulos FROM paxmkt_licencas WHERE empresa_id=$1`, [e]))).rows[0];
    expect(await antiga(1)).toMatchObject({ status: "ativa", submodulos: ["paxtraffic"] });
    await trocar(6, "1", "suspenso");
    expect((await chamar("GET", "/organizations/1", { token: tok(11) })).json.data.licenses.traffic).toBe("suspenso");
    await trocar(6, "1", "nao_contratado");
    expect((await chamar("GET", "/organizations/1", { token: tok(11) })).json.data.licenses.traffic).toBe("nao_contratado");
    expect((await antiga(1)).status).toBe("revogada");
  });
  it("RLS: a empresa B não enxerga licença da A nem pelo banco", async () => {
    const rows = (await comEmpresa(state.pool, 2, (db) => db.query(`SELECT * FROM paxmkt_licenca_modulo`))).rows;
    expect(rows.every((r: any) => r.empresa_id === 2)).toBe(true);
    await expect(comEmpresa(state.pool, 2, (db) => db.query(`INSERT INTO paxmkt_licenca_modulo(empresa_id,modulo,estado) VALUES (1,'crm','ativo')`))).rejects.toThrow(/row-level security/);
  });
  it("auditoria: cada mudança deixa evento", async () => {
    const n = (await state.pool.query(`SELECT count(*)::int n FROM paxmkt_eventos WHERE empresa_id=1 AND acao IN ('ativacao_solicitada','licenca_alterada')`)).rows[0].n;
    expect(n).toBeGreaterThanOrEqual(6);
  });
});

describe("v1: fontes, plano, indicadores e assinatura (nada inventado)", () => {
  const tk = { token: "" };
  it("fontes: catálogo todo desconectado (nenhum conector simulado como ativo)", async () => {
    const r = await chamar("GET", "/organizations/1/sources", { token: tok(11) });
    expect(r.json.data.length).toBeGreaterThan(5);
    expect(r.json.data.every((f: any) => f.state === "desconectada" && f.id && f.name && f.scope && f.purpose)).toBe(true);
  });
  it("plano de crescimento e indicadores: vazios, sem exemplo; módulo inválido = 404; sem vínculo = 403", async () => {
    expect((await chamar("GET", "/organizations/1/growth-plan", { token: tok(11) })).json.data).toEqual([]);
    expect((await chamar("GET", "/organizations/1/modules/crm/metrics", { token: tok(11) })).json.data).toEqual({ figures: [] });
    expect((await chamar("GET", "/organizations/1/modules/xx/metrics", { token: tok(11) })).status).toBe(404);
    expect((await chamar("GET", "/organizations/2/sources", { token: tok(11) })).status).toBe(403);
    void tk;
  });
  it("assinatura: preço calculado no servidor; 10% para 2 ou 3 módulos e 18% para 4; vazia sem módulo", async () => {
    const sub = async () => (await chamar("GET", "/organizations/3/subscription", { token: tok(6) })).json.data;
    expect(await sub()).toEqual({ modules: [], monthly: 0, invoices: [] });
    const set = (m: string, s: string) => chamar("PUT", `/organizations/3/modules/${m}/license`, { token: tok(6), corpo: { state: s } });
    await set("traffic", "ativo"); expect((await sub()).monthly).toBe(2500);                       // 1 módulo: sem desconto
    await set("lead", "em_implantacao"); expect((await sub()).monthly).toBe(3330); // 2 módulos: 10%
    await set("crm", "suspenso"); expect((await sub()).monthly).toBe(4680);         // 3 módulos: 10%
    await set("brand", "ativo"); expect((await sub()).monthly).toBe(6068);                            // 4 módulos: 18% (valor do pacote)
    await set("brand", "solicitado"); expect((await sub()).modules).toEqual(["traffic", "lead", "crm"]);  // solicitado não cobra
  });
});
