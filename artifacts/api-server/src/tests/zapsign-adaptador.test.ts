import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZapsignAdapter, classificarAmbienteZapsign, interpretarEstadoZapsign } from "../lib/assinatura/adapters";

// Provedor 100% simulado: nenhuma chamada de rede real, token sintético.
const base = { signers: [], base64: "x" };
describe("ZapSign — ambiente, token e webhook (sem rede real)", () => {
  const ant = { ...process.env };
  beforeEach(() => {
    process.env["ZAPSIGN_API_TOKEN"] = "token-sintetico";
    process.env["ZAPSIGN_WEBHOOK_SECRET"] = "segredo-sintetico";
    delete process.env["ZAPSIGN_BASE_URL"];
  });
  afterEach(() => { process.env = { ...ant }; vi.unstubAllGlobals(); });

  it("classifica o endereço e bloqueia escrita quando servidor não-produção aponta para produção", () => {
    expect(classificarAmbienteZapsign("https://api.zapsign.com.br", false)).toMatchObject({ tipo: "producao", escritaBloqueada: true });
    expect(classificarAmbienteZapsign("https://api.zapsign.com.br", true)).toMatchObject({ escritaBloqueada: false, alerta: null });
    expect(classificarAmbienteZapsign("https://sandbox.api.zapsign.com.br", false)).toMatchObject({ tipo: "sandbox", escritaBloqueada: false });
    expect(classificarAmbienteZapsign("https://sandbox.api.zapsign.com.br", true).alerta).toMatch(/SANDBOX/);
  });

  it("criar envelope a partir de desenvolvimento apontando para produção é recusado ANTES de qualquer rede", async () => {
    process.env["NODE_ENV"] = "development";
    process.env["ZAPSIGN_BASE_URL"] = "https://api.zapsign.com.br";
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    await expect(new ZapsignAdapter().createDocumentEnvelope({ ...base, templateCodigo: "T", conteudoHtml: "<p/>", signatarios: [], hashOriginal: "h" } as never))
      .rejects.toThrow(/escrita bloqueada/);
    expect(await new ZapsignAdapter().reentregarWebhook("DOC")).toMatchObject({ ok: false });
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    [200, "valido"], [401, "invalido"], [403, "acesso_negado"], [500, "indisponivel"],
  ])("verificarToken: HTTP %i vira %s e nunca devolve o valor do token", async (http, estado) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: http })));
    const r = await new ZapsignAdapter().verificarToken();
    expect(r.estado).toBe(estado);
    expect(JSON.stringify(r)).not.toContain("token-sintetico");
  });

  it("verificarToken sem token: ausente, sem rede", async () => {
    delete process.env["ZAPSIGN_API_TOKEN"]; delete process.env["ZAPSIGN_TOKEN"];
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect((await new ZapsignAdapter().verificarToken()).estado).toBe("ausente");
    expect(f).not.toHaveBeenCalled();
  });

  it("verificarToken e consulta de documento só usam GET", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ status: "signed", signers: [{ status: "signed" }], signed_file: "u" }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const a = new ZapsignAdapter();
    await a.verificarToken();
    const c = await a.consultarDocumentoLeitura("DOC");
    expect(c).toMatchObject({ status: "signed", assinantesAssinados: 1, temArquivoAssinado: true });
    for (const call of f.mock.calls as unknown as unknown[][]) expect((call[1] as RequestInit).method ?? "GET").toBe("GET");
  });

  it("webhook: segredo correto em x-paxter-secret ou Authorization Bearer; errado ou ausente recusa", async () => {
    const a = new ZapsignAdapter(); const corpo = Buffer.from('{"token":"D","event_type":"doc_signed"}');
    expect((await a.handleWebhook(corpo, { "x-paxter-secret": "segredo-sintetico" })).signatureValid).toBe(true);
    expect((await a.handleWebhook(corpo, { authorization: "Bearer segredo-sintetico" })).signatureValid).toBe(true);
    expect((await a.handleWebhook(corpo, { authorization: "Bearer errado" })).signatureValid).toBe(false);
    expect((await a.handleWebhook(corpo, {})).signatureValid).toBe(false);
  });

  it("produção é fail-closed: sem segredo recusa; DEV_BYPASS é ignorado", async () => {
    process.env["NODE_ENV"] = "production";
    delete process.env["ZAPSIGN_WEBHOOK_SECRET"]; delete process.env["ZAPSIGN_WEBHOOK_SECRET_NEXT"];
    process.env["ZAPSIGN_WEBHOOK_DEV_BYPASS"] = "true";
    const a = new ZapsignAdapter(); const corpo = Buffer.from("{}");
    expect((await a.handleWebhook(corpo, {})).signatureValid).toBe(false);
    process.env["ZAPSIGN_WEBHOOK_SECRET"] = "s";
    expect((await a.handleWebhook(corpo, {})).signatureValid).toBe(false);
  });

  it("mapa de estados da ZapSign", () => {
    expect(interpretarEstadoZapsign("signed")).toBe("CONCLUIDO");
    expect(interpretarEstadoZapsign("pending")).toBe("ENVIADO");
    expect(interpretarEstadoZapsign("refused")).toBe("REJEITADO");
    expect(interpretarEstadoZapsign(null)).toBe("DESCONHECIDO");
  });
});
