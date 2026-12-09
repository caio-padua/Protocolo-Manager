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
const DONO = "1:dono:99", A_ADMIN = "1:admin:11", A_MEDICO = "1:medico:12", B_ADMIN = "2:admin:21", C_ADMIN = "3:admin:31";

beforeAll(async () => {
  banco = await startIsolatedPostgres(); state.pool = banco.pool;
  await q(`CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean, status text DEFAULT 'ATIVO');
    INSERT INTO empresas VALUES (1,'Clínica A',true),(2,'Clínica B',true),(3,'Clínica C',true);
    CREATE TABLE professionals(id integer PRIMARY KEY, empresa_id integer, active boolean DEFAULT true);
    CREATE TABLE professional_empresas(id serial PRIMARY KEY, professional_id integer, empresa_id integer);
    CREATE TABLE sessions(id serial PRIMARY KEY, empresa_id integer, scheduled_date text, status text, agenda_archived boolean NOT NULL DEFAULT false);
    CREATE TABLE clients(id integer PRIMARY KEY, empresa_id integer, nome text DEFAULT 'sintetico');`);
  for (const n of ["20261209-paxmkt-base.sql", "20261209-paxmkt-rls.sql", "20261209-paxmkt-v1.sql", "20261209-paxmkt-v11.sql", "20261209-paxmkt-credits.sql", "20261209-paxmkt-kaizen.sql", "20261209-paxmkt-agenda.sql"]) await q(migracao(n));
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

  it("Credits: só o dono lança; idempotente; estorno integral uma vez; sem saldo; imutável", async () => {
    const corpo = { key: "consumo-0001-abc", kind: "consumo", center: "traffic", description: "Teste", amount: 12.5 };
    expect((await chamar("POST", "credits", A_ADMIN, corpo)).status).toBe(403);
    expect((await chamar("POST", "credits", DONO, { ...corpo, amount: -1 })).status).toBe(400);
    const a = await chamar("POST", "credits", DONO, corpo);
    expect(a.status).toBe(200); expect(a.json.repeated).toBe(false);
    const b = await chamar("POST", "credits", DONO, corpo);
    expect(b.json.id).toBe(a.json.id); expect(b.json.repeated).toBe(true);
    expect((await chamar("POST", "credits", DONO, { ...corpo, amount: 99 })).status).toBe(409);
    const est = { key: "estorno-0001-abc", kind: "estorno", center: "traffic", description: "Estorno", reversesId: a.json.id };
    expect((await chamar("POST", "credits", DONO, { ...est, center: "crm" })).status).toBe(400);
    expect((await chamar("POST", "credits", DONO, est)).json.amount).toBe(12.5);
    expect((await chamar("POST", "credits", DONO, { ...est, key: "estorno-0002-abc" })).status).toBe(409);
    const ext = await chamar("GET", "credits", A_ADMIN);
    expect(ext.json.totalNet).toBe(0); expect(ext.json.custody).toBe(false); expect(ext.json.items).toHaveLength(2);
    expect((await chamar("GET", "credits", A_MEDICO)).status).toBe(403);
    expect((await chamar("GET", "credits", B_ADMIN)).json.items).toEqual([]); // isolamento
    await expect(q("UPDATE paxmkt_credito_lancamento SET valor_centavos=1")).rejects.toThrow(/imutavel/);
    await expect(q("DELETE FROM paxmkt_credito_lancamento")).rejects.toThrow(/imutavel/);
  });

  it("Licenciamento: administrador pede ativação uma vez; só o dono troca situação; fontes sempre desconectadas", async () => {
    const l = await chamar("GET", "licenca", A_MEDICO);
    expect(l.status).toBe(200); expect(l.json.modules.crm).toBe("ativo"); expect(l.json.subscription.invoices).toEqual([]);
    expect((await chamar("POST", "licenca/traffic/ativacao", A_MEDICO)).status).toBe(403);
    expect((await chamar("POST", "licenca/xyz/ativacao", A_ADMIN)).status).toBe(404);
    expect((await chamar("POST", "licenca/traffic/ativacao", A_ADMIN)).json.state).toBe("solicitado");
    expect((await chamar("POST", "licenca/traffic/ativacao", A_ADMIN)).status).toBe(409);
    expect((await chamar("PUT", "licenca/traffic", A_ADMIN, { state: "ativo" })).status).toBe(403);
    expect((await chamar("PUT", "licenca/traffic", DONO, { state: "banana" })).status).toBe(400);
    expect((await chamar("PUT", "licenca/traffic", DONO, { state: "ativo" })).json.state).toBe("ativo");
    expect((await chamar("GET", "traffic", A_ADMIN)).status).toBe(200); // passou a ter acesso
    const f = await chamar("GET", "fontes", A_ADMIN);
    expect(f.json.length).toBeGreaterThan(0); expect(f.json.every((x: any) => x.state === "desconectada")).toBe(true);
  });

  it("Kaizen: regras sobre dados reais, idempotente, decisão humana única e imutável, isolada", async () => {
    // A: crm ativo (negócio novo, parado há 10 dias) e traffic ativo (campanhas semeadas pelo dono do banco, como um conector faria)
    await q("UPDATE paxmkt_negocio SET estagio='novo', criado_em = now() - interval '10 days' WHERE empresa_id=1");
    await q(`INSERT INTO paxmkt_campanha (empresa_id,nome,canal,investimento_centavos,cliques,leads,fonte) VALUES
      (1,'Sem retorno','meta',50000,10,0,'t'),(1,'Barata1','meta',10000,10,10,'t'),(1,'Barata2','meta',10000,10,10,'t'),(1,'Cara','meta',100000,10,10,'t')`);
    const g = await chamar("POST", "kaizen/gerar", A_ADMIN);
    expect(g.status).toBe(200); expect(g.json.generated).toBe(3); // sem lead, CPL alto, negócios parados
    expect((await chamar("POST", "kaizen/gerar", A_ADMIN)).json).toEqual({ generated: 0, alreadyExisting: 3 });
    expect((await chamar("POST", "kaizen/gerar", A_MEDICO)).status).toBe(403);
    const lista = (await chamar("GET", "kaizen", A_MEDICO)).json;
    expect(lista.executes).toBe(false); expect(lista.items).toHaveLength(3);
    const id = lista.items[0].id;
    expect((await chamar("PUT", `kaizen/${id}/decisao`, A_MEDICO, { decision: "aprovada" })).status).toBe(403);
    expect((await chamar("PUT", `kaizen/${id}/decisao`, A_ADMIN, { decision: "recusada" })).status).toBe(400); // recusa exige motivo
    expect((await chamar("PUT", `kaizen/${id}/decisao`, A_ADMIN, { decision: "aprovada" })).json.status).toBe("aprovada");
    expect((await chamar("PUT", `kaizen/${id}/decisao`, A_ADMIN, { decision: "recusada", reason: "x" })).status).toBe(409);
    await expect(q("UPDATE paxmkt_proposta_kaizen SET status='proposta', decidido_em=NULL WHERE id=$1", [id])).rejects.toThrow(/imutavel/);
    expect((await chamar("GET", "kaizen", B_ADMIN)).json.items).toEqual([]);
    expect((await chamar("PUT", `kaizen/${id}/decisao`, B_ADMIN, { decision: "aprovada" })).status).toBe(404);
    expect((await chamar("POST", "kaizen", A_ADMIN, { module: "lead", title: "t", action: "a", key: "chave-manual-1" })).status).toBe(403); // lead não ativo
    expect((await chamar("POST", "kaizen", A_ADMIN, { module: "crm", title: "t", action: "a", key: "chave-manual-1" })).json.created).toBe(true);
    expect((await chamar("POST", "kaizen", A_ADMIN, { module: "crm", title: "t", action: "a", key: "chave-manual-1" })).json.created).toBe(false);
  });

  it("Agenda: só contagens da própria empresa, na janela; período inválido recusado", async () => {
    const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    await q("INSERT INTO sessions(empresa_id,scheduled_date,status) VALUES (1,$1,'scheduled'),(1,$1,'scheduled'),(1,$1,'cancelled'),(1,'2000-01-01','scheduled'),(2,$1,'scheduled')", [hoje]);
    await q("INSERT INTO sessions(empresa_id,scheduled_date,status,agenda_archived) VALUES (1,$1,'scheduled',true)", [hoje]); // arquivada não conta
    const a = await chamar("GET", "agenda?days=7", A_MEDICO);
    expect(a.status).toBe(200); expect(a.json.byStatus).toEqual({ scheduled: 2, cancelled: 1 }); expect(a.json.total).toBe(3); expect(a.json.attribution).toBe("none");
    expect((await chamar("GET", "agenda?days=0", A_MEDICO)).status).toBe(400);
    expect((await chamar("GET", "agenda", C_ADMIN)).status).toBe(403);
    expect((await chamar("GET", "agenda")).status).toBe(401);
  });

  it("regressões da revisão: ativação do 1º módulo não revoga a licença; Credits concorrente e descrição divergente", async () => {
    // empresa D: produto ativo, nenhum módulo em cobrança
    await q("INSERT INTO empresas VALUES (5,'Clínica D',true)");
    await comEmpresa(state.pool, 5, async (db) => { await definirLicenca(db, 5, "ativa", [], 1); });
    expect((await chamar("GET", "overview", "5:admin:51")).status).toBe(200);
    expect((await chamar("POST", "licenca/crm/ativacao", "5:admin:51")).status).toBe(201);
    expect((await chamar("GET", "overview", "5:admin:51")).status).toBe(200); // continua liberada
    // Credits: mesma chave em paralelo = um lançamento, os dois recebem 200
    const c = { key: "paralelo-0001-abc", kind: "consumo", center: "geral", description: "P", amount: 3 };
    const rs = await Promise.all([chamar("POST", "credits", DONO, c), chamar("POST", "credits", DONO, c), chamar("POST", "credits", DONO, c)]);
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(rs.filter((r) => r.json.repeated === false)).toHaveLength(1);
    expect((await chamar("POST", "credits", DONO, { ...c, description: "outra" })).status).toBe(409);
  });
});
