import { Router, type IRouter } from "express";
import { requireCollaborator } from "./collaborator.js";
import { requirePlatformOwner } from "../middleware/tenantContext.js";
import { equipePorClinica } from "../lib/equipe-por-clinica.js";

const router: IRouter = Router();

/**
 * Painel do dono da plataforma: colaboradores por clínica, somente leitura.
 * A autorização é decidida aqui, no servidor (sessão do dono da plataforma);
 * o seletor da tela e o parâmetro `clinicaId` só escolhem o que mostrar, nunca concedem acesso.
 */
router.get("/professionals/equipe-por-clinica", requireCollaborator, requirePlatformOwner, async (req, res): Promise<void> => {
  const bruto = req.query.clinicaId;
  let clinicaId: number | null = null;
  if (bruto !== undefined && bruto !== "") {
    const n = Number(Array.isArray(bruto) ? bruto[0] : bruto);
    if (!Number.isSafeInteger(n) || n <= 0) { res.status(400).json({ error: "clinicaId inválido." }); return; }
    clinicaId = n;
  }
  try {
    res.json(await equipePorClinica(clinicaId));
  } catch (erro) {
    req.log?.error({ err: erro }, "equipe-por-clinica falhou");
    res.status(500).json({ error: "Não foi possível carregar a equipe por clínica." });
  }
});

export default router;
