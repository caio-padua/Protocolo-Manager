import { Router, type IRouter, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { sessionEmpresaId } from "../lib/exam-tenant";
import type { Executor } from "../lib/odonto/odonto-servico";
import { ErroProtetico, avancarEtapa, casoValido, entradaEstoque, iniciarForno, mudarStatusEquipamento, panorama, registrarCaso, rotuloValido, trocarRotulo } from "../lib/protetico/servico";

// Pax Protético (Coroa). Empresa SEMPRE da sessão. Dono da plataforma pode LER outra empresa (?empresaId=, prévia do CEO); nunca gravar nela.
export function criarRotasProtetico(deps?: { exec: Executor }): IRouter {
  const router: IRouter = Router();
  const exec: Executor = deps?.exec ?? ((q) => db.execute(q) as unknown as Promise<{ rows: any[] }>);
  const sessao = (req: Request, res: Response): number | null => {
    const id = sessionEmpresaId(req);
    if (id === null) res.status(401).json({ error: "Sessão obrigatória." });
    return id;
  };
  const falha = (res: Response, e: unknown): void => {
    if (e instanceof ErroProtetico) { res.status(e.status).json({ error: e.message }); return; }
    res.status(500).json({ error: "Falha interna no módulo do laboratório." });
  };
  const inteiro = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : -1; };
  // Gravação só na empresa da sessão; se o dono pediu outra empresa, recusa.
  const gravavel = (req: Request, res: Response, propria: number): boolean => {
    const pedida = req.query.empresaId === undefined ? propria : inteiro(req.query.empresaId);
    if (pedida !== propria) { res.status(403).json({ error: "Gravação só na própria empresa." }); return false; }
    return true;
  };

  router.get("/protetico/panorama", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    try {
      let alvo = propria;
      if (req.query.empresaId !== undefined && req.tenantContext.isPlatformOwner) {
        const n = inteiro(req.query.empresaId);
        if (n < 0) { res.status(400).json({ error: "empresaId inválido." }); return; }
        alvo = n;
      }
      res.json(await panorama(exec, alvo));
    } catch (e) { falha(res, e); }
  });

  router.post("/protetico/casos/:id/avancar", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Caso inválido." }); return; }
    try { res.json(await avancarEtapa(exec, propria, id)); } catch (e) { falha(res, e); }
  });

  router.post("/protetico/casos", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    try { res.status(201).json(await registrarCaso(exec, propria, casoValido((req.body ?? {}) as Record<string, unknown>))); } catch (e) { falha(res, e); }
  });

  router.put("/protetico/equipamentos/:id", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Equipamento inválido." }); return; }
    const b = (req.body ?? {}) as Record<string, unknown>;
    try { res.json(await mudarStatusEquipamento(exec, propria, id, b.status, b.casoId)); } catch (e) { falha(res, e); }
  });

  router.post("/protetico/estoque/:id/entrada", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Item inválido." }); return; }
    try { res.json(await entradaEstoque(exec, propria, id, (req.body ?? {}).quantidade)); } catch (e) { falha(res, e); }
  });

  router.post("/protetico/forno/:id/iniciar", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Lote inválido." }); return; }
    try { res.json(await iniciarForno(exec, propria, id)); } catch (e) { falha(res, e); }
  });

  router.put("/protetico/rotulos/:chave", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    try { res.json(await trocarRotulo(exec, propria, String(req.params.chave), rotuloValido((req.body ?? {}).valor))); } catch (e) { falha(res, e); }
  });

  return router;
}

export default criarRotasProtetico();
