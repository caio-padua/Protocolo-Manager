import express, { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { verifyPatientToken } from "../lib/portal-token";
import { sessionEmpresaId } from "../lib/exam-tenant";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { ErroOdonto, exigirCliente, type ArmazenamentoOdonto, type Executor } from "../lib/odonto/odonto-servico";
import { definirLiberacaoLab, lerArquivoParaLaboratorio, listarLiberadosAoLaboratorio, listarParaLiberar, type Quem } from "../lib/odonto/liberacao-laboratorio";
import { ErroProtetico, exigirModulo } from "../lib/protetico/servico";

// Liberar arquivo odontológico ao laboratório: cliente (PaxCare) e clínica decidem; o laboratório só lê o que está liberado AGORA.
export function criarRotasLiberacaoLab(deps?: { exec: Executor; armazenamento?: ArmazenamentoOdonto }): IRouter {
  const router: IRouter = Router();
  const exec: Executor = deps?.exec ?? ((q) => db.execute(q) as unknown as Promise<{ rows: any[] }>);
  let arm = deps?.armazenamento;
  const armazenamento = (): ArmazenamentoOdonto => (arm ??= armazenamentoPadrao());
  const json = express.json({ limit: "2kb" });
  const falha = (res: Response, e: unknown): void => {
    if (e instanceof ErroOdonto || e instanceof ErroProtetico) { res.status(e.status).json({ error: e.message }); return; }
    console.error("[LiberacaoLab]", (e as Error).message); res.status(500).json({ error: "Falha ao tratar a liberação ao laboratório." });
  };

  const cliente = async (req: Request, res: Response): Promise<Quem | null> => {
    const h = req.headers.authorization;
    const id = h?.startsWith("Bearer ") ? verifyPatientToken(h.slice(7).trim()) : null;
    if (id === null) { res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." }); return null; }
    const c = (await exec(sql`SELECT id, status FROM clients WHERE id = ${id} LIMIT 1`)).rows[0];
    if (!c || c.status !== "active") { res.status(404).json({ error: "Cadastro não encontrado." }); return null; }
    return { tipo: "cliente", clientId: Number(c.id) };
  };
  const clinica = async (req: Request, res: Response): Promise<Quem | null> => {
    const emp = sessionEmpresaId(req);
    if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return null; }
    const id = Number(req.params.clientId);
    if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: "Cliente inválido." }); return null; }
    await exigirCliente(exec, emp, id); // outra clínica recebe 404
    return { tipo: "clinica", clientId: id, empresaId: emp };
  };

  const listar = (quem: typeof cliente) => async (req: Request, res: Response) => {
    try { const q = await quem(req, res); if (!q) return; res.setHeader("Cache-Control", "private, no-store"); res.json(await listarParaLiberar(exec, q)); } catch (e) { falha(res, e); }
  };
  const definir = (quem: typeof cliente) => async (req: Request, res: Response) => {
    try {
      const q = await quem(req, res); if (!q) return;
      const b = req.body as { laboratorioEmpresaId?: unknown; liberado?: unknown };
      if (typeof b?.liberado !== "boolean") { res.status(400).json({ error: "Informe liberado: verdadeiro ou falso." }); return; }
      const r = await definirLiberacaoLab(exec, q, Number(req.params.exameId), Number(b.laboratorioEmpresaId), b.liberado);
      res.json({ ok: true, ...r, ...(await listarParaLiberar(exec, q)) });
    } catch (e) { falha(res, e); }
  };
  router.get("/client-portal/cofre/odonto/liberacao-laboratorio", listar(cliente));
  router.put("/client-portal/cofre/odonto/liberacao-laboratorio/:exameId", json, definir(cliente));
  router.get("/clients/:clientId/cofre-exames/odonto/liberacao-laboratorio", listar(clinica));
  router.put("/clients/:clientId/cofre-exames/odonto/liberacao-laboratorio/:exameId", json, definir(clinica));

  // Laboratório (sessão da empresa-laboratório; precisa do módulo base contratado)
  const laboratorio = async (req: Request, res: Response): Promise<number | null> => {
    const emp = sessionEmpresaId(req);
    if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return null; }
    await exigirModulo(exec, emp, String(req.tenantContext?.perfilPlataforma ?? ""), "base");
    return emp;
  };
  router.get("/protetico/arquivos-liberados", async (req, res) => {
    try { const emp = await laboratorio(req, res); if (emp === null) return; res.setHeader("Cache-Control", "private, no-store"); res.json({ arquivos: await listarLiberadosAoLaboratorio(exec, emp) }); } catch (e) { falha(res, e); }
  });
  router.get("/protetico/arquivos-liberados/:exameId/arquivo", async (req, res) => {
    try {
      const emp = await laboratorio(req, res); if (emp === null) return;
      const r = await lerArquivoParaLaboratorio(exec, armazenamento(), emp, Number(req.params.exameId));
      res.setHeader("Cache-Control", "no-store").setHeader("Content-Type", "application/octet-stream").setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(r.nome)}`);
      res.send(r.bytes);
    } catch (e) { falha(res, e); }
  });
  return router;
}
export default criarRotasLiberacaoLab();
