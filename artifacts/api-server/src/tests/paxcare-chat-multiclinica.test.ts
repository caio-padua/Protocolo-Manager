/**
 * PaxCare chat multi-clínica: UMA conta global conversa separadamente com várias clínicas vinculadas.
 * Rotas autenticadas reais (token do portal, vínculo no servidor), PostgreSQL descartável, dados sintéticos.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { createHmac } from "node:crypto";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: any, _res: any, next: any) => { req.collaborator = { professionalId: 7 }; next(); },
}));
// A clínica da equipe vem da "sessão" simulada; body/query/URL jamais entram aqui.
vi.mock("../middleware/messageClinic.js", () => ({
  requireMessageClinic: (req: any, _r: any, n: any) => { req.messageEmpresaId = Number(req.headers["x-sessao-empresa"] ?? 1); n(); },
}));
vi.mock("../lib/objectStorage.js", () => ({ ObjectStorageService: class { async savePrivateObject() { return ""; } async readPrivateObject() { return Buffer.from(""); } } }));
vi.mock("../lib/google-gmail", () => ({ sendGmailMessage: async () => ({ success: true }) }));
vi.mock("../lib/mensageria-credito", () => ({ registrarEvento: async () => ({ ok: true }), podeAtenderAutomatico: async () => ({ pode: true }) }));
const acao = (codigo: string, rotulo: string, tipoAcao: string, parametros: any = {}) => ({ id: 1, codigo, rotulo, tipoAcao, parametros, aliases: [], ordem: 1, ativo: true, escopo: "global", escopoRef: "" });
vi.mock("../lib/atendimento-acoes", async () => {
  const real = await vi.importActual<typeof import("../lib/atendimento-acoes")>("../lib/atendimento-acoes");
  return { ...real, menuDaClinica: async (empresaId: number) => ({ segmento: "x", segmentos: ["x"], acoes: empresaId === 1
    ? [acao("horario_a", "Horário A", "texto", { texto: "Atendemos A de segunda a sexta." }), acao("equipe", "Falar com a equipe", "humano")]
    : [acao("horario_b", "Horário B", "texto", { texto: "Atendemos B aos sábados." })] }) };
});
vi.mock("../lib/atendimento-catalogo-documental", async () => {
  const real = await vi.importActual<typeof import("../lib/atendimento-catalogo-documental")>("../lib/atendimento-catalogo-documental");
  return { ...real, listarCatalogo: async () => [] };
});

const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
const SEGREDO = "s".repeat(32);
process.env.SESSION_SECRET = SEGREDO;
let app: express.Express; let pool: any; let tok: (id: number, o?: { preview?: boolean }) => string;
let chat: typeof import("../lib/paxcare-chat");

const H = (id: number) => ({ Authorization: `Bearer ${tok(id)}` });
const equipe = (empresa: number) => ({ "x-sessao-empresa": String(empresa) });
let contaAna = 0; let vincB = 0;

beforeAll(async () => {
  const db = await import("@workspace/db");
  pool = db.pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text, ativa boolean default true, status text default 'ATIVO', tipo text default 'clinic', cidade text, estado text, endereco text, bairro text, cep text)`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, email text, empresa_id int, location_id int, status text default 'active', deleted_at timestamptz)`);
  await pool.query(`CREATE TABLE app_settings (key text primary key, value text)`);
  await pool.query(`CREATE TABLE orientacoes_aprovadas (id serial primary key, empresa_id int, tema text, perguntas_exemplo text, resposta text, status text)`);
  await pool.query(`CREATE TABLE sessions (empresa_id int, client_id int, status text, agenda_archived bool default false, scheduled_date text, scheduled_time text)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Clinica A'),('Clinica B'),('Clinica C')`);
  await pool.query(`INSERT INTO clients (name,email,empresa_id,location_id) VALUES
    ('Paciente Ana','ana@exemplo.test',1,10),('Ana cadastro B','ana.b@exemplo.test',2,20),('Outro Paciente','outro@exemplo.test',1,10),('Paciente B2',NULL,2,20)`);
  await (await import("../lib/ensure-paxcare")).ensurePaxcareTables();
  // Mensagem legada (antes da conta global): conta_id nulo, clínica de origem.
  chat = await import("../lib/paxcare-chat");
  await chat.garantirChat();
  await pool.query(`INSERT INTO paxcare_chat_mensagens (empresa_id,cliente_id,autor,texto) VALUES (1,1,'cliente','mensagem legada da Ana')`);
  tok = (await import("../lib/portal-token")).createPortalToken;
  app = express(); app.use(express.json());
  app.use((req: any, _r, n) => { req.log = { error() {}, warn() {}, info() {} }; n(); });
  app.use("/api", (await import("../routes/paxcare")).default);
  app.use("/api", (await import("../routes/area-paciente-conversa")).default);
  app.use("/api", (await import("../routes/central-atendimento")).default);
}, 120_000);
afterAll(async () => {
  try { await pool?.end(); } catch { /* */ }
  try { await (await import("@workspace/db")).pool.end(); } catch { /* segundo pool, criado pelo reinício de módulos */ }
  pg.parar();
});

const vincular = (id: number, empresaId: number) => request(app).post("/api/area-paciente/paxcare/vinculos").set(H(id))
  .send({ empresaId, compartilha: { historico: false, exames: false, documentos: false } });

describe("migração e compatibilidade", () => {
  it("mensagem legada da clínica de origem continua visível, sem perda, e ganha conta global", async () => {
    vi.resetModules();
    const novo = await import("../lib/paxcare-chat"); // nova inicialização roda o preenchimento das mensagens antigas
    const r = await novo.abrirConversa(1);
    expect(r.mensagens.map((m) => m.texto)).toContain("mensagem legada da Ana");
    const l = await pool.query(`SELECT conta_id FROM paxcare_chat_mensagens WHERE texto='mensagem legada da Ana'`);
    expect(l.rows[0].conta_id).not.toBeNull();
    contaAna = Number(l.rows[0].conta_id);
  });
  it("tela anterior (sem empresaId) abre a clínica de origem e envia", async () => {
    const g = await request(app).get("/api/area-paciente/conversa").set(H(1));
    expect(g.status).toBe(200);
    expect(g.body.clinica.empresaId).toBe(1);
    expect(g.body.menu.map((o: any) => o.codigo)).toEqual(["horario_a", "equipe"]);
    expect(g.body.aviso).toMatch(/compartilhado automaticamente/);
    const p = await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ acaoCodigo: "horario_a" });
    expect(p.status).toBe(201);
    expect(p.body.mensagens[1].texto).toBe("Atendemos A de segunda a sexta.");
  });
});

describe("vínculo e autorização no servidor", () => {
  it("sem vínculo com B: abrir, enviar e clínica inventada são recusados", async () => {
    const g = await request(app).get("/api/area-paciente/conversa?empresaId=2").set(H(1));
    expect(g.status).toBe(403); expect(g.body.codigo).toBe("sem_vinculo");
    expect((await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ empresaId: 2, texto: "oi B" })).status).toBe(403);
    expect((await request(app).get("/api/area-paciente/conversa?empresaId=999").set(H(1))).status).toBe(403);
    expect((await request(app).get("/api/area-paciente/conversa?empresaId=abc").set(H(1))).status).toBe(400);
    expect((await pool.query(`SELECT 1 FROM paxcare_chat_mensagens WHERE empresa_id=2`)).rows.length).toBe(0);
  });
  it("login expirado, token adulterado e prévia do administrador", async () => {
    const exp = Date.now() - 1000;
    const payload = `1:${exp}`;
    const sig = createHmac("sha256", SEGREDO).update(payload).digest("hex");
    const expirado = Buffer.from(`${payload}:${sig}`).toString("base64url");
    expect((await request(app).get("/api/area-paciente/conversa").set({ Authorization: `Bearer ${expirado}` })).status).toBe(401);
    expect((await request(app).get("/api/area-paciente/conversa/clinicas").set({ Authorization: "Bearer lixo" })).status).toBe(401);
    expect((await request(app).get("/api/area-paciente/conversa")).status).toBe(401);
    const prev = { Authorization: `Bearer ${tok(1, { preview: true })}` };
    expect((await request(app).post("/api/area-paciente/conversa").set(prev).send({ texto: "oi" })).status).toBe(401);
    expect((await request(app).get("/api/area-paciente/conversa").set(prev)).status).toBe(200);
  });
  it("com vínculo ativo, o seletor lista as duas clínicas e cada uma tem menu e histórico próprios", async () => {
    const v = await vincular(1, 2); expect(v.status).toBe(201); vincB = v.body.id;
    const l = await request(app).get("/api/area-paciente/conversa/clinicas").set(H(1));
    expect(l.body.padraoEmpresaId).toBe(1);
    expect(l.body.clinicas.map((c: any) => [c.empresaId, c.estado, c.origem])).toEqual([[1, "ativo", true], [2, "ativo", false]]);
    const b = await request(app).get("/api/area-paciente/conversa?empresaId=2").set(H(1));
    expect(b.status).toBe(200);
    expect(b.body.clinica.nome).toBe("Clinica B");
    expect(b.body.menu.map((o: any) => o.codigo)).toEqual(["horario_b"]);
    expect(b.body.mensagens).toEqual([]);
  });
});

describe("conversa bidirecional isolada A/B", () => {
  it("paciente escreve para A e para B; equipes respondem cada uma na própria thread", async () => {
    expect((await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ empresaId: 1, texto: "pergunta para A sem resposta pronta" })).status).toBe(201);
    const pb = await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ empresaId: 2, texto: "pergunta para B sem resposta pronta" });
    expect(pb.status).toBe(201);
    expect(pb.body.mensagens[1].encaminhada).toBe(true);

    const pa = await request(app).get("/api/area-paciente/conversa/clinicas").set(H(1)); void pa;
    const pendA = (await request(app).get("/api/central-atendimento/conversa-paxcare").set(equipe(1))).body.itens;
    const pendB = (await request(app).get("/api/central-atendimento/conversa-paxcare").set(equipe(2))).body.itens;
    expect(pendA).toHaveLength(1); expect(pendB).toHaveLength(1);
    expect(pendA[0].contaId).toBe(contaAna); expect(pendB[0].contaId).toBe(contaAna);
    expect(pendA[0].clienteId).toBe(1);
    expect(pendB[0].clienteId).toBeNull(); // B ainda sem cadastro local: nenhum prontuário copiado
    expect(pendB[0].clienteNome).toBe("Paciente Ana");

    expect((await request(app).post(`/api/central-atendimento/conversa-paxcare/conta/${contaAna}/responder`).set(equipe(1)).send({ texto: "Resposta humana de A" })).status).toBe(201);
    expect((await request(app).post(`/api/central-atendimento/conversa-paxcare/conta/${contaAna}/responder`).set(equipe(2)).send({ texto: "Resposta humana de B" })).status).toBe(201);

    const lerA = (await request(app).get("/api/area-paciente/conversa?empresaId=1").set(H(1))).body.mensagens.map((m: any) => m.texto);
    const lerB = (await request(app).get("/api/area-paciente/conversa?empresaId=2").set(H(1))).body.mensagens.map((m: any) => m.texto);
    expect(lerA).toContain("Resposta humana de A"); expect(lerA).not.toContain("Resposta humana de B"); expect(lerA).not.toContain("pergunta para B sem resposta pronta");
    expect(lerB).toContain("Resposta humana de B"); expect(lerB).not.toContain("Resposta humana de A"); expect(lerB).not.toContain("pergunta para A sem resposta pronta");
    expect(lerB).not.toContain("mensagem legada da Ana");

    // A equipe de B enxerga apenas a thread de B pelas duas formas de rota.
    const eqB = (await request(app).get(`/api/central-atendimento/conversa-paxcare/conta/${contaAna}`).set(equipe(2))).body.mensagens.map((m: any) => m.texto);
    expect(eqB.every((t: string) => !/\bA\b|legada/.test(t) || t === "Atendemos B aos sábados.")).toBe(true);
    expect(eqB).toContain("pergunta para B sem resposta pronta");
  });
  it("duas clínicas com cadastros locais diferentes da mesma conta: cada uma na sua thread", async () => {
    await chat.associarCadastroLocal(contaAna, 2, 2); // cadastro local 'Ana cadastro B', verificado no servidor
    const pend = (await request(app).get("/api/central-atendimento/conversa-paxcare").set(equipe(2))).body.itens;
    expect(pend.length).toBeGreaterThanOrEqual(0);
    const ler = (await request(app).get(`/api/central-atendimento/conversa-paxcare/2`).set(equipe(2))).body.mensagens.map((m: any) => m.texto);
    expect(ler).toContain("pergunta para B sem resposta pronta");
    // O cadastro local de B não abre a thread de A, e vice-versa.
    expect((await request(app).get(`/api/central-atendimento/conversa-paxcare/2`).set(equipe(1))).body.mensagens).toEqual([]);
    expect((await request(app).get(`/api/central-atendimento/conversa-paxcare/1`).set(equipe(2))).body.mensagens).toEqual([]);
    const novaB = await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ empresaId: 2, texto: "outra para B depois do cadastro local" });
    expect(novaB.status).toBe(201);
    const linhaB = await pool.query(`SELECT cliente_id FROM paxcare_chat_mensagens WHERE texto='outra para B depois do cadastro local'`);
    expect(Number(linhaB.rows[0].cliente_id)).toBe(2);
    // Login pelo cadastro local de B leva à MESMA conta global.
    const viaLocal = await request(app).get("/api/area-paciente/conversa?empresaId=1").set(H(2));
    expect(viaLocal.status).toBe(200);
    expect(viaLocal.body.mensagens.map((m: any) => m.texto)).toContain("Resposta humana de A");
  });
  it("associação só com cadastro da própria clínica e sem conflito", async () => {
    await expect(chat.associarCadastroLocal(contaAna, 2, 3)).rejects.toThrow(/cliente_de_outra_clinica/); // cliente 3 é da clínica A
    await expect(chat.associarCadastroLocal(contaAna, 2, 4)).rejects.toThrow(/associacao_conflitante/); // B já tem cadastro local desta conta
  });
});

describe("IDOR e acesso cruzado", () => {
  it("equipe de clínica sem vínculo, ID inventado, body/query de empresa e outro paciente", async () => {
    const base = `/api/central-atendimento/conversa-paxcare/conta/${contaAna}`;
    expect((await request(app).get(base).set(equipe(3))).status).toBe(404);
    expect((await request(app).get(`${base}?empresaId=1`).set(equipe(3))).status).toBe(404);
    const r = await request(app).post(`${base}/responder`).set(equipe(3)).send({ texto: "intruso", empresaId: 1, empresa_id: 1 });
    expect(r.status).toBe(404);
    expect((await request(app).get(`/api/central-atendimento/conversa-paxcare/conta/99999`).set(equipe(1))).status).toBe(404);
    expect((await request(app).get(`/api/central-atendimento/conversa-paxcare/conta/abc`).set(equipe(1))).status).toBe(400);
    expect((await pool.query(`SELECT 1 FROM paxcare_chat_mensagens WHERE texto='intruso'`)).rows.length).toBe(0);
    expect((await request(app).get(`/api/central-atendimento/conversa-paxcare/777`).set(equipe(1))).body.mensagens).toEqual([]);
    expect((await request(app).post(`/api/central-atendimento/conversa-paxcare/4/responder`).set(equipe(1)).send({ texto: "x" })).status).toBe(400);
    expect((await request(app).get("/api/central-atendimento/conversa-paxcare").set(equipe(3))).body.itens).toEqual([]);
  });
  it("outro paciente não alcança a clínica B nem as mensagens da Ana", async () => {
    const g = await request(app).get("/api/area-paciente/conversa?empresaId=2").set(H(3));
    expect(g.status).toBe(403);
    const ok = await request(app).get("/api/area-paciente/conversa").set(H(3));
    expect(ok.status).toBe(200);
    expect(ok.body.mensagens.map((m: any) => m.texto).join("|")).not.toMatch(/Ana|pergunta para|Resposta humana/);
    const dup = await request(app).post("/api/area-paciente/conversa").set(H(3)).send({ empresaId: 2, texto: "oi", chave: "chave-da-ana-123" });
    expect(dup.status).toBe(403);
  });
});

describe("mudanças rápidas, concorrência e deduplicação", () => {
  it("20 trocas simultâneas A/B nunca misturam as threads", async () => {
    const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => request(app).get(`/api/area-paciente/conversa?empresaId=${i % 2 ? 2 : 1}`).set(H(1))));
    rs.forEach((r, i) => {
      expect(r.status).toBe(200);
      expect(r.body.clinica.empresaId).toBe(i % 2 ? 2 : 1);
      const txt = r.body.mensagens.map((m: any) => m.texto).join("|");
      expect(txt.includes("Resposta humana de B")).toBe(i % 2 === 1);
      expect(txt.includes("Resposta humana de A")).toBe(i % 2 === 0);
    });
  });
  it("mesmo envio repetido ao mesmo tempo grava uma só mensagem e uma só resposta", async () => {
    const corpo = { empresaId: 2, acaoCodigo: "horario_b", chave: "envio-unico-0001" };
    const rs = await Promise.all(Array.from({ length: 6 }, () => request(app).post("/api/area-paciente/conversa").set(H(1)).send(corpo)));
    expect(rs.every((r) => [200, 201].includes(r.status))).toBe(true);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    const c = await pool.query(`SELECT autor, COUNT(*)::int n FROM paxcare_chat_mensagens WHERE empresa_id=2 AND conta_id=$1 AND acao_codigo='horario_b' AND criado_em>NOW()-interval '1 minute' GROUP BY autor`, [contaAna]);
    const por = Object.fromEntries(c.rows.map((x: any) => [x.autor, x.n]));
    expect(por.cliente).toBe(1); expect(por.sistema).toBe(1);
    expect((await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ empresaId: 2, texto: "x", chave: "curta" })).status).toBe(400);
  });
  it("a mesma chave em outra clínica não é duplicata", async () => {
    const a = await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ empresaId: 1, acaoCodigo: "horario_a", chave: "envio-unico-0001" });
    expect(a.status).toBe(201);
  });
});

describe("revogação", () => {
  it("revogar o vínculo bloqueia paciente e equipe de B na hora, sem apagar histórico; A segue normal", async () => {
    const antes = Number((await pool.query(`SELECT COUNT(*)::int n FROM paxcare_chat_mensagens WHERE empresa_id=2 AND conta_id=$1`, [contaAna])).rows[0].n);
    expect(antes).toBeGreaterThan(0);
    expect((await request(app).delete(`/api/area-paciente/paxcare/vinculos/${vincB}`).set(H(1))).status).toBe(200);

    const g = await request(app).get("/api/area-paciente/conversa?empresaId=2").set(H(1));
    expect(g.status).toBe(403); expect(g.body.codigo).toBe("vinculo_revogado"); expect(g.body.error).toMatch(/revogou/);
    expect((await request(app).post("/api/area-paciente/conversa").set(H(1)).send({ empresaId: 2, texto: "depois de revogar" })).status).toBe(403);
    const l = (await request(app).get("/api/area-paciente/conversa/clinicas").set(H(1))).body.clinicas;
    expect(l.find((c: any) => c.empresaId === 2).estado).toBe("revogado");
    expect((await request(app).get(`/api/central-atendimento/conversa-paxcare/conta/${contaAna}`).set(equipe(2))).status).toBe(404);
    expect((await request(app).post(`/api/central-atendimento/conversa-paxcare/conta/${contaAna}/responder`).set(equipe(2)).send({ texto: "tarde demais" })).status).toBe(404);
    expect((await request(app).get(`/api/central-atendimento/conversa-paxcare/2`).set(equipe(2))).status).toBe(404);
    expect((await request(app).get("/api/central-atendimento/conversa-paxcare").set(equipe(2))).body.itens).toEqual([]);
    expect((await request(app).get("/api/area-paciente/conversa?empresaId=1").set(H(1))).status).toBe(200);

    const depois = Number((await pool.query(`SELECT COUNT(*)::int n FROM paxcare_chat_mensagens WHERE empresa_id=2 AND conta_id=$1`, [contaAna])).rows[0].n);
    expect(depois).toBe(antes); // registros retidos
    expect((await pool.query(`SELECT 1 FROM paxcare_chat_mensagens WHERE texto IN ('depois de revogar','tarde demais')`)).rows.length).toBe(0);
  });
  it("revogar a clínica de origem também bloqueia a thread de origem; revincular devolve o histórico", async () => {
    const v = await vincular(1, 1); expect(v.status).toBe(201);
    expect((await request(app).delete(`/api/area-paciente/paxcare/vinculos/${v.body.id}`).set(H(1))).status).toBe(200);
    expect((await request(app).get("/api/area-paciente/conversa").set(H(1))).status).toBe(403);
    expect((await vincular(1, 1)).status).toBe(201);
    const r = await request(app).get("/api/area-paciente/conversa").set(H(1));
    expect(r.status).toBe(200);
    expect(r.body.mensagens.map((m: any) => m.texto)).toContain("mensagem legada da Ana");
  });
  it("auditoria registra seleção de clínica e bloqueios; vínculo guarda a revogação", async () => {
    const ev = (await pool.query(`SELECT evento, COUNT(*)::int n FROM paxcare_chat_auditoria WHERE conta_id=$1 GROUP BY evento`, [contaAna])).rows;
    const m = Object.fromEntries(ev.map((x: any) => [x.evento, x.n]));
    expect(m.selecao_clinica).toBeGreaterThan(0);
    expect(m.bloqueio_sem_vinculo).toBeGreaterThan(0);
    expect(m.bloqueio_vinculo_revogado).toBeGreaterThan(0);
    expect(m.associacao_cadastro_local).toBe(1);
    expect((await pool.query(`SELECT 1 FROM paxcare_vinculos_hist WHERE vinculo_id=$1 AND acao='revogou'`, [vincB])).rows.length).toBe(1);
  });
});
