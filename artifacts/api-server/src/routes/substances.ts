import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { randomUUID } from "node:crypto";
import multer, { MulterError } from "multer";
import { eq } from "drizzle-orm";
import { db, substancesTable, substanceBlendComponentsTable } from "@workspace/db";
import {
  CreateSubstanceBody,
  UpdateSubstanceParams,
  UpdateSubstanceBody,
} from "@workspace/api-zod";
import { configuredDurationSeconds, durationSecondsFromMinutes, substanceDurationMinutes } from "../lib/substance-duration";
import { exigirTipoCompativelComVia, travarCatalogoClinico, ViaClinicaDivergente } from "../lib/catalogo-via-confirmada";
import { ObjectStorageService } from "../lib/objectStorage";
import {
  SUBSTANCE_CARD_IMAGE_MAX_BYTES,
  SubstanceCardImageError,
  extrairCaminhoRelativoImagemCard,
  prepararImagemCardSubstancia,
} from "../lib/substance-card-image";
import { requireCollaborator } from "./collaborator";

const router: IRouter = Router();

const cardImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: SUBSTANCE_CARD_IMAGE_MAX_BYTES, files: 1 },
});

function cardImageUploadMw(req: Request, res: Response, next: NextFunction): void {
  cardImageUpload.single("file")(req, res, (err: unknown) => {
    if (err instanceof MulterError) {
      const msg = err.code === "LIMIT_FILE_SIZE"
        ? "Imagem maior que 4 MB. Envie um arquivo menor."
        : "Envie uma imagem PNG ou JPEG válida.";
      res.status(400).json({ error: msg });
      return;
    }
    if (err) {
      res.status(400).json({ error: "Falha ao receber a imagem." });
      return;
    }
    next();
  });
}

// O catálogo é compartilhado: uma clínica não pode alterar o cadastro global
// das demais usando apenas o acesso de colaborador da própria clínica.
function requireCatalogOwner(req: Request, res: Response, next: NextFunction) {
  requireCollaborator(req, res, () => {
    if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
      res.status(401).json({ error: "Entre com seu acesso profissional." });
      return;
    }
    if (!req.tenantContext.isPlatformOwner) {
      res.status(403).json({ error: "A edição do catálogo compartilhado exige o proprietário da plataforma." });
      return;
    }
    next();
  });
}

function formatSubstance(s: typeof substancesTable.$inferSelect) {
  const { preciseDurationSeconds: _preciseDurationSeconds, ...rest } = s;
  return {
    ...rest,
    durationMinutes: substanceDurationMinutes(s),
    defaultDose: s.defaultDose ?? null,
    unit: s.unit ?? null,
    maxSessionsPerWeek: s.maxSessionsPerWeek ?? null,
    intervalDays: s.intervalDays ?? null,
    notes: s.notes ?? null,
    stockUnit: s.stockUnit ?? null,
    cardImageUrl: s.cardImageUrl ?? null,
    createdAt: s.createdAt.toISOString(),
  };
}

async function atualizarSubstancia(id: number, updates: Record<string, unknown>) {
  if (!("procedureType" in updates)) {
    return db.update(substancesTable).set(updates).where(eq(substancesTable.id, id)).returning();
  }
  return db.transaction(async tx => {
    await travarCatalogoClinico(tx);
    await exigirTipoCompativelComVia(tx, id, updates.procedureType);
    return tx.update(substancesTable).set(updates).where(eq(substancesTable.id, id)).returning();
  });
}

function serializeComponent(component: typeof substanceBlendComponentsTable.$inferSelect) {
  return {
    id: component.id,
    substanceId: component.substanceId,
    componentSubstanceId: component.componentSubstanceId ?? null,
    sortOrder: component.sortOrder,
    componentName: component.componentName,
    doseValue: component.doseValue ?? null,
    doseUnit: component.doseUnit ?? null,
    quantity: component.quantity ?? null,
    quantityUnit: component.quantityUnit ?? null,
    notes: component.notes ?? null,
  };
}

type ComponentForComparison = Pick<typeof substanceBlendComponentsTable.$inferInsert,
  "componentSubstanceId" | "sortOrder" | "componentName" | "doseValue" | "doseUnit" | "quantity" | "quantityUnit" | "notes">;

function sameReal(a: number | null | undefined, b: number | null | undefined) {
  if (a == null || b == null) return a == null && b == null;
  const left = Math.fround(a), right = Math.fround(b);
  return Number.isFinite(left) && Number.isFinite(right) && left === right;
}

function sameComponents(current: ComponentForComparison[], proposed: ComponentForComparison[]) {
  return current.length === proposed.length && current.every((a, index) => {
    const b = proposed[index];
    return a.sortOrder === b.sortOrder && a.componentName === b.componentName &&
      (a.componentSubstanceId ?? null) === (b.componentSubstanceId ?? null) &&
      sameReal(a.doseValue, b.doseValue) && (a.doseUnit ?? null) === (b.doseUnit ?? null) &&
      sameReal(a.quantity, b.quantity) && (a.quantityUnit ?? null) === (b.quantityUnit ?? null) &&
      (a.notes ?? null) === (b.notes ?? null);
  });
}

router.get("/substances", async (_req, res): Promise<void> => {
  const substances = await db.select().from(substancesTable);
  const components = await db.select().from(substanceBlendComponentsTable);
  const bySubstance = new Map<number, ReturnType<typeof serializeComponent>[]>();
  for (const component of components) {
    const current = bySubstance.get(component.substanceId) ?? [];
    current.push(serializeComponent(component));
    bySubstance.set(component.substanceId, current);
  }
  res.json(substances.map((substance) => ({
    ...formatSubstance(substance),
    components: (bySubstance.get(substance.id) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
    ),
  })));
});

router.get("/substances/:id/components", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const components = await db
    .select()
    .from(substanceBlendComponentsTable)
    .where(eq(substanceBlendComponentsTable.substanceId, id));
  res.json(components
    .map(serializeComponent)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id));
});

router.put("/substances/:id/components", requireCatalogOwner, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const [substance] = await db
    .select({ id: substancesTable.id })
    .from(substancesTable)
    .where(eq(substancesTable.id, id));
  if (!substance) {
    res.status(404).json({ error: "Substance not found" });
    return;
  }

  const rawComponents = Array.isArray(req.body?.components) ? req.body.components : null;
  if (!rawComponents) {
    res.status(400).json({ error: "components must be an array" });
    return;
  }
  try {
    const components = rawComponents.map((component: any, index: number) => {
      const componentName = String(component?.componentName ?? "").trim();
      if (!componentName) throw new Error(`Component ${index + 1} needs a name`);
      const numberOrNull = (value: unknown) => {
        if (value === null || value === undefined || value === "") return null;
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) throw new Error(`Invalid numeric value in component ${index + 1}`);
        return parsed;
      };
      return {
        substanceId: id,
        componentSubstanceId: numberOrNull(component?.componentSubstanceId),
        sortOrder: index + 1,
        componentName,
        doseValue: numberOrNull(component?.doseValue),
        doseUnit: component?.doseUnit ? String(component.doseUnit).trim() : null,
        quantity: numberOrNull(component?.quantity),
        quantityUnit: component?.quantityUnit ? String(component.quantityUnit).trim() : null,
        notes: component?.notes ? String(component.notes).trim() : null,
      };
    });
    const isBlend = typeof req.body?.isBlend === "boolean"
      ? req.body.isBlend
      : components.length > 0;

    await db.transaction(async (tx) => {
      // A trava antecede a leitura e a escrita; alterações concorrentes são
      // comparadas com o estado efetivamente confirmado pela outra transação.
      const [locked] = await tx.select({ id: substancesTable.id, isBlend: substancesTable.isBlend })
        .from(substancesTable).where(eq(substancesTable.id, id)).for("update");
      if (!locked) throw new Error("Substância não encontrada.");
      const previous = await tx.select().from(substanceBlendComponentsTable)
        .where(eq(substanceBlendComponentsTable.substanceId, id));
      previous.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      if (locked.isBlend !== isBlend) {
        await tx.update(substancesTable).set({ isBlend }).where(eq(substancesTable.id, id));
      }
      if (sameComponents(previous, components)) return;
      await tx.delete(substanceBlendComponentsTable)
        .where(eq(substanceBlendComponentsTable.substanceId, id));
      if (components.length > 0) {
        await tx.insert(substanceBlendComponentsTable).values(components);
      }
    });
  } catch (error: any) {
    // O banco já desfez toda a transação. Não repetir automaticamente uma
    // edição que pode ter sido substituída por outra pessoa.
    if (error?.code === "40P01" || error?.cause?.code === "40P01") {
      res.status(409).json({ error: "A composição foi alterada ao mesmo tempo. Recarregue o produto e confira antes de tentar novamente." });
      return;
    }
    res.status(400).json({ error: error?.message ?? "Could not save blend components" });
    return;
  }

  const saved = await db
    .select()
    .from(substanceBlendComponentsTable)
    .where(eq(substanceBlendComponentsTable.substanceId, id));
  res.json(saved.map(serializeComponent));
});

router.post("/substances", requireCatalogOwner, async (req, res): Promise<void> => {
  const parsed = CreateSubstanceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { durationMinutes, ...data } = parsed.data;
  let preciseDurationSeconds: number | null;
  try {
    preciseDurationSeconds = durationMinutes === undefined
      ? await configuredDurationSeconds(data.procedureType ?? "iv")
      : durationSecondsFromMinutes(durationMinutes);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Duração inválida." });
    return;
  }
  const [substance] = await db.insert(substancesTable).values({ ...data, preciseDurationSeconds }).returning();
  res.status(201).json(formatSubstance(substance));
});

router.put("/substances/:id", requireCatalogOwner, async (req, res): Promise<void> => {
  const params = UpdateSubstanceParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateSubstanceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { durationMinutes, ...data } = parsed.data;
  let preciseDurationSeconds: number | undefined;
  try {
    if (durationMinutes !== undefined) preciseDurationSeconds = durationSecondsFromMinutes(durationMinutes);
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Duração inválida." });
    return;
  }
  let substance: typeof substancesTable.$inferSelect | undefined;
  try {
    [substance] = await atualizarSubstancia(params.data.id,
      { ...data, ...(preciseDurationSeconds === undefined ? {} : { preciseDurationSeconds }) });
  } catch (error) {
    if (error instanceof ViaClinicaDivergente) { res.status(409).json({ error: error.message }); return; }
    throw error;
  }
  if (!substance) {
    res.status(404).json({ error: "Substance not found" });
    return;
  }

  res.json(formatSubstance(substance));
});

const PATCHABLE_FIELDS = [
  "name", "category", "color", "defaultDose", "unit", "maxSessionsPerWeek", "intervalDays",
  "notes", "stockQuantity", "stockUnit", "procedureType", "doctorParticipation", "durationMinutes", "description",
  "mainFunction", "perceivedEffects", "timeToEffect", "starRating", "bodySystemEffects",
  "longevityBenefit", "qualityOfLifeImpact", "sleepBenefit", "energyBenefit", "libidoBenefit",
  "physicalPerformance", "muscleStrength", "mentalClarity", "skinHairNails", "immuneSupport",
  "contraindications", "scientificEvidence", "categoryType",
  "categoryMeters", "pricePerUnit", "composicao", "posologia",
  "isBlend", "presentationQuantity", "presentationUnit", "ampouleVolumeMl", "disponivel",
] as const;

router.patch("/substances/:id", requireCatalogOwner, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const updates: Record<string, any> = {};
  for (const key of PATCHABLE_FIELDS) {
    if (key in req.body) updates[key] = req.body[key];
  }
  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No valid fields to update" });
    return;
  }
  if ("doctorParticipation" in updates && updates.doctorParticipation !== null &&
      typeof updates.doctorParticipation !== "boolean") {
    res.status(400).json({ error: "A participação médica deve ser sim, não ou não definida." });
    return;
  }
  if ("disponivel" in updates && updates.disponivel !== null && typeof updates.disponivel !== "boolean") {
    res.status(400).json({ error: "A situação da substância deve ser verdadeiro ou falso." });
    return;
  }
  if ("durationMinutes" in updates) {
    try {
      updates.preciseDurationSeconds = durationSecondsFromMinutes(updates.durationMinutes);
      delete updates.durationMinutes;
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Duração inválida." });
      return;
    }
  }

  let substance: typeof substancesTable.$inferSelect | undefined;
  try {
    [substance] = await atualizarSubstancia(id, updates);
  } catch (error) {
    if (error instanceof ViaClinicaDivergente) { res.status(409).json({ error: error.message }); return; }
    throw error;
  }
  if (!substance) {
    res.status(404).json({ error: "Substance not found" });
    return;
  }

  res.json(formatSubstance(substance));
});

router.post(
  "/substances/:id/card-image",
  requireCatalogOwner,
  cardImageUploadMw,
  async (req: Request, res: Response): Promise<void> => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Envie a imagem no campo 'file'." });
      return;
    }
    const [existing] = await db
      .select({ id: substancesTable.id, cardImageUrl: substancesTable.cardImageUrl })
      .from(substancesTable)
      .where(eq(substancesTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Substance not found" });
      return;
    }

    let prepared: ReturnType<typeof prepararImagemCardSubstancia>;
    try {
      prepared = prepararImagemCardSubstancia(file.buffer);
    } catch (error) {
      if (error instanceof SubstanceCardImageError) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.status(400).json({ error: "Não foi possível processar a imagem enviada." });
      return;
    }

    const oldRelativePath = extrairCaminhoRelativoImagemCard(existing.cardImageUrl);

    const relativePath = `uploads/substances/${id}-${randomUUID()}.${prepared.formato}`;
    const storage = new ObjectStorageService();
    await storage.saveUploadObject(relativePath, prepared.buffer, prepared.contentType);
    const cardImageUrl = `/api/storage/objects/${relativePath}`;

    const [updated] = await db
      .update(substancesTable)
      .set({ cardImageUrl })
      .where(eq(substancesTable.id, id))
      .returning();

    if (oldRelativePath && oldRelativePath !== relativePath) {
      await storage.deletePrivateObject(oldRelativePath).catch(() => undefined);
    }

    res.json(formatSubstance(updated));
  },
);

router.delete(
  "/substances/:id/card-image",
  requireCatalogOwner,
  async (req: Request, res: Response): Promise<void> => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid id" });
      return;
    }
    const [existing] = await db
      .select({ id: substancesTable.id, cardImageUrl: substancesTable.cardImageUrl })
      .from(substancesTable)
      .where(eq(substancesTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Substance not found" });
      return;
    }

    const oldRelativePath = extrairCaminhoRelativoImagemCard(existing.cardImageUrl);

    const [updated] = await db
      .update(substancesTable)
      .set({ cardImageUrl: null })
      .where(eq(substancesTable.id, id))
      .returning();

    if (oldRelativePath) {
      await new ObjectStorageService().deletePrivateObject(oldRelativePath).catch(() => undefined);
    }

    res.json(formatSubstance(updated));
  },
);

export default router;
