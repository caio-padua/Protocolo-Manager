import { Router, type IRouter, type Request, type Response } from "express";
import { pool, db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { requireCollaborator } from "./collaborator";
import { requireMessageClinic } from "../middleware/messageClinic";
import { getSecret, setSecret, deleteSecret } from "../lib/secure-settings";
import { responderDesafio, assinaturaValida, extrairComentarios, extrairEventos } from "../lib/instagram-webhook";
import {
  migrarInstagram, conectarConta, desvincularConta, listarContas, criarCampanha, ligarCampanha, listarCampanhas, processarComentario, processarMensagem,
  abrirFormulario, concluirFormulario, listarLeads, avancarLead, listarConversas, enviarNaConversa, type Deps,
} from "../lib/instagram-funil";
import { transporteMeta, urlAutorizacao, trocarCodigo, assinarState, lerState, ESCOPOS } from "../lib/instagram-graph";
import { menuDaClinica, resolverPorAlias } from "../lib/atendimento-acoes";

const router: IRouter = Router();
let migrado: Promise<void> | null = null;
const garantir = () => (migrado ??= migrarInstagram(pool).catch((e) => { migrado = null; throw e; }));

function baseUrl(req?: Request): string {
  const d = (process.env.REPLIT_DOMAINS ?? "").split(",")[0]?.trim();
  if (d) return d.startsWith("http") ? d : `https://${d}`;
  const host = req?.header("x-forwarded-host") ?? req?.header("host") ?? "localhost";
  return `${req?.header("x-forwarded-proto") ?? "https"}://${host}`;
}
const cofre = { set: (k: string, v: string) => setSecret(k, v, "instagram"), get: (k: string) => getSecret(k), del: (k: string) => deleteSecret(k) };

/** CAN determinístico: só responde com ação de tipo texto cujo texto foi aprovado na curadoria. Nunca usa IA. */
async function responderAcao(empresaId: number, texto: string) {
  const { acoes } = await menuDaClinica(empresaId);
  const a = resolverPorAlias(texto, acoes);
  const t = a?.tipoAcao === "texto" ? (a.parametros as { texto?: unknown }).texto : null;
  return a && typeof t === "string" && t.trim() ? { texto: t.trim(), acao: a.codigo } : null;
}
const deps = (req?: Request): Deps => ({ q: pool, cofre, transporte: transporteMeta(), baseUrlPublica: baseUrl(req), agora: () => new Date(), responderAcao });

/* ---------- Webhook oficial (público; autenticidade pela assinatura) ---------- */
router.get("/instagram/webhook", async (req, res): Promise<void> => {
  const r = responderDesafio(req.query as Record<string, unknown>, (await getSecret("instagram.verifyToken")) ?? "");
  if (!r.ok) { res.sendStatus(403); return; }
  res.type("text/plain").send(r.challenge);
});

router.post("/instagram/webhook", async (req, res): Promise<void> => {
  const segredo = await getSecret("instagram.appSecret");
  if (!segredo) { res.status(503).json({ error: "Instagram não configurado (segredo do aplicativo ausente)." }); return; }
  const bruto = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!bruto || !assinaturaValida(bruto, req.header("x-hub-signature-256"), segredo)) { res.sendStatus(403); return; }
  try {
    await garantir();
    const d = deps(req);
    for (const c of extrairComentarios(req.body)) await processarComentario(d, c);
    for (const ev of extrairEventos(req.body)) await processarMensagem(d, ev);
    res.sendStatus(200);
  } catch (e) {
    req.log?.error?.({ err: String(e) }, "instagram webhook falhou");
    res.sendStatus(500); // a Meta reenvia; a idempotência por evento impede duplicação
  }
});

/* ---------- Conexão da clínica (OAuth) ---------- */
router.get("/instagram/status", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantir();
  const [appId, appSecret, verify] = await Promise.all([getSecret("instagram.appId"), getSecret("instagram.appSecret"), getSecret("instagram.verifyToken")]);
  res.json({
    appConfigurado: !!(appId && appSecret && verify), webhookUrl: `${baseUrl(req)}/api/instagram/webhook`, redirectUri: `${baseUrl(req)}/api/instagram/oauth/callback`, escopos: ESCOPOS,
    pendenciasMeta: [
      !appId || !appSecret ? "Criar o aplicativo no painel Meta for Developers e guardar o identificador e o segredo do aplicativo no cofre (chaves instagram.appId e instagram.appSecret)." : null,
      !verify ? "Definir o token de verificação do webhook (chave instagram.verifyToken) e informá-lo no painel Meta." : null,
      "Cadastrar a URL do webhook e a URL de retorno do OAuth no painel Meta e assinar os campos messages e comments.",
      "Para contas de clínicas que não são testadoras do aplicativo, concluir a Revisão do Aplicativo (acesso avançado) para as permissões de mensagens e comentários.",
    ].filter(Boolean),
    contas: await listarContas(deps(req), req.messageEmpresaId!),
  });
});

router.post("/instagram/oauth/iniciar", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const [appId, state] = [await getSecret("instagram.appId"), await getSecret("session.secret") ?? process.env.SESSION_SECRET ?? ""];
  if (!appId || !state) { res.status(503).json({ error: "Aplicativo Meta ainda não configurado. Veja as pendências em Instagram > Estado da conexão." }); return; }
  res.json({ url: urlAutorizacao(appId, `${baseUrl(req)}/api/instagram/oauth/callback`, assinarState(req.messageEmpresaId!, state)) });
});

router.get("/instagram/oauth/callback", async (req, res): Promise<void> => {
  const segredoState = (await getSecret("session.secret")) ?? process.env.SESSION_SECRET ?? "";
  const empresaId = segredoState ? lerState(String(req.query.state ?? ""), segredoState) : null;
  const fim = (m: string, ok = false) => res.status(ok ? 200 : 400).type("html").send(`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;max-width:480px;margin:40px auto;padding:0 16px"><h2>${ok ? "Instagram conectado" : "Conexão não concluída"}</h2><p>${m}</p><p>Pode fechar esta janela e voltar ao PAXMED.</p></body>`);
  if (!empresaId) { fim("Autorização inválida ou expirada. Inicie a conexão novamente pelo PAXMED."); return; }
  if (req.query.error || !req.query.code) { fim("A autorização foi negada ou cancelada no Instagram."); return; }
  try {
    await garantir();
    const [appId, appSecret] = await Promise.all([getSecret("instagram.appId"), getSecret("instagram.appSecret")]);
    if (!appId || !appSecret) { fim("Aplicativo Meta não configurado."); return; }
    const c = await trocarCodigo(fetch, { appId, appSecret, redirectUri: `${baseUrl(req)}/api/instagram/oauth/callback`, code: String(req.query.code) });
    await conectarConta({ q: pool, cofre }, { empresaId, igUserId: c.igUserId, username: c.username ?? undefined, token: c.token, expiraEm: c.expiraEm });
    fim(`Conta ${c.username ?? c.igUserId} conectada a esta clínica.`, true);
  } catch (e) {
    fim(e instanceof Error && e.message === "conta_de_outra_clinica" ? "Esta conta do Instagram já está conectada a outra clínica." : "Não foi possível concluir a conexão.");
  }
});

router.delete("/instagram/contas/:id", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantir();
  const ok = await desvincularConta({ q: pool, cofre }, req.messageEmpresaId!, Number(req.params.id));
  ok ? res.json({ ok: true }) : res.status(404).json({ error: "Conta não encontrada nesta clínica." });
});

/* ---------- Campanhas, leads e conversas (painel) ---------- */
router.get("/instagram/campanhas", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => { await garantir(); res.json(await listarCampanhas(pool, req.messageEmpresaId!)); });

router.post("/instagram/campanhas", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantir();
  const b = req.body ?? {}, empresaId = req.messageEmpresaId!;
  const unidadeId = b.unidadeId != null ? Number(b.unidadeId) : null, profissionalId = b.profissionalId != null ? Number(b.profissionalId) : null;
  if (unidadeId != null && !(await db.execute(sql`SELECT 1 FROM locations WHERE id=${unidadeId} AND empresa_id=${empresaId}`)).rows.length) { res.status(422).json({ error: "Unidade não pertence a esta clínica." }); return; }
  if (profissionalId != null && !(await db.execute(sql`SELECT 1 FROM professionals p WHERE p.id=${profissionalId} AND (p.empresa_id=${empresaId} OR EXISTS (SELECT 1 FROM professional_papeis_empresa x WHERE x.professional_id=p.id AND x.empresa_id=${empresaId}))`)).rows.length) { res.status(422).json({ error: "Profissional não é vinculado a esta clínica." }); return; }
  try {
    const id = await criarCampanha(pool, empresaId, {
      contaId: Number(b.contaId), nome: String(b.nome ?? "").trim() || "Campanha", mediaId: b.mediaId ? String(b.mediaId) : null, palavrasChave: Array.isArray(b.palavrasChave) ? b.palavrasChave.map(String) : [],
      inicio: b.inicio ? new Date(b.inicio) : null, fim: b.fim ? new Date(b.fim) : null, mensagemInicial: String(b.mensagemInicial ?? ""), profissionalId, unidadeId,
      servico: b.servico ? String(b.servico) : null, tags: Array.isArray(b.tags) ? b.tags.map(String) : [], limiteEnvios: b.limiteEnvios != null ? Number(b.limiteEnvios) : null,
    });
    res.status(201).json({ id, ativa: false });
  } catch (e) { res.status(422).json({ error: e instanceof Error ? e.message : "Dados inválidos." }); }
});

router.patch("/instagram/campanhas/:id", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantir();
  (await ligarCampanha(pool, req.messageEmpresaId!, Number(req.params.id), req.body?.ativa === true)) ? res.json({ ok: true }) : res.status(404).json({ error: "Campanha não encontrada nesta clínica." });
});

router.get("/instagram/leads", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => { await garantir(); res.json(await listarLeads(pool, req.messageEmpresaId!)); });
router.patch("/instagram/leads/:id", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantir();
  try { (await avancarLead(pool, req.messageEmpresaId!, Number(req.params.id), String(req.body?.etapa ?? ""))) ? res.json({ ok: true }) : res.status(404).json({ error: "Lead não encontrado nesta clínica." }); }
  catch { res.status(422).json({ error: "Etapa inválida." }); }
});

router.get("/instagram/conversas", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => { await garantir(); res.json(await listarConversas(pool, req.messageEmpresaId!)); });
router.post("/instagram/conversas/:id/responder", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantir();
  const texto = String(req.body?.texto ?? "").trim();
  if (!texto || texto.length > 1000) { res.status(400).json({ error: "Informe o texto (até 1000 caracteres)." }); return; }
  const r = await enviarNaConversa(deps(req), req.messageEmpresaId!, Number(req.params.id), texto, "equipe");
  r.ok ? res.json({ ok: true, messageId: r.messageId }) : res.status(r.motivo === "conversa_inexistente" ? 404 : 409).json({ ok: false, motivo: r.motivo ?? r.erro });
});

/* ---------- Formulário público por token (sem login; token único com validade) ---------- */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pagina = (t: string, corpo: string) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(t)}</title><style>body{font-family:system-ui,sans-serif;background:#f4f6fa;margin:0}main{max-width:480px;margin:0 auto;padding:20px}form,.c{background:#fff;border-radius:8px;padding:18px;box-shadow:0 1px 4px #0002}label{display:block;font-weight:600;font-size:14px;margin-top:12px}input,textarea{width:100%;box-sizing:border-box;padding:10px;font-size:16px;border:1px solid #9aa7bd;border-radius:6px}.k{font-weight:400;display:flex;gap:8px;align-items:flex-start}.k input{width:auto;margin-top:3px}button{margin-top:16px;width:100%;padding:12px;font-size:16px;font-weight:700;background:#16294a;color:#fff;border:0;border-radius:6px}small{color:#51607a}</style></head><body><main>${corpo}</main></body></html>`;
const motivoTxt: Record<string, string> = { inexistente: "Este link não é válido.", expirado: "Este link expirou. Comente novamente na publicação para receber outro.", ja_concluido: "Este formulário já foi enviado. Obrigado!" };

router.get("/instagram/formulario/:token", async (req, res): Promise<void> => {
  await garantir();
  const f = await abrirFormulario({ q: pool, agora: () => new Date() }, req.params.token);
  res.setHeader("Cache-Control", "no-store");
  if (!f.ok) { res.status(f.motivo === "inexistente" ? 404 : 410).type("html").send(pagina("Formulário", `<div class="c"><p>${motivoTxt[f.motivo]}</p></div>`)); return; }
  res.type("html").send(pagina(f.empresaNome, `<form method="post"><h2>${esc(f.empresaNome)}</h2><p>${esc(f.servico ?? f.campanha)}</p>
<label>Nome<input name="nome" required maxlength="120" autocomplete="name"></label>
<label>Telefone (com DDD) ou e-mail<input name="contato" required maxlength="160" autocomplete="tel"></label>
<label>Assunto de interesse<textarea name="assunto" rows="3" maxlength="300"></textarea></label>
<small>Não informe aqui dados de saúde. A equipe tratará isso em ambiente próprio, no atendimento.</small>
<label class="k"><input type="checkbox" name="consentimentoContato" value="1" required> Autorizo a clínica a entrar em contato comigo sobre este assunto.</label>
<label class="k"><input type="checkbox" name="consentimentoDados" value="1" required> Concordo com o uso dos meus dados para este contato, conforme a LGPD.</label>
<button type="submit">Enviar</button></form>`));
});

router.post("/instagram/formulario/:token", async (req, res): Promise<void> => {
  await garantir();
  const b = req.body ?? {};
  const r = await concluirFormulario({ q: pool, agora: () => new Date() }, req.params.token, {
    nome: String(b.nome ?? ""), contato: String(b.contato ?? ""), assunto: String(b.assunto ?? ""), consentimentoContato: b.consentimentoContato === "1" || b.consentimentoContato === true, consentimentoDados: b.consentimentoDados === "1" || b.consentimentoDados === true,
  });
  const msg: Record<string, string> = { token_invalido: motivoTxt.inexistente, expirado: motivoTxt.expirado, ja_concluido: motivoTxt.ja_concluido, consentimento_obrigatorio: "Marque as duas autorizações para continuar.", dados_invalidos: "Confira o nome e o contato (telefone com DDD ou e-mail)." };
  if (!r.ok) { res.status(r.erro === "consentimento_obrigatorio" || r.erro === "dados_invalidos" ? 422 : 410).type("html").send(pagina("Formulário", `<div class="c"><p>${msg[r.erro]}</p><p><a href="">Voltar</a></p></div>`)); return; }
  res.type("html").send(pagina("Recebido", `<div class="c"><h2>Recebemos seus dados</h2><p>A equipe da clínica entrará em contato em breve.</p></div>`));
});

export default router;
