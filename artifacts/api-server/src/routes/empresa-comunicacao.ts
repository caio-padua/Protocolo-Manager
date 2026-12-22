/**
 * Aba "Comunicação" do cadastro da empresa: canais oficiais (WhatsApp Meta, WhatsApp API, Telegram, Instagram, Telefone).
 * Dono da plataforma age em qualquer empresa; colaborador só na(s) própria(s). Não envia mensagem nem devolve segredo.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access";
import { empresaIdsDoProfissional } from "../lib/professional-empresas";
import { ErroCanal, ehCanal } from "../lib/empresa-comunicacao-regras";
import { lerComunicacao, salvarCanal, empresasEditaveis } from "../lib/empresa-comunicacao";

const router: IRouter = Router();

function responderErro(res: Response, e: unknown): void {
  if (e instanceof ErroCanal) { res.status(e.http).json({ error: e.message, codigo: e.codigo }); return; }
  res.status(500).json({ error: "Falha interna ao ler a comunicação da empresa." });
}

async function autorizar(req: Request, res: Response): Promise<{ empresaId: number; por: string } | null> {
  const empresaId = Number(req.params["id"]);
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) { res.status(400).json({ error: "Empresa inválida." }); return null; }
  const p = Number(req.collaborator?.professionalId);
  const dono = await isPlatformOwner(p);
  if (!dono && !(await empresaIdsDoProfissional(p)).has(empresaId)) {
    res.status(403).json({ error: "Você não pode ver ou alterar a comunicação desta empresa.", codigo: "empresa_nao_permitida" });
    return null;
  }
  return { empresaId, por: `colab:${p}` };
}

// Empresas que o usuário pode editar na tela do menu (dono da plataforma: todas as clínicas ativas; demais: só as vinculadas).
router.get("/empresa-comunicacao/minhas-empresas", requireCollaborator, (req, res): void => {
  res.setHeader("Cache-Control", "private, no-store");
  void (async () => {
    const p = Number(req.collaborator?.professionalId);
    res.json({ empresas: await empresasEditaveis(p, await isPlatformOwner(p)) });
  })().catch((e) => responderErro(res, e));
});

router.get("/empresas/:id/comunicacao", requireCollaborator, (req, res): void => {
  res.setHeader("Cache-Control", "private, no-store");
  void (async () => {
    const o = await autorizar(req, res); if (!o) return;
    res.json(await lerComunicacao(o.empresaId));
  })().catch((e) => responderErro(res, e));
});

router.put("/empresas/:id/comunicacao/:canal", requireCollaborator, (req, res): void => {
  res.setHeader("Cache-Control", "private, no-store");
  void (async () => {
    const o = await autorizar(req, res); if (!o) return;
    const canal = req.params["canal"];
    if (!ehCanal(canal)) { res.status(400).json({ error: "Canal desconhecido.", codigo: "canal" }); return; }
    res.json(await salvarCanal(o.empresaId, canal, req.body ?? {}, o.por));
  })().catch((e) => responderErro(res, e));
});

export default router;
