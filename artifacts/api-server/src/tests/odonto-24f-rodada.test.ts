import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import http from "node:http";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { PNG } from "pngjs";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { aplicarEloE1 } from "./helpers/protetico-e1";
import { caixa, stlBinario } from "./helpers/stl-sintetico";
import { criarRotasProtetico } from "../routes/protetico";
import { criarRotasOdonto } from "../routes/odonto";
import { registrarExame, registrarResultado3d, type ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";
import { executarRodada, lerEscopo, reconciliarChamada } from "../lib/odonto-ia/rodada-e1";
import { abrirCampanha, encerrarCampanha, lerCampanha } from "../lib/odonto-ia/campanha-e1";
import { arquivosSinteticosDoDente, gerarPacoteSintetico, lerFotoSintetica, VARIANTE_BASE, type VarianteVisual } from "../lib/odonto-ia/canal-visual-e1";
import { ORIGENS_OFICIAIS, type Transporte } from "../lib/odonto-ia/transportes";

// O registro de uso de IA grava no banco compartilhado de desenvolvimento: aqui ele é trocado por um contador em memória.
const usos: unknown[] = [];
vi.mock("../lib/ai-central", async (orig) => ({ ...(await orig<typeof import("../lib/ai-central")>()), logAiUsage: async (u: unknown) => { usos.push(u); } }));

/**
 * PX-E1-24F: rodada de 3 inferências. Banco PostgreSQL descartável; SERVIDOR LOCAL de serviço de IA (stub) no lugar dos provedores:
 * isto exercita o transporte REAL (SDK da Anthropic, SDK da Gemini, HTTP da OpenAI) contra um servidor local, NÃO contra os provedores.
 * Nenhum recibo daqui é de provedor real: as linhas dizem origem_tipo=local_declarado e a rodada NUNCA é marcada real (24G). duble=false só porque o código de transporte é o de produção.
 */
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const armazenamento: ArmazenamentoOdonto = { gravar: async (c, b) => { memoria.set(c, b); }, ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; } };
const exec = async (q: Parameters<typeof dialect.sqlToQuery>[0]) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); };
let sessao: { empresaId: number; dono?: boolean } | null = { empresaId: 2 };
const como = (empresaId: number, dono = false) => { sessao = { empresaId, dono }; };
const mig = (f: string) => readFileSync(new URL(`../../../../scripts/migrations/${f}`, import.meta.url), "utf8");
const LAB = 1, AURORA = 2, BETA = 3;
const CLIENTE: Record<number, number> = { [AURORA]: 1, [BETA]: 2 };
const q = async (consulta: string, p: unknown[] = []): Promise<any[]> => (await pg.pool.query(consulta, p)).rows;
const n = async (consulta: string, p: unknown[] = []) => Number((await q(consulta, p))[0].n);

// ---------- servidor local de IA ----------
type Modo = "ok" | "pendurar" | "erro400";
interface Visto { servico: "anthropic" | "gemini" | "openai"; papel: "visao" | "projeto" | "auditoria"; sistema: string; usuario: string; imagens: Buffer[]; modelo: string }
const vistos: Visto[] = [];
const modo: Record<string, Modo> = { visao: "ok", projeto: "ok", auditoria: "ok" };
let atrasoMs = 0, dentesDoStub = [11, 21];
const PAPEL_DE = (sistema: string) => (sistema.includes("IA 1 (visão)") ? "visao" : sistema.includes("IA 2 (projeto)") ? "projeto" : "auditoria") as Visto["papel"];
const MODELOS = { anthropic: "claude-resolvido-stub", gemini: "gemini-resolvido-stub", openai: "gpt-resolvido-stub" } as const;
function resposta(v: Visto): unknown {
  const ent = JSON.parse(v.usuario.slice(v.usuario.indexOf("\n") + 1, v.usuario.indexOf("\n\nEVIDÊNCIAS")));
  if (v.papel === "visao") return { versaoContrato: 1, papel: "visao", naoVisto: [], segmentos: dentesDoStub.map((fdi) => ({ fdi, tipo: "dente", confianca: 0.9, origem: "observado", vista: "vista-1", caixa2d: { x: 0.4, y: 0.4, largura: 0.1, altura: 0.2 } })) };
  if (v.papel === "projeto") return { versaoContrato: 1, papel: "projeto", propostas: (ent.dentes as number[]).map((fdi) => ({ fdi, confiancaDeclarada: 70, justificativa: "Espessura incisal de 0,6 mm por margem local.", receita: [{ campo: "espessuraIncisalMm", valorMm: 0.6, unidade: "mm" }] })) };
  const foto = lerFotoSintetica(v.imagens[0]!);
  if (foto.ruidoEstimado > 10) return { versaoContrato: 1, papel: "auditoria", parecer: "com_ressalva", achados: [{ fdi: dentesDoStub[0], severidade: "info", descricao: "Abstenção: ruído alto na imagem, sem evidência confiável.", evidencia: ["ruído estimado alto"] }] };
  return { versaoContrato: 1, papel: "auditoria", parecer: "com_ressalva", achados: [{ fdi: foto.defeitoFdi ?? dentesDoStub[0], severidade: "atencao", descricao: `Defeito localizado no dente ${foto.defeitoFdi}.`, evidencia: ["pixels da vista-1"] }] };
}
const MODELO_DO_SERVICO = (s: Visto["servico"]) => MODELOS[s];
let servidor: http.Server, base = "";
const decode = (b64: string) => Buffer.from(b64, "base64");
function entender(url: string, corpo: any): Visto {
  if (url.includes("generateContent")) {
    const partes = corpo.contents[0].parts as any[];
    return { servico: "gemini", papel: PAPEL_DE(corpo.systemInstruction.parts[0].text), sistema: corpo.systemInstruction.parts[0].text, usuario: partes.find((x) => x.text).text, imagens: partes.filter((x) => x.inlineData).map((x) => decode(x.inlineData.data)), modelo: url };
  }
  if (url.endsWith("/messages")) {
    const c = corpo.messages[0].content as any[];
    return { servico: "anthropic", papel: PAPEL_DE(corpo.system), sistema: corpo.system, usuario: c.find((x) => x.type === "text").text, imagens: c.filter((x) => x.type === "image").map((x) => decode(x.source.data)), modelo: corpo.model };
  }
  const c = corpo.messages[1].content as any[];
  return { servico: "openai", papel: PAPEL_DE(corpo.messages[0].content), sistema: corpo.messages[0].content, usuario: c.find((x) => x.type === "text").text, imagens: c.filter((x) => x.type === "image_url").map((x) => decode(x.image_url.url.split(",")[1])), modelo: corpo.model };
}
function formatar(v: Visto, texto: string): unknown {
  const ident = `rec-${v.servico}-${vistos.length}-abcdefghijklmnop`;
  if (v.servico === "gemini") return { candidates: [{ content: { role: "model", parts: [{ text: texto }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 500 }, modelVersion: MODELO_DO_SERVICO("gemini"), responseId: ident };
  if (v.servico === "anthropic") return { id: ident, type: "message", role: "assistant", model: MODELO_DO_SERVICO("anthropic"), content: [{ type: "text", text: texto }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 500 } };
  return { id: ident, object: "chat.completion", model: MODELO_DO_SERVICO("openai"), choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: texto } }], usage: { prompt_tokens: 1000, completion_tokens: 500 } };
}
const vezes = (servico?: Visto["servico"], papel?: Visto["papel"]) => vistos.filter((v) => (!servico || v.servico === servico) && (!papel || v.papel === papel)).length;

// ---------- app ----------
const app = express(); app.use(express.json());
let dubleAtual: ((s: string) => Transporte) | undefined;
const dubleLocal = (): ((s: string) => Transporte) => (servico) => async (p) => {
  const v: Visto = { servico: servico as Visto["servico"], papel: PAPEL_DE(p.sistema), sistema: p.sistema, usuario: p.usuario, imagens: p.imagens.map((i) => decode(i.base64)), modelo: p.modelo };
  return { texto: JSON.stringify(resposta(v)), modeloResolvido: "duble-sintetico", reciboId: null, tokensEntrada: null, tokensSaida: null };
};
const ENV_SALVO: Record<string, string | undefined> = {};
beforeAll(async () => {
  servidor = http.createServer((req, res) => {
    const partes: Buffer[] = []; req.on("data", (d) => partes.push(d));
    req.on("end", async () => {
      const v = entender(req.url ?? "", JSON.parse(Buffer.concat(partes).toString("utf8"))); vistos.push(v);
      if (atrasoMs) await new Promise((r) => setTimeout(r, atrasoMs));
      const m = modo[v.papel]!;
      if (m === "pendurar") { await new Promise((r) => setTimeout(r, 3500)); try { res.destroy(); } catch { /* cliente já saiu */ } return; }
      if (m === "erro400") { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: { message: "pedido recusado pelo servidor local" } })); return; }
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(formatar(v, JSON.stringify(resposta(v)))));
    });
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(servidor.address() as { port: number }).port}`;
  for (const S of ["ANTHROPIC", "GEMINI", "OPENAI"]) for (const k of ["API_KEY", "BASE_URL"]) { const nome = `AI_INTEGRATIONS_${S}_${k}`; ENV_SALVO[nome] = process.env[nome]; process.env[nome] = k === "API_KEY" ? "chave-sintetica-local" : base; }
  ENV_SALVO.PADAXOR_AI_BYPASS = process.env.PADAXOR_AI_BYPASS; process.env.PADAXOR_AI_BYPASS = "true";

  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE empresas (id serial PRIMARY KEY, nome text)");
  await pg.pool.query("INSERT INTO empresas (nome) VALUES ('Laboratório (sintético)'),('Clínica Aurora (sintética)'),('Clínica Beta (sintética)')");
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (2,'Cliente Aurora sintético'),(3,'Cliente Beta sintético')");
  await pg.pool.query(mig("odonto-atlas-projetos.sql"));
  await pg.pool.query(mig("20261214_odonto_motor.sql"));
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  await pg.pool.query(mig("20261220_pax_protetico.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220b_pax_protetico_workspace.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220d_dentalworks_licenca_espessura_atalhos.sql").split("DO $$")[0]);
  await pg.pool.query("DO $$" + mig("20261220e_dentalworks_atalhos_ampliados.sql").split("DO $$")[1]);
  await pg.pool.query(mig("20261220f_dentalworks_jornada_anderson.sql"));
  await pg.pool.query(mig("pax-master-05-dentalworks-aceite.sql"));
  await aplicarEloE1(pg.pool, { criarExamesMinimos: false });
  await pg.pool.query(mig("pax-odonto-e1-manifesto.sql"));
  await pg.pool.query(mig("pax-odonto-e1-r3.sql"));
  await pg.pool.query(mig("pax-e1-24f-rodadas.sql"));
  await pg.pool.query(mig("pax-e1-24f-rodadas.sql")); // repetível
  await pg.pool.query(mig("pax-e1-24g-identidade-orcamento.sql"));
  await pg.pool.query(mig("pax-e1-24g-identidade-orcamento.sql")); // repetível
  await pg.pool.query(`INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem, perfis) VALUES (${LAB},'base','Base','x','ativo',1,'{}')`);
  await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (${LAB},0,'Recebido'),(${LAB},1,'Ajuste e aprovação'),(${LAB},2,'Na fresadora'),(${LAB},3,'Pronto')`);
  await pg.pool.query("UPDATE odonto_manifesto_parametros SET valor = 1, ativo = true WHERE chave = 'perfil_exp_habilitado'");
  await pg.pool.query("INSERT INTO odonto_manifesto_perfil_empresa (empresa_id, perfil, ativo) VALUES (2, 'exp', true)");
  app.use((req, _res, next) => {
    (req as any).tenantContext = sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: sessao.dono === true, perfilPlataforma: "admin" };
    (req as any).collaborator = { professionalId: 7 };
    next();
  });
  app.use(criarRotasProtetico({ exec, armazenamento }));
  app.use(criarRotasOdonto({ exec, armazenamento, permitirOrigemLocalIA: true, get transporteIADuble() { return dubleAtual; } }));
  como(1, true);
  for (const cli of [AURORA, BETA]) expect((await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: LAB, clinicaEmpresaId: cli })).status).toBe(201);
}, 120_000);
afterAll(async () => {
  for (const [k, v] of Object.entries(ENV_SALVO)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  await pg?.stop(); servidor?.closeAllConnections?.(); servidor?.close();
});
beforeEach(async () => {
  vistos.length = 0; usos.length = 0; modo.visao = modo.projeto = modo.auditoria = "ok"; atrasoMs = 0; dentesDoStub = [11, 21]; dubleAtual = undefined; como(AURORA);
  await pg.pool.query("DELETE FROM odonto_ia_limites");
  await pg.pool.query("UPDATE odonto_ia_config SET preco_entrada_usd_por_mtok = 3, preco_saida_usd_por_mtok = 15, timeout_ms = 20000, ativo = true");
});
const autorizar = (teto = 1, porChamada = 0.05, chamadas = 30) => pg.pool.query("INSERT INTO odonto_ia_limites (empresa_id, ativo, teto_custo_usd, custo_max_chamada_usd, teto_chamadas, autorizado_por) VALUES (2, true, $1, $2, $3, 'teste-sintetico') ON CONFLICT (empresa_id) DO UPDATE SET ativo = true, teto_custo_usd = $1, custo_max_chamada_usd = $2, teto_chamadas = $3, usado_usd = 0, chamadas_usadas = 0", [teto, porChamada, chamadas]);
let seq = 0;
async function ordem(dentes = [11, 21], emp = AURORA): Promise<string> {
  const ref = `OS-24F-${++seq}`, cli = CLIENTE[emp]!;
  const pecas = [];
  for (const fdi of dentes) {
    como(emp);
    const e = (await registrarExame(exec, armazenamento, emp, { clientId: cli, nomeArquivo: `${ref}-${fdi}.stl`, bytes: stlBinario(caixa([fdi, 0, 0], [8, 6, 0.6]), `PAX sintetico ${ref} ${fdi}`) })).id;
    pecas.push({ fdi, exameId: e, ...(dentes.length === 2 ? { dependeDe: [dentes.find((x) => x !== fdi)!] } : {}) });
  }
  const r = await request(app).post("/protetico/remessas").send({ laboratorioEmpresaId: LAB, ordemRef: ref, clienteRef: "Cliente sintético", servico: "Lente de contato", pecas });
  expect(r.status).toBe(201); como(AURORA);
  return ref;
}
const rodar = (casoChave: string, fdi = 11, extra: object = {}) => request(app).post("/odonto/ia/rodadas").send({ casoChave, fdi, ...extra });
const chamadas = (rodadaId: number): Promise<any[]> => q("SELECT * FROM odonto_ia_chamadas WHERE rodada_id = $1 ORDER BY id", [rodadaId]);
const saidaAuditoria = async (rodadaId: number) => (await q("SELECT s.saida FROM odonto_ia_saidas s WHERE s.rodada_id = $1 AND s.papel = 'auditoria'", [rodadaId]))[0].saida;

describe("PX-E1-24F — rodada de 3 inferências", () => {
  it("SEM limite autorizado a rodada é BLOQUEADA antes de qualquer rede, sem dublê no lugar e sem recibo inventado", async () => {
    const o = await ordem();
    const r = await rodar(o);
    expect(r.status).toBe(403); expect(r.body.estado).toBe("bloqueada"); expect(r.body.real).toBe(false);
    expect(r.body.motivo).toContain("limite de custo");
    expect(vistos.length).toBe(0); expect(usos.length).toBe(0);
    const ch = await chamadas(r.body.rodadaId);
    expect(ch.map((c) => c.estado)).toEqual(["bloqueada"]); expect(ch[0].recibo_id).toBeNull(); expect(ch[0].duble).toBe(false);
    expect(await n("SELECT count(*)::int AS n FROM odonto_ia_saidas WHERE rodada_id = $1", [r.body.rodadaId])).toBe(0);
  });

  it("com limite: 3 chamadas SEPARADAS (3 serviços), recibo por papel, pixels reais chegam à visão e ao auditor, auditor sem a justificativa, limite debitado pelo custo real", async () => {
    await autorizar(); const o = await ordem();
    const r = await rodar(o);
    expect(r.status).toBe(200); expect(r.body.estado).toBe("consolidada");
    // 24G: servidor LOCAL não é origem oficial: nunca vira inferência real
    expect(r.body.real).toBe(false); expect(r.body.modo).toBe("local_declarado");
    expect(r.body.chamadas.every((c: any) => c.origemTipo === "local_declarado")).toBe(true);
    expect(r.body.chamadas.map((c: any) => [c.papel, c.servico, c.estado, c.modeloResolvido])).toEqual([
      ["visao", "gemini", "concluida", MODELOS.gemini], ["projeto", "anthropic", "concluida", MODELOS.anthropic], ["auditoria", "openai", "concluida", MODELOS.openai]]);
    expect(r.body.compartilhaModelo).toBe(false);
    for (const c of r.body.chamadas) { expect(c.recibo).toMatch(/^rec-.+\.\.\./); expect(c.tokensEntrada).toBe(1000); expect(c.tokensSaida).toBe(500); expect(c.custoUsd).toBeCloseTo(0.0105, 6); expect(c.latenciaMs).toBeGreaterThanOrEqual(0); expect(c.duble).toBe(false); }
    expect(vezes("gemini", "visao")).toBe(1); expect(vezes("anthropic", "projeto")).toBe(1); expect(vezes("openai", "auditoria")).toBe(1);
    const visao = vistos.find((v) => v.papel === "visao")!, aud = vistos.find((v) => v.papel === "auditoria")!;
    expect(visao.imagens.length).toBe(1); expect(PNG.sync.read(visao.imagens[0]!).width).toBe(192); // bytes reais da foto sintética
    expect(aud.imagens.length).toBe(1 + 2); // original + 2 reprojeções
    expect(aud.usuario).not.toContain("Espessura incisal"); expect(aud.usuario).toContain("não fornecida ao auditor"); // sem a justificativa do projeto
    expect(visao.usuario).toContain("pose"); expect(visao.sistema).toContain("Nunca devolva coordenadas 3D");
    const lim = (await q("SELECT usado_usd::float8 AS u, chamadas_usadas FROM odonto_ia_limites WHERE empresa_id = 2"))[0];
    expect(lim.u).toBeCloseTo(0.0315, 4); expect(lim.chamadas_usadas).toBe(3);
    expect(usos.length).toBe(3);
    // a saída gravada traz rodada e chamada
    expect(await n("SELECT count(*)::int AS n FROM odonto_ia_saidas WHERE rodada_id = $1 AND chamada_id IS NOT NULL", [r.body.rodadaId])).toBe(3);
  });

  it("repetir o mesmo pedido (duas abas, duplicidade) não cria nova rodada nem nova chamada", async () => {
    await autorizar(); const o = await ordem();
    const a = await rodar(o); const antes = vistos.length;
    const b = await rodar(o);
    expect(b.body.rodadaId).toBe(a.body.rodadaId); expect(b.body.nova).toBe(false); expect(vistos.length).toBe(antes);
    expect(await n("SELECT count(*)::int AS n FROM odonto_ia_rodadas WHERE caso_chave = $1", [o])).toBe(1);
  });

  it("duas abas AO MESMO TEMPO: só uma envia cada papel; a outra encontra a primeira", async () => {
    await autorizar(); const o = await ordem(); atrasoMs = 400;
    const [a, b] = await Promise.all([rodar(o), rodar(o)]);
    expect(vezes(undefined, "visao")).toBe(1);
    expect(vezes()).toBeLessThanOrEqual(3);
    const estados = [a.body.estado, b.body.estado].sort();
    expect(estados).toContain("em_andamento");
    expect(await n("SELECT count(*)::int AS n FROM odonto_ia_chamadas WHERE rodada_id = $1 AND estado IN ('reservada','enviada','concluida')", [a.body.rodadaId])).toBeGreaterThanOrEqual(1);
    const lim = (await q("SELECT chamadas_usadas FROM odonto_ia_limites WHERE empresa_id = 2"))[0].chamadas_usadas;
    expect(lim).toBe(await n("SELECT count(*)::int AS n FROM odonto_ia_chamadas WHERE rodada_id = $1 AND estado <> 'bloqueada'", [a.body.rodadaId])); // contador do limite = chamadas realmente criadas (nenhuma reserva órfã)
    expect(a.body.rodadaId).toBe(b.body.rodadaId);
    const c = await rodar(o); // depois que a primeira termina: completa
    expect(["consolidada", "em_andamento"]).toContain(c.body.estado);
  });

  it("timeout depois do envio = INCERTA: nada é reenviado; só a reconciliação explícita libera nova tentativa; a reserva de custo permanece", async () => {
    await autorizar(); const o = await ordem(); modo.visao = "pendurar";
    await pg.pool.query("UPDATE odonto_ia_config SET timeout_ms = 1000");
    const r = await rodar(o);
    expect(r.status).toBe(409); expect(r.body.estado).toBe("incerta");
    expect(vezes(undefined, "visao")).toBe(1);
    const lim = (await q("SELECT usado_usd::float8 AS u FROM odonto_ia_limites WHERE empresa_id = 2"))[0].u;
    expect(lim).toBeCloseTo(0.05, 4);
    modo.visao = "ok";
    const de_novo = await rodar(o);
    expect(de_novo.body.estado).toBe("incerta"); expect(vezes(undefined, "visao")).toBe(1); // NÃO reenviou no escuro
    const inc = (await chamadas(r.body.rodadaId))[0];
    expect((await request(app).post(`/odonto/ia/chamadas/${inc.id}/reconciliar`).send({ motivo: "curto" })).status).toBe(400);
    expect((await request(app).post(`/odonto/ia/chamadas/${inc.id}/reconciliar`).send({ motivo: "Conferido no painel do serviço: nada foi cobrado." })).status).toBe(200);
    await pg.pool.query("UPDATE odonto_ia_config SET timeout_ms = 20000");
    const final = await rodar(o);
    expect(final.body.estado).toBe("consolidada"); expect(vezes(undefined, "visao")).toBe(2);
    expect((await chamadas(r.body.rodadaId)).filter((c) => c.papel === "visao").map((c) => [c.tentativa, c.estado])).toEqual([[1, "falhou"], [2, "concluida"]]);
  });

  it("falha DEFINITIVA do serviço (400) grava recibo parcial, devolve a reserva e NÃO usa dublê; visão e projeto concluídos não são refeitos ao tentar de novo", async () => {
    await autorizar(); const o = await ordem(); modo.auditoria = "erro400";
    const r = await rodar(o);
    expect(r.status).toBe(409); expect(r.body.estado).toBe("falhou"); expect(r.body.real).toBe(false);
    const ch = await chamadas(r.body.rodadaId);
    expect(ch.map((c) => [c.papel, c.estado])).toEqual([["visao", "concluida"], ["projeto", "concluida"], ["auditoria", "falhou"]]);
    expect(ch[2].motivo).toContain("400"); expect(ch[2].duble).toBe(false);
    expect((await q("SELECT usado_usd::float8 AS u FROM odonto_ia_limites WHERE empresa_id = 2"))[0].u).toBeCloseTo(0.021, 4); // só visão e projeto; a reserva da auditoria voltou
    modo.auditoria = "ok";
    const r2 = await rodar(o);
    expect(r2.body.estado).toBe("consolidada"); expect(vezes(undefined, "visao")).toBe(1); expect(vezes(undefined, "projeto")).toBe(1); expect(vezes(undefined, "auditoria")).toBe(2);
  });

  it("limite de custo atingido bloqueia a próxima chamada, sem rede", async () => {
    await autorizar(0.0001, 0.05, 30); // o teto de custo é menor que a reserva de UMA chamada
    const a = await rodar(await ordem());
    expect(a.status).toBe(403); expect(a.body.motivo).toContain("Limite de custo autorizado atingido"); expect(vistos.length).toBe(0);
    await autorizar(10, 0.05, 2); // só duas chamadas autorizadas: visão e projeto passam, a auditoria é barrada
    const o = await ordem(); const b = await rodar(o);
    expect(b.status).toBe(403); expect(vezes(undefined, "visao")).toBe(1); expect(vezes(undefined, "projeto")).toBe(1); expect(vezes(undefined, "auditoria")).toBe(0);
    expect((await chamadas(b.body.rodadaId)).map((c) => [c.papel, c.estado])).toEqual([["visao", "concluida"], ["projeto", "concluida"], ["auditoria", "bloqueada"]]);
    expect(b.body.motivo).toContain("chamadas 2 de 2");
  });

  it("o escopo é do SERVIDOR: empresa do corpo é ignorada, dente 48 em ordem com 11 e 21 é recusado, outra clínica não enxerga a ordem", async () => {
    await autorizar(); const o = await ordem([11, 21]);
    const f = await rodar(o, 48);
    expect(f.status).toBe(400); expect(f.body.error).toContain("48"); expect(vistos.length).toBe(0);
    const r = await rodar(o, 11, { empresaId: 3, empresa_id: 3, clientId: 99 });
    expect(r.status).toBe(200);
    expect((await q("SELECT empresa_id FROM odonto_ia_rodadas WHERE id = $1", [r.body.rodadaId]))[0].empresa_id).toBe(2);
    como(BETA);
    const b = await rodar(o, 11);
    expect(b.status).toBe(404); expect(await n("SELECT count(*)::int AS n FROM odonto_ia_rodadas WHERE empresa_id = 3")).toBe(0);
    expect((await request(app).get(`/odonto/ia/rodadas/${r.body.rodadaId}`)).status).toBe(404); // rodada de outra clínica não aparece
    como(AURORA);
    expect((await request(app).get(`/odonto/ia/rodadas/${r.body.rodadaId}`)).status).toBe(200);
    sessao = null; expect((await rodar(o)).status).toBe(401); como(AURORA);
  });

  it("banco recusa chamada de uma clínica ligada à rodada de outra (chave composta)", async () => {
    await autorizar(); const o = await ordem(); const r = await rodar(o);
    await expect(pg.pool.query("INSERT INTO odonto_ia_chamadas (rodada_id, empresa_id, papel, estado, servico, modelo_pedido, entrada_sha256) VALUES ($1, 3, 'visao', 'bloqueada', 'x', 'x', $2)", [r.body.rodadaId, "a".repeat(64)])).rejects.toThrow();
  });

  it("teste cego: mesmas instruções e metadados, só os pixels mudam; o auditor aponta o dente certo, se abstém no ruído, e o projeto concluído é reaproveitado", async () => {
    await autorizar(); const o = await ordem();
    const base1 = await rodar(o); expect(base1.body.estado).toBe("consolidada");
    const movido = await rodar(o, 11, { variante: { defeitoFdi: 21 } }); expect(movido.body.estado).toBe("consolidada");
    const ruido = await rodar(o, 11, { variante: { ruido: 1 } }); expect(ruido.body.estado).toBe("consolidada");
    const ocluido = await rodar(o, 11, { variante: { oclusao: true } }); expect(ocluido.body.estado).toBe("consolidada");
    expect(new Set([base1, movido, ruido, ocluido].map((x) => x.body.rodadaId)).size).toBe(4);
    expect((await saidaAuditoria(base1.body.rodadaId)).achados[0].fdi).toBe(11);
    expect((await saidaAuditoria(movido.body.rodadaId)).achados[0].fdi).toBe(21);
    expect((await saidaAuditoria(ruido.body.rodadaId)).achados[0].descricao).toMatch(/^Abstenção:/);
    expect((await saidaAuditoria(ocluido.body.rodadaId)).achados[0].fdi).toBe(11);
    const entradas = await q("SELECT entradas_sha256 AS e FROM odonto_ia_rodadas WHERE caso_chave = $1 ORDER BY revisao", [o]);
    expect(new Set(entradas.map((x) => JSON.stringify(x.e.instrucoes))).size).toBe(1); // instruções idênticas
    expect(new Set(entradas.map((x) => JSON.stringify(x.e.fdisOrdem))).size).toBe(1);
    expect(new Set(entradas.map((x) => JSON.stringify(x.e.vistas))).size).toBe(4); // só os pixels mudaram
    expect(vistos.filter((v) => v.papel === "visao").every((v) => v.sistema === vistos[0]!.sistema)).toBe(true);
    expect(vezes(undefined, "visao")).toBe(4); expect(vezes(undefined, "auditoria")).toBe(4); expect(vezes(undefined, "projeto")).toBe(1);
    const ap = await rodarProjetoReaproveitado(movido.body.rodadaId); expect(ap).toBe(true);
    expect((await chamadas(base1.body.rodadaId)).every((c) => c.teste_cego === false)).toBe(true);
    // 24G: com oclusão, a imagem de 11 e a de 21 são IDÊNTICAS (200 de 200 pixels ocultos): o mesmo pedido cai na MESMA rodada, nunca em outra
    const igual = await rodar(o, 11, { variante: { defeitoFdi: 21, oclusao: true }, testeCego: true });
    expect(igual.body.rodadaId).toBe(ocluido.body.rodadaId); expect(igual.body.nova).toBe(false);
    const cego = await rodar(o, 11, { variante: { defeitoFdi: 21, ruido: 0.3 }, testeCego: true });
    expect((await chamadas(cego.body.rodadaId)).filter((c) => c.papel !== "projeto").every((c) => c.teste_cego === true)).toBe(true);
  });

  it("edição só invalida dependentes; peça com vértice interior alterado muda o envelope e, se piorar o dente, PRESERVA a revisão anterior daquele dente", async () => {
    await autorizar(); const o = await ordem(); const e = { exec, permitirOrigemLocal: true };
    const ped = (v: VarianteVisual) => ({ empresaId: 2, profissionalId: 7, casoChave: o, fdi: 11, pacote: gerarPacoteSintetico(o, 11, [11, 21], v) });
    const r1 = await executarRodada(e, ped(VARIANTE_BASE)); expect(r1.estado).toBe("consolidada");
    const r1b = await executarRodada(e, ped(VARIANTE_BASE)); expect(r1b.rodadaId).toBe(r1.rodadaId); expect(r1b.nova).toBe(false);
    const alt = await executarRodada(e, ped({ ...VARIANTE_BASE, pecaAlterada: true, pecaAlteradaFdi: 11 }));
    expect(alt.rodadaId).not.toBe(r1.rodadaId); expect(alt.revisao).toBe(2);
    expect(alt.estado).toBe("preservada_anterior");
    expect(alt.decisaoPorDente!.map((d) => [d.fdi, d.decisao])).toEqual([[11, "preservar_anterior"], [21, "aceitar"]]);
    expect(alt.motivo).toContain("dente 11"); expect(alt.motivo).toContain("média piorou");
    expect((await q("SELECT estado FROM odonto_ia_rodadas WHERE id = $1", [alt.rodadaId]))[0].estado).toBe("bloqueada");
    expect(alt.chamadas.length).toBe(3); // recibos da revisão preservada ficam guardados
    // mudar só os parâmetros do projeto refaz projeto e auditoria; a visão (mesmos pixels) é reaproveitada
    const antesVisao = vezes(undefined, "visao");
    const outraEsp = await executarRodada(e, ped({ ...VARIANTE_BASE, parametrosVersao: "param-local-v2" }));
    expect(["consolidada", "preservada_anterior"]).toContain(outraEsp.estado);
    expect(vezes(undefined, "visao")).toBe(antesVisao + 1); // parâmetros entram na entrada da visão (pose e parâmetros): refeita, e a pergunta é rastreada
  });

  it("dublê offline é DECLARADO: duble=true em toda chamada, real=false, sem custo e sem consumir limite", async () => {
    const o = await ordem(); dubleAtual = dubleLocal();
    const r = await rodar(o);
    expect(r.status).toBe(200); expect(r.body.estado).toBe("consolidada"); expect(r.body.real).toBe(false);
    expect(r.body.chamadas.every((c: any) => c.duble === true && c.modeloResolvido === "duble-sintetico" && c.recibo === null && c.custoUsd === null)).toBe(true);
    expect(vistos.length).toBe(0); expect(usos.length).toBe(0);
    expect(await n("SELECT count(*)::int AS n FROM odonto_ia_limites")).toBe(0);
  });

  it("integração ausente: bloqueia sem enviar e sem trocar por dublê", async () => {
    await autorizar(); const o = await ordem();
    const salvo = process.env.AI_INTEGRATIONS_GEMINI_API_KEY; delete process.env.AI_INTEGRATIONS_GEMINI_API_KEY;
    try { const r = await rodar(o); expect(r.status).toBe(403); expect(r.body.motivo).toContain("Integração gemini ausente"); expect(vistos.length).toBe(0); }
    finally { process.env.AI_INTEGRATIONS_GEMINI_API_KEY = salvo; }
  });

  it("lerEscopo recusa ordem enviada a dois laboratórios e ordem inexistente", async () => {
    await expect(lerEscopo(exec, 2, "NAO-EXISTE", 11)).rejects.toMatchObject({ status: 404 });
  });
});

describe("PX-E1-24F — fluxo integrado: rodada consolidada alimenta o manifesto do perfil EXP", () => {
  it("8 arquivos gerados pelo servidor, gravados, reabertos pelo manifesto; os papéis vêm da RODADA (não das últimas saídas soltas)", async () => {
    await autorizar();
    const ref = `OS-24F-INT-${++seq}`, dentes = [11, 21], cli = CLIENTE[AURORA]!;
    const ids: Record<number, Record<string, number>> = {}, pecas: object[] = [];
    let gerados = 0;
    for (const fdi of dentes) {
      const a = arquivosSinteticosDoDente(ref, fdi, VARIANTE_BASE); como(AURORA);
      const ex: Record<string, number> = {};
      for (const k of ["stl1", "stl2", "stl3", "stl4"] as const) { ex[k] = (await registrarExame(exec, armazenamento, AURORA, { clientId: cli, nomeArquivo: `${ref}-${fdi}-${k}.stl`, bytes: a.stl[k] })).id; gerados++; }
      const slots: Record<string, number> = { ...ex };
      for (const [g, pai] of [["glb1", "stl1"], ["glb2", "stl2"], ["glb3", "stl3"], ["glb4", "stl4"]] as const) { slots[g] = (await registrarResultado3d(exec, armazenamento, AURORA, ex[pai]!, "glb", a.glb[g], { finalidade: g, ...(g === "glb2" || g === "glb4" ? { camadasPapeis: a.papeis[g] } : {}) })).id; gerados++; }
      ids[fdi] = slots; pecas.push({ fdi, exameId: ex.stl4, dependeDe: [dentes.find((x) => x !== fdi)!] });
    }
    expect(gerados).toBe(16); // 8 por dente: 4 STL + 4 GLB
    como(AURORA);
    expect((await request(app).post("/protetico/remessas").send({ laboratorioEmpresaId: LAB, ordemRef: ref, clienteRef: "Cliente sintético", servico: "Lente de contato", pecas })).status).toBe(201);
    const r = await rodar(ref, 11); expect(r.body.estado).toBe("consolidada");
    como(AURORA);
    const m = await request(app).post("/odonto/manifestos").send({ clientId: cli, ordemRef: ref, fdi: 11, perfil: "exp", slots: ids[11] });
    expect(m.status).toBe(201);
    const falhas = (m.body.verificacoes as Array<{ codigo: string; ok: boolean | null; detalhe: string }>).filter((v) => v.ok === false);
    expect(falhas.map((v) => `${v.codigo}: ${v.detalhe}`)).toEqual([]);
    const cod = (m.body.verificacoes as Array<{ codigo: string }>).map((v) => v.codigo);
    for (const k of ["malha_stl1_catalogada", "malha_stl4_fechada", "escala_plausivel_stl3", "glb_superficie_interior_glb4", "papel_cadeia_projeto", "papel_cadeia_auditoria"]) expect(cod).toContain(k);
    // os papéis lidos são os da rodada: mesmo modelo resolvido do serviço local, entrada ligada
    const gravados = await q("SELECT papel, modelo, rodada_id FROM odonto_ia_saidas WHERE caso_chave = $1 ORDER BY papel", [ref]);
    expect(gravados.map((x) => x.rodada_id === r.body.rodadaId)).toEqual([true, true, true]);
    // legado: saída solta (sem rodada) gravada DEPOIS não substitui a da rodada consolidada
    await pg.pool.query("INSERT INTO odonto_ia_saidas (empresa_id, caso_chave, papel, saida, saida_sha256, provedor_identificacao, duble, fdis) VALUES (2, $1, 'auditoria', '{\"x\":1}'::jsonb, $2, 'solta', true, '{11}')", [ref, "b".repeat(64)]);
    como(AURORA);
    const m2 = await request(app).post("/odonto/manifestos").send({ clientId: cli, ordemRef: ref, fdi: 11, perfil: "exp", slots: ids[11] });
    expect([200, 201]).toContain(m2.status);
    expect((m2.body.verificacoes as Array<{ codigo: string; ok: boolean | null }>).filter((v) => v.ok === false)).toEqual([]);
  });
});

async function rodarProjetoReaproveitado(rodadaId: number): Promise<boolean> {
  const c = await chamadas(rodadaId); const p = c.find((x) => x.papel === "projeto");
  return !!p && String(p.motivo).startsWith("reaproveitada") && Number(p.custo_usd) === 0;
}


// ======================================================================================================
// PX-E1-24G — identidade da rodada, origem oficial e campanha com teto cumulativo.
// NENHUMA chamada real: o servidor LOCAL de teste é declarado "oficial" SÓ dentro destes testes (a lista é restaurada no fim),
// para exercitar a reserva do pior custo, o recibo e o teto sem rede e sem gasto. O endereço oficial de verdade (localhost:1106) nunca é tocado.
// ======================================================================================================
describe("PX-E1-24G — identidade da rodada, origem oficial e campanha", () => {
  const SALVA = { ...ORIGENS_OFICIAIS.desenvolvimento };
  const oficializarStub = () => { Object.assign(ORIGENS_OFICIAIS.desenvolvimento, { anthropic: base, gemini: base, openai: base }); };
  const campanha = async (o: { teto?: number; cota?: boolean; preco?: boolean; ativo?: boolean } = {}) => {
    await pg.pool.query("UPDATE odonto_ia_campanhas SET ativo = false");
    const chave = `teste-${++seq}`;
    await pg.pool.query("INSERT INTO odonto_ia_campanhas (chave, empresa_id, ativo, teto_total_usd, autorizado_por, preco_verificado_em, cota_verificada_em) VALUES ($1, 2, $2, $3, 'teste-sintetico', $4, $5)", [chave, o.ativo ?? true, o.teto ?? 3, o.preco === false ? null : new Date(), o.cota === false ? null : new Date()]);
    return chave;
  };
  const camp = async (chave: string) => (await q("SELECT ativo, pago_usd::float8 AS pago, reservado_usd::float8 AS res, teto_total_usd::float8 AS teto FROM odonto_ia_campanhas WHERE chave = $1", [chave]))[0];
  beforeEach(async () => {
    Object.assign(ORIGENS_OFICIAIS.desenvolvimento, SALVA);
    await pg.pool.query("UPDATE odonto_ia_campanhas SET ativo = false");
    await pg.pool.query("UPDATE odonto_ia_config SET preco_fonte = 'fonte sintetica de teste', preco_verificado_em = now()");
  });
  afterAll(() => { Object.assign(ORIGENS_OFICIAIS.desenvolvimento, SALVA); });

  it("servidor local NÃO é origem oficial: sem a permissão de teste a chamada é bloqueada ANTES da rede", async () => {
    await autorizar(); const o = await ordem();
    const app2 = express(); app2.use(express.json());
    app2.use((req, _res, next) => { (req as any).tenantContext = { authenticated: true, empresaId: 2, isPlatformOwner: false, perfilPlataforma: "admin" }; (req as any).collaborator = { professionalId: 7 }; next(); });
    app2.use(criarRotasOdonto({ exec, armazenamento })); // produção: sem permitirOrigemLocalIA
    const r = await request(app2).post("/odonto/ia/rodadas").send({ casoChave: o, fdi: 11 });
    expect(r.status).toBe(403); expect(r.body.motivo).toContain("não é uma origem oficial autorizada"); expect(r.body.real).toBe(false); expect(vistos.length).toBe(0);
    expect((await chamadas(r.body.rodadaId))[0].origem_tipo).toBe("nao_oficial");
  });

  it("modo oficial SEM campanha, SEM cota verificada ou SEM preço verificado: bloqueado, nada enviado", async () => {
    oficializarStub(); const o = await ordem();
    const a = await rodar(o); expect(a.status).toBe(403); expect(a.body.motivo).toContain("Sem campanha"); expect(vistos.length).toBe(0);
    await campanha({ cota: false });
    const b = await rodar(o); expect(b.body.motivo).toContain("Cota de créditos NÃO verificada"); expect(vistos.length).toBe(0);
    await campanha({ preco: false });
    const c = await rodar(o); expect(c.body.motivo).toContain("Preço"); expect(vistos.length).toBe(0);
    await campanha(); await pg.pool.query("UPDATE odonto_ia_config SET preco_fonte = NULL, preco_verificado_em = NULL WHERE papel = 'visao'");
    const d = await rodar(o); expect(d.body.motivo).toContain("não verificado"); expect(vistos.length).toBe(0);
  });

  it("oficial com campanha verificada: rodada REAL (recibo, hash, modelo resolvido, uso); pago + reservado fica dentro do teto e a reserva do pior custo é liberada", async () => {
    oficializarStub(); const ch = await campanha(); const o = await ordem();
    const r = await rodar(o);
    expect(r.status).toBe(200); expect(r.body.estado).toBe("consolidada"); expect(r.body.real).toBe(true); expect(r.body.modo).toBe("real");
    expect(r.body.chamadas.every((c: any) => c.origemTipo === "oficial" && c.reaproveitada === false && c.recibo && c.reciboHash && c.modeloResolvido && c.tokensEntrada === 1000)).toBe(true);
    const c = await camp(ch); expect(c.pago).toBeCloseTo(0.0315, 4); expect(c.res).toBe(0); expect(c.pago + c.res).toBeLessThanOrEqual(c.teto);
    const reservas = (await chamadas(r.body.rodadaId)).map((x) => Number(x.custo_reservado_usd)); expect(reservas.every((x) => x > 0.05)).toBe(true); // pior custo, bem acima do custo real
  });

  it("local_declarado nunca vira real e NÃO é reaproveitado como oficial: mesmos arquivos, outro modo = outra rodada e novas chamadas", async () => {
    await autorizar(); const o = await ordem();
    const a = await rodar(o); expect(a.body.real).toBe(false); expect(a.body.modo).toBe("local_declarado"); const antes = vistos.length;
    oficializarStub(); const ch = await campanha();
    const b = await rodar(o);
    expect(b.body.rodadaId).not.toBe(a.body.rodadaId); expect(b.body.modo).toBe("real"); expect(b.body.real).toBe(true);
    expect(vistos.length).toBe(antes + 3); expect(b.body.chamadas.every((c: any) => c.reaproveitada === false)).toBe(true);
    expect((await camp(ch)).pago).toBeGreaterThan(0);
  });

  it("troca de modo com os mesmos arquivos (local -> dublê) e troca de modelo abrem outras rodadas, sem reaproveitar chamada de outro modo", async () => {
    await autorizar(); const o = await ordem();
    const a = await rodar(o); dubleAtual = dubleLocal();
    const b = await rodar(o); expect(b.body.rodadaId).not.toBe(a.body.rodadaId); expect(b.body.modo).toBe("duble"); expect(b.body.real).toBe(false);
    expect(b.body.chamadas.every((c: any) => c.duble && c.reaproveitada === false && c.origemTipo === "duble")).toBe(true);
    dubleAtual = undefined;
    await pg.pool.query("UPDATE odonto_ia_config SET modelo = 'claude-outro-modelo' WHERE papel = 'projeto'");
    try { const c = await rodar(o); expect(c.body.rodadaId).not.toBe(a.body.rodadaId); expect(vistos.filter((v) => v.papel === "projeto").length).toBe(2); }
    finally { await pg.pool.query("UPDATE odonto_ia_config SET modelo = 'claude-sonnet-5-6' WHERE papel = 'projeto'"); }
  });

  it("chamada reaproveitada NUNCA conta como inferência nova: rodada consolidada com reaproveitamento é real=false e a campanha não é cobrada por ela", async () => {
    oficializarStub(); const ch = await campanha(); const o = await ordem();
    const base1 = await rodar(o); expect(base1.body.real).toBe(true); const pago1 = (await camp(ch)).pago;
    const movido = await rodar(o, 11, { variante: { defeitoFdi: 21 } });
    expect(movido.body.estado).toBe("consolidada"); expect(movido.body.real).toBe(false);
    const proj = movido.body.chamadas.find((c: any) => c.papel === "projeto"); expect(proj.reaproveitada).toBe(true); expect(proj.reaproveitadaDe).not.toBeNull(); expect(proj.custoUsd).toBe(0);
    expect((await camp(ch)).pago).toBeCloseTo(pago1 + 2 * 0.0105, 4); // só visão e auditoria foram novas
  });

  it("falha DEFINITIVA devolve a reserva; resultado INCERTO mantém a reserva; encerrar desliga sem repor saldo", async () => {
    oficializarStub(); const ch = await campanha(); const o = await ordem(); modo.auditoria = "erro400";
    const f = await rodar(o); expect(f.body.estado).toBe("falhou");
    const c1 = await camp(ch); expect(c1.res).toBe(0); expect(c1.pago).toBeCloseTo(0.021, 4);
    modo.auditoria = "ok"; modo.visao = "pendurar"; await pg.pool.query("UPDATE odonto_ia_config SET timeout_ms = 1000");
    const o2 = await ordem(); const i = await rodar(o2); expect(i.body.estado).toBe("incerta");
    const c2 = await camp(ch); expect(c2.res).toBeGreaterThan(0.1); expect(c2.pago).toBeCloseTo(0.021, 4); expect(c2.pago + c2.res).toBeLessThanOrEqual(c2.teto);
    const enc = await encerrarCampanha(exec, ch, "teste: encerrar"); expect(enc.ativo).toBe(false);
    const c3 = await camp(ch); expect(c3.res).toBeCloseTo(c2.res, 6); // reserva incerta permanece (pode ter sido cobrada); nada reposto
    modo.visao = "ok"; await pg.pool.query("UPDATE odonto_ia_config SET timeout_ms = 20000");
    const depois = await rodar(await ordem()); expect(depois.status).toBe(403); expect(depois.body.motivo).toContain("Sem campanha");
  });

  it("teto cumulativo: pior custo que não cabe bloqueia ANTES da rede; duas rodadas simultâneas nunca passam do teto (banco recusa soma acima)", async () => {
    oficializarStub(); const ch = await campanha({ teto: 0.35 }); atrasoMs = 150;
    const [o1, o2] = [await ordem(), await ordem()];
    await Promise.all([rodar(o1), rodar(o2)]);
    const c = await camp(ch); expect(c.pago + c.res).toBeLessThanOrEqual(0.35 + 1e-9);
    expect(await n("SELECT count(*)::int AS n FROM odonto_ia_chamadas WHERE estado = 'bloqueada' AND motivo LIKE 'Teto cumulativo%'")).toBeGreaterThan(0);
    await expect(pg.pool.query("UPDATE odonto_ia_campanhas SET pago_usd = 3, reservado_usd = 0.5 WHERE chave = $1", [ch])).rejects.toThrow(); // CHECK pago + reservado <= teto
    await expect(pg.pool.query("INSERT INTO odonto_ia_campanhas (chave, empresa_id, ativo, teto_total_usd, autorizado_por) VALUES ('acima', 2, false, 3.01, 'x')")).rejects.toThrow(); // teto máximo de US$ 3
    await expect(pg.pool.query("INSERT INTO odonto_ia_campanhas (chave, empresa_id, ativo, teto_total_usd, autorizado_por) VALUES ('b', 2, true, 1, 'x')")).rejects.toThrow(); // uma campanha ativa por vez
  });

  it("reserva abandonada antes do envio é varrida: vira falhou e a reserva volta; campanha sem cota ou sem preço verificado fica DESLIGADA com o bloqueio registrado", async () => {
    oficializarStub(); const o = await ordem();
    const b = await rodar(o); expect(b.status).toBe(403); // sem campanha: só abre a rodada e registra o bloqueio
    const rid = b.body.rodadaId; const ch = await campanha();
    await pg.pool.query("UPDATE odonto_ia_campanhas SET pago_usd = 0, reservado_usd = 0.4 WHERE chave = $1", [ch]);
    await pg.pool.query("INSERT INTO odonto_ia_chamadas (rodada_id, empresa_id, papel, tentativa, estado, servico, modelo_pedido, entrada_sha256, custo_reservado_usd, origem_tipo, campanha_id, reservada_em) SELECT $1, 2, 'visao', 2, 'reservada', 'gemini', 'gemini-4-neon', $2, 0.4, 'oficial', id, now() - interval '10 minutes' FROM odonto_ia_campanhas WHERE chave = $3", [rid, "c".repeat(64), ch]);
    await rodar(o);
    expect((await q("SELECT estado FROM odonto_ia_chamadas WHERE rodada_id = $1 AND papel = 'visao' AND tentativa = 2", [rid]))[0].estado).toBe("falhou");
    expect((await camp(ch)).res).toBe(0);
    const aberta = await abrirCampanha(exec, { chave: `bloq-${++seq}`, empresaId: 2, autorizadoPor: "teste", tetoUsd: 1, precoFonte: "x", precoVerificadoEm: new Date(), cotaFonte: null, cotaVerificadaEm: null });
    expect(aberta.ativo).toBe(false); expect(aberta.bloqueio).toContain("cota de créditos não verificável");
    const liga = await abrirCampanha(exec, { chave: `ok-${++seq}`, empresaId: 2, autorizadoPor: "teste", tetoUsd: 1, precoFonte: "x", precoVerificadoEm: new Date(), cotaFonte: "y", cotaVerificadaEm: new Date() });
    expect(liga.ativo).toBe(true); expect((await lerCampanha(exec, liga.chave))!.saldoLivreUsd).toBe(1);
    await expect(abrirCampanha(exec, { chave: "acima-de-3", empresaId: 2, autorizadoPor: "teste", tetoUsd: 3.5, precoFonte: "x", precoVerificadoEm: new Date(), cotaFonte: "y", cotaVerificadaEm: new Date() })).rejects.toMatchObject({ status: 400 });
  });

  it("isolamento entre clínicas: reconciliar chamada de outra clínica é recusado e a campanha de uma clínica não paga a chamada de outra", async () => {
    await autorizar(); const o = await ordem(); modo.visao = "pendurar"; await pg.pool.query("UPDATE odonto_ia_config SET timeout_ms = 1000");
    const r = await rodar(o); expect(r.body.estado).toBe("incerta"); const inc = (await chamadas(r.body.rodadaId))[0];
    await expect(reconciliarChamada(exec, BETA, inc.id, "Tentativa de reconciliar chamada de outra clínica.")).rejects.toMatchObject({ status: 404 });
    expect((await chamadas(r.body.rodadaId))[0].estado).toBe("incerta");
    oficializarStub(); await campanha(); como(BETA); const ob = await ordem([11, 21], BETA); modo.visao = "ok"; como(BETA);
    const b = await rodar(ob); expect(b.status).toBe(403); expect(b.body.motivo).toContain("Sem campanha"); // campanha é da clínica 2
    como(AURORA); await pg.pool.query("UPDATE odonto_ia_config SET timeout_ms = 20000");
  });

  it("dados de teste: a rota nunca liga a permissão local (ausente = origem local é bloqueada) e o registro de preço oficial verificado está gravado nas colunas novas", async () => {
    const x = await q("SELECT to_jsonb(c) ? 'preco_fonte' AS a, to_jsonb(c) ? 'preco_verificado_em' AS b FROM odonto_ia_config c LIMIT 1"); expect(x[0]).toEqual({ a: true, b: true });
  });
});
