/**
 * Central de Atendimento: ações de menu (herança global -> segmento -> clínica), catálogo documental do cliente
 * e painel de homologação real. A clínica vem da sessão autenticada, nunca do corpo da requisição.
 */
import { Router, type IRouter, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireCollaborator } from "./collaborator.js";
import { requireMessageClinic } from "../middleware/messageClinic.js";
import { requirePlatformOwner } from "../middleware/tenantContext.js";
import { menuDaClinica, salvarAcao, montarMenuNumerado, montarTecladoTelegram, habilitacaoDaClinica, definirHabilitacao, SEGMENTOS, INTEGRACAO_SEGMENTO, ROTULO_SEGMENTO, ROTULO_MODULO, type EscopoAcao, type TipoAcao } from "../lib/atendimento-acoes.js";
import { listarCatalogo } from "../lib/atendimento-catalogo-documental.js";
import { descobrirParticipante, painel, proximaRodada, garantirHomologacao, type Canal } from "../lib/atendimento-homologacao.js";
import { emitirPlanoDaPrescricao, assinarPlanoEmitido, type TipoPlano } from "../lib/plano-prescricao-pdf.js";
import { withLoggedDoctorCertificate } from "../lib/prescription-signing.js";
import { ClinicalIdentityError } from "../lib/clinical-emitter.js";
import { pendentesDaEquipe, conversaParaEquipe, responderPelaEquipe, conversaParaEquipePorConta, responderPelaEquipePorConta, ChatInvalido, VinculoBloqueado } from "../lib/paxcare-chat.js";
import { garantirGmail, registrarConta, ingerir, enviarResposta, conferirEnvio, reprocessarMensagem } from "../lib/gmail-canal.js";
import { painelEmailDepartamentos, provisionarDepartamentos, prepararDepartamentos, solicitarAlteracao } from "../lib/email-departamentos.js";
import { portaGmailReal, probeEscopoGmail } from "../lib/gmail-porta.js";
import { preflightRodada1 } from "../lib/homologacao-preflight.js";
import { resumoCentral } from "../lib/atendimento-central-store.js";
import { garantirEquipe, equipeDaClinica, vincular, desvincular, definirPermissao, podeAssinarNaClinica } from "../lib/atendimento-equipe.js";

const router: IRouter = Router();
const TIPOS: TipoAcao[] = ["documento", "orientacao", "humano", "texto", "modulo"];

router.get("/central-atendimento/acoes", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const empresaId = req.messageEmpresaId!;
  const [efetivo, todas] = await Promise.all([menuDaClinica(empresaId), menuDaClinica(empresaId, { incluirInativas: true })]);
  res.json({
    segmento: efetivo.segmento, segmentos: efetivo.segmentos, efetivas: efetivo.acoes, camadas: todas.acoes,
    previaTelegram: montarTecladoTelegram(efetivo.acoes), previaWhatsapp: montarMenuNumerado(efetivo.acoes, "Como podemos ajudar?"),
  });
});

router.put("/central-atendimento/acoes/:codigo", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const escopo = b.escopo as EscopoAcao;
  if (!["clinica", "segmento", "especialidade"].includes(escopo)) { res.status(400).json({ error: "Escopo deve ser clinica, segmento ou especialidade." }); return; }
  if (escopo !== "clinica" && !req.tenantContext?.isPlatformOwner) { res.status(403).json({ error: "Somente o dono da plataforma altera perguntas de segmento ou especialidade." }); return; }
  if (!TIPOS.includes(b.tipoAcao as TipoAcao) || typeof b.rotulo !== "string" || !b.rotulo.trim()) { res.status(400).json({ error: "Rótulo e tipo da ação são obrigatórios." }); return; }
  const aliases = Array.isArray(b.aliases) ? b.aliases.filter((x): x is string => typeof x === "string") : [];
  try {
    const empresaId = req.messageEmpresaId!;
    await salvarAcao(empresaId, escopo, { codigo: String(req.params.codigo), rotulo: b.rotulo, aliases, tipoAcao: b.tipoAcao as TipoAcao,
      ordem: Number.isFinite(Number(b.ordem)) ? Number(b.ordem) : 100, ativo: b.ativo !== false,
      parametros: b.parametros && typeof b.parametros === "object" ? b.parametros as Record<string, unknown> : {} },
      req.collaborator?.professionalId ?? null, escopo === "clinica" ? undefined : String(b.segmento ?? ""));
    res.json({ ok: true });
  } catch (e) {
    const m = (e as Error).message;
    res.status(400).json({ error: m === "codigo_invalido" ? "Código inválido (use letras minúsculas, números e _)."
      : m === "segmento_nao_habilitado" ? "Esta clínica não oferece esse segmento." : "Não foi possível salvar." });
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

router.get("/central-atendimento/segmentos", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const hab = await habilitacaoDaClinica(req.messageEmpresaId!);
  res.json({ ...hab, disponiveis: SEGMENTOS.map((c) => { const i = INTEGRACAO_SEGMENTO[c]; return { codigo: c, rotulo: ROTULO_SEGMENTO[c], integracao: i ? { ...i, rotulo: ROTULO_MODULO[i.modulo] ?? i.modulo } : null }; }) });
});

router.put("/central-atendimento/segmentos", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const itens = Array.isArray(req.body?.itens) ? req.body.itens as Array<{ segmento?: unknown; especialidade?: unknown }> : [];
  try {
    await definirHabilitacao(req.messageEmpresaId!, itens.filter((i) => typeof i.segmento === "string").map((i) => ({
      segmento: String(i.segmento), especialidade: typeof i.especialidade === "string" ? i.especialidade : "" })), req.collaborator?.professionalId ?? null);
    res.json(await habilitacaoDaClinica(req.messageEmpresaId!));
  } catch { res.status(400).json({ error: "Informe ao menos um segmento válido." }); }
});

router.get("/central-atendimento/metricas", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const empresaId = req.messageEmpresaId!;
  const menu = await menuDaClinica(empresaId, { incluirInativas: true });
  const [resumo, logs, falhas, uso] = await Promise.all([
    resumoCentral(empresaId),
    db.execute(sql`SELECT id,canal,regra,alias_usado,orientacao_ids,perguntas,assunto,ia_usada,motivo,criado_em FROM atendimento_decisao_log
      WHERE empresa_id=${empresaId} ORDER BY id DESC LIMIT 100`),
    db.execute(sql`SELECT
      (SELECT COUNT(*)::int FROM evolution_mensagens WHERE empresa_id=${empresaId} AND direcao='saida' AND status IN ('falha','incerto') AND criado_em>NOW()-interval '30 days') AS evolution,
      (SELECT COUNT(*)::int FROM homologacao_execucoes WHERE empresa_id=${empresaId} AND status_final IN ('nao_enviado','falha_envio_resposta')) AS homologacao`).catch(() => ({ rows: [{ evolution: 0, homologacao: 0 }] })),
    db.execute(sql`SELECT regra,COUNT(*)::int AS n FROM atendimento_decisao_log WHERE empresa_id=${empresaId} AND criado_em>NOW()-interval '30 days' GROUP BY regra`),
  ]);
  const total = (uso.rows as Array<{ regra: string; n: number }>).reduce((t, x) => t + x.n, 0);
  const equipe = (uso.rows as Array<{ regra: string; n: number }>).find((x) => x.regra === "equipe")?.n ?? 0;
  const porOrigem: Record<string, { perguntas: number; aliases: number }> = {};
  for (const a of menu.acoes) {
    const k = a.escopo === "global" ? "global" : `${a.escopo}:${a.escopoRef}`;
    (porOrigem[k] ??= { perguntas: 0, aliases: 0 }).perguntas += 1;
    porOrigem[k].aliases += a.aliases.length;
  }
  res.json({
    resumo, logs: logs.rows,
    totais: {
      perguntas: menu.acoes.length, aliases: menu.acoes.reduce((t, a) => t + a.aliases.length, 0),
      usoUltimos30Dias: total, encaminhadasParaEquipe: equipe,
      taxaDeResolucao: total ? Math.round(((total - equipe) / total) * 1000) / 10 : null,
      falhasDeEnvio: Number((falhas.rows[0] as { evolution: number; homologacao: number }).evolution) + Number((falhas.rows[0] as { evolution: number; homologacao: number }).homologacao),
    },
    porOrigem,
  });
});

router.get("/central-atendimento/planos", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const empresaId = req.messageEmpresaId!;
  const { garantirTabelasPlanos } = await import("../lib/plano-prescricao-pdf.js");
  await garantirTabelasPlanos();
  const [d, t] = await Promise.all([
    db.execute(sql`SELECT p.id,p.client_id,c.name AS cliente,p.professional_id,COALESCE(e.assinatura_status,'nao_emitido') AS situacao FROM dieta_prescricao p JOIN clients c ON c.id=p.client_id
      LEFT JOIN LATERAL (SELECT assinatura_status FROM dieta_planos_emitidos x WHERE x.prescricao_id=p.id ORDER BY x.id DESC LIMIT 1) e ON TRUE
      WHERE p.empresa_id=${empresaId} AND p.status='ativa' ORDER BY p.id DESC LIMIT 50`),
    db.execute(sql`SELECT p.id,p.client_id,c.name AS cliente,p.professional_id,COALESCE(e.assinatura_status,'nao_emitido') AS situacao FROM treino_prescricao p JOIN clients c ON c.id=p.client_id
      LEFT JOIN LATERAL (SELECT assinatura_status FROM treino_planos_emitidos x WHERE x.prescricao_id=p.id ORDER BY x.id DESC LIMIT 1) e ON TRUE
      WHERE p.empresa_id=${empresaId} AND p.status='ativa' ORDER BY p.id DESC LIMIT 50`),
  ]);
  res.json({ itens: [...d.rows.map((x) => ({ tipo: "plano_alimentar", ...(x as object) })), ...t.rows.map((x) => ({ tipo: "treino", ...(x as object) }))] });
});

/**
 * Emite (se preciso) e assina o PDF de uma prescrição de dieta ou de treino. A assinatura usa o certificado do
 * médico AUTENTICADO, que precisa ser o profissional da prescrição. Sem certificado dele: recusa, sem usar o global.
 */
router.post("/central-atendimento/planos/:tipo/:prescricaoId/assinar", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const tipo = req.params.tipo === "treino" ? "treino" : req.params.tipo === "plano_alimentar" ? "plano_alimentar" : null;
  const prescricaoId = Number(req.params.prescricaoId);
  if (!tipo || !Number.isSafeInteger(prescricaoId) || prescricaoId <= 0) { res.status(400).json({ error: "Tipo ou prescrição inválidos." }); return; }
  const empresaId = req.messageEmpresaId!;
  const tab = tipo === "treino" ? "treino_prescricao" : "dieta_prescricao";
  const pr = (await db.execute(sql.raw(`SELECT client_id,professional_id,status FROM ${tab} WHERE id=${prescricaoId} AND empresa_id=${Number(empresaId)}`))).rows[0] as { client_id: number; professional_id: number | null; status: string } | undefined;
  if (!pr) { res.status(404).json({ error: "Prescrição não encontrada nesta clínica." }); return; }
  // Assinatura cruzada: o profissional autenticado precisa ter permissão de assinar NESTA clínica.
  const autenticado = req.collaborator?.professionalId;
  const permissao = autenticado ? await podeAssinarNaClinica(empresaId, autenticado) : { ok: false, motivo: "sem_identidade" };
  if (!permissao.ok) { res.status(403).json({ error: "Este profissional não está autorizado a assinar documentos desta clínica.", motivo: permissao.motivo }); return; }
  try {
    const r = await withLoggedDoctorCertificate(req, pr.client_id, async () => {
      await emitirPlanoDaPrescricao(tipo as TipoPlano, prescricaoId);
      return assinarPlanoEmitido(tipo as TipoPlano, prescricaoId, empresaId, pr.professional_id ?? -1);
    }, { expectedProfessionalId: pr.professional_id });
    res.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ClinicalIdentityError) { res.status(e.status).json({ error: e.message }); return; }
    const m = (e as Error).message;
    res.status(m === "prescricao_nao_ativa" ? 409 : 422).json({ error: m === "prescricao_nao_ativa" ? "Só prescrição ativa pode ser emitida." : "Não foi possível assinar: confira o certificado do médico." });
  }
});

// Equipe da clínica/unidade: vínculos, responsável técnico e permissão de assinatura (sempre da clínica da sessão).
router.get("/central-atendimento/equipe", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantirEquipe();
  res.json({ itens: await equipeDaClinica(req.messageEmpresaId!) });
});
router.post("/central-atendimento/equipe/:professionalId/vinculo", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const r = await vincular(req.messageEmpresaId!, Number(req.params.professionalId));
  if (r === "inexistente") { res.status(404).json({ error: "Profissional ativo não encontrado." }); return; }
  if (r === "limite") { res.status(409).json({ error: "O profissional já atende o máximo de unidades permitido." }); return; }
  res.json({ ok: true });
});
router.delete("/central-atendimento/equipe/:professionalId/vinculo", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const r = await desvincular(req.messageEmpresaId!, Number(req.params.professionalId));
  if (r === "e_origem") { res.status(409).json({ error: "Esta é a unidade de origem do profissional; a transferência exige outro procedimento." }); return; }
  res.json({ ok: true });
});
router.put("/central-atendimento/equipe/:professionalId/permissao", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantirEquipe();
  const b = (req.body ?? {}) as { responsavelTecnico?: unknown; podeAssinar?: unknown };
  // Só o dono da plataforma ou o responsável técnico da própria clínica altera permissões de assinatura.
  const quem = req.collaborator?.professionalId;
  const rt = quem ? (await db.execute(sql`SELECT 1 FROM empresa_profissional_permissao WHERE empresa_id=${req.messageEmpresaId!} AND professional_id=${quem} AND responsavel_tecnico=true`)).rows.length > 0 : false;
  if (!req.tenantContext?.isPlatformOwner && !rt) { res.status(403).json({ error: "Somente o dono da plataforma ou o responsável técnico da clínica altera permissões." }); return; }
  const ok = await definirPermissao(req.messageEmpresaId!, Number(req.params.professionalId),
    { responsavelTecnico: typeof b.responsavelTecnico === "boolean" ? b.responsavelTecnico : undefined,
      podeAssinar: typeof b.podeAssinar === "boolean" ? b.podeAssinar : undefined }, req.collaborator?.professionalId ?? null);
  if (!ok) { res.status(404).json({ error: "Profissional sem vínculo válido com esta clínica." }); return; }
  res.json({ ok: true });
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

router.post("/central-atendimento/homologacao/supervisor-presente", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const { declararPresenca, encerrarPresenca } = await import("../lib/homologacao-supervisor.js");
  if (req.body?.encerrar === true) { await encerrarPresenca(req.messageEmpresaId!); res.json({ presente: false }); return; }
  res.json({ presente: true, ...(await declararPresenca(req.messageEmpresaId!, Number(req.body?.minutos ?? 60), req.collaborator?.professionalId ?? null)) });
});

router.post("/central-atendimento/homologacao/execucoes/:id/avaliar", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const { avaliarExecucao } = await import("../lib/homologacao-supervisor.js");
  const id = Number(req.params.id); const d = String(req.body?.decisao ?? "");
  if (!Number.isSafeInteger(id) || id <= 0 || !["aprovar", "reprovar", "liberar"].includes(d)) { res.status(400).json({ error: "Informe a execução e a decisão (aprovar, reprovar ou liberar)." }); return; }
  const r = await avaliarExecucao({ empresaId: req.messageEmpresaId!, execucaoId: id, decisao: d as "aprovar" | "reprovar" | "liberar", observacao: typeof req.body?.observacao === "string" ? req.body.observacao : null,
    avaliador: `colaborador:${req.collaborator?.professionalId ?? "?"}`, via: "painel" });
  res.status(r.ok ? 200 : 409).json(r);
});

router.get("/central-atendimento/homologacao/kaizen", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const { listarKaizen, presencaAtiva } = await import("../lib/homologacao-supervisor.js");
  res.json({ kaizen: await listarKaizen(req.messageEmpresaId!), supervisorPresente: await presencaAtiva(req.messageEmpresaId!) });
});

// Conversa interna do PaxCare (lado da equipe): sempre da clínica da sessão.
router.get("/central-atendimento/conversa-paxcare", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  res.json({ itens: await pendentesDaEquipe(req.messageEmpresaId!) });
});
// A clínica vem SEMPRE da sessão do colaborador (nunca de body, query ou URL). Vínculo ausente/revogado = "não encontrada", igual a ID inexistente.
const idPositivo = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const naoEncontrada = (res: Response) => res.status(404).json({ error: "Conversa não encontrada." });
function erroConversa(res: Response, e: unknown): boolean {
  if (e instanceof VinculoBloqueado) { naoEncontrada(res); return true; }
  if (e instanceof ChatInvalido) { res.status(400).json({ error: e.message }); return true; }
  return false;
}
router.get("/central-atendimento/conversa-paxcare/conta/:contaId", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const id = idPositivo(req.params.contaId);
  if (!id) { res.status(400).json({ error: "Conversa inválida." }); return; }
  try { res.json({ mensagens: await conversaParaEquipePorConta(req.messageEmpresaId!, id) }); } catch (e) { if (!erroConversa(res, e)) throw e; }
});
router.post("/central-atendimento/conversa-paxcare/conta/:contaId/responder", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const id = idPositivo(req.params.contaId);
  if (!id) { res.status(400).json({ error: "Conversa inválida." }); return; }
  try { res.status(201).json(await responderPelaEquipePorConta(req.messageEmpresaId!, id, String(req.body?.texto ?? ""), req.collaborator?.professionalId ?? null)); }
  catch (e) { if (!erroConversa(res, e)) throw e; }
});
router.get("/central-atendimento/conversa-paxcare/:clienteId", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const id = idPositivo(req.params.clienteId);
  if (!id) { res.status(400).json({ error: "Cliente inválido." }); return; }
  try { res.json({ mensagens: await conversaParaEquipe(req.messageEmpresaId!, id) }); } catch (e) { if (!erroConversa(res, e)) throw e; }
});
router.post("/central-atendimento/conversa-paxcare/:clienteId/responder", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const id = idPositivo(req.params.clienteId);
  if (!id) { res.status(400).json({ error: "Cliente inválido." }); return; }
  try { res.status(201).json(await responderPelaEquipe(req.messageEmpresaId!, id, String(req.body?.texto ?? ""), req.collaborator?.professionalId ?? null)); }
  catch (e) { if (!erroConversa(res, e)) throw e; }
});

// ── Gmail: quinto canal da Central. A clínica vem sempre da sessão; conta→clínica é mapeamento explícito. ──
router.get("/central-atendimento/gmail", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  await garantirGmail();
  const e = req.messageEmpresaId!;
  const [contas, mensagens] = await Promise.all([
    db.execute(sql`SELECT id,endereco,provedor,ativo,envio_automatico,estado_conexao,proximo_em FROM gmail_contas WHERE empresa_id=${e} ORDER BY id`),
    // Sem o corpo do e-mail: a lista mostra assunto, categoria, identidade e estado da resposta.
    db.execute(sql`SELECT m.id,m.assunto,m.estado,m.motivo,m.categoria,m.identidade,m.recebida_em,regexp_replace(COALESCE(m.de_email,''),'^(.{2}).*(@.*)$','\\1***\\2') AS de,
        r.id AS resposta_id,r.estado AS resposta_estado,r.erro AS resposta_erro,r.texto AS resposta_texto
      FROM gmail_mensagens m LEFT JOIN gmail_respostas r ON r.mensagem_id=m.id WHERE m.empresa_id=${e} ORDER BY m.id DESC LIMIT 100`),
  ]);
  res.json({ contas: contas.rows, mensagens: mensagens.rows });
});
// ── E-mails departamentais da clínica: o CEO provisiona; a clínica só visualiza e solicita ──
router.get("/central-atendimento/email-departamentos", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  res.json({ ...(await painelEmailDepartamentos(req.messageEmpresaId!)), podeProvisionar: Boolean(req.tenantContext?.isPlatformOwner) });
});
router.post("/central-atendimento/email-departamentos/preparar", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  res.json({ novos: await prepararDepartamentos(req.messageEmpresaId!, req.collaborator?.professionalId ?? null) });
});
router.post("/central-atendimento/email-departamentos/provisionar", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const dominioId = Number(req.body?.dominioId);
  res.json(await provisionarDepartamentos({ empresaId: req.messageEmpresaId!, dominioId: Number.isSafeInteger(dominioId) && dominioId > 0 ? dominioId : null, por: req.collaborator?.professionalId ?? null }));
});
router.post("/central-atendimento/email-departamentos/solicitacoes", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  try { res.status(201).json({ id: await solicitarAlteracao(req.messageEmpresaId!, typeof req.body?.departamento === "string" ? req.body.departamento : null, String(req.body?.pedido ?? ""), req.collaborator?.professionalId ?? null) }); }
  catch { res.status(400).json({ error: "pedido_invalido" }); }
});
router.get("/central-atendimento/gmail/probe", requireCollaborator, requirePlatformOwner, async (_req, res): Promise<void> => { res.json(await probeEscopoGmail()); });
router.post("/central-atendimento/gmail/contas", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  try { res.status(201).json({ id: await registrarConta({ empresaId: req.messageEmpresaId!, endereco: String(req.body?.endereco ?? ""), por: req.collaborator?.professionalId ?? null }) }); }
  catch (err) { res.status(409).json({ error: (err as Error).message }); }
});
router.post("/central-atendimento/gmail/sincronizar", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => { res.json(await ingerir(portaGmailReal, { empresaId: req.messageEmpresaId! })); });
router.post("/central-atendimento/gmail/respostas/:id/aprovar-envio", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const dono = (await db.execute(sql`SELECT 1 FROM gmail_respostas WHERE id=${id} AND empresa_id=${req.messageEmpresaId!}`)).rows.length;
  if (!Number.isSafeInteger(id) || !dono) { res.status(404).json({ error: "Resposta não encontrada." }); return; }
  const { portaDaRespostaEmail } = await import("../lib/zoho-cam");
  res.json(await enviarResposta(id, await portaDaRespostaEmail(id, req.messageEmpresaId!)));
});
router.post("/central-atendimento/gmail/respostas/:id/conferir", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const dono = (await db.execute(sql`SELECT 1 FROM gmail_respostas WHERE id=${id} AND empresa_id=${req.messageEmpresaId!}`)).rows.length;
  if (!Number.isSafeInteger(id) || !dono) { res.status(404).json({ error: "Resposta não encontrada." }); return; }
  const { portaDaRespostaEmail } = await import("../lib/zoho-cam");
  res.json({ estado: await conferirEnvio(id, await portaDaRespostaEmail(id, req.messageEmpresaId!)) });
});
router.post("/central-atendimento/gmail/mensagens/:id/reprocessar", requireCollaborator, requireMessageClinic, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const dono = (await db.execute(sql`SELECT 1 FROM gmail_mensagens WHERE id=${id} AND empresa_id=${req.messageEmpresaId!}`)).rows.length;
  if (!Number.isSafeInteger(id) || !dono) { res.status(404).json({ error: "Mensagem não encontrada." }); return; }
  const { portaDaMensagemEmail } = await import("../lib/zoho-cam");
  res.json({ resultado: await reprocessarMensagem(id, await portaDaMensagemEmail(id,req.messageEmpresaId!)) });
});
router.get("/central-atendimento/homologacao/preflight", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => { res.json(await preflightRodada1(req.messageEmpresaId!)); });

router.get("/central-atendimento/zoho/prontidao", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const departamento = String(req.query.departamento ?? "atendimento");
  const { DEPARTAMENTOS_PADRAO } = await import("../lib/email-departamentos");
  if (!DEPARTAMENTOS_PADRAO.some(d => d.codigo === departamento)) { res.status(400).json({ error: "Departamento inválido." }); return; }
  const { verificarZohoCam } = await import("../lib/zoho-cam");
  const v = await verificarZohoCam(req.messageEmpresaId!, departamento);
  // Jamais devolver o perfil administrativo, identificadores de autorização ou credenciais do provedor.
  res.json({ provedor: "zoho", departamento, prontoParaTeste: v.prontoParaTeste, verificacoes: v.verificacoes,
    estadoEndereco: v.endereco?.estado ?? "nao_preparado", envioAutomatico: false, homologado: false });
});
router.post("/central-atendimento/zoho/sincronizar", requireCollaborator, requirePlatformOwner, requireMessageClinic, async (req, res): Promise<void> => {
  const { registrarZohoCam } = await import("../lib/zoho-cam");
  const { presencaAtiva } = await import("../lib/homologacao-supervisor");
  if (!await presencaAtiva(req.messageEmpresaId!)) {
    res.status(409).json({error:"Declare a presença do supervisor real antes da leitura supervisionada."}); return;
  }
  try {
    const porta = await registrarZohoCam(req.messageEmpresaId!, String(req.body?.departamento ?? "atendimento"), req.collaborator?.professionalId ?? null);
    res.json(await ingerir(porta, { empresaId: req.messageEmpresaId! }));
  } catch { res.status(409).json({ error: "Zoho bloqueado: consulte a prontidão da conta institucional." }); }
});

export default router;
