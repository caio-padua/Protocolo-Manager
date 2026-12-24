/** Mapa PAX (PM-MED-02): leitura da fonte canônica, restrita ao titular da plataforma. Somente leitura; nada é gravado. */
import { Router, type IRouter } from "express";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access";
import { MAPA_PAX } from "../lib/pax-mapa/fonte";

const router: IRouter = Router();
router.get("/ceo/pax-mapa", requireCollaborator, (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  void isPlatformOwner(Number(req.collaborator?.professionalId))
    .then((ok) => { if (!ok) { res.status(403).json({ error: "Somente o titular da plataforma vê o Mapa PAX." }); return; } res.json(MAPA_PAX); })
    .catch(() => res.status(500).json({ error: "Falha ao ler o Mapa PAX." }));
});
export default router;
