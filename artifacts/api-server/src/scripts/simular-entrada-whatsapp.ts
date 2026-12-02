// Envia ao webhook local um evento messages.upsert da Evolution (caminho real de entrada, token do cofre).
import { getSecret } from "../lib/secure-settings";
import { chaveWebhook, lerConfig } from "../lib/evolution";
import { pool } from "@workspace/db";
const [numero, ...resto] = process.argv.slice(2);
const cfg = await lerConfig(5); const tok = await getSecret(chaveWebhook(5));
const id = "SIM" + Date.now();
const r = await fetch(`http://localhost:8080/api/evolution/webhook/5/${tok}`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ event: "messages.upsert", instance: cfg!.instanceName, data: { key: { remoteJid: `${numero}@s.whatsapp.net`, fromMe: false, id }, message: { conversation: resto.join(" ") }, messageTimestamp: Math.floor(Date.now() / 1000) } }),
});
console.log("status", r.status, id);
await pool.end();
