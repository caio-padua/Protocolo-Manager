/** Validação do destinatário de teste, região real do Zoho e provisionamento. PostgreSQL descartável; Zoho simulado; nenhuma mensagem enviada. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
let pool: any; let v: typeof import("../lib/validar-destinatario"); let r: typeof import("../lib/zoho-regiao"); let e: typeof import("../lib/email-departamentos");
const TOKEN = "tok-zoho-NAO-PODE-VAZAR-123456789";

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Clinica A'),('Clinica B')`);
  await pool.query(`CREATE TABLE dominios (id serial primary key, dominio text unique not null, registrador text, status text not null default 'ativo', expira_em date, data_registro date, empresa_id int, notas text,
    ns1 text, ns2 text, dns_provider text default 'outro', cloudflare_zone_id text, zoho_verificado boolean not null default false, atualizado_em timestamptz default now())`);
  await pool.query(`CREATE TABLE registrador_credenciais (registrador text primary key, dados jsonb not null default '{}'::jsonb)`);
  await pool.query(`INSERT INTO registrador_credenciais VALUES ('zoho', '{"zoho_org_id":"777","zoho_admin_token":"${TOKEN}"}')`);
  await pool.query(`INSERT INTO dominios (dominio,empresa_id,zoho_verificado) VALUES ('clinica-a.test',1,false),('clinica-b.test',2,true)`);
  v = await import("../lib/validar-destinatario"); r = await import("../lib/zoho-regiao"); e = await import("../lib/email-departamentos");
  await e.garantirEmailDepartamentos();
  await pool.query(`INSERT INTO email_departamento_enderecos (empresa_id,departamento_codigo,endereco,modo,estado,dominio_id) VALUES
    (1,'atendimento','atendimento@clinica-a.test','caixa','pendente_provisionamento',1),
    (1,'financeiro','financeiro@clinica-a.test','caixa','criado',1),
    (2,'atendimento','atendimento@clinica-b.test','caixa','criado',2)`).catch(async (er: Error) => { throw er; });
}, 120_000);
afterAll(async () => { await pool.end().catch(() => undefined); pg.parar(); });

describe("sintaxe do destinatário", () => {
  it("rejeita múltiplos @ com o motivo concreto (o caso real da tela)", () => {
    const x = v.validarSintaxeEmail("ATENDIMENTO@INSTITUTOPADUA@GMAIL.COM");
    expect(x).toMatchObject({ ok: false, codigo: "varios_arrobas" });
    expect((x as any).motivo).toMatch(/2 arrobas/);
  });
  it.each([["", "vazio"], ["semarroba.com", "sem_arroba"], ["a b@x.com", "espacos"], ["@x.com", "parte_local_invalida"], ["a..b@x.com", "parte_local_invalida"], ["a@x", "dominio_invalido"], ["a@-x.com", "dominio_invalido"]])("rejeita %j como %s", (txt, cod) => {
    expect(v.validarSintaxeEmail(txt)).toMatchObject({ ok: false, codigo: cod });
  });
  it("aceita endereço válido e normaliza para minúsculas", () => {
    expect(v.validarSintaxeEmail(" Pessoa@Gmail.com ")).toMatchObject({ ok: true, endereco: "pessoa@gmail.com" });
  });
});

describe("endereço institucional só com provisionamento provado", () => {
  it("bloqueia endereço preparado mas não criado no Zoho, com o estado real", async () => {
    expect(await v.validarDestinatarioTeste("atendimento@clinica-a.test", 1)).toMatchObject({ ok: false, codigo: "endereco_institucional_nao_provisionado" });
  });
  it("bloqueia endereço criado quando o domínio ainda não foi verificado no Zoho", async () => {
    expect(await v.validarDestinatarioTeste("financeiro@clinica-a.test", 1)).toMatchObject({ ok: false, codigo: "dominio_institucional_nao_verificado_no_zoho" });
  });
  it("bloqueia endereço do domínio da clínica que não está cadastrado", async () => {
    expect(await v.validarDestinatarioTeste("inventado@clinica-a.test", 1)).toMatchObject({ ok: false, codigo: "endereco_institucional_nao_cadastrado" });
  });
  it("aceita endereço criado em domínio verificado e domínio externo; não vaza entre empresas", async () => {
    expect(await v.validarDestinatarioTeste("atendimento@clinica-b.test", 2)).toMatchObject({ ok: true, institucional: true });
    expect(await v.validarDestinatarioTeste("alguem@gmail.com", 1)).toMatchObject({ ok: true, institucional: false });
    // empresa 1 olhando domínio da empresa 2: tratado como externo, nunca como caixa da empresa 1
    expect(await v.validarDestinatarioTeste("atendimento@clinica-b.test", 1)).toMatchObject({ ok: true, institucional: false });
  });
});

describe("região real do Zoho", () => {
  const buscar = (mapa: Record<string, number | null>) => async (url: string, token: string) => { expect(token).toBe(TOKEN); return mapa[new URL(url).host] ?? 404; };
  it("sonda todas as regiões e confirma a que responde 200, sem expor o token", async () => {
    r.limparCacheRegiaoZoho();
    const d = await r.descobrirRegiaoZoho({ buscar: buscar({ "mail.zoho.com": 401, "mail.zoho.eu": 401, "mail.zoho.in": 200 }), usarCache: false });
    expect(d).toMatchObject({ regiao: "in", hostMail: "mail.zoho.in", hostOauth: "accounts.zoho.in" });
    expect(JSON.stringify(d)).not.toContain(TOKEN);
    expect(await r.hostMailZoho()).toBe("mail.zoho.in");
  });
  it("401 em todas: não afirma que basta trocar o token, informa expiração e escopo", async () => {
    r.limparCacheRegiaoZoho();
    const d = await r.descobrirRegiaoZoho({ buscar: async () => 401, usarCache: false });
    expect(d.regiao).toBeNull(); expect(d.tentativas.length).toBe(7);
    expect(d.conclusao).toMatch(/1 hora/); expect(d.proximoPasso).toMatch(/escopo/i);
  });
  it("404 em todas: relata organização/região/conta pessoal em vez de culpar o token", async () => {
    r.limparCacheRegiaoZoho();
    const d = await r.descobrirRegiaoZoho({ buscar: async () => 404, usarCache: false });
    expect(d.conclusao).toMatch(/identificador da organização|pessoal/);
  });
  it("403 identifica conta sem papel de administrador", async () => {
    r.limparCacheRegiaoZoho();
    const d = await r.descobrirRegiaoZoho({ buscar: buscar({ "mail.zoho.com": 403 }), usarCache: false });
    expect(d.conclusao).toMatch(/administrador/);
  });
});

describe("provisionamento não finge criação", () => {
  it("sem domínio verificado nada é criado e os seis endereços continuam sem caixa real", async () => {
    const chamadas = { n: 0 };
    const porta: any = { credenciais: async () => true, criarCaixa: async () => { chamadas.n++; return { ok: true, ref: "x" }; }, criarAlias: async () => { chamadas.n++; return { ok: true, ref: "x" }; }, buscarConta: async () => null };
    const out = await e.provisionarDepartamentos({ empresaId: 1, dominioId: 1, por: null, porta });
    expect(chamadas.n).toBe(0); expect(out.motivoBloqueio).toBeTruthy();
  });
});
