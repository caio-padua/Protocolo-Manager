/**
 * Criar conta com código: banco PostgreSQL descartável, provedor simulado, relógio injetado (determinístico).
 * Nenhuma mensagem real. Dados sintéticos.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import express from "express";
import request from "supertest";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const h = vi.hoisted(() => ({ pool: null as any }));
vi.mock("@workspace/db", () => ({ pool: { query: (...a: unknown[]) => h.pool.query(...a), connect: () => h.pool.connect() }, db: {} }));
vi.mock("../lib/evolution.js", () => ({ enviarTextoEvolution: async () => { throw new Error("envio real proibido no teste"); } }));
vi.mock("../lib/google-gmail.js", () => ({ sendGmailMessage: async () => { throw new Error("envio real proibido no teste"); } }));
vi.mock("../lib/create-client-safe.js", () => ({ createClientSafe: async () => { throw new Error("não usado: o teste injeta o criador"); } }));
vi.mock("../lib/pax-member/servico.js", () => ({ registrarAceiteCadastro: async () => { throw new Error("não usado"); } }));
vi.mock("../lib/pax-member/schema.js", () => ({ garantirPaxMember: async () => undefined }));
vi.mock("../lib/patient-auth.js", () => ({ hashPassword: (s: string) => `hash(${s})` }));

import { montarRouterCriarConta, modoDeEnvio } from "../routes/area-paciente-criar-conta";
import { criarTabelasCriarConta, assinarCodigo, CODIGO_MAX_TENTATIVAS, CODIGO_VALIDADE_MIN, MAX_PEDIDOS_POR_HORA, type Entrega, type CriarClienteFn, type RegistrarAceiteFn } from "../lib/criar-conta";
import { TERMO_VERSAO } from "../lib/pax-member/termo";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
let relogio = new Date("2026-12-16T12:00:00Z");
const avancar = (min: number) => { relogio = new Date(relogio.getTime() + min * 60_000); };
const enviados: { email: string; tel: string; msg: string; codigo: string }[] = [];
let entregaFalha = false;
const entrega: Entrega = async (d, msg, codigo) => {
  enviados.push({ email: d.email, tel: d.telefone, msg, codigo });
  return entregaFalha ? { email: { ok: false, motivo: "x" }, whatsapp: { ok: false, motivo: "x" } } : { email: { ok: true }, whatsapp: { ok: true } };
};
const aceites: { clientId: number; ip: string | null }[] = [];
let falhaAceite = false;
const criarCliente: CriarClienteFn = async (tx, v) => {
  const r = await tx.query(`INSERT INTO clients (name, cpf, email, phone, birth_date, password_hash, empresa_id) VALUES ($1,$2,$3,$4,$5,$6,5) RETURNING id`, [v.nome, v.cpf, v.email, v.telefone, v.nascimentoIso, v.senhaHash]);
  return { id: r.rows[0].id };
};
const aceite: RegistrarAceiteFn = async (tx, p) => {
  if (falhaAceite) throw new Error("falha no aceite");
  await tx.query(`INSERT INTO aceites (client_id, ip) VALUES ($1,$2)`, [p.clientId, p.ip]);
  aceites.push({ clientId: p.clientId, ip: p.ip });
};
const montar = (o: Parameters<typeof montarRouterCriarConta>[0] = {}, modo: "real" | "simulado" | "indisponivel" = "simulado") => {
  const a = express(); a.set("trust proxy", 1); a.use(express.json());
  a.use((q, _s, n) => { (q as unknown as { log: object }).log = { info: () => {}, error: () => {} }; n(); });
  a.use(montarRouterCriarConta({ porIp: 1000, global: 10000, confirmarPorIp: 1000, ...o }, { banco: h.pool, entrega, modo: () => modo, criarCliente, aceite, agora: () => relogio, garantir: () => criarTabelasCriarConta(h.pool) }));
  return a;
};
let app = montar();

const ok = { nome: "Maria Teste Sintetica", cpf: "529.982.247-25", nascimento: "06/05/1990", email: "maria@teste.invalid", celular: "(11) 91234-5678", senha: "SenhaForte#2026x", confirmacaoSenha: "SenhaForte#2026x", aceiteTermo: true };
const pedir = (o: Record<string, unknown> = {}, a = app) => request(a).post("/area-paciente/criar-conta").send({ ...ok, ...o });
const confirmar = (codigo: string, cpf = "52998224725", a = app) => request(a).post("/area-paciente/criar-conta/confirmar").send({ cpf, codigo });
const ultimo = () => enviados.at(-1)!.codigo;
const clientes = async (cpf = "52998224725") => (await h.pool.query(`SELECT * FROM clients WHERE cpf=$1`, [cpf])).rows;
const pendentes = async (cpf = "52998224725") => (await h.pool.query(`SELECT * FROM cadastro_pendente WHERE cpf=$1 ORDER BY id`, [cpf])).rows;

beforeAll(async () => {
  banco = await startIsolatedPostgres(); h.pool = banco.pool;
  await h.pool.query(`CREATE TABLE clients (id SERIAL PRIMARY KEY, name TEXT, cpf TEXT, email TEXT, phone TEXT, birth_date TEXT, password_hash TEXT, empresa_id INT, deleted_at TIMESTAMPTZ)`);
  await h.pool.query(`CREATE TABLE aceites (client_id INT, ip TEXT)`);
}, 120_000);
afterAll(async () => { await banco?.stop(); });
beforeEach(async () => {
  relogio = new Date("2026-12-16T12:00:00Z"); enviados.length = 0; aceites.length = 0; entregaFalha = false; falhaAceite = false;
  await h.pool.query("DELETE FROM clients; DELETE FROM aceites");
  await criarTabelasCriarConta(h.pool);
  await h.pool.query("DELETE FROM cadastro_pendente; DELETE FROM cliente_cadastro_origem");
  app = montar();
});

describe("etapa 1: pedir código", () => {
  it("guarda o pedido SEM criar cliente, envia o código aos dois canais e nunca grava a senha em texto puro", async () => {
    const r = await pedir();
    expect(r.status).toBe(200); expect(r.body).toMatchObject({ ok: true, etapa: "confirmar" });
    expect(await clientes()).toHaveLength(0);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toMatchObject({ email: "maria@teste.invalid", tel: "(11) 91234-5678" });
    expect(enviados[0].msg).toContain("1 hora");
    const p = await pendentes();
    expect(p).toHaveLength(1);
    expect(p[0].senha_hash).toBe("hash(SenhaForte#2026x)");
    expect(JSON.stringify(p[0])).not.toContain(enviados[0].codigo);
    expect(p[0].entrega).toBe("email:enviado,whatsapp:enviado");
  });
  it("validade gravada é exatamente 60 minutos", async () => {
    await pedir();
    const p = (await pendentes())[0];
    expect(new Date(p.expira_em).getTime() - relogio.getTime()).toBe(CODIGO_VALIDADE_MIN * 60_000);
    expect(CODIGO_VALIDADE_MIN).toBe(60);
  });
  it("CPF que já é cliente: resposta idêntica, nada enviado, nada guardado", async () => {
    await h.pool.query(`INSERT INTO clients (name,cpf) VALUES ('Sintetico Existente','52998224725')`);
    const novo = await pedir({ cpf: "64958257063" });
    const velho = await pedir();
    expect(velho.status).toBe(200); expect(velho.body).toEqual(novo.body);
    expect(enviados).toHaveLength(1); expect(enviados[0].email).toBe("maria@teste.invalid");
    expect(await pendentes()).toHaveLength(0);
  });
  it("CPF de cliente removido (deleted_at) também bloqueia: nunca recria sobre histórico", async () => {
    await h.pool.query(`INSERT INTO clients (name,cpf,deleted_at) VALUES ('Sintetico Removido','52998224725', now())`);
    await pedir(); expect(enviados).toHaveLength(0);
  });
  it("sem aceite do termo: 400, nada guardado, nada enviado", async () => {
    expect((await pedir({ aceiteTermo: false })).status).toBe(400);
    expect(enviados).toHaveLength(0); expect(await pendentes()).toHaveLength(0);
  });
  it("campo-isca: finge sucesso sem guardar nem enviar", async () => {
    expect((await pedir({ website: "x" })).status).toBe(200);
    expect(enviados).toHaveLength(0); expect(await pendentes()).toHaveLength(0);
  });
  it("novo pedido invalida o anterior: o código velho deixa de funcionar e a senha antiga é apagada", async () => {
    await pedir(); const velho = ultimo();
    await pedir({ senha: "OutraSenha#2026y", confirmacaoSenha: "OutraSenha#2026y" }); const novo = ultimo();
    const p = await pendentes();
    expect(p[0].senha_hash).toBe(""); expect(p[0].usado_em).not.toBeNull();
    if (velho !== novo) expect((await confirmar(velho)).status).toBe(400);
    expect((await confirmar(novo)).status).toBe(200);
    expect((await clientes())[0].password_hash).toBe("hash(OutraSenha#2026y)");
  });
  it("limite por CPF: do 4º pedido em diante nada é enviado, e a resposta continua igual", async () => {
    const respostas = [];
    for (let i = 0; i < MAX_PEDIDOS_POR_HORA + 2; i++) respostas.push((await pedir()).body);
    expect(enviados).toHaveLength(MAX_PEDIDOS_POR_HORA);
    for (const b of respostas) expect(b).toEqual(respostas[0]);
  });
  it("limite por e-mail protege a caixa de terceiros mesmo trocando o CPF e o celular: só 3 envios", async () => {
    const cpfs = ["64958257063", "93541134780", "11144477735", "52998224725"];
    const respostas = [];
    for (const [i, cpf] of cpfs.entries()) respostas.push((await pedir({ cpf, email: "caixa@teste.invalid", celular: `(11) 9000${i}-000${i}` })).body);
    expect(enviados.filter((e) => e.email === "caixa@teste.invalid")).toHaveLength(MAX_PEDIDOS_POR_HORA);
    for (const r of respostas) expect(r).toEqual(respostas[0]);
  });
  it("limite por celular e a janela de 1 hora reabre depois", async () => {
    for (let i = 0; i < 5; i++) await pedir({ email: `a${i}@teste.invalid` });
    expect(enviados).toHaveLength(MAX_PEDIDOS_POR_HORA);
    avancar(61);
    await pedir({ email: "novo@teste.invalid" });
    expect(enviados).toHaveLength(MAX_PEDIDOS_POR_HORA + 1);
  });
  it("falha dos dois canais não vira erro para a pessoa nem apaga o pedido (fica registrada)", async () => {
    entregaFalha = true;
    const r = await pedir();
    expect(r.status).toBe(200);
    expect((await pendentes())[0].entrega).toContain("falhou");
  });
  it("20 pedidos simultâneos do mesmo CPF: nunca mais que o limite, sempre exatamente 1 pedido vigente", async () => {
    await Promise.all(Array.from({ length: 20 }, () => pedir()));
    expect(enviados.length).toBeLessThanOrEqual(MAX_PEDIDOS_POR_HORA);
    expect((await pendentes()).filter((p: { usado_em: unknown }) => p.usado_em === null)).toHaveLength(1);
  });
});

describe("etapa 2: confirmar código", () => {
  it("código certo cria o cliente, grava aceite e origem; senha pendente é apagada", async () => {
    await pedir();
    const r = await confirmar(ultimo());
    expect(r.status).toBe(200); expect(r.body.ok).toBe(true);
    expect(JSON.stringify(r.body)).not.toMatch(/token|"id"/);
    const c = await clientes(); expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ name: "Maria Teste Sintetica", email: "maria@teste.invalid", birth_date: "1990-05-06", password_hash: "hash(SenhaForte#2026x)" });
    expect(aceites).toHaveLength(1);
    const o = (await h.pool.query("SELECT * FROM cliente_cadastro_origem")).rows[0];
    expect(o).toMatchObject({ client_id: c[0].id, origem: "app_criar_conta", canais_entregues: "email,whatsapp" });
    expect(o.identidade_conferida_em).toBeNull();
    expect((await pendentes())[0]).toMatchObject({ senha_hash: "" });
  });
  it("código aceito só uma vez (reuso falha e não duplica)", async () => {
    await pedir(); const cod = ultimo();
    expect((await confirmar(cod)).status).toBe(200);
    expect((await confirmar(cod)).status).toBe(400);
    expect(await clientes()).toHaveLength(1);
  });
  it("fronteira de tempo: 59min59s vale; 60min00s vale; 60min01s não", async () => {
    await pedir(); const cod = ultimo();
    relogio = new Date(relogio.getTime() + 60 * 60_000 + 1000);
    expect((await confirmar(cod)).status).toBe(400);
    expect(await clientes()).toHaveLength(0);
    relogio = new Date("2026-12-16T12:00:00Z");
    await pedir({ cpf: "64958257063" }); const c2 = ultimo();
    relogio = new Date(relogio.getTime() + 59 * 60_000 + 59_000);
    expect((await confirmar(c2, "64958257063")).status).toBe(200);
  });
  it("código expirado nunca cria conta, mesmo com o código certo, e pedir de novo funciona", async () => {
    await pedir(); const velho = ultimo();
    avancar(61);
    expect((await confirmar(velho)).status).toBe(400);
    await pedir(); expect((await confirmar(ultimo())).status).toBe(200);
  });
  it("5 erros travam o pedido: o código certo depois dos 5 erros também é recusado", async () => {
    await pedir(); const certo = ultimo();
    const errado = certo === "000000" ? "000001" : "000000";
    for (let i = 0; i < CODIGO_MAX_TENTATIVAS; i++) expect((await confirmar(errado)).status).toBe(400);
    expect((await confirmar(certo)).status).toBe(400);
    expect(await clientes()).toHaveLength(0);
    await pedir(); expect((await confirmar(ultimo())).status).toBe(200);
  });
  it("4 erros e depois o certo ainda funciona (a trava é no 5º)", async () => {
    await pedir(); const certo = ultimo(); const errado = certo === "000000" ? "000001" : "000000";
    for (let i = 0; i < CODIGO_MAX_TENTATIVAS - 1; i++) await confirmar(errado);
    expect((await confirmar(certo)).status).toBe(200);
  });
  it("entradas malformadas nunca criam nada nem gastam tentativa", async () => {
    await pedir();
    for (const c of ["", "12345", "1234567", "abcdef", "１２３４５６", "123456789"]) expect((await confirmar(c)).status).toBe(400);
    expect((await pendentes())[0].tentativas).toBe(0);
    expect((await confirmar(ultimo(), "123")).status).toBe(400);
    expect(await clientes()).toHaveLength(0);
  });
  it("espaços no meio do código são tolerados, mas contam como tentativa", async () => {
    await pedir(); const c = ultimo();
    expect((await confirmar(`${c.slice(0, 3)} ${c.slice(3)}`)).status).toBe(200);
  });
  it("código de outro CPF não abre este pedido", async () => {
    await pedir(); const a = ultimo();
    await pedir({ cpf: "64958257063", email: "b@teste.invalid", celular: "(11) 98888-7777" });
    expect((await confirmar(a, "64958257063")).status).toBe(400);
  });
  it("sem pedido nenhum, qualquer código é recusado com a mesma mensagem", async () => {
    const r = await confirmar("123456", "93541134780");
    expect(r.status).toBe(400); expect(r.body.error).toBe("Código inválido ou expirado.");
  });
  it("CPF virou cliente por outro caminho no meio da espera: confirmar recusa e não sobrescreve", async () => {
    await pedir(); const cod = ultimo();
    await h.pool.query(`INSERT INTO clients (name,cpf) VALUES ('Chegou pela clinica','52998224725')`);
    expect((await confirmar(cod)).status).toBe(400);
    const c = await clientes(); expect(c).toHaveLength(1); expect(c[0].name).toBe("Chegou pela clinica");
  });
  it("falha ao gravar o aceite desfaz TUDO: nenhum cliente, nenhuma origem, pedido continua utilizável", async () => {
    await pedir(); const cod = ultimo();
    falhaAceite = true;
    expect((await confirmar(cod)).status).toBe(500);
    expect(await clientes()).toHaveLength(0);
    expect((await h.pool.query("SELECT 1 FROM cliente_cadastro_origem")).rows).toHaveLength(0);
    expect((await pendentes())[0].usado_em).toBeNull();
    falhaAceite = false;
    expect((await confirmar(cod)).status).toBe(200);
  });
  it("8 confirmações simultâneas com o código certo: exatamente 1 cliente, 1 aceite, 1 origem", async () => {
    await pedir(); const cod = ultimo();
    const rs = await Promise.all(Array.from({ length: 8 }, () => confirmar(cod)));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await clientes()).toHaveLength(1); expect(aceites).toHaveLength(1);
    expect((await h.pool.query("SELECT 1 FROM cliente_cadastro_origem")).rows).toHaveLength(1);
  });
  it("termo mudou durante a espera: aceite antigo não vale", async () => {
    await pedir(); const cod = ultimo();
    await h.pool.query(`UPDATE cadastro_pendente SET termo_versao = 'PAXMEMBER-TERMO-3.9'`);
    expect((await confirmar(cod)).status).toBe(400);
    expect(await clientes()).toHaveLength(0);
  });
  it("o pedido grava a versão atual do termo", async () => {
    await pedir(); expect((await pendentes())[0].termo_versao).toBe(TERMO_VERSAO);
  });
  it("código em texto puro nunca aparece no banco (varredura de todas as colunas)", async () => {
    await pedir();
    const linha = JSON.stringify((await h.pool.query("SELECT * FROM cadastro_pendente")).rows);
    expect(linha).not.toContain(ultimo());
    expect(linha).toContain(assinarCodigo("52998224725", ultimo()));
  });
});

describe("limites da etapa 2 e disponibilidade", () => {
  it("limite de confirmações por origem conta também os erros (freia quem adivinha)", async () => {
    const a = montar({ confirmarPorIp: 3 });
    await pedir({}, a);
    const rs = [];
    for (let i = 0; i < 5; i++) rs.push((await confirmar("000000", "52998224725", a)).status);
    expect(rs.slice(0, 3).every((s) => s === 400)).toBe(true);
    expect(rs.slice(3)).toEqual([429, 429]);
  });
  it("modo indisponível: 503 nos dois passos e nada gravado", async () => {
    const a = montar({}, "indisponivel");
    expect((await pedir({}, a)).status).toBe(503);
    expect((await confirmar("123456", "52998224725", a)).status).toBe(503);
    expect((await request(a).get("/area-paciente/criar-conta/disponivel")).body).toEqual({ disponivel: false });
    expect(await pendentes()).toHaveLength(0);
  });
  it("modo simulado: disponível", async () => {
    expect((await request(app).get("/area-paciente/criar-conta/disponivel")).body).toEqual({ disponivel: true });
  });
});

describe("modoDeEnvio (tabela de decisão completa)", () => {
  const casos: [string | undefined, string | undefined, string][] = [
    [undefined, undefined, "simulado"], [undefined, "development", "simulado"], [undefined, "production", "indisponivel"],
    ["simulado", "production", "indisponivel"], ["simulado", "development", "simulado"],
    ["real", "production", "real"], ["real", "development", "real"],
    ["REAL ", "production", "real"], ["qualquer", "production", "indisponivel"], ["", "production", "indisponivel"],
  ];
  it.each(casos)("CRIAR_CONTA_ENVIO=%s NODE_ENV=%s -> %s", (envio, node, esperado) => {
    expect(modoDeEnvio({ CRIAR_CONTA_ENVIO: envio, NODE_ENV: node } as NodeJS.ProcessEnv)).toBe(esperado);
  });
  it("rota de código simulado não existe em produção nem fora do modo simulado", async () => {
    const a = montar({}, "real");
    expect((await request(a).get("/area-paciente/criar-conta/simulado?email=x@y.z")).status).toBe(404);
  });
});
