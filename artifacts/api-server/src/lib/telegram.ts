/**
 * Canal Telegram (Paxter) — NATIVO, com modo MOCK automático.
 *
 * Inclui getWebhookInfo() para diagnóstico: detecta se o webhook ainda está
 * ativo ou foi silenciosamente substituído por polling (takeover por getUpdates).
 *
 * Linha vermelha do CEO: NUNCA logar nem expor o valor do token. O token vive
 * no cofre cifrado (chave `telegram.botToken`) e é hidratado para process.env
 * sob demanda. Sem token, o canal opera em MOCK (loga só destino + tamanho da
 * mensagem) — o boot e a fila de notificação nunca caem por falta de segredo.
 */

import { logger } from "./logger";
import { getSecret } from "./secure-settings";

let _tokenCarregado = false;
async function ensureTelegramTokenLoaded(): Promise<void> {
  if (_tokenCarregado) return;
  _tokenCarregado = true;
  if (process.env["TELEGRAM_BOT_TOKEN"]) return;
  try {
    const tok = await getSecret("telegram.botToken");
    if (tok && tok.trim()) process.env["TELEGRAM_BOT_TOKEN"] = tok.trim();
  } catch (e) {
    logger.warn({ err: (e as Error).message }, "[telegram] falha ao ler token do cofre");
  }
}

export interface WebhookInfo {
  /** URL do webhook cadastrado no Telegram. Vazio = sem webhook (polling ativo ou nunca configurado). */
  url: string;
  hasCustomCertificate: boolean;
  pendingUpdateCount: number;
  /** Último erro retornado pelo Telegram ao tentar entregar um update. */
  lastErrorMessage?: string;
  lastErrorDate?: number;
  maxConnections?: number;
  /** Dados brutos quando o token está ausente (MOCK) ou quando a chamada falhou. */
  mock?: boolean;
  fetchError?: string;
}

/** Monta a URL pública do webhook sem expor ou registrar credenciais. */
export function resolveTelegramWebhookUrl(
  env: NodeJS.ProcessEnv = process.env,
): { url: string | null; error?: string } {
  const httpsOrigin = (value: string): string | null => {
    const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || !parsed.hostname) return null;
      return parsed.origin;
    } catch {
      return null;
    }
  };

  const publicBaseUrl = env["PUBLIC_BASE_URL"]?.trim();
  if (publicBaseUrl) {
    const origin = httpsOrigin(publicBaseUrl);
    if (!origin) {
      const protocol = /^https?:\/\//i.test(publicBaseUrl)
        ? (() => { try { return new URL(publicBaseUrl).protocol; } catch { return ""; } })()
        : "https:";
      return {
        url: null,
        error: protocol && protocol !== "https:" ? "public_base_url_https_required" : "public_base_url_invalid",
      };
    }
    if (env["NODE_ENV"] === "production" && new URL(origin).hostname.endsWith(".replit.dev")) {
      return { url: null, error: "dominio_temporario_nao_permitido_em_producao" };
    }
    return { url: `${origin}/api/webhooks/telegram` };
  }

  const railwayDomain = env["RAILWAY_PUBLIC_DOMAIN"]?.trim();
  if (railwayDomain) {
    const origin = httpsOrigin(railwayDomain);
    if (!origin) return { url: null, error: "railway_public_domain_invalido" };
    if (env["NODE_ENV"] === "production" && new URL(origin).hostname.endsWith(".replit.dev")) {
      return { url: null, error: "dominio_temporario_nao_permitido_em_producao" };
    }
    return { url: `${origin}/api/webhooks/telegram` };
  }

  if (env["NODE_ENV"] === "production") return { url: null, error: "dominio_publico_ausente" };

  const developmentDomain = env["REPLIT_DEV_DOMAIN"]?.trim();
  if (!developmentDomain) return { url: null, error: "dominio_publico_ausente" };
  const origin = httpsOrigin(developmentDomain);
  if (!origin) return { url: null, error: "dominio_desenvolvimento_invalido" };
  return { url: `${origin}/api/webhooks/telegram` };
}

/**
 * Consulta o Telegram para saber se o webhook ainda está registrado.
 * Retorna WebhookInfo com `url` vazio quando não há webhook (polling assumiu ou nunca foi configurado).
 * MOCK quando não há token — nunca lança exceção.
 */
export async function getWebhookInfo(): Promise<WebhookInfo> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    return { url: "", hasCustomCertificate: false, pendingUpdateCount: 0, mock: true };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
    if (!resp.ok) {
      return {
        url: "",
        hasCustomCertificate: false,
        pendingUpdateCount: 0,
        fetchError: `telegram_http_${resp.status}`,
      };
    }
    const body = (await resp.json()) as {
      ok: boolean;
      result?: {
        url?: string;
        has_custom_certificate?: boolean;
        pending_update_count?: number;
        last_error_message?: string;
        last_error_date?: number;
        max_connections?: number;
      };
    };
    if (!body.ok || !body.result) {
      return { url: "", hasCustomCertificate: false, pendingUpdateCount: 0, fetchError: "telegram_api_not_ok" };
    }
    const r = body.result;
    return {
      url: r.url ?? "",
      hasCustomCertificate: r.has_custom_certificate ?? false,
      pendingUpdateCount: r.pending_update_count ?? 0,
      lastErrorMessage: r.last_error_message,
      lastErrorDate: r.last_error_date,
      maxConnections: r.max_connections,
    };
  } catch (e) {
    return {
      url: "",
      hasCustomCertificate: false,
      pendingUpdateCount: 0,
      fetchError: (e as Error).message,
    };
  }
}

/**
 * Registra (ou atualiza) o webhook do bot no Telegram.
 * A URL prioriza PUBLIC_BASE_URL; em produção, não usa domínio temporário do Replit.
 * Em desenvolvimento, REPLIT_DEV_DOMAIN continua disponível como fallback.
 * MOCK quando sem token — nunca lança exceção.
 */
export async function setWebhook(): Promise<{ ok: boolean; description?: string; mock?: boolean; error?: string }> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    logger.warn("[telegram] setWebhook: sem token — operando em MOCK");
    return { ok: false, mock: true, error: "token_ausente" };
  }

  // PUBLIC_BASE_URL tem prioridade; Railway é fallback de produção e o domínio
  // temporário do Replit só é permitido fora de produção.
  const resolvedWebhook = resolveTelegramWebhookUrl();
  if (!resolvedWebhook.url) {
    return { ok: false, error: resolvedWebhook.error ?? "dominio_publico_ausente" };
  }
  const webhookUrl = resolvedWebhook.url;

  // O segredo é obrigatório — sem ele o handler público descartará todos os
  // updates (fail-closed), registrando o webhook mas tornando o canal mudo.
  let secret: string | undefined;
  try {
    const s = await import("./secure-settings.js");
    const v = await s.getSecret("telegram.webhookSecret");
    if (v && v.trim()) secret = v.trim();
  } catch {
    // segredo não pôde ser lido
  }
  if (!secret) {
    logger.warn("[telegram] setWebhook: segredo telegram.webhookSecret ausente no cofre — abortando");
    return { ok: false, error: "webhook_secret_ausente" };
  }

  try {
    const body: Record<string, unknown> = { url: webhookUrl, secret_token: secret };

    const resp = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await resp.json()) as { ok: boolean; description?: string };
    logger.info({ ok: data.ok, webhookUrl, description: data.description }, "[telegram] setWebhook resultado");
    return { ok: data.ok, description: data.description };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
/** True quando há token configurado (cofre ou env). Nunca expõe o valor. */
export async function isTelegramConfigured(): Promise<boolean> {
  await ensureTelegramTokenLoaded();
  return Boolean(process.env["TELEGRAM_BOT_TOKEN"]);
}

export interface TelegramResult {
  sent: boolean;
  mock: boolean;
  error?: string;
  /** Identificador da mensagem aceito pelo Telegram (prova de envio real). */
  messageId?: number;
}

/** Envia texto a um chat. MOCK quando sem token (nunca falha por isso). */
export async function sendTelegram(
  chatId: string,
  text: string,
  options: { disableWebPagePreview?: boolean } = {},
): Promise<TelegramResult> {
  // ChatId especial: força falha para testar o fallback Slack (endpoint de teste).
  if (chatId === "PADAXOR_TEST_FORCE_FAIL") {
    logger.info({ chatId }, "[telegram] TEST_FORCE_FAIL — simulando rejeição forçada do Telegram");
    return { sent: false, mock: false, error: "TEST_FORCED_FAIL — chatId de teste, sem chamada real à API" };
  }

  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    // MOCK: registra só metadados — JAMAIS o token.
    logger.info({ len: text.length }, "[telegram] MOCK envio (sem token no cofre)");
    return { sent: true, mock: true };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: options.disableWebPagePreview ?? false,
      }),
    });
    if (!resp.ok) {
      return { sent: false, mock: false, error: `telegram_http_${resp.status}` };
    }
    const data: unknown = await resp.json();
    if (!data || typeof data !== "object" || !("ok" in data) || data.ok !== true
      || !("result" in data) || !data.result || typeof data.result !== "object"
      || !("message_id" in data.result) || typeof data.result.message_id !== "number"
      || !Number.isSafeInteger(data.result.message_id) || data.result.message_id <= 0) {
      return { sent: false, mock: false, error: "telegram_resultado_invalido" };
    }
    return { sent: true, mock: false, messageId: data.result.message_id };
  } catch (e) {
    logger.warn({ nome: (e as Error)?.name, causa: String((e as { cause?: { code?: unknown } })?.cause?.code ?? "") }, "[telegram] sendMessage falhou (rede/tempo)");
    return { sent: false, mock: false, error: "telegram_falha_de_rede_ou_timeout" };
  }
}

/**
 * Envia uma FOTO (banner de marca) com legenda HTML. Usado pelo Motor Único
 * para vestir a marca no Telegram. MOCK quando sem token (nunca falha por isso).
 * Se o sendPhoto falhar por causa da URL da imagem, degrada para sendMessage
 * (texto puro) — a mensagem chega mesmo sem o banner.
 */
export async function sendTelegramPhoto(
  chatId: string,
  photoUrl: string,
  caption: string,
): Promise<TelegramResult> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    logger.info({ len: caption.length }, "[telegram] MOCK envio de foto (sem token no cofre)");
    return { sent: true, mock: true };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        photo: photoUrl,
        caption,
        parse_mode: "HTML",
      }),
    });
    if (resp.ok) return { sent: true, mock: false };
    // Degrade gracioso: se a foto não pôde ser buscada, manda só o texto.
    const corpo = await resp.text().catch(() => "");
    logger.warn({ status: resp.status, corpo: corpo.slice(0, 140) }, "[telegram] sendPhoto falhou; degradando para texto");
    return await sendTelegram(chatId, caption);
  } catch (e) {
    return { sent: false, mock: false, error: (e as Error).message };
  }
}

/**
 * Envia uma FIGURINHA animada (WebP 512x512) no Telegram via sendSticker.
 * Não aceita legenda — a figurinha chega limpa, como sticker nativo.
 * MOCK quando sem token (nunca falha por isso). Best-effort: falha silenciosa.
 */
export async function sendTelegramSticker(
  chatId: string,
  stickerUrl: string,
): Promise<TelegramResult> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    logger.info({ chatId }, "[telegram] MOCK figurinha (sem token no cofre)");
    return { sent: true, mock: true };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendSticker`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, sticker: stickerUrl }),
    });
    if (resp.ok) return { sent: true, mock: false };
    const corpo = await resp.text().catch(() => "");
    logger.warn({ status: resp.status, corpo: corpo.slice(0, 140) }, "[telegram] sendSticker falhou");
    return { sent: false, mock: false, error: `telegram_sticker_${resp.status}` };
  } catch (e) {
    return { sent: false, mock: false, error: (e as Error).message };
  }
}

/**
 * Envia uma ANIMAÇÃO (banner de marca com a faísca, GIF) com legenda HTML.
 * sendAnimation preserva o movimento (sendPhoto congelaria o GIF).
 * Degrade gracioso em cascata: animação -> foto estática -> texto puro.
 * MOCK quando sem token (nunca falha por isso).
 */
export async function sendTelegramAnimation(
  chatId: string,
  animationUrl: string,
  fallbackPhotoUrl: string,
  caption: string,
): Promise<TelegramResult> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    logger.info({ chatId, len: caption.length }, "[telegram] MOCK envio de animação (sem token no cofre)");
    return { sent: true, mock: true };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendAnimation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        animation: animationUrl,
        caption,
        parse_mode: "HTML",
      }),
    });
    if (resp.ok) return { sent: true, mock: false };
    const corpo = await resp.text().catch(() => "");
    logger.warn(
      { status: resp.status, corpo: corpo.slice(0, 140) },
      "[telegram] sendAnimation falhou; degradando para foto estática",
    );
    return await sendTelegramPhoto(chatId, fallbackPhotoUrl, caption);
  } catch (e) {
    return { sent: false, mock: false, error: (e as Error).message };
  }
}

// ── getMe / bot info ──────────────────────────────────────────────────────────
export interface TelegramBotInfo {
  username: string;
  firstName: string;
  /** true quando o token não está configurado — resposta segura sem API call */
  mock?: boolean;
}

/**
 * Consulta `getMe` no Telegram para saber o nome e @username atual do bot.
 * Nunca lança exceção: retorna mock quando token ausente ou falha de rede.
 */
export async function getTelegramBotInfo(): Promise<TelegramBotInfo> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    return { username: "Paduaclinica_bot", firstName: "PaxMed Bot", mock: true };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    const json = await resp.json() as { ok: boolean; result?: { username?: string; first_name?: string } };
    if (json.ok && json.result) {
      return {
        username: json.result.username ?? "",
        firstName: json.result.first_name ?? "",
        mock: false,
      };
    }
    logger.warn({ json }, "[telegram] getMe retornou ok:false");
    return { username: "", firstName: "Erro na resposta", mock: true };
  } catch (e) {
    logger.warn({ err: (e as Error).message }, "[telegram] getTelegramBotInfo falhou");
    return { username: "", firstName: "Erro de rede", mock: true };
  }
}

// ── setMyName — bidirecional com Telegram ────────────────────────────────────
/**
 * Muda o nome visível do bot via Telegram API `setMyName`.
 * O que o CEO altera na tela reflete imediatamente no Telegram.
 */
export async function setTelegramBotName(name: string): Promise<{ ok: boolean; error?: string }> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) return { ok: false, error: "Token do bot não configurado no cofre" };
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/setMyName`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const json = await resp.json() as { ok: boolean; description?: string };
    return { ok: json.ok === true, error: json.description };
  } catch (e) {
    logger.warn({ err: (e as Error).message }, "[telegram] setTelegramBotName falhou");
    return { ok: false, error: String(e) };
  }
}

/** Envia uma imagem gerada em memoria (flyer PaxMed) como foto, com legenda de texto curta. Sem degradar em silencio. */
export async function sendTelegramPhotoBuffer(chatId: string, png: Buffer, filename: string, caption: string): Promise<TelegramResult> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) return { sent: true, mock: true };
  try {
    const fd = new FormData();
    fd.append("chat_id", chatId);
    fd.append("caption", caption);
    fd.append("parse_mode", "HTML");
    fd.append("photo", new Blob([new Uint8Array(png)], { type: "image/png" }), filename);
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: fd, signal: AbortSignal.timeout(30_000) });
    if (!resp.ok) return { sent: false, mock: false, error: `telegram_http_${resp.status}` };
    const data: any = await resp.json();
    if (data?.ok !== true || !Number.isSafeInteger(data?.result?.message_id)) return { sent: false, mock: false, error: "telegram_resultado_invalido" };
    return { sent: true, mock: false };
  } catch {
    return { sent: false, mock: false, error: "telegram_falha_de_rede_ou_timeout" };
  }
}

/** Envia um arquivo (PDF ou imagem) guardado em memória como documento. Sem degradar em silêncio. */
export async function sendTelegramDocumentBuffer(chatId: string, bytes: Buffer, filename: string, mime: string): Promise<TelegramResult> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) return { sent: true, mock: true };
  try {
    const fd = new FormData();
    fd.append("chat_id", chatId);
    fd.append("document", new Blob([new Uint8Array(bytes)], { type: mime }), filename);
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: "POST", body: fd, signal: AbortSignal.timeout(60_000) });
    if (!resp.ok) return { sent: false, mock: false, error: `telegram_http_${resp.status}` };
    const data: any = await resp.json();
    if (data?.ok !== true || !Number.isSafeInteger(data?.result?.message_id)) return { sent: false, mock: false, error: "telegram_resultado_invalido" };
    return { sent: true, mock: false };
  } catch {
    return { sent: false, mock: false, error: "telegram_falha_de_rede_ou_timeout" };
  }
}

/**
 * Envia texto com UM botão que abre um mini aplicativo (web_app) dentro do Telegram.
 * Só envio: não depende do webhook. MOCK quando sem token.
 */
export async function sendTelegramBotaoWebApp(
  chatId: string,
  text: string,
  botao: { texto: string; url: string },
): Promise<TelegramResult> {
  await ensureTelegramTokenLoaded();
  const token = process.env["TELEGRAM_BOT_TOKEN"];
  if (!token) {
    logger.info({ len: text.length }, "[telegram] MOCK envio com botão web_app (sem token no cofre)");
    return { sent: true, mock: true };
  }
  try {
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        reply_markup: { inline_keyboard: [[{ text: botao.texto, web_app: { url: botao.url } }]] },
      }),
    });
    if (!resp.ok) return { sent: false, mock: false, error: `telegram_http_${resp.status}` };
    const data = await resp.json() as { ok?: boolean; result?: { message_id?: number } };
    if (data.ok !== true || !Number.isSafeInteger(data.result?.message_id)) {
      return { sent: false, mock: false, error: "telegram_resultado_invalido" };
    }
    return { sent: true, mock: false };
  } catch {
    return { sent: false, mock: false, error: "telegram_falha_de_rede_ou_timeout" };
  }
}
