/** Recuperar senha por código: banco descartável, dados sintéticos, nenhuma mensagem real. */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import express from "express";
import request from "supertest";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const h = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ pool: { query: (...a: unknown[]) => h.pool.query(...a) }, db: {} }));
vi.mock("../lib/whatsapp.js", () => ({ sendWhatsapp: async () => { throw new Error("envio real proibido no teste"); } }));

import router, { trocarEntregaCodigo, zerarLimitesCodigo } from "../routes/area-paciente-codigo";
import { CODIGO_DIGITOS, CODIGO_MAX_TENTATIVAS, assinarCodigo } from "../lib/codigo-acesso-cliente";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const enviados: { clinica: string | null; tel: string; msg: string; email: string | null; tg: string | null }[] = [];
const app = express(); app.use(express.json()); app.use("/api", router);
const CPF = "529.982.247-25";
const ultimoCodigo = () => /(\d{6})/.exec(enviados.at(-1)!.msg)![1];

beforeAll(async () => {
  banco = await startIsolatedPostgres(); h.pool = banco.pool;
  await h.pool.query(`CREATE TABLE clients (id SERIAL PRIMARY KEY, name TEXT, empresa_id INT, cpf TEXT, phone TEXT, email TEXT, telegram_chat_id TEXT, deleted_at TIMESTAMPTZ,
    password_set_token TEXT, password_set_token_expires_at TIMESTAMPTZ)`);
  await h.pool.query(`CREATE TABLE empresas (id SERIAL PRIMARY KEY, nome TEXT)`);
  await h.pool.query(`INSERT INTO empresas (nome) VALUES ('Clinica Sintetica A'),('Clinica Sintetica B')`);
  await h.pool.query(`INSERT INTO clients (name,cpf,phone,email,telegram_chat_id,empresa_id) VALUES ('Sint A','52998224725','11999990001','sint@teste.invalid','777',1),('Sint Sem Fone','11144477735',NULL,NULL,NULL,1),('Dup 1','00000000191','11999990002',NULL,NULL,1),('Dup 2','00000000191','11999990003',NULL,NULL,1),('So Telegram','39053344705',NULL,NULL,'888',2)`);
}, 120_000);
afterAll(async () => { await banco?.stop(); });
beforeEach(async () => {
  enviados.length = 0; zerarLimitesCodigo();
  trocarEntregaCodigo(async (d, msg) => { enviados.push({ clinica: d.clinicaNome, tel: d.telefone ?? "", msg, email: d.email, tg: d.telegramChatId }); return { whatsapp: { ok: true }, telegram: { ok: true } }; });
  await h.pool.query("DELETE FROM cliente_codigos_acesso").catch(() => {});
});
const pedir = (cpf = CPF) => request(app).post("/api/area-paciente/codigo/solicitar").send({ cpf });
const confirmar = (codigo: string, cpf = CPF) => request(app).post("/api/area-paciente/codigo/confirmar").send({ cpf, codigo });

describe("código de acesso do cliente", () => {
  it("resposta idêntica para CPF existente e inexistente; só o existente recebe", async () => {
    const a = await pedir(); const b = await pedir("111.111.111-11");
    expect(a.status).toBe(200); expect(b.status).toBe(200); expect(a.body).toEqual(b.body);
    expect(enviados).toHaveLength(1); expect(enviados[0].tel).toBe("11999990001");
    expect(enviados[0].clinica).toBe("Clinica Sintetica A"); expect(enviados[0].msg).toContain("Clinica Sintetica A");
    expect(enviados[0].email).toBe("sint@teste.invalid"); expect(enviados[0].tg).toBe("777");
  });
  it("cliente só com Telegram também recebe", async () => {
    await pedir("390.533.447-05");
    expect(enviados).toHaveLength(1); expect(enviados[0].tel).toBe(""); expect(enviados[0].tg).toBe("888"); expect(enviados[0].clinica).toBe("Clinica Sintetica B");
  });
  it("sem nenhum canal ou CPF repetido: não envia", async () => {
    await pedir("111.444.777-35"); await pedir("000.000.001-91");
    expect(enviados).toHaveLength(0);
  });
  it("código certo gera token que vale 15 minutos; código só serve uma vez", async () => {
    await pedir(); const cod = ultimoCodigo();
    const r = await confirmar(cod);
    expect(r.status).toBe(200); expect(r.body.token).toMatch(/^[0-9a-f]{48}$/);
    const t = await h.pool.query("SELECT password_set_token t, password_set_token_expires_at > NOW() + INTERVAL '14 minutes' ok FROM clients WHERE id=1");
    expect(t.rows[0].t).toBe(r.body.token); expect(t.rows[0].ok).toBe(true);
    expect((await confirmar(cod)).status).toBe(400);
  });
  it("código não fica em texto puro no banco", async () => {
    await pedir(); const cod = ultimoCodigo();
    const r = await h.pool.query("SELECT codigo_hash FROM cliente_codigos_acesso");
    expect(r.rows[0].codigo_hash).not.toContain(cod); expect(r.rows[0].codigo_hash).toBe(assinarCodigo(1, cod));
  });
  it("trava depois de cinco erros, mesmo com o código certo", async () => {
    await pedir(); const cod = ultimoCodigo(); const errado = cod === "000000" ? "111111" : "000000";
    for (let i = 0; i < CODIGO_MAX_TENTATIVAS; i++) expect((await confirmar(errado)).status).toBe(400);
    expect((await confirmar(cod)).status).toBe(400);
  });
  it("código vencido é recusado", async () => {
    await pedir(); const cod = ultimoCodigo();
    await h.pool.query("UPDATE cliente_codigos_acesso SET expira_em = NOW() - INTERVAL '1 minute'");
    expect((await confirmar(cod)).status).toBe(400);
  });
  it("no máximo 3 códigos por hora por cliente", async () => {
    for (let i = 0; i < 5; i++) await pedir();
    expect(enviados).toHaveLength(3);
  });
  it("pedido novo vale; o código antigo deixa de valer", async () => {
    await pedir(); const antigo = ultimoCodigo(); await pedir(); const novo = ultimoCodigo();
    if (antigo !== novo) expect((await confirmar(antigo)).status).toBe(400);
    expect((await confirmar(novo)).status).toBe(200);
  });
  it("entrega falha: grava o motivo e não vaza erro", async () => {
    trocarEntregaCodigo(async () => ({ whatsapp: { ok: false, motivo: "modo_teste_contato_nao_autorizado" }, email: { ok: true } }));
    const r = await pedir(); expect(r.status).toBe(200);
    expect((await h.pool.query("SELECT entrega FROM cliente_codigos_acesso")).rows[0].entrega).toBe("whatsapp:falhou(modo_teste_contato_nao_autorizado),email:enviado");
  });
  it("formato inválido não chega ao banco", async () => {
    expect((await confirmar("12ab56")).status).toBe(400); expect((await confirmar("1".repeat(CODIGO_DIGITOS + 1))).status).toBe(400);
  });
});
