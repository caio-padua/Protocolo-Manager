import express, { Router, type IRouter, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { sessionEmpresaId } from "../lib/exam-tenant";
import { ObjectStorageService } from "../lib/objectStorage";
import { planTooth } from "../lib/odonto/periodontal-measures";
import type { ToothMeasure } from "../lib/odonto/periodontal-measures";
import {
  arcadaDoCliente, ErroOdonto, lerArquivoExame, lerResultado3d, listarExames, listarResultados3d,
  registrarExame, registrarResultado3d, resumoConsumo,
  type ArmazenamentoOdonto, type Executor,
} from "../lib/odonto/odonto-servico";

// PAXMED Odonto. Sessao, empresa e autorizacao vem do Manager (tenantContext); nada de login proprio aqui.
// Rotas de leitura/escrita exigem sessao autenticada com empresa; outra empresa recebe 404.
export interface DepsOdonto { exec: Executor; armazenamento: ArmazenamentoOdonto }

function armazenamentoPadrao(): ArmazenamentoOdonto {
  const svc = new ObjectStorageService();
  return {
    gravar: async (caminho, bytes, tipo) => { await svc.savePrivateObject(caminho, bytes, tipo); },
    ler: (caminho) => svc.readPrivateObject(caminho),
  };
}

export function criarRotasOdonto(deps?: DepsOdonto): IRouter {
  const router: IRouter = Router();
  const exec: Executor = deps?.exec ?? ((q) => db.execute(q) as unknown as Promise<{ rows: any[] }>);
  let arm = deps?.armazenamento;
  const armazenamento = (): ArmazenamentoOdonto => (arm ??= armazenamentoPadrao());
  const bruto = express.raw({ type: "application/octet-stream", limit: "50mb" });

  const empresa = (req: Request, res: Response): number | null => {
    const id = sessionEmpresaId(req);
    if (id === null) res.status(401).json({ error: "Sessão obrigatória." });
    return id;
  };
  const inteiro = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : -1; };
  const falha = (res: Response, e: unknown): void => {
    if (e instanceof ErroOdonto) { res.status(e.status).json({ error: e.message }); return; }
    res.status(500).json({ error: "Falha interna no módulo odontológico." });
  };
  const texto = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const corpo = (req: Request): Buffer => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));

  router.get("/odonto/clientes/:clientId/exames", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ exames: await listarExames(exec, emp, inteiro(req.params.clientId)) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/exames", bruto, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const r = await registrarExame(exec, armazenamento(), emp, {
        clientId: inteiro(req.params.clientId), nomeArquivo: String(req.query.nome ?? ""),
        categoria: typeof req.query.categoria === "string" ? req.query.categoria : undefined,
        notas: typeof req.query.notas === "string" ? req.query.notas.slice(0, 2000) : "", bytes: corpo(req),
        criadoPor: req.collaborator?.professionalId ?? null,
        nomeOrigem: texto(req.query.nomeOrigem, 300), grupoImportacao: texto(req.query.grupo, 80),
        dataExame: texto(req.query.dataExame, 20), papel: texto(req.query.papel, 60),
      });
      res.status(r.duplicado ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/clientes/:clientId/arcada", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const cliente = inteiro(req.params.clientId);
      res.json(await arcadaDoCliente(exec, emp, cliente));
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/exames/:id/arquivo", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const r = await lerArquivoExame(exec, armazenamento(), emp, inteiro(req.params.id));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(r.nome)}`);
      res.send(r.bytes);
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/exames/:id/resultados-3d", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ resultados: await listarResultados3d(exec, emp, inteiro(req.params.id)) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/exames/:id/resultados-3d", bruto, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.status(201).json(await registrarResultado3d(exec, armazenamento(), emp, inteiro(req.params.id), String(req.query.tipo ?? ""), corpo(req))); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/resultados-3d/:id/arquivo", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      res.setHeader("Cache-Control", "no-store");
      res.send(await lerResultado3d(exec, armazenamento(), emp, inteiro(req.params.id)));
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/consumo", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ consumo: await resumoConsumo(exec, emp) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/planejamento/periodontal", express.json({ limit: "20kb" }), (req, res) => {
    if (empresa(req, res) === null) return;
    const m = req.body as Partial<ToothMeasure>;
    const campos: Array<keyof ToothMeasure> = ["probingMm", "boneSoundingMm", "crownLengthMm", "crownWidthMm", "targetLengthMm"];
    const ok = typeof m.tooth === "string" && campos.every((c) => typeof m[c] === "number" && Number.isFinite(m[c] as number) && (m[c] as number) >= 0 && (m[c] as number) <= 20);
    if (!ok) { res.status(400).json({ error: "Medidas incompletas ou fora de 0 a 20 mm." }); return; }
    res.json(planTooth(m as ToothMeasure));
  });
  return router;
}

export default criarRotasOdonto();
