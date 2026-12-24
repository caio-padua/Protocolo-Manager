/** PM-MED-01B — recusa explícita, versão do dado vista, chave de repetição presa ao pedido, data de calendário. PostgreSQL descartável, dados sintéticos. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../lib/clinical-access", () => ({ isPlatformOwner: vi.fn(async () => false) }));
vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (req: any, _r: any, n: any) => { req.collaborator = { professionalId: Number(req.headers["x-prof"] ?? 1) }; n(); } }));
vi.mock("../middleware/messageClinic.js", () => ({ requireMessageClinic: (req: any, _r: any, n: any) => { req.messageEmpresaId = Number(req.headers["x-emp"] ?? 2); n(); } }));
vi.mock("../lib/professional-empresas", () => ({ empresaIdsDoProfissional: async (p: number) => new Set(p === 1 ? [2] : p === 2 ? [3] : []) }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url; process.env.SESSION_SECRET = "x".repeat(32);
let app: express.Express; let pool: any; let tok: (id: number) => string;

beforeAll(async () => {
  const m = await import("@workspace/db"); pool = m.pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, ativa boolean default true, status text default 'ATIVO', tipo text default 'clinic')`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, cpf text, birth_date text, email text, phone text, pais text, address text, complemento text, empresa_id int, deleted_at timestamptz)`);
  await pool.query(`CREATE TABLE professionals (id serial primary key, active boolean default true, professional_type text default 'medico', locked_until timestamptz, empresa_id int)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Origem'),('Horizonte'),('Aurora')`);
  await pool.query(`INSERT INTO clients (name,cpf,birth_date,email,phone,empresa_id) SELECT 'Sintético '||g,'5299822472'||g,'1990-01-01','s'||g||'@exemplo.invalid','1190000000'||g,1 FROM generate_series(1,6) g`);
  await pool.query(`INSERT INTO professionals (active, professional_type) VALUES (true,'medico'),(true,'medico')`);
  await (await import("../lib/ensure-paxcare")).ensurePaxcareTables();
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
const medida = (id: number, campo: string, valor: number, unidade: string) => request(app).post(`${B}/medidas`).set(H(id)).send({ campo, valor, unidade, data: hoje });
const ler = (cli: number, emp = 2, prof = 1) => request(app).get(`/api/collaborator/pax-member/med/clientes/${cli}/medidas`).set("x-emp", String(emp)).set("x-prof", String(prof));
const vinculo = async (id: number, emp: number) => { await request(app).post("/api/area-paciente/paxcare/vinculos").set(H(id)).send({ empresaId: emp, compartilha: nenhum }); return (await request(app).get(`${B}/autorizacoes`).set(H(id))).body.vinculos.find((v: any) => v.empresaId === emp); };
const vers = async (id: number) => Object.fromEntries(Object.entries((await request(app).get(B).set(H(id))).body.medidas as Record<string, any[]>).map(([k, v]) => [k, v[0].versao]));
let n = 0;
const corpo = async (id: number, v: any, o: any = {}) => ({ empresaId: v.empresaId, finalidade: "med_acompanhamento_corporal", campos: ["altura", "peso"], validadeDias: 30, versaoVinculo: v.versao, chaveIdem: `b-${++n}-${id}-xxxxxxxx`, versoesDados: await vers(id), ...o });
const conceder = async (id: number, v: any, o: any = {}) => request(app).post(`${B}/autorizacoes`).set(H(id)).send(await corpo(id, v, o));
const contar = async (t: string, id: number) => Number((await pool.query(`SELECT count(*)::int n FROM ${t} WHERE client_id=${id}`)).rows[0].n);
const campos = (r: any) => r.body.itens.map((i: any) => i.campo).sort();

describe("1) recusa explícita encerra a autorização ativa na mesma transação", () => {
  it("peso aceito + altura recusada: a clínica deixa de ver altura; a outra clínica não muda; omissão não revoga", async () => {
    await medida(1, "altura", 170, "cm"); await medida(1, "peso", 70, "kg");
    const v2 = await vinculo(1, 2); const v3 = await vinculo(1, 3);
    await conceder(1, v2); await conceder(1, v3);
    expect(campos(await ler(1, 2, 1))).toEqual(["altura", "peso"]); expect(campos(await ler(1, 3, 2))).toEqual(["altura", "peso"]);
    // omissão: só peso, altura NÃO mencionada -> altura continua
    const om = await conceder(1, v2, { campos: ["peso"] }); expect(om.status).toBe(201);
    expect(campos(await ler(1, 2, 1))).toEqual(["altura", "peso"]);
    expect((await pool.query(`SELECT campos_recusados FROM pm_recibos WHERE codigo=$1`, [om.body.recibo])).rows[0].campos_recusados).toEqual([]);
    // recusa explícita de altura
    const rec = await conceder(1, v2, { campos: ["peso"], recusados: ["altura"] }); expect(rec.status).toBe(201); expect(rec.body.encerradas).toEqual(["altura"]);
    expect(campos(await ler(1, 2, 1))).toEqual(["peso"]);
    expect(campos(await ler(1, 3, 2))).toEqual(["altura", "peso"]);                     // outra clínica preservada
    const h = (await pool.query(`SELECT detalhe FROM pm_autorizacoes_hist WHERE client_id=1 AND empresa_id=2 AND evento='revogada'`)).rows.map((x: any) => x.detalhe.motivo);
    expect(h).toContain("recusa_explicita");
    const r = await request(app).get(B).set(H(1));
    expect(r.body.recusas.find((x: any) => x.empresaId === 2).campos).toEqual(["altura"]);
  });
  it("negar todos é permitido; pedido vazio é 400; campo autorizado e recusado ao mesmo tempo é 422", async () => {
    const v2 = (await request(app).get(`${B}/autorizacoes`).set(H(1))).body.vinculos.find((v: any) => v.empresaId === 2);
    expect((await conceder(1, v2, { campos: [], recusados: [] })).status).toBe(400);
    expect((await conceder(1, v2, { campos: ["peso"], recusados: ["peso"] })).status).toBe(422);
    const t = await conceder(1, v2, { campos: [], recusados: ["altura", "peso"] }); expect(t.status).toBe(201);
    expect((await ler(1, 2, 1)).body.itens).toEqual([]);
    expect(campos(await ler(1, 3, 2))).toEqual(["altura", "peso"]);
  });
});

describe("2) versão do dado visto: nunca troca por MAX", () => {
  it("aba A viu peso v1, aba B mediu v2: concessão com v1 dá 409 e NÃO grava; ausente também; versão correta grava", async () => {
    await medida(2, "peso", 70, "kg");
    const v = await vinculo(2, 2); const vistoA = await vers(2); expect(vistoA.peso).toBe(1);
    await medida(2, "peso", 71, "kg");                                         // aba B
    const antes = [await contar("pm_autorizacoes", 2), await contar("pm_recibos", 2)];
    const a = await conceder(2, v, { campos: ["peso"], versoesDados: { peso: 1 } }); expect(a.status).toBe(409); expect(a.body.codigo).toBe("versao_dado");
    const b = await conceder(2, v, { campos: ["peso"], versoesDados: {} }); expect(b.status).toBe(409);
    expect([await contar("pm_autorizacoes", 2), await contar("pm_recibos", 2)]).toEqual(antes);
    const c = await conceder(2, v, { campos: ["peso"], versoesDados: { peso: 2 } }); expect(c.status).toBe(201);
    expect(campos(await ler(2))).toEqual(["peso"]);
  });
  it("corrida medida x concessão: a autorização gravada sempre tem a versão que foi vista", async () => {
    await medida(3, "peso", 70, "kg"); const v = await vinculo(3, 2);
    const [m, c] = await Promise.all([medida(3, "peso", 72, "kg"), conceder(3, v, { campos: ["peso"], versoesDados: { peso: 1 } })]);
    expect(m.status).toBe(201);
    if (c.status === 201) expect((await pool.query(`SELECT versao_dado FROM pm_autorizacoes WHERE client_id=3 AND ativo`)).rows[0].versao_dado).toBe(1);
    else expect(c.status).toBe(409);
  });
});

describe("3) chave de repetição presa ao pedido", () => {
  it("mesma chave + clínica diferente = 409; repetição idêntica (mesmo com campos em outra ordem) = mesmo recibo sem reaplicar; concorrência = 1 recibo", async () => {
    await medida(4, "altura", 170, "cm"); await medida(4, "peso", 70, "kg");
    const v2 = await vinculo(4, 2); const v3 = await vinculo(4, 3);
    const base = await corpo(4, v2, { chaveIdem: "chave-fixa-0001" });
    const a = await request(app).post(`${B}/autorizacoes`).set(H(4)).send(base); expect(a.status).toBe(201);
    const outra = await request(app).post(`${B}/autorizacoes`).set(H(4)).send({ ...base, empresaId: 3, versaoVinculo: v3.versao });
    expect(outra.status).toBe(409); expect(outra.body.codigo).toBe("idempotencia_conflito");
    expect(await contar("pm_autorizacoes", 4)).toBe(2);
    const rep = await request(app).post(`${B}/autorizacoes`).set(H(4)).send({ ...base, campos: [...base.campos].reverse() });
    expect(rep.status).toBe(201); expect(rep.body.recibo).toBe(a.body.recibo); expect(rep.body.repetido).toBe(true);
    expect(await contar("pm_autorizacoes", 4)).toBe(2); expect(await contar("pm_autorizacoes_hist", 4)).toBe(2);
    expect((await request(app).post(`${B}/autorizacoes`).set(H(4)).send({ ...base, validadeDias: 31 })).status).toBe(409);
    const novo = await corpo(4, v3, { chaveIdem: "chave-fixa-0002" });
    const rs = await Promise.all(Array.from({ length: 6 }, () => request(app).post(`${B}/autorizacoes`).set(H(4)).send(novo)));
    expect(new Set(rs.map((r) => r.body.recibo)).size).toBe(1);
    expect((await pool.query(`SELECT count(*)::int n FROM pm_recibos WHERE client_id=4 AND chave_idem='chave-fixa-0002'`)).rows[0].n).toBe(1);
  });
});

describe("4) data de calendário", () => {
  it("2025-02-30 e 2025-13-01 = 400 controlado; 2024-02-29 (bissexto) aceita; 2025-02-29 recusada", async () => {
    const post = (data: string) => request(app).post(`${B}/medidas`).set(H(5)).send({ campo: "peso", valor: 70, unidade: "kg", data });
    for (const d of ["2025-02-30", "2025-13-01", "2025-02-29", "2025-04-31", "abc"]) { const r = await post(d); expect(r.status).toBe(400); expect(r.body.codigo).toBe("data"); }
    expect((await post("2024-02-29")).status).toBe(201);
    expect(await contar("pm_medidas", 5)).toBe(1);
  });
});

describe("contato principal não é marcado como verificado só por existir", () => {
  it("API devolve contatoPrincipalVerificado=false e contato extra verificado=false", async () => {
    await request(app).post(`${B}/contatos`).set(H(6)).send({ tipo: "email", valor: "extra6@exemplo.invalid" });
    const r = await request(app).get(B).set(H(6));
    expect(r.body.cadastro.contatoPrincipalVerificado).toBe(false); expect(r.body.contatos[0].verificado).toBe(false);
  });
});
