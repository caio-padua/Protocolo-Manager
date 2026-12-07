/**
 * Consulta restrita da sessão de homologação existente, sem envio ou aprovação.
 * Não lê anexos nem conteúdo de prontuário; os textos são somente dos casos salvos.
 */
import { pool } from "@workspace/db";
import { preflightRodada1 } from "../src/lib/homologacao-preflight.ts";

try {
  const prontidao = await preflightRodada1(5);
  const c = await pool.connect();
  try {
    await c.query("BEGIN READ ONLY");
    const participantes = await c.query(`SELECT p.canal,p.cliente_id,c.empresa_id,c.status,
      c.deleted_at IS NULL AS nao_excluido,
      CASE WHEN p.canal='telegram' THEN c.telegram_chat_id IS NOT NULL ELSE v.telefone IS NOT NULL END AS vinculado,
      CASE WHEN p.canal='telegram' THEN
        (SELECT count(*)::int FROM clients x WHERE x.telegram_chat_id=c.telegram_chat_id AND x.status='active' AND x.deleted_at IS NULL)
        ELSE (SELECT count(*)::int FROM evolution_vinculos_cliente x WHERE x.empresa_id=5 AND x.telefone=v.telefone) END AS vinculos_do_destino
      FROM homologacao_participantes p JOIN clients c ON c.id=p.cliente_id AND c.empresa_id=p.empresa_id
      LEFT JOIN evolution_vinculos_cliente v ON v.empresa_id=p.empresa_id AND v.cliente_id=p.cliente_id
      WHERE p.empresa_id=5 AND ((p.canal='whatsapp' AND p.cliente_id=12) OR (p.canal='telegram' AND p.cliente_id=11))`);
    const rodadas = await c.query(`SELECT e.id,e.rodada,e.canal,e.cliente_id,e.texto_caso,e.despachado_em,
      e.status_envio,e.provider_id,e.status_final,e.entrada_ref,e.entrada_em,e.saida_ref,e.resposta_real_em,
      e.status_provedor_resposta,e.avaliacao_status,e.avaliador,e.avaliado_em
      FROM homologacao_execucoes e WHERE e.empresa_id=5 AND
      ((e.canal='whatsapp' AND e.cliente_id=12) OR (e.canal='telegram' AND e.cliente_id=11)) ORDER BY e.rodada,e.id`);
    const filasTelegram=await c.query(`SELECT a.estado,count(*)::int AS quantidade
      FROM telegram_atendimento_respostas a JOIN telegram_inbox_messages m ON m.id=a.inbox_message_id
      WHERE m.empresa_id=5 AND m.cliente_id=11 AND m.direcao='entrada' GROUP BY a.estado ORDER BY a.estado`);
    const indices=await c.query(`SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public'
      AND tablename IN ('telegram_inbox_messages','telegram_atendimento_respostas','evolution_mensagens')
      AND indexdef LIKE 'CREATE UNIQUE%' ORDER BY tablename,indexname`);
    const tabelas = ["telegram_inbox_messages","telegram_atendimento_respostas","evolution_mensagens"];
    const estrutura = await c.query(`SELECT table_name,column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name=ANY($1::text[]) ORDER BY table_name,ordinal_position`, [tabelas]);
    const falhas = await c.query(`SELECT status,contexto,CASE
      WHEN erro ~* '(mock|sint.tic|simulad|proposital)' THEN 'historico_marcado_como_sintetico'
      WHEN erro ~* '(exists[^a-z0-9]{1,12}false|not.?exist|invalid.?number)' THEN 'destino_nao_reconhecido_pelo_provedor'
      WHEN erro ~* '(HTTP|statusCode)[^0-9]{0,8}400' THEN 'HTTP_400'
      WHEN erro ~ '^HTTP_[0-9]{3}$' THEN erro
      WHEN erro IN ('rede','tempo','endereco','nao_configurado','desconectado','contato_nao_autorizado') THEN erro
      ELSE 'motivo_nao_estruturado' END AS motivo_seguro,CASE
      WHEN erro ILIKE '%homologa%' OR erro ILIKE '%autorizad%' THEN 'bloqueio_de_autorizacao'
      WHEN erro ILIKE '%token%' OR erro ILIKE '%credencial%' OR erro ILIKE '%401%' THEN 'credencial'
      WHEN erro ILIKE '%timeout%' OR erro ILIKE '%fetch%' OR erro ILIKE '%network%' THEN 'conexao_ou_tempo'
      WHEN erro IS NULL THEN 'sem_motivo_registrado' ELSE 'outro_motivo' END AS classe,
      count(*)::int AS quantidade,array_agg(id ORDER BY id) AS referencias
      FROM evolution_mensagens WHERE empresa_id=5 AND direcao='saida' AND status IN ('falha','erro','incerto')
      GROUP BY status,contexto,motivo_seguro,classe ORDER BY status,contexto,classe`);
    const entradasTg = await c.query(`SELECT id,direcao,recebida_em,
      EXISTS(SELECT 1 FROM homologacao_execucoes e WHERE e.empresa_id=5 AND e.cliente_id=11 AND e.canal='telegram'
        AND position(lower(e.texto_caso) IN lower(COALESCE(m.texto,'')))>0) AS contem_pergunta_salva
      FROM telegram_inbox_messages m WHERE empresa_id=5 AND cliente_id=11 ORDER BY id DESC LIMIT 10`);
    const entradasWa = await c.query(`SELECT m.id,m.direcao,m.status,m.provider_id,m.mensagem_origem_id,m.criado_em,
      EXISTS(SELECT 1 FROM homologacao_execucoes e WHERE e.empresa_id=5 AND e.cliente_id=12 AND e.canal='whatsapp'
        AND position(lower(e.texto_caso) IN lower(COALESCE(m.corpo,'')))>0) AS contem_pergunta_salva
      FROM evolution_mensagens m WHERE m.empresa_id=5 AND (m.cliente_id=12 OR m.contato IN
      (SELECT telefone FROM evolution_vinculos_cliente WHERE empresa_id=5 AND cliente_id=12)) ORDER BY m.id DESC LIMIT 15`);
    await c.query("ROLLBACK");
    console.log(JSON.stringify({origem:"leitura_real_sem_envios",prontidao,participantes:participantes.rows,
      rodadas:rodadas.rows,filasTelegram:filasTelegram.rows,indicesUnicos:indices.rows,
      falhasSaida:falhas.rows,ultimasReferenciasTelegram:entradasTg.rows,
      ultimasReferenciasWhatsapp:entradasWa.rows,estrutura:estrutura.rows},null,2));
  } finally { await c.query("ROLLBACK").catch(()=>undefined); c.release(); }
} finally { await pool.end(); }
