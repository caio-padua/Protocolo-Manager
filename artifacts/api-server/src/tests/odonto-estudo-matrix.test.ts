import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasOdonto } from "../routes/odonto";
import type { ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";

// Banco descartável, dados 100% sintéticos. Prova isolamento por clínica, versões que só crescem, idempotência e recusa de formato inválido.
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const armazenamento: ArmazenamentoOdonto = { gravar: async () => undefined, ler: async () => { throw new Error("não usado"); } };
let sessaoEmpresa: number | null = 1;
const app = express();
const CH = "sup:aaaaaaaaaaaaaaaa|inf:bbbbbbbbbbbbbbbb";
const desenho = { mode: "soften", strength: 50, contour: "round", wrap: 0.4 };
const estudo = (extra: object = {}) => ({ rascunhos: { "11/0.4": { design: desenho, versions: [desenho] } }, implantes: { "21": { type: "cilindrico", material: "titanio5", crown: true, adjustment: { xMm: 0.5, yMm: 0, zMm: -1, tiltXDeg: 8, tiltYDeg: 0 } } }, ...extra });

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico A'),(2,'Sintetico B')");
  const sqlMigracao = readFileSync(new URL("../../../../scripts/migrations/odonto-estudos-matrix.sql", import.meta.url), "utf8");
  await pg.pool.query(sqlMigracao); await pg.pool.query(sqlMigracao); // repetível
  app.use((req, _res, next) => { (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa }; next(); });
  app.use(criarRotasOdonto({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); }, armazenamento }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("Estudos do MATRIX gravados", () => {
  it("exige sessão", async () => {
    sessaoEmpresa = null;
    expect((await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: CH, estudo: estudo() })).status).toBe(401);
    expect((await request(app).get(`/odonto/clientes/1/estudos-matrix?arcada=${CH}`)).status).toBe(401);
    sessaoEmpresa = 1;
  });
  it("grava versão 1, devolve o conteúdo e repete o mesmo conteúdo sem duplicar", async () => {
    const a = await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: CH, nome: "Primeiro", estudo: estudo() });
    expect(a.status).toBe(201); expect(a.body).toMatchObject({ versao: 1, repetido: false });
    const b = await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: CH, estudo: estudo() });
    expect(b.status).toBe(200); expect(b.body).toMatchObject({ versao: 1, repetido: true });
    const l = await request(app).get(`/odonto/clientes/1/estudos-matrix?arcada=${CH}`);
    expect(l.body.estudos).toHaveLength(1);
    expect(l.body.estudos[0].payload.implantes["21"].adjustment.tiltXDeg).toBe(8);
    expect(l.body.estudos[0].payload.rascunhos["11/0.4"].versions).toHaveLength(1);
  });
  it("conteúdo diferente vira versão 2 e a 1 continua intacta", async () => {
    const r = await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: CH, estudo: estudo({ implantes: { "21": { type: "conico", material: "titanio5", crown: false } } }) });
    expect(r.status).toBe(201); expect(r.body.versao).toBe(2);
    const l = await request(app).get(`/odonto/clientes/1/estudos-matrix?arcada=${CH}`);
    expect(l.body.estudos.map((e: any) => e.versao)).toEqual([2, 1]);
    expect(l.body.estudos[1].payload.implantes["21"].type).toBe("cilindrico");
  });
  it("gravações simultâneas nunca perdem nem duplicam versão", async () => {
    const envios = [3, 4, 5, 6].map((n) => request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: CH, estudo: estudo({ implantes: { "21": { type: "curto", material: "titanio5", crown: true, adjustment: { xMm: n, yMm: 0, zMm: 0, tiltXDeg: 0, tiltYDeg: 0 } } } }) }));
    const rs = await Promise.all(envios);
    expect(rs.every((r) => r.status === 201)).toBe(true);
    const versoes = rs.map((r) => r.body.versao).sort();
    expect(new Set(versoes).size).toBe(4);
  });
  it("outra clínica não lê nem grava no cliente alheio", async () => {
    sessaoEmpresa = 2;
    expect((await request(app).get(`/odonto/clientes/1/estudos-matrix?arcada=${CH}`)).status).toBe(404);
    expect((await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: CH, estudo: estudo() })).status).toBe(404);
    const propria = await request(app).get(`/odonto/clientes/2/estudos-matrix?arcada=${CH}`);
    expect(propria.status).toBe(200); expect(propria.body.estudos).toHaveLength(0);
    sessaoEmpresa = 1;
  });
  it("recusa formato inválido e não grava nada", async () => {
    const antes = (await pg.pool.query("SELECT count(*)::int AS n FROM odonto_estudos_matrix")).rows[0].n;
    const ruins: unknown[] = [
      {}, { rascunhos: {}, implantes: {} },
      { rascunhos: { "99/0.4": { design: desenho, versions: [] } } },
      { rascunhos: { "11/0.9": { design: desenho, versions: [] } } },
      { rascunhos: { "11/0.4": { design: { ...desenho, mode: "x" }, versions: [] } } },
      { rascunhos: { "11/0.4": { design: { ...desenho, strength: 1000 }, versions: [] } } },
      { implantes: { "21": { type: "DROP TABLE", material: "titanio5", crown: true } } },
      { implantes: { "21": { type: "conico", material: "titanio5", crown: true, adjustment: { xMm: 9999, yMm: 0, zMm: 0, tiltXDeg: 0, tiltYDeg: 0 } } } },
      { implantes: { "77": { type: "conico", material: "titanio5", crown: true } } },
    ];
    for (const e of ruins) expect((await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: CH, estudo: e })).status, JSON.stringify(e)).toBe(400);
    expect((await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: "ruim chave!", estudo: estudo() })).status).toBe(400);
    expect((await pg.pool.query("SELECT count(*)::int AS n FROM odonto_estudos_matrix")).rows[0].n).toBe(antes);
  });
  it("campo desconhecido é descartado, não gravado", async () => {
    const r = await request(app).post("/odonto/clientes/1/estudos-matrix").send({ arcada: "sup:ccccccccccccccc1", estudo: { ...estudo(), segredo: "x", implantes: { "21": { type: "conico", material: "titanio5", crown: true, extra: "y" } } } });
    expect(r.status).toBe(201);
    const l = await request(app).get("/odonto/clientes/1/estudos-matrix?arcada=sup:ccccccccccccccc1");
    expect(JSON.stringify(l.body)).not.toContain("segredo"); expect(JSON.stringify(l.body)).not.toContain("extra");
  });
});
