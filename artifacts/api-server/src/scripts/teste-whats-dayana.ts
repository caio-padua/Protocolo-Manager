/** Injeta uma mensagem como se a Dayana a tivesse enviado pelo WhatsApp (webhook real), sem rótulo de teste. */
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { getSecret } from "../lib/secure-settings";
import { chaveWebhook } from "../lib/evolution";
const texto = process.argv[2];
await db.execute(sql`UPDATE telegram_atendimento SET modo='ia' WHERE cliente_id=12`);
const token = await getSecret(chaveWebhook(5));
const inst = (await db.execute(sql`SELECT instance_name FROM evolution_instancias WHERE empresa_id=5`)).rows[0] as { instance_name: string };
const body = { event: "messages.upsert", instance: inst.instance_name, data: { key: { remoteJid: "5511913197163@s.whatsapp.net", fromMe: false, id: "SIM" + Date.now() }, message: { conversation: texto } } };
const r = await fetch(`http://localhost:8080/api/evolution/webhook/5/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
console.log("webhook HTTP", r.status);
await new Promise((x) => setTimeout(x, 9000));
const m = (await db.execute(sql`SELECT id,direcao,status,processamento,desfecho_atendimento,left(corpo,400) c FROM evolution_mensagens ORDER BY id DESC LIMIT 2`)).rows;
console.log(JSON.stringify(m, null, 1));
await pool.end();
