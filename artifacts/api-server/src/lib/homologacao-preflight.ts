/**
 * Preflight da rodada 1 SEM ENVIOS: só leituras (cadastro, configuração, estado da conexão Evolution, getMe do Telegram).
 * Nunca chama proximaRodada nem qualquer função de envio. Resultado: GO / NO-GO com motivo e ação humana.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { consultarConexao, contatoAutorizado, homologacaoAtiva, lerConfig, chamar } from "./evolution";
import { getTelegramBotInfo, getWebhookInfo, resolveTelegramWebhookUrl } from "./telegram";
import { resolverDestino } from "./atendimento-homologacao";
import { decidirControle } from "./atendimento-controle";
import { getSetting } from "./secure-settings";

export interface VerificacaoPreflight { item: string; estado: "ok" | "falha" | "nao_verificado"; detalhe: string; acaoHumana: string | null }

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
  const apontaAqui = typeof j.url === "string" && j.url.includes(`/api/evolution/webhook/${empresaId}/`) && (!process.env["REPLIT_DEV_DOMAIN"] || j.url.startsWith(`https://${process.env["REPLIT_DEV_DOMAIN"]}/`) || process.env["NODE_ENV"] === "production");
  add("Webhook da Evolution", wf?.ok && j.enabled && apontaAqui && (j.events ?? []).includes("MESSAGES_UPSERT") ? "ok" : "falha",
    wf?.ok ? `habilitado: ${Boolean(j.enabled)}; aponta para este servidor: ${apontaAqui}` : "consulta falhou", "Registrar o webhook na tela do WhatsApp.");
  add("Supervisor presente", (await (await import("./homologacao-supervisor")).presencaAtiva(empresaId)) ? "ok" : "nao_verificado", "Sem presença declarada, a palavra OK por mensagem não aprova; use o painel.", "Na Central, tocar em Declarar supervisor presente.");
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
  return { decisao: v.every((x) => x.estado === "ok" || x.estado === "nao_verificado") ? "GO" : "NO-GO", verificacoes: v };
}
