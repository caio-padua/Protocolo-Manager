/**
 * PAX-MASTER-05, frente E (banco descartável; casos, clínicas e tempos 100% sintéticos; nenhum número real; sem IA, sem envio, sem cobrança).
 * Determinístico = ordem do tempo, duração exata, mediana, grupo mínimo, isolamento por clínica, banco que só acrescenta.
 * Semântico = o texto que acompanha o número nunca declara a meta cumprida nem apresenta dado sintético como resultado real.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasOdonto } from "../routes/odonto";
import type { Executor } from "../lib/odonto/odonto-servico";

const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
let sessaoEmpresa: number | null = 1;
let dono = false;
const app = express();
let seq = 0;
const k = () => `chv-${++seq}-${Math.random().toString(36).slice(2, 8)}`;
const coorte = (caso: string, versao = "v1", texto = "Caso sintético com escaneamento completo.") => request(app).post("/odonto/metricas/coortes").send({ casoChave: caso, criterioVersao: versao, criterioTexto: texto });
const marco = (caso: string, fluxo: string, etapa: string, tipo: string, em?: string, chave = k()) => request(app).post("/odonto/metricas/marcos").send({ casoChave: caso, fluxo, etapa, tipo, em, chave });
const n = async (t: string, onde = "true") => Number((await pg.pool.query(`SELECT count(*) FROM ${t} WHERE ${onde}`)).rows[0].count);
const ETAPAS = ["relato", "confirmacao", "projeto", "conferencia", "laboratorio", "aceite", "entrega"];
const t0 = Date.parse("2026-03-01T12:00:00Z");
const iso = (minutos: number) => new Date(t0 + minutos * 60_000).toISOString();

/** Semeia direto no banco (a rota carimba o horário atual; aqui o passado precisa ser controlado). A coorte nasce antes de qualquer tempo. */
async function semear(emp: number, caso: string, fluxo: string, etapa: string, inicioMin: number, duracaoMin: number) {
  await pg.pool.query("INSERT INTO odonto_metricas_coortes (empresa_id, caso_chave, criterio_versao, criterio_texto, fixado_em) VALUES ($1,$2,'v1','Sintético',$3) ON CONFLICT DO NOTHING", [emp, caso, "2026-01-01T00:00:00Z"]);
  await pg.pool.query("INSERT INTO odonto_metricas_marcos (empresa_id, caso_chave, fluxo, etapa, tipo, em, origem, chave) VALUES ($1,$2,$3,$4,'inicio',$5,'informado',$6),($1,$2,$3,$4,'fim',$7,'informado',$8)",
    [emp, caso, fluxo, etapa, iso(inicioMin), k(), iso(inicioMin + duracaoMin), k()]);
}
const limpar = () => pg.pool.query("TRUNCATE odonto_metricas_marcos, odonto_metricas_coortes");
const parametro = (c: string, v: number) => pg.pool.query("UPDATE odonto_metricas_parametros SET valor = $2 WHERE chave = $1", [c, v]);
const agregado = async () => (await request(app).get("/odonto/metricas/agregado")).body;
const etapaDe = (a: any, e: string) => a.etapas.find((x: any) => x.etapa === e);

beforeAll(async () => {
  pg = await isolatedPostgres();
  const mig = readFileSync(new URL("../../../../scripts/migrations/pax-master-05-odonto-metricas.sql", import.meta.url), "utf8");
  await pg.pool.query(mig); await pg.pool.query(mig); // repetível
  app.use((req, _res, next) => {
    (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa, isPlatformOwner: dono };
    (req as any).collaborator = { professionalId: 7 };
    next();
  });
  const exec: Executor = (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); };
  app.use(criarRotasOdonto({ exec, armazenamento: { gravar: async () => {}, ler: async () => Buffer.alloc(0) } }));
}, 90_000);
afterAll(async () => { await pg?.stop(); });

describe("parâmetros no banco (Zero hardcode)", () => {
  it("exige sessão; devolve grupo mínimo e meta do banco; catálogo com 7 etapas", async () => {
    sessaoEmpresa = null; expect((await request(app).get("/odonto/metricas/parametros")).status).toBe(401); sessaoEmpresa = 1;
    expect((await request(app).get("/odonto/metricas/parametros")).body).toEqual({ grupoMinimoCasos: 10, grupoMinimoEmpresas: 3, metaPrazoDias: 7 });
    expect(await n("odonto_metricas_etapas_catalogo")).toBe(7);
  });
  it("parâmetro com valor inválido é recusado pelo banco (CHECK)", async () => {
    await expect(pg.pool.query("UPDATE odonto_metricas_parametros SET valor = 0 WHERE chave = 'grupo_minimo_casos'")).rejects.toThrow();
  });
});

describe("elegibilidade fixada antes de medir", () => {
  it("fixar grava critério e versão; repetir igual devolve o mesmo; critério diferente é 409; entradas inválidas são 400", async () => {
    const a = await coorte("caso:sint-100"); expect(a.status).toBe(201); expect(a.body.repetido).toBe(false);
    const b = await coorte("caso:sint-100"); expect(b.status).toBe(200); expect(b.body).toMatchObject({ repetido: true, fixadoEm: a.body.fixadoEm });
    expect((await coorte("caso:sint-100", "v2")).status).toBe(409);
    expect((await coorte("caso:sint-100", "v1", "Outro texto de critério.")).status).toBe(409);
    expect((await coorte("x")).status).toBe(400);
    expect((await request(app).post("/odonto/metricas/coortes").send({ casoChave: "caso:sint-101", criterioVersao: "", criterioTexto: "t" })).status).toBe(400);
    expect((await request(app).post("/odonto/metricas/coortes").send({ casoChave: "caso:sint-101", criterioVersao: "v1", criterioTexto: "t".repeat(1001) })).status).toBe(400);
    expect(await n("odonto_metricas_coortes")).toBe(1);
  });
  it("o banco recusa trocar o critério, apagar a coorte, e aceitar caso real (sintetico=false)", async () => {
    await expect(pg.pool.query("UPDATE odonto_metricas_coortes SET criterio_texto = 'trocado'")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_metricas_coortes WHERE empresa_id = 1")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("INSERT INTO odonto_metricas_coortes (empresa_id, caso_chave, criterio_versao, criterio_texto, sintetico) VALUES (1,'caso:real-1','v1','t',false)")).rejects.toThrow();
  });
  it("sem coorte fixada, nenhum tempo é aceito", async () => {
    const r = await marco("caso:sem-coorte", "paxmed", "relato", "inicio");
    expect(r.status).toBe(409); expect(r.body.error).toMatch(/fixe a elegibilidade/);
    expect(await n("odonto_metricas_marcos")).toBe(0);
  });
});

describe("cronômetro por etapa", () => {
  it("validações: fluxo, tipo, etapa, chave e horário", async () => {
    expect((await marco("caso:sint-100", "outro", "relato", "inicio")).status).toBe(400);
    expect((await marco("caso:sint-100", "paxmed", "relato", "meio")).status).toBe(400);
    expect((await marco("caso:sint-100", "paxmed", "inventada", "inicio")).status).toBe(400);
    expect((await marco("caso:sint-100", "paxmed", "relato", "inicio", undefined, "x")).status).toBe(400);
    expect((await marco("caso:sint-100", "paxmed", "relato", "inicio", "ontem")).status).toBe(400);
    expect((await marco("caso:sint-100", "paxmed", "relato", "inicio", new Date(Date.now() + 3_600_000).toISOString())).status).toBe(422);
    expect((await marco("caso:sint-100", "paxmed", "relato", "inicio", "2020-01-01T00:00:00Z")).status).toBe(409); // anterior à elegibilidade
    expect(await n("odonto_metricas_marcos")).toBe(0);
  });
  it("início pelo relógio do servidor; fim sem início é 409; cada etapa tem um início e um fim por fluxo; repetição da mesma chave não duplica", async () => {
    expect((await marco("caso:sint-100", "paxmed", "relato", "fim")).status).toBe(409);
    const chave = k();
    const a = await marco("caso:sint-100", "paxmed", "relato", "inicio", undefined, chave);
    expect(a.status).toBe(201); expect(a.body.origem).toBe("cronometro"); expect(Math.abs(Date.parse(a.body.em) - Date.now())).toBeLessThan(15_000);
    expect((await marco("caso:sint-100", "paxmed", "relato", "inicio", undefined, chave)).body).toEqual({ repetido: true });
    expect((await marco("caso:sint-100", "paxmed", "relato", "inicio")).status).toBe(409); // outra chave, mesma etapa
    expect((await marco("caso:sint-100", "paxmed", "confirmacao", "inicio", undefined, chave)).status).toBe(409); // chave com outro conteúdo
    expect((await marco("caso:sint-100", "habitual", "relato", "inicio")).status).toBe(201); // o outro fluxo é independente
    expect((await marco("caso:sint-100", "paxmed", "relato", "fim")).status).toBe(201);
    expect((await marco("caso:sint-100", "paxmed", "relato", "fim")).status).toBe(409);
    expect(await n("odonto_metricas_marcos", "caso_chave = 'caso:sint-100'")).toBe(3);
  });
  it("mesma chave em paralelo grava uma só vez; chaves diferentes para a mesma etapa deixam apenas um vencedor", async () => {
    await coorte("caso:sint-102");
    const chave = k();
    const a = await Promise.all([1, 2, 3, 4].map(() => marco("caso:sint-102", "paxmed", "projeto", "inicio", undefined, chave)));
    expect(a.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    const b = await Promise.all([1, 2, 3].map(() => marco("caso:sint-102", "habitual", "projeto", "inicio")));
    expect(b.filter((r) => r.status === 201).length).toBe(1); expect(b.filter((r) => r.status === 409).length).toBe(2);
    expect(await n("odonto_metricas_marcos", "caso_chave = 'caso:sint-102'")).toBe(2);
  });
  it("tempo informado: duração exata em minutos; fim antes do início é 422; o banco também recusa e não deixa alterar nem apagar", async () => {
    await pg.pool.query("INSERT INTO odonto_metricas_coortes (empresa_id, caso_chave, criterio_versao, criterio_texto, fixado_em) VALUES (1,'caso:sint-103','v1','Sintético','2026-01-01T00:00:00Z')");
    expect((await marco("caso:sint-103", "paxmed", "conferencia", "inicio", iso(0))).body.origem).toBe("informado");
    expect((await marco("caso:sint-103", "paxmed", "conferencia", "fim", iso(-5))).status).toBe(422);
    expect((await marco("caso:sint-103", "paxmed", "conferencia", "fim", iso(37.5))).status).toBe(201);
    const c = (await request(app).get("/odonto/metricas/casos/caso:sint-103")).body;
    const l = c.etapas.find((e: any) => e.etapa === "conferencia" && e.fluxo === "paxmed");
    expect(l).toMatchObject({ minutos: 37.5, situacao: "concluida" });
    expect(c.etapas.find((e: any) => e.etapa === "conferencia" && e.fluxo === "habitual")).toMatchObject({ minutos: null, situacao: "nao_iniciada" });
    expect(c.etapas.length).toBe(14); // 7 etapas x 2 fluxos, sempre visíveis
    await expect(pg.pool.query("INSERT INTO odonto_metricas_marcos (empresa_id, caso_chave, fluxo, etapa, tipo, em, origem, chave) VALUES (1,'caso:sint-103','paxmed','aceite','inicio','2020-01-01','informado','banco-1')")).rejects.toThrow(/anterior a elegibilidade/);
    await expect(pg.pool.query("INSERT INTO odonto_metricas_marcos (empresa_id, caso_chave, fluxo, etapa, tipo, em, origem, chave) VALUES (1,'caso:sint-103','paxmed','aceite','fim','2026-03-01','informado','banco-2')")).rejects.toThrow(/fim anterior/);
    await expect(pg.pool.query("UPDATE odonto_metricas_marcos SET em = now()")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_metricas_marcos WHERE empresa_id = 1")).rejects.toThrow(/so se acrescenta/);
  });
  it("outra clínica não enxerga nem mede o caso de uma clínica", async () => {
    sessaoEmpresa = 2;
    expect((await request(app).get("/odonto/metricas/casos/caso:sint-103")).status).toBe(404);
    expect((await marco("caso:sint-103", "paxmed", "aceite", "inicio")).status).toBe(409);
    sessaoEmpresa = 1;
    expect(await n("odonto_metricas_marcos", "empresa_id = 2")).toBe(0);
  });
});

describe("agregado do PAX Invest (grupo mínimo)", () => {
  it("restrito ao dono da plataforma: sem sessão 401, clínica comum 403", async () => {
    sessaoEmpresa = null; expect((await request(app).get("/odonto/metricas/agregado")).status).toBe(401); sessaoEmpresa = 1;
    dono = false; expect((await request(app).get("/odonto/metricas/agregado")).status).toBe(403);
    dono = true; expect((await request(app).get("/odonto/metricas/agregado")).status).toBe(200);
  });
  it("sem nenhuma medição: tudo 'não medido', sem número, e a meta continua a testar", async () => {
    await limpar();
    const a = await agregado();
    expect(a.origemDosDados).toBe("sintetico"); expect(a.aviso).toMatch(/sintéticos/);
    expect(a.etapas.length).toBe(7);
    for (const e of a.etapas) { expect(e.paxmed).toMatchObject({ suprimido: true }); expect(e.habitual).toMatchObject({ suprimido: true }); expect(e.comparacao).toEqual({ diferencaMedianaMin: null, leitura: "não medido" }); }
    expect(a.meta).toMatchObject({ dias: 7, estado: "a_testar", casosConcluidos: null, proporcaoNoPrazo: null }); expect(a.meta.leitura).toMatch(/^não medido/);
  });
  it("poucos casos: suprimido pelo motivo 'casos'; muitas medições de UMA clínica: suprimido pelo motivo 'clínicas'; nenhum número vaza", async () => {
    await limpar();
    for (let i = 0; i < 9; i++) await semear(1, `caso:sint-a${i}`, "paxmed", "projeto", i * 10, 10 + i);
    let a = await agregado();
    expect(etapaDe(a, "projeto").paxmed).toEqual({ suprimido: true, motivo: "menos de 10 casos concluídos" });
    await semear(1, "caso:sint-a9", "paxmed", "projeto", 100, 19); // 10 casos, uma clínica só
    a = await agregado();
    expect(etapaDe(a, "projeto").paxmed).toEqual({ suprimido: true, motivo: "menos de 3 clínicas" });
    expect(JSON.stringify(a)).not.toMatch(/sint-a|empresa_id|casoChave|"empresaId"/);
  });
  it("com o mínimo de casos e de clínicas aparecem mediana, média e quartis exatos; o parâmetro do banco muda o corte", async () => {
    await limpar();
    // paxmed, etapa projeto: durações 10,20,30,40,50,60 min em 3 clínicas; habitual: 100,110,120,130,140,150
    const dur = [10, 20, 30, 40, 50, 60];
    for (let i = 0; i < 6; i++) { await semear(1 + (i % 3), `caso:sint-b${i}`, "paxmed", "projeto", i * 1000, dur[i]!); await semear(1 + (i % 3), `caso:sint-b${i}`, "habitual", "projeto", i * 1000, 100 + i * 10); }
    expect(etapaDe(await agregado(), "projeto").paxmed.suprimido).toBe(true); // 6 casos < 10
    await parametro("grupo_minimo_casos", 6); await parametro("grupo_minimo_empresas", 3);
    const e = etapaDe(await agregado(), "projeto");
    expect(e.paxmed).toEqual({ suprimido: false, casos: 6, empresas: 3, medianaMin: 35, mediaMin: 35, p25Min: 22.5, p75Min: 47.5 });
    expect(e.habitual).toMatchObject({ suprimido: false, casos: 6, medianaMin: 125 });
    expect(e.comparacao.diferencaMedianaMin).toBe(-90); expect(e.comparacao.leitura).toMatch(/sintético/);
    expect(etapaDe(await agregado(), "entrega").paxmed).toEqual({ suprimido: true, motivo: "menos de 6 casos concluídos" }); // etapa sem medição
    await parametro("grupo_minimo_empresas", 4);
    expect(etapaDe(await agregado(), "projeto").paxmed).toEqual({ suprimido: true, motivo: "menos de 4 clínicas" });
    await parametro("grupo_minimo_empresas", 3);
  });
  it("etapa só iniciada (sem fim) não entra no agregado", async () => {
    await pg.pool.query("INSERT INTO odonto_metricas_marcos (empresa_id, caso_chave, fluxo, etapa, tipo, em, origem, chave) VALUES (1,'caso:sint-b0','paxmed','aceite','inicio',$1,'informado',$2)", [iso(5000), k()]);
    expect(etapaDe(await agregado(), "aceite").paxmed.suprimido).toBe(true);
  });
});

describe("meta de 7 dias: hipótese a testar, nunca declarada cumprida", () => {
  it("caso concluído = todas as etapas do fluxo PaxMed; proporção no prazo só com grupo mínimo; o estado continua 'a_testar' mesmo com 100%", async () => {
    await limpar(); await parametro("grupo_minimo_casos", 3); await parametro("grupo_minimo_empresas", 2);
    const completo = async (emp: number, caso: string, minutosPorEtapa: number) => { for (let i = 0; i < ETAPAS.length; i++) await semear(emp, caso, "paxmed", ETAPAS[i]!, i * minutosPorEtapa, minutosPorEtapa - 1); };
    await completo(1, "caso:sint-m1", 60); await completo(2, "caso:sint-m2", 120);
    await semear(2, "caso:sint-incompleto", "paxmed", "relato", 0, 10); // etapa faltando: não conta como concluído
    let a = await agregado();
    expect(a.meta.casosConcluidos).toBeNull(); expect(a.meta.leitura).toMatch(/menos de 3 casos/); // 2 concluídos < 3
    await completo(2, "caso:sint-m3", 60 * 24 * 2); // 7 etapas de 2 dias ~ 13,9 dias: fora do prazo
    a = await agregado();
    expect(a.meta).toMatchObject({ dias: 7, estado: "a_testar", casosConcluidos: 3, proporcaoNoPrazo: 0.67 });
    expect(a.meta.leitura).toMatch(/A TESTAR/); expect(a.meta.leitura).toMatch(/não a declara cumprida/);
    await completo(1, "caso:sint-m4", 30); await completo(1, "caso:sint-m5", 30);
    a = await agregado();
    expect(a.meta).toMatchObject({ casosConcluidos: 5, proporcaoNoPrazo: 0.8, estado: "a_testar" });
    await limpar(); await completo(1, "caso:sint-n1", 30); await completo(2, "caso:sint-n2", 30); await completo(2, "caso:sint-n3", 30);
    a = await agregado();
    expect(a.meta).toMatchObject({ casosConcluidos: 3, proporcaoNoPrazo: 1, estado: "a_testar" }); // 100% e ainda assim "a testar"
    expect(JSON.stringify(a.meta)).not.toMatch(/atingid|alcançad|comprovad/i);
  });
  it("a definição de início e fim é declarada como provisória e a confirmar com o Dr. Caio", async () => {
    const a = await agregado();
    expect(a.meta.definicao).toMatch(/Provisório/); expect(a.meta.definicao).toMatch(/a confirmar com o Dr\. Caio/);
  });
});
