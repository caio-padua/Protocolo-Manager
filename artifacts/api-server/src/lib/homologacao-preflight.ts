/**
 * Preflight da rodada 1 SEM ENVIOS: só leituras (cadastro, configuração, estado da conexão Evolution, getMe do Telegram).
 * Nunca chama proximaRodada nem qualquer função de envio. Resultado: GO / NO-GO com motivo e ação humana.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { consultarConexao, contatoAutorizado, homologacaoAtiva, lerConfig, chamar, chaveWebhook, urlDoWebhook } from "./evolution";
import { getTelegramBotInfo, getWebhookInfo, resolveTelegramWebhookUrl } from "./telegram";
import { resolverDestino } from "./atendimento-homologacao";
import { decidirControle } from "./atendimento-controle";
import { getSetting, getSecret } from "./secure-settings";
import { decidirPreflight, webhookEvolutionConfere, type VerificacaoPreflight } from "./homologacao-preflight-decisao";
export type { VerificacaoPreflight } from "./homologacao-preflight-decisao";

export async function preflightRodada1(empresaId: number): Promise<{ decisao: "GO" | "NO-GO"; verificacoes: VerificacaoPreflight[] }> {
  const v: VerificacaoPreflight[] = [];
  const add = (item: string, estado: VerificacaoPreflight["estado"], detalhe: string, acaoHumana: string | null = null) => v.push({ item, estado, detalhe, acaoHumana });
  const seguro = async <T>(f: () => Promise<T>): Promise<T | null> => { try { return await f(); } catch { return null; } };

  const ev = await seguro(() => consultarConexao(empresaId));
  if (!ev) add("Conexão Evolution", "falha", "consulta falhou", "Conferir endereço e chave da Evolution na tela de integrações.");
  else add("Conexão Evolution", ev.estado === "conectado" ? "ok" : "falha", `estado: ${ev.estado}`, ev.estado === "conectado" ? null : "Reconectar o WhatsApp da clínica (ler o código QR) na tela do WhatsApp.");

  const tg = await seguro(() => getTelegramBotInfo());
  if (!tg || tg.mock) add("Token do Telegram", "falha", "bot sem resposta ou token ausente", "Conferir o token do bot na tela de integrações.");
  else add("Token do Telegram", "ok", `bot @${tg.username}`);

  // Webhooks públicos: o provedor precisa estar apontando para este servidor (somente leitura).
  const esperadoTg = resolveTelegramWebhookUrl().url;
  const wt = await seguro(() => getWebhookInfo());
  if (!wt || wt.mock || wt.fetchError) add("Webhook do Telegram", "falha", wt?.fetchError ?? "sem resposta do Telegram", "Reconfigurar o webhook do Telegram na tela de integrações.");
  else add("Webhook do Telegram", wt.url && wt.url === esperadoTg && !wt.lastErrorMessage ? "ok" : "falha",
    `${wt.url ? "registrado" : "sem webhook"}; pendentes ${wt.pendingUpdateCount}${wt.lastErrorMessage ? `; último erro: ${wt.lastErrorMessage.slice(0, 80)}` : ""}`, "Registrar de novo o webhook do Telegram.");
  const cfg = await seguro(() => lerConfig(empresaId));
  const wf = cfg ? await seguro(() => chamar(cfg, "GET", `/webhook/find/${encodeURIComponent(cfg.instanceName)}`)) : null;
  const j = (wf?.json ?? {}) as { enabled?: boolean; url?: string; events?: string[] };
  const baseAtiva=process.env["PUBLIC_API_BASE_URL"]?.trim()
    || (process.env["NODE_ENV"]!=="production" && process.env["REPLIT_DEV_DOMAIN"] ? `https://${process.env["REPLIT_DEV_DOMAIN"]}` : null);
  const segredoWebhook=await seguro(()=>getSecret(chaveWebhook(empresaId)));
  const apontaAqui=webhookEvolutionConfere(j,baseAtiva&&segredoWebhook?urlDoWebhook(baseAtiva,empresaId,segredoWebhook):null);
  add("Webhook da Evolution", wf?.ok && apontaAqui ? "ok" : "falha",
    wf?.ok ? `habilitado: ${Boolean(j.enabled)}; endereço e autenticação do ambiente conferem: ${apontaAqui}` : "consulta falhou", "Conferir o webhook na tela do WhatsApp; não alterar outro ambiente.");
  add("Estados de entrega da Evolution",wf?.ok && (j.events??[]).includes("MESSAGES_UPDATE")?"ok":"nao_verificado",
    `Atualizações de aceite, envio, entrega, leitura e falha: ${(j.events??[]).includes("MESSAGES_UPDATE")?"habilitadas":"não comprovadas na configuração"}`,
    "Habilitar MESSAGES_UPDATE no webhook existente antes de declarar entrega ou leitura; não reenviar mensagens.");
  const supervisor=await (await import("./homologacao-supervisor")).presencaAtiva(empresaId);
  add("Supervisor presente",supervisor?"ok":"nao_verificado",
    supervisor?"Presença real declarada por supervisor autenticado, dentro da validade.":"Sem presença real declarada, nenhuma aprovação é permitida, nem por mensagem nem pelo painel.",
    "Na Central, tocar em Declarar supervisor presente somente quando estiver realmente acompanhando.");
  for (const canal of ["whatsapp", "telegram"] as const) {
    const d = (await seguro(() => resolverDestino(empresaId, canal))) as { clienteId?: number; destino?: string | null; erro: string | null } | null;
    if (!d || d.erro !== null) add(`Destino ${canal}`, "falha", d ? String(d.erro) : "falha ao resolver", "Corrigir vínculo do participante na Central.");
    else {
      add(`Destino ${canal}`, "ok", `cliente ${d.clienteId}, final ${String(d.destino).slice(-4)}`);
      const c = await decidirControle({ empresaId, canal, clienteId: d.clienteId as number });
      add(`Motor ${canal}`, c.acao === "bloqueado" ? "falha" : "ok", `decisão: ${c.acao}${c.motivo ? ` (${c.motivo})` : ""}`, c.acao === "bloqueado" ? "Religar o canal/contato na Central." : null);
      if (canal === "whatsapp") add("Contato autorizado na homologação", !homologacaoAtiva() || contatoAutorizado(String(d.destino)) ? "ok" : "falha", `final ${String(d.destino).slice(-4)}`, "Incluir o contato na lista de contatos autorizados.");
    }
  }
  let perm: unknown = [];
  try { perm = JSON.parse((await getSetting("atendimento.ia.permitidos")) ?? "[]"); } catch { perm = []; }
  const ids = ((await db.execute(sql`SELECT cliente_id FROM homologacao_participantes WHERE empresa_id=${empresaId}`)).rows as Array<{ cliente_id: number }>).map((x) => x.cliente_id);
  const faltam = ids.filter((i) => !Array.isArray(perm) || !perm.includes(i));
  add("Lista de atendimento autorizado", ids.length && !faltam.length ? "ok" : "falha", ids.length ? `faltam: ${faltam.length}` : "sem participantes", "Incluir os participantes na lista autorizada.");
  return { decisao: decidirPreflight(v), verificacoes: v };
}
