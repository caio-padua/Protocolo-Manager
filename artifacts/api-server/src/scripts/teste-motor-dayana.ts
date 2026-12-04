/**
 * Teste supervisionado: injeta perguntas como se a cliente 12 tivesse escrito no Telegram e deixa o motor real responder.
 * Uso: tsx src/scripts/teste-motor-dayana.ts "pergunta 1" "pergunta 2" ...
 */
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { gravarMensagemEntrada } from "../lib/telegram-inbox-store";
import { atenderMensagemTelegram, processarAtendimentosPendentes } from "../lib/atendimento-telegram-store";
import { sendTelegram } from "../lib/telegram";

const CLIENTE = 12;
const cli = (await db.execute(sql`SELECT id,name,empresa_id,telegram_chat_id FROM clients WHERE id=${CLIENTE}`)).rows[0] as { id: number; name: string; empresa_id: number; telegram_chat_id: string };
for (const pergunta of process.argv.slice(2)) {
  console.log(`\n=== PERGUNTA: ${pergunta}`);
  await db.execute(sql`UPDATE telegram_atendimento SET modo='ia' WHERE cliente_id=${CLIENTE}`);
  await sendTelegram(cli.telegram_chat_id, `[TESTE SUPERVISIONADO] Pergunta simulada: ${pergunta}`);
  const g = await gravarMensagemEntrada(db, { empresaId: cli.empresa_id, clienteId: cli.id, chatId: cli.telegram_chat_id, texto: pergunta, updateId: Math.floor(Date.now() / 1000) % 2000000000 });
  await atenderMensagemTelegram({ inboxMessageId: g.id, empresaId: cli.empresa_id, clienteId: cli.id, clienteNome: cli.name, chatId: cli.telegram_chat_id, texto: pergunta });
  let fim: { estado: string; desfecho: string | null; ultimo_erro: string | null } | undefined;
  for (let i = 0; i < 40; i++) {
    await processarAtendimentosPendentes();
    fim = (await db.execute(sql`SELECT estado,desfecho,ultimo_erro FROM telegram_atendimento_respostas WHERE inbox_message_id=${g.id}`)).rows[0] as typeof fim;
    if (fim && ["concluido", "encaminhado", "falhou", "ignorado", "pausado"].includes(fim.estado)) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  const saidas = (await db.execute(sql`SELECT texto FROM telegram_inbox_messages WHERE cliente_id=${CLIENTE} AND direcao='saida' AND recebida_em>=NOW()-interval '2 minutes' ORDER BY id DESC LIMIT 1`)).rows as { texto: string }[];
  console.log("ESTADO:", JSON.stringify(fim));
  console.log("RESPOSTA DO MOTOR:\n" + (saidas[0]?.texto ?? "(sem resposta registrada)"));
}
await pool.end();
