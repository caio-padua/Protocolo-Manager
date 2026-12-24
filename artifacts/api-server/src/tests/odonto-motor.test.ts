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

/** ZIP minimo valido (entradas sem compressao), montado a mao para o teste. */
function zipMinimo(entradas: Record<string, string>): Buffer {
  const partes: Buffer[] = [], central: Buffer[] = [];
  let off = 0;
  for (const [nome, conteudo] of Object.entries(entradas)) {
    const n = Buffer.from(nome), c = Buffer.from(conteudo);
    const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt32LE(c.length, 18); loc.writeUInt32LE(c.length, 22); loc.writeUInt16LE(n.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt32LE(c.length, 20); cd.writeUInt32LE(c.length, 24); cd.writeUInt16LE(n.length, 28); cd.writeUInt32LE(off, 42);
    partes.push(loc, n, c); central.push(cd, n); off += 30 + n.length + c.length;
  }
  const cdBuf = Buffer.concat(central), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(Object.keys(entradas).length, 8); fim.writeUInt16LE(Object.keys(entradas).length, 10); fim.writeUInt32LE(cdBuf.length, 12); fim.writeUInt32LE(off, 16);
  return Buffer.concat([...partes, cdBuf, fim]);
}

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE IF NOT EXISTS paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')"); // PM-MED-01: a visibilidade do cofre consulta o vínculo PaxCare
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico A'),(2,'Sintetico B'),(1,'Sintetico Sem Exame')");
  await pg.pool.query(readFileSync(new URL("../../../../scripts/migrations/odonto-atlas-projetos.sql", import.meta.url), "utf8"));
  const migracao = readFileSync(new URL("../../../../scripts/migrations/20261214_odonto_motor.sql", import.meta.url), "utf8");
  await pg.pool.query(migracao);
  await pg.pool.query(migracao); // repetivel
  // Colunas e tabela de liberação do cofre (a leitura da clínica filtra por elas).
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  app.use((req, _res, next) => { (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa }; next(); });
  app.use(criarRotasOdonto({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); }, armazenamento }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("Atlas 4D — projetos por clínica", () => {
  it("versiona por clínica e nunca mostra projeto de outra", async () => {
    sessaoEmpresa = 1;
    const a1 = await request(app).post("/odonto/atlas/projetos").send({ projeto: { implantes: {} } });
    const a2 = await request(app).post("/odonto/atlas/projetos").send({ projeto: { implantes: { 16: {} } } });
    expect(a1.status).toBe(201); expect(a2.body.versao).toBe(2);
    sessaoEmpresa = 2;
    const b = await request(app).post("/odonto/atlas/projetos").send({ projeto: { lentes: {} } });
    expect(b.body.versao).toBe(1);
    expect((await request(app).get("/odonto/atlas/projetos")).body.projetos).toHaveLength(1);
    sessaoEmpresa = 1;
    expect((await request(app).get("/odonto/atlas/projetos")).body.projetos).toHaveLength(2);
    expect((await request(app).post("/odonto/atlas/projetos").send({})).status).toBe(400);
    sessaoEmpresa = null; expect((await request(app).get("/odonto/atlas/projetos")).status).toBe(401); sessaoEmpresa = 1;
  });
});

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
    const zip = zipMinimo({ "upper.stl": "x", "lower.stl": "y" });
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

  it("ZIP inválido é recusado com 400 e nada é gravado", async () => {
    const antes = memoria.size;
    const post = (nome: string, b: Buffer) => request(app).post(`/odonto/clientes/3/exames?nome=${nome}`).set("Content-Type", "application/octet-stream").send(b);
    expect((await post("falso.zip", Buffer.from("isto nao e um zip, so tem nome"))).status).toBe(400);
    const bom = zipMinimo({ "a.stl": "x" });
    expect((await post("truncado.zip", bom.subarray(0, bom.length - 10))).status).toBe(400);
    expect((await post("perigoso.zip", zipMinimo({ "../fora.stl": "x" }))).status).toBe(400);
    expect(memoria.size).toBe(antes);
  });

  it("reenvios simultâneos do mesmo arquivo criam um único registro e um único objeto", async () => {
    const antes = memoria.size;
    const stl = stlBinario(4); stl.writeFloatLE(7.25, 90);
    const envia = () => request(app).post("/odonto/clientes/1/exames?nome=concorrente.stl").set("Content-Type", "application/octet-stream").send(stl);
    const rs = await Promise.all([envia(), envia(), envia(), envia(), envia()]);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 200 && r.body.duplicado)).toHaveLength(4);
    expect(new Set(rs.map((r) => r.body.id)).size).toBe(1);
    expect((await pg.pool.query("SELECT count(*)::int AS n FROM odonto_exames WHERE nome_arquivo='concorrente.stl'")).rows[0].n).toBe(1);
    expect(memoria.size).toBe(antes + 1);
  });

  it("falha ao gravar o objeto não deixa registro órfão", async () => {
    const original = armazenamento.gravar;
    armazenamento.gravar = async () => { throw new Error("disco indisponivel"); };
    const r = await request(app).post("/odonto/clientes/1/exames?nome=falha.stl").set("Content-Type", "application/octet-stream").send(stlBinario(1));
    armazenamento.gravar = original;
    expect(r.status).toBeGreaterThanOrEqual(500);
    expect((await pg.pool.query("SELECT count(*)::int AS n FROM odonto_exames WHERE nome_arquivo='falha.stl'")).rows[0].n).toBe(0);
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

  it("exame odontológico enviado pelo cliente só aparece à clínica depois da liberação e some ao revogar", async () => {
    sessaoEmpresa = 1;
    const ins = await pg.pool.query(`INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, origem, area, natureza)
      VALUES (1,3,'panoramic','pan','paciente.pdf','odonto/1/3/x.pdf',10,'abc','paciente','odontologia','exame') RETURNING id`);
    const id = ins.rows[0].id;
    const nomes = async () => (await request(app).get("/odonto/clientes/3/exames")).body.exames.map((e: any) => e.file_name ?? e.nome_arquivo);
    expect(await nomes()).not.toContain("paciente.pdf");
    expect((await request(app).get(`/odonto/exames/${id}/arquivo`)).status).toBe(404);
    await pg.pool.query(`INSERT INTO cofre_liberacao (client_id, empresa_id, area, natureza, liberado) VALUES (3,1,'odontologia','exame',true)`);
    expect(await nomes()).toContain("paciente.pdf");
    await pg.pool.query(`UPDATE cofre_liberacao SET liberado=false WHERE client_id=3`);
    expect(await nomes()).not.toContain("paciente.pdf");
    // liberado a OUTRA clínica não vale para esta
    await pg.pool.query(`UPDATE cofre_liberacao SET liberado=true, empresa_id=2 WHERE client_id=3`);
    expect(await nomes()).not.toContain("paciente.pdf");
  });
});
