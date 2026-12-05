/** Adaptador oficial: Instagram API com Instagram Login (graph.instagram.com). Sem credenciais, nada é enviado. */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { ResultadoEnvio, Transporte } from "./instagram-funil";

const GRAPH = "https://graph.instagram.com/v21.0";
export const ESCOPOS = ["instagram_business_basic", "instagram_business_manage_messages", "instagram_business_manage_comments"];

type F = typeof fetch;
async function enviar(f: F, token: string, igUserId: string, destino: Record<string, string>, texto: string): Promise<ResultadoEnvio> {
  try {
    const r = await f(`${GRAPH}/${encodeURIComponent(igUserId)}/messages`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ recipient: destino, message: { text: texto } }),
    });
    const j = (await r.json().catch(() => ({}))) as { message_id?: string; error?: { code?: number; message?: string } };
    if (r.ok && j.message_id) return { ok: true, messageId: j.message_id };
    const code = j.error?.code;
    return { ok: false, erro: `meta_${code ?? r.status}: ${j.error?.message ?? "recusado"}`.slice(0, 300), tokenInvalido: code === 190 || r.status === 401 };
  } catch (e) { return { ok: false, erro: `rede: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) }; }
}

export const transporteMeta = (f: F = fetch): Transporte => ({
  enviarRespostaPrivada: (a) => enviar(f, a.token, a.igUserId, { comment_id: a.commentId }, a.texto),
  enviarDirect: (a) => enviar(f, a.token, a.igUserId, { id: a.destinatario }, a.texto),
});

export function urlAutorizacao(appId: string, redirectUri: string, state: string): string {
  const p = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, response_type: "code", scope: ESCOPOS.join(","), state });
  return `https://www.instagram.com/oauth/authorize?${p}`;
}

/** Troca o código por token de longa duração (60 dias) e lê a conta. Erros viram exceção com mensagem clara. */
export async function trocarCodigo(f: F, a: { appId: string; appSecret: string; redirectUri: string; code: string }) {
  const curto = await f("https://api.instagram.com/oauth/access_token", { method: "POST", body: new URLSearchParams({ client_id: a.appId, client_secret: a.appSecret, grant_type: "authorization_code", redirect_uri: a.redirectUri, code: a.code }) });
  const cj = (await curto.json().catch(() => ({}))) as { access_token?: string; error_message?: string };
  if (!curto.ok || !cj.access_token) throw new Error(`Meta recusou o código: ${cj.error_message ?? curto.status}`);
  const longo = await f(`https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: a.appSecret, access_token: cj.access_token })}`);
  const lj = (await longo.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!longo.ok || !lj.access_token) throw new Error("Meta recusou a troca por token de longa duração.");
  const me = await f(`${GRAPH}/me?${new URLSearchParams({ fields: "user_id,username", access_token: lj.access_token })}`);
  const mj = (await me.json().catch(() => ({}))) as { user_id?: string; id?: string; username?: string };
  const igUserId = mj.user_id ?? mj.id;
  if (!me.ok || !igUserId) throw new Error("Não foi possível ler a conta profissional do Instagram.");
  return { token: lj.access_token, expiraEm: new Date(Date.now() + (lj.expires_in ?? 5184000) * 1000), igUserId: String(igUserId), username: mj.username ?? null };
}

export async function renovarToken(f: F, token: string) {
  const r = await f(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token })}`);
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: { code?: number } };
  if (!r.ok || !j.access_token) return { ok: false as const, tokenInvalido: j.error?.code === 190 };
  return { ok: true as const, token: j.access_token, expiraEm: new Date(Date.now() + (j.expires_in ?? 5184000) * 1000) };
}

/** "state" do OAuth: empresa + validade, assinado. Impede conectar a conta na clínica errada. */
export function assinarState(empresaId: number, segredo: string, agora = Date.now()): string {
  const corpo = Buffer.from(JSON.stringify({ e: empresaId, x: agora + 10 * 60e3 })).toString("base64url");
  return `${corpo}.${createHmac("sha256", segredo).update(corpo).digest("base64url")}`;
}
export function lerState(state: string, segredo: string, agora = Date.now()): number | null {
  const [corpo, sig] = state.split(".");
  if (!corpo || !sig) return null;
  const esp = createHmac("sha256", segredo).update(corpo).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(esp);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { const p = JSON.parse(Buffer.from(corpo, "base64url").toString()) as { e: number; x: number }; return p.x >= agora && Number.isSafeInteger(p.e) ? p.e : null; } catch { return null; }
}
