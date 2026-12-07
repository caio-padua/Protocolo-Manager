import { sql, type SQL } from "drizzle-orm";
import { identificadorProvedor } from "./cam-identificador-provedor";

/** Uma saída próxima no tempo não comprova resposta à entrada que está sendo avaliada. */
export async function buscarSaidaTelegramCorrelacionada(
  exec: { execute(query: SQL): Promise<{ rows: unknown[] }> },
  p: { empresaId: number; clienteId: number; entradaId: number },
) {
  const r = await exec.execute(sql`SELECT s.id,s.texto,s.recebida_em,
    a.etapas->'resposta'->>'providerId' AS provider_id,
    a.etapas->'resposta'->>'estado' AS estado
    FROM telegram_atendimento_respostas a
    JOIN telegram_inbox_messages ent ON ent.id=a.inbox_message_id
      AND ent.empresa_id=${p.empresaId} AND ent.cliente_id=${p.clienteId} AND ent.direcao='entrada'
    JOIN telegram_inbox_messages s ON s.id::text=a.etapas->'resposta'->>'saidaInboxId'
      AND s.empresa_id=ent.empresa_id AND s.cliente_id=ent.cliente_id
      AND s.chat_id=ent.chat_id AND s.direcao='saida'
    WHERE a.inbox_message_id=${p.entradaId}
      AND a.etapas->'resposta'->>'estado'='aceito_telegram'
      AND COALESCE(a.etapas->'resposta'->>'providerId','')<>''
    LIMIT 1`);
  const v = r.rows[0] as { id: number; texto: string; recebida_em: string; provider_id: string; estado: string } | undefined;
  return v && identificadorProvedor({providerId:v.provider_id}, "telegram") ? v : undefined;
}
