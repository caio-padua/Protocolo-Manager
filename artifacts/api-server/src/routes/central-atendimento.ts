/**
 * Central de Atendimento: ações de menu (herança global -> segmento -> clínica), catálogo documental do cliente
 * e painel de homologação real. A clínica vem da sessão autenticada, nunca do corpo da requisição.
 */
import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";
import { requireMessageClinic } from "../middleware/messageClinic.js";
import { requirePlatformOwner } from "../middleware/tenantContext.js";
import { menuDaClinica, salvarAcao, montarMenuNumerado, montarTecladoTelegram, segmentoDaClinica, type EscopoAcao, type TipoAcao } from "../lib/atendimento-acoes.js";
import { listarCatalogo } from "../lib/atendimento-catalogo-documental.js";
import { descobrirParticipante, painel, proximaRodada, garantirHomologacao, type Canal } from "../lib/atendimento-homologacao.js";
import { resumoCentral } from "../lib/atendimento-central-store.js";

const router: IRouter = Router();
const TIPOS: TipoAcao[] = ["documento", "orientacao", "humano", "texto"];

router.get("/central-atendimento/acoes", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const empresaId = req.messageEmpresaId!;
  const [efetivo, todas] = await Promise.all([menuDaClinica(empresaId), menuDaClinica(empresaId, { incluirInativas: true })]);
  res.json({
    segmento: efetivo.segmento, efetivas: efetivo.acoes, camadas: todas.acoes,
    previaTelegram: montarTecladoTelegram(efetivo.acoes), previaWhatsapp: montarMenuNumerado(efetivo.acoes, "Como podemos ajudar?"),
  });
});

router.put("/central-atendimento/acoes/:codigo", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const escopo = b.escopo as EscopoAcao;
  if (!["clinica", "segmento"].includes(escopo)) { res.status(400).json({ error: "Escopo deve ser clinica ou segmento." }); return; }
  if (escopo === "segmento" && !req.tenantContext?.isPlatformOwner) { res.status(403).json({ error: "Somente o dono da plataforma altera o segmento." }); return; }
  if (!TIPOS.includes(b.tipoAcao as TipoAcao) || typeof b.rotulo !== "string" || !b.rotulo.trim()) { res.status(400).json({ error: "Rótulo e tipo da ação são obrigatórios." }); return; }
  const aliases = Array.isArray(b.aliases) ? b.aliases.filter((x): x is string => typeof x === "string") : [];
  try {
    const empresaId = req.messageEmpresaId!;
    await salvarAcao(empresaId, escopo, { codigo: String(req.params.codigo), rotulo: b.rotulo, aliases, tipoAcao: b.tipoAcao as TipoAcao,
      ordem: Number.isFinite(Number(b.ordem)) ? Number(b.ordem) : 100, ativo: b.ativo !== false,
      parametros: b.parametros && typeof b.parametros === "object" ? b.parametros as Record<string, unknown> : {} },
      req.collaborator?.professionalId ?? null, escopo === "segmento" ? await segmentoDaClinica(empresaId) : undefined);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: (e as Error).message === "codigo_invalido" ? "Código inválido (use letras minúsculas, números e _)." : "Não foi possível salvar." });
  }
});

router.get("/central-atendimento/catalogo/:clienteId", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const empresaId = req.messageEmpresaId!;
  const c = await db.execute(sql`SELECT location_id FROM clients WHERE id=${Number(req.params.clienteId)} AND empresa_id=${empresaId} AND deleted_at IS NULL`);
  const loc = Number((c.rows[0] as { location_id?: number } | undefined)?.location_id);
  if (!loc) { res.status(404).json({ error: "Cliente não encontrado nesta clínica." }); return; }
  const itens = await listarCatalogo({ clienteId: Number(req.params.clienteId), empresaId, locationId: loc });
  res.json({ itens: itens.map((i) => ({ tipo: i.documentType, id: i.documentId, rotulo: i.label, emitidoEm: i.issuedAt, origem: "url" in i ? "link_provedor" : "pdf_arquivado" })) });
});

router.get("/central-atendimento/metricas", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const empresaId = req.messageEmpresaId!;
  const [resumo, logs] = await Promise.all([
    resumoCentral(empresaId),
    db.execute(sql`SELECT id,canal,regra,alias_usado,orientacao_ids,perguntas,assunto,ia_usada,motivo,criado_em FROM atendimento_decisao_log
      WHERE empresa_id=${empresaId} ORDER BY id DESC LIMIT 100`),
  ]);
  res.json({ resumo, logs: logs.rows });
});

// Homologação real: somente dono da plataforma.
router.get("/central-atendimento/homologacao", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  res.json(await painel(req.messageEmpresaId!));
});

router.post("/central-atendimento/homologacao/descobrir", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const b = (req.body ?? {}) as { whatsapp?: unknown; telegram?: unknown };
  const out: Record<string, unknown> = {};
  for (const canal of ["whatsapp", "telegram"] as Canal[]) {
    const nome = b[canal];
    if (typeof nome === "string" && nome.trim()) out[canal] = await descobrirParticipante(req.messageEmpresaId!, canal, nome);
  }
  if (!Object.keys(out).length) { res.status(400).json({ error: "Informe o nome do participante de cada canal." }); return; }
  res.json(out);
});

router.post("/central-atendimento/homologacao/proxima-rodada", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  await garantirHomologacao();
  res.json(await proximaRodada(req.messageEmpresaId!, req.collaborator?.professionalId ?? null));
});

export default router;
