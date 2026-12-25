import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { criarRotasOdonto } from "../routes/odonto";
import { dataFotoValida, formatoDaImagem } from "../lib/odonto/fotos-clinicas";
import type { ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";

// Banco descartável, armazenamento em memória, clínicas, clientes e imagens 100% fictícios. Sem IA, sem segredo, sem envio externo.
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
let falharGravacao = false;
const armazenamento: ArmazenamentoOdonto = {
  gravar: async (c, b) => { if (falharGravacao) throw new Error("armazenamento fora"); memoria.set(c, b); },
  ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; },
};
let sessaoEmpresa: number | null = 1;
const app = express();

const jpeg = (marca: string): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`FICTICIA-${marca}`.repeat(20))]);
const png = (marca: string): Buffer => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`FICTICIA-${marca}`.repeat(20))]);
const HOJE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const enviar = (cliente: number, vista: string, data: string, corpo: Buffer, nome = "foto.jpg") =>
  request(app).post(`/odonto/clientes/${cliente}/fotos-clinicas?vista=${vista}&dataFoto=${data}&nomeOrigem=${nome}`)
    .set("Content-Type", "application/octet-stream").send(corpo);
const contar = async (): Promise<number> => Number((await pg.pool.query("SELECT count(*) FROM odonto_exames WHERE categoria='photo'")).rows[0].count);

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  // PM-MED-01: a visibilidade por categoria agora exige vínculo PaxCare ativo (tabela criada no boot real por ensurePaxcareTables).
  await pg.pool.query("CREATE TABLE paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico A'),(2,'Sintetico B'),(1,'Sintetico C')");
  const migracao = readFileSync(new URL("../../../../scripts/migrations/20261214_odonto_motor.sql", import.meta.url), "utf8");
  await pg.pool.query(migracao);
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS subtipo text, ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  app.use(express.json());
  app.use((req, _res, next) => { (req as any).tenantContext = sessaoEmpresa === null ? { authenticated: false } : { authenticated: true, empresaId: sessaoEmpresa }; next(); });
  app.use(criarRotasOdonto({ exec: (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); }, armazenamento }));
}, 60_000);
afterAll(async () => { await pg?.stop(); });

describe("Fotos Clínicas — regras puras", () => {
  it("reconhece o formato pelos bytes e valida a data", () => {
    expect(formatoDaImagem(jpeg("a"))).toBe("jpg");
    expect(formatoDaImagem(png("a"))).toBe("png");
    expect(formatoDaImagem(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]))).toBe("webp");
    expect(formatoDaImagem(Buffer.from("<svg></svg>"))).toBeNull();
    expect(dataFotoValida("2026-12-19", "2026-12-20")).toBe(true);
    expect(dataFotoValida("2026-12-21", "2026-12-20")).toBe(false);
    expect(dataFotoValida("2026-02-30", "2026-12-20")).toBe(false);
    expect(dataFotoValida("19/12/2026", "2026-12-20")).toBe(false);
  });
});

describe("Fotos Clínicas — envio, listagem e reabertura", () => {
  it("exige sessão", async () => {
    sessaoEmpresa = null;
    expect((await request(app).get("/odonto/clientes/1/fotos-clinicas")).status).toBe(401);
    expect((await enviar(1, "frontal-oclusao", HOJE, jpeg("x"))).status).toBe(401);
    sessaoEmpresa = 1;
  });
  it("lista vazia traz o catálogo de 3 grupos e 12 vistas", async () => {
    const r = await request(app).get("/odonto/clientes/1/fotos-clinicas");
    expect(r.status).toBe(200); expect(r.body.fotos).toEqual([]);
    expect(r.body.grupos.map((g: any) => g.rotulo)).toEqual(["Dentes e gengiva", "Rosto e sorriso", "Perfis e giro"]);
    expect(r.body.grupos.flatMap((g: any) => g.vistas)).toHaveLength(12);
  });
  it("envia, lista com data e vista e reabre a mesma imagem byte a byte", async () => {
    const original = jpeg("frente");
    const e = await enviar(1, "frontal-oclusao", "2026-12-18", original, "IMG_0001.jpg");
    expect(e.status).toBe(201); expect(e.body.duplicado).toBe(false);
    const l = await request(app).get("/odonto/clientes/1/fotos-clinicas");
    expect(l.body.fotos).toHaveLength(1);
    expect(l.body.fotos[0]).toMatchObject({ vista: "frontal-oclusao", vistaRotulo: "Frontal em oclusão", grupo: "dentes-gengiva", dataFoto: "2026-12-18", nomeOrigem: "IMG_0001.jpg" });
    const img = await request(app).get(`/odonto/clientes/1/fotos-clinicas/${e.body.id}/imagem`).buffer(true).parse((res, cb) => { const p: Buffer[] = []; res.on("data", (c: Buffer) => p.push(c)); res.on("end", () => cb(null, Buffer.concat(p))); });
    expect(img.status).toBe(200);
    expect(img.headers["content-type"]).toBe("image/jpeg");
    expect(img.headers["cache-control"]).toBe("private, no-store");
    expect(img.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.compare(img.body as Buffer, original)).toBe(0);
  });
  it("ordena pela data da foto, mais recente primeiro, e aceita PNG", async () => {
    await enviar(1, "perfil-direito", "2026-12-19", png("perfil"));
    await enviar(1, "sorriso-posado", "2026-12-10", jpeg("sorriso"));
    const l = await request(app).get("/odonto/clientes/1/fotos-clinicas");
    expect(l.body.fotos.map((f: any) => f.dataFoto)).toEqual(["2026-12-19", "2026-12-18", "2026-12-10"]);
    expect(l.body.fotos.map((f: any) => f.grupo)).toEqual(["perfis-giro", "dentes-gengiva", "rosto-sorriso"]);
  });
});

describe("Fotos Clínicas — sem duplicata", () => {
  it("reenviar a mesma imagem devolve a existente, mesmo com outro nome ou outra vista", async () => {
    const antes = await contar();
    const a = await enviar(1, "frontal-oclusao", "2026-12-18", jpeg("frente"), "outro-nome.jpg");
    const b = await enviar(1, "lateral-direita", "2026-12-19", jpeg("frente"));
    expect(a.status).toBe(200); expect(a.body.duplicado).toBe(true);
    expect(b.status).toBe(200); expect(b.body.duplicado).toBe(true);
    expect(await contar()).toBe(antes);
  });
  it("cinco envios simultâneos da mesma imagem criam uma só linha", async () => {
    const corpo = jpeg("simultanea");
    const rs = await Promise.all([1, 2, 3, 4, 5].map(() => enviar(1, "oclusal-superior", "2026-12-17", corpo)));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(rs.filter((r) => r.status === 200 && r.body.duplicado)).toHaveLength(4);
    const l = await request(app).get("/odonto/clientes/1/fotos-clinicas");
    expect(l.body.fotos.filter((f: any) => f.vista === "oclusal-superior")).toHaveLength(1);
  });
  it("a mesma imagem em outro cliente é permitida (duplicata é por cliente)", async () => {
    const r = await enviar(3, "frontal-oclusao", "2026-12-18", jpeg("frente"));
    expect(r.status).toBe(201);
  });
});

describe("Fotos Clínicas — recusas", () => {
  it("recusa vista inventada, data futura ou inválida, arquivo que não é imagem e vazio, sem gravar nada", async () => {
    const antes = await contar(), objetos = memoria.size;
    expect((await enviar(1, "vista-inventada", HOJE, jpeg("r1"))).status).toBe(400);
    expect((await enviar(1, "frontal-oclusao", "2099-01-01", jpeg("r2"))).status).toBe(400);
    expect((await enviar(1, "frontal-oclusao", "2026-02-30", jpeg("r3"))).status).toBe(400);
    expect((await enviar(1, "frontal-oclusao", HOJE, Buffer.from("isto nao e imagem"), "falsa.jpg")).status).toBe(400);
    expect((await enviar(1, "frontal-oclusao", HOJE, Buffer.from("<svg onload=alert(1)></svg>"), "x.png")).status).toBe(400);
    expect((await enviar(1, "frontal-oclusao", HOJE, Buffer.alloc(0))).status).toBe(400);
    expect(await contar()).toBe(antes); expect(memoria.size).toBe(objetos);
  });
  it("falha ao gravar o arquivo não deixa registro órfão e a mesma foto pode ser reenviada depois", async () => {
    const antes = await contar();
    falharGravacao = true;
    expect((await enviar(1, "gengiva-inexistente", HOJE, jpeg("orfa"))).status).toBe(400);
    expect((await enviar(1, "lateral-esquerda", HOJE, jpeg("orfa"))).status).toBe(500);
    falharGravacao = false;
    expect(await contar()).toBe(antes);
    expect((await enviar(1, "lateral-esquerda", HOJE, jpeg("orfa"))).status).toBe(201);
  });
});

describe("Fotos Clínicas — isolamento", () => {
  it("outra clínica não lista, não envia nem abre foto de cliente alheio", async () => {
    const ids = (await request(app).get("/odonto/clientes/1/fotos-clinicas")).body.fotos.map((f: any) => f.id);
    sessaoEmpresa = 2;
    expect((await request(app).get("/odonto/clientes/1/fotos-clinicas")).status).toBe(404);
    expect((await enviar(1, "frontal-oclusao", HOJE, jpeg("invasor"))).status).toBe(404);
    expect((await request(app).get(`/odonto/clientes/1/fotos-clinicas/${ids[0]}/imagem`)).status).toBe(404);
    expect((await request(app).get(`/odonto/clientes/2/fotos-clinicas/${ids[0]}/imagem`)).status).toBe(404);
    const propria = await enviar(2, "frontal-oclusao", HOJE, jpeg("clinica-b"));
    expect(propria.status).toBe(201);
    expect((await request(app).get("/odonto/clientes/2/fotos-clinicas")).body.fotos).toHaveLength(1);
    sessaoEmpresa = 1;
    expect((await request(app).get("/odonto/clientes/1/fotos-clinicas")).body.fotos.some((f: any) => f.nomeOrigem === "invasor")).toBe(false);
    expect((await request(app).get(`/odonto/clientes/1/fotos-clinicas/${propria.body.id}/imagem`)).status).toBe(404);
  });
  it("foto de um cliente não abre pela rota de outro cliente da mesma clínica", async () => {
    const id = (await request(app).get("/odonto/clientes/1/fotos-clinicas")).body.fotos[0].id;
    expect((await request(app).get(`/odonto/clientes/3/fotos-clinicas/${id}/imagem`)).status).toBe(404);
    expect((await request(app).get(`/odonto/clientes/1/fotos-clinicas/${id}/imagem`)).status).toBe(200);
  });
});

describe("Fotos Clínicas — separação das demais galerias e exames", () => {
  it("exame de scan e foto antiga sem vista não entram na galeria; foto clínica não entra na lista de exames", async () => {
    await pg.pool.query(`INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256) VALUES
      (1, 1, 'scan', 'superior.stl', 'superior.stl', 'odonto/1/1/scan.bin', 10, 'aa'),
      (1, 1, 'photo', 'antiga.jpg', 'antiga.jpg', 'odonto/1/1/antiga.jpg', 10, 'bb')`);
    const galeria = (await request(app).get("/odonto/clientes/1/fotos-clinicas")).body.fotos;
    expect(galeria.some((f: any) => f.nomeOrigem === "superior.stl" || f.vista === null)).toBe(false);
    expect(galeria.every((f: any) => typeof f.vista === "string" && f.vista.length > 0)).toBe(true);
    const exames = (await request(app).get("/odonto/clientes/1/exames")).body.exames;
    expect(exames.map((x: any) => x.file_name).sort()).toEqual(["antiga.jpg", "superior.stl"]);
    expect(exames.some((x: any) => String(x.file_name).startsWith("foto-clinica-"))).toBe(false);
  });
});

describe("Fotos Clínicas — importadas sem vista (estudo real)", () => {
  let id = 0, idOutra = 0;
  beforeAll(async () => { await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico D')"); });
  it("foto importada sem vista aparece como NÃO CLASSIFICADA, abre a imagem e não entra nos grupos", async () => {
    const b = jpeg("sem-vista"), ins = await pg.pool.query("INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, data_exame, nome_origem) VALUES (1,4,'photo','foto-intraoral-1','foto-intraoral-1.jpeg','odonto/1/4/fotos/sv.jpg',$1,'sv-hash','2026-12-12','foto-intraoral-1.jpeg') RETURNING id", [b.length]);
    id = Number(ins.rows[0].id); memoria.set("odonto/1/4/fotos/sv.jpg", b);
    const o = await pg.pool.query("INSERT INTO odonto_exames (empresa_id, client_id, categoria, titulo, nome_arquivo, storage_path, bytes, sha256, data_exame) VALUES (2,2,'photo','x','x.jpeg','odonto/2/2/fotos/o.jpg',5,'o-hash','2026-12-12') RETURNING id"); idOutra = Number(o.rows[0].id);
    const r = await request(app).get("/odonto/clientes/4/fotos-clinicas");
    expect(r.body.fotos).toEqual([]); expect(r.body.naoClassificadas.map((f: any) => f.id)).toEqual([id]);
    expect(r.body.naoClassificadas[0].dataFoto).toBe("2026-12-12");
    const img = await request(app).get(`/odonto/clientes/4/fotos-clinicas/${id}/imagem`); expect(img.status).toBe(200); expect(img.headers["content-type"]).toBe("image/jpeg");
  });
  it("classificar usa a MESMA linha (sem duplicar, hash e arquivo intactos) e a foto passa para a galeria", async () => {
    const antes = await contar();
    const r = await request(app).patch(`/odonto/clientes/4/fotos-clinicas/${id}/vista`).send({ vista: "oclusal-superior" });
    expect(r.status).toBe(200); expect(r.body.vistaRotulo).toBe("Oclusal superior");
    expect(await contar()).toBe(antes);
    const linha = (await pg.pool.query("SELECT subtipo, sha256, storage_path, notas FROM odonto_exames WHERE id=$1", [id])).rows[0];
    expect(linha.subtipo).toBe("oclusal-superior"); expect(linha.sha256).toBe("sv-hash"); expect(linha.storage_path).toBe("odonto/1/4/fotos/sv.jpg"); expect(linha.notas).toMatch(/vista definida como "Oclusal superior"/);
    const l = (await request(app).get("/odonto/clientes/4/fotos-clinicas")).body;
    expect(l.naoClassificadas).toEqual([]); expect(l.fotos.map((f: any) => f.id)).toEqual([id]);
  });
  it("corrigir a vista é permitido; vista inválida, foto de outra clínica e sem sessão são recusadas", async () => {
    expect((await request(app).patch(`/odonto/clientes/4/fotos-clinicas/${id}/vista`).send({ vista: "frontal-oclusao" })).status).toBe(200);
    expect((await request(app).patch(`/odonto/clientes/4/fotos-clinicas/${id}/vista`).send({ vista: "inventada" })).status).toBe(400);
    expect((await request(app).patch(`/odonto/clientes/2/fotos-clinicas/${idOutra}/vista`).send({ vista: "frontal-oclusao" })).status).toBeGreaterThanOrEqual(404);
    expect((await pg.pool.query("SELECT subtipo FROM odonto_exames WHERE id=$1", [idOutra])).rows[0].subtipo).toBeNull();
    sessaoEmpresa = null; expect((await request(app).patch(`/odonto/clientes/4/fotos-clinicas/${id}/vista`).send({ vista: "frontal-oclusao" })).status).toBe(401); sessaoEmpresa = 1;
  });
});
