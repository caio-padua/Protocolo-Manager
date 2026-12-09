import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ get pool() { return state.pool; }, get db() { return null; } }));
process.env.PAXMKT_SERVICE_KEY = "chave-de-servico-de-teste-123";
process.env.SESSION_SECRET ??= "segredo-de-teste-de-sessao-colaborador";

import paxmktV1Router from "../routes/paxmkt-v1";
import { createCollaboratorToken } from "../lib/collaborator-auth";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
let server: Server; let base = "";
const q = (s: string, p: unknown[] = []) => state.pool.query(s, p);
const migracao = (n: string) => readFileSync(new URL(`../../../../lib/db/migrations/${n}`, import.meta.url), "utf8");
const tok = (id: number) => createCollaboratorToken({ professionalId: id, role: "executor", credentialVersion: 0 });
const KEY = process.env.PAXMKT_SERVICE_KEY!;
const chamar = async (m: string, c: string, token: string, corpo?: unknown) => {
  const r = await fetch(base + c, { method: m, headers: { "content-type": "application/json", "x-paxmkt-service-key": KEY, "x-paxmkt-contract": "v1", authorization: `Bearer ${token}` }, body: corpo ? JSON.stringify(corpo) : undefined });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const DONO = () => tok(6), ADMIN_A = () => tok(11), MEDICO_A = () => tok(12), ADMIN_B = () => tok(14);
const ativar = (empresa: number, m: string, estado = "ativo") => chamar("PUT", `/organizations/${empresa}/modules/${m}/license`, DONO(), { state: estado });

beforeAll(async () => {
  banco = await startIsolatedPostgres(); state.pool = banco.pool;
  await q(`CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean, status text DEFAULT 'ATIVO', cidade text, estado text, criado_em timestamptz DEFAULT '2026-01-15');
    INSERT INTO empresas(id,nome,ativa,cidade,estado) VALUES (1,'Clínica A',true,'São Paulo','SP'),(2,'Clínica B',true,'Santos','SP');
    CREATE TABLE professionals(id integer PRIMARY KEY, name text, category text, empresa_id integer, active boolean DEFAULT true, is_platform_owner boolean DEFAULT false, credential_version integer DEFAULT 0);
    INSERT INTO professionals VALUES (6,'Dono Teste','medico',1,true,true,0),(11,'Admin A','administrativo',1,true,false,0),(12,'Medico A','medico',1,true,false,0),(14,'Admin B','administrativo',2,true,false,0);
    CREATE TABLE professional_empresas(id serial PRIMARY KEY, professional_id integer, empresa_id integer);
    CREATE TABLE locations(id integer PRIMARY KEY, empresa_id integer, active text); CREATE TABLE location_professionals(professional_id integer, location_id integer);
    CREATE TABLE clients(id integer PRIMARY KEY, empresa_id integer, nome text);`);
  for (const n of ["20261209-paxmkt-base.sql", "20261209-paxmkt-rls.sql", "20261209-paxmkt-v1.sql", "20261209-paxmkt-v11.sql"]) { await q(migracao(n)); await q(migracao(n)); }
  const app = express(); app.use(express.json()); app.use("/api", paxmktV1Router);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as any).port}/api/paxmkt/v1`;
}, 90_000);
afterAll(async () => { server?.close(); if (banco) await banco.stop(); }, 60_000);

describe("v1.1: módulo precisa estar ATIVO", () => {
  it("sem licença, todas as leituras e escritas do módulo dão 403", async () => {
    for (const [m, c] of [["GET", "/modules/traffic/series"], ["GET", "/modules/traffic/campaigns"], ["GET", "/modules/lead/landing-pages"], ["GET", "/modules/lead/leads"], ["GET", "/modules/crm/deals"], ["GET", "/modules/brand/creatives"]])
      expect((await chamar(m, `/organizations/1${c}`, ADMIN_A())).status, c).toBe(403);
    expect((await chamar("POST", "/organizations/1/modules/crm/deals", ADMIN_A(), { title: "x", contact: "y" })).status).toBe(403);
  });
  it("solicitado ou em implantação ainda não libera", async () => {
    await ativar(1, "crm", "em_implantacao");
    expect((await chamar("GET", "/organizations/1/modules/crm/deals", ADMIN_A())).status).toBe(403);
  });
  it("sem sessão: 401; empresa alheia: 403", async () => {
    expect((await chamar("GET", "/organizations/1/overview", "")).status).toBe(401);
    expect((await chamar("GET", "/organizations/2/overview", MEDICO_A())).status).toBe(403);
  });
});

describe("v1.1: visão geral honesta", () => {
  it("sem fonte: totais null (nunca zero) e funil vazio", async () => {
    const r = await chamar("GET", "/organizations/1/overview", ADMIN_A());
    expect(r.status).toBe(200);
    expect(r.json.origin).toBe("manager");
    expect(r.json.data.totals).toEqual({ investimento: null, cliques: null, leads: null, agendamentos: null, atendimentos: null, receita: null });
    expect(r.json.data.funnel).toEqual([]);
  });
  it("período inválido é recusado", async () => {
    for (const d of ["0", "366", "-1", "abc", "1.5", ""]) expect((await chamar("GET", `/organizations/1/overview?days=${d}`, ADMIN_A())).status, d).toBe(400);
  });
  it("com série real: soma de verdade e CPL calculado; fora do período não entra", async () => {
    await q(`INSERT INTO paxmkt_serie_trafego (empresa_id,dia,investimento_centavos,cliques,leads,fonte) VALUES
      (1, current_date - 1, 100000, 500, 40, 'teste'), (1, current_date - 2, 50000, 250, 10, 'teste'), (1, current_date - 100, 999999, 9, 9, 'teste')`);
    const r = await chamar("GET", "/organizations/1/overview?days=30", ADMIN_A());
    expect(r.json.data.totals).toMatchObject({ investimento: 1500, cliques: 750, leads: 50, agendamentos: null });
    await ativar(1, "traffic");
    const s = await chamar("GET", "/organizations/1/modules/traffic/series?days=30", ADMIN_A());
    expect(s.json.data).toHaveLength(2);
    expect(s.json.data[1]).toMatchObject({ investimento: 1000, cliques: 500, leads: 40, cpl: 25 });
  });
});

describe("v1.1: CRM com mudança de etapa gravada", () => {
  it("cria, lista, move, fecha e a receita sai dos negócios fechados", async () => {
    await ativar(1, "crm");
    const c = await chamar("POST", "/organizations/1/modules/crm/deals", MEDICO_A(), { title: "Primeira consulta", contact: "Carlos", value: 480, note: "Respondido em 2 min" });
    expect(c.status).toBe(201);
    expect(c.json.data).toMatchObject({ title: "Primeira consulta", value: 480, stage: "novo" });
    const id = c.json.data.id;
    const l = await chamar("GET", "/organizations/1/modules/crm/deals", ADMIN_A());
    expect(l.json.data.stages.map((s: any) => s.id)).toEqual(["novo", "qualificando", "proposta", "fechado"]);
    expect(l.json.data.deals).toHaveLength(1);
    expect((await chamar("PATCH", `/organizations/1/modules/crm/deals/${id}`, MEDICO_A(), { stage: "qualificando" })).json.data.stage).toBe("qualificando");
    expect((await chamar("GET", "/organizations/1/overview", ADMIN_A())).json.data.totals.receita).toBeNull();
    await chamar("PATCH", `/organizations/1/modules/crm/deals/${id}`, ADMIN_A(), { stage: "fechado" });
    expect((await chamar("GET", "/organizations/1/overview", ADMIN_A())).json.data.totals.receita).toBe(480);
    const ev = await q(`SELECT acao FROM paxmkt_eventos WHERE empresa_id=1 AND acao='negocio_movido'`);
    expect(ev.rowCount).toBe(2);
    await chamar("PATCH", `/organizations/1/modules/crm/deals/${id}`, ADMIN_A(), { stage: "proposta" });
    expect((await q(`SELECT fechado_em FROM paxmkt_negocio WHERE id=$1`, [id])).rows[0].fechado_em).toBeNull();
  });
  it("entradas inválidas são recusadas sem gravar", async () => {
    const id = (await q(`SELECT id FROM paxmkt_negocio LIMIT 1`)).rows[0].id;
    expect((await chamar("PATCH", `/organizations/1/modules/crm/deals/${id}`, ADMIN_A(), { stage: "inventada" })).status).toBe(400);
    expect((await chamar("PATCH", `/organizations/1/modules/crm/deals/999999`, ADMIN_A(), { stage: "novo" })).status).toBe(404);
    expect((await chamar("PATCH", `/organizations/1/modules/crm/deals/abc`, ADMIN_A(), { stage: "novo" })).status).toBe(404);
    for (const corpo of [{ title: "", contact: "a" }, { title: "a", contact: "" }, { title: "a", contact: "b", value: -1 }, { title: "a", contact: "b", value: "10" }, { title: "a".repeat(201), contact: "b" }])
      expect((await chamar("POST", "/organizations/1/modules/crm/deals", ADMIN_A(), corpo)).status).toBe(400);
  });
  it("isolamento: empresa B não vê nem move negócio da A", async () => {
    await ativar(2, "crm");
    const id = (await q(`SELECT id FROM paxmkt_negocio WHERE empresa_id=1 LIMIT 1`)).rows[0].id;
    expect((await chamar("GET", "/organizations/2/modules/crm/deals", ADMIN_B())).json.data.deals).toEqual([]);
    expect((await chamar("PATCH", `/organizations/2/modules/crm/deals/${id}`, ADMIN_B(), { stage: "fechado" })).status).toBe(404);
    expect((await q(`SELECT estagio FROM paxmkt_negocio WHERE id=$1`, [id])).rows[0].estagio).toBe("proposta");
  });
  it("papéis da equipe PAXMKT: leitura e financeiro não escrevem", async () => {
    const { podeEscrever } = await import("../lib/paxmkt-v11");
    expect(podeEscrever({ corporate: true, papel: "leitura" })).toBe(false);
    expect(podeEscrever({ corporate: true, papel: "financeiro" })).toBe(false);
    expect(podeEscrever({ corporate: true, papel: "comercial" })).toBe(true);
    expect(podeEscrever({ corporate: false, papel: "colaborador" })).toBe(true);
  });
});

describe("v1.1: captação, marca e leads pessoais", () => {
  it("leads: vazio sem fonte, limite validado, leitura auditada, sem dado inventado", async () => {
    await ativar(1, "lead");
    expect((await chamar("GET", "/organizations/1/modules/lead/leads", ADMIN_A())).json.data).toEqual([]);
    for (const l of ["0", "101", "x"]) expect((await chamar("GET", `/organizations/1/modules/lead/leads?limit=${l}`, ADMIN_A())).status).toBe(400);
    await q(`INSERT INTO paxmkt_lead (empresa_id,nome,local,pagina,origem,nota,fonte) VALUES (1,'Maria','Moema','Primeira consulta','Google Ads',92,'teste'),(2,'Outra','X','Y','Z',10,'teste')`);
    const r = await chamar("GET", "/organizations/1/modules/lead/leads?limit=20", ADMIN_A());
    expect(r.json.data).toHaveLength(1);
    expect(r.json.data[0]).toMatchObject({ name: "Maria", score: 92, origin: "Google Ads" });
    expect((await q(`SELECT 1 FROM paxmkt_eventos WHERE empresa_id=1 AND acao='leads_lidos'`)).rowCount).toBeGreaterThan(0);
    expect((await chamar("GET", "/organizations/1/modules/lead/landing-pages", ADMIN_A())).json.data).toEqual([]);
  });
  it("criativos: cadastro, aprovação só por titular, gestor ou equipe; colaborador não aprova", async () => {
    await ativar(1, "brand");
    expect((await chamar("POST", "/organizations/1/modules/brand/creatives", MEDICO_A(), { title: "Peça", format: "Feed 1:1" })).status).toBe(201);
    expect((await chamar("POST", "/organizations/1/modules/brand/creatives", MEDICO_A(), { title: "Peça", format: "Outro" })).status).toBe(400);
    const lista = (await chamar("GET", "/organizations/1/modules/brand/creatives", ADMIN_A())).json.data;
    expect(lista[0]).toMatchObject({ status: "em_revisao", previewUrl: null, downloadUrl: null });
    const id = lista[0].id;
    expect((await chamar("PUT", `/organizations/1/modules/brand/creatives/${id}/approval`, MEDICO_A(), { status: "aprovado" })).status).toBe(403);
    expect((await chamar("PUT", `/organizations/1/modules/brand/creatives/${id}/approval`, ADMIN_A(), { status: "vale" })).status).toBe(400);
    expect((await chamar("PUT", `/organizations/1/modules/brand/creatives/${id}/approval`, ADMIN_A(), { status: "aprovado" })).json.data.status).toBe("aprovado");
    expect((await chamar("PUT", `/organizations/1/modules/brand/creatives/${id}/approval`, ADMIN_B(), { status: "aprovado" })).status).toBe(403);
  });
});

describe("v1.1: catálogo e Painel Master", () => {
  it("catálogo vem do servidor em reais", async () => {
    const r = await chamar("GET", "/catalog", ADMIN_A());
    expect(r.json.data.version).toBe("2026-12-v1");
    expect(r.json.data.modules.find((m: any) => m.id === "traffic")).toEqual({ id: "traffic", setup: 1500, monthly: 2500 });
    expect(r.json.data.discounts).toContainEqual({ minModules: 4, percent: 18 });
  });
  it("corporate: resumo, fontes e fila só para a equipe; cliente recebe 403", async () => {
    for (const c of ["/corporate/summary", "/corporate/sources", "/corporate/activation-requests"]) {
      expect((await chamar("GET", c, ADMIN_A())).status, c).toBe(403);
      expect((await chamar("GET", c, DONO())).status, c).toBe(200);
    }
    const s = (await chamar("GET", "/corporate/summary", DONO())).json.data;
    expect(s.clients).toBe(2);
    expect(s.activeModules).toBe(5);
    expect(typeof s.monthlyRevenue).toBe("number");
    const src = (await chamar("GET", "/corporate/sources", DONO())).json.data;
    expect(src.every((f: any) => f.state === "desconectada" && f.organizationId)).toBe(true);
  });
  it("fila de pedidos mostra só solicitados", async () => {
    await ativar(2, "lead", "solicitado");
    const f = (await chamar("GET", "/corporate/activation-requests", DONO())).json.data;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ organizationId: "2", module: "lead" });
  });
});

