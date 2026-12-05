/**
 * Instagram Direct + funil "comentário com palavra-chave -> resposta privada -> formulário -> lead de paciente".
 * Persistência e orquestração por empresa (clínica). O transporte (Graph API) e o cofre são injetados:
 * em produção usam a API oficial da Meta; nos testes, simuladores. Nada aqui afirma entrega real sem retorno do provedor.
 * Leads de paciente ficam em tabela PRÓPRIA (leads_pacientes), nunca em vitrine_leads (B2B).
 */
import { createHash, randomBytes } from "node:crypto";
import { decidirRespostaPrivada, dentroDaJanela, type ComentarioInstagram, type EventoInstagram, type CampanhaInstagram } from "./instagram-webhook";

export interface Q { query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }> }
export interface Cofre { set(chave: string, valor: string): Promise<void>; get(chave: string): Promise<string | null>; del(chave: string): Promise<void> }
export interface ResultadoEnvio { ok: boolean; messageId?: string; erro?: string; tokenInvalido?: boolean }
export interface Transporte {
  enviarRespostaPrivada(a: { token: string; igUserId: string; commentId: string; texto: string }): Promise<ResultadoEnvio>;
  enviarDirect(a: { token: string; igUserId: string; destinatario: string; texto: string }): Promise<ResultadoEnvio>;
}
export interface Deps { q: Q; cofre: Cofre; transporte: Transporte; baseUrlPublica: string; agora: () => Date; responderAcao?: (empresaId: number, texto: string) => Promise<{ texto: string; acao: string } | null> }

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const pseudonimo = (empresaId: number, igsid: string) => sha(`${empresaId}|${igsid}`).slice(0, 16);
const chaveToken = (contaId: number) => `instagram.conta.${contaId}.token`;

export async function migrarInstagram(q: Q): Promise<void> {
  const ddl = [
    `CREATE TABLE IF NOT EXISTS instagram_contas (id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, unidade_id INTEGER, ig_user_id TEXT NOT NULL, username TEXT,
      status TEXT NOT NULL DEFAULT 'conectada', token_expira_em TIMESTAMPTZ, conectada_em TIMESTAMPTZ NOT NULL DEFAULT now(), desvinculada_em TIMESTAMPTZ, ultimo_diagnostico TEXT)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS instagram_contas_ativa_uq ON instagram_contas (ig_user_id) WHERE status <> 'desvinculada'`,
    `CREATE TABLE IF NOT EXISTS instagram_campanhas (id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, conta_id INTEGER NOT NULL, nome TEXT NOT NULL, media_id TEXT,
      palavras_chave TEXT[] NOT NULL, inicio TIMESTAMPTZ, fim TIMESTAMPTZ, mensagem_inicial TEXT NOT NULL, profissional_id INTEGER, unidade_id INTEGER, servico TEXT,
      tags TEXT[] NOT NULL DEFAULT '{}', limite_envios INTEGER, enviados INTEGER NOT NULL DEFAULT 0, ativa BOOLEAN NOT NULL DEFAULT FALSE, criada_em TIMESTAMPTZ NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS instagram_eventos (chave_evento TEXT PRIMARY KEY, conta_id INTEGER, empresa_id INTEGER, tipo TEXT NOT NULL, recebido_em TIMESTAMPTZ NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS instagram_envios (id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, campanha_id INTEGER NOT NULL, comentario_id TEXT NOT NULL UNIQUE,
      destinatario_pseudo TEXT, status TEXT NOT NULL, provedor_mensagem_id TEXT, erro TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS instagram_formularios (token_hash TEXT PRIMARY KEY, empresa_id INTEGER NOT NULL, campanha_id INTEGER NOT NULL, envio_id INTEGER NOT NULL,
      expira_em TIMESTAMPTZ NOT NULL, aberto_em TIMESTAMPTZ, concluido_em TIMESTAMPTZ)`,
    `CREATE TABLE IF NOT EXISTS instagram_conversas (id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, conta_id INTEGER NOT NULL, igsid TEXT NOT NULL, igsid_pseudo TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'aberta', ultima_usuario_em TIMESTAMPTZ, lead_id INTEGER, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (conta_id, igsid))`,
    `CREATE TABLE IF NOT EXISTS instagram_mensagens (id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, conversa_id INTEGER NOT NULL, sentido TEXT NOT NULL, texto TEXT,
      origem TEXT NOT NULL, provedor_mensagem_id TEXT, status TEXT NOT NULL, erro TEXT, criada_em TIMESTAMPTZ NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS leads_pacientes (id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, nome TEXT NOT NULL, contato TEXT NOT NULL, contato_chave TEXT NOT NULL,
      assunto TEXT, consentimento_contato BOOLEAN NOT NULL, consentimento_dados BOOLEAN NOT NULL, consentido_em TIMESTAMPTZ NOT NULL, origem JSONB NOT NULL DEFAULT '{}'::jsonb,
      unidade_id INTEGER, profissional_id INTEGER, servico TEXT, etapa TEXT NOT NULL DEFAULT 'concluido', criado_em TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE (empresa_id, contato_chave))`,
    `CREATE TABLE IF NOT EXISTS instagram_funil_etapas (id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, campanha_id INTEGER, envio_id INTEGER, lead_id INTEGER, etapa TEXT NOT NULL, em TIMESTAMPTZ NOT NULL DEFAULT now())`,
  ];
  for (const d of ddl) await q.query(d);
}

export const ETAPAS = ["comentario", "dm_aceito", "formulario_aberto", "concluido", "contato", "agendamento", "consulta"] as const;
async function etapa(q: Q, empresaId: number, e: (typeof ETAPAS)[number], ids: { campanhaId?: number; envioId?: number; leadId?: number }) {
  await q.query(`INSERT INTO instagram_funil_etapas (empresa_id,campanha_id,envio_id,lead_id,etapa) VALUES ($1,$2,$3,$4,$5)`, [empresaId, ids.campanhaId ?? null, ids.envioId ?? null, ids.leadId ?? null, e]);
}

/* ---------- Contas ---------- */
export async function conectarConta(d: Pick<Deps, "q" | "cofre">, a: { empresaId: number; unidadeId?: number | null; igUserId: string; username?: string; token: string; expiraEm: Date | null }) {
  const ja = (await d.q.query(`SELECT id, empresa_id FROM instagram_contas WHERE ig_user_id=$1 AND status<>'desvinculada'`, [a.igUserId])).rows[0];
  if (ja && ja.empresa_id !== a.empresaId) throw new Error("conta_de_outra_clinica");
  let id: number;
  if (ja) { id = ja.id; await d.q.query(`UPDATE instagram_contas SET status='conectada', username=$2, token_expira_em=$3, unidade_id=$4, ultimo_diagnostico=NULL WHERE id=$1`, [id, a.username ?? null, a.expiraEm, a.unidadeId ?? null]); }
  else id = (await d.q.query(`INSERT INTO instagram_contas (empresa_id,unidade_id,ig_user_id,username,token_expira_em) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [a.empresaId, a.unidadeId ?? null, a.igUserId, a.username ?? null, a.expiraEm])).rows[0].id;
  await d.cofre.set(chaveToken(id), a.token);
  return id;
}
export async function desvincularConta(d: Pick<Deps, "q" | "cofre">, empresaId: number, contaId: number): Promise<boolean> {
  const r = await d.q.query(`UPDATE instagram_contas SET status='desvinculada', desvinculada_em=now() WHERE id=$1 AND empresa_id=$2 AND status<>'desvinculada' RETURNING id`, [contaId, empresaId]);
  if (!r.rows.length) return false;
  await d.cofre.del(chaveToken(contaId));
  await d.q.query(`UPDATE instagram_campanhas SET ativa=FALSE WHERE conta_id=$1 AND empresa_id=$2`, [contaId, empresaId]);
  return true;
}
/** Estado verdadeiro da conexão, sem expor o token. */
export async function listarContas(d: Pick<Deps, "q" | "agora">, empresaId: number) {
  const r = await d.q.query(`SELECT id, unidade_id AS "unidadeId", ig_user_id AS "igUserId", username, status, token_expira_em AS "tokenExpiraEm", ultimo_diagnostico AS diagnostico FROM instagram_contas WHERE empresa_id=$1 AND status<>'desvinculada' ORDER BY id`, [empresaId]);
  return r.rows.map((c) => ({ ...c, tokenExpirado: c.tokenExpiraEm ? new Date(c.tokenExpiraEm) < d.agora() : false }));
}

/* ---------- Campanhas ---------- */
export interface CampanhaEntrada { contaId: number; nome: string; mediaId?: string | null; palavrasChave: string[]; inicio?: Date | null; fim?: Date | null; mensagemInicial: string; profissionalId?: number | null; unidadeId?: number | null; servico?: string | null; tags?: string[]; limiteEnvios?: number | null }
export async function criarCampanha(q: Q, empresaId: number, c: CampanhaEntrada): Promise<number> {
  const conta = (await q.query(`SELECT id FROM instagram_contas WHERE id=$1 AND empresa_id=$2 AND status<>'desvinculada'`, [c.contaId, empresaId])).rows[0];
  if (!conta) throw new Error("conta_inexistente_para_a_clinica");
  const palavras = c.palavrasChave.map((p) => p.trim()).filter(Boolean);
  if (!palavras.length) throw new Error("palavra_chave_obrigatoria");
  if (!c.mensagemInicial.trim()) throw new Error("mensagem_obrigatoria");
  return (await q.query(`INSERT INTO instagram_campanhas (empresa_id,conta_id,nome,media_id,palavras_chave,inicio,fim,mensagem_inicial,profissional_id,unidade_id,servico,tags,limite_envios)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [empresaId, c.contaId, c.nome, c.mediaId ?? null, palavras, c.inicio ?? null, c.fim ?? null, c.mensagemInicial.trim(), c.profissionalId ?? null, c.unidadeId ?? null, c.servico ?? null, c.tags ?? [], c.limiteEnvios ?? null])).rows[0].id;
}
export async function ligarCampanha(q: Q, empresaId: number, id: number, ativa: boolean): Promise<boolean> {
  return (await q.query(`UPDATE instagram_campanhas SET ativa=$3 WHERE id=$1 AND empresa_id=$2 RETURNING id`, [id, empresaId, ativa])).rows.length > 0;
}
export async function listarCampanhas(q: Q, empresaId: number) {
  const r = await q.query(`SELECT c.id, c.nome, c.conta_id AS "contaId", c.media_id AS "mediaId", c.palavras_chave AS "palavrasChave", c.inicio, c.fim, c.profissional_id AS "profissionalId",
      c.unidade_id AS "unidadeId", c.servico, c.tags, c.limite_envios AS "limiteEnvios", c.enviados, c.ativa,
      (SELECT count(*) FROM instagram_funil_etapas f WHERE f.campanha_id=c.id AND f.etapa='formulario_aberto')::int AS abertos,
      (SELECT count(*) FROM instagram_funil_etapas f WHERE f.campanha_id=c.id AND f.etapa='concluido')::int AS conversoes
    FROM instagram_campanhas c WHERE c.empresa_id=$1 ORDER BY c.id DESC`, [empresaId]);
  return r.rows;
}

/* ---------- Comentário -> resposta privada ---------- */
export type ResultadoComentario = { resultado: "ignorado_duplicado" | "conta_desconhecida" | "sem_campanha" | "recusado" | "aceito" | "falha"; motivo?: string; envioId?: number; messageId?: string };

export async function processarComentario(d: Deps, c: ComentarioInstagram): Promise<ResultadoComentario> {
  const conta = (await d.q.query(`SELECT id, empresa_id AS "empresaId", status FROM instagram_contas WHERE ig_user_id=$1 AND status='conectada'`, [c.contaInstagramId])).rows[0];
  if (!conta) return { resultado: "conta_desconhecida" };
  const novo = await d.q.query(`INSERT INTO instagram_eventos (chave_evento,conta_id,empresa_id,tipo) VALUES ($1,$2,$3,'comentario') ON CONFLICT DO NOTHING RETURNING chave_evento`, [c.chaveEvento, conta.id, conta.empresaId]);
  if (!novo.rows.length) return { resultado: "ignorado_duplicado" };
  const campanhas = (await d.q.query(`SELECT * FROM instagram_campanhas WHERE conta_id=$1 AND empresa_id=$2 AND ativa=TRUE ORDER BY id`, [conta.id, conta.empresaId])).rows;
  if (!campanhas.length) return { resultado: "sem_campanha" };
  const agora = d.agora();
  let motivoRecusa = "sem_palavra_chave";
  for (const row of campanhas) {
    const camp: CampanhaInstagram = { id: row.id, ativa: row.ativa, contaInstagramId: c.contaInstagramId, mediaId: row.media_id, palavrasChave: row.palavras_chave, inicio: row.inicio, fim: row.fim, limiteEnvios: row.limite_envios, enviados: row.enviados };
    const dec = decidirRespostaPrivada(c, camp, agora, false);
    if (!dec.enviar) { motivoRecusa = dec.motivo; continue; }
    // Reserva atômica: o índice único em comentario_id garante UMA resposta por comentário, mesmo com entregas simultâneas.
    const reserva = await d.q.query(`INSERT INTO instagram_envios (empresa_id,campanha_id,comentario_id,destinatario_pseudo,status) VALUES ($1,$2,$3,$4,'pendente') ON CONFLICT (comentario_id) DO NOTHING RETURNING id`,
      [conta.empresaId, row.id, c.comentarioId, c.autorIgsid ? pseudonimo(conta.empresaId, c.autorIgsid) : null]);
    if (!reserva.rows.length) return { resultado: "ignorado_duplicado" };
    const envioId: number = reserva.rows[0].id;
    await etapa(d.q, conta.empresaId, "comentario", { campanhaId: row.id, envioId });
    // Limite de envios: reserva incremento condicional (concorrência segura).
    const limite = await d.q.query(`UPDATE instagram_campanhas SET enviados=enviados+1 WHERE id=$1 AND (limite_envios IS NULL OR enviados<limite_envios) RETURNING id`, [row.id]);
    if (!limite.rows.length) { await d.q.query(`UPDATE instagram_envios SET status='recusado', erro='limite_atingido', atualizado_em=now() WHERE id=$1`, [envioId]); return { resultado: "recusado", motivo: "limite_atingido", envioId }; }
    const token = await d.cofre.get(chaveToken(conta.id));
    if (!token) { await finalizarEnvio(d.q, envioId, row.id, { ok: false, erro: "token_ausente", tokenInvalido: true }, conta.id); return { resultado: "falha", motivo: "token_ausente", envioId }; }
    const tk = randomBytes(24).toString("base64url");
    await d.q.query(`INSERT INTO instagram_formularios (token_hash,empresa_id,campanha_id,envio_id,expira_em) VALUES ($1,$2,$3,$4,$5)`, [sha(tk), conta.empresaId, row.id, envioId, new Date(agora.getTime() + 7 * 86400e3)]);
    const texto = `${row.mensagem_inicial}\n${d.baseUrlPublica.replace(/\/$/, "")}/api/instagram/formulario/${tk}`;
    const r = await d.transporte.enviarRespostaPrivada({ token, igUserId: c.contaInstagramId, commentId: c.comentarioId, texto });
    await finalizarEnvio(d.q, envioId, row.id, r, conta.id);
    if (r.ok) { await etapa(d.q, conta.empresaId, "dm_aceito", { campanhaId: row.id, envioId }); return { resultado: "aceito", envioId, messageId: r.messageId }; }
    return { resultado: "falha", motivo: r.erro, envioId };
  }
  return { resultado: "recusado", motivo: motivoRecusa };
}

async function finalizarEnvio(q: Q, envioId: number, campanhaId: number, r: ResultadoEnvio, contaId: number) {
  await q.query(`UPDATE instagram_envios SET status=$2, provedor_mensagem_id=$3, erro=$4, atualizado_em=now() WHERE id=$1`, [envioId, r.ok ? "aceito" : "falha", r.messageId ?? null, r.ok ? null : (r.erro ?? "erro_desconhecido")]);
  if (!r.ok) {
    await q.query(`UPDATE instagram_campanhas SET enviados=GREATEST(enviados-1,0) WHERE id=$1`, [campanhaId]); // falha não consome a cota
    if (r.tokenInvalido) await q.query(`UPDATE instagram_contas SET status='token_invalido', ultimo_diagnostico=$2 WHERE id=$1`, [contaId, r.erro ?? "token_invalido"]);
  }
}

/* ---------- Formulário público ---------- */
export type Formulario = { ok: true; empresaNome: string; campanha: string; servico: string | null } | { ok: false; motivo: "inexistente" | "expirado" | "ja_concluido" };
export async function abrirFormulario(d: Pick<Deps, "q" | "agora">, token: string): Promise<Formulario> {
  const f = (await d.q.query(`SELECT f.*, c.nome AS campanha, c.servico, e.nome AS empresa FROM instagram_formularios f JOIN instagram_campanhas c ON c.id=f.campanha_id JOIN empresas e ON e.id=f.empresa_id WHERE f.token_hash=$1`, [sha(token)])).rows[0];
  if (!f) return { ok: false, motivo: "inexistente" };
  if (f.concluido_em) return { ok: false, motivo: "ja_concluido" };
  if (new Date(f.expira_em) < d.agora()) return { ok: false, motivo: "expirado" };
  if (!f.aberto_em) { await d.q.query(`UPDATE instagram_formularios SET aberto_em=$2 WHERE token_hash=$1`, [sha(token), d.agora()]); await etapa(d.q, f.empresa_id, "formulario_aberto", { campanhaId: f.campanha_id, envioId: f.envio_id }); }
  return { ok: true, empresaNome: f.empresa, campanha: f.campanha, servico: f.servico };
}

const soDigitos = (s: string) => s.replace(/\D/g, "");
export function chaveContato(contato: string): string | null {
  const c = contato.trim().toLowerCase();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) return `e:${c}`;
  const t = soDigitos(c);
  if (t.length >= 10 && t.length <= 13) return `t:${t.length > 11 ? t.slice(-11) : t}`;
  return null;
}

export type Conclusao = { ok: true; leadId: number; novo: boolean } | { ok: false; erro: "token_invalido" | "expirado" | "ja_concluido" | "consentimento_obrigatorio" | "dados_invalidos" };
export async function concluirFormulario(d: Pick<Deps, "q" | "agora">, token: string, e: { nome: string; contato: string; assunto?: string; consentimentoContato: boolean; consentimentoDados: boolean; utm?: Record<string, string> }): Promise<Conclusao> {
  const f = (await d.q.query(`SELECT f.*, c.profissional_id, c.unidade_id, c.servico, c.media_id, c.conta_id, i.destinatario_pseudo FROM instagram_formularios f JOIN instagram_campanhas c ON c.id=f.campanha_id JOIN instagram_envios i ON i.id=f.envio_id WHERE f.token_hash=$1`, [sha(token)])).rows[0];
  if (!f) return { ok: false, erro: "token_invalido" };
  if (f.concluido_em) return { ok: false, erro: "ja_concluido" };
  if (new Date(f.expira_em) < d.agora()) return { ok: false, erro: "expirado" };
  if (e.consentimentoContato !== true || e.consentimentoDados !== true) return { ok: false, erro: "consentimento_obrigatorio" };
  const nome = e.nome.trim().slice(0, 120), chave = chaveContato(e.contato);
  if (nome.length < 2 || !chave) return { ok: false, erro: "dados_invalidos" };
  // Reserva o uso único do token antes de criar o lead (duplo clique/duas abas não geram dois leads).
  const uso = await d.q.query(`UPDATE instagram_formularios SET concluido_em=$2 WHERE token_hash=$1 AND concluido_em IS NULL RETURNING token_hash`, [sha(token), d.agora()]);
  if (!uso.rows.length) return { ok: false, erro: "ja_concluido" };
  const origem = { utm_source: "instagram", utm_campaign: e.utm?.utm_campaign ?? null, media_id: f.media_id, campanha_id: f.campanha_id, conta_instagram_id: f.conta_id, comentario_pseudo: f.destinatario_pseudo };
  const novo = await d.q.query(`INSERT INTO leads_pacientes (empresa_id,nome,contato,contato_chave,assunto,consentimento_contato,consentimento_dados,consentido_em,origem,unidade_id,profissional_id,servico)
    VALUES ($1,$2,$3,$4,$5,TRUE,TRUE,$6,$7::jsonb,$8,$9,$10) ON CONFLICT (empresa_id,contato_chave) DO NOTHING RETURNING id`,
    [f.empresa_id, nome, e.contato.trim().slice(0, 160), chave, (e.assunto ?? "").trim().slice(0, 300) || null, d.agora(), JSON.stringify(origem), f.unidade_id, f.profissional_id, f.servico]);
  let leadId: number, criado = novo.rows.length > 0;
  leadId = criado ? novo.rows[0].id : (await d.q.query(`SELECT id FROM leads_pacientes WHERE empresa_id=$1 AND contato_chave=$2`, [f.empresa_id, chave])).rows[0].id;
  await etapa(d.q, f.empresa_id, "concluido", { campanhaId: f.campanha_id, envioId: f.envio_id, leadId });
  return { ok: true, leadId, novo: criado };
}

export async function listarLeads(q: Q, empresaId: number) {
  return (await q.query(`SELECT id, nome, contato, assunto, etapa, servico, unidade_id AS "unidadeId", profissional_id AS "profissionalId", origem, criado_em AS "criadoEm" FROM leads_pacientes WHERE empresa_id=$1 ORDER BY id DESC LIMIT 300`, [empresaId])).rows;
}
const ETAPAS_LEAD = ["concluido", "contato", "agendamento", "consulta"] as const;
export async function avancarLead(q: Q, empresaId: number, leadId: number, nova: string): Promise<boolean> {
  if (!(ETAPAS_LEAD as readonly string[]).includes(nova)) throw new Error("etapa_invalida");
  const r = await q.query(`UPDATE leads_pacientes SET etapa=$3 WHERE id=$1 AND empresa_id=$2 RETURNING id`, [leadId, empresaId, nova]);
  if (!r.rows.length) return false;
  await etapa(q, empresaId, nova as (typeof ETAPAS)[number], { leadId });
  return true;
}

/* ---------- Direct recebido (janela de 24 h, CAN determinístico, escalonamento humano) ---------- */
export async function processarMensagem(d: Deps, ev: EventoInstagram): Promise<{ resultado: string; conversaId?: number }> {
  if (ev.tipo === "eco" || ev.tipo === "leitura" || ev.tipo === "outro") return { resultado: "ignorado_tipo" };
  const conta = (await d.q.query(`SELECT id, empresa_id AS "empresaId" FROM instagram_contas WHERE ig_user_id=$1 AND status='conectada'`, [ev.contaInstagramId])).rows[0];
  if (!conta) return { resultado: "conta_desconhecida" };
  const novo = await d.q.query(`INSERT INTO instagram_eventos (chave_evento,conta_id,empresa_id,tipo) VALUES ($1,$2,$3,'mensagem') ON CONFLICT DO NOTHING RETURNING chave_evento`, [ev.chaveEvento, conta.id, conta.empresaId]);
  if (!novo.rows.length) return { resultado: "ignorado_duplicado" };
  const ts = ev.enviadoEm ?? d.agora();
  const conv = (await d.q.query(`INSERT INTO instagram_conversas (empresa_id,conta_id,igsid,igsid_pseudo,ultima_usuario_em) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (conta_id,igsid) DO UPDATE SET ultima_usuario_em=GREATEST(instagram_conversas.ultima_usuario_em,EXCLUDED.ultima_usuario_em), atualizado_em=now() RETURNING id`,
    [conta.empresaId, conta.id, ev.remetenteIgsid, pseudonimo(conta.empresaId, ev.remetenteIgsid), ts])).rows[0].id as number;
  await d.q.query(`INSERT INTO instagram_mensagens (empresa_id,conversa_id,sentido,texto,origem,provedor_mensagem_id,status) VALUES ($1,$2,'entrada',$3,'instagram',$4,'recebida')`, [conta.empresaId, conv, ev.texto, ev.mensagemId]);
  // Mensagem desconhecida, anexo ou resposta a story: sem resposta automática; vai para a equipe.
  let resposta: { texto: string; acao: string } | null = null;
  if (ev.tipo === "texto" && ev.texto && d.responderAcao) resposta = await d.responderAcao(conta.empresaId, ev.texto);
  if (!resposta) { await d.q.query(`UPDATE instagram_conversas SET estado='aguardando_humano' WHERE id=$1`, [conv]); return { resultado: "escalado_humano", conversaId: conv }; }
  const r = await enviarNaConversa(d, conta.empresaId, conv, resposta.texto, "can:" + resposta.acao);
  return { resultado: r.ok ? "respondido_can" : "falha_envio", conversaId: conv };
}

/** Resposta (CAN ou equipe) no mesmo painel: só dentro da janela de 24 h e com conta conectada. */
export async function enviarNaConversa(d: Deps, empresaId: number, conversaId: number, texto: string, origem: string): Promise<ResultadoEnvio & { motivo?: string }> {
  const c = (await d.q.query(`SELECT v.id, v.igsid, v.ultima_usuario_em, a.id AS conta_id, a.ig_user_id, a.status FROM instagram_conversas v JOIN instagram_contas a ON a.id=v.conta_id WHERE v.id=$1 AND v.empresa_id=$2`, [conversaId, empresaId])).rows[0];
  if (!c) return { ok: false, erro: "conversa_inexistente", motivo: "conversa_inexistente" };
  const registrar = (status: string, erro: string | null, mid?: string) => d.q.query(`INSERT INTO instagram_mensagens (empresa_id,conversa_id,sentido,texto,origem,provedor_mensagem_id,status,erro) VALUES ($1,$2,'saida',$3,$4,$5,$6,$7)`, [empresaId, conversaId, texto, origem, mid ?? null, status, erro]);
  if (c.status !== "conectada") { await registrar("falha", "conta_" + c.status); return { ok: false, erro: "conta_" + c.status, motivo: "conta_" + c.status }; }
  if (!dentroDaJanela(c.ultima_usuario_em ? new Date(c.ultima_usuario_em) : null, d.agora())) { await registrar("bloqueada", "janela_24h_expirada"); return { ok: false, erro: "janela_24h_expirada", motivo: "janela_24h_expirada" }; }
  const token = await d.cofre.get(chaveToken(c.conta_id));
  if (!token) { await registrar("falha", "token_ausente"); return { ok: false, erro: "token_ausente", motivo: "token_ausente" }; }
  const r = await d.transporte.enviarDirect({ token, igUserId: c.ig_user_id, destinatario: c.igsid, texto });
  await registrar(r.ok ? "aceito" : "falha", r.ok ? null : (r.erro ?? "erro"), r.messageId);
  if (r.ok) await d.q.query(`UPDATE instagram_conversas SET estado='aberta', atualizado_em=now() WHERE id=$1`, [conversaId]);
  else if (r.tokenInvalido) await d.q.query(`UPDATE instagram_contas SET status='token_invalido', ultimo_diagnostico=$2 WHERE id=$1`, [c.conta_id, r.erro ?? "token_invalido"]);
  return r;
}

export async function listarConversas(q: Q, empresaId: number) {
  return (await q.query(`SELECT id, igsid_pseudo AS "pseudo", estado, ultima_usuario_em AS "ultimaUsuarioEm", atualizado_em AS "atualizadoEm" FROM instagram_conversas WHERE empresa_id=$1 ORDER BY (estado='aguardando_humano') DESC, atualizado_em DESC LIMIT 200`, [empresaId])).rows;
}
