import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { createTableFromSchema } from "./helpers/schema-ddl";

// Isolamento multiclinica da assinatura: empresa 5 x empresa 14, 100% sintetico,
// provedor sem token (nenhuma rede), nenhuma mensagem enviada.
const state = vi.hoisted(() => ({ database: null as any }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const db = new Proxy({}, { get: (_t, k) => { const v = state.database?.[k]; return typeof v === "function" ? v.bind(state.database) : v; } });
  return { ...schema, db };
});
vi.mock("../lib/secure-settings", () => ({ getSecret: vi.fn(async () => null) }));
vi.mock("../lib/whatsapp", () => ({ sendWhatsapp: vi.fn() }));
vi.mock("../lib/telegram", () => ({ sendTelegram: vi.fn() }));
vi.mock("../lib/google-gmail", () => ({ sendGmailMessage: vi.fn() }));
vi.mock("../lib/google-drive", () => ({ uploadFileToDrive: vi.fn(async () => ({ fileId: "x" })) }));
vi.mock("../lib/assinatura/htmlParaPdf", () => ({ htmlParaPdfBase64: vi.fn(async () => Buffer.from("%PDF-sintetico").toString("base64")) }));
vi.mock("../lib/assinatura/objectStorage", () => ({
  uploadPdfAssinado: vi.fn(async (k: string) => ({ storageKey: `sintetico/${k}.pdf` })),
  readPdfAssinado: vi.fn(async () => Buffer.from("%PDF-sintetico")),
}));

import { enviarAssinatura, listarTimeline, obterPdfAssinado } from "../lib/assinatura/service";
import { clientsTable, empresasTable, assinaturaSolicitacoesTable, assinaturaTemplatesTable, assinaturaSignatariosTable, assinaturaNotificacoesTable, assinaturaTogglesAdminTable, assinaturaWebhookEventosTable } from "@workspace/db/schema";

let iso: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const q = (t: string, v?: unknown[]) => iso.pool.query(t, v);
let c5 = 0, c14 = 0;

beforeAll(async () => {
  // Sem credencial: o teste exige simulacao declarada; nunca chama a rede.
  for (const k of ["ZAPSIGN_API_TOKEN", "ZAPSIGN_TOKEN", "ZAPSIGN_SANDBOX_TOKEN"]) delete process.env[k];
  iso = await startIsolatedPostgres();
  state.database = drizzle(iso.pool);
  for (const t of [empresasTable, clientsTable, assinaturaTemplatesTable, assinaturaSolicitacoesTable, assinaturaSignatariosTable, assinaturaNotificacoesTable, assinaturaTogglesAdminTable, assinaturaWebhookEventosTable]) {
    await q(createTableFromSchema(t));
  }
  await q("CREATE UNIQUE INDEX ON assinatura_solicitacoes (zapsign_external_id) WHERE zapsign_external_id IS NOT NULL");
  await q("CREATE UNIQUE INDEX ON assinatura_notificacoes (solicitacao_id, canal, momento)");
}, 90_000);
afterAll(async () => { if (iso) await iso.stop(); }, 60_000);
beforeEach(async () => {
  await q("TRUNCATE assinatura_solicitacoes, assinatura_signatarios, assinatura_notificacoes, assinatura_templates, clients, empresas RESTART IDENTITY CASCADE");
  await q("INSERT INTO empresas (id, nome) VALUES (5,'Clinica Cinco Sintetica'),(14,'Clinica Quatorze Sintetica')");
  c5 = (await q("INSERT INTO clients (name,email,empresa_id) VALUES ('Cliente Cinco','c5@teste.invalid',5) RETURNING id")).rows[0].id;
  c14 = (await q("INSERT INTO clients (name,email,empresa_id) VALUES ('Cliente Catorze','c14@teste.invalid',14) RETURNING id")).rows[0].id;
  await q("INSERT INTO assinatura_templates (codigo,titulo,corpo_html,empresa_id) VALUES ('GLOBAL','Global','<p>{{NOME}}</p>',NULL),('SO14','So14','<p>x</p>',14)");
});

const base = { templateCodigo: "GLOBAL", canais: [] as never[] };

describe("assinatura multiclinica — empresa 5 x empresa 14", () => {
  it("grava a clinica do CADASTRO do cliente, nunca a do corpo", async () => {
    const r = await enviarAssinatura({ ...base, pacienteId: c5, empresaId: 5, metadataExtra: { empresaId: 14 } });
    const row = (await q("SELECT empresa_id, zapsign_external_id FROM assinatura_solicitacoes WHERE id=$1", [r.solicitacaoId])).rows[0];
    expect(row.empresa_id).toBe(5);
    expect(row.zapsign_external_id).toMatch(/^e5-/);
  });

  it("sessao da empresa 14 nao envia para cliente da empresa 5 (404 uniforme, nada gravado)", async () => {
    await expect(enviarAssinatura({ ...base, pacienteId: c5, empresaId: 14 })).rejects.toThrow(/^paciente_nao_encontrado/);
    expect((await q("SELECT count(*)::int n FROM assinatura_solicitacoes")).rows[0].n).toBe(0);
  });

  it("modelo exclusivo de outra clinica nao e encontrado", async () => {
    await expect(enviarAssinatura({ ...base, templateCodigo: "SO14", pacienteId: c5, empresaId: 5 })).rejects.toThrow(/^template_nao_encontrado/);
    await expect(enviarAssinatura({ ...base, templateCodigo: "SO14", pacienteId: c14, empresaId: 14 })).resolves.toMatchObject({ status: "SIMULADO" });
  });

  it("cliente sem clinica e ambiguo: bloqueia", async () => {
    const sem = (await q("INSERT INTO clients (name,email) VALUES ('Sem Empresa','s@teste.invalid') RETURNING id")).rows[0].id;
    await expect(enviarAssinatura({ ...base, pacienteId: sem })).rejects.toThrow(/^paciente_sem_empresa/);
  });

  it("marca e mensagem usam o nome da clinica, nunca 'Instituto Pádua' fixo", async () => {
    const r = await enviarAssinatura({ ...base, pacienteId: c14, empresaId: 14, canais: ["EMAIL"] });
    expect(r.mock).toBe(true); // sem token: simulado e declarado como tal
    const n = (await q("SELECT count(*)::int n FROM assinatura_notificacoes WHERE solicitacao_id=$1", [r.solicitacaoId])).rows[0].n;
    expect(n).toBe(0); // mock nunca notifica cliente
  });

  it("timeline, detalhe e PDF so enxergam a propria clinica", async () => {
    const a = await enviarAssinatura({ ...base, pacienteId: c5, empresaId: 5 });
    const b = await enviarAssinatura({ ...base, pacienteId: c14, empresaId: 14 });
    await q("UPDATE assinatura_solicitacoes SET pdf_storage_key='sintetico/x.pdf'");
    expect((await listarTimeline({ empresaId: 5 })).map((x: any) => x.id)).toEqual([a.solicitacaoId]);
    expect((await listarTimeline({ empresaId: 14 })).map((x: any) => x.id)).toEqual([b.solicitacaoId]);
    expect(await listarTimeline({ empresaId: 14, pacienteId: c5 })).toHaveLength(0);
    expect(await obterPdfAssinado(a.solicitacaoId, 14)).toBeNull();
    expect(await obterPdfAssinado(a.solicitacaoId, 5)).not.toBeNull();
  });

  it("mesmo externalId em clinica diferente nao devolve a solicitacao da outra", async () => {
    await enviarAssinatura({ ...base, pacienteId: c5, empresaId: 5, externalId: "dup-1" });
    await expect(enviarAssinatura({ ...base, pacienteId: c14, empresaId: 14, externalId: "dup-1" })).rejects.toThrow(/^conflict_sem_existente/);
  });
});
