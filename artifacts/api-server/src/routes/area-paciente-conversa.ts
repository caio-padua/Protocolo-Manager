/** Conversa interna do PaxCare. O cliente vem SEMPRE do token do portal (nunca do corpo ou da URL). */
import { Router, type IRouter, type Request, type Response } from "express";
import { verifyPortalToken } from "../lib/portal-token";
import { abrirConversa, enviarDoCliente, ChatInvalido } from "../lib/paxcare-chat";

const router: IRouter = Router();
const clienteDoToken = (req: Request): number | null => {
  const a = req.headers.authorization;
  return a?.startsWith("Bearer ") ? verifyPortalToken(a.slice(7)) : null;
};
const nao = (res: Response) => res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." });

router.get("/area-paciente/conversa", async (req, res): Promise<void> => {
  const id = clienteDoToken(req); if (id === null) { nao(res); return; }
  try { res.json(await abrirConversa(id)); }
  catch (e) {
    if (e instanceof ChatInvalido) { res.status(404).json({ error: "Cadastro não encontrado." }); return; }
    req.log?.error?.({ err: String(e) }, "conversa paxcare: abrir falhou");
    res.status(500).json({ error: "Não foi possível abrir a conversa agora." });
  }
});

router.post("/area-paciente/conversa", async (req, res): Promise<void> => {
  const id = clienteDoToken(req); if (id === null) { nao(res); return; }
  const b = req.body ?? {};
  try {
    res.status(201).json(await enviarDoCliente(id, {
      texto: typeof b.texto === "string" ? b.texto : undefined, acaoCodigo: typeof b.acaoCodigo === "string" ? b.acaoCodigo : undefined,
    }));
  } catch (e) {
    if (e instanceof ChatInvalido) { res.status(400).json({ error: e.message }); return; }
    req.log?.error?.({ err: String(e) }, "conversa paxcare: enviar falhou");
    res.status(500).json({ error: "Não foi possível enviar agora. Tente de novo." });
  }
});

export default router;
