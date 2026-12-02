// Diagnóstico somente leitura da Evolution (estado, webhook, últimas mensagens). Não envia nada.
import { lerConfig, chamar, consultarConexao, contatosAutorizados, mascararContato } from "../lib/evolution";
import { pool } from "@workspace/db";
const e = 5;
const cfg = await lerConfig(e);
console.log("config:", cfg ? { base: cfg.baseUrl.replace(/\/\/([^/]{4})[^/]*/, "//$1***"), instancia: cfg.instanceName } : null);
console.log("conexao:", await consultarConexao(e));
console.log("autorizados:", contatosAutorizados().map(mascararContato));
if (cfg) {
  const w = await chamar(cfg, "GET", `/webhook/find/${cfg.instanceName}`);
  const j = w.json as any;
  console.log("webhook:", w.status, { enabled: j?.enabled, events: j?.events, url: String(j?.url ?? "").replace(/\/webhook\/\d+\/.*/, "/webhook/5/***") });
  const m = await chamar(cfg, "POST", `/chat/findMessages/${cfg.instanceName}`, { where: {}, limit: 8 });
  const arr: any[] = m.json?.messages?.records ?? m.json?.records ?? (Array.isArray(m.json) ? m.json : []);
  console.log("msgs status", m.status, "n", arr.length);
  for (const x of arr.slice(0, 8)) console.log({ fromMe: x.key?.fromMe, jid: String(x.key?.remoteJid ?? "").replace(/\d{6}(?=\d{4}@)/, "******"), alt: Boolean(x.key?.remoteJidAlt), ts: x.messageTimestamp, txt: String(x.message?.conversation ?? x.message?.extendedTextMessage?.text ?? Object.keys(x.message ?? {})[0] ?? "").slice(0, 40) });
}
await pool.end();
