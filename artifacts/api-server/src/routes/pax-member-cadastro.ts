/**
 * PAX MEMBER — cadastro progressivo e autorização por campo (PM-MED-01, só DEV).
 *  - titular autenticado (token real do PAXCARE): /area-paciente/pax-member/cadastro-progressivo/*
 *  - PAX Med (colaborador de clínica, sessão resolvida no servidor): /collaborator/pax-member/med/clientes/:clientId/medidas
 *  - homologação (fora de produção; 3 perfis sintéticos): /pax-member/homologacao/*
 * Nenhuma rota envia mensagem, cobra ou chama provedor.
 */
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { verifyPatientToken, createPortalToken } from "../lib/portal-token";
import { requireCollaborator } from "./collaborator.js";
import { requireMessageClinic } from "../middleware/messageClinic.js";
import { empresaIdsDoProfissional } from "../lib/professional-empresas";
import * as PM from "../lib/pax-member/cadastro-progressivo";
import * as IO from "../lib/pax-member/interop";
import * as HM from "../lib/pax-member/homologacao-pm";

const router: IRouter = Router();
const BASE = "/area-paciente/pax-member/cadastro-progressivo";

function exigePaciente(req: Request, res: Response, next: NextFunction): void {
  const a = req.headers.authorization;
  const id = a && a.startsWith("Bearer ") ? verifyPatientToken(a.slice(7)) : null;
  if (id === null) { res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." }); return; }
  (req as Request & { cliId?: number }).cliId = id; next();
}
const cid = (req: Request) => (req as Request & { cliId?: number }).cliId!;
const envolve = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response): void => {
  res.setHeader("Cache-Control", "private, no-store");
  void fn(req, res).catch((e) => {
    if (e instanceof PM.ErroPM) { res.status(e.http).json({ error: e.message, codigo: e.codigo }); return; }
    req.log?.error?.({ err: String(e) }, "pax-member cadastro progressivo");
    res.status(500).json({ error: "Falha interna no cadastro progressivo." });
  });
};
const idParam = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const corpo = (req: Request) => (req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {});

router.get(BASE, exigePaciente, envolve(async (req, res) => { res.json(await PM.revisao(cid(req))); }));
router.get(`${BASE}/catalogos`, exigePaciente, envolve(async (_req, res) => { res.json(await PM.catalogos()); }));

router.post(`${BASE}/contatos`, exigePaciente, envolve(async (req, res) => { res.status(201).json(await PM.adicionarContato(cid(req), corpo(req))); }));
router.patch(`${BASE}/contatos/:id`, exigePaciente, envolve(async (req, res) => {
  const id = idParam(req.params["id"]); if (!id) throw new PM.ErroPM(400, "contato", "Contato inválido.");
  res.json(await PM.editarContato(cid(req), id, corpo(req)));
}));
router.delete(`${BASE}/contatos/:id`, exigePaciente, envolve(async (req, res) => {
  const id = idParam(req.params["id"]); if (!id) throw new PM.ErroPM(400, "contato", "Contato inválido.");
  const vv = req.query["versao"] === undefined ? undefined : Number(req.query["versao"]); if (vv !== undefined && !Number.isInteger(vv)) throw new PM.ErroPM(400, "versao", "Versão inválida.");
  await PM.removerContato(cid(req), id, vv); res.json({ ok: true });
}));

router.put(`${BASE}/preferencias-atendimento`, exigePaciente, envolve(async (req, res) => { res.json(await PM.salvarPreferenciasAtendimento(cid(req), corpo(req))); }));

router.put(`${BASE}/rascunho/:secao`, exigePaciente, envolve(async (req, res) => { await PM.salvarRascunho(cid(req), String(req.params["secao"]), req.body); res.json({ ok: true }); }));
router.delete(`${BASE}/rascunho/:secao`, exigePaciente, envolve(async (req, res) => { await PM.descartarRascunho(cid(req), String(req.params["secao"])); res.json({ ok: true }); }));

router.post(`${BASE}/medidas`, exigePaciente, envolve(async (req, res) => { res.status(201).json(await PM.registrarMedida(cid(req), corpo(req))); }));

router.get(`${BASE}/autorizacoes`, exigePaciente, envolve(async (req, res) => { res.json({ autorizacoes: await PM.listarAutorizacoes(cid(req)), vinculos: await PM.vinculosDoTitular(cid(req)) }); }));
router.post(`${BASE}/autorizacoes`, exigePaciente, envolve(async (req, res) => {
  const b = corpo(req);
  res.status(201).json(await PM.conceder(cid(req), {
    empresaId: Number(b["empresaId"]), finalidade: String(b["finalidade"] ?? ""), campos: Array.isArray(b["campos"]) ? (b["campos"] as unknown[]).map(String) : [],
    recusados: Array.isArray(b["recusados"]) ? (b["recusados"] as unknown[]).map(String) : [],
    versoesDados: b["versoesDados"] && typeof b["versoesDados"] === "object" && !Array.isArray(b["versoesDados"])
      ? Object.fromEntries(Object.entries(b["versoesDados"] as Record<string, unknown>).filter(([, v]) => typeof v === "number")) as Record<string, number> : {},
    validadeDias: Number(b["validadeDias"]), versaoVinculo: Number(b["versaoVinculo"]), chaveIdem: String(b["chaveIdem"] ?? ""),
  }));
}));
router.delete(`${BASE}/autorizacoes/:id`, exigePaciente, envolve(async (req, res) => {
  const id = idParam(req.params["id"]); if (!id) throw new PM.ErroPM(400, "autorizacao", "Autorização inválida.");
  res.json(await PM.revogarAutorizacao(cid(req), id));
}));

// ------------------------------------------------------------ interoperabilidade (contratos de dados mínimos; consumidor simulado)
router.get(`${BASE}/interop`, exigePaciente, envolve(async (req, res) => { res.json({ destinos: await IO.listarInterop(cid(req)) }); }));
router.put(`${BASE}/interop/:destino`, exigePaciente, envolve(async (req, res) => { res.json(await IO.definirEscolha(cid(req), String(req.params["destino"]), corpo(req)["ativo"], { versaoContrato: corpo(req)["versaoContrato"], finalidade: corpo(req)["finalidade"] })); }));
router.get(`${BASE}/interop/:destino/simulacao`, exigePaciente, envolve(async (req, res) => {
  const payload = await IO.montarPayload(cid(req), String(req.params["destino"]));
  res.json({ simulado: true, enviado: false, payload, consumidor: IO.consumidorSimulado(String(req.params["destino"]) as IO.Destino, payload) });
}));

// ------------------------------------------------------------ PAX Med: leitura somente do que foi consentido
router.get("/collaborator/pax-member/med/clientes/:clientId/medidas", requireCollaborator, requireMessageClinic, envolve(async (req, res) => {
  const clientId = idParam(req.params["clientId"]); if (!clientId) throw new PM.ErroPM(400, "cliente", "Cliente inválido.");
  const profissionalId = Number(req.collaborator?.professionalId);
  const empresaId = Number(req.messageEmpresaId);
  const emp = await empresaIdsDoProfissional(profissionalId);
  res.json(await PM.lerMedidasConsentidas({ empresaId, profissionalId, empresasDoProfissional: emp }, clientId, String(req.query["finalidade"] ?? "med_acompanhamento_corporal")));
}));

// ------------------------------------------------------------ homologação (nunca em produção)
// Falha FECHADO: sem PM_HOMOLOGACAO_ATIVA=1 explícito, em ambiente development/test, tudo aqui responde 404.
function soDev(_req: Request, res: Response, next: NextFunction): void {
  if (!HM.homologacaoAutorizada()) { res.status(404).json({ error: "Não encontrado." }); return; }
  next();
}
router.get("/pax-member/homologacao/perfis", soDev, envolve(async (_req, res) => { res.json(await HM.perfis()); }));
router.post("/pax-member/homologacao/entrar", soDev, envolve(async (req, res) => {
  const p = await HM.perfilPorChave(String(corpo(req)["perfil"] ?? ""));
  if (!p) throw new PM.ErroPM(404, "perfil", "Perfil sintético inexistente.");
  res.json({ token: createPortalToken(p.clientId), perfil: p.chave, nome: p.nome });
}));
router.post("/pax-member/homologacao/reiniciar", soDev, envolve(async (_req, res) => { res.json(await HM.reiniciar()); }));
router.get("/pax-member/homologacao/profissional/leitura", soDev, envolve(async (req, res) => {
  const p = await HM.perfilPorChave(String(req.query["perfil"] ?? ""));
  if (!p) throw new PM.ErroPM(404, "perfil", "Perfil sintético inexistente.");
  const s = await HM.sessaoProfissional(String(req.query["clinica"] ?? ""));
  if (!s) throw new PM.ErroPM(404, "clinica", "Clínica sintética inexistente.");
  res.json({ clinica: s.nome, ...(await PM.lerMedidasConsentidas(s.sessao, p.clientId, String(req.query["finalidade"] ?? "med_acompanhamento_corporal"))) });
}));

export default router;
