/** Governança da transição comercial em PostgreSQL descartável (dados sintéticos): distribuição por faixa, 12 meses sem misturar avulso/teste com plano, projeção. */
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
let app: express.Express; let pool: any; let mesAtual = ""; let mesMenos2 = "";

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, ativa boolean default true, status text default 'ATIVO', tipo_unidade text)`);
  await pool.query(`CREATE TABLE segmentos_catalogo (id serial primary key, nome text)`);
  await pool.query(`CREATE TABLE empresa_segmentos (id serial primary key, empresa_id int, segmento_id int, especialidade_id int)`);
  await pool.query(`CREATE TABLE professionals (id serial primary key, empresa_id int)`);
  await pool.query(`CREATE TABLE clients (id serial primary key, empresa_id int)`);
  await pool.query(`CREATE TABLE locations (id serial primary key, empresa_id int)`);
  await pool.query(`CREATE TABLE cat_planos (id serial primary key, codigo text, nome text, modulos jsonb, preco_mensal_centavos int, ordem int)`);
  await pool.query(`CREATE TABLE asaas_cobranca_financeiro (charge_id text primary key, origem_tabela text, empresa_id int, status_asaas text, bruto_centavos bigint, data_criacao text, data_pagamento text, deletada boolean default false)`);
  await pool.query(`INSERT INTO cat_planos (codigo, nome, modulos, preco_mensal_centavos, ordem) VALUES
    ('nucleo','Núcleo','["agenda"]',49700,1),('operacao','Operação','["agenda","estoque"]',99700,2),('automacao','Automação','["agenda","estoque","exames"]',179700,3),('full','Full','["agenda"]',350000,4)`);
  await pool.query(`INSERT INTO segmentos_catalogo (nome) VALUES ('Medicina'),('Odontologia'),('Psicologia')`);
  // 1 Medicina (máxima), 2 Odontologia (média), 3 Psicologia (mínima), 4 Psicologia + Medicina (máxima), 5 sem especialidade (mínima), 6 Psicologia com 100 clientes (máxima por uso), 7 inativa
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Emp1'),('Emp2'),('Emp3'),('Emp4'),('Emp5'),('Emp6')`);
  await pool.query(`INSERT INTO empresas (nome, ativa) VALUES ('Inativa', false)`);
  await pool.query(`INSERT INTO empresa_segmentos (empresa_id, segmento_id) VALUES (1,1),(2,2),(3,3),(4,3),(4,1),(6,3)`);
  await pool.query(`INSERT INTO clients (empresa_id) SELECT 6 FROM generate_series(1,100)`);
  mesAtual = (await pool.query(`SELECT to_char(NOW() AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') m`)).rows[0].m;
  mesMenos2 = (await pool.query(`SELECT to_char((NOW() AT TIME ZONE 'America/Sao_Paulo') - interval '2 months','YYYY-MM') m`)).rows[0].m;
  await pool.query(`INSERT INTO asaas_cobranca_financeiro VALUES
    ('a','concierge',NULL,'RECEIVED',15000,'${mesMenos2}-01','${mesMenos2}-05',false),
    ('b','teste',NULL,'RECEIVED',500,'${mesAtual}-01','${mesAtual}-02',false),
    ('c',NULL,NULL,'RECEIVED',700,'${mesAtual}-01','${mesAtual}-03',false),
    ('d','plano',1,'RECEIVED',49700,'${mesAtual}-01','${mesAtual}-04',false),
    ('e','concierge',NULL,'OVERDUE',9999,'${mesAtual}-01',NULL,false),
    ('f','concierge',NULL,'RECEIVED',8888,'${mesAtual}-01','${mesAtual}-04',true),
    ('g','concierge',NULL,'RECEIVED',7777,'2019-01-01','2019-01-05',false)`);
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/transicao-comercial")).default);
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

const REGISTROS = ["asaas_cobranca_financeiro", "cat_contratos"];

describe("distribuição de planos por faixa", () => {
  it("não-titular recebe 403", async () => {
    auth.owner = false;
    expect((await request(app).post("/api/paxcare/transicao-comercial/distribuir")).status).toBe(403);
    expect((await request(app).get("/api/paxcare/transicao-comercial/governanca")).status).toBe(403);
    auth.owner = true;
  });

  it("aplica faixa mínima, média e máxima às empresas ativas, ignora a inativa e grava histórico", async () => {
    const antesCobr = (await pool.query("SELECT count(*)::int n FROM asaas_cobranca_financeiro")).rows[0].n;
    const r = await request(app).post("/api/paxcare/transicao-comercial/distribuir");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ aplicadas: 6, jaConfiguradas: 0, porFaixa: { minima: 2, media: 1, maxima: 3 } });
    const linhas = (await pool.query("SELECT empresa_id, plano_codigo, mensalidade_centavos, licenca_centavos, situacao_cobranca FROM transicao_comercial_empresa ORDER BY 1")).rows;
    expect(linhas.map((l: any) => l.plano_codigo)).toEqual(["automacao", "operacao", "nucleo", "automacao", "nucleo", "automacao"]);
    expect(linhas.map((l: any) => Number(l.mensalidade_centavos))).toEqual([179700, 99700, 49700, 179700, 49700, 179700]);
    expect(linhas.every((l: any) => Number(l.licenca_centavos) === 500000 && l.situacao_cobranca === "desligada")).toBe(true);
    expect((await pool.query("SELECT count(*)::int n FROM transicao_comercial_hist")).rows[0].n).toBe(6);
    // nenhuma cobrança criada
    expect((await pool.query("SELECT count(*)::int n FROM asaas_cobranca_financeiro")).rows[0].n).toBe(antesCobr);
    expect(REGISTROS.length).toBeGreaterThan(0);
  });

  it("é idempotente e nunca sobrescreve edição humana", async () => {
    await request(app).put("/api/paxcare/transicao-comercial/empresas/3").send({ planoCodigo: "full", licencaCentavos: 123400, mensalidadeCentavos: 350000, inicioMes: "2027-05", modulos: [], celulas: [], observacao: "ajuste manual" });
    const r = await request(app).post("/api/paxcare/transicao-comercial/distribuir");
    expect(r.body).toMatchObject({ aplicadas: 0, jaConfiguradas: 6 });
    const e3 = (await pool.query("SELECT plano_codigo, licenca_centavos, observacao FROM transicao_comercial_empresa WHERE empresa_id = 3")).rows[0];
    expect(e3).toMatchObject({ plano_codigo: "full", observacao: "ajuste manual" });
  });
});

describe("governança: 12 meses e projeção", () => {
  it("separa plano, avulso, teste e sem origem; ignora cancelada, não paga e fora da janela; estima sem chamar de recebido", async () => {
    const r = await request(app).get("/api/paxcare/transicao-comercial/governanca");
    expect(r.status).toBe(200);
    expect(r.body.meses).toHaveLength(12);
    expect(r.body.meses[11].mes).toBe(mesAtual);
    const cur = r.body.meses[11]; const m2 = r.body.meses[9];
    expect(m2.mes).toBe(mesMenos2);
    expect(m2).toMatchObject({ recebidoAvulso: 15000, recebidoPlano: 0, recebidoTeste: 0, recebidoSemOrigem: 0 });
    expect(cur).toMatchObject({ recebidoPlano: 49700, recebidoAvulso: 0, recebidoTeste: 500, recebidoSemOrigem: 700 });
    const somaMens = 179700 + 99700 + 350000 + 179700 + 49700 + 179700; // empresa 3 editada para Full
    expect(cur.estimadoMensalidades).toBe(somaMens);
    expect(r.body.meses[0].mediaEstimado3m).toBeNull();
    expect(r.body.meses[2].mediaEstimado3m).toBe(somaMens);
    expect(r.body.resumo3m.estimadoMensalidades).toBe(somaMens);
    expect(r.body.totais12m).toMatchObject({ recebidoAvulso: 15000, recebidoPlano: 49700, recebidoTeste: 500, recebidoSemOrigem: 700 });
    expect(r.body.avisoEstimativa).toMatch(/Não são pagamentos recebidos, contratos firmados/);
    expect(r.body.contratosAtivos).toBe(0);
  });

  it("projeção dos próximos 12 meses: licença no mês de início e mensalidade depois; empresa sem edição segue o plano proposto", async () => {
    const r = await request(app).get("/api/paxcare/transicao-comercial/governanca");
    expect(r.body.projecao).toHaveLength(12);
    const p0 = r.body.projecao[0];
    expect(p0.mes > mesAtual).toBe(true);
    expect(p0.licenca).toBe(5 * 500000); // 5 empresas começam no 1º mês; a empresa 3 editada começa em 2027-05
    expect(r.body.projecao.every((p: any) => p.total === p.licenca + p.mensalidade)).toBe(true);
    expect(r.body.distribuicao.reduce((s: number, d: any) => s + d.qtd, 0)).toBe(6);
    expect(r.body.empresas.find((e: any) => e.empresaId === 1)).toMatchObject({ planoCodigo: "automacao", faixa: "maxima", modulos: ["agenda", "estoque", "exames"], situacaoCobranca: "desligada" });
    expect(r.body.criterio.length).toBeGreaterThanOrEqual(3);
  });
});
