import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { readFileSync } from "node:fs";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ get pool() { return state.pool; }, get db() { return null; } }));
// Autenticação SIMULADA só neste teste: sem cabeçalho = 401 (como o requireCollaborator real); com cabeçalho monta o contexto.
// O contexto real da clínica (tenantContext.ts) tem os seus próprios testes e NÃO é provado aqui.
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
import { comEmpresa, temAcesso } from "../lib/paxmkt";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
let server: Server; let base = "";
const q = (s: string, p: unknown[] = []) => state.pool.query(s, p);
const migracao = (n: string) => readFileSync(new URL(`../../../../lib/db/migrations/${n}`, import.meta.url), "utf8");
const chamar = async (metodo: string, caminho: string, quem?: string, corpo?: unknown) => {
  const r = await fetch(base + caminho, { method: metodo, headers: { "content-type": "application/json", ...(quem ? { "x-teste": quem } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) as any };
};
// quem = empresa:perfil:profissional
const A_ADMIN = "1:admin:11", A_MEDICO = "1:medico:12", B_ADMIN = "2:admin:21", SEM_LICENCA_ADMIN = "3:admin:31", DONO = "1:dono:99";

beforeAll(async () => {
  banco = await startIsolatedPostgres(); state.pool = banco.pool;
  await q(`CREATE TABLE empresas(id integer PRIMARY KEY, nome text, ativa boolean, status text DEFAULT 'ATIVO');
    INSERT INTO empresas VALUES (1,'Clínica A',true),(2,'Clínica B',true),(3,'Clínica C',true),(4,'Inativa',false);
    CREATE TABLE professionals(id integer PRIMARY KEY, empresa_id integer, active boolean DEFAULT true);
    INSERT INTO professionals VALUES (11,1,true),(12,1,true),(21,2,true),(31,3,true),(13,1,false),(14,2,true);
    CREATE TABLE professional_empresas(id serial PRIMARY KEY, professional_id integer, empresa_id integer);
    INSERT INTO professional_empresas(professional_id,empresa_id) VALUES (14,1);
    CREATE TABLE clients(id integer PRIMARY KEY, empresa_id integer, nome text DEFAULT 'sintetico');
    INSERT INTO clients VALUES (101,1),(201,2);`);
  for (const n of ["20261209-paxmkt-base.sql", "20261209-paxmkt-rls.sql"]) { await q(migracao(n)); await q(migracao(n)); } // idempotentes
  const app = express(); app.use(express.json()); app.use("/api", paxmktRouter); app.use("/api", paxmktV1Router);
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as any).port}/api`;
}, 90_000);
afterAll(async () => { server?.close(); if (banco) await banco.stop(); }, 60_000);

describe("PAXMKT: bloqueado por padrão e sem login", () => {
  it("sem login: 401 em todas as rotas", async () => {
    for (const [m, c] of [["GET", "/paxmkt/entrada"], ["GET", "/paxmkt/licenca"], ["GET", "/paxmkt/categorias"], ["GET", "/paxmkt/perfil"], ["GET", "/paxmkt/acessos"], ["POST", "/paxmkt/acessos"], ["PUT", "/paxmkt/licenca/1"]])
      expect((await chamar(m, c)).status, `${m} ${c}`).toBe(401);
  });
  it("com login e sem licença: 403 e a tela de situação diz 'não contratado'", async () => {
    expect((await chamar("GET", "/paxmkt/entrada", A_ADMIN)).status).toBe(403);
    expect((await chamar("GET", "/paxmkt/perfil", A_ADMIN)).status).toBe(403);
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 11 })).status).toBe(403);
    expect((await chamar("GET", "/paxmkt/licenca", A_ADMIN)).json).toEqual({ contratado: false, submodulos: [] });
  });
  it("dono da plataforma também não tem atalho: precisa de licença da empresa selecionada", async () => {
    expect((await chamar("GET", "/paxmkt/entrada", DONO)).status).toBe(403);
  });
});

describe("licença: só o dono concede e revoga", () => {
  it("administrador de clínica não concede nem para si", async () => {
    expect((await chamar("PUT", "/paxmkt/licenca/1", A_ADMIN, { status: "ativa", submodulos: [] })).status).toBe(403);
  });
  it("entradas inválidas e empresa inativa são recusadas", async () => {
    expect((await chamar("PUT", "/paxmkt/licenca/1", DONO, { status: "ativa", submodulos: ["inventado"] })).status).toBe(400);
    expect((await chamar("PUT", "/paxmkt/licenca/1", DONO, { status: "gratis" })).status).toBe(400);
    expect((await chamar("PUT", "/paxmkt/licenca/4", DONO, { status: "ativa", submodulos: [] })).status).toBe(404);
    expect((await chamar("PUT", "/paxmkt/licenca/99", DONO, { status: "ativa", submodulos: [] })).status).toBe(404);
  });
  it("concede para A e B; C continua bloqueada; entrada mostra os quatro nomes sem inventar dado", async () => {
    expect((await chamar("PUT", "/paxmkt/licenca/1", DONO, { status: "ativa", submodulos: ["paxlead", "paxcrm"] })).status).toBe(200);
    expect((await chamar("PUT", "/paxmkt/licenca/2", DONO, { status: "ativa", submodulos: [] })).status).toBe(200);
    const e = await chamar("GET", "/paxmkt/entrada", A_MEDICO);
    expect(e.status).toBe(200);
    expect(e.json.submodulos.map((s: any) => [s.nome, s.contratado, s.estado])).toEqual([
      ["PAXTRAFFIC", false, "em_construcao"], ["PAXLEAD", true, "em_construcao"], ["PAXCRM", true, "em_construcao"], ["PAXBRAND", false, "em_construcao"]]);
    expect(JSON.stringify(e.json)).not.toMatch(/preco|valor|metric|cliente/i);
    expect((await chamar("GET", "/paxmkt/entrada", SEM_LICENCA_ADMIN)).status).toBe(403);
  });
});

describe("tela central: o que a API devolve por empresa", () => {
  it("licença e módulos de A e de B são independentes (nada de A aparece para B)", async () => {
    // Estado neste ponto: A tem paxlead+paxcrm; B tem licença sem módulos; C sem licença.
    expect((await chamar("GET", "/paxmkt/licenca", A_MEDICO)).json).toEqual({ contratado: true, submodulos: ["paxlead", "paxcrm"] });
    expect((await chamar("GET", "/paxmkt/licenca", B_ADMIN)).json).toEqual({ contratado: true, submodulos: [] });
    expect((await chamar("GET", "/paxmkt/licenca", SEM_LICENCA_ADMIN)).json).toEqual({ contratado: false, submodulos: [] });
    const b = await chamar("GET", "/paxmkt/entrada", B_ADMIN);
    expect(b.json.empresaId).toBe(2);
    expect(b.json.submodulos.every((s: any) => s.contratado === false && s.estado === "em_construcao")).toBe(true);
  });
  it("qualquer perfil logado da empresa licenciada vê a entrada; sem login nada", async () => {
    expect((await chamar("GET", "/paxmkt/entrada", "1:recepcionista:15")).status).toBe(200);
    expect((await chamar("GET", "/paxmkt/entrada")).status).toBe(401);
    expect((await chamar("GET", "/paxmkt/licenca")).status).toBe(401);
  });
});

describe("perfil e categorias", () => {
  it("categorias oficiais existem", async () => {
    const c = await chamar("GET", "/paxmkt/categorias", A_MEDICO);
    expect(c.json.map((x: any) => x.slug)).toEqual(["clinica_medica", "odontologia", "fisioterapia_pilates", "personal", "nutricao", "estetica", "outra"]);
  });
  it("só administrador grava perfil; PF/PJ e categoria validados; cada empresa tem o seu", async () => {
    expect((await chamar("PUT", "/paxmkt/perfil", A_MEDICO, { tipoPessoa: "PJ", categoria: "odontologia", corporate: true })).status).toBe(403);
    expect((await chamar("PUT", "/paxmkt/perfil", A_ADMIN, { tipoPessoa: "XX", categoria: "odontologia", corporate: true })).status).toBe(400);
    expect((await chamar("PUT", "/paxmkt/perfil", A_ADMIN, { tipoPessoa: "PJ", categoria: "magia", corporate: true })).status).toBe(400);
    expect((await chamar("PUT", "/paxmkt/perfil", A_ADMIN, { tipoPessoa: "PJ", categoria: "odontologia", corporate: true })).status).toBe(200);
    expect((await chamar("PUT", "/paxmkt/perfil", B_ADMIN, { tipoPessoa: "PF", categoria: "personal", corporate: false })).status).toBe(200);
    expect((await chamar("GET", "/paxmkt/perfil", A_MEDICO)).json).toEqual({ tipoPessoa: "PJ", categoria: "odontologia", corporate: true });
    expect((await chamar("GET", "/paxmkt/perfil", B_ADMIN)).json).toEqual({ tipoPessoa: "PF", categoria: "personal", corporate: false });
  });
});

describe("acessos corporate e cliente: isolamento e revogação", () => {
  let idProf = 0;
  it("concede a profissional da própria empresa (e a vinculado adicional); recusa de outra empresa, inativo e inexistente", async () => {
    const ok = await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 12 });
    expect(ok.status).toBe(201); idProf = ok.json.id;
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 14 })).status).toBe(201); // vínculo adicional
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 21 })).status).toBe(404); // de outra empresa
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 13 })).status).toBe(404); // inativo
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 9999 })).status).toBe(404);
  });
  it("cliente: só da própria empresa", async () => {
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "cliente", id: 101 })).status).toBe(201);
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "cliente", id: 201 })).status).toBe(404);
  });
  it("repetir não duplica", async () => {
    const r = await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 12 });
    expect(r.status).toBe(200); expect(r.json.criado).toBe(false);
    expect((await q(`SELECT count(*)::int n FROM paxmkt_acessos WHERE empresa_id=1 AND professional_id=12`)).rows[0].n).toBe(1);
  });
  it("acesso cruzado: B não lista nem revoga acessos de A", async () => {
    expect((await chamar("GET", "/paxmkt/acessos", B_ADMIN)).json).toEqual([]);
    expect((await chamar("DELETE", `/paxmkt/acessos/${idProf}`, B_ADMIN)).status).toBe(404);
    expect(await comEmpresa(state.pool, 1, (d) => temAcesso(d, 1, "corporate", 12))).toBe(true);
    expect(await comEmpresa(state.pool, 2, (d) => temAcesso(d, 2, "corporate", 12))).toBe(false);
  });
  it("não administrador não gerencia acessos", async () => {
    expect((await chamar("GET", "/paxmkt/acessos", A_MEDICO)).status).toBe(403);
    expect((await chamar("DELETE", `/paxmkt/acessos/${idProf}`, A_MEDICO)).status).toBe(403);
  });
  it("revogação de acesso vale na hora, preserva o registro e a trilha", async () => {
    expect((await chamar("DELETE", `/paxmkt/acessos/${idProf}`, A_ADMIN)).status).toBe(200);
    expect(await comEmpresa(state.pool, 1, (d) => temAcesso(d, 1, "corporate", 12))).toBe(false);
    expect((await q(`SELECT revogado_em IS NOT NULL r FROM paxmkt_acessos WHERE id=$1`, [idProf])).rows[0].r).toBe(true);
    expect((await chamar("DELETE", `/paxmkt/acessos/${idProf}`, A_ADMIN)).status).toBe(404);
    expect((await q(`SELECT count(*)::int n FROM paxmkt_eventos WHERE empresa_id=1 AND acao='acesso_revogado'`)).rows[0].n).toBe(1);
    expect((await chamar("POST", "/paxmkt/acessos", A_ADMIN, { tipo: "corporate", id: 12 })).status).toBe(201); // pode conceder de novo
  });
  it("banco recusa acesso sem alvo ou com dois alvos", async () => {
    await expect(q(`INSERT INTO paxmkt_acessos(empresa_id,tipo) VALUES (1,'corporate')`)).rejects.toThrow();
    await expect(q(`INSERT INTO paxmkt_acessos(empresa_id,tipo,professional_id,client_id) VALUES (1,'cliente',1,1)`)).rejects.toThrow();
  });
});

describe("revogação de licença", () => {
  it("revogada: A é bloqueada na hora; B segue; dados de A ficam preservados", async () => {
    expect((await chamar("PUT", "/paxmkt/licenca/1", DONO, { status: "revogada", submodulos: [] })).status).toBe(200);
    expect((await chamar("GET", "/paxmkt/entrada", A_MEDICO)).status).toBe(403);
    expect((await chamar("GET", "/paxmkt/acessos", A_ADMIN)).status).toBe(403);
    expect((await chamar("GET", "/paxmkt/entrada", B_ADMIN)).status).toBe(200);
    expect((await q(`SELECT count(*)::int n FROM paxmkt_acessos WHERE empresa_id=1`)).rows[0].n).toBeGreaterThan(0);
    expect((await q(`SELECT count(*)::int n FROM paxmkt_perfil_empresa WHERE empresa_id=1`)).rows[0].n).toBe(1);
  });
  it("reativar devolve o acesso", async () => {
    await chamar("PUT", "/paxmkt/licenca/1", DONO, { status: "ativa", submodulos: ["paxbrand"] });
    expect((await chamar("GET", "/paxmkt/entrada", A_MEDICO)).status).toBe(200);
  });
  it("falha de banco ao ler licença: 503, nunca libera", async () => {
    const real = state.pool; state.pool = { connect: () => Promise.reject(new Error("caiu")) };
    expect((await chamar("GET", "/paxmkt/entrada", A_MEDICO)).status).toBe(503);
    state.pool = real;
  });
});


// ---- RLS no banco: valem para a conexão real, que é superusuária e por isso só é contida via SET LOCAL ROLE paxmkt_app ----
describe("RLS do banco (papel sem privilégio + empresa da transação)", () => {
  const como = async (sql: string, empresa: number | null, params: unknown[] = []) => {
    const c = await state.pool.connect();
    try {
      await c.query("BEGIN"); await c.query("SET LOCAL ROLE paxmkt_app");
      if (empresa !== null) await c.query("SELECT set_config('app.paxmkt_empresa', $1, true)", [String(empresa)]);
      const r = await c.query(sql, params); await c.query("COMMIT"); return r;
    } catch (e) { await c.query("ROLLBACK").catch(() => undefined); throw e; } finally { c.release(); }
  };
  it("controle: sem RLS (superusuário) enxerga todas as empresas — prova que o teste é significativo", async () => {
    expect((await q(`SELECT count(DISTINCT empresa_id)::int n FROM paxmkt_licencas`)).rows[0].n).toBeGreaterThan(1);
  });
  it("com a empresa A, só vê linhas da A em todas as tabelas com empresa", async () => {
    for (const t of ["paxmkt_licencas", "paxmkt_perfil_empresa", "paxmkt_acessos", "paxmkt_eventos"])
      expect((await como(`SELECT DISTINCT empresa_id FROM ${t}`, 1)).rows.every((r: any) => r.empresa_id === 1), t).toBe(true);
  });
  it("sem empresa informada: zero linhas (falha fechada)", async () => {
    for (const t of ["paxmkt_licencas", "paxmkt_perfil_empresa", "paxmkt_acessos", "paxmkt_eventos"])
      expect((await como(`SELECT 1 FROM ${t}`, null)).rowCount, t).toBe(0);
  });
  it("empresa A não grava, altera nem apaga linhas da B, mesmo com SQL manual", async () => {
    await expect(como(`INSERT INTO paxmkt_licencas(empresa_id,status) VALUES (3,'ativa')`, 1)).rejects.toThrow(/row-level security/);
    await expect(como(`INSERT INTO paxmkt_eventos(empresa_id,acao) VALUES (2,'x')`, 1)).rejects.toThrow(/row-level security/);
    expect((await como(`UPDATE paxmkt_licencas SET status='revogada' WHERE empresa_id=2`, 1)).rowCount).toBe(0);
    expect((await q(`SELECT status FROM paxmkt_licencas WHERE empresa_id=2`)).rows[0].status).toBe("ativa");
  });
  it("privilégios mínimos: ninguém apaga; trilha só acrescenta; categorias só leitura", async () => {
    await expect(como(`DELETE FROM paxmkt_acessos WHERE empresa_id=1`, 1)).rejects.toThrow(/permission denied/);
    await expect(como(`DELETE FROM paxmkt_licencas WHERE empresa_id=1`, 1)).rejects.toThrow(/permission denied/);
    await expect(como(`UPDATE paxmkt_eventos SET acao='y' WHERE empresa_id=1`, 1)).rejects.toThrow(/permission denied/);
    await expect(como(`DELETE FROM paxmkt_eventos WHERE empresa_id=1`, 1)).rejects.toThrow(/permission denied/);
    await expect(como(`INSERT INTO paxmkt_categorias(slug,nome) VALUES ('x','X')`, 1)).rejects.toThrow(/permission denied|row-level security/);
    expect((await como(`SELECT 1 FROM paxmkt_categorias`, null)).rowCount).toBe(7);
  });
  it("o papel não lê dados pessoais: só colunas mínimas de identidade", async () => {
    await expect(como(`SELECT * FROM clients`, 1)).rejects.toThrow(/permission denied/);
    await expect(como(`SELECT nome FROM empresas`, 1)).rejects.toThrow(/permission denied/);
    expect((await como(`SELECT id, empresa_id FROM clients`, 1)).rowCount).toBeGreaterThan(0);
  });
  it("papel ausente: a API recusa em vez de liberar (503)", async () => {
    await q(`ALTER ROLE paxmkt_app RENAME TO paxmkt_app_off`);
    try { expect((await chamar("GET", "/paxmkt/entrada", A_MEDICO)).status).toBe(503); }
    finally { await q(`ALTER ROLE paxmkt_app_off RENAME TO paxmkt_app`); }
  });
  it("licença revogada continua barrando com RLS ligado; reativa devolve", async () => {
    await chamar("PUT", "/paxmkt/licenca/2", DONO, { status: "revogada", submodulos: [] });
    expect((await chamar("GET", "/paxmkt/entrada", B_ADMIN)).status).toBe(403);
    expect((await chamar("GET", "/paxmkt/entrada", A_MEDICO)).status).toBe(200);
    await chamar("PUT", "/paxmkt/licenca/2", DONO, { status: "ativa", submodulos: [] });
    expect((await chamar("GET", "/paxmkt/entrada", B_ADMIN)).status).toBe(200);
  });
});


describe("contrato v1 (adaptador Lovable)", () => {
  const ids = (j: any) => j.items.map((x: any) => x.id);
  it("sem login: 401 em todas as rotas v1", async () => {
    for (const c of ["session", "organizations", "organizations/1", "license", "sources", "growth-plan", "metrics", "subscription", "activation-requests", "plan-requests"])
      expect((await chamar("GET", `/paxmkt/v1/${c}`)).status, c).toBe(401);
  });
  it("session: papel corporate, permissões por perfil e estado da licença", async () => {
    const a = await chamar("GET", "/paxmkt/v1/session", A_ADMIN);
    expect(a.json).toMatchObject({ version: "v1", authenticated: true, role: "corporate", organizationId: 1, permissions: { manageLicense: false, manageAccess: true }, license: { state: "active" } });
    expect((await chamar("GET", "/paxmkt/v1/session", A_MEDICO)).json.permissions).toEqual({ manageLicense: false, manageAccess: false });
    expect((await chamar("GET", "/paxmkt/v1/session", DONO)).json.permissions.manageLicense).toBe(true);
    expect((await chamar("GET", "/paxmkt/v1/session", SEM_LICENCA_ADMIN)).json.license).toEqual({ state: "blocked", modules: [] });
  });
  it("organizations: só as vinculadas; vínculo adicional aparece; dono vê as ativas; inativa nunca", async () => {
    expect(ids((await chamar("GET", "/paxmkt/v1/organizations", A_ADMIN)).json)).toEqual([1]);
    expect(ids((await chamar("GET", "/paxmkt/v1/organizations", "2:admin:14")).json)).toEqual([1, 2]);
    expect(ids((await chamar("GET", "/paxmkt/v1/organizations", DONO)).json)).toEqual([1, 2, 3]);
    expect(Object.keys((await chamar("GET", "/paxmkt/v1/organizations", A_ADMIN)).json.items[0]).sort()).toEqual(["id", "license", "name"]);
  });
  it("organization por ID: outra empresa, inativa, inexistente e inválida = 404 sem distinção", async () => {
    expect((await chamar("GET", "/paxmkt/v1/organizations/1", A_ADMIN)).status).toBe(200);
    for (const id of ["2", "4", "99", "abc", "-1"]) expect((await chamar("GET", `/paxmkt/v1/organizations/${id}`, A_ADMIN)).status, id).toBe(404);
  });
  it("estados de licença: ativo, bloqueado e revogado", async () => {
    const est = async (q: string) => (await chamar("GET", "/paxmkt/v1/license", q)).json.state;
    expect(await est(A_ADMIN)).toBe("active"); expect(await est(SEM_LICENCA_ADMIN)).toBe("blocked");
    await chamar("PUT", "/paxmkt/licenca/2", DONO, { status: "revogada", submodulos: [] });
    expect(await est(B_ADMIN)).toBe("revoked");
    expect((await chamar("GET", "/paxmkt/v1/metrics", B_ADMIN)).status).toBe(403);
    await chamar("PUT", "/paxmkt/licenca/2", DONO, { status: "ativa", submodulos: [] });
    expect(await est(B_ADMIN)).toBe("active");
  });
  it("license lista os quatro módulos, todos em construção", async () => {
    const j = (await chamar("GET", "/paxmkt/v1/license", A_ADMIN)).json;
    expect(j.modules.map((m: any) => [m.name, m.status])).toEqual([["PAXTRAFFIC", "under_construction"], ["PAXLEAD", "under_construction"], ["PAXCRM", "under_construction"], ["PAXBRAND", "under_construction"]]);
  });
  it("sources, growth-plan, metrics e subscription: licença exigida e estado not_connected sem dado inventado", async () => {
    for (const c of ["sources", "growth-plan", "metrics", "subscription"]) {
      expect((await chamar("GET", `/paxmkt/v1/${c}`, SEM_LICENCA_ADMIN)).status, c).toBe(403);
      const r = await chamar("GET", `/paxmkt/v1/${c}`, A_ADMIN);
      expect(r.status).toBe(200); expect(r.json.state).toBe("not_connected"); expect(r.json.organizationId).toBe(1);
    }
    expect((await chamar("GET", "/paxmkt/v1/metrics", A_ADMIN)).json.metrics).toEqual([]);
  });
  it("activation-requests e plan-requests: 501 explícito", async () => {
    for (const c of ["activation-requests", "plan-requests"]) { const r = await chamar("POST", `/paxmkt/v1/${c}`, A_ADMIN, {}); expect(r.status).toBe(501); expect(r.json.code).toBe("not_implemented"); }
  });
  it("rotas anteriores seguem funcionando", async () => {
    expect((await chamar("GET", "/paxmkt/licenca", A_ADMIN)).status).toBe(200);
    expect((await chamar("GET", "/paxmkt/entrada", A_ADMIN)).status).toBe(200);
  });
});
