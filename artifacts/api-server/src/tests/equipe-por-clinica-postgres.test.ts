/**
 * Colaboradores por clínica (painel do dono da plataforma) — rotas REAIS sobre PostgreSQL descartável sintético.
 * Nada do banco real é lido ou escrito. A sessão é simulada só no ponto de entrada (req.tenantContext);
 * a guarda requirePlatformOwner, o SQL e a rota GET /professionals existente são os reais.
 *
 * Cenário fictício: P1 ligada a A (origem) e a B por DOIS vínculos (adicional + local);
 * P2 só em A; C sem equipe. Esperado: A=2, B=1, C=0, total global de pessoas=2.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { bancoAtendimentoIsolado } from "./helpers/pg-atendimento-isolado";
import { createTableFromSchema } from "./helpers/schema-ddl";

const estado = vi.hoisted(() => ({ db: null as any, pool: null as any }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const ponte = (k: "db" | "pool") => new Proxy({}, { get(_t, key) { const v = estado[k]?.[key]; return typeof v === "function" ? v.bind(estado[k]) : v; } });
  return { ...schema, db: ponte("db"), pool: ponte("pool") };
});
// A autenticação de colaborador (token) é simulada: sem x-anon a sessão já vem em req.tenantContext.
vi.mock("../routes/collaborator.js", async (orig) => ({
  ...(await orig<any>()),
  requireCollaborator: (req: any, res: any, next: any) =>
    req.tenantContext?.authenticated ? next() : res.status(401).json({ error: "login" }),
}));

import {
  professionalsTable, empresasTable, locationsTable, locationProfessionalsTable,
  professionalEmpresasTable, professionalAreasTable, professionalSpecialtiesTable,
} from "@workspace/db/schema";
import equipeRouter from "../routes/professionals-equipe-clinicas";
import professionalsRouter, { professionalIdsForCompany } from "../routes/professionals";

let iso: Awaited<ReturnType<typeof bancoAtendimentoIsolado>>;
const A = 101, B = 102, C = 103, PLAT = 100, GEN = 104;
const app = express();
app.use(express.json());
app.use((req: any, _res, next) => {
  const h = req.headers;
  req.tenantContext = h["x-anon"] === "1" ? { authenticated: false }
    : { authenticated: true, empresaId: Number(h["x-empresa"]), isPlatformOwner: h["x-dono"] === "1", professionalId: Number(h["x-prof"] ?? 1) };
  req.log = { info() {}, warn() {}, error() {} };
  next();
});
app.use("/api", equipeRouter);
app.use("/api", professionalsRouter);
app.use((err: Error, _r: any, s: any, _n: any) => s.status(500).json({ error: err.message }));
const q = (t: string, v?: unknown[]) => iso.pool.query(t, v);
const dono = (r: request.Test) => r.set("x-dono", "1").set("x-empresa", String(PLAT));
const admin = (r: request.Test, empresa: number) => r.set("x-empresa", String(empresa));

beforeAll(async () => {
  iso = await bancoAtendimentoIsolado();
  estado.pool = iso.pool; estado.db = drizzle(iso.pool);
  for (const t of [empresasTable, professionalsTable, locationsTable, locationProfessionalsTable, professionalEmpresasTable, professionalAreasTable, professionalSpecialtiesTable]) await q(createTableFromSchema(t));
  await q(`INSERT INTO empresas (id,nome,tipo,status,ativa,is_platform_owner) VALUES
    (${PLAT},'Organização da plataforma (sintética)','clinic','ATIVO',true,true),
    (${A},'Clínica A (sintética)','clinic','ATIVO',true,false),
    (${B},'Clínica B (sintética)','clinic','ATIVO',true,false),
    (${C},'Clínica C (sintética)','clinic','ATIVO',true,false),
    (${GEN},'Modelo Genesis (sintético)','genesis_seed','ATIVO',true,false)`);
  await q(`INSERT INTO locations (id,name,type,empresa_id) VALUES (501,'Local de B','clinica',${B})`);
  await q(`INSERT INTO professionals (id,name,category,active,empresa_id,role,email,phone,cpf) VALUES
    (1,'Pessoa Um (sintética)','medico',true,${A},'Médica','um@fake.test','11999990001','00000000001'),
    (2,'Pessoa Dois (sintética)','enfermagem',true,${A},'Enfermeira','dois@fake.test','11999990002','00000000002'),
    (3,'Dono (sintético)','administrador_clinica',true,${PLAT},'Dono','dono@fake.test','11999990003','00000000003')`);
  await q(`INSERT INTO professional_empresas (professional_id,empresa_id,ordem) VALUES (1,${B},2)`);
  await q(`INSERT INTO location_professionals (professional_id,location_id,role) VALUES (1,501,'staff')`).catch(async () => {
    const cols = (await q(`SELECT column_name FROM information_schema.columns WHERE table_name='location_professionals' AND is_nullable='NO' AND column_default IS NULL`)).rows;
    throw new Error("location_professionals exige: " + cols.map((c: any) => c.column_name).join(","));
  });
}, 90_000);
afterAll(async () => iso?.fechar());

describe("painel do dono da plataforma: contagem por clínica", () => {
  it("A=2, B=1, C=0 e total global de pessoas=2 (quem tem dois vínculos em B conta uma vez em B e uma vez no total)", async () => {
    const r = await dono(request(app).get("/api/professionals/equipe-por-clinica"));
    expect(r.status).toBe(200);
    const por = Object.fromEntries(r.body.clinicas.map((c: any) => [c.id, c.total]));
    expect(por).toEqual({ [A]: 2, [B]: 1, [C]: 0 });
    expect(r.body.totalGlobalPessoas).toBe(2);
    expect(r.body.equipe).toBeNull();
  });
  it("organização da plataforma e modelo Genesis ficam fora da lista; C aparece com status mesmo sem equipe", async () => {
    const r = await dono(request(app).get("/api/professionals/equipe-por-clinica"));
    const ids = r.body.clinicas.map((c: any) => c.id);
    expect(ids).not.toContain(PLAT);
    expect(ids).not.toContain(GEN);
    const c = r.body.clinicas.find((x: any) => x.id === C);
    expect(c).toMatchObject({ nome: "Clínica C (sintética)", status: "ATIVO", total: 0, ativos: 0 });
  });
  it("abrir a equipe de B: uma linha, com os dois vínculos, e só os campos permitidos", async () => {
    const r = await dono(request(app).get(`/api/professionals/equipe-por-clinica?clinicaId=${B}`));
    expect(r.status).toBe(200);
    expect(r.body.equipe).toHaveLength(1);
    const m = r.body.equipe[0];
    expect(m.vinculos).toEqual(["adicional", "local"]);
    expect(m).toMatchObject({ nome: "Pessoa Um (sintética)", status: "ativo", clinica: { id: B } });
    expect(Object.keys(m).sort()).toEqual(["clinica", "funcao", "id", "nome", "status", "vinculos"]);
    expect(JSON.stringify(r.body)).not.toMatch(/fake\.test|1199999|00000000/);
  });
  it("equipe de C é lista vazia (não nula)", async () => {
    const r = await dono(request(app).get(`/api/professionals/equipe-por-clinica?clinicaId=${C}`));
    expect(r.body.equipe).toEqual([]);
  });
  it("clínica inexistente ou da plataforma não abre equipe", async () => {
    const r = await dono(request(app).get(`/api/professionals/equipe-por-clinica?clinicaId=${PLAT}`));
    expect(r.body.equipe).toBeNull();
    expect((await dono(request(app).get("/api/professionals/equipe-por-clinica?clinicaId=abc"))).status).toBe(400);
  });
  it("mesma regra de vínculo da lista existente: ids de A e B coincidem com professionalIdsForCompany", async () => {
    for (const [empresa, esperado] of [[A, 2], [B, 1], [C, 0]] as const) {
      expect((await professionalIdsForCompany(empresa)).length).toBe(esperado);
    }
  });
});

describe("o servidor confirma o dono da plataforma, independentemente do seletor", () => {
  it("anônimo -> 401", async () => {
    expect((await request(app).get("/api/professionals/equipe-por-clinica").set("x-anon", "1")).status).toBe(401);
  });
  it.each([[A], [B], [C]])("administrador da clínica %i -> 403 mesmo pedindo outra clínica", async (empresa) => {
    for (const alvo of [A, B, C]) {
      const r = await admin(request(app).get(`/api/professionals/equipe-por-clinica?clinicaId=${alvo}`), empresa);
      expect(r.status).toBe(403);
      expect(r.body.clinicas).toBeUndefined();
    }
  });
  it("cabeçalho x-empresa do dono não vale sem ser dono: sessão de administrador com x-dono ausente é negada", async () => {
    const r = await request(app).get(`/api/professionals/equipe-por-clinica?clinicaId=${B}`).set("x-empresa", String(A));
    expect(r.status).toBe(403);
  });
});

describe("administrador de clínica continua vendo só a própria equipe (rota existente)", () => {
  it("administrador de A vê só A (2 pessoas), nunca B ou C", async () => {
    const r = await admin(request(app).get("/api/professionals"), A);
    expect(r.status).toBe(200);
    expect(r.body.map((p: any) => p.id).sort()).toEqual([1, 2]);
  });
  it("administrador de B vê só B (1 pessoa)", async () => {
    const r = await admin(request(app).get("/api/professionals"), B);
    expect(r.body.map((p: any) => p.id)).toEqual([1]);
  });
  it("administrador de C não vê ninguém", async () => {
    const r = await admin(request(app).get("/api/professionals"), C);
    expect(r.body).toEqual([]);
  });
});

describe("tela Colaboradores x Clínicas: mesma lista agrupada por clínica, escopo decidido pelo servidor", () => {
  it("dono: A=2, B=1, C=0 (C preservada, vazia); a pessoa ligada a A e B aparece nas duas e não se duplica dentro de B", async () => {
    const r = await dono(request(app).get("/api/professionals/por-clinica"));
    expect(r.status).toBe(200);
    const por = Object.fromEntries(r.body.clinicas.map((c: any) => [c.id, c.profissionais.map((p: any) => p.id).sort()]));
    expect(por).toEqual({ [A]: [1, 2], [B]: [1], [C]: [] });
    expect(r.body.clinicas.map((c: any) => c.total)).toEqual([2, 1, 0]);
    expect(r.body.totalGlobalPessoas).toBe(2);
    const emB = r.body.clinicas.find((c: any) => c.id === B).profissionais[0];
    expect(emB.vinculosNaClinica.sort()).toEqual(["adicional", "local"]);
    expect(r.body.escopo).toBe("todas");
  });
  it("organização da plataforma e Genesis ficam fora", async () => {
    const r = await dono(request(app).get("/api/professionals/por-clinica"));
    const ids = r.body.clinicas.map((c: any) => c.id);
    expect(ids).not.toContain(PLAT);
    expect(ids).not.toContain(GEN);
  });
  it.each([[A, [A], [1, 2]], [B, [B], [1]], [C, [C], []]])("administrador da clínica %i vê só a própria clínica, mesmo pedindo outra", async (empresa, so, pessoas) => {
    for (const pedida of [A, B, C]) {
      const r = await admin(request(app).get(`/api/professionals/por-clinica?clinicaId=${pedida}&empresaId=${pedida === empresa ? empresa : pedida}`), empresa);
      expect(r.status).toBe(200);
      expect(r.body.escopo).toBe("propria");
      expect(r.body.clinicas.map((c: any) => c.id)).toEqual(so);
      expect(r.body.clinicas[0].profissionais.map((p: any) => p.id).sort()).toEqual(pessoas);
    }
  });
  it("administrador não recebe cadastro inativo nem contato de outra clínica", async () => {
    await q(`UPDATE professionals SET active=false WHERE id=2`);
    const r = await admin(request(app).get("/api/professionals/por-clinica"), A);
    expect(r.body.clinicas[0].profissionais.map((p: any) => p.id)).toEqual([1]);
    const d = await dono(request(app).get("/api/professionals/por-clinica"));
    const a = d.body.clinicas.find((c: any) => c.id === A);
    expect(a.total).toBe(2);
    expect(a.ativos).toBe(1);
    await q(`UPDATE professionals SET active=true WHERE id=2`);
  });
  it("anônimo -> 401", async () => {
    expect((await request(app).get("/api/professionals/por-clinica").set("x-anon", "1")).status).toBe(401);
  });
});
