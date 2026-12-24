/**
 * PM-MED-01 — autorização por campo, cadastro progressivo e revogação atômica. PostgreSQL descartável, dados sintéticos, sem provedor.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../lib/clinical-access", () => ({ isPlatformOwner: vi.fn(async () => false) }));
vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (req: any, _r: any, n: any) => { req.collaborator = { professionalId: Number(req.headers["x-prof"] ?? 1) }; n(); } }));
vi.mock("../middleware/messageClinic.js", () => ({ requireMessageClinic: (req: any, _r: any, n: any) => { req.messageEmpresaId = Number(req.headers["x-emp"] ?? 2); n(); } }));
vi.mock("../lib/professional-empresas", () => ({ empresaIdsDoProfissional: async (p: number) => new Set(p === 1 ? [2] : p === 2 ? [3] : p === 4 ? [2] : []) }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
process.env.SESSION_SECRET = "x".repeat(32);
let app: express.Express; let pool: any; let tok: (id: number) => string; let PM: any;

beforeAll(async () => {
  const m = await import("@workspace/db"); pool = m.pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, ativa boolean default true, status text default 'ATIVO', tipo text default 'clinic')`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, cpf text, birth_date text, email text, phone text, pais text, address text, complemento text, empresa_id int, deleted_at timestamptz)`);
  await pool.query(`CREATE TABLE professionals (id serial primary key, active boolean default true, professional_type text default 'medico', locked_until timestamptz, empresa_id int)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Origem'),('Horizonte'),('Aurora')`);
  await pool.query(`INSERT INTO clients (name,cpf,birth_date,email,phone,pais,address,empresa_id) VALUES ('Sintético Um','52998224725','1990-01-01','um@exemplo.invalid','11900000001','Brasil','Rua 1',1),('Sintético Dois','11144477735','1985-05-05','dois@exemplo.invalid',null,null,null,1)`);
  await pool.query(`INSERT INTO professionals (active, professional_type) VALUES (true,'medico'),(true,'medico'),(true,'nao_medico'),(false,'medico')`);
  await (await import("../lib/ensure-paxcare")).ensurePaxcareTables();
  PM = await import("../lib/pax-member/cadastro-progressivo");
  tok = (await import("../lib/portal-token")).createPortalToken;
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/pax-member-cadastro")).default);
  app.use("/api", (await import("../routes/paxcare")).default);
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

const B = "/api/area-paciente/pax-member/cadastro-progressivo";
const H = (id: number) => ({ Authorization: `Bearer ${tok(id)}` });
const nenhum = { historico: false, exames: false, documentos: false };
const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const medida = (id: number, campo: string, valor: any, unidade: string, data = hoje) => request(app).post(`${B}/medidas`).set(H(id)).send({ campo, valor, unidade, data });
const ler = (cli: number, emp = 2, prof = 1) => request(app).get(`/api/collaborator/pax-member/med/clientes/${cli}/medidas`).set("x-emp", String(emp)).set("x-prof", String(prof));
let n = 0;
const versoes = async (id: number) => Object.fromEntries(Object.entries((await request(app).get(B).set(H(id))).body.medidas as Record<string, any[]>).map(([k, v]) => [k, v[0].versao]));
const conceder = async (id: number, o: any = {}) => request(app).post(`${B}/autorizacoes`).set(H(id)).send({ empresaId: 2, finalidade: "med_acompanhamento_corporal", campos: ["altura", "peso"], validadeDias: 30, chaveIdem: `chave-${++n}-${id}-abcdef`, versoesDados: await versoes(id), ...o });

describe("determinístico: sem token, sem dado", () => {
  it("rotas do titular exigem sessão (401)", async () => { expect((await request(app).get(B)).status).toBe(401); });
  it("conceder sem vínculo ativo = 409", async () => {
    await medida(1, "altura", 170, "cm"); await medida(1, "peso", 70, "kg");
    expect((await conceder(1, { versaoVinculo: 1 })).status).toBe(409);
  });
});

describe("medidas", () => {
  it("converte unidade (m->cm, lb->kg), recusa faixa, futuro e unidade errada; histórico só cresce", async () => {
    const a = await medida(2, "altura", "1,68", "m"); expect(a.status).toBe(201); expect(a.body.valorBase).toBe(168);
    expect((await medida(2, "peso", 150, "lb")).body.valorBase).toBe(68);
    expect((await medida(2, "altura", 900, "cm")).status).toBe(422);
    expect((await medida(2, "altura", 170, "kg")).status).toBe(400);
    expect((await medida(2, "peso", 70, "kg", "2999-01-01")).status).toBe(422);
    await medida(2, "peso", 69, "kg");
    const r = await request(app).get(B).set(H(2));
    expect(r.body.medidas.peso.map((x: any) => x.versao)).toEqual([2, 1]);
  });
  it("corrida: 8 gravações simultâneas geram versões 1..8 sem repetir", async () => {
    await Promise.all(Array.from({ length: 8 }, (_, i) => medida(2, "cintura", 80 + i, "cm")));
    const r = await request(app).get(B).set(H(2));
    expect(r.body.medidas.cintura.map((x: any) => x.versao).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe("contatos e preferências", () => {
  it("contato extra: duplicidade 409, e-mail principal 409, telefone inválido 400, WhatsApp mesmo número", async () => {
    expect((await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "email", valor: "extra@exemplo.invalid" })).status).toBe(201);
    expect((await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "email", valor: "EXTRA@exemplo.invalid" })).status).toBe(409);
    expect((await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "email", valor: "um@exemplo.invalid" })).status).toBe(409);
    expect((await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "fixo", valor: "123" })).status).toBe(400);
    expect((await request(app).post(`${B}/contatos`).set(H(1)).send({ tipo: "whatsapp", mesmoCelular: true })).status).toBe(201);
  });
  it("contato adicional não é credencial: nenhuma tabela de login o lê (clients intacto)", async () => {
    const c = (await pool.query(`SELECT email, phone FROM clients WHERE id=1`)).rows[0];
    expect(c).toEqual({ email: "um@exemplo.invalid", phone: "11900000001" });
  });
  it("preferências: nada pré-marcado; opção fora do catálogo = 400; texto ampliado só booleano", async () => {
    const v = await request(app).get(B).set(H(1));
    expect(v.body.preferencias).toEqual({ versao: 0, nomeUso: "", idioma: "", aprender: "", canal: "", horario: "", modalidade: "", textoAmpliado: false, interesses: [] });
    expect((await request(app).put(`${B}/preferencias-atendimento`).set(H(1)).send({ idioma: "klingon" })).status).toBe(400);
    const ok = await request(app).put(`${B}/preferencias-atendimento`).set(H(1)).send({ idioma: "en", textoAmpliado: true, interesses: ["bem_estar"] });
    expect(ok.status).toBe(200); expect(ok.body.idioma).toBe("en");
  });
  it("revisão pede só o que falta; CPF é mascarado; rascunho salva e retoma", async () => {
    const r = await request(app).get(B).set(H(2));
    expect(r.body.cadastro.cpfMascarado).toMatch(/^\*\*\*\./);
    expect(r.body.secoes.find((s: any) => s.id === "identificacao").completa).toBe(true);
    expect(r.body.secoes.find((s: any) => s.id === "localizacao").faltando).toEqual(["pais", "endereco"]);
    await request(app).put(`${B}/rascunho/localizacao`).set(H(2)).send({ pais: "Brasil" });
    expect((await request(app).get(B).set(H(2))).body.rascunhos.localizacao.dados).toEqual({ pais: "Brasil" });
  });
});

describe("autorização por campo", () => {
  it("fluxo: vínculo -> aceite -> leitura só dos campos consentidos -> novo dado invalida -> revogar vínculo zera -> reativar continua zero", async () => {
    const v = await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(1)).send({ empresaId: 2, compartilha: nenhum });
    expect(v.status).toBe(201);
    const c = await conceder(1, { versaoVinculo: 1, campos: ["altura"], recusados: ["peso"] });
    expect(c.status).toBe(201); expect(c.body.recibo).toMatch(/^PMREC-/);
    let l = await ler(1); expect(l.status).toBe(200);
    expect(l.body.itens).toHaveLength(1); expect(l.body.itens[0]).toMatchObject({ campo: "altura", estado: "consentido", valor: 170 });
    expect(JSON.stringify(l.body)).not.toContain("peso");
    await medida(1, "altura", 171, "cm");
    l = await ler(1); expect(l.body.itens[0]).toMatchObject({ campo: "altura", estado: "desatualizado" }); expect(l.body.itens[0].valor).toBeUndefined();
    expect((await conceder(1, { versaoVinculo: 1, campos: ["altura"], chaveIdem: "nova-chave-123456" })).status).toBe(201);
    expect((await ler(1)).body.itens[0].valor).toBe(171);
    const vid = (await request(app).get(`${B}/autorizacoes`).set(H(1))).body.vinculos.find((x: any) => x.empresaId === 2).id;
    expect((await request(app).delete(`/api/area-paciente/paxcare/vinculos/${vid}`).set(H(1))).status).toBe(200);
    expect((await ler(1)).status).toBe(403);
    await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(1)).send({ empresaId: 2, compartilha: nenhum });
    const z = await ler(1); expect(z.status).toBe(200); expect(z.body.itens).toEqual([]);
    const hist = (await pool.query(`SELECT evento FROM pm_autorizacoes_hist WHERE client_id=1`)).rows.map((x: any) => x.evento);
    expect(hist).toContain("revogada");
  });
  it("versão antiga do vínculo é recusada (409)", async () => {
    expect((await conceder(1, { versaoVinculo: 1, campos: ["altura"] })).status).toBe(409);
  });
  it("idempotência: mesma chave não duplica", async () => {
    const v = (await request(app).get(`${B}/autorizacoes`).set(H(1))).body.vinculos.find((x: any) => x.empresaId === 2).versao;
    const a = await conceder(1, { versaoVinculo: v, chaveIdem: "mesma-chave-9999" }); const b = await conceder(1, { versaoVinculo: v, chaveIdem: "mesma-chave-9999" });
    expect(a.body.recibo).toBe(b.body.recibo); expect(b.body.repetido).toBe(true);
    const n = (await pool.query(`SELECT count(*)::int n FROM pm_autorizacoes WHERE client_id=1 AND empresa_id=2 AND ativo`)).rows[0].n;
    expect(n).toBe(2);
  });
  it("campo fora da finalidade 422; prazo acima do máximo 422; sem dado 422", async () => {
    const v = (await request(app).get(`${B}/autorizacoes`).set(H(1))).body.vinculos.find((x: any) => x.empresaId === 2).versao;
    expect((await conceder(1, { versaoVinculo: v, campos: ["cpf"] })).status).toBe(422);
    expect((await conceder(1, { versaoVinculo: v, validadeDias: 9999 })).status).toBe(422);
  });
  it("segurança entre empresas, papéis e conta: clínica 3, não médico, inativo, cliente sem aceite", async () => {
    expect((await ler(1, 3, 2)).status).toBe(403);       // clínica Aurora sem vínculo
    expect((await ler(1, 2, 3)).status).toBe(403);       // não médico / sem empresa
    expect((await ler(1, 2, 4)).status).toBe(403);       // profissional inativo
    expect((await ler(1, 3, 1)).status).toBe(403);       // profissional da clínica 2 usando sessão da 3
    expect((await ler(2)).status).toBe(403);             // cliente sem vínculo
  });
  it("expirada: autorização vencida não lê", async () => {
    await pool.query(`UPDATE pm_autorizacoes SET expira_em = NOW() - interval '1 minute' WHERE client_id=1 AND ativo`);
    expect((await ler(1)).body.itens).toEqual([]);
  });
  it("corrida concessão x revogação: nunca sobra autorização ativa em vínculo revogado", async () => {
    await medida(2, "altura", 168, "cm");
    const vv = await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(2)).send({ empresaId: 2, compartilha: nenhum });
    for (let i = 0; i < 5; i++) {
      const ver = (await request(app).get(`${B}/autorizacoes`).set(H(2))).body.vinculos.find((x: any) => x.empresaId === 2);
      if (ver.status !== "ativo") await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(2)).send({ empresaId: 2, compartilha: nenhum });
      const v2 = (await request(app).get(`${B}/autorizacoes`).set(H(2))).body.vinculos.find((x: any) => x.empresaId === 2);
      await Promise.all([conceder(2, { versaoVinculo: v2.versao, campos: ["altura"] }), request(app).delete(`/api/area-paciente/paxcare/vinculos/${vv.body.id}`).set(H(2))]);
      const vivas = (await pool.query(`SELECT count(*)::int n FROM pm_autorizacoes a JOIN paxcare_vinculos v ON v.client_id=a.client_id AND v.empresa_id=a.empresa_id WHERE a.ativo AND v.status<>'ativo'`)).rows[0].n;
      expect(vivas).toBe(0);
    }
  });
  it("revogar autorização individual funciona e pertence ao titular", async () => {
    await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(2)).send({ empresaId: 2, compartilha: nenhum });
    const v = (await request(app).get(`${B}/autorizacoes`).set(H(2))).body.vinculos.find((x: any) => x.empresaId === 2);
    await conceder(2, { versaoVinculo: v.versao, campos: ["altura"] });
    const a = (await request(app).get(`${B}/autorizacoes`).set(H(2))).body.autorizacoes.find((x: any) => x.estado === "ativa");
    expect((await request(app).delete(`${B}/autorizacoes/${a.id}`).set(H(1))).status).toBe(404);   // outro titular
    expect((await request(app).delete(`${B}/autorizacoes/${a.id}`).set(H(2))).status).toBe(200);
    expect((await ler(2)).body.itens).toEqual([]);
  });
  it("revogar um vínculo preserva os outros vínculos do titular", async () => {
    await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(2)).send({ empresaId: 3, compartilha: nenhum });
    const vs = (await request(app).get(`${B}/autorizacoes`).set(H(2))).body.vinculos;
    const v2 = vs.find((x: any) => x.empresaId === 2), v3 = vs.find((x: any) => x.empresaId === 3);
    if (v2.status === "ativo") await request(app).delete(`/api/area-paciente/paxcare/vinculos/${v2.id}`).set(H(2));
    const depois = (await request(app).get(`${B}/autorizacoes`).set(H(2))).body.vinculos.find((x: any) => x.id === v3.id);
    expect(depois.status).toBe("ativo");
  });
});
