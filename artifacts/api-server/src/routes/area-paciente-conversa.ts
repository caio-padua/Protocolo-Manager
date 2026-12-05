/**
 * Conversa interna do PaxCare. O usuário vem SEMPRE do token do portal (nunca do corpo ou da URL).
 * A clínica escolhida (empresaId) é só um PEDIDO: o servidor confere o vínculo ativo da conta antes de ler ou gravar.
 * Sem empresaId, vale a clínica de origem (compatível com a tela anterior).
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { verifyPortalToken, verifyPatientToken } from "../lib/portal-token";
import { abrirConversa, enviarDoCliente, listarClinicasDaConversa, ChatInvalido, VinculoBloqueado } from "../lib/paxcare-chat";

const router: IRouter = Router();
const bearer = (req: Request) => { const a = req.headers.authorization; return a?.startsWith("Bearer ") ? a.slice(7) : null; };
const nao = (res: Response) => res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." });
const MSG_BLOQUEIO: Record<string, string> = {
  vinculo_revogado: "Você revogou o vínculo com esta clínica. Para voltar a conversar, vincule-a novamente em PaxCare.",
  sem_vinculo: "Você não tem vínculo ativo com esta clínica.",
};
function empresaDe(v: unknown): number | null | "invalida" {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : "invalida";
}
function erro(req: Request, res: Response, e: unknown, acao: string): void {
  if (e instanceof VinculoBloqueado) { res.status(403).json({ error: MSG_BLOQUEIO[e.message] ?? "Sem acesso a esta clínica.", codigo: e.message }); return; }
  if (e instanceof ChatInvalido) {
    if (e.message === "cliente_nao_encontrado") { res.status(404).json({ error: "Cadastro não encontrado." }); return; }
    res.status(400).json({ error: e.message }); return;
  }
  req.log?.error?.({ err: String(e) }, `conversa paxcare: ${acao} falhou`);
  res.status(500).json({ error: "Não foi possível concluir agora. Tente de novo." });
}

router.get("/area-paciente/conversa/clinicas", async (req, res): Promise<void> => {
  const t = bearer(req); const id = t ? verifyPortalToken(t) : null; if (id === null) { nao(res); return; }
  try { res.setHeader("Cache-Control", "private, no-store"); res.json(await listarClinicasDaConversa(id)); }
  catch (e) { erro(req, res, e, "listar clínicas"); }
});

router.get("/area-paciente/conversa", async (req, res): Promise<void> => {
  const t = bearer(req); const id = t ? verifyPortalToken(t) : null; if (id === null) { nao(res); return; }
  const emp = empresaDe(req.query.empresaId); if (emp === "invalida") { res.status(400).json({ error: "clinica_invalida" }); return; }
  try { res.setHeader("Cache-Control", "private, no-store"); res.json(await abrirConversa(id, emp)); }
  catch (e) { erro(req, res, e, "abrir"); }
});

// Enviar exige o paciente de verdade: a prévia do administrador só lê.
router.post("/area-paciente/conversa", async (req, res): Promise<void> => {
  const t = bearer(req); const id = t ? verifyPatientToken(t) : null; if (id === null) { nao(res); return; }
  const b = req.body ?? {};
  const emp = empresaDe(b.empresaId); if (emp === "invalida") { res.status(400).json({ error: "clinica_invalida" }); return; }
  try {
    const r = await enviarDoCliente(id, {
      texto: typeof b.texto === "string" ? b.texto : undefined, acaoCodigo: typeof b.acaoCodigo === "string" ? b.acaoCodigo : undefined,
      empresaId: emp, chave: typeof b.chave === "string" ? b.chave : undefined,
    });
    res.status(r.duplicada ? 200 : 201).json(r);
  } catch (e) { erro(req, res, e, "enviar"); }
});

export default router;
