// Integração em PostgreSQL descartável, dados sintéticos e transporte SIMULADO. Não prova envio real no Instagram.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";
import {
  migrarInstagram, conectarConta, desvincularConta, listarContas, criarCampanha, ligarCampanha, listarCampanhas, processarComentario, processarMensagem,
  abrirFormulario, concluirFormulario, listarLeads, avancarLead, enviarNaConversa, type Deps, type Transporte, type ResultadoEnvio,
} from "../lib/instagram-funil";
import { extrairComentarios, extrairEventos } from "../lib/instagram-webhook";
import { assinarState, lerState } from "../lib/instagram-graph";

const inst = iniciarPgDescartavel();
const pool = new pg.Pool({ connectionString: inst.url });
afterAll(async () => { await pool.end(); inst.parar(); });

const cofreMem = new Map<string, string>();
const cofre = { set: async (k: string, v: string) => void cofreMem.set(k, v), get: async (k: string) => cofreMem.get(k) ?? null, del: async (k: string) => void cofreMem.delete(k) };
let agoraMs = Date.UTC(2026, 11, 5, 12, 0, 0);
const enviados: { tipo: string; token: string; texto: string; alvo: string }[] = [];
let proximo: ResultadoEnvio | null = null;
const transporte: Transporte = {
  enviarRespostaPrivada: async (a) => { enviados.push({ tipo: "privada", token: a.token, texto: a.texto, alvo: a.commentId }); return proximo ?? { ok: true, messageId: "mid-" + enviados.length }; },
  enviarDirect: async (a) => { enviados.push({ tipo: "direct", token: a.token, texto: a.texto, alvo: a.destinatario }); return proximo ?? { ok: true, messageId: "mid-" + enviados.length }; },
};
const d = (extra: Partial<Deps> = {}): Deps => ({ q: pool, cofre, transporte, baseUrlPublica: "https://x.test", agora: () => new Date(agoraMs), ...extra });
const evComentario = (conta: string, id: string, texto: string, media = "M1", autor = "U1") => extrairComentarios({ object: "instagram", entry: [{ id: conta, time: Math.floor(agoraMs / 1000), changes: [{ field: "comments", value: { id, text: texto, from: { id: autor }, media: { id: media } } }] }] })[0];
const evMsg = (conta: string, mid: string, texto: string, de = "U1") => extrairEventos({ object: "instagram", entry: [{ id: conta, messaging: [{ sender: { id: de }, recipient: { id: conta }, timestamp: agoraMs, message: { mid, text: texto } }] }] })[0];
const tokenDoTexto = (t: string) => /formulario\/([\w-]+)/.exec(t)![1];

let contaA: number, contaB: number, campA: number, campB: number;
beforeAll(async () => {
  await pool.query(`CREATE TABLE empresas (id INTEGER PRIMARY KEY, nome TEXT)`);
  await pool.query(`INSERT INTO empresas VALUES (1,'Clínica A'),(2,'Clínica B')`);
  await migrarInstagram(pool); await migrarInstagram(pool); // reaplicar não quebra
  contaA = await conectarConta({ q: pool, cofre }, { empresaId: 1, igUserId: "IG_A", username: "clinica_a", token: "TOKEN_A", expiraEm: new Date(agoraMs + 60 * 86400e3) });
  contaB = await conectarConta({ q: pool, cofre }, { empresaId: 2, igUserId: "IG_B", username: "clinica_b", token: "TOKEN_B", expiraEm: null });
  campA = await criarCampanha(pool, 1, { contaId: contaA, nome: "A", mediaId: "M1", palavrasChave: ["EU QUERO"], mensagemInicial: "Preencha:", limiteEnvios: 10 });
  campB = await criarCampanha(pool, 2, { contaId: contaB, nome: "B", mediaId: "M1", palavrasChave: ["EU QUERO"], mensagemInicial: "Olá B:" });
  await ligarCampanha(pool, 1, campA, true); await ligarCampanha(pool, 2, campB, true);
});

describe("pipeline: comentário -> resposta privada -> formulário -> lead", () => {
  it("fluxo completo com uma única resposta privada, link válido e lead pseudonimizado", async () => {
    const r = await processarComentario(d(), evComentario("IG_A", "c1", "eu quero!!"));
    expect(r).toMatchObject({ resultado: "aceito" });
    expect(enviados.at(-1)).toMatchObject({ tipo: "privada", token: "TOKEN_A", alvo: "c1" });
    expect(enviados.at(-1)!.texto).toContain("https://x.test/api/instagram/formulario/");
    const env = (await pool.query(`SELECT status, provedor_mensagem_id FROM instagram_envios WHERE comentario_id='c1'`)).rows[0];
    expect(env).toMatchObject({ status: "aceito", provedor_mensagem_id: expect.stringMatching(/^mid-/) });
    const tk = tokenDoTexto(enviados.at(-1)!.texto);
    expect(await abrirFormulario(d(), tk)).toMatchObject({ ok: true, empresaNome: "Clínica A" });
    const c = await concluirFormulario(d(), tk, { nome: "Paciente Sintético", contato: "(11) 98888-7777", assunto: "avaliação", consentimentoContato: true, consentimentoDados: true });
    expect(c).toMatchObject({ ok: true, novo: true });
    const lead = (await listarLeads(pool, 1))[0];
    expect(lead.origem).toMatchObject({ utm_source: "instagram", media_id: "M1", campanha_id: campA });
    expect(JSON.stringify(lead.origem)).not.toContain("U1"); // identificador do Instagram não vira dado do lead
    const etapas = (await pool.query(`SELECT etapa FROM instagram_funil_etapas WHERE empresa_id=1 ORDER BY id`)).rows.map((x) => x.etapa);
    expect(etapas).toEqual(["comentario", "dm_aceito", "formulario_aberto", "concluido"]);
    expect(await avancarLead(pool, 1, lead.id, "agendamento")).toBe(true);
    expect(await avancarLead(pool, 2, lead.id, "consulta")).toBe(false); // outra clínica não mexe
  });

  it("formulário: uso único, consentimento obrigatório, token inválido, expirado e dados ruins", async () => {
    await processarComentario(d(), evComentario("IG_A", "c2", "EU QUERO"));
    const tk = tokenDoTexto(enviados.at(-1)!.texto);
    expect(await concluirFormulario(d(), tk, { nome: "X Y", contato: "x@y.com", consentimentoContato: true, consentimentoDados: false })).toEqual({ ok: false, erro: "consentimento_obrigatorio" });
    expect(await concluirFormulario(d(), tk, { nome: "X", contato: "abc", consentimentoContato: true, consentimentoDados: true })).toEqual({ ok: false, erro: "dados_invalidos" });
    const [a, b] = await Promise.all([1, 2].map(() => concluirFormulario(d(), tk, { nome: "Ana Dois", contato: "ana@teste.com", consentimentoContato: true, consentimentoDados: true })));
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1); // concorrência: um único lead
    expect(await concluirFormulario(d(), "token-inexistente", { nome: "Ana", contato: "a@b.com", consentimentoContato: true, consentimentoDados: true })).toEqual({ ok: false, erro: "token_invalido" });
    await processarComentario(d(), evComentario("IG_A", "c3", "eu quero"));
    const tk3 = tokenDoTexto(enviados.at(-1)!.texto);
    agoraMs += 8 * 86400e3;
    expect(await abrirFormulario(d(), tk3)).toEqual({ ok: false, motivo: "expirado" });
    agoraMs -= 8 * 86400e3;
  });

  it("deduplica lead pelo contato dentro da mesma clínica", async () => {
    await processarComentario(d(), evComentario("IG_A", "c4", "eu quero"));
    const r = await concluirFormulario(d(), tokenDoTexto(enviados.at(-1)!.texto), { nome: "Ana Repetida", contato: "ANA@teste.com", consentimentoContato: true, consentimentoDados: true });
    expect(r).toMatchObject({ ok: true, novo: false });
    expect((await pool.query(`SELECT count(*)::int n FROM leads_pacientes WHERE empresa_id=1 AND contato_chave='e:ana@teste.com'`)).rows[0].n).toBe(1);
  });
});

describe("regras de envio", () => {
  it("comentário duplicado e entregas simultâneas geram UMA resposta", async () => {
    const antes = enviados.length;
    const ev = evComentario("IG_B", "dup1", "eu quero");
    const rs = await Promise.all([processarComentario(d(), ev), processarComentario(d(), ev), processarComentario(d(), ev)]);
    expect(rs.filter((r) => r.resultado === "aceito")).toHaveLength(1);
    expect(enviados.length - antes).toBe(1);
  });
  it("outro comentário no mesmo id com chave de evento diferente também não reenvia", async () => {
    const antes = enviados.length;
    const ev = { ...evComentario("IG_B", "dup1", "eu quero"), chaveEvento: "igc:outra-chave" };
    expect((await processarComentario(d(), ev)).resultado).toBe("ignorado_duplicado");
    expect(enviados.length).toBe(antes);
  });
  it("sem palavra-chave, outra postagem e conta desconhecida não enviam nada", async () => {
    const antes = enviados.length;
    expect(await processarComentario(d(), evComentario("IG_A", "n1", "lindo"))).toMatchObject({ resultado: "recusado", motivo: "sem_palavra_chave" });
    expect(await processarComentario(d(), evComentario("IG_A", "n2", "eu quero", "OUTRA_MIDIA"))).toMatchObject({ resultado: "recusado", motivo: "outra_midia" });
    expect(await processarComentario(d(), evComentario("IG_DESCONHECIDA", "n3", "eu quero"))).toMatchObject({ resultado: "conta_desconhecida" });
    expect(enviados.length).toBe(antes);
  });
  it("campanha desligada não envia", async () => {
    const antes = enviados.length;
    await ligarCampanha(pool, 2, campB, false);
    expect((await processarComentario(d(), evComentario("IG_B", "off1", "eu quero"))).resultado).toBe("sem_campanha");
    await ligarCampanha(pool, 2, campB, true);
    expect(enviados.length).toBe(antes);
  });
  it("limite de envios: o excedente é recusado, mesmo em chegadas simultâneas", async () => {
    const campL = await criarCampanha(pool, 1, { contaId: contaA, nome: "L", mediaId: "ML", palavrasChave: ["quero"], mensagemInicial: "x", limiteEnvios: 1 });
    await ligarCampanha(pool, 1, campL, true);
    const rs = await Promise.all(["l1", "l2", "l3"].map((id) => processarComentario(d(), evComentario("IG_A", id, "quero", "ML", "U" + id))));
    expect(rs.filter((r) => r.resultado === "aceito")).toHaveLength(1);
    expect(rs.filter((r) => r.resultado === "recusado" && r.motivo === "limite_atingido")).toHaveLength(2);
    expect((await listarCampanhas(pool, 1)).find((c) => c.id === campL).enviados).toBe(1);
  });
  it("falha do provedor: registra erro, não consome cota e marca token inválido", async () => {
    const campC = await criarCampanha(pool, 2, { contaId: contaB, nome: "C", mediaId: "M9", palavrasChave: ["quero"], mensagemInicial: "x", limiteEnvios: 5 });
    await ligarCampanha(pool, 2, campC, true);
    proximo = { ok: false, erro: "meta_190: token expirado", tokenInvalido: true };
    const r = await processarComentario(d(), evComentario("IG_B", "f1", "quero", "M9"));
    proximo = null;
    expect(r).toMatchObject({ resultado: "falha" });
    expect((await pool.query(`SELECT status, erro FROM instagram_envios WHERE comentario_id='f1'`)).rows[0]).toMatchObject({ status: "falha", erro: expect.stringContaining("190") });
    expect((await listarCampanhas(pool, 2)).find((c) => c.id === campC).enviados).toBe(0);
    const contas = await listarContas(d(), 2);
    expect(contas[0]).toMatchObject({ status: "token_invalido" });
    expect(JSON.stringify(contas)).not.toContain("TOKEN_B"); // token nunca sai pela listagem
    // reconectar restabelece
    await conectarConta({ q: pool, cofre }, { empresaId: 2, igUserId: "IG_B", token: "TOKEN_B2", expiraEm: null });
    expect((await listarContas(d(), 2))[0].status).toBe("conectada");
  });
});

describe("isolamento entre clínicas e contas", () => {
  it("não conecta a mesma conta Instagram em duas clínicas", async () => {
    await expect(conectarConta({ q: pool, cofre }, { empresaId: 2, igUserId: "IG_A", token: "T", expiraEm: null })).rejects.toThrow("conta_de_outra_clinica");
  });
  it("campanha só nasce em conta da própria clínica e cada clínica vê só o seu", async () => {
    await expect(criarCampanha(pool, 2, { contaId: contaA, nome: "invasora", palavrasChave: ["x"], mensagemInicial: "m" })).rejects.toThrow("conta_inexistente_para_a_clinica");
    expect((await listarCampanhas(pool, 1)).every((c) => c.contaId === contaA)).toBe(true);
    expect(await ligarCampanha(pool, 1, campB, false)).toBe(false);
    expect((await listarLeads(pool, 2))).toHaveLength(0);
  });
  it("comentário na conta A usa o token da A, nunca o da B", async () => {
    expect(enviados.filter((e) => e.alvo.startsWith("dup")).every((e) => e.token.startsWith("TOKEN_B"))).toBe(true);
    expect(enviados.filter((e) => ["c1", "c2", "c3", "c4"].includes(e.alvo)).every((e) => e.token === "TOKEN_A")).toBe(true);
  });
  it("desvincular revoga token do cofre, desliga campanhas e preserva histórico", async () => {
    const contaC = await conectarConta({ q: pool, cofre }, { empresaId: 1, igUserId: "IG_C", token: "TOKEN_C", expiraEm: null });
    const campC = await criarCampanha(pool, 1, { contaId: contaC, nome: "C", palavrasChave: ["quero"], mensagemInicial: "m" });
    await ligarCampanha(pool, 1, campC, true);
    expect(await desvincularConta({ q: pool, cofre }, 2, contaC)).toBe(false); // outra clínica não desvincula
    expect(await desvincularConta({ q: pool, cofre }, 1, contaC)).toBe(true);
    expect(cofreMem.has(`instagram.conta.${contaC}.token`)).toBe(false);
    const antes = enviados.length;
    expect((await processarComentario(d(), evComentario("IG_C", "rev1", "quero"))).resultado).toBe("conta_desconhecida");
    expect(enviados.length).toBe(antes);
    expect((await pool.query(`SELECT count(*)::int n FROM instagram_envios WHERE empresa_id=1`)).rows[0].n).toBeGreaterThan(0);
  });
});

describe("Direct recebido: janela, CAN e escalonamento humano", () => {
  it("mensagem desconhecida escala para a equipe, sem resposta automática", async () => {
    const antes = enviados.length;
    const r = await processarMensagem(d({ responderAcao: async () => null }), evMsg("IG_A", "dm1", "bom dia, tudo bem?"));
    expect(r.resultado).toBe("escalado_humano");
    expect(enviados.length).toBe(antes);
  });
  it("mensagem duplicada é ignorada", async () => {
    expect((await processarMensagem(d({ responderAcao: async () => null }), evMsg("IG_A", "dm1", "bom dia, tudo bem?"))).resultado).toBe("ignorado_duplicado");
  });
  it("pergunta conhecida é respondida pelo CAN com texto aprovado, sem IA", async () => {
    const r = await processarMensagem(d({ responderAcao: async () => ({ texto: "Endereço aprovado.", acao: "endereco" }) }), evMsg("IG_A", "dm2", "endereço"));
    expect(r.resultado).toBe("respondido_can");
    expect(enviados.at(-1)).toMatchObject({ tipo: "direct", texto: "Endereço aprovado.", alvo: "U1" });
  });
  it("resposta da equipe dentro da janela passa; fora da janela é bloqueada e registrada", async () => {
    const conv = (await pool.query(`SELECT id FROM instagram_conversas WHERE empresa_id=1 LIMIT 1`)).rows[0].id;
    expect((await enviarNaConversa(d(), 1, conv, "Olá, aqui é a equipe.", "equipe")).ok).toBe(true);
    agoraMs += 25 * 3600e3;
    const antes = enviados.length;
    expect(await enviarNaConversa(d(), 1, conv, "tarde demais", "equipe")).toMatchObject({ ok: false, motivo: "janela_24h_expirada" });
    expect(enviados.length).toBe(antes);
    expect((await pool.query(`SELECT status FROM instagram_mensagens WHERE conversa_id=$1 AND texto='tarde demais'`, [conv])).rows[0].status).toBe("bloqueada");
    agoraMs -= 25 * 3600e3;
  });
  it("outra clínica não responde conversa alheia", async () => {
    const conv = (await pool.query(`SELECT id FROM instagram_conversas WHERE empresa_id=1 LIMIT 1`)).rows[0].id;
    expect(await enviarNaConversa(d(), 2, conv, "invasão", "equipe")).toMatchObject({ ok: false, motivo: "conversa_inexistente" });
  });
});

describe("estado do OAuth", () => {
  it("state assinado liga à clínica certa, expira e rejeita adulteração", () => {
    const s = assinarState(7, "segredo", 1000);
    expect(lerState(s, "segredo", 1000 + 5 * 60e3)).toBe(7);
    expect(lerState(s, "segredo", 1000 + 11 * 60e3)).toBeNull();
    expect(lerState(s, "outro", 1000)).toBeNull();
    expect(lerState(s.replace(/^./, "Z"), "segredo", 1000)).toBeNull();
  });
});
