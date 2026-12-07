/**
 * Serviço do motor de Assinatura Remota (Paxter) — NATIVO.
 * Orquestra: hidrata template -> gera PDF -> chama adapter (ZapSign) -> grava
 * banco -> pós-assinatura (arquiva no Drive + avisa CEO). Modo MOCK automático
 * quando não há token no cofre/env (boot nunca cai por falta de segredo).
 *
 * Conceito-raiz: dado nasce nativo (sem etiqueta de origem). A LÓGICA do fluxo
 * espelha o motor validado; só a "fiação" muda (cofre, object storage, db, auth).
 */

import { createHash } from "node:crypto";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import {
  db,
  assinaturaSolicitacoesTable,
  assinaturaSignatariosTable,
  assinaturaWebhookEventosTable,
  assinaturaTemplatesTable,
  assinaturaNotificacoesTable,
  assinaturaTogglesAdminTable,
  clientsTable,
  empresasTable,
} from "@workspace/db";
import { logger } from "../logger";
import { getSecret } from "../secure-settings";
import { sendWhatsapp } from "../whatsapp";
import { sendTelegram } from "../telegram";
import { sendGmailMessage } from "../google-gmail";
import { uploadFileToDrive } from "../google-drive";
import { getAdapter } from "./adapters";
import { lerMedicoSignatario } from "./medico-signatario";
import { htmlParaPdfBase64 } from "./htmlParaPdf";
import { uploadPdfAssinado, readPdfAssinado } from "./objectStorage";
import type {
  CanalDistribuicao,
  EventoWebhook,
  ProvedorCodigo,
  Signatario,
  SolicitacaoStatus,
} from "./types";

// ---------------------------------------------------------------------------
// Hidratação do token (cofre -> process.env), sem dependência de boot.
// ---------------------------------------------------------------------------
let _tokenCarregado = false;
export async function ensureZapsignTokenLoaded(): Promise<void> {
  if (_tokenCarregado) return;
  // Fora de producao nao le o token de producao do cofre (isolamento do sandbox).
  if (process.env["NODE_ENV"] !== "production") { _tokenCarregado = true; return; }
  if (process.env["ZAPSIGN_API_TOKEN"] || process.env["ZAPSIGN_TOKEN"]) { _tokenCarregado = true; return; }
  try {
    const tok = await getSecret("zapsign.token");
    // So marca como carregado quando o cofre realmente entregou o token:
    // falha ou cofre vazio sera tentado de novo na proxima chamada.
    if (tok && tok.trim()) { process.env["ZAPSIGN_API_TOKEN"] = tok.trim(); _tokenCarregado = true; }
  } catch (e) {
    logger.warn({ err: (e as Error).message }, "[assinatura] falha ao ler token do cofre");
  }
}

// ---------------------------------------------------------------------------
// Toggles admin (singleton id=1).
// ---------------------------------------------------------------------------
async function ensureToggles() {
  const rows = await db
    .select()
    .from(assinaturaTogglesAdminTable)
    .where(eq(assinaturaTogglesAdminTable.id, 1))
    .limit(1);
  if (rows[0]) return rows[0];
  const inserted = await db
    .insert(assinaturaTogglesAdminTable)
    .values({ id: 1 })
    .onConflictDoNothing()
    .returning();
  if (inserted[0]) return inserted[0];
  const again = await db
    .select()
    .from(assinaturaTogglesAdminTable)
    .where(eq(assinaturaTogglesAdminTable.id, 1))
    .limit(1);
  return again[0]!;
}

// ---------------------------------------------------------------------------
// enviar()
// ---------------------------------------------------------------------------
export interface EnviarAssinaturaInput {
  pacienteId: number;
  /**
   * Clinica da SESSAO autenticada. Quando informada, o cliente precisa pertencer a ela
   * (senao paciente_nao_encontrado, 404 uniforme). A clinica gravada vem sempre do
   * cadastro do cliente, nunca do corpo da requisicao.
   */
  empresaId?: number;
  /** Template registrado em assinatura_templates.codigo (RAS/TCLE/termo). */
  templateCodigo?: string;
  /** HTML cru do documento, alternativa ao template. */
  conteudoHtml?: string;
  /** RAS | TCLE | TERMO | OUTRO — roteia pasta no Drive e nomeia o PDF. */
  tipoDoc?: string;
  titulo?: string;
  /** Pares para substituir {{CHAVE}} no corpo. */
  dados?: Record<string, string>;
  /** Inclui o médico como signatário ICP-Brasil (QUALIFICADA). */
  incluirMedico?: boolean;
  /** Signatários extras (ex.: médico/testemunha) além do paciente. */
  signatariosExtras?: Signatario[];
  canais?: CanalDistribuicao[];
  /** Onda 4 — ato que este documento consente (ex.: "PROTOCOLO:123" ou "TCLE"). */
  escopo?: string;
  externalId?: string;
  metadataExtra?: Record<string, unknown>;
}

export interface EnviarAssinaturaResultado {
  solicitacaoId: number;
  envelopeId: string;
  status: SolicitacaoStatus;
  mock: boolean;
  links: Array<{ email: string; url: string }>;
  linkPaciente?: string;
}

function hidratar(corpo: string, dados: Record<string, string>): string {
  let out = corpo;
  for (const [k, v] of Object.entries(dados)) {
    out = out.replaceAll(`{{${k}}}`, v ?? "");
  }
  return out;
}

export async function enviarAssinatura(
  input: EnviarAssinaturaInput,
): Promise<EnviarAssinaturaResultado> {
  // Estado operacional nunca vem do chamador (inclusive recibos de recuperação).
  const metadataExtra = { ...(input.metadataExtra || {}) };
  for (const key of ["mock", "fallback", "originalPdfKey", "reenvioRecibo", "reenvioEstado"]) delete metadataExtra[key];
  await ensureZapsignTokenLoaded();
  const toggles = await ensureToggles();

  // 1. Paciente (clients).
  const pacRows = await db
    .select()
    .from(clientsTable)
    .where(eq(clientsTable.id, input.pacienteId))
    .limit(1);
  const paciente = pacRows[0];
  if (!paciente) throw new Error("paciente_nao_encontrado");
  // Isolamento multiclinica: cliente sem clinica e ambiguo (bloqueia); de outra clinica = 404 uniforme.
  if (paciente.empresaId == null) throw new Error("paciente_sem_empresa: cadastro do cliente sem clinica definida");
  if (input.empresaId != null && paciente.empresaId !== input.empresaId) throw new Error("paciente_nao_encontrado");
  const empresaId = paciente.empresaId;
  const [clinica] = await db.select({ nome: empresasTable.nome }).from(empresasTable).where(eq(empresasTable.id, empresaId)).limit(1);
  const marca = clinica?.nome?.trim() || "PaxMed";

  // Caso extremo 4: sem telefone E sem email -> não criar solicitação órfã.
  if (!paciente.phone && !paciente.email) {
    throw new Error("paciente_sem_canal: cliente nao tem telefone nem email para assinatura");
  }

  // 2. Conteúdo: template OU HTML cru.
  let templateId: number | undefined;
  let corpoHtml: string;
  let tipoDoc = input.tipoDoc || "TERMO";
  let titulo = input.titulo;
  let exigeMedico = !!input.incluirMedico;

  if (input.templateCodigo) {
    const tplRows = await db
      .select()
      .from(assinaturaTemplatesTable)
      .where(
        and(
          eq(assinaturaTemplatesTable.codigo, input.templateCodigo),
          eq(assinaturaTemplatesTable.ativo, true),
          or(isNull(assinaturaTemplatesTable.empresaId), eq(assinaturaTemplatesTable.empresaId, empresaId)),
        ),
      )
      .limit(1);
    const tpl = tplRows[0];
    if (!tpl) throw new Error(`template_nao_encontrado: ${input.templateCodigo}`);
    templateId = tpl.id;
    corpoHtml = tpl.corpoHtml;
    tipoDoc = input.tipoDoc || tpl.tipoDoc;
    titulo = titulo || tpl.titulo;
    exigeMedico = exigeMedico || tpl.exigeMedico;
  } else if (input.conteudoHtml && input.conteudoHtml.trim()) {
    corpoHtml = input.conteudoHtml;
  } else {
    throw new Error("conteudo_ausente: informe templateCodigo ou conteudoHtml");
  }

  // 3. Hidratação de placeholders (dados explícitos + básicos do paciente).
  const dados: Record<string, string> = {
    NOME: paciente.name,
    CPF: paciente.cpf || "",
    EMAIL: paciente.email || "",
    DATA: new Date().toLocaleDateString("pt-BR"),
    ...(input.dados || {}),
  };
  const htmlHidratado = hidratar(corpoHtml, dados);
  const hashOriginal = createHash("sha256").update(htmlHidratado).digest("hex");

  // 4. PDF (ZapSign não aceita HTML cru).
  const pdfBase64 = await htmlParaPdfBase64(htmlHidratado);

  // 5. Signatários: paciente (AVANÇADA) + médico (QUALIFICADA) opcional.
  const signatarios: Signatario[] = [
    {
      papel: "PACIENTE",
      nome: paciente.name,
      cpf: paciente.cpf || undefined,
      email: paciente.email || undefined,
      telefone: paciente.phone || undefined,
      ordem: 1,
    },
  ];
  if (exigeMedico) {
    const { nome: medNome, cpf: medCpf, email: medEmail } = await lerMedicoSignatario();
    if (medNome && medCpf) {
      signatarios.push({
        papel: "MEDICO",
        nome: medNome,
        cpf: medCpf,
        email: medEmail || undefined,
        ordem: 2,
      });
    } else {
      logger.warn("[assinatura] médico sem nome/CPF no cofre — seguindo só com paciente; consulte a saúde dos cadernos");
    }
  }
  for (const extra of input.signatariosExtras || []) {
    signatarios.push(extra);
  }

  // 6. Reserve the idempotency slot BEFORE creating the provider envelope.
  // Inserting with status="RASCUNHO" first guarantees that of two concurrent
  // requests racing for the same deterministic externalId, only ONE proceeds to
  // call the external provider. The unique partial index on zapsign_external_id
  // (WHERE NOT NULL) enforces this at the database level.
  const externalId =
    input.externalId || `e${empresaId}-${tipoDoc.toLowerCase()}-${input.pacienteId}-${Date.now()}`;
  const provedor = (toggles.provedorPrincipalCodigo || "zapsign") as ProvedorCodigo;
  const adapter = getAdapter(provedor);
  const canais: string[] = input.canais || ["WHATSAPP"];

  const resRow = await db
    .insert(assinaturaSolicitacoesTable)
    .values({
      pacienteId: input.pacienteId,
      empresaId,
      templateId: templateId ?? null,
      tipoDoc,
      titulo: titulo ?? null,
      escopo: input.escopo?.trim() || null,
      provedorCodigo: provedor,
      provedorEnvelopeId: null,           // filled below after envelope creation
      zapsignExternalId: externalId,
      status: "RASCUNHO",                 // sentinel: slot reserved, envelope pending
      dadosHidratacao: dados,
      hashOriginal,
      signatariosSnapshot: signatarios,
      canaisDistribuir: canais,
      metadata: metadataExtra,
    })
    .onConflictDoNothing()
    .returning({ id: assinaturaSolicitacoesTable.id });

  // If the INSERT returned 0 rows, the unique index fired — a concurrent request
  // already reserved this slot. Skip envelope creation and return the existing id.
  if (resRow.length === 0) {
    const [existente] = await db
      .select({ id: assinaturaSolicitacoesTable.id })
      .from(assinaturaSolicitacoesTable)
      .where(and(eq(assinaturaSolicitacoesTable.zapsignExternalId, externalId), eq(assinaturaSolicitacoesTable.empresaId, empresaId)))
      .limit(1);
    if (!existente) throw new Error(`conflict_sem_existente:${externalId}`);
    return {
      solicitacaoId: existente.id,
      envelopeId: "",            // slot already owned by concurrent request
      status: "RASCUNHO" as const,
      mock: false,
      links: [] as { url: string; email: string }[],
      linkPaciente: undefined as string | undefined,
    };
  }
  const solicitacaoId = resRow[0]!.id;

  // 7. Create provider envelope — only ONE concurrent request ever reaches here
  // for a given externalId, guaranteed by the DB reservation above.
  // If the provider throws, we DELETE the RASCUNHO row so that future retries
  // can reclaim the slot and attempt the envelope creation again.
  // (Without this, a failed RASCUNHO would block all retries via ON CONFLICT.)
  let resultado: Awaited<ReturnType<typeof adapter.createDocumentEnvelope>>;
  let fallback = false;
  let originalPdfKey: string | undefined;
  try {
    resultado = await adapter.createDocumentEnvelope({
      templateCodigo: input.templateCodigo || tipoDoc,
      marca,
      conteudoHtml: htmlHidratado,
      pdfBase64,
      hashOriginal,
      signatarios,
      externalId,
      // Paxter é dono da fila de notificação: ZapSign NÃO dispara WhatsApp sozinho.
      enviarWhatsappAutomatico: false,
      ordemAssinaturaAtiva: signatarios.length > 1,
      metadata: { tipoDoc, pacienteId: input.pacienteId, ...metadataExtra },
    });
  } catch (providerErr) {
    if (provedor === "zapsign" && providerErr instanceof Error && /^ZapSign create failed 402:/.test(providerErr.message)) {
      // O provedor recusou explicitamente. Preserva o PDF exato sem enviar link fictício.
      try {
        originalPdfKey = (await uploadPdfAssinado(`original-${solicitacaoId}`, Buffer.from(pdfBase64, "base64"))).storageKey;
      } catch (storageErr) {
        // O 402 é recusa comprovada: não existe envelope externo. É seguro
        // liberar a reserva para repetir o envio após o storage se recuperar.
        await db.delete(assinaturaSolicitacoesTable)
          .where(and(eq(assinaturaSolicitacoesTable.id, solicitacaoId), eq(assinaturaSolicitacoesTable.status, "RASCUNHO")));
        throw storageErr;
      }
      fallback = true;
      resultado = { envelopeId: `MOCK-ZAPSIGN-${solicitacaoId}`, linksAssinatura: [], rawProvider: null };
    } else {
      // Release the RASCUNHO slot so the next retry can enter.
      await db
        .delete(assinaturaSolicitacoesTable)
        .where(eq(assinaturaSolicitacoesTable.id, solicitacaoId));
      throw providerErr;
    }
  }
  const mock = fallback || !adapter.isConfigured();

  // 8. Update the reservation row with the real envelope data + mark ENVIADO.
  await db
    .update(assinaturaSolicitacoesTable)
    .set({
      provedorEnvelopeId: resultado.envelopeId,
      // Simulação (recusa 402 ou provedor sem credencial) NUNCA é "ENVIADO".
      status: mock ? "SIMULADO" : "ENVIADO",
      metadata: { ...metadataExtra, mock, fallback, ...(originalPdfKey ? { originalPdfKey } : {}) },
      enviadoEm: new Date(),
    })
    .where(eq(assinaturaSolicitacoesTable.id, solicitacaoId));

  // 8. Persistir signatários + casar link de assinatura por email.
  const linkPorEmail = new Map(
    resultado.linksAssinatura.map((l) => [l.email, l.url] as const),
  );
  for (const s of signatarios) {
    const link =
      (s.email && linkPorEmail.get(s.email)) ||
      resultado.linksAssinatura[s.ordem - 1]?.url ||
      undefined;
    await db.insert(assinaturaSignatariosTable).values({
      solicitacaoId,
      papel: s.papel,
      nome: s.nome,
      cpf: s.cpf ?? null,
      email: s.email ?? null,
      telefone: s.telefone ?? null,
      ordem: s.ordem,
      status: mock ? "SIMULADO" : "ENVIADO",
      linkAssinatura: link ?? null,
    });
  }

  // 9. Fila de notificação MULTICANAL (ENVIO_INICIAL) — processada por endpoint.
  //    DRIVE não enfileira aqui (arquivamento é pós-assinatura, inline no webhook).
  //    Idempotente por (solicitacao+canal+momento): reprocessar não duplica.
  //    Sem destinatário para o canal -> grava PULADO (auditável), nunca trava.
  const linkPaciente =
    (paciente.email && linkPorEmail.get(paciente.email)) ||
    resultado.linksAssinatura[0]?.url ||
    undefined;
  const primeiroNome = paciente.name.split(" ")[0] || paciente.name;
  const corpoMsg = linkPaciente
    ? `Ola ${primeiroNome}, ${marca} preparou um documento para sua assinatura digital. ` +
      `Acesse com seguranca: ${linkPaciente}`
    : `Ola ${primeiroNome}, ${marca} preparou um documento para sua assinatura digital.`;

  const canaisMsg = mock ? [] : canais.filter((c) => c !== "DRIVE");
  for (const canal of canaisMsg) {
    const destinatario =
      canal === "WHATSAPP"
        ? paciente.phone
        : canal === "EMAIL"
          ? paciente.email
          : canal === "TELEGRAM"
            ? paciente.telegramChatId
            : null;
    const temDestino = Boolean(destinatario && destinatario.trim());
    await db
      .insert(assinaturaNotificacoesTable)
      .values({
        solicitacaoId,
        canal,
        momento: "ENVIO_INICIAL",
        destinatario: temDestino ? destinatario! : "",
        assunto: canal === "EMAIL" ? "PAXMED | Documento para assinatura" : null,
        corpo: corpoMsg,
        status: temDestino ? "PENDENTE" : "PULADO",
        erro: temDestino ? null : `sem_${canal.toLowerCase()}`,
      })
      .onConflictDoNothing({
        target: [
          assinaturaNotificacoesTable.solicitacaoId,
          assinaturaNotificacoesTable.canal,
          assinaturaNotificacoesTable.momento,
        ],
      });
  }

  logger.info(
    { solicitacaoId, envelopeId: resultado.envelopeId, mock, tipoDoc },
    "[assinatura] solicitacao criada",
  );

  return {
    solicitacaoId,
    envelopeId: resultado.envelopeId,
    status: mock ? ("SIMULADO" as const) : ("ENVIADO" as const),
    mock,
    links: resultado.linksAssinatura,
    linkPaciente,
  };
}

// ---------------------------------------------------------------------------
// receberWebhook()
// ---------------------------------------------------------------------------
export interface WebhookResultado {
  ok: boolean;
  eventoId: number;
  duplicado: boolean;
  transient?: boolean;
  unauthorized?: boolean;
  /** Evento relevante cujo envelope não pertence a nenhuma solicitação nossa. */
  semSolicitacao?: boolean;
  /** Evento de assinatura recebido, mas o provedor autenticado nao confirma o documento como assinado. */
  naoConfirmado?: boolean;
}
type StatusDocumentoConfirmado = string;

export async function receberWebhook(
  provedor: ProvedorCodigo,
  rawBody: Buffer,
  headers: Record<string, string | string[] | undefined>,
): Promise<WebhookResultado> {
  await ensureZapsignTokenLoaded();
  const adapter = getAdapter(provedor);
  const evento: EventoWebhook = await adapter.handleWebhook(rawBody, headers);

  const headerName = adapter.signatureHeaderName();
  const sigHeaderVal = headers[headerName] || headers[headerName.toLowerCase()];
  const sigHeaderStr = Array.isArray(sigHeaderVal) ? sigHeaderVal[0] : sigHeaderVal;

  // Inserção idempotente do evento (índice único provedor+event_id).
  const ins = await db
    .insert(assinaturaWebhookEventosTable)
    .values({
      provedorCodigo: provedor,
      eventId: evento.eventId,
      eventType: evento.eventType,
      envelopeId: evento.envelopeId ?? null,
      payloadBruto: evento.payload,
      signatureHeader: sigHeaderStr ?? null,
      signatureValida: evento.signatureValid,
      processado: false,
    })
    .onConflictDoNothing({
      target: [
        assinaturaWebhookEventosTable.provedorCodigo,
        assinaturaWebhookEventosTable.eventId,
      ],
    })
    .returning({ id: assinaturaWebhookEventosTable.id });

  let eventoId: number;
  if (ins.length === 0) {
    // Já existe: se processado=true é duplicado real; senão reprocessa.
    const ex = await db
      .select({
        id: assinaturaWebhookEventosTable.id,
        processado: assinaturaWebhookEventosTable.processado,
      })
      .from(assinaturaWebhookEventosTable)
      .where(
        and(
          eq(assinaturaWebhookEventosTable.provedorCodigo, provedor),
          eq(assinaturaWebhookEventosTable.eventId, evento.eventId),
        ),
      )
      .limit(1);
    const exRow = ex[0];
    if (!exRow) return { ok: true, eventoId: 0, duplicado: true };
    if (exRow.processado) return { ok: true, eventoId: exRow.id, duplicado: true };
    eventoId = exRow.id;
    await db
      .update(assinaturaWebhookEventosTable)
      .set({ erroProcessamento: null })
      .where(eq(assinaturaWebhookEventosTable.id, eventoId));
  } else {
    eventoId = ins[0]!.id;
  }

  // Caso extremo 2: assinatura inválida -> 401, não processa.
  // NÃO marca processado=true: marcar fecharia o eventId como "duplicado
  // terminal" e um evento LEGÍTIMO posterior com o mesmo id (retry assinado)
  // seria suprimido (DoS lógico). Registra só o erro e mantém reprocessável.
  if (!evento.signatureValid) {
    await db
      .update(assinaturaWebhookEventosTable)
      .set({ erroProcessamento: "signature_invalid" })
      .where(eq(assinaturaWebhookEventosTable.id, eventoId));
    return { ok: false, eventoId, duplicado: false, unauthorized: true };
  }

  // Roteamento por tipo de evento.
  const t = evento.eventType.toLowerCase();
  const isRecusado = /refus|reject|denied/.test(t);
  const isRemovido = /remov|delet|cancel|expir/.test(t);
  const isSucesso = !isRecusado && !isRemovido && /sign|close|finish|complet/.test(t);

  async function acharSolicitacaoPorEnvelope(envelopeId: string) {
    const rows = await db
      .select()
      .from(assinaturaSolicitacoesTable)
      .where(
        and(
          eq(assinaturaSolicitacoesTable.provedorEnvelopeId, envelopeId),
          eq(assinaturaSolicitacoesTable.provedorCodigo, provedor),
        ),
      )
      .limit(1);
    return rows[0];
  }

  // Evento que muda estado (assinado/recusado/removido) para um envelope que não
  // casa com nenhuma solicitação: nunca fica como "processado com sucesso".
  let envelopeSemSolicitacao = false;

  try {
    if (evento.envelopeId && isRecusado) {
      const sol = await acharSolicitacaoPorEnvelope(evento.envelopeId);
      if (!sol) envelopeSemSolicitacao = true;
      if (sol) {
        await db
          .update(assinaturaSolicitacoesTable)
          .set({ status: "REJEITADO" })
          .where(eq(assinaturaSolicitacoesTable.id, sol.id));
        await db
          .update(assinaturaWebhookEventosTable)
          .set({ solicitacaoId: sol.id })
          .where(eq(assinaturaWebhookEventosTable.id, eventoId));
        notificarCEO(sol.id, "REJEITADO").catch(() => {});
      }
    } else if (evento.envelopeId && isRemovido) {
      const sol = await acharSolicitacaoPorEnvelope(evento.envelopeId);
      if (!sol) envelopeSemSolicitacao = true;
      if (sol) {
        await db
          .update(assinaturaSolicitacoesTable)
          .set({ status: "EXPIRADO" })
          .where(eq(assinaturaSolicitacoesTable.id, sol.id));
        await db
          .update(assinaturaWebhookEventosTable)
          .set({ solicitacaoId: sol.id })
          .where(eq(assinaturaWebhookEventosTable.id, eventoId));
      }
    } else if (evento.envelopeId && isSucesso) {
      const sol = await acharSolicitacaoPorEnvelope(evento.envelopeId);
      if (!sol) envelopeSemSolicitacao = true;
      if (sol) {
        // O evento so AVISA. A conclusao exige confirmacao no provedor autenticado:
        // o segredo do webhook prova a origem da chamada, nao o estado do documento.
        if (adapter.isConfigured()) {
          let confirmado: StatusDocumentoConfirmado;
          try {
            confirmado = (await adapter.getDocumentStatus(evento.envelopeId)).status;
          } catch (confErr) {
            await db.update(assinaturaWebhookEventosTable)
              .set({ erroProcessamento: "confirmacao_provedor_falhou: " + (confErr as Error).message })
              .where(eq(assinaturaWebhookEventosTable.id, eventoId));
            return { ok: false, eventoId, duplicado: false, transient: true };
          }
          if (confirmado !== "CONCLUIDO") {
            await db.update(assinaturaWebhookEventosTable)
              .set({ solicitacaoId: sol.id, erroProcessamento: `provedor_nao_confirma_assinatura (estado: ${confirmado})` })
              .where(eq(assinaturaWebhookEventosTable.id, eventoId));
            logger.warn({ solicitacaoId: sol.id, confirmado }, "[assinatura] evento de assinatura nao confirmado no provedor; solicitacao mantida");
            return { ok: true, eventoId, duplicado: false, naoConfirmado: true };
          }
        } else if (process.env["NODE_ENV"] === "production") {
          // Producao fail-closed: sem token nao ha como confirmar.
          await db.update(assinaturaWebhookEventosTable)
            .set({ erroProcessamento: "token_ausente_nao_confirma_assinatura" })
            .where(eq(assinaturaWebhookEventosTable.id, eventoId));
          return { ok: false, eventoId, duplicado: false, transient: true };
        }
        const pdf = await adapter.downloadSignedArtifact(evento.envelopeId);
        const hashAssinado = createHash("sha256").update(pdf).digest("hex");

        // Upload obrigatório (retenção legal). Se falhar: NÃO marca CONCLUIDO,
        // NÃO marca processado -> ZapSign reentrega até ack 200.
        let storageKey: string;
        try {
          const up = await uploadPdfAssinado(sol.zapsignExternalId || evento.envelopeId, pdf);
          storageKey = up.storageKey;
        } catch (uploadErr) {
          await db
            .update(assinaturaWebhookEventosTable)
            .set({ erroProcessamento: "pdf_upload_falhou: " + (uploadErr as Error).message })
            .where(eq(assinaturaWebhookEventosTable.id, eventoId));
          return { ok: false, eventoId, duplicado: false, transient: true };
        }

        await db
          .update(assinaturaSolicitacoesTable)
          .set({
            status: "CONCLUIDO",
            concluidoEm: new Date(),
            hashAssinado,
            pdfStorageKey: storageKey,
          })
          .where(eq(assinaturaSolicitacoesTable.id, sol.id));
        await db
          .update(assinaturaWebhookEventosTable)
          .set({ solicitacaoId: sol.id })
          .where(eq(assinaturaWebhookEventosTable.id, eventoId));

        // Caso extremo 5: arquivar no Drive é best-effort, nunca reverte status.
        arquivarNoDrive(sol.id, pdf).catch((e) =>
          logger.warn({ err: (e as Error).message, solicitacaoId: sol.id }, "[assinatura] arquivamento Drive falhou (best-effort)"),
        );

        // Notificação pós-assinatura (idempotente).
        const jaTem = await db
          .select({ id: assinaturaNotificacoesTable.id })
          .from(assinaturaNotificacoesTable)
          .where(
            and(
              eq(assinaturaNotificacoesTable.solicitacaoId, sol.id),
              eq(assinaturaNotificacoesTable.momento, "POS_ASSINATURA"),
            ),
          )
          .limit(1);
        if (jaTem.length === 0 && sol.pacienteId) {
          const pac = await db
            .select({ name: clientsTable.name, phone: clientsTable.phone })
            .from(clientsTable)
            .where(eq(clientsTable.id, sol.pacienteId))
            .limit(1);
          const p = pac[0];
          if (p?.phone) {
            const primeiroNome = p.name.split(" ")[0] || p.name;
            await db.insert(assinaturaNotificacoesTable).values({
              solicitacaoId: sol.id,
              canal: "WHATSAPP",
              momento: "POS_ASSINATURA",
              destinatario: p.phone,
              corpo: `Obrigado, ${primeiroNome}! Seu documento foi assinado e arquivado com seguranca pela clinica.`,
              status: "PENDENTE",
            });
          }
        }
        notificarCEO(sol.id, "ASSINADO").catch(() => {});
      }
    }
  } catch (err) {
    await db
      .update(assinaturaWebhookEventosTable)
      .set({ erroProcessamento: (err as Error).message })
      .where(eq(assinaturaWebhookEventosTable.id, eventoId));
    return { ok: false, eventoId, duplicado: false, transient: true };
  }

  if (envelopeSemSolicitacao) {
    // Responde 200 (a conta do provedor recebe avisos de documentos que não
    // criamos; reentregar sem fim não ajuda), mas o evento permanece visível
    // como pendente de vínculo e reprocessável. Nenhuma solicitação é alterada.
    await db
      .update(assinaturaWebhookEventosTable)
      .set({ erroProcessamento: "solicitacao_nao_encontrada" })
      .where(eq(assinaturaWebhookEventosTable.id, eventoId));
    logger.warn(
      { eventoId, provedor, tipo: evento.eventType },
      "[assinatura] webhook relevante sem solicitacao correspondente (mantido pendente)",
    );
    return { ok: true, eventoId, duplicado: false, semSolicitacao: true };
  }

  await db
    .update(assinaturaWebhookEventosTable)
    .set({ processado: true, processadoEm: new Date() })
    .where(eq(assinaturaWebhookEventosTable.id, eventoId));
  return { ok: true, eventoId, duplicado: false };
}

// ---------------------------------------------------------------------------
// Pós-assinatura: arquivar no Drive (best-effort) + avisar CEO.
// ---------------------------------------------------------------------------
async function arquivarNoDrive(solicitacaoId: number, pdf: Buffer): Promise<void> {
  const rows = await db
    .select()
    .from(assinaturaSolicitacoesTable)
    .where(eq(assinaturaSolicitacoesTable.id, solicitacaoId))
    .limit(1);
  const sol = rows[0];
  if (!sol || !sol.pacienteId) return;
  const pac = await db
    .select({ name: clientsTable.name, driveFolderId: clientsTable.driveFolderId })
    .from(clientsTable)
    .where(eq(clientsTable.id, sol.pacienteId))
    .limit(1);
  const folderId = pac[0]?.driveFolderId;
  if (!folderId) return;
  const data = new Date();
  const yy = String(data.getFullYear()).slice(2);
  const mm = String(data.getMonth() + 1).padStart(2, "0");
  const dd = String(data.getDate()).padStart(2, "0");
  const nomeTipoDoc = sol.tipoDoc === "RAS" ? "RASP" : sol.tipoDoc;
  const nomeArq = `${yy}.${mm}.${dd} ${nomeTipoDoc} ASSINADO ${(pac[0]?.name || "").toUpperCase()}.pdf`;
  const up = await uploadFileToDrive(folderId, nomeArq, "application/pdf", pdf, true);
  await db
    .update(assinaturaSolicitacoesTable)
    .set({ driveFileId: up.fileId })
    .where(eq(assinaturaSolicitacoesTable.id, solicitacaoId));
}

async function notificarCEO(solicitacaoId: number, tipo: "ASSINADO" | "REJEITADO"): Promise<void> {
  const ceoPhone = process.env["CEO_WHATSAPP"];
  const msg = `PaxMed: documento da solicitacao #${solicitacaoId} foi ${tipo}.`;
  if (ceoPhone) {
    await sendWhatsapp(ceoPhone, msg).catch(() => {});
  }
  logger.info({ solicitacaoId, tipo }, "[assinatura] evento notificado ao CEO");
}

// ---------------------------------------------------------------------------
// Timeline (DTO para tela / curl).
// ---------------------------------------------------------------------------
export async function listarTimeline(opts: { limite?: number; pacienteId?: number; empresaId: number }) {
  const limite = opts.limite ?? 200;
  const rows = await db
    .select({
      id: assinaturaSolicitacoesTable.id,
      pacienteId: assinaturaSolicitacoesTable.pacienteId,
      pacienteNome: clientsTable.name,
      tipoDoc: assinaturaSolicitacoesTable.tipoDoc,
      titulo: assinaturaSolicitacoesTable.titulo,
      escopo: assinaturaSolicitacoesTable.escopo,
      status: assinaturaSolicitacoesTable.status,
      provedorCodigo: assinaturaSolicitacoesTable.provedorCodigo,
      envelopeId: assinaturaSolicitacoesTable.provedorEnvelopeId,
      enviadoEm: assinaturaSolicitacoesTable.enviadoEm,
      concluidoEm: assinaturaSolicitacoesTable.concluidoEm,
      criadoEm: assinaturaSolicitacoesTable.criadoEm,
    })
    .from(assinaturaSolicitacoesTable)
    .leftJoin(clientsTable, eq(clientsTable.id, assinaturaSolicitacoesTable.pacienteId))
    .where(
      and(
        eq(assinaturaSolicitacoesTable.empresaId, opts.empresaId),
        opts.pacienteId != null ? eq(assinaturaSolicitacoesTable.pacienteId, opts.pacienteId) : undefined,
      ),
    )
    .orderBy(desc(assinaturaSolicitacoesTable.criadoEm))
    .limit(limite);
  return rows;
}

// ---------------------------------------------------------------------------
// PDF assinado (para a rota GET /:id/pdf-assinado, já com requireCollaborator).
// ---------------------------------------------------------------------------
export async function obterPdfAssinado(
  solicitacaoId: number,
  empresaId: number,
): Promise<{ buffer: Buffer; filename: string } | null> {
  const rows = await db
    .select()
    .from(assinaturaSolicitacoesTable)
    .where(and(eq(assinaturaSolicitacoesTable.id, solicitacaoId), eq(assinaturaSolicitacoesTable.empresaId, empresaId)))
    .limit(1);
  const sol = rows[0];
  if (!sol || !sol.pdfStorageKey) return null;
  const buffer = await readPdfAssinado(sol.pdfStorageKey);
  const filename = `assinatura-${sol.id}-${sol.tipoDoc === "RAS" ? "RASP" : sol.tipoDoc}.pdf`;
  return { buffer, filename };
}

// ---------------------------------------------------------------------------
// Templates (Cartório Onda 1) — biblioteca de modelos reutilizáveis.
// ---------------------------------------------------------------------------
export interface UpsertTemplateInput {
  codigo: string;
  titulo?: string;
  tipoDoc?: string;
  corpoHtml: string;
  placeholders?: string[];
  exigeMedico?: boolean;
  ativo?: boolean;
}

export async function listarTemplates() {
  return db
    .select()
    .from(assinaturaTemplatesTable)
    .orderBy(desc(assinaturaTemplatesTable.atualizadoEm));
}

/** Cria ou atualiza um template por `codigo` (idempotente — caso extremo 4 da spec). */
export async function upsertTemplate(input: UpsertTemplateInput) {
  const codigo = (input.codigo || "").trim();
  if (!codigo) throw new Error("codigo_ausente: informe o codigo do template");
  if (!input.corpoHtml || !input.corpoHtml.trim()) {
    throw new Error("conteudo_ausente: informe o corpo do template");
  }
  const values = {
    codigo,
    titulo: (input.titulo || "").trim() || codigo,
    tipoDoc: input.tipoDoc || "TERMO",
    corpoHtml: input.corpoHtml,
    placeholders: input.placeholders ?? [],
    exigeMedico: !!input.exigeMedico,
    ativo: input.ativo ?? true,
  };
  const rows = await db
    .insert(assinaturaTemplatesTable)
    .values(values)
    .onConflictDoUpdate({
      target: assinaturaTemplatesTable.codigo,
      set: {
        titulo: values.titulo,
        tipoDoc: values.tipoDoc,
        corpoHtml: values.corpoHtml,
        placeholders: values.placeholders,
        exigeMedico: values.exigeMedico,
        ativo: values.ativo,
      },
    })
    .returning();
  return rows[0]!;
}

// ---------------------------------------------------------------------------
// Worker da fila de notificações (endpoint chama; sem cron externo).
// ---------------------------------------------------------------------------
type NotificacaoPendente = typeof assinaturaNotificacoesTable.$inferSelect;

/** Resultado de UMA entrega. PULADO (sem destino) NÃO é falha de entrega. */
type ResultadoEntrega = "ENVIADA" | "PULADO" | "FALHA";

/** Entrega UMA notificação pelo seu canal. */
async function entregarNotificacao(n: NotificacaoPendente): Promise<ResultadoEntrega> {
  const [claim] = await db.update(assinaturaNotificacoesTable).set({ status: "PROCESSANDO" })
    .where(and(eq(assinaturaNotificacoesTable.id, n.id), eq(assinaturaNotificacoesTable.status, "PENDENTE")))
    .returning({ id: assinaturaNotificacoesTable.id });
  if (!claim) return "PULADO";
  try {
    if (!n.destinatario || !n.destinatario.trim()) {
      // Sem destinatário: registra PULADO (não é falha de entrega).
      await db
        .update(assinaturaNotificacoesTable)
        .set({ status: "PULADO", erro: `sem_${n.canal.toLowerCase()}` })
        .where(eq(assinaturaNotificacoesTable.id, n.id));
      return "PULADO";
    }
    if (n.canal === "WHATSAPP") {
      const r = await sendWhatsapp(n.destinatario, n.corpo);
      if (!r.sent) throw new Error(r.error || "falha_whatsapp");
    } else if (n.canal === "TELEGRAM") {
      const r = await sendTelegram(n.destinatario, n.corpo);
      if (!r.sent) throw new Error(r.error || "falha_telegram");
    } else if (n.canal === "EMAIL") {
      const r = await sendGmailMessage({
        to: n.destinatario,
        subject: n.assunto || "PAXMED | Documento para assinatura",
        html: `<p>${n.corpo.replace(/\n/g, "<br/>")}</p>`,
      });
      if (!r.success) throw new Error(r.error || "falha_email");
    }
    // DRIVE: arquivamento é inline no webhook pós-assinatura; aqui só fecha.
    await db
      .update(assinaturaNotificacoesTable)
      .set({ status: "ENVIADO", enviadoEm: new Date(), erro: null })
      .where(eq(assinaturaNotificacoesTable.id, n.id));
    return "ENVIADA";
  } catch (e) {
    await db
      .update(assinaturaNotificacoesTable)
      .set({ status: "FALHA", erro: (e as Error).message })
      .where(eq(assinaturaNotificacoesTable.id, n.id));
    return "FALHA";
  }
}

export async function processarNotificacoes(limite = 50, solicitacaoId?: number, momento?: string) {
  const pend = await db
    .select()
    .from(assinaturaNotificacoesTable)
    .where(and(eq(assinaturaNotificacoesTable.status, "PENDENTE"),
      solicitacaoId === undefined ? undefined : eq(assinaturaNotificacoesTable.solicitacaoId, solicitacaoId),
      momento === undefined ? undefined : eq(assinaturaNotificacoesTable.momento, momento)))
    .orderBy(assinaturaNotificacoesTable.criadoEm)
    .limit(limite);

  // Canais externos isolados (Onda H): uma falha de um canal NÃO derruba os
  // demais. Cada entrega roda via Promise.allSettled e degrada com graça.
  // PULADO (sem destino) é contado à parte de FALHA para não distorcer métricas.
  const resultados = await Promise.allSettled(pend.map((n) => entregarNotificacao(n)));
  let enviadas = 0;
  let puladas = 0;
  let falhas = 0;
  for (const r of resultados) {
    if (r.status !== "fulfilled") {
      falhas++; // rejeição inesperada do próprio worker
      continue;
    }
    if (r.value === "ENVIADA") enviadas++;
    else if (r.value === "PULADO") puladas++;
    else falhas++;
  }
  return { processadas: pend.length, enviadas, puladas, falhas };
}
