/** Transição comercial em PostgreSQL descartável: dados sintéticos, só o titular, sem cobrança, histórico, fontes ausentes sem inventar. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const auth = vi.hoisted(() => ({ owner: true }));
vi.mock("../lib/clinical-access", () => ({ isPlatformOwner: vi.fn(async () => auth.owner) }));
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: any, _res: any, next: any) => { req.collaborator = { professionalId: 7 }; next(); },
}));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
process.env.SESSION_SECRET = "x".repeat(32);
let app: express.Express; let pool: any;

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, ativa boolean default true, status text default 'ATIVO', tipo_unidade text)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Sintetica A'),('Sintetica B')`);
  await pool.query(`INSERT INTO empresas (nome, ativa) VALUES ('Inativa', false)`);
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/transicao-comercial")).default);
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

describe("transição comercial", () => {
  it("lê só empresas ativas, 36 meses, padrões R$ 5.000 / R$ 499 e fontes ausentes = sem comprovação", async () => {
    auth.owner = true;
    const r = await request(app).get("/api/paxcare/transicao-comercial");
    expect(r.status).toBe(200);
    expect(r.body.empresas.map((e: any) => e.nome)).toEqual(["Sintetica A", "Sintetica B"]);
    expect(r.body.meses).toHaveLength(36);
    expect(r.body.padroes).toMatchObject({ licencaCentavos: 500000, mensalidadeCentavos: 49900, editado: false });
    const e = r.body.empresas[0];
    expect(e.editada).toBe(false);
    expect(e.situacaoCobranca).toBe("desligada");
    expect(e.potencial[0]).toEqual({ licenca: 500000, mensalidade: 49900 });
    expect(e.potencial[1]).toEqual({ licenca: 0, mensalidade: 49900 });
    expect(e.cobradoCentavos.every((v: unknown) => v === null)).toBe(true); // sem fonte: nunca zero inventado
    expect(r.body.fontes.contratos).toBe(0);
    expect(r.body.totaisMes[0].mensalidade).toBe(2 * 49900);
  });

  it("não-titular recebe 403 em leitura e escrita", async () => {
    auth.owner = false;
    expect((await request(app).get("/api/paxcare/transicao-comercial")).status).toBe(403);
    expect((await request(app).put("/api/paxcare/transicao-comercial/padroes").send({ licencaCentavos: 1, mensalidadeCentavos: 1 })).status).toBe(403);
    auth.owner = true;
  });

  it("edita empresa, grava histórico, recusa valor inválido e empresa inexistente, e nunca cria cobrança", async () => {
    const corpo = { categoria: "Fisioterapia", planoCodigo: "transicao", licencaCentavos: 300000, mensalidadeCentavos: 29900, inicioMes: "2027-03", modulos: ["agenda"], celulas: [] };
    expect((await request(app).put("/api/paxcare/transicao-comercial/empresas/1").send(corpo)).status).toBe(200);
    expect((await request(app).put("/api/paxcare/transicao-comercial/empresas/1").send({ ...corpo, mensalidadeCentavos: -5 })).status).toBe(400);
    expect((await request(app).put("/api/paxcare/transicao-comercial/empresas/1").send({ ...corpo, inicioMes: "2027-13" })).status).toBe(400);
    expect((await request(app).put("/api/paxcare/transicao-comercial/empresas/999").send(corpo)).status).toBe(404);
    expect((await request(app).put("/api/paxcare/transicao-comercial/empresas/3").send(corpo)).status).toBe(404); // inativa
    const r = await request(app).get("/api/paxcare/transicao-comercial");
    const a = r.body.empresas.find((e: any) => e.empresaId === 1);
    expect(a).toMatchObject({ editada: true, categoria: "Fisioterapia", licencaCentavos: 300000, mensalidadeCentavos: 29900, inicioMes: "2027-03" });
    expect(a.potencial[0]).toEqual({ licenca: 0, mensalidade: 0 });
    expect(a.potencial.findIndex((p: any) => p.licenca === 300000)).toBeGreaterThan(0);
    const b = r.body.empresas.find((e: any) => e.empresaId === 2);
    expect(b.editada).toBe(false);
    expect((await pool.query("SELECT count(*)::int n FROM transicao_comercial_hist WHERE empresa_id = 1")).rows[0].n).toBe(1);
    // a coluna de situação só aceita "desligada"
    await expect(pool.query("UPDATE transicao_comercial_empresa SET situacao_cobranca = 'ligada'")).rejects.toThrow();
  });

  it("alterar padrões muda só empresas não editadas", async () => {
    expect((await request(app).put("/api/paxcare/transicao-comercial/padroes").send({ licencaCentavos: 100000, mensalidadeCentavos: 10000 })).status).toBe(200);
    const r = await request(app).get("/api/paxcare/transicao-comercial");
    expect(r.body.empresas.find((e: any) => e.empresaId === 2)).toMatchObject({ licencaCentavos: 100000, mensalidadeCentavos: 10000 });
    expect(r.body.empresas.find((e: any) => e.empresaId === 1).mensalidadeCentavos).toBe(29900);
  });
});
