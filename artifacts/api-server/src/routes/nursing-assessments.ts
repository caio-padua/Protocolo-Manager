import { Router, type IRouter } from "express";
import { eq, and, exists } from "drizzle-orm";
import {
  db,
  nursingAssessmentsTable,
  sessionsTable,
  clientsTable,
  professionalsTable,
  taskCardsTable,
} from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";
import { resolveEmpresaId } from "../middleware/tenantContext.js";

const router: IRouter = Router();
router.use("/nursing-assessments", requireCollaborator);

function assessmentBelongsToTenant(empresaId: number) {
  return exists(
    db
      .select({ id: clientsTable.id })
      .from(clientsTable)
      .where(and(
        eq(clientsTable.id, nursingAssessmentsTable.clientId),
        eq(clientsTable.empresaId, empresaId),
      )),
  );
}

router.get("/nursing-assessments", async (req, res): Promise<void> => {
  const empresaId = resolveEmpresaId(req);
  const { sessionId, clientId, protocolId } = req.query as Record<string, string>;

  const filters = [assessmentBelongsToTenant(empresaId)];
  if (sessionId) filters.push(eq(nursingAssessmentsTable.sessionId, parseInt(sessionId)));
  if (clientId) filters.push(eq(nursingAssessmentsTable.clientId, parseInt(clientId)));
  if (protocolId) filters.push(eq(nursingAssessmentsTable.protocolId, parseInt(protocolId)));
  const assessments = await db
    .select()
    .from(nursingAssessmentsTable)
    .where(and(...filters));

  const results = await Promise.all(assessments.map(async (a) => {
    const [prof] = await db.select().from(professionalsTable).where(eq(professionalsTable.id, a.professionalId));
    return {
      ...a,
      professionalName: prof?.name ?? null,
      createdAt: a.createdAt.toISOString(),
    };
  }));

  res.json(results);
});

router.get("/nursing-assessments/:id", async (req, res): Promise<void> => {
  const empresaId = resolveEmpresaId(req);
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [assessment] = await db.select().from(nursingAssessmentsTable).where(and(
    eq(nursingAssessmentsTable.id, id),
    assessmentBelongsToTenant(empresaId),
  ));
  if (!assessment) { res.status(404).json({ error: "Not found" }); return; }

  const [prof] = await db.select().from(professionalsTable).where(eq(professionalsTable.id, assessment.professionalId));
  res.json({ ...assessment, professionalName: prof?.name ?? null, createdAt: assessment.createdAt.toISOString() });
});

router.post("/nursing-assessments", async (req, res): Promise<void> => {
  const {
    sessionId, clientId, protocolId,
    weeklyQuestion, alertColor, observation, adherenceLevel,
    tolerance, symptoms, needsTeamContact, startTime, endTime,
    weight, height, bodyFatPercent, fatMass, muscleMass,
    skinfolds, circumferences,
  } = req.body;
  const empresaId = resolveEmpresaId(req);
  const professionalId = req.collaborator?.professionalId;

  if (!sessionId || !clientId || !protocolId || !weeklyQuestion) {
    res.status(400).json({ error: "Campos obrigatórios: sessionId, clientId, protocolId, weeklyQuestion" });
    return;
  }
  if (!professionalId) {
    res.status(403).json({ error: "O profissional autenticado não pode registrar esta avaliação." });
    return;
  }

  const [session] = await db
    .select({ id: sessionsTable.id })
    .from(sessionsTable)
    .innerJoin(clientsTable, eq(clientsTable.id, sessionsTable.clientId))
    .where(and(
      eq(sessionsTable.id, sessionId),
      eq(sessionsTable.clientId, clientId),
      eq(sessionsTable.protocolId, protocolId),
      eq(clientsTable.empresaId, empresaId),
    ))
    .limit(1);
  if (!session) { res.status(404).json({ error: "Sessão não encontrada" }); return; }

  const existing = await db.select().from(nursingAssessmentsTable)
    .where(and(
      eq(nursingAssessmentsTable.sessionId, sessionId),
      assessmentBelongsToTenant(empresaId),
    ));
  if (existing.length > 0) {
    res.status(409).json({ error: "Avaliação de enfermagem já registrada para esta sessão" });
    return;
  }

  const [assessment] = await db.insert(nursingAssessmentsTable).values({
    sessionId,
    clientId,
    protocolId,
    professionalId,
    weeklyQuestion,
    alertColor: alertColor ?? "green",
    observation: observation ?? null,
    adherenceLevel: adherenceLevel ?? "alta",
    tolerance: tolerance ?? "excelente",
    symptoms: symptoms ?? null,
    needsTeamContact: needsTeamContact ?? false,
    startTime: startTime ?? null,
    endTime: endTime ?? null,
    weight: weight ?? null,
    height: height ?? null,
    bodyFatPercent: bodyFatPercent ?? null,
    fatMass: fatMass ?? null,
    muscleMass: muscleMass ?? null,
    skinfolds: skinfolds ?? null,
    circumferences: circumferences ?? null,
  }).returning();

  const color = alertColor ?? "green";
  const [client] = await db.select().from(clientsTable).where(and(
    eq(clientsTable.id, clientId),
    eq(clientsTable.empresaId, empresaId),
  ));
  const clientName = client?.name ?? "Cliente";

  if (color === "yellow") {
    await db.insert(taskCardsTable).values({
      type: "followup",
      assignedRole: "enfermeira_02",
      clientId,
      protocolId,
      sessionId,
      priority: "high",
      status: "pending",
      title: `ATENÇÃO — ${clientName}`,
      description: `Alerta amarelo na sessão. Observação da enfermeira: ${observation ?? weeklyQuestion}. Entrar em contato em até 36h.`,
    });
  }

  if (color === "red") {
    await db.insert(taskCardsTable).values([
      {
        type: "alert",
        assignedRole: "enfermeira_02",
        clientId,
        protocolId,
        sessionId,
        priority: "urgent",
        status: "pending",
        title: `ALERTA VERMELHO — ${clientName}`,
        description: `Alerta vermelho na sessão. Observação: ${observation ?? weeklyQuestion}. Contato imediato necessário.`,
      },
      {
        type: "alert",
        assignedRole: "medico_02",
        clientId,
        protocolId,
        sessionId,
        priority: "urgent",
        status: "pending",
        title: `ALERTA VERMELHO — ${clientName}`,
        description: `Alerta vermelho na sessão. Observação: ${observation ?? weeklyQuestion}. Avaliação médica necessária.`,
      },
    ]);
  }

  res.status(201).json({
    ...assessment,
    createdAt: assessment.createdAt.toISOString(),
    cardsGenerated: color === "green" ? 0 : color === "yellow" ? 1 : 2,
  });
});

router.get("/nursing-assessments/by-session/:sessionId", async (req, res): Promise<void> => {
  const empresaId = resolveEmpresaId(req);
  const sessionId = parseInt(req.params.sessionId);
  if (isNaN(sessionId)) { res.status(400).json({ error: "Invalid sessionId" }); return; }

  const [assessment] = await db.select().from(nursingAssessmentsTable)
    .where(and(
      eq(nursingAssessmentsTable.sessionId, sessionId),
      assessmentBelongsToTenant(empresaId),
    ));

  if (!assessment) { res.json(null); return; }

  const [prof] = await db.select().from(professionalsTable).where(eq(professionalsTable.id, assessment.professionalId));
  res.json({ ...assessment, professionalName: prof?.name ?? null, createdAt: assessment.createdAt.toISOString() });
});

export default router;
