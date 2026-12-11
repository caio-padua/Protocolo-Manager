import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { createTableFromSchema } from "./helpers/schema-ddl";

// Banco PostgreSQL descartável, 100% sintético. Rotas, gravação e leitura reais; só a sessão é simulada.
const state = vi.hoisted(() => ({ database: null as any, pool: null as any }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const db = new Proxy({}, { get(_t, k) { const v = state.database?.[k]; return typeof v === "function" ? v.bind(state.database) : v; } });
  const pool = new Proxy({}, { get(_t, k) { const v = state.pool?.[k]; return typeof v === "function" ? v.bind(state.pool) : v; } });
  return { ...schema, db, pool };
});
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: any, res: any, next: any) => {
    if (req.headers["x-anon"] === "1") { res.status(401).json({ error: "Faça login" }); return; }
    req.collaborator = { professionalId: Number(req.headers["x-prof"]) };
    req.tenantContext = { authenticated: true, empresaId: Number(req.headers["x-emp"]), professionalId: Number(req.headers["x-prof"]) };
    next();
  },
}));
vi.mock("../middleware/moduleGuard", () => ({ moduleGuard: () => (_r: any, _s: any, n: any) => n() }));
import { empresasTable, professionalsTable, professionalEmpresasTable, appSettingsTable } from "@workspace/db/schema";
import { podeUsar } from "@workspace/governanca";
import settingsRouter from "../routes/settings";
import { carregarMatrizEfetiva } from "../lib/governanca-efetiva";
import { autorizarComercial } from "../lib/comercial-acesso";

let isolated: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const query = (t: string, v?: unknown[]) => isolated.pool.query(t, v);
const CEO = 1, ADM_A = 2, MED_A = 3, REC_A = 4, ADM_B = 5, EMP_A = 11, EMP_B = 12;
const app = express();
app.use(express.json());
app.use(settingsRouter);

const h = (prof: number, emp: number) => ({ "x-prof": String(prof), "x-emp": String(emp) });
const get = (path: string, prof: number, emp: number) => request(app).get(path).set(h(prof, emp));
const put = (path: string, body: unknown, prof: number, emp: number) => request(app).put(path).set(h(prof, emp)).send(body as object);

beforeAll(async () => {
  isolated = await startIsolatedPostgres();
  state.pool = isolated.pool;
  state.database = drizzle(isolated.pool);
  for (const t of [empresasTable, professionalsTable, professionalEmpresasTable, appSettingsTable]) await query(createTableFromSchema(t));
  await query(`INSERT INTO empresas(id,nome,tipo,ativa,status) VALUES (${EMP_A},'Clínica A sintética','clinic',true,'ATIVO'),(${EMP_B},'Clínica B sintética','clinic',true,'ATIVO')`);
  await query(`INSERT INTO professionals(id,name,category,active,empresa_id,is_platform_owner) VALUES
    (${CEO},'CEO sintético','outro',true,${EMP_A},true),
    (${ADM_A},'Administrativo A','administrativo',true,${EMP_A},false),
    (${MED_A},'Médico A','medico',true,${EMP_A},false),
    (${REC_A},'Recepção A','recepcao',true,${EMP_A},false),
    (${ADM_B},'Administrativo B','administrativo',true,${EMP_B},false)`);
}, 120_000);
afterAll(async () => { await isolated?.stop?.(); });

describe("governança por empresa: servidor obedece teto menos reduções", () => {
  it("sem sessão: 401", async () => {
    const r = await request(app).get(`/settings/governanca/empresa/${EMP_A}`).set("x-anon", "1");
    expect(r.status).toBe(401);
  });

  it("CEO define vagas e preço; resumo em centavos exatos", async () => {
    expect((await put("/settings/governanca/precos", { precos: { medico: 50000, administrativo: 25000 } }, CEO, EMP_A)).status).toBe(200);
    const v = await put(`/settings/governanca/empresa/${EMP_A}/vagas`, { vagas: { medico: 2, administrativo: 1 } }, CEO, EMP_A);
    expect(v.status).toBe(200);
    expect(v.body.resumo.totalCentavos).toBe(2 * 50000 + 25000);
    const por = Object.fromEntries(v.body.resumo.linhas.map((l: any) => [l.papelId, l]));
    expect(por.medico).toMatchObject({ vagas: 2, usadas: 1, livres: 1 });
    expect(por.administrativo).toMatchObject({ vagas: 1, usadas: 1, livres: 0 });
    expect(por.recepcao).toMatchObject({ vagas: 0, usadas: 1, excedente: 1 });
  });

  it("vaga e preço inválidos são recusados e nada é gravado", async () => {
    expect((await put(`/settings/governanca/empresa/${EMP_A}/vagas`, { vagas: { medico: -1 } }, CEO, EMP_A)).status).toBe(400);
    expect((await put(`/settings/governanca/empresa/${EMP_A}/vagas`, { vagas: { medico: 1.5 } }, CEO, EMP_A)).status).toBe(400);
    expect((await put("/settings/governanca/precos", { precos: { medico: "10" } }, CEO, EMP_A)).status).toBe(400);
    const r = await get(`/settings/governanca/empresa/${EMP_A}`, CEO, EMP_A);
    expect(r.body.vagas.medico).toBe(2);
    expect(r.body.precos.medico).toBe(50000);
  });

  it("não-CEO não altera vagas nem preços", async () => {
    expect((await put(`/settings/governanca/empresa/${EMP_A}/vagas`, { vagas: { medico: 99 } }, ADM_A, EMP_A)).status).toBe(403);
    expect((await put("/settings/governanca/precos", { precos: { medico: 1 } }, ADM_A, EMP_A)).status).toBe(403);
  });

  it("a empresa A não acessa a governança da empresa B (isolamento)", async () => {
    expect((await get(`/settings/governanca/empresa/${EMP_B}`, ADM_A, EMP_A)).status).toBe(403);
    expect((await put(`/settings/governanca/empresa/${EMP_B}/reducoes`, { reducoes: {} }, ADM_A, EMP_A)).status).toBe(403);
  });

  it("empresa inexistente: 404; id inválido: 400", async () => {
    expect((await get(`/settings/governanca/empresa/9999`, CEO, EMP_A)).status).toBe(404);
    expect((await get(`/settings/governanca/empresa/abc`, CEO, EMP_A)).status).toBe(400);
  });

  it("visão da empresa mostra só cargos contratados; CEO vê todos", async () => {
    const adm = await get(`/settings/governanca/empresa/${EMP_A}`, ADM_A, EMP_A);
    expect(adm.body.visao).toBe("empresa");
    expect(adm.body.papeisVisiveis.sort()).toEqual(["administrativo", "medico"]);
    const ceo = await get(`/settings/governanca/empresa/${EMP_A}`, CEO, EMP_A);
    expect(ceo.body.visao).toBe("ceo");
    expect(ceo.body.papeisVisiveis).toHaveLength(5);
  });

  it("quem não tem 'gerenciar liberações' não reduz; administrativo (padrão) reduz", async () => {
    const semPoder = await put(`/settings/governanca/empresa/${EMP_A}/reducoes`, { reducoes: { agenda: { medico: true } } }, MED_A, EMP_A);
    expect(semPoder.status).toBe(403);
    const ok = await put(`/settings/governanca/empresa/${EMP_A}/reducoes`, { reducoes: { agenda: { medico: true } } }, ADM_A, EMP_A);
    expect(ok.status).toBe(200);
    expect(ok.body.efetiva.agenda.medico).toBe(false);
    expect(ok.body.teto.agenda.medico).toBe(true);
  });

  it("empresa não reduz cargo que não contratou", async () => {
    const r = await put(`/settings/governanca/empresa/${EMP_A}/reducoes`, { reducoes: { agenda: { recepcao: true } } }, ADM_A, EMP_A);
    expect(r.status).toBe(403);
  });

  it("a redução vale SÓ para a empresa que reduziu (servidor, por empresa)", async () => {
    const a = await carregarMatrizEfetiva(EMP_A);
    const b = await carregarMatrizEfetiva(EMP_B);
    const semEmpresa = await carregarMatrizEfetiva(null);
    expect(podeUsar(a, "agenda", "medico")).toBe(false);
    expect(podeUsar(b, "agenda", "medico")).toBe(true);
    expect(podeUsar(semEmpresa, "agenda", "medico")).toBe(true);
  });

  it("a rota real de autorização recusa a tela reduzida e aceita a não reduzida", async () => {
    await put("/settings/governanca", { matriz: { financeiro: { administrativo: true, medico: true } } }, CEO, EMP_A);
    // reduz "financeiro" do administrativo na empresa A
    await put(`/settings/governanca/empresa/${EMP_A}/reducoes`, { reducoes: { agenda: { medico: true }, financeiro: { administrativo: true } } }, ADM_A, EMP_A);
    const reqDe = (prof: number, emp: number) => ({ tenantContext: { authenticated: true, professionalId: prof, empresaId: emp } }) as any;
    const negada = await autorizarComercial(reqDe(ADM_A, EMP_A), "financeiro");
    expect(negada.ok).toBe(false);
    const permitida = await autorizarComercial(reqDe(ADM_B, EMP_B), "financeiro");
    expect(permitida.ok).toBe(true);
    const ceo = await autorizarComercial(reqDe(CEO, EMP_A), "financeiro");
    expect(ceo.ok).toBe(true);
  });

  it("lixo na redução é descartado e o teto nunca é ampliado", async () => {
    const r = await put(`/settings/governanca/empresa/${EMP_A}/reducoes`, { reducoes: { inexistente: { medico: true }, agenda: { medico: "sim" } } }, ADM_A, EMP_A);
    expect(r.status).toBe(200);
    expect(r.body.reducoes).toEqual({});
    expect(r.body.efetiva).toEqual(r.body.teto);
    expect((await put(`/settings/governanca/empresa/${EMP_A}/reducoes`, { reducoes: [] }, ADM_A, EMP_A)).status).toBe(400);
  });
});
