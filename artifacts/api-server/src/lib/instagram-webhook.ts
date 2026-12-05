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
