/**
 * Instagram Direct (API oficial de Mensagens da Meta): núcleo puro e testável do webhook.
 * Não faz rede nem acessa banco. Valida desafio, valida assinatura e transforma o corpo em eventos
 * com chave de deduplicação. O identificador do remetente é o ID do Instagram (IGSID), nunca o nome de usuário.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** Passo de verificação (GET): a Meta envia hub.mode, hub.verify_token e hub.challenge. */
export function responderDesafio(q: Record<string, unknown>, tokenEsperado: string): { ok: true; challenge: string } | { ok: false } {
  if (!tokenEsperado) return { ok: false };
  const mode = String(q["hub.mode"] ?? ""), tok = String(q["hub.verify_token"] ?? ""), ch = String(q["hub.challenge"] ?? "");
  if (mode !== "subscribe" || !ch) return { ok: false };
  const a = Buffer.from(tok), b = Buffer.from(tokenEsperado);
  return a.length === b.length && timingSafeEqual(a, b) ? { ok: true, challenge: ch } : { ok: false };
}

/** Assinatura (POST): cabeçalho X-Hub-Signature-256 = "sha256=" + HMAC-SHA256 do corpo BRUTO com o segredo do aplicativo. */
export function assinaturaValida(corpoBruto: Buffer | string, cabecalho: string | undefined, segredoApp: string): boolean {
  if (!segredoApp || !cabecalho || !cabecalho.startsWith("sha256=")) return false;
  const esperado = createHmac("sha256", segredoApp).update(corpoBruto).digest("hex");
  const a = Buffer.from(cabecalho.slice(7), "utf8"), b = Buffer.from(esperado, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface EventoInstagram {
  chaveEvento: string;          // idempotência: mesma entrega repetida gera a mesma chave
  contaInstagramId: string;     // conta profissional da clínica (destinatário) -> resolve empresa/unidade
  remetenteIgsid: string;       // ID do remetente no Instagram (não é identidade clínica)
  tipo: "texto" | "anexo" | "resposta_story" | "eco" | "leitura" | "outro";
  texto: string | null;
  anexos: { tipo: string; url: string | null }[];
  referencia: { storyId?: string; storyUrl?: string } | null;
  mensagemId: string | null;
  enviadoEm: Date | null;
}

type Msg = { mid?: string; text?: string; is_echo?: boolean; attachments?: { type?: string; payload?: { url?: string } }[]; reply_to?: { story?: { id?: string; url?: string } } };

export function extrairEventos(corpo: unknown): EventoInstagram[] {
  const out: EventoInstagram[] = [];
  const b = corpo as { object?: string; entry?: { id?: string; messaging?: { sender?: { id?: string }; recipient?: { id?: string }; timestamp?: number; message?: Msg; read?: unknown }[] }[] };
  if (!b || b.object !== "instagram" || !Array.isArray(b.entry)) return out;
  for (const en of b.entry) {
    for (const m of en.messaging ?? []) {
      const remetente = String(m.sender?.id ?? ""), destino = String(m.recipient?.id ?? en.id ?? "");
      if (!remetente || !destino) continue;
      const msg = m.message;
      const ts = typeof m.timestamp === "number" ? new Date(m.timestamp) : null;
      if (!msg) { out.push({ chaveEvento: `ig:${destino}:${remetente}:${m.timestamp ?? "x"}:${m.read ? "leitura" : "outro"}`, contaInstagramId: destino, remetenteIgsid: remetente, tipo: m.read ? "leitura" : "outro", texto: null, anexos: [], referencia: null, mensagemId: null, enviadoEm: ts }); continue; }
      const story = msg.reply_to?.story;
      const anexos = (msg.attachments ?? []).map((a) => ({ tipo: String(a.type ?? "desconhecido"), url: a.payload?.url ?? null }));
      const tipo: EventoInstagram["tipo"] = msg.is_echo ? "eco" : story ? "resposta_story" : anexos.length && !msg.text ? "anexo" : "texto";
      out.push({
        chaveEvento: msg.mid ? `ig:${msg.mid}` : `ig:${destino}:${remetente}:${m.timestamp ?? "x"}`,
        contaInstagramId: msg.is_echo ? remetente : destino, remetenteIgsid: msg.is_echo ? destino : remetente,
        tipo, texto: msg.text ?? null, anexos, referencia: story ? { storyId: story.id, storyUrl: story.url } : null, mensagemId: msg.mid ?? null, enviadoEm: ts,
      });
    }
  }
  return out;
}

/** Janela de mensagens da Meta: resposta livre só até 24 horas após a última mensagem recebida do usuário. */
export const JANELA_RESPOSTA_HORAS = 24;
export function dentroDaJanela(ultimaMensagemDoUsuario: Date | null, agora: Date): boolean {
  return !!ultimaMensagemDoUsuario && agora.getTime() - ultimaMensagemDoUsuario.getTime() <= JANELA_RESPOSTA_HORAS * 3600e3;
}

/* ===== Funil comentário -> resposta privada (Private Replies) ===== */

export interface ComentarioInstagram {
  chaveEvento: string;       // idempotência por comentário
  contaInstagramId: string;  // conta profissional da clínica
  comentarioId: string;      // comment_id: único alvo permitido da resposta privada
  mediaId: string | null;
  autorIgsid: string | null; // ID do autor no Instagram (não é identidade clínica)
  texto: string;
  criadoEm: Date | null;
}

/** Eventos do campo "comments" do webhook (entry[].changes[] com field="comments"). */
export function extrairComentarios(corpo: unknown): ComentarioInstagram[] {
  const out: ComentarioInstagram[] = [];
  const b = corpo as { object?: string; entry?: { id?: string; time?: number; changes?: { field?: string; value?: { id?: string; text?: string; from?: { id?: string }; media?: { id?: string }; parent_id?: string } }[] }[] };
  if (!b || b.object !== "instagram" || !Array.isArray(b.entry)) return out;
  for (const en of b.entry) for (const c of en.changes ?? []) {
    const v = c.value;
    if (c.field !== "comments" || !v?.id || !en.id || typeof v.text !== "string") continue;
    if (v.parent_id) continue; // resposta a outro comentário: não participa do funil
    if (v.from?.id && v.from.id === en.id) continue; // comentário da própria clínica
    out.push({ chaveEvento: `igc:${v.id}`, contaInstagramId: en.id, comentarioId: v.id, mediaId: v.media?.id ?? null, autorIgsid: v.from?.id ?? null, texto: v.text, criadoEm: en.time ? new Date(en.time * 1000) : null });
  }
  return out;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export interface CampanhaInstagram {
  id: number; ativa: boolean; contaInstagramId: string; mediaId: string | null;
  palavrasChave: string[]; inicio: Date | null; fim: Date | null; limiteEnvios: number | null; enviados: number;
}

export type Decisao = { enviar: true } | { enviar: false; motivo: "campanha_inativa" | "fora_da_vigencia" | "outra_conta" | "outra_midia" | "sem_palavra_chave" | "limite_atingido" | "comentario_ja_respondido" | "prazo_de_7_dias_expirado" };

export const PRAZO_RESPOSTA_PRIVADA_DIAS = 7;

/** Decide se o comentário autoriza UMA resposta privada. Nunca envia a quem não comentou a palavra-chave. */
export function decidirRespostaPrivada(c: ComentarioInstagram, camp: CampanhaInstagram, agora: Date, jaRespondido: boolean): Decisao {
  if (!camp.ativa) return { enviar: false, motivo: "campanha_inativa" };
  if (camp.contaInstagramId !== c.contaInstagramId) return { enviar: false, motivo: "outra_conta" };
  if ((camp.inicio && agora < camp.inicio) || (camp.fim && agora > camp.fim)) return { enviar: false, motivo: "fora_da_vigencia" };
  if (camp.mediaId && camp.mediaId !== c.mediaId) return { enviar: false, motivo: "outra_midia" };
  const t = ` ${semAcento(c.texto).replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ")} `;
  if (!camp.palavrasChave.some((p) => p.trim() && t.includes(` ${semAcento(p)} `))) return { enviar: false, motivo: "sem_palavra_chave" };
  if (jaRespondido) return { enviar: false, motivo: "comentario_ja_respondido" };
  if (c.criadoEm && agora.getTime() - c.criadoEm.getTime() > PRAZO_RESPOSTA_PRIVADA_DIAS * 86400e3) return { enviar: false, motivo: "prazo_de_7_dias_expirado" };
  if (camp.limiteEnvios != null && camp.enviados >= camp.limiteEnvios) return { enviar: false, motivo: "limite_atingido" };
  return { enviar: true };
}
