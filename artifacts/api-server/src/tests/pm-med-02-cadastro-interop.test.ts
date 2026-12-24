/** PM-MED-02 — forma de aprender, contatos editáveis, retomada, conclusão e contratos de interoperabilidade. PG descartável, dados sintéticos. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (_q: any, _r: any, n: any) => n() }));
vi.mock("../middleware/messageClinic.js", () => ({ requireMessageClinic: (_q: any, _r: any, n: any) => n() }));
vi.mock("../lib/professional-empresas", () => ({ empresaIdsDoProfissional: async () => new Set<number>() }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url; process.env.SESSION_SECRET = "x".repeat(32);
let app: express.Express; let pool: any; let tok: (id: number) => string;
const B = "/api/area-paciente/pax-member/cadastro-progressivo";
const ON = async (d: "care" | "finance" | "invest") => { const { CONTRATOS } = await import("../lib/pax-member/interop"); return { ativo: true, versaoContrato: CONTRATOS[d].versao, finalidade: CONTRATOS[d].finalidade }; };
const H = (id: number) => ({ Authorization: `Bearer ${tok(id)}` });

beforeAll(async () => {
  const m = await import("@workspace/db"); pool = m.pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, ativa boolean default true, status text default 'ATIVO', tipo text default 'clinic')`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, cpf text, birth_date text, email text, phone text, pais text, address text, complemento text, empresa_id int, deleted_at timestamptz)`);
  await pool.query(`CREATE TABLE professionals (id serial primary key, active boolean default true, professional_type text default 'medico', locked_until timestamptz, empresa_id int)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('A'),('B')`);
  await pool.query(`INSERT INTO clients (name,cpf,birth_date,email,phone,empresa_id) VALUES ('Marina Alves Duarte','52998224725','1988-03-14','marina@exemplo.invalid','11900000101',1),('Rafael Lima','11144477735','1991-07-02','rafael@exemplo.invalid',NULL,1),('Elisa Costa',NULL,NULL,NULL,NULL,1)`);
  await (await import("../lib/ensure-paxcare")).ensurePaxcareTables();
  tok = (await import("../lib/portal-token")).createPortalToken;
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/pax-member-cadastro")).default);
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

describe("cadastro: aprender, contatos editáveis, retomada e conclusão", () => {
  it("catálogo administrável traz 'aprender'; escolha persiste; valor fora do catálogo = 400; desativar opção no banco a remove", async () => {
    const r = await request(app).get(B).set(H(1));
    expect(r.body.catalogos.aprender.map((o: any) => o.valor)).toEqual(["texto", "audio", "video", "exemplos", "sem_preferencia"]);
    expect((await request(app).put(`${B}/preferencias-atendimento`).set(H(1)).send({ aprender: "telepatia" })).status).toBe(400);
    expect((await request(app).put(`${B}/preferencias-atendimento`).set(H(1)).send({ aprender: "video", idioma: "pt-BR", textoAmpliado: true })).status).toBe(200);
    expect((await request(app).get(B).set(H(1))).body.preferencias).toMatchObject({ aprender: "video", idioma: "pt-BR", textoAmpliado: true });
    await pool.query(`UPDATE pm_opcoes SET ativo=FALSE WHERE grupo='aprender' AND valor='audio'`);
    expect((await request(app).get(B).set(H(1))).body.catalogos.aprender.map((o: any) => o.valor)).not.toContain("audio");
    await pool.query(`UPDATE pm_opcoes SET ativo=TRUE WHERE grupo='aprender' AND valor='audio'`);
  });
  it("contato extra: editar mantém o mesmo id, zera verificação, recusa duplicado e e-mail principal, e nunca vira login", async () => {
    const a = await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "email", valor: "extra1@exemplo.invalid" }); expect(a.status).toBe(201);
    const b = await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "email", valor: "extra2@exemplo.invalid" }); expect(b.status).toBe(201);
    expect((await request(app).patch(`${B}/contatos/${a.body.id}`).set(H(1)).send({ valor: "novo1@exemplo.invalid", versao: 1 })).status).toBe(200);
    expect((await request(app).patch(`${B}/contatos/${a.body.id}`).set(H(1)).send({ valor: "extra2@exemplo.invalid", versao: 2 })).status).toBe(409);
    expect((await request(app).patch(`${B}/contatos/${a.body.id}`).set(H(1)).send({ valor: "marina@exemplo.invalid", versao: 2 })).status).toBe(409);
    expect((await request(app).patch(`${B}/contatos/${a.body.id}`).set(H(1)).send({ valor: "sem-arroba", versao: 2 })).status).toBe(400);
    expect((await request(app).patch(`${B}/contatos/${a.body.id}`).set(H(2)).send({ valor: "outro@exemplo.invalid", versao: 1 })).status).toBe(404);   // outro titular
    const c = (await request(app).get(B).set(H(1))).body.contatos.find((x: any) => x.id === a.body.id);
    expect(c).toMatchObject({ valor: "novo1@exemplo.invalid", verificado: false, versao: 2 });
    const w = await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "whatsapp", mesmoCelular: true }); expect(w.status).toBe(201);
    const o = await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "whatsapp", valor: "11 98888-7777" }); expect(o.status).toBe(201);
    const f = await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "fixo", valor: "1133334444" }); expect(f.status).toBe(201);
    expect((await request(app).delete(`${B}/contatos/${f.body.id}`).set(H(1))).status).toBe(200);
    // nenhuma credencial de login lê pm_contatos
    const fs = await import("node:fs"); const login = fs.readdirSync(new URL("../routes", import.meta.url)).filter((n) => /login|auth/i.test(n));
    for (const n of login) expect(fs.readFileSync(new URL(`../routes/${n}`, import.meta.url), "utf8")).not.toMatch(/pm_contatos/);
  });
  it("retomada e conclusão: progresso persiste no servidor; obrigatórias completas sinalizadas; cadastro incompleto não conclui", async () => {
    expect((await request(app).put(`${B}/rascunho/progresso`).set(H(1)).send({ secao: "preferencias" })).status).toBe(200);
    const r = await request(app).get(B).set(H(1)); expect(r.body.rascunhos.progresso.dados.secao).toBe("preferencias"); expect(r.body.obrigatoriasCompletas).toBe(true);
    expect((await request(app).get(B).set(H(3))).body.obrigatoriasCompletas).toBe(false);
    expect((await request(app).get(B).set(H(2))).body.rascunhos.progresso).toBeUndefined();     // isolado por titular
  });
});

describe("interoperabilidade: contratos mínimos, bloqueio padrão, escolha revogável", () => {
  const IO = () => import("../lib/pax-member/interop");
  it("Finance e Invest nascem bloqueados: ligar = 423, sem simulação, e a lista mostra bloqueio sem ação; revogar sempre é permitido", async () => {
    delete process.env.PM_INTEROP_FINANCE_ATIVA; delete process.env.PM_INTEROP_INVEST_ATIVA;
    const l = (await request(app).get(`${B}/interop`).set(H(1))).body.destinos;
    expect(l.map((d: any) => [d.destino, d.versaoContrato, d.bloqueado])).toEqual([["care", "care.v1", false], ["finance", "finance.v1", true], ["invest", "invest.v1", true]]);
    for (const d of ["finance", "invest"]) {
      expect((await request(app).put(`${B}/interop/${d}`).set(H(1)).send(await ON(d as any))).status).toBe(423);
      expect((await request(app).get(`${B}/interop/${d}/simulacao`).set(H(1))).status).toBe(423);
      expect((await request(app).put(`${B}/interop/${d}`).set(H(1)).send({ ativo: false })).status).toBe(200);
    }
    expect((await request(app).put(`${B}/interop/xyz`).set(H(1)).send({ ativo: true })).status).toBe(404);
    expect((await request(app).put(`${B}/interop/care`).set(H(1)).send({ ativo: "sim" })).status).toBe(400);
  });
  it("Care: sem escolha = 403; com escolha o payload só tem campos do contrato, sem CPF/e-mail/telefone/medidas; revogar fecha de novo; histórico só cresce", async () => {
    expect((await request(app).get(`${B}/interop/care/simulacao`).set(H(1))).status).toBe(403);
    await request(app).post(`${B}/medidas`).set(H(1)).send({ campo: "peso", valor: 70, unidade: "kg", data: "2026-12-20" });
    expect((await request(app).put(`${B}/interop/care`).set(H(1)).send(await ON("care"))).status).toBe(200);
    const s = await request(app).get(`${B}/interop/care/simulacao`).set(H(1)); expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ simulado: true, enviado: false, consumidor: { aceito: true, motivos: [] } });
    const txt = JSON.stringify(s.body.payload);
    expect(Object.keys(s.body.payload).sort()).toEqual(["canal", "contrato", "formaAprender", "horario", "idioma", "nomeUso", "paxId", "textoAmpliado", "vinculos"].sort());
    for (const proibido of ["52998224725", "marina@", "11900000101", "peso", "70", "cpf"]) expect(txt.toLowerCase()).not.toContain(proibido);
    expect(s.body.payload.paxId).toMatch(/^[0-9a-f]{32}$/);
    expect((await request(app).put(`${B}/interop/care`).set(H(1)).send({ ativo: false })).status).toBe(200);
    expect((await request(app).get(`${B}/interop/care/simulacao`).set(H(1))).status).toBe(403);
    expect((await request(app).get(`${B}/interop`).set(H(1))).body.destinos[0].ativo).toBe(false);
    expect(Number((await pool.query(`SELECT count(*)::int n FROM pm_interop_escolhas WHERE client_id=1 AND destino='care'`)).rows[0].n)).toBeGreaterThanOrEqual(2);
    expect((await request(app).get(`${B}/interop/care/simulacao`).set(H(2))).status).toBe(403);       // outro titular não herda a escolha
  });
  it("com a liberação explícita em DEV, Finance/Invest entregam só o mínimo; identificador opaco muda por destino (sem cruzar perfis)", async () => {
    process.env.NODE_ENV = "test"; process.env.PM_INTEROP_FINANCE_ATIVA = "1"; process.env.PM_INTEROP_INVEST_ATIVA = "1";
    try {
      for (const d of ["care", "finance", "invest"]) expect((await request(app).put(`${B}/interop/${d}`).set(H(1)).send(await ON(d as any))).status).toBe(200);
      const [c, f, i] = await Promise.all(["care", "finance", "invest"].map((d) => request(app).get(`${B}/interop/${d}/simulacao`).set(H(1))));
      expect(Object.keys(f.body.payload).sort()).toEqual(["canal", "contrato", "idioma", "nomeUso", "paxId"]);
      expect(Object.keys(i.body.payload).sort()).toEqual(["contrato", "formaAprender", "idioma", "nomeUso", "paxId"]);
      expect(new Set([c.body.payload.paxId, f.body.payload.paxId, i.body.payload.paxId]).size).toBe(3);
    } finally { delete process.env.PM_INTEROP_FINANCE_ATIVA; delete process.env.PM_INTEROP_INVEST_ATIVA; }
  });
  it("consumidor simulado recusa chave proibida, campo fora do contrato, versão errada e destino bloqueado (determinístico)", async () => {
    const { consumidorSimulado, validarPayload } = await IO();
    const ok = { contrato: "care.v1", paxId: "a".repeat(32), idioma: "pt-BR" };
    expect(consumidorSimulado("care", ok).aceito).toBe(true);
    for (const ruim of [{ ...ok, cpf: "123" }, { ...ok, saldo: 1 }, { ...ok, vinculos: [{ exame: "x" }] }, { ...ok, extra: 1 }, { ...ok, contrato: "care.v0" }, { ...ok, paxId: "52998224725" }])
      expect(consumidorSimulado("care", ruim as any).aceito).toBe(false);
    expect(consumidorSimulado("finance", { contrato: "finance.v1", paxId: "a".repeat(32) })).toEqual({ aceito: false, motivos: ["destino bloqueado"] });
    expect(validarPayload("invest", { contrato: "invest.v1", paxId: "a".repeat(32), banco: "x" })).toContain("chave proibida: banco");
  });
});

describe("PM-MED-02A: aceite só vale para o contrato vigente e visto; sem ressurreição", () => {
  const ins = (cli: number, ativo: boolean, versao: string, fin: string) => pool.query(`INSERT INTO pm_interop_escolhas (client_id,destino,ativo,versao_contrato,finalidade) VALUES ($1,'care',$2,$3,$4)`, [cli, ativo, versao, fin]);
  it("aceite antigo (care.v0 ou finalidade antiga) não conta: lista inativa e desatualizada; simulação 403", async () => {
    await pool.query(`DELETE FROM pm_interop_escolhas WHERE client_id=3`);
    await ins(3, true, "care.v0", (await import("../lib/pax-member/interop")).CONTRATOS.care.finalidade);
    let l = (await request(app).get(`${B}/interop`).set(H(3))).body.destinos[0]; expect(l).toMatchObject({ ativo: false, aceiteDesatualizado: true });
    expect((await request(app).get(`${B}/interop/care/simulacao`).set(H(3))).status).toBe(403);
    await pool.query(`DELETE FROM pm_interop_escolhas WHERE client_id=3`);
    await ins(3, true, "care.v1", "Finalidade antiga qualquer");
    l = (await request(app).get(`${B}/interop`).set(H(3))).body.destinos[0]; expect(l).toMatchObject({ ativo: false, aceiteDesatualizado: true });
    expect((await request(app).get(`${B}/interop/care/simulacao`).set(H(3))).status).toBe(403);
  });
  it("só o ÚLTIMO evento manda: revogou depois de aceitar = fechado, mesmo havendo aceite vigente antigo", async () => {
    const { CONTRATOS } = await import("../lib/pax-member/interop"); const c = CONTRATOS.care;
    await pool.query(`DELETE FROM pm_interop_escolhas WHERE client_id=3`);
    await ins(3, true, c.versao, c.finalidade); expect((await request(app).get(`${B}/interop`).set(H(3))).body.destinos[0].ativo).toBe(true);
    await ins(3, false, c.versao, c.finalidade); expect((await request(app).get(`${B}/interop`).set(H(3))).body.destinos[0]).toMatchObject({ ativo: false, aceiteDesatualizado: false });
    expect((await request(app).get(`${B}/interop/care/simulacao`).set(H(3))).status).toBe(403);
  });
  it("aba velha: PUT com versão/finalidade diferentes = 409; sem elas = 400; contrato mudado depois do aceite não ressuscita; revogar sempre funciona", async () => {
    const { CONTRATOS } = await import("../lib/pax-member/interop"); const c = CONTRATOS.care;
    await pool.query(`DELETE FROM pm_interop_escolhas WHERE client_id=3`);
    const put = (b: object) => request(app).put(`${B}/interop/care`).set(H(3)).send(b);
    expect((await put({ ativo: true, versaoContrato: "care.v0", finalidade: c.finalidade })).body.codigo).toBe("contrato_mudou");
    expect((await put({ ativo: true, versaoContrato: c.versao, finalidade: "texto velho" })).status).toBe(409);
    expect((await put({ ativo: true })).status).toBe(400);
    expect(Number((await pool.query(`SELECT count(*)::int n FROM pm_interop_escolhas WHERE client_id=3`)).rows[0].n)).toBe(0);   // recusa não grava
    expect((await put(await ON("care"))).status).toBe(200);
    // o contrato "muda": simulamos alterando a finalidade vigente em memória
    const orig = c.finalidade; (c as any).finalidade = orig + " (revisada)";
    try {
      expect((await request(app).get(`${B}/interop`).set(H(3))).body.destinos[0]).toMatchObject({ ativo: false, aceiteDesatualizado: true });
      expect((await request(app).get(`${B}/interop/care/simulacao`).set(H(3))).status).toBe(403);
      expect((await put({ ativo: true, versaoContrato: c.versao, finalidade: orig })).status).toBe(409);     // aba velha mostrando o texto antigo
      expect((await put({ ativo: false })).status).toBe(200);                                                  // revogar é sempre permitido
      expect((await put(await ON("care"))).status).toBe(200);                                                  // novo aceite, texto novo
    } finally { (c as any).finalidade = orig; }
    // voltou ao texto anterior: o aceite do texto novo não ressuscita o antigo
    expect((await request(app).get(`${B}/interop`).set(H(3))).body.destinos[0].ativo).toBe(false);
  });
  it("revogar é permitido inclusive para destino bloqueado", async () => {
    delete process.env.PM_INTEROP_FINANCE_ATIVA;
    expect((await request(app).put(`${B}/interop/finance`).set(H(3)).send({ ativo: false })).status).toBe(200);
  });
});

describe("PM-MED-02A: edição concorrente em duas abas não sobrescreve em silêncio", () => {
  it("preferências: aba velha recebe 409 e nada muda; sem versão = 428; primeira gravação simultânea também conflita", async () => {
    const g = async () => (await request(app).get(B).set(H(2))).body.preferencias;
    const p0 = await g(); expect(p0.versao).toBe(0);
    const a = await request(app).put(`${B}/preferencias-atendimento`).set(H(2)).send({ nomeUso: "Aba A", versao: p0.versao }); expect(a.status).toBe(200); expect(a.body.versao).toBe(1);
    const velha = await request(app).put(`${B}/preferencias-atendimento`).set(H(2)).send({ nomeUso: "Aba B velha", versao: p0.versao });
    expect(velha.status).toBe(409); expect(velha.body.codigo).toBe("conflito_edicao");
    expect((await g()).nomeUso).toBe("Aba A");
    expect((await request(app).put(`${B}/preferencias-atendimento`).set(H(2)).send({ nomeUso: "sem versão" })).status).toBe(428);
    const b = await request(app).put(`${B}/preferencias-atendimento`).set(H(2)).send({ nomeUso: "Aba B nova", versao: 1 }); expect(b.status).toBe(200); expect(b.body.versao).toBe(2);
    // duas primeiras gravações ao mesmo tempo (sem linha): só uma vence
    const [x, y] = await Promise.all([1, 2].map((n) => request(app).put(`${B}/preferencias-atendimento`).set(H(3)).send({ nomeUso: `P${n}`, versao: 0 })));
    expect([x.status, y.status].sort()).toEqual([200, 409]);
  });
  it("contatos: edição e remoção com versão vista; aba velha recebe 409 e o contato fica como está", async () => {
    const c = await request(app).post(`${B}/contatos`).set(H(2)).send({ tipo: "email", valor: "conc@exemplo.invalid" }); const id = c.body.id;
    const v = async () => (await request(app).get(B).set(H(2))).body.contatos.find((x: any) => x.id === id);
    const v1 = (await v()).versao;
    expect((await request(app).patch(`${B}/contatos/${id}`).set(H(2)).send({ valor: "conc2@exemplo.invalid" })).status).toBe(428);
    expect((await request(app).patch(`${B}/contatos/${id}`).set(H(2)).send({ valor: "conc2@exemplo.invalid", versao: v1 })).status).toBe(200);
    const velha = await request(app).patch(`${B}/contatos/${id}`).set(H(2)).send({ valor: "velha@exemplo.invalid", versao: v1 });
    expect(velha.status).toBe(409); expect(velha.body.codigo).toBe("conflito_edicao"); expect((await v()).valor).toBe("conc2@exemplo.invalid");
    expect((await request(app).delete(`${B}/contatos/${id}?versao=${v1}`).set(H(2))).status).toBe(409);
    expect(await v()).toBeTruthy();
    expect((await request(app).delete(`${B}/contatos/${id}?versao=${(await v()).versao}`).set(H(2))).status).toBe(200);
    expect(await v()).toBeUndefined();
  });
});
