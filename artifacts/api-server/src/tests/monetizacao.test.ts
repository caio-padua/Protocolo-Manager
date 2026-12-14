/** Monetização em PostgreSQL descartável (dados sintéticos): base ativa, 12 meses, metas, só titular, nada de cobrança criada. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const auth = vi.hoisted(() => ({ owner: true }));
vi.mock("../lib/clinical-access", () => ({ isPlatformOwner: vi.fn(async () => auth.owner) }));
vi.mock("../routes/collaborator", () => ({ requireCollaborator: (req: any, _res: any, next: any) => { req.collaborator = { professionalId: 7 }; next(); } }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
process.env.SESSION_SECRET = "x".repeat(32);
let app: express.Express; let pool: any; let mes = "";

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, status text default 'ATIVO')`);
  await pool.query(`CREATE TABLE segmentos_catalogo (id serial primary key, nome text)`);
  await pool.query(`CREATE TABLE empresa_segmentos (id serial primary key, empresa_id int, segmento_id int)`);
  await pool.query(`CREATE TABLE cat_planos (id serial primary key, codigo text, nome text, preco_mensal_centavos int, ordem int)`);
  await pool.query(`CREATE TABLE asaas_cobranca_financeiro (charge_id text primary key, origem_tabela text, status_asaas text, bruto_centavos bigint, data_pagamento text, deletada boolean default false)`);
  await pool.query(`INSERT INTO cat_planos (codigo,nome,preco_mensal_centavos,ordem) VALUES ('nucleo','Núcleo',49700,1),('operacao','Operação',99700,2),('automacao','Automação',179700,3)`);
  await pool.query(`INSERT INTO segmentos_catalogo (nome) VALUES ('Medicina'),('Odontologia'),('Fisioterapia')`);
  for (let i = 1; i <= 80; i++) await pool.query(`INSERT INTO empresas (nome) VALUES ('Emp${i}')`);
  await pool.query(`INSERT INTO empresa_segmentos (empresa_id, segmento_id) VALUES (5,1),(15,2),(16,1),(17,1),(76,3),(20,1)`);
  mes = (await pool.query(`SELECT to_char(NOW() AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') m`)).rows[0].m;
  await pool.query(`INSERT INTO asaas_cobranca_financeiro VALUES ('x','concierge','RECEIVED',15000,'${mes}-02',false)`);
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/monetizacao")).default);
  const lib = await import("../lib/monetizacao");
  await lib.semearBaseAtiva("teste", mes);
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

describe("monetização", () => {
  it("403 para não titular", async () => {
    auth.owner = false;
    expect((await request(app).get("/api/monetizacao")).status).toBe(403);
    expect((await request(app).put("/api/monetizacao/metas/baixa").send({ qtd: 1, planoCodigo: "nucleo", licencaCodigo: "mediana" })).status).toBe(403);
    auth.owner = true;
  });

  it("base ativa de 5 empresas, 12 meses com licença no 1º mês, média de 3 meses e semeadura idempotente", async () => {
    const lib = await import("../lib/monetizacao");
    expect(await lib.semearBaseAtiva("teste", mes)).toEqual({ inseridas: 0, jaNaBase: 5 });
    const r = await request(app).get("/api/monetizacao");
    expect(r.status).toBe(200);
    expect(r.body.base.map((b: any) => b.empresaId)).toEqual([5, 15, 16, 17, 76]);
    const mrr = 3 * 179700 + 2 * 99700;
    expect(r.body.meses).toHaveLength(12);
    expect(r.body.meses[0]).toMatchObject({ licencas: 5 * 500000, mensalidades: mrr, empresasAtivas: 5, media3m: null });
    expect(r.body.meses[11]).toMatchObject({ licencas: 0, mensalidades: mrr, total: mrr });
    expect(r.body.meses[2].media3m).toBe(Math.round((5 * 500000 + mrr + 2 * mrr) / 3));
    expect(r.body.resumo).toMatchObject({ mrrCentavos: mrr, media3mCentavos: mrr, total12mCentavos: 5 * 500000 + 12 * mrr, projecao12Centavos: 12 * mrr });
    expect(r.body.base.find((b: any) => b.empresaId === 5)).toMatchObject({ planoCodigo: "automacao", licencaCodigo: "mediana", categoria: "Medicina" });
    expect(r.body.candidatas.some((c: any) => c.empresaId === 5)).toBe(false);
    expect(r.body.candidatas).toHaveLength(75);
  });

  it("metas editáveis recalculam; entrada na base muda a receita; valores inválidos são recusados; nada vira cobrança", async () => {
    const antes = (await pool.query("SELECT count(*)::int n FROM asaas_cobranca_financeiro")).rows[0].n;
    expect((await request(app).put("/api/monetizacao/metas/media").send({ qtd: 3, planoCodigo: "automacao", licencaCodigo: "alta" })).status).toBe(200);
    expect((await request(app).put("/api/monetizacao/metas/media").send({ qtd: -1, planoCodigo: "automacao", licencaCodigo: "alta" })).status).toBe(400);
    expect((await request(app).put("/api/monetizacao/metas/media").send({ qtd: 1, planoCodigo: "inexistente", licencaCodigo: "alta" })).status).toBe(400);
    expect((await request(app).put("/api/monetizacao/metas/outra").send({ qtd: 1, planoCodigo: "nucleo", licencaCodigo: "alta" })).status).toBe(400);
    let r = await request(app).get("/api/monetizacao");
    const m = r.body.metas.find((x: any) => x.codigo === "media");
    expect(m).toMatchObject({ qtd: 3, mensalidadeAdicionalCentavos: 3 * 179700, licencaAdicionalCentavos: 3 * 1000000, total12AdicionalCentavos: 3 * 1000000 + 36 * 179700 });
    expect((await request(app).put("/api/monetizacao/licencas/alta").send({ valorCentavos: 800000 })).status).toBe(200);
    const novoMes = r.body.futuros[0];
    expect((await request(app).put("/api/monetizacao/base/20").send({ planoCodigo: "nucleo", licencaCodigo: "basica", licencaCentavos: 250000, mensalidadeCentavos: 49700, inicioMes: novoMes })).status).toBe(200);
    expect((await request(app).put("/api/monetizacao/base/9999").send({ planoCodigo: "nucleo", licencaCodigo: "basica", licencaCentavos: 1, mensalidadeCentavos: 1, inicioMes: novoMes })).status).toBe(404);
    expect((await request(app).put("/api/monetizacao/base/20").send({ planoCodigo: "nucleo", licencaCodigo: "basica", licencaCentavos: 1, mensalidadeCentavos: 1, inicioMes: "2027-13" })).status).toBe(400);
    r = await request(app).get("/api/monetizacao");
    expect(r.body.base).toHaveLength(6);
    expect(r.body.meses[11].mensalidades).toBe(3 * 179700 + 2 * 99700); // início futuro não entra nos 12 meses passados
    expect((await pool.query("SELECT count(*)::int n FROM asaas_cobranca_financeiro")).rows[0].n).toBe(antes);
    expect((await pool.query("SELECT count(*)::int n FROM monetizacao_hist")).rows[0].n).toBeGreaterThanOrEqual(8);
  });
});

describe("aportes das empresas", () => {
  it("semeia 4 investidoras diferentes, idempotente; edita; valida; só titular; nada financeiro criado", async () => {
    auth.owner = false;
    expect((await request(app).get("/api/monetizacao/aportes")).status).toBe(403);
    auth.owner = true;
    const antes = (await pool.query("SELECT count(*)::int n FROM asaas_cobranca_financeiro")).rows[0].n;
    let r = await request(app).get("/api/monetizacao/aportes");
    expect(r.status).toBe(200);
    expect(r.body.investidoras.map((i: any) => i.empresaId)).toEqual([5, 15, 16, 17]);
    expect(new Set(r.body.investidoras.map((i: any) => i.pctCenti)).size).toBe(4);
    expect(r.body.investidoras[0]).toMatchObject({ empresaId: 5, pctCenti: 4000, licencaCentavos: 500000, periodicoCentavos: 100000, periodicidadeMeses: 1 });
    expect(r.body.candidatas.some((c: any) => c.empresaId === 76)).toBe(true);
    r = await request(app).get("/api/monetizacao/aportes");
    expect(r.body.investidoras).toHaveLength(4);
    const ok = { licencaCodigo: "alta", pctCenti: 5000, periodicoCentavos: 250000, periodicidadeMeses: 3, inicioMes: mes };
    expect((await request(app).put("/api/monetizacao/aportes/76").send(ok)).status).toBe(200);
    expect((await request(app).put("/api/monetizacao/aportes/76").send({ ...ok, pctCenti: 6000 })).status).toBe(200);
    expect((await request(app).put("/api/monetizacao/aportes/76").send({ ...ok, periodicidadeMeses: 5 })).status).toBe(400);
    expect((await request(app).put("/api/monetizacao/aportes/76").send({ ...ok, pctCenti: 100001 })).status).toBe(400);
    expect((await request(app).put("/api/monetizacao/aportes/76").send({ ...ok, licencaCodigo: "x" })).status).toBe(400);
    expect((await request(app).put("/api/monetizacao/aportes/9999").send(ok)).status).toBe(404);
    r = await request(app).get("/api/monetizacao/aportes");
    expect(r.body.investidoras.find((i: any) => i.empresaId === 76)).toMatchObject({ pctCenti: 6000, periodicidadeMeses: 3, licencaCentavos: 500000 });
    expect((await pool.query("SELECT count(*)::int n FROM asaas_cobranca_financeiro")).rows[0].n).toBe(antes);
  });
});
