import { Router, type IRouter, type Request, type Response } from "express";
import { db, professionalsTable, sncrRangesTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { CreateSncrRangeBody } from "@workspace/api-zod";
import { getSncrQuota } from "../lib/sncr";
import { requireCollaborator } from "./collaborator.js";

const router: IRouter = Router();
router.use("/sncr", requireCollaborator);

function authenticatedProfessionalId(req: Request, res: Response): number | null {
  const professionalId = req.collaborator?.professionalId;
  if (!professionalId) {
    res.status(403).json({ error: "O profissional autenticado não possui cadastro vinculado." });
    return null;
  }
  return professionalId;
}

function formatRange(r: typeof sncrRangesTable.$inferSelect) {
  return {
    ...r,
    professionalId: r.professionalId ?? null,
    professionalName: r.professionalName ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

router.get("/sncr/ranges", async (req, res): Promise<void> => {
  const professionalId = authenticatedProfessionalId(req, res);
  if (!professionalId) return;
  const rows = await db.select().from(sncrRangesTable)
    .where(eq(sncrRangesTable.professionalId, professionalId))
    .orderBy(desc(sncrRangesTable.createdAt));
  res.json(rows.map(formatRange));
});

router.post("/sncr/ranges", async (req, res): Promise<void> => {
  const professionalId = authenticatedProfessionalId(req, res);
  if (!professionalId) return;
  const parsed = CreateSncrRangeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const data = parsed.data;
  const [professional] = await db.select({ name: professionalsTable.name })
    .from(professionalsTable)
    .where(eq(professionalsTable.id, professionalId))
    .limit(1);
  if (!professional) {
    res.status(403).json({ error: "Profissional autenticado não encontrado." });
    return;
  }
  const [row] = await db
    .insert(sncrRangesTable)
    .values({
      professionalId,
      professionalName: professional.name,
      uf: data.uf.toUpperCase(),
      controlledType: data.controlledType,
      startNumber: data.startNumber,
      endNumber: data.endNumber,
      nextNumber: data.nextNumber ?? data.startNumber,
      active: data.active ?? true,
    })
    .returning();
  res.status(201).json(formatRange(row));
});

router.get("/sncr/quota", async (req, res): Promise<void> => {
  const professionalId = authenticatedProfessionalId(req, res);
  if (!professionalId) return;
  const quotas = await getSncrQuota({ professionalId });
  res.json(quotas);
});

export default router;
