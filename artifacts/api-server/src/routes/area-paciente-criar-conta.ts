import { Router, type IRouter, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { MENSAGEM_CONTA_RECEBIDA, criarContaPublica, validarCriarConta } from "../lib/criar-conta.js";

// POST /api/area-paciente/criar-conta — pública. Resposta de sucesso é IDÊNTICA para conta criada, CPF já
// existente e robô (campo-isca preenchido): nunca revela se um CPF está cadastrado.
// Tentativa com erro de digitação (400) não gasta o limite: pessoa real errando campos não pode ficar bloqueada.
export function montarRouterCriarConta(opts: { porIp?: number; global?: number } = {}): IRouter {
  const router: IRouter = Router();
  const msg = { error: "Muitas tentativas de criar conta. Aguarde e tente novamente mais tarde." };
  const porIp = rateLimit({ windowMs: 60 * 60_000, limit: opts.porIp ?? 5, skipFailedRequests: true, standardHeaders: "draft-7", legacyHeaders: false, message: msg });
  const global = rateLimit({ windowMs: 60 * 60_000, limit: opts.global ?? 200, keyGenerator: () => "global", skipFailedRequests: true, standardHeaders: "draft-7", legacyHeaders: false, message: msg, validate: false });

  router.post("/area-paciente/criar-conta", porIp, global, async (req: Request, res: Response): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    const corpo = req.body as Record<string, unknown> | undefined;
    const r = validarCriarConta(corpo);
    if (!r.ok) { res.status(400).json({ error: r.erro }); return; }
    // Campo-isca: invisível para pessoas; se vier preenchido, finge sucesso sem gravar.
    if (typeof corpo?.["website"] === "string" && corpo["website"].trim() !== "") { res.json({ ok: true, mensagem: MENSAGEM_CONTA_RECEBIDA }); return; }
    try {
      const ip = req.ip ?? null;
      const dispositivo = String(req.headers["user-agent"] ?? "").slice(0, 300) || null;
      const out = await criarContaPublica(r.v, { ip, dispositivo });
      req.log?.info({ criada: out.criada }, "criar-conta processado");
      res.json({ ok: true, mensagem: MENSAGEM_CONTA_RECEBIDA });
    } catch (err) {
      req.log?.error({ err: String(err) }, "criar-conta falhou");
      res.status(500).json({ error: "Não foi possível criar a conta agora. Tente novamente." });
    }
  });
  return router;
}

export default montarRouterCriarConta();
