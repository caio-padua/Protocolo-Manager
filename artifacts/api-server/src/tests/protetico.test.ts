import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasProtetico } from "../routes/protetico";
import { abaixoDoMinimo, espessuraCritica, minutosRestantes, rotuloValido, casoValido } from "../lib/protetico/servico";
import {
  agruparClinicas, atrasado, indicadores, quantidadeEntradaValida, resumoFinanceiro, sugestaoCompra, valorCentavosValido, custoReposicaoCentavos,
  type CasoCalc,
} from "../lib/protetico/calculos";

// Banco descartável, empresas e casos 100% fictícios. Sem IA, sem segredo, sem envio externo.
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
let sessao: { empresaId: number; dono: boolean } | null = { empresaId: 1, dono: false };
const app = express();
app.use(express.json());

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE empresas (id serial PRIMARY KEY, nome text)");
  await pg.pool.query("INSERT INTO empresas (nome) VALUES ('Lab A'),('Lab B')");
  const sqlTabelas = readFileSync(new URL("../../../../scripts/migrations/20261220_pax_protetico.sql", import.meta.url), "utf8").split("DO $$")[0];
  await pg.pool.query(sqlTabelas);
  const sqlTabelas2 = readFileSync(new URL("../../../../scripts/migrations/20261220b_pax_protetico_workspace.sql", import.meta.url), "utf8").split("DO $$")[0];
  await pg.pool.query(sqlTabelas2);
  await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (1,0,'Recebido'),(1,1,'Conferido'),(1,2,'Pronto'),(2,0,'Recebido'),(2,1,'Pronto')`);
  await pg.pool.query(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, etapa_ordem, espessura_min_mm) VALUES (1,'A','11','Lente',1,0.25),(1,'B','12','Coroa',2,1.0),(2,'C','21','Coroa',0,NULL)`);
  await pg.pool.query(`INSERT INTO protetico_estoque (empresa_id, item, quantidade, minimo) VALUES (1,'Pastilha',2,5),(1,'Bloco',9,5),(2,'Outro',1,1)`);
  await pg.pool.query(`INSERT INTO protetico_forno_lotes (empresa_id, programa, casos, duracao_min, iniciado_em) VALUES
    (1,'Parado',1,25,NULL),(1,'Concluído',1,25, now() - interval '2 hours'),(2,'Outra empresa',1,10,NULL)`);
  await pg.pool.query(`INSERT INTO protetico_equipamentos (empresa_id, tipo, nome) VALUES (1,'fresadora','Fresa 1'),(1,'fresadora','Fresa 2'),(2,'fresadora','Fresa alheia')`);
  await pg.pool.query(`UPDATE protetico_estoque SET custo_centavos = 1000, maximo = 8 WHERE empresa_id = 1 AND item = 'Pastilha'`);
  await pg.pool.query(`INSERT INTO protetico_rotulos (empresa_id, chave, valor) VALUES (1,'botao_recepcao','Chegada do Caso')`);
  app.use((req, _res, next) => { (req as any).tenantContext = sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: sessao.dono }; next(); });
  app.use(criarRotasProtetico({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); } }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("Pax Protético — regras puras (determinístico)", () => {
  it("estoque abaixo do mínimo, espessura e forno", () => {
    expect(abaixoDoMinimo(2, 5)).toBe(true);
    expect(abaixoDoMinimo(5, 5)).toBe(false);
    expect(abaixoDoMinimo(0, 0)).toBe(false);
    expect(espessuraCritica(0.29)).toBe(true);
    expect(espessuraCritica(0.3)).toBe(false);
    expect(espessuraCritica(null)).toBe(false);
    const agora = new Date("2026-12-20T12:00:00Z");
    expect(minutosRestantes("2026-12-20T11:51:00Z", 25, agora)).toBe(16);
    expect(minutosRestantes("2026-12-20T10:00:00Z", 25, agora)).toBe(0);
    expect(minutosRestantes(null, 25, agora)).toBeNull();
  });
  it("valida rótulo e caso", () => {
    expect(rotuloValido("  Chegada  ")).toBe("Chegada");
    expect(() => rotuloValido("")).toThrow();
    expect(() => rotuloValido("x".repeat(41))).toThrow();
    expect(() => casoValido({ clienteRef: "A" })).toThrow();
    expect(() => casoValido({ clienteRef: "A", dente: "11", servico: "Lente", prazo: "20/12/2026" })).toThrow();
    expect(casoValido({ clienteRef: "A", dente: "11", servico: "Lente" }).servico).toBe("Lente");
  });
});

describe("Pax Protético — API e isolamento (determinístico)", () => {
  it("exige sessão", async () => {
    sessao = null;
    expect((await request(app).get("/protetico/panorama")).status).toBe(401);
    expect((await request(app).post("/protetico/casos/1/avancar")).status).toBe(401);
    sessao = { empresaId: 1, dono: false };
  });
  it("panorama traz só a empresa da sessão", async () => {
    const r = await request(app).get("/protetico/panorama");
    expect(r.status).toBe(200);
    expect(r.body.casos).toHaveLength(2);
    expect(r.body.etapas).toHaveLength(3);
    expect(r.body.rotulos.botao_recepcao).toBe("Chegada do Caso");
    expect(r.body.estoque.find((e: any) => e.item === "Pastilha").abaixoDoMinimo).toBe(true);
    expect(r.body.casos.find((c: any) => c.clienteRef === "A").espessuraCritica).toBe(true);
  });
  it("não-dono não lê outra empresa; dono lê, mas não grava", async () => {
    const naoDono = await request(app).get("/protetico/panorama?empresaId=2");
    expect(naoDono.body.casos).toHaveLength(2);
    sessao = { empresaId: 1, dono: true };
    const dono = await request(app).get("/protetico/panorama?empresaId=2");
    expect(dono.body.casos).toHaveLength(1);
    expect((await request(app).post("/protetico/casos/3/avancar?empresaId=2")).status).toBe(403);
    expect((await request(app).put("/protetico/rotulos/botao_recepcao?empresaId=2").send({ valor: "X" })).status).toBe(403);
    sessao = { empresaId: 1, dono: false };
  });
  it("avançar etapa: ok, última etapa 409, caso alheio 404", async () => {
    const ok = await request(app).post("/protetico/casos/1/avancar");
    expect(ok.status).toBe(200);
    expect(ok.body.etapaOrdem).toBe(2);
    expect((await request(app).post("/protetico/casos/1/avancar")).status).toBe(409);
    expect((await request(app).post("/protetico/casos/3/avancar")).status).toBe(404);
    expect((await request(app).post("/protetico/casos/2/avancar")).status).toBe(409); // caso 2 já nasceu na última etapa
  });
  it("registra caso na etapa 0 e valida entrada", async () => {
    expect((await request(app).post("/protetico/casos").send({ clienteRef: "Z" })).status).toBe(400);
    const r = await request(app).post("/protetico/casos").send({ clienteRef: "Z", dente: "13", servico: "Coroa", prazo: "2026-12-30" });
    expect(r.status).toBe(201);
    const p = await request(app).get("/protetico/panorama");
    expect(p.body.casos.find((c: any) => c.clienteRef === "Z").etapaOrdem).toBe(0);
  });
  it("troca rótulo só da chave permitida", async () => {
    expect((await request(app).put("/protetico/rotulos/botao_recepcao").send({ valor: "Balcão de Entrada" })).status).toBe(200);
    expect((await request(app).get("/protetico/panorama")).body.rotulos.botao_recepcao).toBe("Balcão de Entrada");
    expect((await request(app).put("/protetico/rotulos/outra").send({ valor: "X" })).status).toBe(400);
    expect((await request(app).put("/protetico/rotulos/botao_recepcao").send({ valor: "" })).status).toBe(400);
  });
});

const caso = (o: Partial<CasoCalc> & { id: number }): CasoCalc => ({ clinicaOrigemNome: "Clínica X", etapaOrdem: 0, prazo: null, espessuraMinMm: null, valorCentavos: 0, ...o });

describe("Pax Protético — cálculos dos painéis (determinístico)", () => {
  const etapas = [{ ordem: 0, rotulo: "Recebido" }, { ordem: 1, rotulo: "Meio" }, { ordem: 2, rotulo: "Pronto" }];
  const hoje = "2026-12-20";
  it("reposição sugerida: até o máximo, ou até o mínimo sem máximo; nunca negativa", () => {
    expect(sugestaoCompra(2, 5, 8)).toBe(6);
    expect(sugestaoCompra(2, 5, 0)).toBe(3);
    expect(sugestaoCompra(5, 5, 8)).toBe(0);
    expect(sugestaoCompra(0, 0, 0)).toBe(0);
    expect(sugestaoCompra(3.5, 4, 3)).toBe(0.5); // máximo menor que o mínimo: usa o mínimo
    expect(custoReposicaoCentavos({ quantidade: 2, minimo: 5, maximo: 8, custoCentavos: 1000 })).toBe(6000);
    expect(custoReposicaoCentavos({ quantidade: 0.1, minimo: 0.3, maximo: 0, custoCentavos: 333 })).toBe(67);
  });
  it("atraso só vale para caso ainda em produção", () => {
    expect(atrasado(caso({ id: 1, etapaOrdem: 1, prazo: "2026-12-19" }), 2, hoje)).toBe(true);
    expect(atrasado(caso({ id: 2, etapaOrdem: 2, prazo: "2026-12-19" }), 2, hoje)).toBe(false);
    expect(atrasado(caso({ id: 3, etapaOrdem: 1, prazo: hoje }), 2, hoje)).toBe(false);
    expect(atrasado(caso({ id: 4, etapaOrdem: 1, prazo: null }), 2, hoje)).toBe(false);
  });
  it("indicadores, clínicas e financeiro batem com a conta feita à mão", () => {
    const casos = [
      caso({ id: 1, etapaOrdem: 0, prazo: hoje, valorCentavos: 10000, clinicaOrigemNome: "A" }),
      caso({ id: 2, etapaOrdem: 1, prazo: "2026-12-18", valorCentavos: 20000, clinicaOrigemNome: "A" }),
      caso({ id: 3, etapaOrdem: 2, prazo: hoje, valorCentavos: 5000, clinicaOrigemNome: "B", espessuraMinMm: 0.2 }),
      caso({ id: 4, etapaOrdem: 1, valorCentavos: 1000, clinicaOrigemNome: null }),
    ];
    const estoque = [{ quantidade: 2, minimo: 5, maximo: 8, custoCentavos: 1000 }, { quantidade: 9, minimo: 5, maximo: 8, custoCentavos: 1000 }];
    expect(indicadores(casos, estoque, etapas, hoje)).toEqual({
      ordensEmProducao: 3, entregasHoje: 2, ordensComAlerta: 2, itensParaRepor: 1, valorEmProducaoCentavos: 31000,
    });
    const cl = agruparClinicas(casos, 2);
    expect(cl.map((c) => [c.nome, c.ordens, c.emProducao, c.prontas, c.valorCentavos])).toEqual([
      ["A", 2, 2, 0, 30000], ["B", 1, 0, 1, 5000], ["Sem clínica informada", 1, 1, 0, 1000],
    ]);
    const f = resumoFinanceiro(casos, estoque, etapas);
    expect(f.valorTotalCentavos).toBe(36000);
    expect(f.valorEmProducaoCentavos + f.valorProntoParaEnviarCentavos).toBe(36000);
    expect(f.valorProntoParaEnviarCentavos).toBe(5000);
    expect(f.porEtapa.map((e) => [e.ordens, e.valorCentavos])).toEqual([[1, 10000], [2, 21000], [1, 5000]]);
    expect(f.custoReposicaoCentavos).toBe(6000);
  });
  it("valida quantidade de entrada e valor do caso", () => {
    expect(quantidadeEntradaValida(2)).toBe(2);
    expect(quantidadeEntradaValida("2,5")).toBe(2.5);
    for (const ruim of [0, -1, NaN, "", "abc", 100001, null, undefined]) expect(quantidadeEntradaValida(ruim as any)).toBeNull();
    expect(valorCentavosValido(undefined)).toBe(0);
    expect(valorCentavosValido(35000)).toBe(35000);
    expect(valorCentavosValido(-1)).toBeNull();
    expect(valorCentavosValido(1.5)).toBeNull();
    expect(valorCentavosValido(100_000_001)).toBeNull();
  });
});

describe("Pax Protético — tela completa: API (determinístico)", () => {
  const ids = async () => {
    const p = (await request(app).get("/protetico/panorama")).body;
    return { p, f1: p.equipamentos.find((e: any) => e.nome === "Fresa 1").id as number, f2: p.equipamentos.find((e: any) => e.nome === "Fresa 2").id as number,
      alheia: (await pg.pool.query("SELECT id FROM protetico_equipamentos WHERE nome='Fresa alheia'")).rows[0].id as number };
  };
  it("panorama traz indicadores, clínicas, financeiro, equipamentos e a data de hoje", async () => {
    const { p } = await ids();
    expect(p.hoje).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(p.equipamentos).toHaveLength(2);
    expect(p.indicadores.itensParaRepor).toBe(1);
    expect(p.financeiro.custoReposicaoCentavos).toBe(6000); // Pastilha: 2 -> 8 = 6 x R$ 10,00
    expect(p.estoque.find((e: any) => e.item === "Pastilha").sugestaoCompra).toBe(6);
    expect(Array.isArray(p.clinicas)).toBe(true);
    expect(Array.isArray(p.modulos)).toBe(true);
  });
  it("status da fresadora: exige caso da própria empresa, bloqueia caso duplicado e solta o caso na manutenção", async () => {
    const { f1, f2, alheia } = await ids();
    const casoProprio = (await pg.pool.query("SELECT id FROM protetico_casos WHERE empresa_id=1 ORDER BY id LIMIT 1")).rows[0].id;
    const casoAlheio = (await pg.pool.query("SELECT id FROM protetico_casos WHERE empresa_id=2 LIMIT 1")).rows[0].id;
    expect((await request(app).put(`/protetico/equipamentos/${f1}`).send({ status: "voando" })).status).toBe(400);
    expect((await request(app).put(`/protetico/equipamentos/${f1}`).send({ status: "em_producao" })).status).toBe(400);
    expect((await request(app).put(`/protetico/equipamentos/${f1}`).send({ status: "em_producao", casoId: casoAlheio })).status).toBe(404);
    expect((await request(app).put(`/protetico/equipamentos/${alheia}`).send({ status: "manutencao" })).status).toBe(404);
    const ok = await request(app).put(`/protetico/equipamentos/${f1}`).send({ status: "em_producao", casoId: casoProprio });
    expect(ok.status).toBe(200);
    expect((await request(app).put(`/protetico/equipamentos/${f2}`).send({ status: "em_producao", casoId: casoProprio })).status).toBe(409);
    const m = await request(app).put(`/protetico/equipamentos/${f1}`).send({ status: "manutencao", casoId: casoProprio });
    expect(m.body).toMatchObject({ status: "manutencao", casoId: null });
    expect((await request(app).put(`/protetico/equipamentos/${f2}`).send({ status: "em_producao", casoId: casoProprio })).status).toBe(200);
  });
  it("entrada de estoque soma no banco, registra movimento e respeita isolamento", async () => {
    const { p } = await ids();
    const pastilha = p.estoque.find((e: any) => e.item === "Pastilha");
    const outro = (await pg.pool.query("SELECT id FROM protetico_estoque WHERE empresa_id=2")).rows[0].id;
    expect((await request(app).post(`/protetico/estoque/${pastilha.id}/entrada`).send({ quantidade: 0 })).status).toBe(400);
    expect((await request(app).post(`/protetico/estoque/${pastilha.id}/entrada`).send({ quantidade: -3 })).status).toBe(400);
    expect((await request(app).post(`/protetico/estoque/${outro}/entrada`).send({ quantidade: 3 })).status).toBe(404);
    const r = await request(app).post(`/protetico/estoque/${pastilha.id}/entrada`).send({ quantidade: 6 });
    expect(r.status).toBe(200);
    expect(r.body.quantidade).toBe(8);
    const novo = (await request(app).get("/protetico/panorama")).body.estoque.find((e: any) => e.item === "Pastilha");
    expect(novo.abaixoDoMinimo).toBe(false);
    expect(novo.sugestaoCompra).toBe(0);
    const mov = await pg.pool.query("SELECT delta::float8 AS d FROM protetico_estoque_mov WHERE estoque_id=$1", [pastilha.id]);
    expect(mov.rows.map((x: { d: number }) => x.d)).toEqual([6]);
    expect((await request(app).get("/protetico/panorama?empresaId=1")).status).toBe(200);
    sessao = { empresaId: 1, dono: true };
    expect((await request(app).post(`/protetico/estoque/${outro}/entrada?empresaId=2`).send({ quantidade: 1 })).status).toBe(403);
    sessao = { empresaId: 1, dono: false };
  });
  it("forno: inicia parado ou concluído, recusa em andamento, isola empresa", async () => {
    const lotes = (await ids()).p.forno;
    const parado = lotes.find((l: any) => l.programa === "Parado").id;
    const concluido = lotes.find((l: any) => l.programa === "Concluído").id;
    const alheio = (await pg.pool.query("SELECT id FROM protetico_forno_lotes WHERE empresa_id=2")).rows[0].id;
    expect((await request(app).post(`/protetico/forno/${parado}/iniciar`)).status).toBe(200);
    expect((await request(app).post(`/protetico/forno/${parado}/iniciar`)).status).toBe(409);
    expect((await request(app).post(`/protetico/forno/${concluido}/iniciar`)).status).toBe(200);
    expect((await request(app).post(`/protetico/forno/${alheio}/iniciar`)).status).toBe(404);
    const depois = (await request(app).get("/protetico/panorama")).body.forno.find((l: any) => l.id === parado);
    expect(depois.minutosRestantes).toBeGreaterThanOrEqual(24);
  });
  it("registrar caso aceita valor em centavos e recusa valor inválido", async () => {
    expect((await request(app).post("/protetico/casos").send({ clienteRef: "V", dente: "11", servico: "Coroa", valorCentavos: -5 })).status).toBe(400);
    expect((await request(app).post("/protetico/casos").send({ clienteRef: "V", dente: "11", servico: "Coroa", valorCentavos: 48000 })).status).toBe(201);
    const c = (await request(app).get("/protetico/panorama")).body.casos.find((x: any) => x.clienteRef === "V");
    expect(c.valorCentavos).toBe(48000);
  });
  it("rótulos novos do produto são editáveis", async () => {
    expect((await request(app).put("/protetico/rotulos/produto_nome").send({ valor: "Pax Protético" })).status).toBe(200);
    expect((await request(app).get("/protetico/panorama")).body.rotulos.produto_nome).toBe("Pax Protético");
  });
});
