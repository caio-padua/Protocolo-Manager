import { Router, type IRouter, type Request, type Response } from "express";
import { sessionEmpresaId } from "../lib/exam-tenant";
import * as S from "../lib/odonto-4d/servico";
import * as R from "../lib/odonto-4d/resultados";

// PAX Odonto 4D — Cara e Coroa (HOMOLOGAÇÃO, dados sintéticos). Exige sessão do Manager.
// O cabeçalho x-odonto4d-papel só escolhe a visão DENTRO do caso demonstrativo; não concede nada em contas reais.
const router: IRouter = Router();
const papelDe = (req: Request): S.Papel => {
  const p = String(req.headers["x-odonto4d-papel"] ?? "dentista") as S.Papel;
  if (!S.PAPEIS.includes(p)) throw new S.ErroDemo(400, "Papel de demonstração inválido.");
  return p;
};
const rota = (fn: (emp: number, papel: S.Papel, req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  const emp = sessionEmpresaId(req);
  if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  try { res.json(await fn(emp, papelDe(req), req, res)); }
  catch (e) {
    if (e instanceof S.ErroDemo) { res.status(e.status).json({ error: e.message }); return; }
    const st = (e as { status?: number }).status;
    if (st === 502) { res.status(502).json({ error: (e as Error).message }); return; }
    req.log?.error({ err: String(e) }, "odonto4d");
    res.status(500).json({ error: "Falha interna no caso demonstrativo." });
  }
};
router.get("/odonto4d/demo/estado", rota((e, p) => S.estado(e, p)));
router.post("/odonto4d/demo/restaurar", rota(async (e, p) => { if (p !== "gestor" && p !== "dentista") throw new S.ErroDemo(403, "Sem permissão."); await S.restaurar(e); return S.estado(e, p); }));
router.post("/odonto4d/demo/relato", rota((e, p, r) => S.relatar(e, p, r.body)));
router.post("/odonto4d/demo/confirmar", rota((e, p, r) => S.confirmar(e, p, r.body)));
router.post("/odonto4d/demo/projetar", rota((e, p, r) => S.projetar(e, p, r.body)));
router.post("/odonto4d/demo/editar", rota((e, p, r) => S.editarPeca(e, p, r.body)));
router.post("/odonto4d/demo/aprovar", rota((e, p, r) => S.aprovar(e, p, r.body)));
router.get("/odonto4d/demo/conferir", rota((e, p) => S.conferir(e, p)));
router.post("/odonto4d/demo/ordem/enviar", rota((e, p, r) => S.enviarOrdem(e, p, r.body?.lab)));
router.get("/odonto4d/demo/cotacao", rota((e, p) => S.cotar(e, p)));
router.post("/odonto4d/demo/plano/assinar", rota((e, p, r) => S.assinarPlano(e, p, String(r.body?.nivel))));
router.post("/odonto4d/demo/plano/renovar", rota((e, p, r) => S.renovarPlano(e, p, String(r.body?.competencia))));
router.post("/odonto4d/demo/plano/cancelar", rota((e, p) => S.cancelarPlano(e, p)));
router.post("/odonto4d/demo/estornar", rota((e, p, r) => S.estornar(e, p, String(r.body?.chave), String(r.body?.motivo ?? ""))));
router.post("/odonto4d/demo/resultado", rota((e, p, r) => R.registrarResultado(e, p, r.body ?? {})));
router.get("/odonto4d/demo/resultados", rota((e, p) => R.resumoResultados(e, p)));
router.post("/odonto4d/demo/refacao", rota((e, p, r) => R.refazer(e, p, r.body ?? {})));
router.post("/odonto4d/demo/ordem/audio", rota((e, p, r) => S.anotarAudio(e, p, r.body)));
router.post("/odonto4d/demo/ordem/anotar", rota((e, p, r) => S.anotar(e, p, r.body)));
router.post("/odonto4d/demo/ordem/devolver", rota((e, p) => S.devolver(e, p)));
router.post("/odonto4d/demo/ordem/decidir", rota((e, p, r) => S.decidirAjuste(e, p, r.body)));
router.post("/odonto4d/demo/ordem/revogar", rota((e, p) => S.revogarAcesso(e, p)));
router.get("/odonto4d/demo/pacote", rota((e, p) => S.pacote(e, p).then(({ stl, glb, ...r }) => r)));
router.get("/odonto4d/demo/pacote/:fdi.glb", async (req, res) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  try { const pk = await S.pacote(emp, papelDe(req)); const g = pk.glb[Number(req.params.fdi)]; if (!g) { res.status(404).json({ error: "Peça inexistente." }); return; }
    res.setHeader("Content-Type", "model/gltf-binary"); res.setHeader("Content-Disposition", `attachment; filename="lente_${req.params.fdi}.glb"`); res.send(g);
  } catch (e) { if (e instanceof S.ErroDemo) { res.status(e.status).json({ error: e.message }); return; } res.status(500).json({ error: "Falha interna." }); }
});
router.get("/odonto4d/demo/pacote/:fdi.stl", async (req, res) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  try { const pk = await S.pacote(emp, papelDe(req)); const s = pk.stl[Number(req.params.fdi)]; if (!s) { res.status(404).json({ error: "Peça inexistente." }); return; }
    res.setHeader("Content-Type", "model/stl"); res.setHeader("Content-Disposition", `attachment; filename="lente_${req.params.fdi}.stl"`); res.send(s);
  } catch (e) { if (e instanceof S.ErroDemo) { res.status(e.status).json({ error: e.message }); return; } res.status(500).json({ error: "Falha interna." }); }
});
export default router;
