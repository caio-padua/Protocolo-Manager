/**
 * Diretório do seletor de visões: banco PostgreSQL descartável com clínicas sintéticas.
 * Exercita a guarda real, a consulta e a classificação oficial sem ler dados de desenvolvimento.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { bancoAtendimentoIsolado } from "./helpers/pg-atendimento-isolado";

const estado = vi.hoisted(() => ({ db: null as any, pool: null as any }));
vi.mock("@workspace/db", () => {
  const ponte = (chave: "db" | "pool") => new Proxy({}, {
    get(_target, propriedade) {
      const valor = estado[chave]?.[propriedade];
      return typeof valor === "function" ? valor.bind(estado[chave]) : valor;
    },
  });
  return { db: ponte("db"), pool: ponte("pool") };
});

import ceoCabineRouter from "../routes/ceo-cabine";

let iso: Awaited<ReturnType<typeof bancoAtendimentoIsolado>>;
const app = express()
  .use((req: any, _res, next) => {
    const proprietario = req.headers["x-owner"] === "1";
    req.tenantContext = {
      authenticated: req.headers["x-session"] !== "0",
      isPlatformOwner: proprietario,
      empresaId: 5,
      professionalId: proprietario ? 1 : 2,
      perfilPlataforma: proprietario ? "platform_owner" : "recepcionista",
    };
    next();
  })
  .use("/api", ceoCabineRouter);

const q = (texto: string, valores?: unknown[]) => iso.pool.query(texto, valores);

beforeAll(async () => {
  iso = await bancoAtendimentoIsolado();
  estado.pool = iso.pool;
  estado.db = drizzle(iso.pool);
  await q(`CREATE TABLE empresas (
    id INTEGER PRIMARY KEY, nome TEXT NOT NULL, tipo TEXT NOT NULL,
    status TEXT NOT NULL, ativa BOOLEAN NOT NULL, is_platform_owner BOOLEAN NOT NULL DEFAULT FALSE
  )`);
  await q(`CREATE TABLE segmentos_catalogo (
    id INTEGER PRIMARY KEY, slug TEXT NOT NULL, nome TEXT NOT NULL, ordem INTEGER NOT NULL
  )`);
  await q(`CREATE TABLE segmentos_especialidades (
    id INTEGER PRIMARY KEY, segmento_id INTEGER NOT NULL, slug TEXT NOT NULL,
    nome TEXT NOT NULL, ordem INTEGER NOT NULL
  )`);
  await q(`CREATE TABLE empresa_segmentos (
    id INTEGER PRIMARY KEY, empresa_id INTEGER NOT NULL, segmento_id INTEGER NOT NULL,
    especialidade_id INTEGER
  )`);
  await q(`INSERT INTO empresas (id,nome,tipo,status,ativa,is_platform_owner) VALUES
    (1,'Clínica Aurora sintética','clinic','ATIVO',true,false),
    (2,'Clínica Boreal sintética','clinic','SUSPENSO',false,false),
    (3,'Clínica Arquivada sintética','clinic','ARQUIVADA',false,false),
    (4,'Organização da plataforma sintética','clinic','ATIVO',true,true),
    (5,'Modelo Genesis sintético','genesis_seed','ATIVO',true,false),
    (6,'Clínica Divergente sintética','clinic','SUSPENSO',true,false)`);
  await q(`INSERT INTO segmentos_catalogo (id,slug,nome,ordem) VALUES
    (11,'medicina','Medicina',1),(12,'nutricao','Nutrição',2)`);
  await q(`INSERT INTO segmentos_especialidades (id,segmento_id,slug,nome,ordem) VALUES
    (21,11,'endocrinologia','Endocrinologia',1),(22,12,'clinica-geral','Clínica Geral',1)`);
  await q(`INSERT INTO empresa_segmentos (id,empresa_id,segmento_id,especialidade_id) VALUES
    (31,1,11,21),(32,1,12,22),(33,2,11,NULL)`);
}, 90_000);

afterAll(async () => iso?.fechar());

describe("GET /api/ceo/visoes/clinicas", () => {
  it("recusa sessão sem autoridade global antes de consultar o diretório", async () => {
    const resposta = await request(app).get("/api/ceo/visoes/clinicas").set("x-owner", "0");
    expect(resposta.status).toBe(403);
  });

  it("retorna somente clínicas autorizadas, ordena ativas primeiro e usa a classificação oficial", async () => {
    const resposta = await request(app).get("/api/ceo/visoes/clinicas")
      .set("x-owner", "1").set("x-session", "1");
    expect(resposta.status).toBe(200);
    expect(resposta.headers["cache-control"]).toContain("no-store");
    expect(resposta.body.clinicas.map((clinica: any) => clinica.id)).toEqual([1, 2, 6]);
    expect(resposta.body.clinicas[0]).toMatchObject({
      nome: "Clínica Aurora sintética",
      ativa: true,
      categorias: [
        { slug: "medicina", nome: "Medicina", especialidades: [{ slug: "endocrinologia", nome: "Endocrinologia" }] },
        { slug: "nutricao", nome: "Nutrição", especialidades: [{ slug: "clinica-geral", nome: "Clínica Geral" }] },
      ],
    });
    expect(resposta.body.clinicas[1]).toMatchObject({ nome: "Clínica Boreal sintética", ativa: false, status: "SUSPENSO" });
    // ativa=true com situação SUSPENSO não é operacional (mesmo critério do contexto de clínica).
    expect(resposta.body.clinicas[2]).toMatchObject({ id: 6, ativa: false, status: "SUSPENSO" });
    expect(resposta.body.clinicas).toHaveLength(3);
    for (const clinica of resposta.body.clinicas) {
      expect(Object.keys(clinica).sort()).toEqual(["ativa", "categorias", "id", "nome", "status"]);
    }
    expect(JSON.stringify(resposta.body)).not.toMatch(/cpf|telefone|email|profissional/i);
  });

  it("recusa sessão não autenticada mesmo que o cabeçalho alegue ser proprietária", async () => {
    const resposta = await request(app).get("/api/ceo/visoes/clinicas")
      .set("x-owner", "1").set("x-session", "0");
    expect(resposta.status).toBe(403);
  });
});
