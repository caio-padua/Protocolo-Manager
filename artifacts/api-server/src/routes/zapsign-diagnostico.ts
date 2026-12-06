import { Router } from "express";
import { requireCollaborator } from "./collaborator";
import { requirePlatformOwner } from "../middleware/tenantContext";
import { diagnosticoZapsign, reconciliarSomenteLeitura } from "../lib/assinatura/zapsign-diagnostico";

/** Painel de saude da ZapSign. Somente proprietario da plataforma; nenhum valor secreto sai daqui. */
const router = Router();
router.use("/assinaturas/zapsign", requireCollaborator, requirePlatformOwner);
router.get("/assinaturas/zapsign/diagnostico", async (req, res): Promise<void> => {
  try { res.json(await diagnosticoZapsign(req.query["verificar"] === "1")); }
  catch { req.log.error("[zapsign] falha no diagnostico"); res.status(503).json({ error: "diagnostico_indisponivel" }); }
});
router.post("/assinaturas/zapsign/reconciliar", async (req, res): Promise<void> => {
  try { res.json(await reconciliarSomenteLeitura()); }
  catch { req.log.error("[zapsign] falha na reconciliacao"); res.status(503).json({ error: "reconciliacao_indisponivel" }); }
});
export default router;
