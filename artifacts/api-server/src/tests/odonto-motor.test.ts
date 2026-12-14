import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasOdonto } from "../routes/odonto";
import type { ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";

// Banco PostgreSQL descartavel, armazenamento em memoria, dados 100% sinteticos. Sem IA, sem segredo.
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const armazenamento: ArmazenamentoOdonto = {
  gravar: async (c, b) => { memoria.set(c, b); },
  ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; },
};
let sessaoEmpresa: number | null = 1;
const app = express();

function stlBinario(triangulos: number): Buffer {
  const b = Buffer.alloc(84 + triangulos * 50);
  b.writeUInt32LE(triangulos, 80);
  return b;
}

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico A'),(2,'Sintetico B'),(1,'Sintetico Sem Exame')");
  const migracao = readFileSync(new URL("../../../../scripts/migrations/20261214_odonto_motor.sql", import.meta.url), "utf8");
  await pg.pool.query(migracao);
  await pg.pool.query(migracao); // repetivel
  app.use((req, _res, next) => { (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa }; next(); });
  app.use(criarRotasOdonto({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); }, armazenamento }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("PAXMED Odonto — motor no Manager", () => {
  it("sem sessão: 401", async () => {
    sessaoEmpresa = null;
    expect((await request(app).get("/odonto/clientes/1/exames")).status).toBe(401);
    sessaoEmpresa = 1;
  });

  it("cliente sem exame: estado explícito, sem inventar geometria", async () => {
    const r = await request(app).get("/odonto/clientes/3/arcada");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ estado: "sem_exame", superior: null, inferior: null });
    expect((await request(app).get("/odonto/clientes/3/exames")).body.exames).toEqual([]);
  });

  it("STL incompleto é recusado e nada é gravado", async () => {
    const truncado = stlBinario(2).subarray(0, 100);
    const r = await request(app).post("/odonto/clientes/1/exames?nome=upper.stl").set("Content-Type", "application/octet-stream").send(truncado);
    expect(r.status).toBe(400);
    expect(memoria.size).toBe(0);
  });

  it("fluxo autorizado: envia STL superior e inferior, lê arcada, baixa arquivo, resultado 3D e consumo", async () => {
    const sup = stlBinario(3); sup.writeFloatLE(1.5, 90);
    const a = await request(app).post("/odonto/clientes/1/exames?nome=upper.stl").set("Content-Type", "application/octet-stream").send(sup);
    expect(a.status).toBe(201);
    expect(a.body.categoria).toBe("scan");
    const b = await request(app).post("/odonto/clientes/1/exames?nome=lower.stl").set("Content-Type", "application/octet-stream").send(stlBinario(2));
    expect(b.status).toBe(201);

    const arcada = await request(app).get("/odonto/clientes/1/arcada");
    expect(arcada.body).toEqual({ estado: "completo", superior: a.body.id, inferior: b.body.id });

    const arquivo = await request(app).get(`/odonto/exames/${a.body.id}/arquivo`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on("data", (d: Buffer) => p.push(d)); res.on("end", () => cb(null, Buffer.concat(p))); });
    expect(arquivo.status).toBe(200);
    expect(Buffer.compare(arquivo.body, sup)).toBe(0);

    const glb = Buffer.from("glTF-sintetico");
    const res3d = await request(app).post(`/odonto/exames/${a.body.id}/resultados-3d?tipo=glb`).set("Content-Type", "application/octet-stream").send(glb);
    expect(res3d.status).toBe(201);
    const lista = await request(app).get(`/odonto/exames/${a.body.id}/resultados-3d`);
    expect(lista.body.resultados).toHaveLength(1);
    expect((await request(app).get(`/odonto/resultados-3d/${res3d.body.id}/arquivo`)).status).toBe(200);
    expect((await request(app).post(`/odonto/exames/${a.body.id}/resultados-3d?tipo=invalido`).set("Content-Type", "application/octet-stream").send(glb)).status).toBe(400);

    const consumo = (await request(app).get("/odonto/consumo")).body.consumo;
    expect(consumo).toEqual([
      { operacao: "exame_recebido", operacoes: 2, unidades: 2 },
      { operacao: "resultado_3d_glb", operacoes: 1, unidades: 1 },
    ]);
  });

  it("outra empresa: 404 em cliente, exame, resultado e arcada; consumo isolado", async () => {
    const dono = (await pg.pool.query("SELECT id FROM odonto_exames WHERE nome_arquivo='upper.stl'")).rows[0].id;
    const res3d = (await pg.pool.query("SELECT id FROM odonto_resultados_3d LIMIT 1")).rows[0].id;
    sessaoEmpresa = 2;
    expect((await request(app).get("/odonto/clientes/1/exames")).status).toBe(404);
    expect((await request(app).get("/odonto/clientes/1/arcada")).status).toBe(404);
    expect((await request(app).get(`/odonto/exames/${dono}/arquivo`)).status).toBe(404);
    expect((await request(app).get(`/odonto/exames/${dono}/resultados-3d`)).status).toBe(404);
    expect((await request(app).get(`/odonto/resultados-3d/${res3d}/arquivo`)).status).toBe(404);
    expect((await request(app).post("/odonto/clientes/1/exames?nome=x.stl").set("Content-Type", "application/octet-stream").send(stlBinario(1))).status).toBe(404);
    expect((await request(app).get("/odonto/consumo")).body.consumo).toEqual([]);
    sessaoEmpresa = 1;
  });

  it("importação de ZIP: grava zip inteiro e arquivos renomeados com origem, sem duplicar no reenvio", async () => {
    const zip = Buffer.from("PK-sintetico-zip-inteiro");
    const nomeZip = "19555_SINTETICO_STL.zip";
    const nomeNovo = "26.11.28 ESCANEAMENTO 3D BÁSICO SEM COR ARCADA SUPERIOR CLIENTE SINTÉTICO.STL";
    const q = (n: string, extra: string) => `/odonto/clientes/3/exames?nome=${encodeURIComponent(n)}&grupo=g1${extra}`;
    const z = await request(app).post(q(nomeZip, "&categoria=scan&papel=ZIP%20ORIGINAL")).set("Content-Type", "application/octet-stream").send(zip);
    expect(z.status).toBe(201);
    const stl = stlBinario(2);
    const a = await request(app).post(q(nomeNovo, `&nomeOrigem=${encodeURIComponent("upper.stl (dentro de " + nomeZip + ")")}&dataExame=26.11.28&papel=ARCADA%20SUPERIOR`)).set("Content-Type", "application/octet-stream").send(stl);
    expect(a.status).toBe(201);
    const repetido = await request(app).post(q(nomeNovo, "&dataExame=26.11.28")).set("Content-Type", "application/octet-stream").send(stl);
    expect(repetido.status).toBe(200);
    expect(repetido.body).toMatchObject({ id: a.body.id, duplicado: true });
    const lista = (await request(app).get("/odonto/clientes/3/exames")).body.exames;
    expect(lista).toHaveLength(2);
    const novo = lista.find((x: any) => x.file_name === nomeNovo);
    expect(novo).toMatchObject({ nome_origem: `upper.stl (dentro de ${nomeZip})`, data_exame: "26.11.28", papel: "ARCADA SUPERIOR", grupo_importacao: "g1" });
    expect((await request(app).get("/odonto/clientes/3/arcada")).body).toEqual({ estado: "parcial", superior: a.body.id, inferior: null });
    const baixado = await request(app).get(`/odonto/exames/${z.body.id}/arquivo`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on("data", (d: Buffer) => p.push(d)); res.on("end", () => cb(null, Buffer.concat(p))); });
    expect(Buffer.compare(baixado.body, zip)).toBe(0);
    expect(baixado.headers["content-disposition"]).toContain(encodeURIComponent(nomeZip));
    // reabrir como STL: o arquivo renomeado volta byte a byte
    const stlVolta = await request(app).get(`/odonto/exames/${a.body.id}/arquivo`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on("data", (d: Buffer) => p.push(d)); res.on("end", () => cb(null, Buffer.concat(p))); });
    expect(Buffer.compare(stlVolta.body, stl)).toBe(0);
    // isolamento: outra empresa nao baixa o ZIP nem o STL e nao enxerga a lista
    sessaoEmpresa = 2;
    expect((await request(app).get(`/odonto/exames/${z.body.id}/arquivo`)).status).toBe(404);
    expect((await request(app).get(`/odonto/exames/${a.body.id}/arquivo`)).status).toBe(404);
    expect((await request(app).get("/odonto/clientes/3/exames")).status).toBe(404);
    sessaoEmpresa = 1;
  });

  it("planejamento periodontal: valores exatos da especificação de origem", async () => {
    const base = { tooth: "11", probingMm: 3, crownWidthMm: 8.5, crownLengthMm: 9 };
    const um = await request(app).post("/odonto/planejamento/periodontal").send({ ...base, boneSoundingMm: 5, targetLengthMm: 11 });
    expect(um.body).toMatchObject({ gumCutMm: 2, boneRemovalMm: 0, procedure: "Gengivoplastia" });
    const dois = await request(app).post("/odonto/planejamento/periodontal").send({ ...base, boneSoundingMm: 4, targetLengthMm: 11 });
    expect(dois.body).toMatchObject({ gumCutMm: 1, boneRemovalMm: 1, procedure: "Aumento de coroa com osteotomia" });
    const tres = await request(app).post("/odonto/planejamento/periodontal").send({ ...base, boneSoundingMm: 5, targetLengthMm: 10.5 });
    expect(tres.body).toMatchObject({ veneerLengthMm: 10.5, veneerWidthMm: 8.5, widthRatioPercent: 81 });
    expect((await request(app).post("/odonto/planejamento/periodontal").send({ tooth: "11" })).status).toBe(400);
  });
});
