/** "Criar conta" do App do Cliente. Banco, hash e aceite simulados; dados sintéticos (CPFs de teste válidos). */
import { vi, describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const execute = vi.fn();
const tx = { execute };
vi.mock("@workspace/db", () => ({ db: { transaction: async (fn: (t: unknown) => unknown) => fn(tx) } }));
vi.mock("drizzle-orm", () => ({ sql: (s: TemplateStringsArray, ...v: unknown[]) => ({ s: s.join("?"), v }) }));
const mockCriar = vi.fn();
vi.mock("../lib/create-client-safe.js", () => ({ createClientSafe: (...a: unknown[]) => mockCriar(...a) }));
const mockAceite = vi.fn();
vi.mock("../lib/pax-member/servico.js", () => ({ registrarAceiteCadastro: (...a: unknown[]) => mockAceite(...a) }));
vi.mock("../lib/pax-member/schema.js", () => ({ garantirPaxMember: vi.fn(async () => undefined) }));
vi.mock("../lib/patient-auth.js", () => ({ hashPassword: (s: string) => `hash(${s})` }));

import { validarCriarConta, nascimentoParaIso, criarContaPublica, MENSAGEM_CONTA_RECEBIDA } from "../lib/criar-conta";
import { montarRouterCriarConta } from "../routes/area-paciente-criar-conta";

const HOJE = new Date(Date.UTC(2026, 11, 16));
const ok = { nome: "Maria Teste Sintetica", cpf: "529.982.247-25", nascimento: "06/05/1990", email: "Maria@Teste.com", celular: "(11) 91234-5678", senha: "SenhaForte#2026x", confirmacaoSenha: "SenhaForte#2026x", aceiteTermo: true };
const com = (o: Record<string, unknown>) => validarCriarConta({ ...ok, ...o }, HOJE);

describe("validação de criar conta", () => {
  it("caminho legítimo normaliza os dados", () => {
    const r = com({});
    expect(r).toMatchObject({ ok: true, v: { cpf: "52998224725", nascimentoIso: "1990-05-06", email: "maria@teste.com", telefone: "(11) 91234-5678" } });
  });
  it.each([
    ["sem aceite", { aceiteTermo: false }], ["aceite como texto errado", { aceiteTermo: "sim" }], ["aceite ausente", { aceiteTermo: undefined }],
    ["nome de uma palavra", { nome: "Maria" }], ["nome curto", { nome: "A B" }], ["nome só espaços", { nome: "      " }], ["nome não texto", { nome: 123 }],
    ["CPF com dígitos repetidos", { cpf: "111.111.111-11" }], ["CPF com dígito errado", { cpf: "529.982.247-26" }], ["CPF curto", { cpf: "123" }],
    ["data inexistente", { nascimento: "31/02/1990" }], ["data incompleta", { nascimento: "06/05/90" }], ["ano futuro", { nascimento: "06/05/2030" }],
    ["menor de idade", { nascimento: "17/12/2008" }], ["idade absurda", { nascimento: "01/01/1890" }],
    ["e-mail sem arroba", { email: "mariaemail.com" }], ["e-mail sem domínio", { email: "maria@x" }],
    ["celular curto", { celular: "9123-4567" }], ["celular longo", { celular: "5511912345678" }],
    ["senha fraca", { senha: "123", confirmacaoSenha: "123" }], ["confirmação diferente", { confirmacaoSenha: "OutraSenha#2026x" }],
  ])("recusa: %s", (_n, o) => { expect(com(o as Record<string, unknown>).ok).toBe(false); });
  it("fronteira de idade: faz 18 hoje passa; faz 18 amanhã não", () => {
    expect(com({ nascimento: "16/12/2008" }).ok).toBe(true);
    expect(com({ nascimento: "17/12/2008" }).ok).toBe(false);
  });
  it("29 de fevereiro: só em ano bissexto", () => {
    expect(nascimentoParaIso("29/02/2000")).toBe("2000-02-29");
    expect(nascimentoParaIso("29/02/2001")).toBe("");
  });
  it("corpo vazio ou não objeto não explode", () => {
    expect(validarCriarConta(undefined).ok).toBe(false);
    expect(validarCriarConta("texto").ok).toBe(false);
  });
});

describe("criarContaPublica (transação)", () => {
  beforeEach(() => { vi.clearAllMocks(); mockCriar.mockResolvedValue({ id: 77 }); });
  const v = { nome: "Maria Teste", cpf: "52998224725", nascimentoIso: "1990-05-06", email: "m@t.com", telefone: "(11) 91234-5678", senha: "SenhaForte#2026x" };
  it("CPF novo: trava, confere, cria e grava o aceite na MESMA transação", async () => {
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    const r = await criarContaPublica(v, { ip: "1.2.3.4", dispositivo: "ua" });
    expect(r).toEqual({ criada: true, clientId: 77 });
    expect(mockCriar).toHaveBeenCalledWith(expect.objectContaining({ cpf: "52998224725", birthDate: "1990-05-06", mustChangePassword: false, passwordHash: "hash(SenhaForte#2026x)" }), tx);
    expect(mockAceite).toHaveBeenCalledWith(expect.objectContaining({ clientId: 77, canal: "app_criar_conta", exec: tx }));
  });
  it("CPF já existente: não cria, não aceita, não altera", async () => {
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ "?column?": 1 }] });
    expect(await criarContaPublica(v, { ip: null, dispositivo: null })).toEqual({ criada: false });
    expect(mockCriar).not.toHaveBeenCalled();
    expect(mockAceite).not.toHaveBeenCalled();
  });
  it("falha ao gravar o aceite derruba a criação (nada de conta sem termo)", async () => {
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] });
    mockAceite.mockRejectedValueOnce(new Error("banco"));
    await expect(criarContaPublica(v, { ip: null, dispositivo: null })).rejects.toThrow("banco");
  });
});

describe("rota POST /area-paciente/criar-conta", () => {
  const app = (o?: { porIp?: number; global?: number }) => {
    const a = express();
    a.use(express.json());
    a.use((q, _s, n) => { (q as unknown as { log: object }).log = { info: vi.fn(), error: vi.fn() }; n(); });
    a.use(montarRouterCriarConta(o));
    return a;
  };
  beforeEach(() => { vi.resetAllMocks(); mockCriar.mockResolvedValue({ id: 77 }); });
  it("sucesso idêntico para conta criada e CPF já existente (anti-enumeração)", async () => {
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{}] });
    const a = app();
    const r1 = await request(a).post("/area-paciente/criar-conta").send(ok);
    const r2 = await request(a).post("/area-paciente/criar-conta").send(ok);
    expect(r1.status).toBe(200); expect(r2.status).toBe(200);
    expect(r1.body).toEqual(r2.body);
    expect(r1.body).toEqual({ ok: true, mensagem: MENSAGEM_CONTA_RECEBIDA });
    expect(JSON.stringify(r1.body)).not.toMatch(/token|id"/);
    expect(mockCriar).toHaveBeenCalledTimes(1);
  });
  it("dado inválido: 400 e nenhum acesso ao banco", async () => {
    const r = await request(app()).post("/area-paciente/criar-conta").send({ ...ok, aceiteTermo: false });
    expect(r.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });
  it("campo-isca preenchido: finge sucesso sem gravar", async () => {
    const r = await request(app()).post("/area-paciente/criar-conta").send({ ...ok, website: "http://spam" });
    expect(r.status).toBe(200); expect(r.body.ok).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });
  it("falha de banco: 500 sem vazar detalhe", async () => {
    execute.mockRejectedValueOnce(new Error("senha do banco xyz"));
    const r = await request(app()).post("/area-paciente/criar-conta").send(ok);
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain("xyz");
  });
  it("limite por IP: a 3ª tentativa na hora é recusada (429)", async () => {
    const a = app({ porIp: 2 });
    execute.mockResolvedValue({ rows: [{}] });
    expect((await request(a).post("/area-paciente/criar-conta").send(ok)).status).toBe(200);
    expect((await request(a).post("/area-paciente/criar-conta").send(ok)).status).toBe(200);
    expect((await request(a).post("/area-paciente/criar-conta").send(ok)).status).toBe(429);
  });
  it("erros de digitação (400) não gastam o limite da pessoa", async () => {
    const a = app({ porIp: 2 });
    execute.mockResolvedValue({ rows: [{}] });
    for (let i = 0; i < 4; i++) expect((await request(a).post("/area-paciente/criar-conta").send({ ...ok, cpf: "123" })).status).toBe(400);
    expect((await request(a).post("/area-paciente/criar-conta").send(ok)).status).toBe(200);
  });
  it("limite global protege contra rede de robôs", async () => {
    const a = app({ porIp: 100, global: 1 });
    execute.mockResolvedValue({ rows: [{}] });
    expect((await request(a).post("/area-paciente/criar-conta").send(ok)).status).toBe(200);
    expect((await request(a).post("/area-paciente/criar-conta").send(ok)).status).toBe(429);
  });
});
