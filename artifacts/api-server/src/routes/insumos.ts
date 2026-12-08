import { Router, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { acesso } from "./fornecedores";
import { ErroInsumo, alternarAtivoInsumo, garantirEsquemaInsumos, listarInsumos, matrizInsumos, popularCatalogoInsumos, salvarInsumo } from "../lib/insumos";

/** Catálogo de insumos (materiais que não são substâncias) e sua matriz de cotação. Somente proprietário. */
const router = Router();
const guarda = [requireCollaborator, acesso];
const idDe = (v: unknown): number | null => (typeof v === "string" && /^[1-9]\d{0,8}$/.test(v) ? Number(v) : null);
function falha(res: Response, e: unknown): void {
  if (e instanceof ErroInsumo) { res.status(e.status).json({ error: e.message }); return; }
  throw e;
}

router.get("/insumos", ...guarda, async (req: Request, res: Response) => {
  await garantirEsquemaInsumos(pool); res.json({ insumos: await listarInsumos(pool, req.tenantContext.empresaId) });
});
router.get("/insumos/matriz", ...guarda, async (req: Request, res: Response) => {
  await garantirEsquemaInsumos(pool); res.json(await matrizInsumos(pool, req.tenantContext.empresaId));
});
router.post("/insumos/popular-catalogo", ...guarda, async (req: Request, res: Response) => {
  try { res.json(await popularCatalogoInsumos(pool, req.tenantContext.empresaId)); } catch (e) { falha(res, e); }
});
router.post("/insumos", ...guarda, async (req: Request, res: Response) => {
  try { await garantirEsquemaInsumos(pool); res.status(201).json({ id: await salvarInsumo(pool, req.tenantContext.empresaId, null, null, req.body ?? {}) }); } catch (e) { falha(res, e); }
});
router.put("/insumos/:id", ...guarda, async (req: Request, res: Response) => {
  const id = idDe(req.params.id); const { versao, ...resto } = req.body ?? {};
  if (!id || typeof versao !== "number") { res.status(400).json({ error: "Identificador ou versão inválidos." }); return; }
  try { res.json({ id: await salvarInsumo(pool, req.tenantContext.empresaId, id, versao, resto) }); } catch (e) { falha(res, e); }
});
router.patch("/insumos/:id/ativo", ...guarda, async (req: Request, res: Response) => {
  const id = idDe(req.params.id);
  if (!id || typeof req.body?.ativo !== "boolean") { res.status(400).json({ error: "Dados inválidos." }); return; }
  if (!(await alternarAtivoInsumo(pool, req.tenantContext.empresaId, id, req.body.ativo))) { res.status(404).json({ error: "Insumo não encontrado." }); return; }
  res.json({ ok: true });
});

export default router;
