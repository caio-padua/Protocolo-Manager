import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access.js";
import { brtISODate } from "../lib/brt";
import { distribuirPlanos, montarGovernanca } from "../lib/transicao-governanca.js";
import { centavosValidos, ensureTransicaoTables, mesValido, montarTransicao, somaMes } from "../lib/transicao-comercial.js";

/** Transição comercial: SOMENTE o titular. Configuração interna; nunca cria cobrança, link, contrato ou toca em paciente. */
const router: IRouter = Router();

async function exigeDono(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = Number(req.collaborator?.professionalId);
  if (!Number.isSafeInteger(id) || id <= 0 || !(await isPlatformOwner(id))) { res.status(403).json({ error: "Acesso restrito ao titular da plataforma." }); return; }
  next();
}
const por = (req: Request) => `profissional:${req.collaborator?.professionalId}`;
const centavos = z.number().refine(centavosValidos, "valor em centavos inválido");

router.get("/paxcare/transicao-comercial", requireCollaborator, exigeDono, async (_req, res): Promise<void> => {
  try {
    await ensureTransicaoTables();
    res.json(await montarTransicao(somaMes(brtISODate().slice(0, 7), 1))); // a projeção começa no próximo mês
  } catch (e) {
    res.status(500).json({ error: "Não foi possível montar a visão de transição comercial." });
    console.error("[transicao-comercial]", String(e));
  }
});

router.put("/paxcare/transicao-comercial/padroes", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const b = z.object({ licencaCentavos: centavos, mensalidadeCentavos: centavos }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe licença e mensalidade em centavos válidos." }); return; }
  await ensureTransicaoTables();
  await db.execute(sql`INSERT INTO transicao_comercial_padroes (id, licenca_centavos, mensalidade_centavos, atualizado_por)
    VALUES (1, ${b.data.licencaCentavos}, ${b.data.mensalidadeCentavos}, ${por(req)})
    ON CONFLICT (id) DO UPDATE SET licenca_centavos = EXCLUDED.licenca_centavos, mensalidade_centavos = EXCLUDED.mensalidade_centavos,
      atualizado_por = EXCLUDED.atualizado_por, atualizado_em = NOW()`);
  await db.execute(sql`INSERT INTO transicao_comercial_hist (empresa_id, depois, por) VALUES (NULL, ${JSON.stringify(b.data)}::jsonb, ${por(req)})`);
  res.json({ ok: true });
});

router.put("/paxcare/transicao-comercial/empresas/:id", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const b = z.object({
    categoria: z.string().trim().max(160).optional().nullable(),
    planoCodigo: z.string().trim().min(1).max(60),
    licencaCentavos: centavos, mensalidadeCentavos: centavos,
    inicioMes: z.string().refine(mesValido, "mês inválido"),
    modulos: z.array(z.string().trim().min(1).max(80)).max(60).default([]),
    celulas: z.array(z.string().trim().min(1).max(80)).max(60).default([]),
    observacao: z.string().trim().max(400).optional().nullable(),
  }).safeParse(req.body);
  if (!Number.isSafeInteger(id) || id <= 0 || !b.success) { res.status(400).json({ error: "Dados inválidos." }); return; }
  await ensureTransicaoTables();
  const emp = (await db.execute(sql`SELECT id FROM empresas WHERE id = ${id} AND COALESCE(ativa, TRUE) AND status = 'ATIVO'`)).rows;
  if (!emp.length) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  const d = b.data;
  const antes = (await db.execute(sql`SELECT * FROM transicao_comercial_empresa WHERE empresa_id = ${id}`)).rows[0] ?? null;
  await db.execute(sql`INSERT INTO transicao_comercial_empresa
      (empresa_id, categoria_rotulo, plano_codigo, licenca_centavos, mensalidade_centavos, inicio_mes, modulos, celulas, observacao, atualizado_por)
    VALUES (${id}, ${d.categoria || null}, ${d.planoCodigo}, ${d.licencaCentavos}, ${d.mensalidadeCentavos}, ${d.inicioMes},
      ${JSON.stringify(d.modulos)}::jsonb, ${JSON.stringify(d.celulas)}::jsonb, ${d.observacao || null}, ${por(req)})
    ON CONFLICT (empresa_id) DO UPDATE SET categoria_rotulo = EXCLUDED.categoria_rotulo, plano_codigo = EXCLUDED.plano_codigo,
      licenca_centavos = EXCLUDED.licenca_centavos, mensalidade_centavos = EXCLUDED.mensalidade_centavos, inicio_mes = EXCLUDED.inicio_mes,
      modulos = EXCLUDED.modulos, celulas = EXCLUDED.celulas, observacao = EXCLUDED.observacao,
      atualizado_por = EXCLUDED.atualizado_por, atualizado_em = NOW()`);
  await db.execute(sql`INSERT INTO transicao_comercial_hist (empresa_id, antes, depois, por)
    VALUES (${id}, ${antes ? JSON.stringify(antes) : null}::jsonb, ${JSON.stringify(d)}::jsonb, ${por(req)})`);
  res.json({ ok: true });
});

router.get("/paxcare/transicao-comercial/governanca", requireCollaborator, exigeDono, async (_req, res): Promise<void> => {
  try {
    await ensureTransicaoTables();
    res.json(await montarGovernanca(brtISODate().slice(0, 7)));
  } catch (e) {
    res.status(500).json({ error: "Não foi possível montar a governança comercial." });
    console.error("[transicao-governanca]", String(e));
  }
});

/** Atribui plano às empresas ainda sem configuração. Nunca sobrescreve edição; não cria cobrança, link, contrato nem recebimento. */
router.post("/paxcare/transicao-comercial/distribuir", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  try {
    res.json(await distribuirPlanos(por(req)));
  } catch (e) {
    res.status(500).json({ error: "Não foi possível distribuir os planos." });
    console.error("[transicao-distribuir]", String(e));
  }
});

export default router;
