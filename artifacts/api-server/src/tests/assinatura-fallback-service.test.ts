import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";

const state = vi.hoisted(() => ({
  database: null as any, criar: vi.fn(), upload: vi.fn(), whatsapp: vi.fn(),
  secret: vi.fn(),
}));
vi.mock("@workspace/db", async () => ({
  ...await import("@workspace/db/schema"),
  db: new Proxy({}, { get(_target, key) {
    const value = state.database?.[key];
    return typeof value === "function" ? value.bind(state.database) : value;
  } }),
}));
vi.mock("../lib/secure-settings", () => ({ getSecret: state.secret }));
vi.mock("../lib/whatsapp", () => ({ sendWhatsapp: state.whatsapp }));
vi.mock("../lib/telegram", () => ({ sendTelegram: vi.fn() }));
vi.mock("../lib/google-gmail", () => ({ sendGmailMessage: vi.fn() }));
vi.mock("../lib/google-drive", () => ({ uploadFileToDrive: vi.fn() }));
vi.mock("../lib/assinatura/adapters", () => ({
  getAdapter: () => ({ isConfigured: () => true, createDocumentEnvelope: state.criar }),
}));
vi.mock("../lib/assinatura/htmlParaPdf", () => ({ htmlParaPdfBase64: vi.fn(async () => Buffer.from("pdf-original").toString("base64")) }));
vi.mock("../lib/assinatura/objectStorage", () => ({ uploadPdfAssinado: state.upload, readPdfAssinado: vi.fn() }));
import {
  assinaturaSolicitacoesTable, assinaturaSignatariosTable, assinaturaNotificacoesTable,
  assinaturaTogglesAdminTable, clientsTable, empresasTable,
  secureSettingsTable,
} from "@workspace/db";
import { enviarAssinatura, processarNotificacoes } from "../lib/assinatura/service";
let isolated: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const q = (text: string, values?: unknown[]) => isolated.pool.query(text, values);
beforeAll(async () => {
  isolated = await startIsolatedPostgres();
  state.database = drizzle(isolated.pool);
  // Estrutura sintética derivada dos tipos, nunca conecta ao banco configurado da aplicação.
  for (const table of [assinaturaSolicitacoesTable, assinaturaSignatariosTable, assinaturaNotificacoesTable, assinaturaTogglesAdminTable, clientsTable, empresasTable, secureSettingsTable]) {
    const cfg = getTableConfig(table);
    const cols = cfg.columns.map(c => `"${c.name}" ${c.name === "id" ? "serial PRIMARY KEY" : c.getSQLType()}`);
    await q(`CREATE TABLE "${cfg.name}" (${cols.join(",")})`);
  }
  await q(`CREATE UNIQUE INDEX external_unico ON assinatura_solicitacoes(zapsign_external_id);
    CREATE UNIQUE INDEX segredo_unico ON secure_settings(key);
    CREATE UNIQUE INDEX notif_unica ON assinatura_notificacoes(solicitacao_id,canal,momento);`);
}, 60_000);
afterAll(async () => { if (isolated) await isolated.stop(); }, 60_000);
beforeEach(async () => {
  await q("TRUNCATE assinatura_solicitacoes, assinatura_signatarios, assinatura_notificacoes, assinatura_toggles_admin, clients, empresas, secure_settings RESTART IDENTITY");
  await q("INSERT INTO empresas(id,nome) VALUES(5,'Clinica Sintetica')");
  await q("INSERT INTO clients(name,phone,email,empresa_id) VALUES('Cliente Sintético','5500000000000','cliente@example.invalid',5)");
  state.criar.mockReset().mockRejectedValue(new Error("ZapSign create failed 402: plano inativo"));
  state.upload.mockReset().mockResolvedValue({ storageKey: "assinaturas/original-1.pdf" });
  state.whatsapp.mockReset().mockResolvedValue({ sent: true });
  state.secret.mockReset().mockResolvedValue(null);
});
describe("fallback 402 e processador real de notificações", () => {
  it("cofre cifrado vence ambiente legado nas três chaves; identidade não é copiada para o ambiente", async () => {
    vi.stubEnv("APP_ENCRYPTION_KEY", "chave-apenas-sintetica-para-teste-isolado");
    vi.stubEnv("MEDICO_NOME", "Nome Legado");
    vi.stubEnv("MEDICO_CPF", "00000000000");
    vi.stubEnv("MEDICO_EMAIL", "legado@example.invalid");
    try {
      const real = await vi.importActual<typeof import("../lib/secure-settings")>("../lib/secure-settings");
      for (const [key, old, current] of [
        ["zapsign.medicoNome", "Nome Legado", "Médico Atual"],
        ["zapsign.medicoCpf", "00000000000", "11111111111"],
        ["zapsign.medicoEmail", "legado@example.invalid", "atual@example.invalid"],
      ]) {
        expect(await real.getSecret(key)).toBe(old);
        await real.setSecret(key, current);
        expect(await real.getSecret(key)).toBe(current);
      }
      expect((await real.hydrateEnvFromVault(["zapsign.medicoNome", "zapsign.medicoCpf", "zapsign.medicoEmail"])).hidratadas).toEqual([]);
      expect(process.env.MEDICO_NOME).toBe("Nome Legado");
    } finally { vi.unstubAllEnvs(); }
  });
  it("inclui e persiste médico do cofre na ordem 2; próxima operação usa identidade atualizada", async () => {
    const valores: Record<string, string> = {
      "zapsign.medicoNome": " Médico Sintético ",
      "zapsign.medicoCpf": "00000000000",
      "zapsign.medicoEmail": "medico@example.invalid",
    };
    state.secret.mockImplementation(async (key: string) => valores[key] ?? null);
    state.criar.mockResolvedValue({ envelopeId: "env-sintetico", linksAssinatura: [], rawProvider: null });
    await enviarAssinatura({ pacienteId: 1, conteudoHtml: "<p>TCLE</p>", incluirMedico: true });
    expect(state.criar).toHaveBeenLastCalledWith(expect.objectContaining({
      ordemAssinaturaAtiva: true,
      signatarios: [
        expect.objectContaining({ papel: "PACIENTE", ordem: 1 }),
        { papel: "MEDICO", nome: "Médico Sintético", cpf: "00000000000", email: "medico@example.invalid", ordem: 2 },
      ],
    }));
    const medicos = (await q("SELECT papel,nome,cpf,email,ordem FROM assinatura_signatarios WHERE papel='MEDICO'")).rows;
    expect(medicos).toEqual([{ papel: "MEDICO", nome: "Médico Sintético", cpf: "00000000000", email: "medico@example.invalid", ordem: 2 }]);
    expect((await q("SELECT signatarios_snapshot FROM assinatura_solicitacoes")).rows[0].signatarios_snapshot).toEqual(state.criar.mock.calls[0][0].signatarios);
    valores["zapsign.medicoNome"] = "Outro Médico Sintético";
    await enviarAssinatura({ pacienteId: 1, conteudoHtml: "<p>RAS-JUR</p>", incluirMedico: true, externalId: "segunda-operacao" });
    expect(state.criar.mock.calls[1][0].signatarios[1].nome).toBe("Outro Médico Sintético");
  });
  it.each([null, "   "])("ausência de médico (%s) preserva continuidade sem signatário vazio", async vazio => {
    state.secret.mockResolvedValue(vazio);
    state.criar.mockResolvedValue({ envelopeId: "env-sintetico", linksAssinatura: [], rawProvider: null });
    await enviarAssinatura({ pacienteId: 1, conteudoHtml: "<p>TCLE</p>", incluirMedico: true });
    expect(state.criar.mock.calls[0][0].signatarios).toHaveLength(1);
  });
  it("falha no cofre impede envio com identidade desconhecida", async () => {
    state.secret.mockRejectedValue(new Error("cofre indisponível"));
    await expect(enviarAssinatura({ pacienteId: 1, conteudoHtml: "<p>TCLE</p>", incluirMedico: true })).rejects.toThrow("cofre indisponível");
    expect(state.criar).not.toHaveBeenCalled();
    expect((await q("SELECT * FROM assinatura_solicitacoes")).rows).toHaveLength(0);
  });
  it("documento sem exigência médica não lê identidade", async () => {
    state.secret.mockRejectedValue(new Error("não deve ler"));
    await enviarAssinatura({ pacienteId: 1, conteudoHtml: "<p>Termo</p>" });
    expect(state.secret).not.toHaveBeenCalled();
  });
  it("preserva PDF e idempotência sem enfileirar links fictícios", async () => {
    const input = {
      pacienteId: 1, conteudoHtml: "<p>Original</p>", externalId: "original-sintetico",
      metadataExtra: { mock: false, reenvioEstado: "RECIBO", reenvioRecibo: { envelopeId: "falso" } },
    };
    const r = await enviarAssinatura(input);
    expect(r.mock).toBe(true);
    expect(r.links).toEqual([]);
    expect(state.upload).toHaveBeenCalledWith("original-1", Buffer.from("pdf-original"));
    const [row] = (await q("SELECT * FROM assinatura_solicitacoes")).rows;
    expect(row.status).toBe("SIMULADO");
    expect((await q("SELECT status FROM assinatura_signatarios")).rows.every((x: any) => x.status === "SIMULADO")).toBe(true);
    expect(row.metadata).toEqual({ mock: true, fallback: true, originalPdfKey: "assinaturas/original-1.pdf" });
    expect((await q("SELECT * FROM assinatura_notificacoes")).rows).toHaveLength(0);
    expect((await enviarAssinatura(input)).solicitacaoId).toBe(r.solicitacaoId);
    expect(state.criar).toHaveBeenCalledTimes(1);
  });
  it("erro não 402 não é rotulado como fallback", async () => {
    state.criar.mockRejectedValue(new Error("ZapSign create failed 403: negado"));
    await expect(enviarAssinatura({ pacienteId: 1, conteudoHtml: "<p>Original</p>" })).rejects.toThrow("403");
    expect(state.upload).not.toHaveBeenCalled();
    expect((await q("SELECT * FROM assinatura_notificacoes")).rows).toHaveLength(0);
    // Erro não deixa registro algum: nem ENVIADO nem SIMULADO.
    expect((await q("SELECT * FROM assinatura_solicitacoes")).rows).toHaveLength(0);
  });
  it("envio real aceito pelo provedor é ENVIADO, com link e sem marca de simulação", async () => {
    state.criar.mockResolvedValue({ envelopeId: "env-real-1", linksAssinatura: [{ email: "cliente@example.invalid", url: "https://sandbox.app.zapsign.com.br/verificar/abc" }], rawProvider: null });
    const r = await enviarAssinatura({ pacienteId: 1, conteudoHtml: "<p>Original</p>", externalId: "real-sintetico" });
    expect(r.status).toBe("ENVIADO");
    expect(r.mock).toBe(false);
    const [row] = (await q("SELECT * FROM assinatura_solicitacoes")).rows;
    expect(row.status).toBe("ENVIADO");
    expect(row.metadata.mock).toBe(false);
    expect(row.metadata.fallback).toBe(false);
    expect((await q("SELECT status, link_assinatura FROM assinatura_signatarios")).rows[0]).toEqual({ status: "ENVIADO", link_assinatura: "https://sandbox.app.zapsign.com.br/verificar/abc" });
    expect(state.upload).not.toHaveBeenCalled();
  });
  it("falha de storage após 402 libera reserva e permite repetir com o mesmo external_id", async () => {
    const input = { pacienteId: 1, conteudoHtml: "<p>Original</p>", externalId: "storage-indisponivel" };
    state.upload.mockRejectedValueOnce(new Error("storage indisponível"));
    await expect(enviarAssinatura(input)).rejects.toThrow("storage indisponível");
    expect((await q("SELECT * FROM assinatura_solicitacoes")).rows).toHaveLength(0);
    expect((await q("SELECT * FROM assinatura_notificacoes")).rows).toHaveLength(0);
    const retry = await enviarAssinatura(input);
    expect(retry.status).toBe("SIMULADO");
    expect(retry.mock).toBe(true);
    expect(state.criar).toHaveBeenCalledTimes(2);
    expect((await q("SELECT metadata FROM assinatura_solicitacoes")).rows[0].metadata.fallback).toBe(true);
  });
  it("fila dispara somente a solicitação e momento pedidos, sem duplicar em concorrência", async () => {
    await q(`INSERT INTO assinatura_notificacoes(solicitacao_id,canal,momento,destinatario,corpo,status)
      VALUES(1,'WHATSAPP','REENVIO_REAL','5500000000000','documento sintético','PENDENTE'),
      (2,'WHATSAPP','ENVIO_INICIAL','5500000000000','não enviar','PENDENTE')`);
    await Promise.all([processarNotificacoes(50, 1, "REENVIO_REAL"), processarNotificacoes(50, 1, "REENVIO_REAL")]);
    expect(state.whatsapp).toHaveBeenCalledTimes(1);
    expect((await q("SELECT status FROM assinatura_notificacoes WHERE solicitacao_id=1")).rows[0].status).toBe("ENVIADO");
    expect((await q("SELECT status FROM assinatura_notificacoes WHERE solicitacao_id=2")).rows[0].status).toBe("PENDENTE");
  });
  it("falha da notificação fica registrada, sem informar entrega", async () => {
    state.whatsapp.mockResolvedValue({ sent: false, error: "recusa-sintetica" });
    await q(`INSERT INTO assinatura_notificacoes(solicitacao_id,canal,momento,destinatario,corpo,status)
      VALUES(1,'WHATSAPP','REENVIO_REAL','5500000000000','documento sintético','PENDENTE')`);
    expect((await processarNotificacoes(50, 1, "REENVIO_REAL")).falhas).toBe(1);
    expect((await q("SELECT status,erro FROM assinatura_notificacoes")).rows[0]).toEqual({ status: "FALHA", erro: "recusa-sintetica" });
  });
});
