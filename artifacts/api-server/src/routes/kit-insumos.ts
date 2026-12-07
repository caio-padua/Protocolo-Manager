import { Router, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { acesso } from "./fornecedores";
import { ErroKit, aplicarPadraoEmTodas, gravarKitProcedimento, gravarKitSubstancia, lerKitProcedimento, lerKitSubstancia } from "../lib/kit-insumos";

/** Kit de insumos por substância e por procedimento. Somente proprietário (mesma guarda do catálogo de insumos). */
const router = Router();
const guarda = [requireCollaborator, acesso];
const idDe = (v: unknown): number | null => (typeof v === "string" && /^[1-9]\d{0,8}$/.test(v) ? Number(v) : null);
function falha(res: Response, e: unknown): void {
  if (e instanceof ErroKit) { res.status(e.status).json({ error: e.message }); return; }
  throw e;
}
const emp = (req: Request) => req.tenantContext.empresaId;

router.get("/kit-insumos/substancias/:id", ...guarda, async (req: Request, res: Response) => {
  const id = idDe(req.params.id); if (!id) { res.status(400).json({ error: "Identificador inválido." }); return; }
  try { res.json(await lerKitSubstancia(pool, emp(req), id)); } catch (e) { falha(res, e); }
});
router.put("/kit-insumos/substancias/:id", ...guarda, async (req: Request, res: Response) => {
  const id = idDe(req.params.id); if (!id) { res.status(400).json({ error: "Identificador inválido." }); return; }
  try { res.json(await gravarKitSubstancia(pool, emp(req), id, req.body ?? {})); } catch (e) { falha(res, e); }
});
router.get("/kit-insumos/procedimentos/:id", ...guarda, async (req: Request, res: Response) => {
  const id = idDe(req.params.id); if (!id) { res.status(400).json({ error: "Identificador inválido." }); return; }
  try { res.json(await lerKitProcedimento(pool, emp(req), id)); } catch (e) { falha(res, e); }
});
router.put("/kit-insumos/procedimentos/:id", ...guarda, async (req: Request, res: Response) => {
  const id = idDe(req.params.id); if (!id) { res.status(400).json({ error: "Identificador inválido." }); return; }
  try { res.json(await gravarKitProcedimento(pool, emp(req), id, req.body ?? {})); } catch (e) { falha(res, e); }
});
router.post("/kit-insumos/aplicar-padrao", ...guarda, async (req: Request, res: Response) => {
  try { res.json(await aplicarPadraoEmTodas(pool, emp(req))); } catch (e) { falha(res, e); }
});

export default router;
