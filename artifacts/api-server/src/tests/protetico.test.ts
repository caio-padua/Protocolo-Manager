import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { aplicarEloE1 } from "./helpers/protetico-e1";
import { criarRotasProtetico } from "../routes/protetico";
import { criarRotasOdonto } from "../routes/odonto";
import { abaixoDoMinimo, espessuraCritica, minutosRestantes, rotuloValido, casoValido } from "../lib/protetico/servico";
import {
  agruparClinicas, atrasado, estadoEspessura, indicadores, limiteDeEspessura, quantidadeCasoValida, quantidadeEntradaValida, resumoFinanceiro, sugestaoCompra,
  valorCentavosValido, valorUnitarioCentavos,
  custoReposicaoCentavos, type CasoCalc,
} from "../lib/protetico/calculos";
import { acessoDoModulo, mapaDeAcessos, type ModuloLinha } from "../lib/protetico/licenca";

// Banco descartável, empresas e casos 100% fictícios. Sem IA, sem segredo, sem envio externo.
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
let sessao: { empresaId: number; dono: boolean; perfil?: string } | null = { empresaId: 1, dono: false, perfil: "admin" };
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
  const sqlTabelas3 = readFileSync(new URL("../../../../scripts/migrations/20261220d_dentalworks_licenca_espessura_atalhos.sql", import.meta.url), "utf8").split("DO $$")[0];
  await pg.pool.query(sqlTabelas3);
  // Ampliação dos atalhos (7 posições): o primeiro bloco da migração troca a faixa permitida de posições.
  const sqlTabelas4 = readFileSync(new URL("../../../../scripts/migrations/20261220e_dentalworks_atalhos_ampliados.sql", import.meta.url), "utf8").split("DO $$");
  await pg.pool.query("DO $$" + sqlTabelas4[1]);
  // Jornada do paciente Anderson (quantidade por ordem): arquivo inteiro. No banco descartável não existe a empresa 143,
  // então o bloco de dados de demonstração se recusa a rodar e só a coluna e a restrição de quantidade são criadas.
  await pg.pool.query(readFileSync(new URL("../../../../scripts/migrations/20261220f_dentalworks_jornada_anderson.sql", import.meta.url), "utf8"));
  await pg.pool.query(readFileSync(new URL("../../../../scripts/migrations/pax-master-05-dentalworks-aceite.sql", import.meta.url), "utf8"));
  await aplicarEloE1(pg.pool);
  // Laboratório A (1) com todos os módulos contratados; financeiro só para o perfil admin. Laboratório B (2) só com a base.
  await pg.pool.query(`INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem, perfis) VALUES
    (1,'base','Base do laboratório','x','ativo',1,'{}'),(1,'maquinas','Máquinas e forno','x','ativo',3,'{}'),(1,'estoque','Estoque e compras','x','ativo',4,'{}'),
    (1,'financeiro','Financeiro','x','ativo',5,'{admin}'),(1,'odontograma_3d','Odontograma 3D','x','ativo',8,'{}'),(1,'rede','Rede','x','disponivel',6,'{}'),
    (2,'base','Base do laboratório','x','ativo',1,'{}'),(2,'maquinas','Máquinas e forno','x','disponivel',3,'{}')`);
  await pg.pool.query(`INSERT INTO protetico_espessura_minima (empresa_id, material, indicacao, minimo_mm) VALUES
    (1,'Dissilicato de lítio','Lente',0.30),(1,'Dissilicato de lítio','Coroa',1.00),(1,'Zircônia','Coroa',0.50),(2,'Zircônia','Coroa',0.90)`);
  await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (1,0,'Recebido'),(1,1,'Conferido'),(1,2,'Pronto'),(2,0,'Recebido'),(2,1,'Pronto')`);
  await pg.pool.query(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, material, etapa_ordem, espessura_min_mm) VALUES (1,'A','11','Lente','Dissilicato de lítio',1,0.25),(1,'B','12','Coroa','Dissilicato de lítio',2,1.0),(2,'C','21','Coroa','Zircônia',0,NULL)`);
  await pg.pool.query(`INSERT INTO protetico_estoque (empresa_id, item, quantidade, minimo) VALUES (1,'Pastilha',2,5),(1,'Bloco',9,5),(2,'Outro',1,1)`);
  await pg.pool.query(`INSERT INTO protetico_forno_lotes (empresa_id, programa, casos, duracao_min, iniciado_em) VALUES
    (1,'Parado',1,25,NULL),(1,'Concluído',1,25, now() - interval '2 hours'),(2,'Outra empresa',1,10,NULL)`);
  await pg.pool.query(`INSERT INTO protetico_equipamentos (empresa_id, tipo, nome) VALUES (1,'fresadora','Fresa 1'),(1,'fresadora','Fresa 2'),(2,'fresadora','Fresa alheia')`);
  await pg.pool.query(`UPDATE protetico_estoque SET custo_centavos = 1000, maximo = 8 WHERE empresa_id = 1 AND item = 'Pastilha'`);
  await pg.pool.query(`INSERT INTO protetico_rotulos (empresa_id, chave, valor) VALUES (1,'botao_recepcao','Chegada do Caso')`);
  app.use((req, _res, next) => { (req as any).tenantContext = sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: sessao.dono, perfilPlataforma: sessao.dono ? "platform_owner" : (sessao.perfil ?? "admin") }; next(); });
  app.use(criarRotasProtetico({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); } }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("Pax Protético — regras puras (determinístico)", () => {
  it("estoque abaixo do mínimo, espessura e forno", () => {
    expect(abaixoDoMinimo(2, 5)).toBe(true);
    expect(abaixoDoMinimo(5, 5)).toBe(false);
    expect(abaixoDoMinimo(0, 0)).toBe(false);
    expect(espessuraCritica(0.29, 0.3)).toBe(true);
    expect(espessuraCritica(0.3, 0.3)).toBe(false);
    expect(espessuraCritica(null, 0.3)).toBe(false);
    expect(espessuraCritica(0.1, null)).toBe(false); // sem limite cadastrado não há alerta inventado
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
    sessao = { empresaId: 1, dono: false, perfil: "admin" };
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
    sessao = { empresaId: 1, dono: false, perfil: "admin" };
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

const caso = (o: Partial<CasoCalc> & { id: number }): CasoCalc => ({ clinicaOrigemNome: "Clínica X", etapaOrdem: 0, prazo: null, espessuraMinMm: null, limiteEspessuraMm: null, valorCentavos: 0, ...o });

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
      caso({ id: 3, etapaOrdem: 2, prazo: hoje, valorCentavos: 5000, clinicaOrigemNome: "B", espessuraMinMm: 0.2, limiteEspessuraMm: 0.3 }),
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
  it("quantidade por ordem: 4 lentes x R$ 650,00 = R$ 2.600,00; unitário só quando a divisão é exata", () => {
    expect(valorUnitarioCentavos(260000, 4)).toBe(65000);
    expect(4 * (valorUnitarioCentavos(260000, 4) as number)).toBe(260000);
    expect(valorUnitarioCentavos(100000, 3)).toBeNull(); // 333,33 não fecha: nunca arredonda para "fechar a conta"
    expect(valorUnitarioCentavos(0, 2)).toBe(0);
    expect(valorUnitarioCentavos(48000, 1)).toBe(48000);
    for (const ruim of [[-1, 2], [1.5, 2], [100, 0], [100, -1], [100, 1.5], [NaN, 1]]) expect(valorUnitarioCentavos(ruim[0], ruim[1])).toBeNull();
    expect(quantidadeCasoValida(undefined)).toBe(1);
    expect(quantidadeCasoValida("")).toBe(1);
    expect(quantidadeCasoValida(4)).toBe(4);
    expect(quantidadeCasoValida("12")).toBe(12);
    expect(quantidadeCasoValida(99)).toBe(99);
    for (const ruim of [0, -1, 100, 1.5, "abc", "1,5", "4.0", NaN, Infinity, {}, []]) expect(quantidadeCasoValida(ruim as any)).toBeNull();
    expect(casoValido({ clienteRef: "A", dente: "11", servico: "Lente" }).quantidade).toBe(1);
    expect(casoValido({ clienteRef: "A", dente: "11", servico: "Lente", quantidade: 4, valorCentavos: 260000 })).toMatchObject({ quantidade: 4, valorCentavos: 260000 });
    expect(() => casoValido({ clienteRef: "A", dente: "11", servico: "Lente", quantidade: 0 })).toThrow(/1 a 99/);
  });
  it("somas por clínica, por etapa e total fecham entre si com ordens de várias peças", () => {
    const casos = [
      caso({ id: 1, etapaOrdem: 2, valorCentavos: 260000, clinicaOrigemNome: "Aurora" }),
      caso({ id: 2, etapaOrdem: 0, valorCentavos: 55000, clinicaOrigemNome: "Vila Verde" }),
      caso({ id: 3, etapaOrdem: 2, valorCentavos: 96000, clinicaOrigemNome: "Vila Verde" }),
      caso({ id: 4, etapaOrdem: 1, valorCentavos: 35000, clinicaOrigemNome: "Aurora" }),
    ];
    const f = resumoFinanceiro(casos, [], etapas);
    const porClinica = agruparClinicas(casos, 2);
    const total = casos.reduce((a, c) => a + c.valorCentavos, 0);
    expect(total).toBe(446000);
    expect(f.valorTotalCentavos).toBe(total);
    expect(porClinica.reduce((a, c) => a + c.valorCentavos, 0)).toBe(total);
    expect(f.porEtapa.reduce((a, e) => a + e.valorCentavos, 0)).toBe(total);
    expect(porClinica.reduce((a, c) => a + c.ordens, 0)).toBe(casos.length);
    expect(f.porEtapa.reduce((a, e) => a + e.ordens, 0)).toBe(casos.length);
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
    sessao = { empresaId: 1, dono: false, perfil: "admin" };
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
  it("registrar caso com quantidade: guarda total e quantidade, assume 1 quando ausente e recusa valores fora de 1 a 99", async () => {
    const base = { clienteRef: "Qtd", dente: "12, 11, 21, 22", servico: "Lente", valorCentavos: 260000 };
    for (const ruim of [0, -1, 100, 1.5, "abc"]) {
      const r = await request(app).post("/protetico/casos").send({ ...base, quantidade: ruim });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/1 a 99/);
    }
    expect((await request(app).post("/protetico/casos").send({ ...base, quantidade: 4 })).status).toBe(201);
    expect((await request(app).post("/protetico/casos").send({ ...base, clienteRef: "SemQtd", dente: "13" })).status).toBe(201);
    const p = (await request(app).get("/protetico/panorama")).body;
    const q = p.casos.find((x: any) => x.clienteRef === "Qtd");
    expect(q).toMatchObject({ quantidade: 4, valorCentavos: 260000, dente: "12, 11, 21, 22" });
    expect(p.casos.find((x: any) => x.clienteRef === "SemQtd").quantidade).toBe(1);
    expect(typeof q.atualizadoEm).toBe("string");
    // O valor total é o que alimenta indicadores, clínicas e financeiro: nada é multiplicado de novo.
    const somaCasos = p.casos.reduce((a: number, c: any) => a + c.valorCentavos, 0);
    expect(p.financeiro.valorTotalCentavos).toBe(somaCasos);
    expect(p.clinicas.reduce((a: number, c: any) => a + c.valorCentavos, 0)).toBe(somaCasos);
    expect(p.financeiro.porEtapa.reduce((a: number, e: any) => a + e.valorCentavos, 0)).toBe(somaCasos);
    // Banco: a restrição também barra quantidade inválida gravada por fora da API.
    await expect(pg.pool.query("UPDATE protetico_casos SET quantidade = 0 WHERE cliente_ref = 'Qtd'")).rejects.toThrow();
    await expect(pg.pool.query("UPDATE protetico_casos SET quantidade = 100 WHERE cliente_ref = 'Qtd'")).rejects.toThrow();
  });
  it("rótulos novos do produto são editáveis", async () => {
    expect((await request(app).put("/protetico/rotulos/produto_nome").send({ valor: "PAX DentalWorks" })).status).toBe(200);
    expect((await request(app).get("/protetico/panorama")).body.rotulos.produto_nome).toBe("PAX DentalWorks");
  });
});

const modulo = (o: Partial<ModuloLinha> & { chave: string }): ModuloLinha => ({ nome: o.chave, descricao: "x", estado: "ativo", perfis: [], ...o });

describe("PAX DentalWorks — espessura por material e indicação (determinístico)", () => {
  const limites = [
    { material: "Dissilicato de lítio", indicacao: "Lente de contato dental", minimoMm: 0.3 },
    { material: "Dissilicato de lítio", indicacao: "Coroa", minimoMm: 1 },
    { material: "Zircônia", indicacao: "Coroa", minimoMm: 0.5 },
  ];
  it("o limite depende do material E da indicação; sem cadastro não há limite", () => {
    expect(limiteDeEspessura(limites, "Dissilicato de lítio", "Lente de contato dental")).toBe(0.3);
    expect(limiteDeEspessura(limites, "Dissilicato de lítio", "Coroa")).toBe(1);
    expect(limiteDeEspessura(limites, "Zircônia", "Coroa")).toBe(0.5);
    expect(limiteDeEspessura(limites, "Zirconia", "coroa ")).toBe(0.5); // sem acento, caixa e espaço nas pontas
    expect(limiteDeEspessura(limites, "Zircônia", "Lente de contato dental")).toBeNull();
    expect(limiteDeEspessura(limites, null, "Coroa")).toBeNull();
  });
  it("estados: sem medida, sem limite, abaixo e ok (0,29 abaixo de 0,30; 0,30 ok)", () => {
    expect(estadoEspessura(null, 0.3)).toBe("sem_medida");
    expect(estadoEspessura(0.2, null)).toBe("sem_limite");
    expect(estadoEspessura(0.29, 0.3)).toBe("abaixo");
    expect(estadoEspessura(0.3, 0.3)).toBe("ok");
    expect(estadoEspessura(0.8, 1)).toBe("abaixo"); // a mesma medida pode passar em um material e falhar em outro
    expect(estadoEspessura(0.8, 0.5)).toBe("ok");
  });
});

describe("PAX DentalWorks — licença por módulo e perfil (determinístico)", () => {
  it("regras puras: não contratado, sem permissão, dono passa pelo perfil mas não pela assinatura", () => {
    expect(acessoDoModulo(undefined, "admin")).toEqual({ liberado: false, motivo: "nao_contratado" });
    expect(acessoDoModulo(modulo({ chave: "rede", estado: "disponivel" }), "admin")).toEqual({ liberado: false, motivo: "nao_contratado" });
    expect(acessoDoModulo(modulo({ chave: "financeiro", perfis: ["admin"] }), "medico")).toEqual({ liberado: false, motivo: "sem_permissao" });
    expect(acessoDoModulo(modulo({ chave: "financeiro", perfis: ["admin"] }), "admin").liberado).toBe(true);
    expect(acessoDoModulo(modulo({ chave: "financeiro", perfis: ["admin"] }), "platform_owner").liberado).toBe(true);
    expect(acessoDoModulo(modulo({ chave: "financeiro", estado: "disponivel", perfis: ["admin"] }), "platform_owner").liberado).toBe(false);
    expect(acessoDoModulo(modulo({ chave: "base" }), "enfermeira").liberado).toBe(true);
    const mapa = mapaDeAcessos([modulo({ chave: "base" })], "admin");
    expect(mapa.estoque).toEqual({ liberado: false, motivo: "nao_contratado" });
    expect(mapa.odontograma_3d.liberado).toBe(false);
  });
});

describe("PAX DentalWorks — licença no servidor, isolamento e histórico (determinístico)", () => {
  const como = (empresaId: number, perfil = "admin", dono = false) => { sessao = { empresaId, dono, perfil }; };
  const restaurar = () => { sessao = { empresaId: 1, dono: false, perfil: "admin" }; };

  it("perfil sem permissão no financeiro: o servidor nem envia valores em dinheiro", async () => {
    como(1, "enfermeira");
    const r = await request(app).get("/protetico/panorama");
    expect(r.status).toBe(200);
    expect(r.body.financeiro).toBeNull();
    expect(r.body.indicadores.valorEmProducaoCentavos).toBeNull();
    expect(r.body.casos.every((c: any) => c.valorCentavos === null)).toBe(true);
    expect(r.body.clinicas.every((c: any) => c.valorCentavos === null)).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/"valorCentavos":\d/);
    const fin = r.body.modulos.find((m: any) => m.chave === "financeiro");
    expect(fin).toMatchObject({ liberado: false, motivo: "sem_permissao" });
    expect(r.body.estoque.length).toBeGreaterThan(0); // o estoque continua liberado para esse perfil
    restaurar();
    const adm = await request(app).get("/protetico/panorama");
    expect(adm.body.financeiro).not.toBeNull();
    expect(typeof adm.body.casos[0].valorCentavos).toBe("number");
  });

  it("módulo não contratado: leitura vem vazia e gravação recebe 403 dizendo qual módulo e por quê", async () => {
    como(2);
    const p = (await request(app).get("/protetico/panorama")).body;
    expect(p.estoque).toEqual([]);
    expect(p.equipamentos).toEqual([]);
    expect(p.forno).toEqual([]);
    expect(p.financeiro).toBeNull();
    expect(p.modulos.find((m: any) => m.chave === "maquinas")).toMatchObject({ liberado: false, motivo: "nao_contratado" });
    const eq = (await pg.pool.query("SELECT id FROM protetico_equipamentos WHERE empresa_id=2")).rows[0].id;
    const est = (await pg.pool.query("SELECT id FROM protetico_estoque WHERE empresa_id=2")).rows[0].id;
    const forno = (await pg.pool.query("SELECT id FROM protetico_forno_lotes WHERE empresa_id=2")).rows[0].id;
    const a = await request(app).put(`/protetico/equipamentos/${eq}`).send({ status: "manutencao" });
    expect(a.status).toBe(403);
    expect(a.body).toMatchObject({ modulo: "maquinas", motivo: "nao_contratado" });
    const b = await request(app).post(`/protetico/estoque/${est}/entrada`).send({ quantidade: 1 });
    expect(b.status).toBe(403);
    expect(b.body).toMatchObject({ modulo: "estoque", motivo: "nao_contratado" });
    expect((await request(app).post(`/protetico/forno/${forno}/iniciar`)).status).toBe(403);
    restaurar();
  });

  it("dono da plataforma: a licença vale para a empresa consultada (sem atalho de assinatura)", async () => {
    como(1, "platform_owner", true);
    const r = (await request(app).get("/protetico/panorama?empresaId=2")).body;
    expect(r.financeiro).toBeNull();
    expect(r.equipamentos).toEqual([]);
    const a = (await request(app).get("/protetico/panorama?empresaId=1")).body;
    expect(a.financeiro).not.toBeNull();
    restaurar();
  });

  it("empresa sem o módulo base (clínica comum) não usa o DentalWorks: 403 em leitura e gravação", async () => {
    await pg.pool.query("INSERT INTO empresas (nome) VALUES ('Clínica C')");
    const idC = (await pg.pool.query("SELECT id FROM empresas WHERE nome='Clínica C'")).rows[0].id as number;
    como(idC);
    const r = await request(app).get("/protetico/panorama");
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ modulo: "base", motivo: "nao_contratado" });
    expect((await request(app).post("/protetico/casos").send({ clienteRef: "X", dente: "11", servico: "Coroa" })).status).toBe(403);
    expect((await request(app).put("/protetico/rotulos/botao_recepcao").send({ valor: "X" })).status).toBe(403);
    restaurar();
  });

  it("isolamento entre laboratórios: espessura, atalho e histórico de A nunca aparecem em B", async () => {
    const pa = (await request(app).get("/protetico/panorama")).body;
    expect(pa.espessuras.map((e: any) => e.minimoMm).sort()).toEqual([0.3, 0.5, 1]);
    expect(pa.casos.find((c: any) => c.clienteRef === "B").limiteEspessuraMm).toBe(1);
    como(2);
    const pb = (await request(app).get("/protetico/panorama")).body;
    expect(pb.espessuras).toHaveLength(1);
    expect(pb.espessuras[0]).toMatchObject({ material: "Zircônia", minimoMm: 0.9 });
    expect(pb.casos.find((c: any) => c.clienteRef === "C").limiteEspessuraMm).toBe(0.9); // o 0,50 do laboratório A não vale aqui
    const casoDeA = (await pg.pool.query("SELECT id FROM protetico_casos WHERE empresa_id=1 ORDER BY id LIMIT 1")).rows[0].id;
    expect((await request(app).get(`/protetico/casos/${casoDeA}/historico`)).status).toBe(404);
    restaurar();
  });

  it("histórico do caso: chegada e avanços só acrescentam, com os IDs das etapas preservados", async () => {
    const novo = await request(app).post("/protetico/casos").send({ clienteRef: "Hist", dente: "14", servico: "Coroa", material: "Zircônia" });
    expect(novo.status).toBe(201);
    const id = novo.body.id as number;
    expect((await request(app).post(`/protetico/casos/${id}/avancar`)).status).toBe(200);
    expect((await request(app).post(`/protetico/casos/${id}/avancar`)).status).toBe(200);
    expect((await request(app).post(`/protetico/casos/${id}/avancar`)).status).toBe(409); // última etapa: não grava histórico
    const h = (await request(app).get(`/protetico/casos/${id}/historico`)).body;
    expect(h.map((x: any) => [x.de, x.para, x.motivo])).toEqual([
      [null, "Recebido", "Chegada do caso"], ["Recebido", "Conferido", "Avanço de etapa"], ["Conferido", "Pronto", "Avanço de etapa"],
    ]);
    const etapas = (await pg.pool.query("SELECT id, rotulo FROM protetico_etapas WHERE empresa_id=1")).rows;
    const idDe = (r: string) => etapas.find((e: any) => e.rotulo === r).id;
    expect(h[1].etapaDeId).toBe(idDe("Recebido"));
    expect(h[2].etapaParaId).toBe(idDe("Pronto"));
    expect((await request(app).get("/protetico/casos/999999/historico")).status).toBe(404);
    expect((await request(app).get("/protetico/casos/abc/historico")).status).toBe(400);
  });

  it("histórico retroativo: lido por data; a linha de partida sem origem herda a etapa anterior; nenhuma linha é editada", async () => {
    const novo = await request(app).post("/protetico/casos").send({ clienteRef: "Retro", dente: "16", servico: "Coroa" });
    const id = novo.body.id as number;
    const et = (await pg.pool.query("SELECT id, ordem FROM protetico_etapas WHERE empresa_id=1 ORDER BY ordem")).rows;
    const idEtapa = (o: number) => et.find((e: any) => e.ordem === o).id;
    // Cenário do laboratório de homologação: linha de partida sem origem (já existia) e linhas anteriores acrescentadas DEPOIS (ids maiores, datas menores).
    await pg.pool.query("DELETE FROM protetico_caso_historico WHERE caso_id = $1", [id]);
    await pg.pool.query("INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo, criado_em) VALUES (1,$1,NULL,$2,'Registro de partida do histórico','2026-12-20T07:20:00Z')", [id, idEtapa(2)]);
    await pg.pool.query("INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo, criado_em) VALUES (1,$1,$2,$3,'Avanço de etapa','2026-12-18T12:00:00Z')", [id, idEtapa(0), idEtapa(1)]);
    await pg.pool.query("INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo, criado_em) VALUES (1,$1,NULL,$2,'Chegada do caso','2026-12-15T09:00:00Z')", [id, idEtapa(0)]);
    const h = (await request(app).get(`/protetico/casos/${id}/historico`)).body;
    expect(h.map((x: any) => [x.de, x.para, x.motivo])).toEqual([
      [null, "Recebido", "Chegada do caso"], ["Recebido", "Conferido", "Avanço de etapa"], ["Conferido", "Pronto", "Registro de partida do histórico"],
    ]);
    const bruto = (await pg.pool.query("SELECT etapa_de_id FROM protetico_caso_historico WHERE caso_id = $1 AND motivo = 'Registro de partida do histórico'", [id])).rows[0];
    expect(bruto.etapa_de_id).toBeNull(); // a derivação é só na leitura
    // Laboratório B nunca vê o histórico de A.
    sessao = { empresaId: 2, dono: false, perfil: "admin" };
    try { expect((await request(app).get(`/protetico/casos/${id}/historico`)).status).toBe(404); } finally { sessao = { empresaId: 1, dono: false, perfil: "admin" }; }
  });

  it("dois avanços simultâneos não pulam etapa nem duplicam histórico", async () => {
    const novo = await request(app).post("/protetico/casos").send({ clienteRef: "Corrida", dente: "15", servico: "Coroa" });
    const id = novo.body.id as number;
    const [a, b] = await Promise.all([request(app).post(`/protetico/casos/${id}/avancar`), request(app).post(`/protetico/casos/${id}/avancar`)]);
    // Dependendo da ordem de chegada, o segundo clique avança de novo (200) ou perde a corrida (409); nunca pula etapa.
    for (const r of [a, b]) expect([200, 409]).toContain(r.status);
    const etapa = (await pg.pool.query("SELECT etapa_ordem FROM protetico_casos WHERE id=$1", [id])).rows[0].etapa_ordem;
    const linhas = (await pg.pool.query("SELECT count(*)::int AS n FROM protetico_caso_historico WHERE caso_id=$1", [id])).rows[0].n;
    // Cada avanço aceito gera exatamente uma linha; a etapa final bate com o número de avanços aceitos.
    const aceitos = [a, b].filter((r) => r.status === 200).length;
    expect(linhas).toBe(1 + aceitos);
    expect(Number(etapa)).toBe(aceitos);
  });

  it("atalhos do cockpit: validação, unicidade, isolamento e gravação só na própria empresa", async () => {
    const ok = await request(app).put("/protetico/atalhos/1").send({ substitui: "bioimpedancia", atalho: "producao_3d", rotulo: "Produção 3D" });
    expect(ok.status).toBe(200);
    expect((await request(app).put("/protetico/atalhos/8").send({ substitui: "bioimpedancia", atalho: "producao_3d", rotulo: "X" })).status).toBe(400);
    expect((await request(app).put("/protetico/atalhos/2").send({ substitui: "nao_existe", atalho: "fresadora", rotulo: "X" })).status).toBe(400);
    expect((await request(app).put("/protetico/atalhos/2").send({ substitui: "calorimetria", atalho: "inexistente", rotulo: "X" })).status).toBe(400);
    expect((await request(app).put("/protetico/atalhos/2").send({ substitui: "calorimetria", atalho: "fresadora", rotulo: "" })).status).toBe(400);
    expect((await request(app).put("/protetico/atalhos/2").send({ substitui: "calorimetria", atalho: "fresadora", rotulo: "x".repeat(25) })).status).toBe(400);
    expect((await request(app).put("/protetico/atalhos/2").send({ substitui: "bioimpedancia", atalho: "fresadora", rotulo: "Fresadora" })).status).toBe(409);
    expect((await request(app).put("/protetico/atalhos/2").send({ substitui: "calorimetria", atalho: "fresadora", rotulo: "Fresadora" })).status).toBe(200);
    const pa = (await request(app).get("/protetico/panorama")).body.atalhos;
    expect(pa.map((a: any) => [a.slot, a.substitui, a.atalho, a.secao, a.liberado])).toEqual([[1, "bioimpedancia", "producao_3d", "caso", true], [2, "calorimetria", "fresadora", "fresadora", true]]);
    // desativar devolve o botão original e não apaga a linha
    expect((await request(app).put("/protetico/atalhos/1").send({ substitui: "bioimpedancia", atalho: "producao_3d", rotulo: "Produção 3D", ativo: false })).status).toBe(200);
    expect((await pg.pool.query("SELECT count(*)::int AS n FROM protetico_atalhos WHERE empresa_id=1")).rows[0].n).toBe(2);
    como(2);
    expect((await request(app).get("/protetico/panorama")).body.atalhos).toEqual([]);
    como(2, "admin");
    expect((await request(app).put("/protetico/atalhos/2").send({ substitui: "calorimetria", atalho: "fresadora", rotulo: "Fresadora" })).status).toBe(200);
    const b = (await request(app).get("/protetico/panorama")).body.atalhos;
    expect(b[0]).toMatchObject({ atalho: "fresadora", liberado: false, motivo: "nao_contratado" }); // B não contratou máquinas
    como(1, "platform_owner", true);
    expect((await request(app).put("/protetico/atalhos/1?empresaId=2").send({ substitui: "ultrassom", atalho: "estoque", rotulo: "Estoque" })).status).toBe(403);
    restaurar();
  });

  it("atalhos ampliados: sete posições, Pulso Diário substituível, Resumo/Mensagens/Imagens nunca, cada destino com a licença do seu módulo", async () => {
    const pos = (n: number | string, c: Record<string, unknown>) => request(app).put(`/protetico/atalhos/${n}`).send(c);
    expect((await pos(0, { substitui: "ultrassom", atalho: "estoque", rotulo: "X" })).status).toBe(400);
    expect((await pos(8, { substitui: "ultrassom", atalho: "estoque", rotulo: "X" })).status).toBe(400);
    expect((await pos("2.5", { substitui: "ultrassom", atalho: "estoque", rotulo: "X" })).status).toBe(400);
    for (const fixo of ["resumo", "mensagens", "imagens"]) expect((await pos(3, { substitui: fixo, atalho: "ordens", rotulo: "X" })).status).toBe(400);
    const plano: [number, string, string, string][] = [
      [3, "antropometria", "ordens", "ordens"], [4, "dinamometria", "forno", "forno"], [5, "ultrassom", "estoque", "estoque"],
      [6, "outras", "clinicas", "clinicas"], [7, "pulso_diario", "visao_geral", "visao-geral"],
    ];
    for (const [n, sub, dest] of plano) expect((await pos(n, { substitui: sub, atalho: dest, rotulo: dest })).status).toBe(200);
    const lido = (await request(app).get("/protetico/panorama")).body.atalhos.filter((a: any) => a.slot >= 3);
    expect(lido.map((a: any) => [a.slot, a.substitui, a.atalho, a.secao, a.liberado])).toEqual(plano.map(([n, sub, dest, secao]) => [n, sub, dest, secao, true]));
    // o mesmo botão não pode ser substituído por duas posições ativas
    expect((await pos(3, { substitui: "pulso_diario", atalho: "ordens", rotulo: "Ordens" })).status).toBe(409);
    // os demais destinos existem e carregam o módulo certo: financeiro exige permissão própria
    expect((await pos(3, { substitui: "antropometria", atalho: "financeiro", rotulo: "Financeiro" })).status).toBe(200);
    expect((await pos(4, { substitui: "dinamometria", atalho: "modulos", rotulo: "Módulos" })).status).toBe(200);
    como(1, "enfermeira");
    const enf = (await request(app).get("/protetico/panorama")).body.atalhos;
    expect(enf.find((a: any) => a.slot === 3)).toMatchObject({ atalho: "financeiro", liberado: false, motivo: "sem_permissao" });
    expect(enf.find((a: any) => a.slot === 4)).toMatchObject({ atalho: "modulos", secao: "modulos", liberado: true });
    restaurar();
    // desativar o Pulso Diário devolve o botão original e a linha continua no banco
    expect((await pos(7, { substitui: "pulso_diario", atalho: "visao_geral", rotulo: "Visão geral", ativo: false })).status).toBe(200);
    expect((await pg.pool.query("SELECT ativo FROM protetico_atalhos WHERE empresa_id=1 AND slot=7")).rows[0].ativo).toBe(false);
  });

  it("espessuras: valida faixa, atualiza sem duplicar, desativa sem apagar e não vale para outra empresa", async () => {
    expect((await request(app).put("/protetico/espessuras").send({ material: "Zircônia", indicacao: "Ponte", minimoMm: 0 })).status).toBe(400);
    expect((await request(app).put("/protetico/espessuras").send({ material: "Zircônia", indicacao: "Ponte", minimoMm: 25 })).status).toBe(400);
    expect((await request(app).put("/protetico/espessuras").send({ material: "", indicacao: "Ponte", minimoMm: 1 })).status).toBe(400);
    expect((await request(app).put("/protetico/espessuras").send({ material: "Zircônia", indicacao: "Ponte", minimoMm: "0,70" })).status).toBe(200);
    const antes = (await pg.pool.query("SELECT count(*)::int AS n FROM protetico_espessura_minima WHERE empresa_id=1")).rows[0].n;
    expect((await request(app).put("/protetico/espessuras").send({ material: "zircônia", indicacao: "PONTE", minimoMm: 0.8 })).status).toBe(200);
    expect((await pg.pool.query("SELECT count(*)::int AS n FROM protetico_espessura_minima WHERE empresa_id=1")).rows[0].n).toBe(antes);
    expect((await pg.pool.query("SELECT minimo_mm::float8 AS m FROM protetico_espessura_minima WHERE empresa_id=1 AND lower(indicacao)='ponte'")).rows[0].m).toBe(0.8);
    // caso Zircônia x Coroa com medida 0,40: abaixo do limite 0,50 do laboratório A
    await pg.pool.query("UPDATE protetico_casos SET espessura_min_mm = 0.4 WHERE empresa_id=1 AND cliente_ref='Hist'");
    const c = (await request(app).get("/protetico/panorama")).body.casos.find((x: any) => x.clienteRef === "Hist");
    expect(c).toMatchObject({ limiteEspessuraMm: 0.5, espessuraEstado: "abaixo", espessuraCritica: true, comAlerta: true });
    // desativar o limite: sem limite cadastrado, sem alerta inventado
    expect((await request(app).put("/protetico/espessuras").send({ material: "Zircônia", indicacao: "Coroa", minimoMm: 0.5, ativo: false })).status).toBe(200);
    const d = (await request(app).get("/protetico/panorama")).body.casos.find((x: any) => x.clienteRef === "Hist");
    expect(d).toMatchObject({ limiteEspessuraMm: null, espessuraEstado: "sem_limite", espessuraCritica: false });
    expect((await pg.pool.query("SELECT ativo FROM protetico_espessura_minima WHERE empresa_id=1 AND lower(material)='zircônia' AND lower(indicacao)='coroa'")).rows[0].ativo).toBe(false);
    // laboratório B tem o próprio 0,90 intacto
    expect((await pg.pool.query("SELECT minimo_mm::float8 AS m FROM protetico_espessura_minima WHERE empresa_id=2")).rows[0].m).toBe(0.9);
  });
});

describe("PAX Odonto — guarda do Odontograma 3D só para laboratório (determinístico)", () => {
  const armazenamento = { gravar: async () => {}, ler: async () => { throw new Error("não usado"); } } as any;
  const exec = (q: any) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params) as any; };
  const montar = (e: any) => { const a = express(); a.use((req, _res, next) => { (req as any).tenantContext = sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: false, perfilPlataforma: sessao.perfil ?? "admin" }; next(); }); a.use(criarRotasOdonto({ exec: e, armazenamento })); return a; };
  const ROTA = "/odonto/atlas/manifesto";

  it("laboratório sem o módulo recebe 403; com o módulo e clínica comum passam pela guarda", async () => {
    const a = montar(exec);
    sessao = { empresaId: 2, dono: false, perfil: "admin" };
    const sem = await request(a).get(ROTA);
    expect(sem.status).toBe(403);
    expect(sem.body).toMatchObject({ modulo: "odontograma_3d", motivo: "nao_contratado" });
    sessao = { empresaId: 1, dono: false, perfil: "admin" };
    expect((await request(a).get(ROTA)).status).not.toBe(403);
    const idC = (await pg.pool.query("SELECT id FROM empresas WHERE nome='Clínica C'")).rows[0].id as number;
    sessao = { empresaId: idC, dono: false, perfil: "admin" };
    expect((await request(a).get(ROTA)).status).not.toBe(403); // clínica odontológica: PAX Odonto exatamente como era
    sessao = null;
    expect((await request(a).get(ROTA)).status).toBe(401);
    sessao = { empresaId: 1, dono: false, perfil: "admin" };
  });

  it("tabela inexistente libera (ambiente sem laboratório); qualquer outra falha bloqueia com 503", async () => {
    sessao = { empresaId: 2, dono: false, perfil: "admin" };
    const semTabela = montar(async () => { throw Object.assign(new Error("relation does not exist"), { code: "42P01" }); });
    expect((await request(semTabela).get(ROTA)).status).not.toBe(403);
    expect((await request(semTabela).get(ROTA)).status).not.toBe(503);
    const quebrado = montar(async () => { throw Object.assign(new Error("boom"), { code: "57P01" }); });
    expect((await request(quebrado).get(ROTA)).status).toBe(503);
    sessao = { empresaId: 1, dono: false, perfil: "admin" };
  });
});
