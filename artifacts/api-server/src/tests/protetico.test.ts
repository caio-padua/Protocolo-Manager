import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasProtetico } from "../routes/protetico";
import { abaixoDoMinimo, espessuraCritica, minutosRestantes, rotuloValido, casoValido } from "../lib/protetico/servico";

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
  await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (1,0,'Recebido'),(1,1,'Conferido'),(1,2,'Pronto'),(2,0,'Recebido'),(2,1,'Pronto')`);
  await pg.pool.query(`INSERT INTO protetico_casos (empresa_id, cliente_ref, dente, servico, etapa_ordem, espessura_min_mm) VALUES (1,'A','11','Lente',1,0.25),(1,'B','12','Coroa',2,1.0),(2,'C','21','Coroa',0,NULL)`);
  await pg.pool.query(`INSERT INTO protetico_estoque (empresa_id, item, quantidade, minimo) VALUES (1,'Pastilha',2,5),(1,'Bloco',9,5),(2,'Outro',1,1)`);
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
