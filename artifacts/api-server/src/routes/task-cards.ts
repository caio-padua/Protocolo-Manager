import { Router, type IRouter } from "express";
import { and, eq, exists } from "drizzle-orm";
import { db, taskCardsTable, clientsTable } from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";

const router: IRouter = Router();
router.use("/task-cards", requireCollaborator);

router.get("/task-cards", async (req, res): Promise<void> => {
  const { assignedRole, status, type, clientId } = req.query as Record<string, string>;

  let rows = await db
    .select({ card: taskCardsTable, clientName: clientsTable.name })
    .from(taskCardsTable)
    .innerJoin(clientsTable, eq(clientsTable.id, taskCardsTable.clientId))
    .where(eq(clientsTable.empresaId, req.tenantContext.empresaId));

  if (assignedRole) rows = rows.filter(({ card }) => card.assignedRole === assignedRole);
  if (status) rows = rows.filter(({ card }) => card.status === status);
  if (type) rows = rows.filter(({ card }) => card.type === type);
  if (clientId) rows = rows.filter(({ card }) => card.clientId === parseInt(clientId));

  rows.sort((a, b) => {
    const priorityOrder: Record<string, number> = { urgent: 0, high: 1, normal: 2 };
    return (priorityOrder[a.card.priority] ?? 2) - (priorityOrder[b.card.priority] ?? 2);
  });

  const results = rows.map(({ card, clientName }) => ({
    ...card,
    clientName,
    createdAt: card.createdAt.toISOString(),
    completedAt: card.completedAt?.toISOString() ?? null,
  }));

  res.json(results);
});

router.put("/task-cards/:id", async (req, res): Promise<void> => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const { status } = req.body;

  const updateData: any = {};
  if (status) updateData.status = status;
  if (status === "done") {
    updateData.completedAt = new Date();
    if (req.collaborator?.professionalId) {
      updateData.completedBy = req.collaborator.professionalId;
    }
  }

  const clientInTenant = db
    .select({ id: clientsTable.id })
    .from(clientsTable)
    .where(and(
      eq(clientsTable.id, taskCardsTable.clientId),
      eq(clientsTable.empresaId, req.tenantContext.empresaId),
    ));
  const [card] = await db.update(taskCardsTable)
    .set(updateData)
    .where(and(eq(taskCardsTable.id, id), exists(clientInTenant)))
    .returning();
  if (!card) { res.status(404).json({ error: "Card not found" }); return; }

  res.json({ ...card, createdAt: card.createdAt.toISOString(), completedAt: card.completedAt?.toISOString() ?? null });
});

router.get("/task-cards/summary", async (req, res): Promise<void> => {
  const rows = await db
    .select({ card: taskCardsTable })
    .from(taskCardsTable)
    .innerJoin(clientsTable, eq(clientsTable.id, taskCardsTable.clientId))
    .where(eq(clientsTable.empresaId, req.tenantContext.empresaId));
  const cards = rows.map(({ card }) => card);
  const pending = cards.filter(c => c.status === "pending");

  const byRole: Record<string, number> = {};
  for (const c of pending) {
    byRole[c.assignedRole] = (byRole[c.assignedRole] ?? 0) + 1;
  }

  const urgent = pending.filter(c => c.priority === "urgent").length;
  const high = pending.filter(c => c.priority === "high").length;

  res.json({ total: pending.length, urgent, high, byRole });
});

export default router;
