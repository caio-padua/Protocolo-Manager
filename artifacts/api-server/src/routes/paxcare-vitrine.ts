import { Router, type IRouter, type RequestHandler } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";
import { verifyPatientToken } from "../lib/portal-token";

/**
 * PAXCARE vitrine de formulas prontas (MODO DE TESTE).
 * Le as formulas ja usadas em prescricoes do sistema, sem substancia controlada.
 * Nao cobra, nao assina, nao envia: serve para o Dr. Caio ver a tela e orquestrar o resto.
 */
const router: IRouter = Router();

// Entra o cliente do PaxCare (token do paciente) ou o colaborador.
const pacienteOuColaborador: RequestHandler = (req, res, next) => {
  const a = req.headers.authorization;
  if (a && a.startsWith("Bearer ") && verifyPatientToken(a.slice(7)) !== null) { next(); return; }
  requireCollaborator(req, res, next);
};

router.get("/paxcare/vitrine/formulas", pacienteOuColaborador, async (_req, res): Promise<void> => {
  const r = await db.execute(sql`
    SELECT MIN(id) AS id, name, MAX(ativos) AS ativos, MAX(posologia) AS posologia,
           MAX(via) AS via, MAX(category) AS categoria, COUNT(*)::int AS usos
      FROM prescription_items
     WHERE name IS NOT NULL AND btrim(name) <> '' AND is_controlled = false
     GROUP BY name
     ORDER BY usos DESC, name ASC
     LIMIT 200`);
  res.json({ modoTeste: true, formulas: r.rows });
});

export default router;
