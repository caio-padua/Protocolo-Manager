// Envia ao webhook local um update do Telegram com o segredo do cofre (caminho real de entrada).
import { getSecret } from "../lib/secure-settings";
import { pool } from "@workspace/db";
const [chatId, ...resto] = process.argv.slice(2);
const texto = resto.join(" ");
const segredo = await getSecret("telegram.webhookSecret");
const updateId = Math.floor(Date.now() / 1000);
const r = await fetch("http://localhost:8080/api/webhooks/telegram", {
  method: "POST",
  headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": String(segredo) },
  body: JSON.stringify({ update_id: updateId, message: { message_id: updateId, date: updateId, chat: { id: Number(chatId), type: "private" }, from: { id: Number(chatId), is_bot: false, first_name: "Teste" }, text: texto } }),
});
console.log("status", r.status, "segredoPresente", Boolean(segredo));
await pool.end();
