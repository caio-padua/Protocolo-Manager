/**
 * Aprovação do supervisor na homologação REAL da Central. Regras:
 *  - só se avalia resposta ENTREGUE (status_final='respondido'); aceite do provedor sem resposta nunca é avaliável;
 *  - "OK" sozinho só vale no contexto exclusivo de homologação: remetente = participante do canal, presença do supervisor
 *    declarada por colaborador autenticado e ainda dentro do prazo, e UMA única execução pendente de avaliação;
 *    qualquer ambiguidade vira decisão no painel autenticado; "OK" de cliente comum nunca é aprovação;
 *  - toda decisão grava avaliador, canal, referência da mensagem, hash da resposta e data; é idempotente (decide uma vez);
 *  - reprovação abre card de melhoria (Kaizen) e NUNCA altera texto clínico automaticamente;
 *  - nenhum tempo esgotado avança rodada: só aprovação ou liberação explícita libera o próximo caso do canal.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirHomologacao, type Canal } from "./atendimento-homologacao";

let pronto: Promise<void> | null = null;
export function garantirSupervisor(): Promise<void> {
  pronto ??= (async () => {
    await garantirHomologacao();
    for (const c of ["avaliacao_status TEXT NOT NULL DEFAULT 'nao_avaliada'", "avaliador TEXT", "avaliado_em TIMESTAMPTZ", "avaliado_via TEXT",
      "avaliacao_msg_ref TEXT", "resposta_hash TEXT", "observacao_avaliacao TEXT"]) {
      await db.execute(sql.raw(`ALTER TABLE homologacao_execucoes ADD COLUMN IF NOT EXISTS ${c}`));
    }
    await db.execute(sql`CREATE TABLE IF NOT EXISTS homologacao_kaizen (
      id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, execucao_id BIGINT NOT NULL UNIQUE, titulo TEXT NOT NULL, observacao TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aberto', criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

const chavePresenca = (empresaId: number) => `homologacao.supervisor.presente.${empresaId}`;

export async function declararPresenca(empresaId: number, minutos: number, por: number | null): Promise<{ ate: string }> {
  if (!Number.isSafeInteger(por) || Number(por) <= 0) throw new Error("supervisor_sem_identidade_autenticada");
  const m = Math.min(Math.max(Math.trunc(minutos) || 0, 1), 180);
  const ate = new Date(Date.now() + m * 60_000).toISOString();
  await db.execute(sql`INSERT INTO app_settings (key,value) VALUES (${chavePresenca(empresaId)},${JSON.stringify({ ate, por })})
    ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`);
  return { ate };
}
export async function encerrarPresenca(empresaId: number): Promise<void> {
  await db.execute(sql`DELETE FROM app_settings WHERE key=${chavePresenca(empresaId)}`);
}
export async function presencaAtiva(empresaId: number): Promise<{ ate: string; por: number | null } | null> {
  const r = (await db.execute(sql`SELECT value FROM app_settings WHERE key=${chavePresenca(empresaId)}`)).rows[0] as { value?: string } | undefined;
  if (!r?.value) return null;
  try { const v = JSON.parse(r.value) as { ate: string; por: number | null }; return Number.isSafeInteger(v.por) && Number(v.por)>0 && new Date(v.ate).getTime() > Date.now() ? v : null; } catch { return null; }
}

/** Texto REAL da resposta, lido ao vivo da mensagem de origem (sem cópia). */
async function textoDaSaida(empresaId: number, ref: string | null): Promise<string | null> {
  const id = Number((ref ?? "").split(":")[1]); if (!id) return null;
  const q = ref!.startsWith("tg:")
    ? await db.execute(sql`SELECT texto AS t FROM telegram_inbox_messages WHERE id=${id} AND empresa_id=${empresaId}`)
    : await db.execute(sql`SELECT corpo AS t FROM evolution_mensagens WHERE id=${id} AND empresa_id=${empresaId}`);
  return (q.rows[0] as { t?: string } | undefined)?.t ?? null;
}
export const hashResposta = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");

export type Decisao = "aprovar" | "reprovar" | "liberar";
export type ResultadoAvaliacao =
  | { ok: true; estado: "aprovada" | "reprovada" | "reprovada_liberada"; kaizenId?: number; hash?: string }
  | { ok: false; motivo: "execucao_inexistente" | "resposta_nao_entregue" | "ja_avaliada" | "observacao_obrigatoria" | "nada_a_liberar" | "supervisor_nao_declarado_presente" | "supervisor_divergente" | "evidencia_nao_comprovada" };

export async function avaliarExecucao(p: { empresaId: number; execucaoId: number; decisao: Decisao; observacao?: string | null; avaliador: string; via: "painel" | "mensagem"; msgRef?: string | null }): Promise<ResultadoAvaliacao> {
  await garantirSupervisor();
  const e = (await db.execute(sql`SELECT e.id,e.canal,e.cliente_id,e.entrada_ref,e.status_final,e.saida_ref,e.avaliacao_status,k.titulo FROM homologacao_execucoes e JOIN homologacao_casos k ON k.id=e.caso_id
    WHERE e.id=${p.execucaoId} AND e.empresa_id=${p.empresaId}`)).rows[0] as { id: number; canal: string; cliente_id:number; entrada_ref:string|null; status_final: string; saida_ref: string | null; avaliacao_status: string; titulo: string } | undefined;
  if (!e) return { ok: false, motivo: "execucao_inexistente" };
  const presenca = await presencaAtiva(p.empresaId);
  if (!presenca) return { ok:false, motivo:"supervisor_nao_declarado_presente" };
  if (p.via==="painel" && p.avaliador!==`colaborador:${presenca.por}`) return {ok:false,motivo:"supervisor_divergente"};
  const obs = (p.observacao ?? "").trim().slice(0, 1000);
  if (p.decisao === "liberar") {
    const u = (await db.execute(sql`UPDATE homologacao_execucoes SET avaliacao_status='reprovada_liberada',avaliador=${p.avaliador},avaliado_em=NOW(),avaliado_via=${p.via}
      WHERE id=${e.id} AND empresa_id=${p.empresaId} AND avaliacao_status='reprovada' RETURNING id`)).rows[0];
    return u ? { ok: true, estado: "reprovada_liberada" } : { ok: false, motivo: "nada_a_liberar" };
  }
  if (e.status_final !== "respondido") return { ok: false, motivo: "resposta_nao_entregue" };
  if (e.avaliacao_status !== "nao_avaliada") return { ok: false, motivo: "ja_avaliada" };
  if (p.decisao === "reprovar" && obs.length < 3) return { ok: false, motivo: "observacao_obrigatoria" };
  const prefixo=e.canal==="telegram"?"tg":"ev";
  const entradaId=Number(e.entrada_ref?.split(":")[1]);
  if (e.entrada_ref!==`${prefixo}:${entradaId}` || !Number.isSafeInteger(entradaId) || entradaId<=0)
    return {ok:false,motivo:"evidencia_nao_comprovada"};
  const participante=(await db.execute(sql`SELECT cliente_id FROM homologacao_participantes WHERE empresa_id=${p.empresaId}
    AND canal=${e.canal} AND cliente_id=${e.cliente_id}`)).rows[0];
  if(!participante) return {ok:false,motivo:"evidencia_nao_comprovada"};
  const escopo={empresaId:p.empresaId,clienteId:e.cliente_id,entradaId};
  const prova=e.canal==="telegram"
    ? await (await import("./homologacao-evidencia-telegram")).buscarSaidaTelegramCorrelacionada(db,escopo)
    : await (await import("./homologacao-evidencia-whatsapp")).buscarSaidaWhatsappCorrelacionada(db,escopo);
  if(!prova || e.saida_ref!==`${prefixo}:${prova.id}` || !["aceito_telegram","aceito","enviado","entregue","lido"].includes(prova.estado))
    return {ok:false,motivo:"evidencia_nao_comprovada"};
  const texto = await textoDaSaida(p.empresaId, e.saida_ref);
  if(!texto) return {ok:false,motivo:"evidencia_nao_comprovada"};
  const hash = texto ? hashResposta(texto) : null;
  const novo = p.decisao === "aprovar" ? "aprovada" : "reprovada";
  const u = (await db.execute(sql`UPDATE homologacao_execucoes SET avaliacao_status=${novo},avaliador=${p.avaliador},avaliado_em=NOW(),avaliado_via=${p.via},
    avaliacao_msg_ref=${p.msgRef ?? null},resposta_hash=${hash},observacao_avaliacao=${obs || null}
    WHERE id=${e.id} AND empresa_id=${p.empresaId} AND avaliacao_status='nao_avaliada'
      AND entrada_ref=${e.entrada_ref} AND saida_ref=${e.saida_ref} AND status_final='respondido'
      AND EXISTS(SELECT 1 FROM app_settings WHERE key=${chavePresenca(p.empresaId)}
        AND value=${JSON.stringify(presenca)} AND (value::jsonb->>'ate')::timestamptz>NOW()) RETURNING id`)).rows[0];
  if (!u) return { ok: false, motivo: "ja_avaliada" };
  let kaizenId: number | undefined;
  if (novo === "reprovada") {
    const k = (await db.execute(sql`INSERT INTO homologacao_kaizen (empresa_id,execucao_id,titulo,observacao) VALUES (${p.empresaId},${e.id},${`Melhorar resposta: ${e.titulo} (${e.canal})`},${obs})
      ON CONFLICT (execucao_id) DO NOTHING RETURNING id`)).rows[0] as { id: number } | undefined;
    kaizenId = k ? Number(k.id) : undefined;
  }
  return { ok: true, estado: novo, kaizenId, hash: hash ?? undefined };
}

const FORMATO = /^\s*(ok|aprovado|aprovar|reprovado|reprovar)(?:\s+r?(\d{1,9}))?(?:\s+(.{3,500}))?\s*$/is;

export type ResultadoMensagem =
  | { tratada: false; motivo: "formato_nao_reconhecido" | "supervisor_nao_declarado_presente" | "remetente_nao_e_participante" | "nenhuma_pendencia" | "ambigua" | "reprovacao_sem_observacao" }
  | { tratada: true; resultado: ResultadoAvaliacao; execucaoId: number };

/** Chamado na entrada do webhook, ANTES do motor de atendimento. Só consome a mensagem quando é aprovação legítima. */
export async function tratarOkSupervisor(p: { empresaId: number; canal: Canal; clienteId: number; texto: string; msgRef: string }): Promise<ResultadoMensagem> {
  const m = FORMATO.exec(p.texto ?? "");
  if (!m) return { tratada: false, motivo: "formato_nao_reconhecido" };
  const aprovar = /^(ok|aprovado|aprovar)$/i.test(m[1]);
  // Aprovação é só "OK" (ou "OK R<número>"); texto a mais numa frase de aprovação é conversa comum, nunca decisão.
  if (aprovar && m[3]) return { tratada: false, motivo: "formato_nao_reconhecido" };
  await garantirSupervisor();
  const presenca = await presencaAtiva(p.empresaId);
  if (!presenca) return { tratada: false, motivo: "supervisor_nao_declarado_presente" };
  const part = (await db.execute(sql`SELECT cliente_id FROM homologacao_participantes WHERE empresa_id=${p.empresaId} AND canal=${p.canal}`)).rows[0] as { cliente_id?: number } | undefined;
  if (!part || Number(part.cliente_id) !== p.clienteId) return { tratada: false, motivo: "remetente_nao_e_participante" };
  const pend = (await db.execute(sql`SELECT id FROM homologacao_execucoes WHERE empresa_id=${p.empresaId} AND canal=${p.canal} AND cliente_id=${p.clienteId}
    AND status_final='respondido' AND avaliacao_status='nao_avaliada' ORDER BY id`)).rows as Array<{ id: number }>;
  if (!pend.length) return { tratada: false, motivo: "nenhuma_pendencia" };
  const idInformado = m[2] ? Number(m[2]) : null;
  const alvo = idInformado ? pend.find((x) => Number(x.id) === idInformado) : pend.length === 1 ? pend[0] : undefined;
  if (!alvo) return { tratada: false, motivo: idInformado ? "nenhuma_pendencia" : "ambigua" };
  if (!aprovar && !m[3]) return { tratada: false, motivo: "reprovacao_sem_observacao" };
  const resultado = await avaliarExecucao({ empresaId: p.empresaId, execucaoId: Number(alvo.id), decisao: aprovar ? "aprovar" : "reprovar", observacao: m[3] ?? null,
    avaliador: `supervisor:${presenca.por ?? "?"} via ${p.canal}`, via: "mensagem", msgRef: p.msgRef });
  return { tratada: true, resultado, execucaoId: Number(alvo.id) };
}

/** Canais que podem receber a próxima pergunta: sem execução despachada pendente de aprovação (aprovada ou liberada libera). */
export async function canaisLivres(empresaId: number): Promise<Canal[]> {
  await garantirSupervisor();
  const bloqueados = new Set(((await db.execute(sql`SELECT DISTINCT canal FROM homologacao_execucoes WHERE empresa_id=${empresaId} AND despachado_em IS NOT NULL
    AND avaliacao_status NOT IN ('aprovada','reprovada_liberada')`)).rows as Array<{ canal: Canal }>).map((x) => x.canal));
  return (["whatsapp", "telegram"] as Canal[]).filter((c) => !bloqueados.has(c));
}

export async function listarKaizen(empresaId: number) {
  await garantirSupervisor();
  return (await db.execute(sql`SELECT id,execucao_id,titulo,observacao,status,criado_em FROM homologacao_kaizen WHERE empresa_id=${empresaId} ORDER BY id DESC LIMIT 50`)).rows;
}
