/**
 * Gmail como quinto canal da Central. PostgreSQL descartável, provedor Gmail SIMULADO (nenhum e-mail real é lido ou enviado),
 * dados sintéticos. Mesmo resolvedor, mesmo catálogo documental e mesma regra de flyer dos outros canais.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("../lib/objectStorage.js", () => ({ ObjectStorageService: class { async savePrivateObject() { return ""; } async readPrivateObject() { return Buffer.from(""); } } }));
vi.mock("../lib/atendimento-ia-config", () => ({ getNomeAssistenteAtendimento: async () => "Assistente Teste" }));
const acao = (codigo: string, rotulo: string, tipoAcao: string, parametros: any = {}, aliases: string[] = []) => ({ id: 1, codigo, rotulo, tipoAcao, parametros, aliases, ordem: 1, ativo: true, escopo: "global", escopoRef: "" });
vi.mock("../lib/atendimento-acoes", async () => {
  const real = await vi.importActual<typeof import("../lib/atendimento-acoes")>("../lib/atendimento-acoes");
  return { ...real, menuDaClinica: async () => ({ segmento: "x", segmentos: ["x"], acoes: [acao("horario", "Horário de funcionamento", "texto", { texto: "Atendemos de segunda a sexta, das 8h às 18h." }, ["horario"])] }) };
});
const PDF = Buffer.from("%PDF-1.4 sintetico").toString("base64");
const catalogos: Record<number, any[]> = {};
vi.mock("../lib/atendimento-catalogo-documental", async () => {
  const real = await vi.importActual<typeof import("../lib/atendimento-catalogo-documental")>("../lib/atendimento-catalogo-documental");
  return { ...real, listarCatalogo: async (p: { clienteId: number }) => catalogos[p.clienteId] ?? [] };
});
const donos: Record<string, { clientId: number; empresaId: number }> = {};
vi.mock("../lib/clinical-document-share", async () => {
  const real = await vi.importActual<typeof import("../lib/clinical-document-share")>("../lib/clinical-document-share");
  return { ...real, getIssuedDocument: async (t: string, id: number) => {
    const d = donos[`${t}:${id}`]; if (!d) return null;
    return { id, clientId: d.clientId, empresaId: d.empresaId, locationId: 10, pdfData: PDF, fileName: `${t}-${id}.pdf`, status: "emitted", signatureStatus: "signed", issuedAt: "2026-11-01", label: t, professionalId: 1 };
  } };
});
const flyerChamadas = { n: 0 };
vi.mock("../lib/flyer-paxmed", async () => ({ renderFlyerPaxmed: async () => { flyerChamadas.n++; return Buffer.from("PNG-SINTETICO"); }, FLYER_LARGURA: 1200, NAO_LOCALIZADO: "Não localizado" }));

const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
let pool: any; let g: typeof import("../lib/gmail-canal"); let d: typeof import("../lib/email-departamentos");

const b64 = (s: string) => Buffer.from(s).toString("base64url");
function email(id: string, o: { de?: string; texto?: string; html?: string; thread?: string; assunto?: string; headers?: Array<[string, string]>; anexo?: boolean; labelIds?: string[] } = {}) {
  const headers = [{ name: "From", value: o.de ?? "Ana <ana@exemplo.test>" }, { name: "Subject", value: o.assunto ?? "Pedido" }, { name: "Message-ID", value: `<${id}@mail.test>` },
    ...(o.headers ?? []).map(([name, value]) => ({ name, value }))];
  const parts: any[] = [];
  if (o.texto !== undefined) parts.push({ mimeType: "text/plain", body: { data: b64(o.texto) } });
  if (o.html !== undefined) parts.push({ mimeType: "text/html", body: { data: b64(o.html) } });
  if (o.anexo) parts.push({ mimeType: "application/pdf", filename: "exame.pdf", body: { attachmentId: "att1", size: 1234 } });
  return { id, threadId: o.thread ?? `t-${id}`, internalDate: String(Date.now()), labelIds: o.labelIds ?? ["INBOX"], payload: { mimeType: "multipart/mixed", headers, parts } };
}
function criarPorta(endereco: string | null, msgs: any[], o: { falhaEnvio?: "excecao" | "recusa"; quota?: boolean } = {}) {
  const enviados: any[] = [];
  return { enviados, porta: {
    endereco: async () => endereco,
    listarNovas: async () => { if (o.quota) { const { ErroQuotaGmail } = await import("../lib/gmail-canal"); throw new ErroQuotaGmail("q"); } return { ids: msgs.map((m) => m.id), historyId: "H1" }; },
    obter: async (id: string) => msgs.find((m) => m.id === id) ?? { id, threadId: id, labelIds: ["SENT"], payload: {} },
    enviar: async (x: any) => { if (o.falhaEnvio === "excecao") throw new Error("rede"); enviados.push(x); if (o.falhaEnvio === "recusa") return { success: false, error: "recusado" };
      return { success: true, messageId: `out-${enviados.length}`, threadId: x.threadId }; },
  } as any };
}
const resposta = async (gid: string) => (await pool.query(`SELECT r.* FROM gmail_respostas r JOIN gmail_mensagens m ON m.id=r.mensagem_id WHERE m.gmail_message_id=$1`, [gid])).rows[0];
const msgRow = async (gid: string) => (await pool.query(`SELECT * FROM gmail_mensagens WHERE gmail_message_id=$1`, [gid])).rows[0];

function zohoFalso(o: { credenciais?: boolean; falha?: Record<string, "token" | "permissao" | "duplicado" | "limite" | "recusado">; existentes?: Record<string, string> } = {}) {
  const chamadas: string[] = [];
  const porta: import("../lib/email-departamentos").PortaZoho = {
    credenciais: async () => o.credenciais !== false,
    buscarConta: async (e) => (o.existentes?.[e] ? { id: o.existentes[e] } : null),
    criarCaixa: async (p) => { chamadas.push(`caixa:${p.endereco}`); const f = o.falha?.[p.endereco]; return f ? { ok: false, tipo: f, detalhe: f } : { ok: true, ref: `ACC${chamadas.length}0000` }; },
    criarAlias: async (p) => { chamadas.push(`alias:${p.endereco}:${p.contaBase}`); const f = o.falha?.[p.endereco]; return f ? { ok: false, tipo: f, detalhe: f } : { ok: true, ref: p.contaBase }; },
  };
  return { chamadas, porta };
}
const estados = async (e: number) => Object.fromEntries((await pool.query(`SELECT departamento_codigo c,estado FROM email_departamento_enderecos WHERE empresa_id=$1`, [e])).rows.map((r: any) => [r.c, r.estado]));
beforeAll(async () => {
  const db = await import("@workspace/db"); pool = db.pool;
  await pool.query(`CREATE TABLE empresas (id serial primary key, nome text)`);
  await pool.query(`CREATE TABLE clients (id serial primary key, name text, email text, empresa_id int, location_id int, status text default 'active', deleted_at timestamptz)`);
  await pool.query(`CREATE TABLE app_settings (key text primary key, value text)`);
  await pool.query(`CREATE TABLE orientacoes_aprovadas (id serial primary key, empresa_id int, tema text, perguntas_exemplo text, aliases text[], resposta text, assunto text, prioridade int default 0, status text)`);
  await pool.query(`CREATE TABLE telegram_atendimento (cliente_id int, modo text)`);
  await pool.query(`CREATE TABLE dominios (id serial primary key, dominio text unique not null, status text not null default 'ativo', empresa_id int, zoho_verificado boolean not null default false)`);
  await pool.query(`INSERT INTO empresas (nome) VALUES ('Clinica A'),('Clinica B')`);
  await pool.query(`INSERT INTO clients (name,email,empresa_id,location_id) VALUES ('Ana Souza','ana@exemplo.test',1,10),('Ana Souza B','ana.b@exemplo.test',2,20)`);
  g = await import("../lib/gmail-canal"); d = await import("../lib/email-departamentos");
  await g.garantirGmail();
  await g.registrarConta({ empresaId: 1, endereco: "clinica-a@gmail.test", por: 1 });
  await pool.query(`INSERT INTO gmail_confirmacoes (empresa_id,cliente_id,email,via,consentimento_documentos) VALUES (1,1,'ana@exemplo.test','paxcare',true)`);
  catalogos[1] = [
    { documentType: "nota_fiscal", documentId: 7, label: "NFS-e nº 77", issuedAt: "2026-10-20", origem: "link_provedor", url: "https://provedor.test/nota77.pdf", numero: "77" },
    { documentType: "protocolo", documentId: 9, label: "Protocolo A", issuedAt: "2026-11-02" },
  ];
  donos["protocolo:9"] = { clientId: 1, empresaId: 1 };
}, 120_000);
afterAll(async () => { await pool.end().catch(() => undefined); pg.parar(); });

describe("validação domínio → empresa → Zoho", () => {
  it("sem domínio clínico vinculado: tudo fica PENDENTE e nada é criado", async () => {
    const z = zohoFalso();
    const r = await d.provisionarDepartamentos({ empresaId: 1, dominioId: null, por: 1, porta: z.porta });
    expect(r.motivoBloqueio).toBe("nenhum_dominio_clinico_vinculado"); expect(z.chamadas).toEqual([]);
    expect(Object.values(await estados(1))).toEqual(Array(6).fill("pendente_dominio"));
    expect(r.enderecos.every((e) => e.endereco === null)).toBe(true);
  });
  it("domínio tecnológico, de outra empresa, não verificado ou inativo é recusado", async () => {
    await pool.query(`INSERT INTO dominios (dominio,empresa_id,zoho_verificado) VALUES ('pawards.com.br',1,true),('clinica-b.test',2,true),('clinica-a-naover.test',1,false)`);
    await pool.query(`INSERT INTO dominios (dominio,empresa_id,zoho_verificado,status) VALUES ('clinica-a-inativo.test',1,true,'inativo')`);
    const z = zohoFalso();
    const motivos: string[] = [];
    for (const dom of ["pawards.com.br", "clinica-b.test", "clinica-a-naover.test", "clinica-a-inativo.test"]) {
      const id = (await pool.query(`SELECT id FROM dominios WHERE dominio=$1`, [dom])).rows[0].id;
      motivos.push((await d.provisionarDepartamentos({ empresaId: 1, dominioId: id, por: 1, porta: z.porta })).motivoBloqueio!);
    }
    expect(motivos).toEqual(["dominio_tecnologico_nao_e_dominio_clinico", "dominio_nao_vinculado_a_esta_empresa", "dominio_nao_verificado_no_zoho", "dominio_inativo"]);
    expect(z.chamadas).toEqual([]);
  });
  it("domínio válido sem credenciais Zoho: endereços preparados como PENDENTE DE PROVISIONAMENTO, nunca criados", async () => {
    await pool.query(`INSERT INTO dominios (dominio,empresa_id,zoho_verificado) VALUES ('clinica-a.test',1,true)`);
    const id = (await pool.query(`SELECT id FROM dominios WHERE dominio='clinica-a.test'`)).rows[0].id;
    const r = await d.provisionarDepartamentos({ empresaId: 1, dominioId: id, por: 1, porta: zohoFalso({ credenciais: false }).porta });
    expect(r.motivoBloqueio).toBe("credenciais_zoho_ausentes");
    expect(await estados(1)).toEqual({ atendimento: "pendente_provisionamento", financeiro: "pendente_provisionamento", ouvidoria: "pendente_provisionamento", documentos: "pendente_provisionamento", agendamento: "pendente_provisionamento", administrativo: "pendente_provisionamento" });
    expect(r.enderecos.find((e) => e.departamento === "ouvidoria")!.endereco).toBe("ouvidoria@clinica-a.test");
  });
});

describe("provisionamento idempotente e tratamento de erros do Zoho", () => {
  it("401 interrompe sem insistir e deixa o erro registrado por endereço", async () => {
    const id = (await pool.query(`SELECT id FROM dominios WHERE dominio='clinica-a.test'`)).rows[0].id;
    const z = zohoFalso({ falha: { "atendimento@clinica-a.test": "token" } });
    await d.provisionarDepartamentos({ empresaId: 1, dominioId: id, por: 1, porta: z.porta });
    expect(z.chamadas).toEqual(["caixa:atendimento@clinica-a.test"]);
    expect((await estados(1)).atendimento).toBe("erro");
    expect((await pool.query(`SELECT 1 FROM email_departamento_auditoria WHERE evento='zoho_token'`)).rows.length).toBe(1);
  });
  it("409 vira duplicado_existente; rejeição fica recusada; o resto é criado; senha nunca é guardada", async () => {
    const id = (await pool.query(`SELECT id FROM dominios WHERE dominio='clinica-a.test'`)).rows[0].id;
    const z = zohoFalso({ falha: { "financeiro@clinica-a.test": "duplicado", "agendamento@clinica-a.test": "recusado" } });
    const r = await d.provisionarDepartamentos({ empresaId: 1, dominioId: id, por: 1, porta: z.porta });
    const e = await estados(1);
    expect(e).toMatchObject({ atendimento: "criado", financeiro: "duplicado_existente", ouvidoria: "criado", documentos: "criado", agendamento: "recusado", administrativo: "criado" });
    expect(z.chamadas.some((c) => c.startsWith("alias:documentos@clinica-a.test:"))).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/senha|password/i);
    const todo = JSON.stringify((await pool.query(`SELECT * FROM email_departamento_enderecos`)).rows) + JSON.stringify((await pool.query(`SELECT * FROM email_departamento_auditoria`)).rows);
    expect(todo).not.toMatch(/senha|password/i);
  });
  it("reexecutar não duplica nem recria o que já está criado", async () => {
    const id = (await pool.query(`SELECT id FROM dominios WHERE dominio='clinica-a.test'`)).rows[0].id;
    const z = zohoFalso();
    await d.provisionarDepartamentos({ empresaId: 1, dominioId: id, por: 1, porta: z.porta });
    expect(z.chamadas).toEqual(["alias:agendamento@clinica-a.test:" + (await pool.query(`SELECT zoho_ref FROM email_departamento_enderecos WHERE empresa_id=1 AND departamento_codigo='atendimento'`)).rows[0].zoho_ref]);
    const z2 = zohoFalso();
    await d.provisionarDepartamentos({ empresaId: 1, dominioId: id, por: 1, porta: z2.porta });
    expect(z2.chamadas).toEqual([]);
    expect((await pool.query(`SELECT count(*)::int n FROM email_departamento_enderecos WHERE empresa_id=1`)).rows[0].n).toBe(6);
  });
  it("endereço duplicado entre duas empresas é impedido pelo banco (isolamento)", async () => {
    await d.prepararDepartamentos(2, 1);
    await expect(pool.query(`UPDATE email_departamento_enderecos SET endereco='ouvidoria@clinica-a.test' WHERE empresa_id=2 AND departamento_codigo='ouvidoria'`)).rejects.toThrow();
  });
});

describe("roteamento por destinatário e políticas", () => {
  const para = (a: string) => [["To", `Clínica <${a}>`]] as Array<[string, string]>;
  it("dois tenants e o mesmo remetente: cada tenant só reconhece os próprios endereços", async () => {
    expect((await d.rotearPorDestinatarios(1, ["ouvidoria@clinica-a.test"])).departamento).toBe("ouvidoria");
    expect((await d.rotearPorDestinatarios(2, ["ouvidoria@clinica-a.test"])).departamento).toBeNull();
    expect((await d.rotearPorDestinatarios(1, ["Financeiro@Clinica-A.test"])).departamento).toBe("financeiro"); // duplicado_existente também vale
    expect((await d.rotearPorDestinatarios(1, ["agendamento@clinica-a.test"])).departamento).toBe("agendamento"); // alias criado agora
    expect((await d.rotearPorDestinatarios(1, ["outro@clinica-a.test"])).categoria).toBe("triagem");
  });
  it("ouvidoria: protocolo, alerta à equipe, sem documento e sem envio automático mesmo com a conta liberada", async () => {
    await pool.query(`UPDATE gmail_contas SET envio_automatico=true`);
    const { porta, enviados } = criarPorta("clinica-a@gmail.test", [email("ou1", { de: "ana@exemplo.test", texto: "última nota fiscal, e meu tratamento deu reação", headers: para("ouvidoria@clinica-a.test") })]);
    await g.ingerir(porta);
    const r = await resposta("ou1"); const m = await msgRow("ou1");
    expect(r.itens).toEqual([]); expect(r.texto).toContain("OUV-1-"); expect(r.estado).toBe("pendente_aprovacao");
    expect(r.automatica_permitida).toBe(false); expect(enviados.length).toBe(0);
    expect(m.alerta_equipe).toBe(true); expect(m.departamento).toBe("ouvidoria"); expect(m.protocolo_ouvidoria).toMatch(/^OUV-1-/);
    expect(r.texto).not.toMatch(/nota fiscal|reação/i);
  });
  it("financeiro libera nota fiscal e manda protocolo para a equipe; remetente departamental e thread preservados no envio aprovado", async () => {
    await pool.query(`UPDATE gmail_contas SET envio_automatico=false`);
    const { porta, enviados } = criarPorta("clinica-a@gmail.test", [email("fi1", { de: "ana@exemplo.test", texto: "última nota fiscal e último protocolo", thread: "T-FIN", headers: para("financeiro@clinica-a.test") })]);
    await g.ingerir(porta);
    const r = await resposta("fi1");
    expect(r.itens.map((i: any) => i.resultado)).toEqual(["documento", "equipe"]);
    expect(r.remetente).toBe("financeiro@clinica-a.test");
    await g.enviarResposta(r.id, porta);
    expect(enviados[0].from).toBe("financeiro@clinica-a.test"); expect(enviados[0].threadId).toBe("T-FIN");
  });
  it("documentos libera protocolo (PDF original anexado)", async () => {
    const { porta, enviados } = criarPorta("clinica-a@gmail.test", [email("do1", { de: "ana@exemplo.test", texto: "último protocolo", headers: para("documentos@clinica-a.test") })]);
    await g.ingerir(porta);
    const r = await resposta("do1");
    expect(r.itens[0].resultado).toBe("documento");
    await g.enviarResposta(r.id, porta);
    expect(enviados[0].attachments.some((a: any) => a.contentType === "application/pdf")).toBe(true);
  });
  it("atendimento não entrega documento; desconhecido vai à triagem humana; o From sozinho não dá acesso", async () => {
    const a = criarPorta("clinica-a@gmail.test", [email("at1", { de: "ana@exemplo.test", texto: "último protocolo", headers: para("atendimento@clinica-a.test") }), email("tr1", { de: "ana@exemplo.test", texto: "último protocolo", headers: para("qualquer@clinica-a.test") })]);
    await g.ingerir(a.porta);
    expect((await resposta("at1")).itens.map((i: any) => i.resultado)).toEqual(["equipe"]);
    const t = await resposta("tr1"); const m = await msgRow("tr1");
    expect(t.itens).toEqual([]); expect(m.motivo).toBe("triagem_humana"); expect(t.automatica_permitida).toBe(false);
  });
  it("painel por empresa não mistura endereços nem copia conteúdo clínico", async () => {
    const p1 = await d.painelEmailDepartamentos(1); const p2 = await d.painelEmailDepartamentos(2);
    expect(p1.enderecos.every((e: any) => e.endereco === null || /@clinica-a\.test$/.test(e.endereco))).toBe(true);
    expect(p2.enderecos.every((e: any) => e.endereco === null)).toBe(true);
    expect(JSON.stringify(p1)).not.toMatch(/Protocolo A|NFS-e/);
    await expect(d.solicitarAlteracao(2, "ouvidoria", "ok", 9)).rejects.toThrow("pedido_invalido");
    expect(await d.solicitarAlteracao(2, "ouvidoria", "Trocar a caixa da ouvidoria", 9)).toBeGreaterThan(0);
  });
});
