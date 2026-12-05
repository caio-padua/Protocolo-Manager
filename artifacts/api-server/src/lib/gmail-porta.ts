/**
 * Porta real do Gmail (conector Replit "google-mail"). Somente os métodos necessários; nunca grava token em log.
 * Leitura exige o escopo de leitura do Gmail; sem ele o provedor responde 401/403 e a ingestão pede reautorização.
 */
import { ReplitConnectors } from "@replit/connectors-sdk";
import { sendGmailMessage, getGmailAddress } from "./google-gmail";
import { ErroQuotaGmail, ErroTokenGmail, type PortaGmail } from "./gmail-canal";
import type { MensagemGmailApi } from "./gmail-mime";

const connectors = new ReplitConnectors();

async function chamar(caminho: string): Promise<unknown> {
  const r = await connectors.proxy("google-mail", caminho, { method: "GET" });
  if (r.status === 429) throw new ErroQuotaGmail("quota");
  if (r.status === 401 || r.status === 403) throw new ErroTokenGmail(`sem_acesso_${r.status}`);
  if (r.status === 404) throw new Error("nao_encontrado");
  if (!r.ok) throw new Error(`gmail_${r.status}`);
  return r.json();
}

/** Probe de escopo: só metadados (códigos e contagens). Não lê conteúdo, não grava, não envia. */
export async function probeEscopoGmail(): Promise<{ perfil: "ok" | "falha"; leitura: "ok" | "sem_escopo" | "falha"; detalhe: string }> {
  const perfil = await getGmailAddress();
  if (!perfil) return { perfil: "falha", leitura: "falha", detalhe: "perfil_indisponivel" };
  try { await chamar("/gmail/v1/users/me/messages?maxResults=1"); return { perfil: "ok", leitura: "ok", detalhe: "listagem_permitida" }; }
  catch (e) { return e instanceof ErroTokenGmail ? { perfil: "ok", leitura: "sem_escopo", detalhe: e.message } : { perfil: "ok", leitura: "falha", detalhe: e instanceof Error ? e.message : "erro" }; }
}

export const portaGmailReal: PortaGmail = {
  endereco: () => getGmailAddress(),
  async listarNovas({ historyId, max }) {
    const perfil = await chamar("/gmail/v1/users/me/profile") as { historyId?: string };
    if (historyId) {
      try {
        const h = await chamar(`/gmail/v1/users/me/history?startHistoryId=${encodeURIComponent(historyId)}&historyTypes=messageAdded&labelId=INBOX&maxResults=${max}`) as
          { history?: Array<{ messagesAdded?: Array<{ message: { id: string } }> }>; historyId?: string };
        const ids = [...new Set((h.history ?? []).flatMap((x) => (x.messagesAdded ?? []).map((m) => m.message.id)))];
        return { ids, historyId: h.historyId ?? perfil.historyId ?? historyId };
      } catch (e) { if (!(e instanceof Error) || e.message !== "nao_encontrado") throw e; /* histórico expirou: recomeça por listagem */ }
    }
    const l = await chamar(`/gmail/v1/users/me/messages?q=${encodeURIComponent("in:inbox newer_than:2d")}&maxResults=${max}`) as { messages?: Array<{ id: string }> };
    return { ids: (l.messages ?? []).map((m) => m.id), historyId: perfil.historyId ?? null };
  },
  async obter(id) { return await chamar(`/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`) as MensagemGmailApi; },
  enviar: (o) => sendGmailMessage(o),
};
