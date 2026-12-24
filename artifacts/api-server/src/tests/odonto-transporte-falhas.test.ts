import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import http from "node:http";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { ErroTransporte, transporteReal, ORIGENS_OFICIAIS, classificarOrigem, type PedidoTransporte, type ServicoIA } from "../lib/odonto-ia/transportes";

/**
 * PX-E1-24H-L10 (correção offline): prova do transporte contra um SERVIDOR LOCAL DE FALHAS. Nenhum provedor real, nenhum custo, nenhum banco.
 * Contrato provado para Gemini (@google/genai), Claude (SDK da Anthropic) e OpenAI (HTTP):
 *  - exatamente UM envio por pedido (nenhum retry escondido do SDK);
 *  - rejeição explícita (400, 401, 403, 404, 422, 429) mantém o status e é DEFINITIVA (a reserva pode voltar);
 *  - 408, 409, 500, 502, 503, 504 e queda de conexão são INCERTOS (a reserva permanece);
 *  - fora da origem oficial e sem a permissão local de teste: bloqueado ANTES de qualquer rede.
 */
const requireCjs = createRequire(import.meta.url);
type Acao = { tipo: "status"; codigo: number } | { tipo: "derrubar" } | { tipo: "pendurar" } | { tipo: "ok" };
let acao: Acao = { tipo: "ok" };
const recebidos: string[] = [];
let servidor: http.Server, base = "";
const ENV_SALVO: Record<string, string | undefined> = {};
const SERVICOS: ServicoIA[] = ["gemini", "anthropic", "openai"];

const OK: Record<string, unknown> = {
  gemini: { candidates: [{ content: { role: "model", parts: [{ text: "{}" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 }, modelVersion: "gemini-resolvido", responseId: "resp-gem" },
  anthropic: { id: "msg-1", type: "message", role: "assistant", model: "claude-resolvido", content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } },
  openai: { id: "chat-1", object: "chat.completion", model: "gpt-resolvido", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "{}" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } },
};
const servicoDa = (url: string): string => (url.includes("generateContent") ? "gemini" : url.endsWith("/messages") ? "anthropic" : "openai");

beforeAll(async () => {
  process.env.PADAXOR_AI_BYPASS = "true";
  servidor = http.createServer((req, res) => {
    req.on("data", () => undefined);
    req.on("end", () => {
      recebidos.push(`${req.method} ${req.url}`);
      if (acao.tipo === "derrubar") { req.socket.destroy(); return; }
      if (acao.tipo === "pendurar") return; // nunca responde
      if (acao.tipo === "status") { res.writeHead(acao.codigo, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { message: `falha simulada ${acao.codigo}`, code: acao.codigo } })); return; }
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(OK[servicoDa(req.url ?? "")]));
    });
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
  for (const s of SERVICOS) for (const k of ["API_KEY", "BASE_URL"]) { const n = `AI_INTEGRATIONS_${s.toUpperCase()}_${k}`; ENV_SALVO[n] = process.env[n]; process.env[n] = k === "API_KEY" ? "chave-sintetica-local" : base; }
  ENV_SALVO.PADAXOR_AI_BYPASS_ANTES = "x";
});
afterAll(() => {
  for (const [k, v] of Object.entries(ENV_SALVO)) { if (k === "PADAXOR_AI_BYPASS_ANTES") continue; if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  servidor?.closeAllConnections?.(); servidor?.close();
});
beforeEach(() => { recebidos.length = 0; acao = { tipo: "ok" }; });

const pedido = (sinal: AbortSignal = new AbortController().signal): PedidoTransporte => ({ empresaId: 5, modelo: "modelo-x", sistema: "s", usuario: "u", imagens: [], maxTokens: 64, sinal });
const falha = async (s: ServicoIA, sinal?: AbortSignal): Promise<ErroTransporte> => {
  try { await transporteReal(s, true)(pedido(sinal)); } catch (e) { expect(e).toBeInstanceOf(ErroTransporte); return e as ErroTransporte; }
  throw new Error("era esperado erro");
};

describe("transporte de IA — servidor local de falhas (sem provedor real, sem custo)", () => {
  const versaoSdk = (): string => JSON.parse(readFileSync(requireCjs.resolve("@google/genai").replace(/dist[\\/].*$/, "package.json"), "utf8")).version;
  it("versão do SDK da Gemini testada: 1.52.0 (se mudar, esta prova precisa ser repetida)", () => {
    expect(versaoSdk()).toBe("1.52.0");
  });

  it("EVIDÊNCIA DO DEFEITO ANTIGO: com retryOptions { attempts: 1 } o SDK perde o status (429 vira Error genérico, 400 vira AbortError); sem a opção o status chega", async () => {
    const { GoogleGenAI } = await import("@google/genai");
    const chamar = async (comOpcao: boolean, codigo: number) => {
      acao = { tipo: "status", codigo }; recebidos.length = 0;
      const ai = new GoogleGenAI({ apiKey: "chave-sintetica-local", httpOptions: { apiVersion: "", baseUrl: base, ...(comOpcao ? { retryOptions: { attempts: 1 } } : {}) } });
      try { await ai.models.generateContent({ model: "m", contents: [{ role: "user", parts: [{ text: "x" }] }] }); } catch (e: any) { return { status: e?.status ?? null, msg: String(e?.message ?? "").slice(0, 80), envios: recebidos.length }; }
      throw new Error("era esperado erro");
    };
    const antigo429 = await chamar(true, 429), antigo400 = await chamar(true, 400), novo429 = await chamar(false, 429), novo400 = await chamar(false, 400);
    expect(antigo429.status).toBeNull(); expect(antigo429.msg).toMatch(/Retryable HTTP Error/);
    expect(antigo400.status).toBeNull(); expect(antigo400.msg).toMatch(/Non-retryable exception/);
    expect(novo429.status).toBe(429); expect(novo400.status).toBe(400);
    expect([antigo429.envios, antigo400.envios, novo429.envios, novo400.envios]).toEqual([1, 1, 1, 1]);
  });

  for (const s of SERVICOS) {
    describe(s, () => {
      it("sucesso: UM envio e recibo real (id, modelo resolvido, tokens)", async () => {
        const r = await transporteReal(s, true)(pedido());
        expect(recebidos.length).toBe(1);
        expect(r.reciboId).toBeTruthy(); expect(r.modeloResolvido).toMatch(/resolvido/); expect(r.tokensEntrada).toBe(10); expect(r.tokensSaida).toBe(5);
      });

      for (const codigo of [400, 401, 403, 404, 422, 429]) {
        it(`rejeição explícita ${codigo}: status preservado, DEFINITIVO e exatamente UM envio`, async () => {
          acao = { tipo: "status", codigo };
          const e = await falha(s);
          expect(e.http).toBe(codigo); expect(e.definitivo).toBe(true); expect(recebidos.length).toBe(1);
        });
      }

      for (const codigo of [408, 409, 500, 502, 503, 504]) {
        it(`${codigo}: INCERTO (pode ter processado), status preservado e exatamente UM envio`, async () => {
          acao = { tipo: "status", codigo };
          const e = await falha(s);
          expect(e.http).toBe(codigo); expect(e.definitivo).toBe(false); expect(recebidos.length).toBe(1);
        });
      }

      it("conexão derrubada depois do envio: INCERTO, sem status e exatamente UM envio", async () => {
        acao = { tipo: "derrubar" };
        const e = await falha(s);
        expect(e.definitivo).toBe(false); expect(e.http).toBeUndefined(); expect(recebidos.length).toBe(1);
      });

      it("sem resposta até o prazo (abort): INCERTO e exatamente UM envio", async () => {
        acao = { tipo: "pendurar" };
        const ac = new AbortController(); setTimeout(() => ac.abort(), 600);
        const e = await falha(s, ac.signal);
        expect(e.definitivo).toBe(false); expect(recebidos.length).toBe(1);
      });
    });
  }

  it("bloqueio de produção e de destino não oficial: nada sai pela rede", async () => {
    for (const s of SERVICOS) {
      // 1) ambiente de produção: a lista de origens oficiais é vazia, o destino local nunca é oficial
      expect(ORIGENS_OFICIAIS.producao).toEqual({});
      expect(classificarOrigem(s, { ...process.env, REPLIT_DEPLOYMENT: "1" }).tipo).toBe("nao_oficial");
      // 2) sem a permissão local de teste, o transporte recusa ANTES da rede (definitivo)
      let erro: ErroTransporte | null = null;
      try { await transporteReal(s, false)(pedido()); } catch (e) { erro = e as ErroTransporte; }
      expect(erro).toBeInstanceOf(ErroTransporte); expect(erro!.definitivo).toBe(true); expect(erro!.message).toMatch(/não é uma origem oficial autorizada/);
    }
    expect(recebidos.length).toBe(0);
  });
});
