import { createHash, randomBytes } from "node:crypto";
import { Router, type IRouter } from "express";
import { moduleGuard } from "../middleware/moduleGuard";
import {
  db,
  clientsTable,
  locationsTable,
  prescriptionsTable,
  prescriptionItemsTable,
  recipesTable,
  pharmaciesTable,
  professionalsTable,
  catalogoItensTable,
  catalogoFormulasTable,
} from "@workspace/db";
import { eq, desc, asc, or, and, inArray } from "drizzle-orm";
import { requireCollaborator } from "./collaborator";
import { registrarErroSistema } from "../lib/system-error-log";
import { PreviewPrescriptionBody, EmitPrescriptionBody } from "@workspace/api-zod";
import { brtDisplayDate, brtISODate } from "../lib/brt";
import { itensLembreteDeMedicacoes, mesclarItensSemDuplicar } from "../lib/cliente-medicacoes.js";
import { pool as medicacoesPool } from "@workspace/db";
import { nomeArquivoReceita } from "../lib/nome-arquivo-receita";
import { planDesmembramento, type PrescriptionItemInput } from "../lib/desmembramento";
import { consumeSncrNumber } from "../lib/sncr";
import { handleSncrAlert } from "../lib/sncr-alerts";
import { generateRecipePdf } from "../lib/prescription-pdf"; // demonstração sintética sem persistência
import { generateReceituarioPdfV2 } from "../lib/receituario-pdf";
import { prescriptionItemForDocument } from "../lib/prescription-rendering";
import { ObjectStorageService } from "../lib/objectStorage";
import { baseUrlFromEnv } from "../lib/messaging/base-url";
import QRCode from "qrcode";
// ── MOTOR ÚNICO: cópia visual para o paciente (além do PDF regulatório M3) ──
import { carregarIdentidadeClinica2b, IdentidadeEmpresa2bError, type IdentidadeClinica2b } from "../lib/documentos/paxmed-2b-identidade-clinica";
// ── Motor de lembretes por período (portado do IHE) ──
import { sincronizarLembretePrescricao, type ItemLembretePrescricao } from "../lib/lembrete-periodo";
import { mapPeriodosTextoToCanonicos } from "../lib/prescription-reminder-message";
import { resolvePrescriptionClient } from "../lib/prescription-client";
import { ClinicalIdentityError, medicalRegistration, resolveClinicalEmitter, resolveClinicalMember } from "../lib/clinical-emitter";
import { ClinicalAccessError, clinicalToolAccess, currentResponsibleDoctor } from "../lib/clinical-access";
import {
  claimApprovalInTransaction,
  completeApprovalInTransaction,
  loadApprovalForEmission,
} from "../lib/clinical-approval-execution";
import {
  requireExpiredPrescriptionCertificate,
  resolvePrescriptionSigner,
  type PrescriptionSigner,
} from "../lib/prescription-signing";
import deliveryRouter, { authorizedPrescription, authorizedPrescriptionFilter } from "./prescription-delivery";

const router: IRouter = Router();
router.use(["/clinical-context", "/prescription-formulas", "/prescriptions", "/recipes"], moduleGuard("protocolos"));
router.use(deliveryRouter);

const QR_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const protectedRecipeHash = (token: string) =>
  createHash("sha256").update(`receita-protegida:${token}`, "utf8").digest("hex");

function todayBR(): string {
  return brtISODate();
}

function dateBRfull(): string {
  return brtDisplayDate();
}

router.post("/prescriptions/preview", async (req, res): Promise<void> => {
  const parsed = PreviewPrescriptionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const plans = planDesmembramento(parsed.data.items as PrescriptionItemInput[]);
  res.json(plans);
});

router.get("/prescriptions", requireCollaborator, async (req, res): Promise<void> => {
  const rows = await db.select().from(prescriptionsTable)
    .where(authorizedPrescriptionFilter(req.collaborator!.professionalId))
    .orderBy(desc(prescriptionsTable.createdAt)).limit(200);
  res.json(
    rows.map((p) => ({
      id: p.id,
      clientId: p.clientId ?? null,
      clientName: p.clientName,
      clientCpf: p.clientCpf ?? null,
      professionalName: p.professionalName ?? null,
      status: p.status,
      signatureStatus: p.signatureStatus,
      certificateValidTo: p.certificateValidTo?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
      emittedAt: p.emittedAt ? p.emittedAt.toISOString() : null,
    })),
  );
});

/** Histórico completo do cliente com as fórmulas de cada receita (sem os PDFs), para a tela expandida e a comparação. */
router.get("/prescriptions/historico/:clientId", requireCollaborator, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const identity = await resolveClinicalEmitter(req, Number(req.params.clientId));
    const rows = await db.select().from(prescriptionsTable).where(and(
      eq(prescriptionsTable.clientId, identity.client.id),
      eq(prescriptionsTable.empresaId, identity.clinic.empresaId),
      inArray(prescriptionsTable.status, ["emitted", "emitted_unsigned"]),
      authorizedPrescriptionFilter(req.collaborator!.professionalId),
    )).orderBy(desc(prescriptionsTable.createdAt)).limit(500);
    const recipes = rows.length ? await db.select({
      id: recipesTable.id, prescriptionId: recipesTable.prescriptionId, title: recipesTable.title,
      recipeType: recipesTable.recipeType, itemsJson: recipesTable.itemsJson,
    }).from(recipesTable).where(inArray(recipesTable.prescriptionId, rows.map((p) => p.id))).orderBy(asc(recipesTable.id)) : [];
    res.json(rows.map((p) => ({
      id: p.id,
      createdAt: p.createdAt.toISOString(),
      emittedAt: p.emittedAt ? p.emittedAt.toISOString() : null,
      status: p.status,
      signatureStatus: p.signatureStatus,
      professionalName: p.professionalName ?? null,
      recipes: recipes.filter((r) => r.prescriptionId === p.id).map((r) => ({
        id: r.id,
        title: r.title ?? "Receita",
        recipeType: r.recipeType,
        items: (Array.isArray(r.itemsJson) ? r.itemsJson : []).map((i) => {
          const it = i as { name?: unknown; ativos?: unknown; posologia?: unknown };
          return {
            name: typeof it.name === "string" ? it.name : "",
            ativos: typeof it.ativos === "string" ? it.ativos : null,
            posologia: typeof it.posologia === "string" ? it.posologia : null,
          };
        }),
      })),
    })));
  } catch (error) {
    if (error instanceof ClinicalIdentityError) { res.status(error.status).json({ error: error.message }); return; }
    throw error;
  }
});

router.get("/prescriptions/:id", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: "id inválido" });
    return;
  }
  const { pres: p } = await authorizedPrescription(req, id);
  const recipes = await db.select().from(recipesTable).where(eq(recipesTable.prescriptionId, id));
  res.json({
    id: p.id,
    clientName: p.clientName,
    clientCpf: p.clientCpf ?? null,
    professionalName: p.professionalName ?? null,
    status: p.status,
    signatureStatus: p.signatureStatus,
    certificateValidTo: p.certificateValidTo?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
    emittedAt: p.emittedAt ? p.emittedAt.toISOString() : null,
    recipes: recipes.map((r) => ({
      id: r.id,
      recipeType: r.recipeType,
      title: r.title ?? "Receita",
      pharmacyId: r.pharmacyId ?? null,
      anvisaType: r.anvisaType ?? null,
      anvisaColorName: r.anvisaColorName ?? null,
      sncrNumber: r.sncrNumber ?? null,
      sncrStatus: r.sncrStatus ?? null,
      driveWebViewLink: r.driveWebViewLink ?? null,
      pdfUrl: `/api/recipes/${r.id}/pdf`,
    })),
  });
});

router.get("/clinical-context/:clientId", requireCollaborator, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const clientId = Number(req.params.clientId);
    const member = await resolveClinicalMember(req, clientId);
    const [prescriptionAccess, examAccess, responsible, professional] = await Promise.all([
      clinicalToolAccess(req, clientId, "prescricao"),
      clinicalToolAccess(req, clientId, "pedido_exames"),
      currentResponsibleDoctor(member.clinic.id, member.clinic.empresaId),
      db.select().from(professionalsTable).where(eq(professionalsTable.id, member.professional.id)).limit(1)
        .then((rows) => rows[0]),
    ]);
    let registration: ReturnType<typeof medicalRegistration> | null = null;
    let issue: string | null = null;
    if (professional?.professionalType === "medico") {
      try {
        registration = medicalRegistration(professional);
      } catch (error) {
        issue = error instanceof Error ? error.message : "Confira o registro profissional.";
      }
    }
    const canPrescribe = prescriptionAccess.mode === "direto" && Boolean(registration?.uf);
    const canRequestExams = examAccess.mode === "direto" && Boolean(registration?.uf);
    res.json({
      ...member,
      professional: {
        ...member.professional,
        crm: registration?.crm ?? null,
        uf: registration?.uf ?? null,
      },
      canPrescribe,
      canRequestExams,
      canPreparePrescription: prescriptionAccess.mode === "conferir" && Boolean(responsible),
      canPrepareExamRequest: examAccess.mode === "conferir" && Boolean(responsible),
      responsibleDoctorName: responsible?.name ?? null,
      issue: issue ?? (!canPrescribe && !canRequestExams && !responsible
        ? "Esta unidade ainda não tem médico responsável ativo e vinculado."
        : null),
    });
  } catch (error) {
    if (error instanceof ClinicalIdentityError || error instanceof ClinicalAccessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
});

router.post("/prescriptions/emit", requireCollaborator, async (req, res): Promise<void> => {
  let identity: Awaited<ReturnType<typeof resolveClinicalEmitter>>;
  let signer: PrescriptionSigner | undefined;
  let signatureStatus: "signed" | "unsigned_expired" = "signed";
  let certificateValidTo: string | null = null;
  let approval: Awaited<ReturnType<typeof loadApprovalForEmission>> | null = null;
  const requestedSignatureMode = req.body?.signatureMode ?? "signed";
  if (requestedSignatureMode !== "signed" && requestedSignatureMode !== "unsigned_expired") {
    res.status(400).json({ error: "Modo de assinatura inválido." });
    return;
  }
  const requestedApprovalId = req.body?.approvalRequestId == null ? null : Number(req.body.approvalRequestId);
  try {
    if (requestedApprovalId !== null) {
      if (!Number.isSafeInteger(requestedApprovalId) || requestedApprovalId <= 0) {
        throw new ClinicalAccessError(400, "Identificador da conferência inválido.");
      }
      approval = await loadApprovalForEmission(req, requestedApprovalId, "prescricao");
      req.body = {
        ...approval.request.payload,
        approvalRequestId: approval.request.id,
        signatureMode: requestedSignatureMode,
      };
      if (approval.request.status === "aprovado") {
        const [existingPrescription] = await db.select().from(prescriptionsTable)
          .where(eq(prescriptionsTable.approvalRequestId, approval.request.id)).limit(1);
        if (!existingPrescription) throw new ClinicalAccessError(409, "A emissão foi concluída, mas os documentos precisam de conferência técnica.");
        const recipes = await db.select().from(recipesTable)
          .where(eq(recipesTable.prescriptionId, existingPrescription.id));
        res.status(200).json({
          prescriptionId: existingPrescription.id,
          signatureStatus: existingPrescription.signatureStatus,
          certificateValidTo: existingPrescription.certificateValidTo?.toISOString() ?? null,
          warning: existingPrescription.signatureStatus === "unsigned_expired"
            ? "Documento gerado sem assinatura digital; não foi enviado."
            : undefined,
          recipes: recipes.map((recipe) => ({
            id: recipe.id,
            recipeType: recipe.recipeType,
            title: recipe.title ?? "Receita",
            pharmacyId: recipe.pharmacyId ?? null,
            anvisaType: recipe.anvisaType ?? null,
            anvisaColorName: recipe.anvisaColorName ?? null,
            sncrNumber: recipe.sncrNumber ?? null,
            sncrStatus: recipe.sncrStatus ?? null,
            driveWebViewLink: recipe.driveWebViewLink ?? null,
            pdfUrl: `/api/recipes/${recipe.id}/pdf`,
          })),
          sncrAlerts: [],
          pharmacyDispatches: [],
          pacientePdfMotorUnico: null,
        });
        return;
      }
      identity = approval.identity;
    } else {
      const access = await clinicalToolAccess(req, req.body?.clientId, "prescricao");
      if (access.mode !== "direto") {
        throw new ClinicalAccessError(403, access.mode === "conferir"
          ? "Envie a prescrição para conferência do médico responsável."
          : "Prescrição não liberada para este profissional nesta unidade.");
      }
      identity = await resolveClinicalEmitter(req, req.body?.clientId);
    }
    if (req.body?.professionalId != null && req.body.professionalId !== identity.professional.id) {
      throw new ClinicalIdentityError(403, "O prescritor deve ser o médico autenticado.");
    }
    if (!identity.canPrescribe) throw new ClinicalIdentityError(422, identity.issue!);
    if (requestedSignatureMode === "unsigned_expired") {
      const certificate = await requireExpiredPrescriptionCertificate(identity);
      signatureStatus = "unsigned_expired";
      certificateValidTo = certificate.validTo;
    } else {
      // Certificate authorization precedes persistence, regulatory numbering and delivery.
      signer = await resolvePrescriptionSigner(identity);
      certificateValidTo = signer.meta.validTo;
    }
  } catch (error) {
    if (error instanceof ClinicalIdentityError || error instanceof ClinicalAccessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  // Browser fields are presentation only. Persist the verified registry snapshot.
  req.body = {
    ...req.body,
    clientId: identity.client.id, clientName: identity.client.name, clientCpf: identity.client.cpf,
    clientPhone: identity.client.phone, clientEmail: identity.client.email,
    professionalId: identity.professional.id, professionalName: identity.professional.name,
    professionalCrm: identity.professional.crm, professionalUf: identity.professional.uf,
  };
  const parsed = EmitPrescriptionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const body = parsed.data;
  const items = body.items as PrescriptionItemInput[];
  const batchDate = todayBR();
  const uf = identity.professional.uf!;

  // Validates the patient before any prescription record is written.
  const empresaId = identity.clinic.empresaId;
  let identidade2bClinica: IdentidadeClinica2b;
  try {
    identidade2bClinica = await carregarIdentidadeClinica2b(empresaId);
  } catch (error) {
    if (error instanceof IdentidadeEmpresa2bError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    throw error;
  }
  const resolvedClientId = await resolvePrescriptionClient(body, empresaId);
  if (resolvedClientId === null) {
    res.status(422).json({
      error: "Não foi possível vincular a prescrição a um único paciente. Selecione um paciente cadastrado e confira nome, CPF, e-mail e telefone com o cadastro antes de emitir.",
    });
    return;
  }
  // Todos os consumidores abaixo usam o vínculo validado.
  body.clientId = resolvedClientId;
  const plans = planDesmembramento(items);
  if (signatureStatus === "unsigned_expired" &&
    (items.some((item) => item.isControlled) ||
      plans.some((plan) => plan.recipeType === "controlado_isolado" || plan.needsSncr))) {
    res.status(422).json({
      error: "Receitas controladas não podem ser geradas sem assinatura digital. Nenhuma numeração foi consumida.",
    });
    return;
  }

  const [professionalRecord] = await db.select({
    signatureUrl: professionalsTable.signatureUrl,
  }).from(professionalsTable)
    .where(eq(professionalsTable.id, identity.professional.id)).limit(1);
  let assinaturaImagem: { bytes: Buffer; mime: "image/png" | "image/jpeg" } | undefined;
  if (professionalRecord?.signatureUrl) {
    const signatureObjectPath = professionalRecord.signatureUrl.replace(/^\/api\/storage/, "");
    if (!signatureObjectPath.startsWith("/objects/uploads/signatures/")) {
      res.status(422).json({ error: "O caminho da assinatura cadastrada não é válido." });
      return;
    }
    try {
      // O upload grava em "<privado>/uploads/signatures/..."; o caminho público tem o
      // prefixo "/objects/". Resolver pelo mesmo método do servidor de arquivos.
      const signatureFile = await new ObjectStorageService().getObjectEntityFile(signatureObjectPath);
      const [bytes] = await signatureFile.download();
      if (!bytes.length || bytes.length > 2_000_000) {
        res.status(422).json({ error: "A imagem de assinatura cadastrada está vazia ou excede o limite permitido." });
        return;
      }
      assinaturaImagem = {
        bytes,
        mime: professionalRecord.signatureUrl.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg",
      };
    } catch {
      res.status(422).json({ error: "A imagem de assinatura cadastrada não pôde ser lida. Atualize o cadastro antes de emitir." });
      return;
    }
  }

  const [clientRecord] = body.clientId
    ? await db.select({
      name: clientsTable.name,
      cpf: clientsTable.cpf,
      address: clientsTable.address,
      birthDate: clientsTable.birthDate,
      phone: clientsTable.phone,
    }).from(clientsTable).where(eq(clientsTable.id, body.clientId)).limit(1)
    : [];
  const [clinicRecord] = await db.select({
    name: locationsTable.name,
    address: locationsTable.address,
    phone: locationsTable.phone,
  }).from(locationsTable)
    .where(eq(locationsTable.id, identity.clinic.id)).limit(1);
  // Mapa de farmácias para nome/tipo.
  const pharmRows = await db.select().from(pharmaciesTable);
  const pharmMap = new Map(pharmRows.map((p) => [p.id, p]));

  let publicBase: URL;
  try {
    publicBase = new URL(baseUrlFromEnv());
    if (!["https:", "http:"].includes(publicBase.protocol) ||
        (publicBase.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(publicBase.hostname))) {
      throw new Error("Endereço inválido");
    }
  } catch {
    res.status(503).json({ error: "Não foi possível montar o endereço protegido da receita. Verifique o domínio do ambiente." });
    return;
  }

  let transactionResult: Awaited<ReturnType<typeof runPrescriptionTransaction>>;
  async function runPrescriptionTransaction() {
    return db.transaction(async (tx) => {
    if (approval) {
      const claim = await claimApprovalInTransaction(tx, approval.request.id, approval.actor);
      if (claim !== "claimed") {
        throw new ClinicalAccessError(409, "A solicitação já foi emitida ou decidida por outro processo.");
      }
    }
    const [prescription] = await tx
      .insert(prescriptionsTable)
      .values({
        approvalRequestId: approval?.request.id ?? null,
        clientId: body.clientId ?? null,
        clientName: body.clientName,
        clientCpf: body.clientCpf ?? null,
        clientPhone: body.clientPhone ?? null,
        clientEmail: body.clientEmail ?? null,
        professionalId: body.professionalId ?? null,
        professionalName: body.professionalName ?? null,
        professionalCrm: body.professionalCrm ?? null,
        professionalUf: body.professionalUf ?? null,
        durationDays: body.durationDays ?? null,
        cid: body.cid ?? null,
        message: body.message ?? null,
        status: signatureStatus === "unsigned_expired" ? "emitted_unsigned" : "emitted",
        signatureStatus,
        certificateValidTo: certificateValidTo ? new Date(certificateValidTo) : null,
        emittedAt: new Date(),
        empresaId,
      })
      .returning();
    if (!prescription) throw new Error("A prescrição não foi persistida.");

    await tx.insert(prescriptionItemsTable).values(
      items.map((it, idx) => ({
        prescriptionId: prescription.id,
        orderIndex: idx,
        name: it.name,
        ativos: it.ativos ?? null,
        posologia: it.posologia ?? null,
        dose: it.dose ?? null,
        via: it.via ?? null,
        frequencia: it.frequencia ?? null,
        periodo: it.periodo ?? null,
        observacao: it.observacao ?? null,
        category: it.category ?? null,
        internalColor: it.internalColor ?? null,
        isControlled: it.isControlled ?? false,
        anvisaType: it.anvisaType ?? null,
        pharmacyId: it.pharmacyId ?? null,
      })),
    );

    const emittedRecipes: any[] = [];
    const sncrAlerts: any[] = [];
    for (const plan of plans) {
    // 2a) SNCR (somente controlado isolado que exige numeração).
    let sncrNumber: string | null = null;
    let sncrStatus: string | null = null;
    let sncrRangeId: number | null = null;
    if (plan.needsSncr && plan.recipeType === "controlado_isolado") {
      const controlledType = plan.anvisaType ?? "";
      const consume = await consumeSncrNumber({
        professionalId: body.professionalId ?? null,
        uf,
        controlledType,
        prescriptionId: prescription.id,
      }, tx);
      sncrNumber = consume.number;
      sncrStatus = consume.status;
      sncrRangeId = consume.rangeId;

      if (consume.status === "consumed" && consume.low) {
        const message = `Atenção: restam ${consume.remaining} números SNCR para ${controlledType} (${uf}). Solicite novo talão.`;
        sncrAlerts.push({ controlledType, status: "low", remaining: consume.remaining, message });
      } else if (consume.status === "exhausted") {
        const message = `Numeração SNCR ESGOTADA para ${controlledType} (${uf}). Receita emitida SEM número — providencie novo talão com urgência.`;
        sncrAlerts.push({ controlledType, status: "exhausted", remaining: 0, message });
      } else if (consume.status === "no_range") {
        const message = `Sem intervalo SNCR cadastrado para ${controlledType} (${uf}). Receita emitida SEM número.`;
        sncrAlerts.push({ controlledType, status: "no_range", remaining: null, message });
      }
    }

    // 2b) Gera o PDF do modelo ativo, com QR apontando para a cópia exata.
    const pharmacy = plan.pharmacyId != null ? pharmMap.get(plan.pharmacyId) : undefined;
    const qrToken = randomBytes(32).toString("base64url");
    const qrTokenHash = protectedRecipeHash(qrToken);
    const qrExpiresAt = new Date(Date.now() + QR_LIFETIME_MS);
    const qrUrl = new URL(`/documento-clinico-receita/${qrToken}`, publicBase).toString();
    const pdfBytes = await generateReceituarioPdfV2({
      medicoName: identity.professional.name,
      medicoCrm: [identity.professional.crm, identity.professional.uf].filter(Boolean).join(" / "),
      clinicaNome: clinicRecord?.name ?? identity.clinic.name,
      clinicaEndereco: clinicRecord?.address ?? undefined,
      clinicaTelefone: clinicRecord?.phone ?? undefined,
      pacienteNome: clientRecord?.name ?? identity.client.name,
      pacienteCpf: clientRecord?.cpf ?? identity.client.cpf ?? undefined,
      pacienteNascimento: clientRecord?.birthDate ?? undefined,
      pacienteTelefone: clientRecord?.phone ?? undefined,
      pacienteEndereco: clientRecord?.address ?? undefined,
      formulas: plan.items.map(prescriptionItemForDocument),
      tipoReceita: plan.recipeType === "controlado_isolado" ? "especial" : "simples",
      dataEmissao: todayBR(),
      validadeDias: 30,
      numeroReceita: sncrNumber ?? undefined,
      modeloGrandFinaleClinico: true,
      contextoGrandFinale: identity,
      consultaUrl: qrUrl,
      tituloSubtitulo: plan.title,
      assinaturaDigitalEstado: signatureStatus === "signed" ? "assinado" : "sem_certificado_vencido",
      certificadoValidoAte: certificateValidTo,
      duracaoDias: body.durationDays ?? null,
      cid: body.cid ?? null,
      farmaciaNome: pharmacy?.name ?? null,
      farmaciaTipo: pharmacy?.type ?? null,
      assinaturaImagem,
      identidade2bClinica,
      rodapeLinhas: [
        clinicRecord?.name ?? identity.clinic.name,
        clinicRecord?.address ?? "",
        clinicRecord?.phone ? `Telefone: ${clinicRecord.phone}` : "",
      ].filter(Boolean),
    }, signer);
    const pdfBuffer = Buffer.from(pdfBytes);
    const pdfBase64 = pdfBuffer.toString("base64");
    const qrPdfSha256 = createHash("sha256").update(pdfBuffer).digest("hex");


    // 2c) Persiste receita PRIMEIRO para obter um id estavel — o id entra no nome
    //     do arquivo, garantindo unicidade (sem colisao/sobrescrita no Drive
    //     para mesmo cliente/tipo/dia).
    const [recipe] = await tx
      .insert(recipesTable)
      .values({
        prescriptionId: prescription.id,
        pharmacyId: plan.pharmacyId,
        recipeType: plan.recipeType,
        anvisaType: plan.anvisaType,
        anvisaColor: plan.anvisaColor,
        anvisaColorName: plan.anvisaColorName,
        sncrNumber,
        sncrRangeId,
        sncrStatus,
        title: plan.title,
        itemsJson: plan.items,
        pdfData: pdfBase64,
        qrTokenHash,
        qrExpiresAt,
        qrPdfSha256,
        batchDate,
        status: "generated",
      })
      .returning();

    const fileName = `${nomeArquivoReceita(batchDate, body.clientName, plan.recipeType)}.pdf`;

    // 2d) Upload Drive (best-effort). allowDuplicates=true: nunca apaga homonimo
    //     (o id ja torna o nome unico; protege PDFs anteriores do mesmo dia).
    let driveFileId: string | null = null;
    let driveWebViewLink: string | null = null;
    // Nenhum upload para pasta compartilhada de farmácia durante a emissão.

    // 2e) Atualiza a receita com o nome final + vinculo do Drive (best-effort:
    //     a receita ja esta persistida com pdfData e e baixavel via
    //     /api/recipes/:id/pdf mesmo se este update falhar).
    try {
      await tx
        .update(recipesTable)
        .set({ fileName, driveFileId, driveWebViewLink })
        .where(eq(recipesTable.id, recipe.id));
    } catch (err) {
      req.log.warn({ err, recipeId: recipe.id }, "Falha ao atualizar metadados da receita");
    }

    emittedRecipes.push({
      id: recipe.id,
      recipeType: recipe.recipeType,
      title: recipe.title ?? "Receita",
      pharmacyId: recipe.pharmacyId ?? null,
      anvisaType: recipe.anvisaType ?? null,
      anvisaColorName: recipe.anvisaColorName ?? null,
      sncrNumber: recipe.sncrNumber ?? null,
      sncrStatus: recipe.sncrStatus ?? null,
      driveWebViewLink,
      pdfUrl: `/api/recipes/${recipe.id}/pdf`,
    });
    }
    if (approval) {
      await completeApprovalInTransaction(
        tx,
        approval.request.id,
        approval.actor,
        emittedRecipes.map((recipe) => recipe.id),
      );
    }
      return { prescription, emittedRecipes, sncrAlerts };
    });
  }
  try {
    transactionResult = await runPrescriptionTransaction();
  } catch (error) {
    if (error instanceof ClinicalAccessError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    const errorName = error instanceof Error ? error.name : "ErroDesconhecido";
    const errorCode = error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : undefined;
    // Erros do Postgres (com code) podem conter dados do paciente: so a mensagem de
    // erros internos da aplicacao (sem code) e registrada, para diagnostico.
    const errorMessage = !errorCode && error instanceof Error ? error.message.slice(0, 300) : undefined;
    const errorStack = !errorCode && error instanceof Error ? error.stack?.split("\n").slice(0, 4).join(" | ") : undefined;
    req.log.error({ errorName, errorCode, errorMessage, errorStack }, "Falha transacional ao emitir prescrição");
    // Central de Erros: motivo real (so mensagens internas, nunca erro do Postgres).
    res.locals.erroRegistrado = true;
    registrarErroSistema({
      method: req.method, path: req.originalUrl, status: 500,
      message: errorMessage ?? `Erro ${errorName}${errorCode ? ` (código ${errorCode})` : ""} ao emitir prescrição`,
      code: errorCode ?? errorName, professionalId: req.collaborator?.professionalId ?? null,
    });
    res.status(500).json({
      error: "Não foi possível confirmar a gravação da prescrição. O rascunho foi preservado; confira o histórico antes de tentar novamente.",
    });
    return;
  }
  if (!transactionResult) {
    res.status(500).json({
      error: "A emissão não foi confirmada pelo banco. O rascunho foi preservado; confira o histórico antes de tentar novamente.",
    });
    return;
  }
  const { prescription, emittedRecipes, sncrAlerts } = transactionResult;

  // Reminders and alerts are attempted only after the clinical documents commit.
  if (!approval && signatureStatus === "signed") {
    try {
      const itensPrescricao = items.map(it => ({
        tipo: "formula" as const, nome: it.name,
        ativoPrincipal: it.ativos?.split("\n")[0]?.trim() ?? undefined,
        dose: it.dose ?? undefined, periodos: mapPeriodosTextoToCanonicos(it.periodo ?? ""),
      }));
      // Medicações validadas do cliente (PaxCare) acompanham a prescrição; falha não bloqueia.
      const extrasMedicacao = await itensLembreteDeMedicacoes(medicacoesPool, body.clientId, brtISODate()).catch((err: unknown) => {
        // Falha visível (não silenciosa): a prescrição segue, mas o time é avisado de que as medicações do cliente ficaram fora do lembrete.
        req.log.error(
          { evento: "lembrete_medicacoes_cliente_falhou", clientId: body.clientId, errorType: err instanceof Error ? err.constructor.name : typeof err },
          "Medicações do cliente não incluídas no lembrete da prescrição",
        );
        return [] as ItemLembretePrescricao[];
      });
      await sincronizarLembretePrescricao(body.clientId, mesclarItensSemDuplicar(itensPrescricao, extrasMedicacao));
    } catch (err) {
      req.log.warn({ err }, "Conteúdo do lembrete não preparado; emissão clínica continua sem envios");
    }
  }

  // Preserve internal regulatory warnings without notifying any external recipient.
  for (const alert of sncrAlerts) {
    try {
      await handleSncrAlert({
        ...alert, uf, prescriptionId: prescription.id, clientId: body.clientId,
        professionalName: body.professionalName ?? null,
      }, { notifyEmail: false });
    } catch (err) {
      req.log.warn({ err, prescriptionId: prescription.id }, "Falha ao registrar alerta regulatório interno");
    }
  }

  // 2.5) MOTOR ÚNICO — cópia visual assinada para o PACIENTE (best-effort).
  //      O M3 acima gera o PDF regulatório que vai para a farmácia.
  //      O motor único gera o PDF visual (modelo ativo do banco) que vai ao paciente.
  let pacientePdfMotorUnico: {
    fileName: string;
    driveUrl: string | null;
    emailSent: boolean;
    modeloUsado: string;
    tipoMotor: string;
  } | null = null;

  // A cópia alternativa foi suspensa: era outro documento, com modelo distinto.
  // As receitas persistidas acima são a fonte de verdade para consulta e entrega.

  // Entregas são ações separadas, confirmadas por destinatário.
  const pharmacyDispatches: Array<{
    pharmacyId: number;
    pharmacyName: string;
    recipeCount: number;
    sent: boolean;
    whatsappLink: string | null;
  }> = [];

  // Alertas SNCR são exibidos no retorno; não há cópia externa implícita.

  res.status(201).json({
    prescriptionId:      prescription.id,
    signatureStatus,
    certificateValidTo,
    warning: signatureStatus === "unsigned_expired"
      ? "GERADA SEM ASSINATURA DIGITAL. Não enviada; exige assinatura manual antes de uso clínico."
      : undefined,
    recipes:             emittedRecipes,
    sncrAlerts,
    pharmacyDispatches,
    // Cópia visual para o paciente gerada pelo motor único (null se falhou)
    pacientePdfMotorUnico,
  });
});

// PDF binário (fora do OpenAPI — acesso direto por link).
router.get("/recipes/secure/:token", requireCollaborator, async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  const token = typeof req.params.token === "string" ? req.params.token : "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    res.status(404).json({ error: "Documento indisponível." }); return;
  }
  const hash = protectedRecipeHash(token);
  const legacyHash = createHash("sha256").update(token, "utf8").digest("hex");
  const matches = await db.select().from(recipesTable).where(or(
    eq(recipesTable.qrTokenHash, hash), eq(recipesTable.qrTokenHash, legacyHash),
  )).limit(2);
  const recipe = matches.length === 1 ? matches[0] : undefined;
  if (!recipe || recipe.status !== "generated" || !recipe.pdfData || !recipe.qrPdfSha256 ||
      !recipe.qrExpiresAt || recipe.qrExpiresAt.getTime() <= Date.now()) {
    res.status(404).json({ error: "Documento indisponível." }); return;
  }
  try {
    const { pres, identity } = await authorizedPrescription(req, recipe.prescriptionId);
    if (pres.status !== "emitted" || pres.signatureStatus !== "signed" ||
        pres.professionalId !== identity.professional.id) {
      res.status(404).json({ error: "Documento indisponível." }); return;
    }
    const bytes = Buffer.from(recipe.pdfData, "base64");
    if (!bytes.length || createHash("sha256").update(bytes).digest("hex") !== recipe.qrPdfSha256) {
      res.status(404).json({ error: "Documento indisponível." }); return;
    }
    res.type("application/pdf").send(bytes);
  } catch (error) {
    if (error instanceof ClinicalIdentityError || error instanceof ClinicalAccessError) {
      res.status(404).json({ error: "Documento indisponível." }); return;
    }
    throw error;
  }
});

router.get("/recipes/:id/pdf", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: "id inválido" });
    return;
  }
  const [recipe] = await db.select().from(recipesTable).where(eq(recipesTable.id, id));
  if (!recipe || !recipe.pdfData) {
    res.status(404).json({ error: "Receita/PDF não encontrado" });
    return;
  }
  await authorizedPrescription(req, recipe.prescriptionId);
  const buf = Buffer.from(recipe.pdfData, "base64");
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${recipe.fileName ?? `receita-${id}.pdf`}"`);
  res.send(buf);
});

// GET /recipes/demo -> abre no navegador um RECEITUÁRIO de AMOSTRA (dados
// fictícios) para conferir o padrão visual (marca Instituto Pádua). Sem efeito
// colateral (não grava, não envia, não sobe ao Drive).
router.get("/recipes/demo", async (_req, res): Promise<void> => {
  const plans = planDesmembramento([
    {
      name: "Tirzepatida 5mg/mL",
      ativos: "Tirzepatida 5mg",
      posologia: "Aplicar 0,5mL por via subcutânea, 1x/semana",
      isControlled: true,
      anvisaType: "B1",
    },
    {
      name: "Coenzima Q10 100mg",
      ativos: "Ubiquinona 100mg",
      posologia: "1 cápsula ao dia, via oral, após o café da manhã",
      isControlled: false,
    },
  ]);
  const plan = plans[0];
  if (!plan) {
    res.status(500).json({ error: "Falha ao montar receituário de amostra" });
    return;
  }
  const pdfBytes = await generateRecipePdf(plan, {
    clientName: "Cliente de Demonstração",
    clientCpf: "000.000.000-00",
    professionalName: "Dr. Caio Padua",
    professionalCrm: "123456",
    professionalUf: "SP",
    cid: "E66.0",
    durationDays: "84",
    dateBR: dateBRfull(),
    pharmacyName: "Farmácia de Manipulação (amostra)",
    pharmacyType: "Manipulação",
    sncrNumber: null,
    sncrStatus: "ok",
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", 'inline; filename="amostra-receituario.pdf"');
  res.send(Buffer.from(pdfBytes));
});

// Formulas vindas do deposito transmutado (catalogo_itens categoria=formula +
// componentes em catalogo_formulas). Servidas no formato FormulaSeed que a tela
// de Prescricao consome, para juntar com as formulas curadas (estaticas). Assim
// futuras importacoes aparecem sozinhas, sem perder nenhuma formula existente.
router.get("/prescription-formulas", async (_req, res): Promise<void> => {
  const itens = await db
    .select()
    .from(catalogoItensTable)
    .where(eq(catalogoItensTable.categoria, "formula"))
    .orderBy(asc(catalogoItensTable.codigoPadcom));

  const componentes = await db.select().from(catalogoFormulasTable);
  const compByCodigo = new Map<string, typeof componentes>();
  for (const c of componentes) {
    const k = c.codigoPadcom ?? "";
    if (!k) continue;
    const arr = compByCodigo.get(k) ?? [];
    arr.push(c);
    compByCodigo.set(k, arr);
  }

  const formulas = itens
    .filter((it) => it.codigoPadcom && it.nome)
    .map((it) => {
      const codigo = it.codigoPadcom as string;
      let body = "";
      const composicao = (it.composicao ?? "").trim();
      if (composicao) {
        // "ZINCO 30 MG, MAGNESIO 150 MG" -> uma linha por ativo.
        body = composicao
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .join("\n");
      } else {
        // Sem composicao consolidada: monta a partir dos componentes SUBS.
        body = (compByCodigo.get(codigo) ?? [])
          .filter((c) => (c.identificador ?? "").toUpperCase().startsWith("SUBS"))
          .map((c) => (c.conteudo ?? "").trim())
          .filter(Boolean)
          .join("\n");
      }
      const posologia = (it.posologia ?? "").trim();
      if (posologia) body = body ? `${body}\n${posologia}` : posologia;
      return {
        id: codigo,
        cat: "ihe",
        name: it.nome as string,
        body,
        precoMedio: typeof it.preco === "number" ? it.preco : undefined,
      };
    });

  res.json(formulas);
});

router.use((error: unknown, _req: import("express").Request, res: import("express").Response,
  next: import("express").NextFunction) => {
  if (error instanceof ClinicalIdentityError) {
    res.status(error.status).json({ error: error.message }); return;
  }
  next(error);
});

export default router;
