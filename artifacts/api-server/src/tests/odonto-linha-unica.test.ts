import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { casoAnderson, clonar, definirConcavidade, denteDe, provocarFalha, superficieSintetica as S, type CasoLinha } from "@workspace/linha-unica";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasOdonto } from "../routes/odonto";
import type { ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";

// Banco descartável, dados 100% sintéticos. Prova: sessão, versões que só crescem, idempotência, corrida, isolamento por clínica,
// recálculo da validação no servidor (métrica forjada ignorada) e recusa de caso com falha mecânica ou não sintético.
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const armazenamento: ArmazenamentoOdonto = { gravar: async () => undefined, ler: async () => { throw new Error("não usado"); } };
let sessaoEmpresa: number | null = 1;
const app = express();
const ROTA = (chave: string) => `/odonto/linha-unica/casos/${chave}/versoes`;
const base = (): CasoLinha => casoAnderson();
const comConcavidade = (mm: number): CasoLinha => definirConcavidade(base(), S, 11, mm).caso;
const contagem = async () => (await pg.pool.query("SELECT count(*)::int AS n FROM odonto_linha_unica_versoes")).rows[0].n as number;

beforeAll(async () => {
  pg = await isolatedPostgres();
  const sqlMigracao = readFileSync(new URL("../../../../scripts/migrations/odonto-linha-unica.sql", import.meta.url), "utf8");
  await pg.pool.query(sqlMigracao); await pg.pool.query(sqlMigracao); // repetível
  app.use((req, _res, next) => { (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa }; next(); });
  app.use(criarRotasOdonto({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); }, armazenamento }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("Linha Única gravada", () => {
  it("exige sessão", async () => {
    sessaoEmpresa = null;
    expect((await request(app).post(ROTA("anderson-sintetico")).send({ caso: base() })).status).toBe(401);
    expect((await request(app).get(ROTA("anderson-sintetico"))).status).toBe(401);
    expect((await request(app).get("/odonto/linha-unica/casos")).status).toBe(401);
    sessaoEmpresa = 1;
  });
  it("grava a versão 1 e repetir o mesmo conteúdo não duplica", async () => {
    const a = await request(app).post(ROTA("anderson-sintetico")).send({ nome: "Primeira", caso: base() });
    expect(a.status).toBe(201); expect(a.body).toMatchObject({ versao: 1, repetido: false });
    const b = await request(app).post(ROTA("anderson-sintetico")).send({ caso: base() });
    expect(b.status).toBe(200); expect(b.body).toMatchObject({ versao: 1, repetido: true });
    expect(await contagem()).toBe(1);
    const l = await request(app).get(ROTA("anderson-sintetico"));
    expect(l.body.versoes).toHaveLength(1);
    expect(l.body.versoes[0].payload.sintetico).toBe(true);
    expect(l.body.versoes[0].impressao).toMatch(/^[0-9a-f]{64}$/);
  });
  it("conteúdo diferente vira versão 2 e a 1 continua intacta; casos listados", async () => {
    const v1antes = (await request(app).get(ROTA("anderson-sintetico"))).body.versoes[0];
    const r = await request(app).post(ROTA("anderson-sintetico")).send({ caso: comConcavidade(0.5) });
    expect(r.status).toBe(201); expect(r.body.versao).toBe(2);
    const l = await request(app).get(ROTA("anderson-sintetico"));
    expect(l.body.versoes.map((v: any) => v.versao)).toEqual([2, 1]);
    expect(l.body.versoes[1].impressao).toBe(v1antes.impressao);
    expect(JSON.stringify(l.body.versoes[1].payload)).toBe(JSON.stringify(v1antes.payload));
    expect(l.body.versoes[0].payload.dentes.find((d: any) => d.fdi === 11).concavidadeMm).toBe(0.5);
    const c = await request(app).get("/odonto/linha-unica/casos");
    expect(c.body.casos).toMatchObject([{ chave: "anderson-sintetico", ultima_versao: 2 }]);
  });
  it("gravações simultâneas nunca perdem nem duplicam versão", async () => {
    const rs = await Promise.all([0.1, 0.2, 0.3, 0.4].map((mm) => request(app).post(ROTA("anderson-sintetico")).send({ caso: comConcavidade(mm) })));
    expect(rs.every((r) => r.status === 201)).toBe(true);
    expect(new Set(rs.map((r) => r.body.versao)).size).toBe(4);
    const l = await request(app).get(ROTA("anderson-sintetico"));
    expect(l.body.versoes.map((v: any) => v.versao).sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("outra clínica não lê o caso alheio e grava o próprio, separado", async () => {
    sessaoEmpresa = 2;
    const alheio = await request(app).get(ROTA("anderson-sintetico"));
    expect(alheio.status).toBe(404); expect(alheio.body.error).toBe("Caso não encontrado nesta clínica."); // a tela distingue "caso novo" de erro por este texto
    expect((await request(app).get("/odonto/linha-unica/casos")).body.casos).toHaveLength(0);
    const r = await request(app).post(ROTA("anderson-sintetico")).send({ caso: base() });
    expect(r.status).toBe(201); expect(r.body.versao).toBe(1);
    expect((await request(app).get(ROTA("anderson-sintetico"))).body.versoes).toHaveLength(1);
    sessaoEmpresa = 1;
    expect((await request(app).get(ROTA("anderson-sintetico"))).body.versoes).toHaveLength(6);
  });
  it("métrica forjada pelo navegador é ignorada: o servidor recalcula e nada vira liberado", async () => {
    const forjado = { nome: "forja", validacao: { ok: true, falhas: [], liberadoParaFabricacao: true, naoMedido: [] }, liberadoParaFabricacao: true, caso: { ...comConcavidade(0.6), validacao: { liberadoParaFabricacao: true }, aprovado: true } };
    const r = await request(app).post(ROTA("anderson-sintetico")).send(forjado);
    expect(r.status).toBe(201);
    expect(r.body.validacao.liberadoParaFabricacao).toBe(false);
    expect(r.body.validacao.naoMedido.length).toBeGreaterThan(0);
    const gravada = (await pg.pool.query("SELECT payload, validacao FROM odonto_linha_unica_versoes WHERE id = $1", [r.body.id])).rows[0];
    expect(gravada.validacao.liberadoParaFabricacao).toBe(false);
    expect(JSON.stringify(gravada.payload)).not.toContain("aprovado");
    expect(JSON.stringify(gravada.payload)).not.toContain("liberadoParaFabricacao");
  });
  it("hipótese continua hipótese: confiança baixa do observado é gravada como veio e o trecho inferido não vira observado", async () => {
    const c = comConcavidade(0.7);
    const r = await request(app).post(ROTA("anderson-sintetico")).send({ caso: c });
    const p = (await request(app).get(ROTA("anderson-sintetico"))).body.versoes.find((v: any) => v.id === r.body.id).payload;
    const d11 = p.dentes.find((d: any) => d.fdi === 11);
    expect(d11.observado[0].confianca).toBe(denteDe(c, 11).observado[0].confianca);
    expect(d11.observado[0].confianca).toBeLessThan(0.7);
  });
  it("recusa e não grava: falha mecânica, não sintético, chave divergente, formato inválido, campo gigante", async () => {
    const antes = await contagem();
    const falhoso = base(); denteDe(falhoso, 11).termino = provocarFalha(falhoso, S, 11, "auto_interseccao");
    const r1 = await request(app).post(ROTA("anderson-sintetico")).send({ caso: falhoso });
    expect(r1.status).toBe(422); expect(r1.body.error).toMatch(/falha mecânica/);
    const real = base(); real.sintetico = false;
    expect((await request(app).post(ROTA("anderson-sintetico")).send({ caso: real })).status).toBe(422);
    expect((await request(app).post(ROTA("outra-chave")).send({ caso: base() })).status).toBe(400);
    const nan = JSON.parse(JSON.stringify(base())); nan.dentes[0].termino[2].u = "x";
    expect((await request(app).post(ROTA("anderson-sintetico")).send({ caso: nan })).status).toBe(400);
    const fdiRuim = JSON.parse(JSON.stringify(base())); fdiRuim.dentes[0].fdi = 99;
    expect((await request(app).post(ROTA("anderson-sintetico")).send({ caso: fdiRuim })).status).toBe(400);
    expect((await request(app).post(ROTA("anderson-sintetico")).send({})).status).toBe(400);
    expect((await request(app).post(ROTA("chave ruim!")).send({ caso: base() })).status).toBe(400);
    const gigante = clonar(base()); gigante.nome = "x".repeat(300_000);
    expect((await request(app).post(ROTA("anderson-sintetico")).send({ caso: gigante })).status).toBe(413);
    expect(await contagem()).toBe(antes);
  });
  it("superfície desconhecida é gravada, mas o que não foi medido sobre ela aparece como não medido", async () => {
    const c = base(); c.chave = "malha-desconhecida"; c.superficie = { tipo: "malha-real-x" };
    const r = await request(app).post(ROTA("malha-desconhecida")).send({ caso: c });
    expect(r.status).toBe(201);
    expect(r.body.validacao.naoMedido.some((x: string) => x.startsWith("z_sobre_superficie_real"))).toBe(true);
    expect(r.body.validacao.liberadoParaFabricacao).toBe(false);
  });
  it("o banco só acrescenta e só aceita caso sintético: não altera, não apaga e recusa caso real (revisão independente)", async () => {
    await expect(pg.pool.query("UPDATE odonto_linha_unica_versoes SET nome = 'trocado'")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_linha_unica_versoes WHERE empresa_id = 1")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("UPDATE odonto_linha_unica_casos SET nome = 'trocado'")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("DELETE FROM odonto_linha_unica_casos WHERE empresa_id = 1")).rejects.toThrow(/so se acrescenta/);
    await expect(pg.pool.query("INSERT INTO odonto_linha_unica_casos (empresa_id, chave, nome, sintetico) VALUES (1, 'caso-real-x', 'Real', false)")).rejects.toThrow();
  });
});
