import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access.js";
import { ensureTransicaoTables } from "../lib/transicao-comercial.js";
import { montarEcossistema } from "../lib/ecossistema-pax.js";

/** Visão do ecossistema PAX: somente o titular. Somente leitura (contagens e configuração); nunca cria cobrança. */
const router: IRouter = Router();
async function exigeDono(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = Number(req.collaborator?.professionalId);
  if (!Number.isSafeInteger(id) || id <= 0 || !(await isPlatformOwner(id))) { res.status(403).json({ error: "Acesso restrito ao titular da plataforma." }); return; }
  next();
}
router.get("/ecossistema-pax", requireCollaborator, exigeDono, async (_req, res): Promise<void> => {
  try { await ensureTransicaoTables(); res.json(await montarEcossistema()); }
  catch (e) { console.error("[ecossistema-pax]", String(e)); res.status(500).json({ error: "Não foi possível montar o ecossistema." }); }
});
export default router;
