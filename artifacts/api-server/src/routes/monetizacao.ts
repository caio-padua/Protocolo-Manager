import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access.js";
import { brtISODate } from "../lib/brt";
import { centavosOk, ensureMonetizacaoTables, mesOk, METAS, montarAportes, montarMonetizacao, semearAportes, semearPadroes } from "../lib/monetizacao.js";

/** Monetização e Retorno: SOMENTE o titular. Configuração e leitura calculada; nunca cria cobrança, link, contrato nem pagamento. */
const router: IRouter = Router();

async function exigeDono(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = Number(req.collaborator?.professionalId);
  if (!Number.isSafeInteger(id) || id <= 0 || !(await isPlatformOwner(id))) { res.status(403).json({ error: "Acesso restrito ao titular da plataforma." }); return; }
  next();
}
const por = (req: Request) => `profissional:${req.collaborator?.professionalId}`;
const centavos = z.number().refine(centavosOk, "valor em centavos inválido");
const rows = (r: unknown) => ((r as { rows?: Record<string, unknown>[] }).rows ?? []);

router.get("/monetizacao", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  try {
    await semearPadroes(por(req));
    res.json(await montarMonetizacao(brtISODate().slice(0, 7)));
  } catch (e) {
    res.status(500).json({ error: "Não foi possível montar a tela de monetização." });
    console.error("[monetizacao]", String(e));
  }
});

router.put("/monetizacao/licencas/:codigo", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const b = z.object({ valorCentavos: centavos }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Valor inválido." }); return; }
  await ensureMonetizacaoTables();
  const antes = rows(await db.execute(sql`SELECT * FROM monetizacao_licencas WHERE codigo = ${req.params.codigo}`))[0];
  if (!antes) { res.status(404).json({ error: "Licença não encontrada." }); return; }
  await db.execute(sql`UPDATE monetizacao_licencas SET valor_centavos = ${b.data.valorCentavos} WHERE codigo = ${req.params.codigo}`);
  await db.execute(sql`INSERT INTO monetizacao_hist (tipo, referencia, antes, depois, por) VALUES ('licenca', ${req.params.codigo}, ${JSON.stringify(antes)}::jsonb, ${JSON.stringify(b.data)}::jsonb, ${por(req)})`);
  res.json({ ok: true });
});

router.put("/monetizacao/metas/:codigo", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const codigo = String(req.params.codigo);
  const b = z.object({ qtd: z.number().int().min(0).max(1000), planoCodigo: z.string().min(1).max(60), licencaCodigo: z.string().min(1).max(60) }).safeParse(req.body);
  if (!(METAS as readonly string[]).includes(codigo) || !b.success) { res.status(400).json({ error: "Dados inválidos." }); return; }
  await ensureMonetizacaoTables();
  const pl = rows(await db.execute(sql`SELECT 1 FROM cat_planos WHERE codigo = ${b.data.planoCodigo}`));
  const li = rows(await db.execute(sql`SELECT 1 FROM monetizacao_licencas WHERE codigo = ${b.data.licencaCodigo}`));
  if (!pl.length || !li.length) { res.status(400).json({ error: "Plano ou licença inexistente." }); return; }
  const antes = rows(await db.execute(sql`SELECT * FROM monetizacao_metas WHERE codigo = ${codigo}`))[0] ?? null;
  await db.execute(sql`INSERT INTO monetizacao_metas (codigo, qtd, plano_codigo, licenca_codigo, atualizado_por) VALUES (${codigo}, ${b.data.qtd}, ${b.data.planoCodigo}, ${b.data.licencaCodigo}, ${por(req)})
    ON CONFLICT (codigo) DO UPDATE SET qtd = EXCLUDED.qtd, plano_codigo = EXCLUDED.plano_codigo, licenca_codigo = EXCLUDED.licenca_codigo, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = NOW()`);
  await db.execute(sql`INSERT INTO monetizacao_hist (tipo, referencia, antes, depois, por) VALUES ('meta', ${codigo}, ${antes ? JSON.stringify(antes) : null}::jsonb, ${JSON.stringify(b.data)}::jsonb, ${por(req)})`);
  res.json({ ok: true });
});

/** Coloca ou ajusta uma empresa na base ativa. Nunca apaga (Regra de Ouro). */
router.put("/monetizacao/base/:empresaId", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const id = Number(req.params.empresaId);
  const b = z.object({ planoCodigo: z.string().min(1).max(60), licencaCodigo: z.string().min(1).max(60), licencaCentavos: centavos, mensalidadeCentavos: centavos, inicioMes: z.string().refine(mesOk) }).safeParse(req.body);
  if (!Number.isSafeInteger(id) || id <= 0 || !b.success) { res.status(400).json({ error: "Dados inválidos." }); return; }
  await ensureMonetizacaoTables();
  if (!rows(await db.execute(sql`SELECT 1 FROM empresas WHERE id = ${id} AND status = 'ATIVO'`)).length) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  if (!rows(await db.execute(sql`SELECT 1 FROM cat_planos WHERE codigo = ${b.data.planoCodigo}`)).length || !rows(await db.execute(sql`SELECT 1 FROM monetizacao_licencas WHERE codigo = ${b.data.licencaCodigo}`)).length) {
    res.status(400).json({ error: "Plano ou licença inexistente." }); return;
  }
  const antes = rows(await db.execute(sql`SELECT * FROM monetizacao_base WHERE empresa_id = ${id}`))[0] ?? null;
  await db.execute(sql`INSERT INTO monetizacao_base (empresa_id, plano_codigo, licenca_codigo, licenca_centavos, mensalidade_centavos, inicio_mes, atualizado_por)
    VALUES (${id}, ${b.data.planoCodigo}, ${b.data.licencaCodigo}, ${b.data.licencaCentavos}, ${b.data.mensalidadeCentavos}, ${b.data.inicioMes}, ${por(req)})
    ON CONFLICT (empresa_id) DO UPDATE SET plano_codigo = EXCLUDED.plano_codigo, licenca_codigo = EXCLUDED.licenca_codigo, licenca_centavos = EXCLUDED.licenca_centavos,
      mensalidade_centavos = EXCLUDED.mensalidade_centavos, inicio_mes = EXCLUDED.inicio_mes, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = NOW()`);
  await db.execute(sql`INSERT INTO monetizacao_hist (tipo, referencia, antes, depois, por) VALUES ('base', ${String(id)}, ${antes ? JSON.stringify(antes) : null}::jsonb, ${JSON.stringify(b.data)}::jsonb, ${por(req)})`);
  res.json({ ok: true });
});

router.get("/monetizacao/aportes", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  try {
    const mes = brtISODate().slice(0, 7);
    await semearAportes(por(req), mes);
    res.json(await montarAportes(mes));
  } catch (e) {
    res.status(500).json({ error: "Não foi possível montar a tela de aportes." });
    console.error("[monetizacao-aportes]", String(e));
  }
});

/** Cria ou ajusta a empresa investidora. Nunca apaga (Regra de Ouro). pctCenti: 4000 = 40,00%. */
router.put("/monetizacao/aportes/:empresaId", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const id = Number(req.params.empresaId);
  const b = z.object({ licencaCodigo: z.string().min(1).max(60), pctCenti: z.number().int().min(0).max(100000), periodicoCentavos: centavos,
    periodicidadeMeses: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]), inicioMes: z.string().refine(mesOk) }).safeParse(req.body);
  if (!Number.isSafeInteger(id) || id <= 0 || !b.success) { res.status(400).json({ error: "Dados inválidos." }); return; }
  await ensureMonetizacaoTables();
  if (!rows(await db.execute(sql`SELECT 1 FROM empresas WHERE id = ${id} AND status = 'ATIVO'`)).length) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  if (!rows(await db.execute(sql`SELECT 1 FROM monetizacao_licencas WHERE codigo = ${b.data.licencaCodigo}`)).length) { res.status(400).json({ error: "Licença inexistente." }); return; }
  const antes = rows(await db.execute(sql`SELECT * FROM monetizacao_aportes WHERE empresa_id = ${id}`))[0] ?? null;
  await db.execute(sql`INSERT INTO monetizacao_aportes (empresa_id, licenca_codigo, pct_centi, periodico_centavos, periodicidade_meses, inicio_mes, atualizado_por)
    VALUES (${id}, ${b.data.licencaCodigo}, ${b.data.pctCenti}, ${b.data.periodicoCentavos}, ${b.data.periodicidadeMeses}, ${b.data.inicioMes}, ${por(req)})
    ON CONFLICT (empresa_id) DO UPDATE SET licenca_codigo = EXCLUDED.licenca_codigo, pct_centi = EXCLUDED.pct_centi, periodico_centavos = EXCLUDED.periodico_centavos,
      periodicidade_meses = EXCLUDED.periodicidade_meses, inicio_mes = EXCLUDED.inicio_mes, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = NOW()`);
  await db.execute(sql`INSERT INTO monetizacao_hist (tipo, referencia, antes, depois, por) VALUES ('aporte', ${String(id)}, ${antes ? JSON.stringify(antes) : null}::jsonb, ${JSON.stringify(b.data)}::jsonb, ${por(req)})`);
  res.json({ ok: true });
});

export default router;
