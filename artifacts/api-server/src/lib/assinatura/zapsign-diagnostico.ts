import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { getAdapter, interpretarEstadoZapsign, ZapsignAdapter, type AmbienteZapsign, type ResultadoVerificacaoToken } from "./adapters";
import { ensureZapsignTokenLoaded } from "./service";
import { getSecretStatus } from "../secure-settings";

let cacheToken: { em: number; r: ResultadoVerificacaoToken } | null = null;
/** Verifica o token com cache curto (60 s) para nao bater na ZapSign a cada abertura de tela. */
export async function verificarTokenZapsign(forcar = false): Promise<ResultadoVerificacaoToken> {
  if (!forcar && cacheToken && Date.now() - cacheToken.em < 60_000) return cacheToken.r;
  await ensureZapsignTokenLoaded();
  const r = await (getAdapter("zapsign") as ZapsignAdapter).verificarToken();
  cacheToken = { em: Date.now(), r };
  return r;
}

export interface DiagnosticoZapsign {
  token: { noCofre: boolean; origem: string | null; mascarado: string | null; verificacao: ResultadoVerificacaoToken };
  endpoint: AmbienteZapsign;
  webhook: {
    segredoConfigurado: boolean; urlParaCadastrar: string; formatoDoSegredo: string;
    contaEventos: number; ultimoEventoEm: string | null; ultimoEventoTipo: string | null; ultimoEventoAutentico: boolean | null;
    eventosComErro: number; modoDevBypass: boolean;
  };
  solicitacoes: Record<string, number>;
  alertas: string[];
}

export async function diagnosticoZapsign(forcarToken = false): Promise<DiagnosticoZapsign> {
  const st = await getSecretStatus("zapsign.token");
  const verificacao = await verificarTokenZapsign(forcarToken);
  const ad = getAdapter("zapsign") as ZapsignAdapter;
  const ev = (await db.execute(sql`
    SELECT count(*)::int AS n, count(*) FILTER (WHERE erro_processamento IS NOT NULL)::int AS erros,
           max(criado_em) AS ultimo FROM assinatura_webhook_eventos WHERE provedor_codigo='zapsign'`)).rows[0] as { n: number; erros: number; ultimo: Date | null };
  const ult = (await db.execute(sql`
    SELECT event_type, signature_valida FROM assinatura_webhook_eventos WHERE provedor_codigo='zapsign' ORDER BY criado_em DESC LIMIT 1`)).rows[0] as { event_type: string; signature_valida: boolean } | undefined;
  const sol = (await db.execute(sql`SELECT status, count(*)::int AS n FROM assinatura_solicitacoes WHERE provedor_codigo='zapsign' GROUP BY status`)).rows as Array<{ status: string; n: number }>;
  const solicitacoes = Object.fromEntries(sol.map((x) => [x.status, x.n]));
  const segredo = Boolean(process.env["ZAPSIGN_WEBHOOK_SECRET"] || process.env["ZAPSIGN_WEBHOOK_SECRET_NEXT"]);
  const producao = process.env["NODE_ENV"] === "production";
  const alertas: string[] = [];
  if (!st.isSet) alertas.push("Token da ZapSign ausente.");
  else if (verificacao.estado !== "valido") alertas.push(`Token da ZapSign: ${verificacao.estado} (${verificacao.detalhe})`);
  if (ad.ambiente.alerta) alertas.push(ad.ambiente.alerta);
  if (!segredo) alertas.push(producao ? "Segredo do webhook ausente: em producao TODO retorno da ZapSign sera recusado." : "Segredo do webhook ausente (desenvolvimento aceita sem validar).");
  if (process.env["ZAPSIGN_WEBHOOK_DEV_BYPASS"] === "true") alertas.push(producao ? "ZAPSIGN_WEBHOOK_DEV_BYPASS esta ligado mas e ignorado em producao; remova-o." : "ZAPSIGN_WEBHOOK_DEV_BYPASS ligado (so desenvolvimento).");
  if ((solicitacoes["ENVIADO"] ?? 0) > 0 && !(solicitacoes["CONCLUIDO"] ?? 0)) alertas.push("Ha solicitacoes enviadas e nenhuma concluida: rode a reconciliacao.");
  return {
    token: { noCofre: st.isSet, origem: st.source ?? null, mascarado: st.masked ?? null, verificacao },
    endpoint: ad.ambiente,
    webhook: {
      segredoConfigurado: segredo,
      urlParaCadastrar: "/api/webhooks/assinatura/zapsign",
      formatoDoSegredo: "Header personalizado do webhook na ZapSign: x-paxter-secret ou Authorization: Bearer <segredo> (segredo do receptor, diferente do token da API).",
      contaEventos: ev.n, ultimoEventoEm: ev.ultimo ? new Date(ev.ultimo).toISOString() : null,
      ultimoEventoTipo: ult?.event_type ?? null, ultimoEventoAutentico: ult ? ult.signature_valida : null,
      eventosComErro: ev.erros, modoDevBypass: process.env["ZAPSIGN_WEBHOOK_DEV_BYPASS"] === "true",
    },
    solicitacoes, alertas,
  };
}

export interface LinhaReconciliacao {
  solicitacaoId: number; envelope: string; statusLocal: string; statusZapsign: string | null;
  http: number | null; classificacao: string; causaProvavel: string | null;
}
export interface RelatorioReconciliacao {
  somenteLeitura: true; analisadas: number; porClassificacao: Record<string, number>; linhas: LinhaReconciliacao[]; avisos: string[];
}

/**
 * Reconcilia SOMENTE POR LEITURA: compara cada solicitacao ENVIADO com o estado real na ZapSign.
 * Nao reenvia, nao assina, nao revoga e nao grava nada (nem no banco, nem na ZapSign).
 */
export async function reconciliarSomenteLeitura(limite = 100): Promise<RelatorioReconciliacao> {
  await ensureZapsignTokenLoaded();
  const ad = getAdapter("zapsign") as ZapsignAdapter;
  const avisos: string[] = [];
  const rows = (await db.execute(sql`
    SELECT s.id, s.provedor_envelope_id AS envelope, s.status, s.criado_em,
      (SELECT count(*)::int FROM assinatura_webhook_eventos e WHERE e.provedor_codigo='zapsign' AND e.envelope_id = s.provedor_envelope_id) AS eventos
    FROM assinatura_solicitacoes s WHERE s.provedor_codigo='zapsign' AND s.status='ENVIADO' ORDER BY s.id LIMIT ${limite}`)).rows as Array<{ id: number; envelope: string | null; status: string; eventos: number }>;
  const v = await verificarTokenZapsign(true);
  if (v.estado !== "valido") {
    avisos.push(`Token ${v.estado}: nao foi possivel consultar a ZapSign. ${v.detalhe}`);
  }
  const ambiente = ad.ambiente;
  if (ambiente.tipo === "sandbox") avisos.push("Consulta feita no SANDBOX: envelopes criados em producao aparecerao como nao encontrados.");
  const linhas: LinhaReconciliacao[] = [];
  for (const r of rows) {
    if (!r.envelope || r.envelope.startsWith("MOCK-")) {
      linhas.push({ solicitacaoId: r.id, envelope: r.envelope ?? "", statusLocal: r.status, statusZapsign: null, http: null,
        classificacao: "ENVELOPE_SIMULADO", causaProvavel: "Envelope de teste interno (MOCK); nunca existiu na ZapSign." });
      continue;
    }
    if (v.estado !== "valido") {
      linhas.push({ solicitacaoId: r.id, envelope: r.envelope, statusLocal: r.status, statusZapsign: null, http: v.http,
        classificacao: "NAO_CONSULTADO", causaProvavel: `Token ${v.estado}` });
      continue;
    }
    const c = await ad.consultarDocumentoLeitura(r.envelope);
    let classificacao: string; let causa: string | null = null;
    if (c.http === 404) { classificacao = "NAO_ENCONTRADO_NA_ZAPSIGN"; causa = "Envelope inexistente neste ambiente/conta (sandbox x producao, ou removido)."; }
    else if (c.http !== 200) { classificacao = "FALHA_CONSULTA"; causa = c.erro ?? null; }
    else {
      const alvo = interpretarEstadoZapsign(c.status);
      classificacao = alvo === "ENVIADO" ? "AINDA_PENDENTE_NA_ZAPSIGN" : `DIVERGENTE_${alvo}`;
      if (alvo === "ENVIADO") causa = "Cliente ainda nao assinou (ou nao abriu o link).";
      else if (r.eventos === 0) causa = "A ZapSign ja finalizou, mas o sistema nunca recebeu o webhook deste envelope (webhook nao cadastrado, URL errada ou segredo recusado).";
      else causa = "Webhook chegou, mas a solicitacao nao foi atualizada; ver erro_processamento do evento.";
    }
    linhas.push({ solicitacaoId: r.id, envelope: r.envelope, statusLocal: r.status, statusZapsign: c.status, http: c.http, classificacao, causaProvavel: causa });
  }
  const porClassificacao: Record<string, number> = {};
  for (const l of linhas) porClassificacao[l.classificacao] = (porClassificacao[l.classificacao] ?? 0) + 1;
  return { somenteLeitura: true, analisadas: linhas.length, porClassificacao, linhas, avisos };
}
