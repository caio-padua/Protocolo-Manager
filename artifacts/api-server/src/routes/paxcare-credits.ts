/**
 * Rotas PAXCARE Credits (homologação):
 * - App do Cliente autenticado: saldo, recarga Pix sandbox Asaas, conciliação, extrato paginado,
 *   exportação CSV, gráficos diário/por serviço, comparador de planos e upgrade/downgrade com aceite.
 * - Webhook Asaas Sandbox autenticado (fail-closed, valida token, ambiente, conta e valor).
 * - Corporate / PAX Finance (restrito ao titular da plataforma): tarifas, margem mínima,
 *   custos estimados x conciliados, credor/ambiente, 9 vozes CAM Voice e licenças CAM B2B rascunho.
 */
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, pool } from "@workspace/db";
import { verifyPatientToken } from "../lib/portal-token";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access.js";
import { getSecret } from "../lib/secure-settings.js";
import { hashOferta, semearPlanosMembershipRascunho, type Plano } from "../lib/paxcare-planos.js";
import {
  confirmarRecargaPix,
  CONTA_PROVEDOR_HOMOLOGACAO,
  consultarExtratoCredits,
  obterOuCriarCarteiraCredits,
  provedorAsaasSandboxReal,
  resolverContaPaxcareDoCliente,
  resumirPainelCredits,
  solicitarRecargaPixSandbox,
} from "../lib/paxcare-credits-servico.js";
import {
  LICENCAS_CAM_B2B_RASCUNHO,
  revalidarAutorizacaoCamVoice,
  semearCatalogoCamVoiceETarifas,
} from "../lib/cam-voice-servico.js";

const router: IRouter = Router();

function exigePaciente(req: Request, res: Response, next: NextFunction): void {
  const a = req.headers.authorization;
  const id = a && a.startsWith("Bearer ") ? verifyPatientToken(a.slice(7)) : null;
  if (id === null) {
    res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." });
    return;
  }
  (req as Request & { pid?: number }).pid = id;
  next();
}
const pid = (req: Request) => (req as Request & { pid?: number }).pid!;

async function exigeDono(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = Number(req.collaborator?.professionalId);
  if (!Number.isSafeInteger(id) || id <= 0 || !(await isPlatformOwner(id))) {
    res.status(403).json({ error: "Acesso restrito ao titular da plataforma." });
    return;
  }
  next();
}

function tokenIgual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

// ======================= CLIENTE AUTENTICADO (B2C) =======================

router.get("/area-paciente/paxcare/credits/resumo", exigePaciente, async (req, res): Promise<void> => {
  try {
    const conta = await resolverContaPaxcareDoCliente(pid(req));
    if (!conta) { res.status(404).json({ error: "Cadastro do cliente não encontrado." }); return; }
    const dias = Math.min(Math.max(Number(req.query.dias ?? 30) || 30, 7), 90);
    const resumo = await resumirPainelCredits({
      contaId: conta.contaId,
      clientId: conta.clientId,
      ambiente: "teste",
      dias,
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      identidade: { contaId: conta.contaId, ambiente: "teste", avisoHomologacao: "Ambiente de homologação PAXCARE Credits. Nenhuma cobrança real está ativa." },
      ...resumo,
    });
  } catch (err) {
    req.log.error({ err: String(err) }, "paxcare credits resumo");
    res.status(500).json({ error: "Não foi possível carregar o painel PAXCARE Credits." });
  }
});

router.get("/area-paciente/paxcare/credits/extrato", exigePaciente, async (req, res): Promise<void> => {
  try {
    const conta = await resolverContaPaxcareDoCliente(pid(req));
    if (!conta) { res.status(404).json({ error: "Cadastro do cliente não encontrado." }); return; }
    const carteira = await obterOuCriarCarteiraCredits({ contaId: conta.contaId, ambiente: "teste" });
    const pagina = Math.max(Number(req.query.pagina ?? 1) || 1, 1);
    const limite = Math.min(Math.max(Number(req.query.limite ?? 20) || 20, 1), 100);
    const dias = req.query.dias ? Number(req.query.dias) : null;
    const canal = typeof req.query.canal === "string" && req.query.canal.trim() ? req.query.canal.trim() : null;
    const categoriaServico = typeof req.query.categoria === "string" && req.query.categoria.trim() ? req.query.categoria.trim() : null;
    const extrato = await consultarExtratoCredits({
      carteiraId: carteira.id,
      pagina,
      limite,
      dias: Number.isFinite(dias) ? dias : null,
      canal,
      categoriaServico,
    });
    res.setHeader("Cache-Control", "private, no-store");
    res.json(extrato);
  } catch (err) {
    req.log.error({ err: String(err) }, "paxcare credits extrato");
    res.status(500).json({ error: "Não foi possível carregar o extrato." });
  }
});

router.get("/area-paciente/paxcare/credits/extrato/exportar", exigePaciente, async (req, res): Promise<void> => {
  try {
    const conta = await resolverContaPaxcareDoCliente(pid(req));
    if (!conta) { res.status(404).json({ error: "Cadastro do cliente não encontrado." }); return; }
    const carteira = await obterOuCriarCarteiraCredits({ contaId: conta.contaId, ambiente: "teste" });
    const dias = req.query.dias ? Number(req.query.dias) : null;
    const canal = typeof req.query.canal === "string" && req.query.canal.trim() ? req.query.canal.trim() : null;
    const categoriaServico = typeof req.query.categoria === "string" && req.query.categoria.trim() ? req.query.categoria.trim() : null;
    const extrato = await consultarExtratoCredits({
      carteiraId: carteira.id,
      pagina: 1,
      limite: 100,
      dias: Number.isFinite(dias) ? dias : null,
      canal,
      categoriaServico,
    });
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const cab = [
      "ID", "Data/Hora", "Natureza", "Canal", "Categoria", "Unidades",
      "Preco Tabela (R$)", "Franquia Abatida", "Desconto (R$)", "Valor (R$)",
      "Saldo Disponivel Apos (R$)", "Saldo Reservado Apos (R$)", "Estado", "Comprovante",
    ].join(";");
    const fmt = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(".", ","));
    const linhas = extrato.itens.map((i) =>
      [
        i.id, i.criadoEm, i.natureza, i.canal, i.categoriaServico, i.unidades,
        fmt(i.precoTabelaCentavos), i.franquiaAbatida, fmt(i.descontoCentavos), fmt(i.valorCentavos),
        fmt(i.disponivelAposCentavos), fmt(i.reservadoAposCentavos), i.estado, i.comprovanteRef ?? "",
      ].map(esc).join(";"),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="paxcare-credits-extrato-conta-${conta.contaId}.csv"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send("\uFEFF" + [cab, ...linhas].join("\n"));
  } catch (err) {
    req.log.error({ err: String(err) }, "paxcare credits exportar");
    res.status(500).json({ error: "Não foi possível exportar o extrato." });
  }
});

const RecargaSchema = z.object({
  valorCentavos: z.number().int().min(500).max(500_000),
  chaveIdempotencia: z.string().trim().min(6).max(180),
}).strict();

router.post("/area-paciente/paxcare/credits/recargas", exigePaciente, async (req, res): Promise<void> => {
  const parsed = RecargaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Informe um valor entre R$ 5,00 e R$ 5.000,00 e chave de idempotência válida." });
    return;
  }
  try {
    const conta = await resolverContaPaxcareDoCliente(pid(req));
    if (!conta) { res.status(404).json({ error: "Cadastro do cliente não encontrado." }); return; }
    const out = await solicitarRecargaPixSandbox({
      contaId: conta.contaId,
      ambiente: "teste",
      valorCentavos: parsed.data.valorCentavos,
      chaveIdempotencia: parsed.data.chaveIdempotencia,
      nomeCliente: conta.nome,
      cpfCliente: conta.cpf,
      emailCliente: conta.email,
    });
    if (!out.ok) {
      const status = out.motivo === "CONFLITO_CHAVE" ? 409
        : out.motivo === "ASAAS_SANDBOX_NAO_CONFIGURADO" ? 503
        : out.motivo === "AMBIENTE_REAL_BLOQUEADO" ? 403 : 400;
      res.status(status).json({ error: out.mensagem, motivo: out.motivo });
      return;
    }
    res.status(out.repetido ? 200 : 201).json(out);
  } catch (err) {
    req.log.error({ err: String(err) }, "paxcare credits recarga");
    res.status(500).json({ error: "Não foi possível solicitar a recarga Pix no sandbox." });
  }
});

router.post("/area-paciente/paxcare/credits/recargas/:id/conciliar", exigePaciente, async (req, res): Promise<void> => {
  const recId = Number(req.params.id);
  if (!Number.isSafeInteger(recId) || recId <= 0) { res.status(400).json({ error: "Recarga inválida." }); return; }
  try {
    const conta = await resolverContaPaxcareDoCliente(pid(req));
    if (!conta) { res.status(404).json({ error: "Cadastro do cliente não encontrado." }); return; }
    const rec = (
      await pool.query(
        `SELECT * FROM paxcare_credits_recargas WHERE id = $1 AND conta_id = $2`,
        [recId, conta.contaId],
      )
    ).rows[0];
    if (!rec) { res.status(404).json({ error: "Recarga não encontrada para esta conta." }); return; }
    if (!rec.provedor_cobranca_id) {
      res.status(409).json({ error: "Recarga sem identificador no provedor; requer conferência administrativa." });
      return;
    }
    const externo = await provedorAsaasSandboxReal.consultarCobranca(String(rec.provedor_cobranca_id));
    const st = externo.status.toUpperCase();
    if (st !== "RECEIVED" && st !== "CONFIRMED") {
      res.json({ ok: true, status: String(rec.status), statusExterno: st, creditado: false });
      return;
    }
    const conf = await confirmarRecargaPix({
      provedorCobrancaId: String(rec.provedor_cobranca_id),
      statusExterno: st,
      valorRecebidoCentavos: externo.valorCentavos,
      ambienteRecebido: "teste",
      contaProvedorRecebida: String(rec.conta_provedor_ref),
    });
    if (!conf.ok) {
      res.status(409).json({ error: conf.detalhe, motivo: conf.motivo });
      return;
    }
    res.json({ ...conf, creditado: true });
  } catch (err) {
    req.log.error({ err: String(err) }, "paxcare credits conciliar");
    res.status(502).json({ error: "Não foi possível consultar o sandbox Asaas agora." });
  }
});

const TrocaPlanoSchema = z.object({
  planoId: z.number().int().positive(),
  aceite: z.literal(true),
  termoHash: z.string().length(64),
}).strict();

router.post("/area-paciente/paxcare/credits/trocar-plano", exigePaciente, async (req, res): Promise<void> => {
  const parsed = TrocaPlanoSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Para trocar de plano é preciso aceitar o termo atualizado." }); return; }
  const cid = pid(req);
  try {
    const conta = await resolverContaPaxcareDoCliente(cid);
    if (!conta) { res.status(404).json({ error: "Cadastro do cliente não encontrado." }); return; }
    const out = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"paxcare-assin:" + cid}))`);
      const plano = (await tx.execute(sql`SELECT * FROM paxcare_planos WHERE id=${parsed.data.planoId} AND status='ativo'`)).rows[0] as unknown as Plano | undefined;
      if (!plano) return "NF" as const;
      if (hashOferta(plano) !== parsed.data.termoHash) return "TERMO" as const;
      const atual = (await tx.execute(sql`SELECT id, plano_id FROM paxcare_assinaturas WHERE client_id=${cid} AND status='ativa' FOR UPDATE`)).rows[0] as { id: number; plano_id: number } | undefined;
      if (atual && atual.plano_id === plano.id) return { id: atual.id, repetido: true } as const;
      if (atual) {
        await tx.execute(sql`UPDATE paxcare_assinaturas SET status='cancelada', cancelado_em=NOW() WHERE id=${atual.id}`);
      }
      const r = await tx.execute(sql`
        INSERT INTO paxcare_assinaturas
          (client_id, conta_id, plano_id, plano_anterior_id, aceite_termo, aceite_hash, plano_snapshot, cobranca_status, ambiente, vigenci_inicio)
        VALUES
          (${cid}, ${conta.contaId}, ${plano.id}, ${atual?.plano_id ?? null}, ${plano.termo_aceite ?? ""},
           ${parsed.data.termoHash}, ${JSON.stringify({ ...plano, beneficios: plano.beneficios })}::jsonb,
           ${plano.gratuito ? "sem_cobranca" : "pendente_integracao"}, 'teste', NOW())
        RETURNING id
      `);
      return { id: (r.rows[0] as { id: number }).id, repetido: false } as const;
    });
    if (out === "NF") { res.status(404).json({ error: "Plano indisponível ou ainda não ativado pelo CEO." }); return; }
    if (out === "TERMO") { res.status(409).json({ error: "A oferta do plano mudou. Releia e aceite novamente." }); return; }
    res.status(out.repetido ? 200 : 201).json(out);
  } catch (err) {
    req.log.error({ err: String(err) }, "paxcare trocar plano");
    res.status(500).json({ error: "Não foi possível trocar o plano agora." });
  }
});

// ======================= WEBHOOK ASAAS SANDBOX (AUTENTICADO) =======================

router.post("/webhooks/asaas-sandbox/paxcare-credits", async (req, res): Promise<void> => {
  try {
    const esperado = await getSecret("asaas.sandbox.webhookToken");
    if (!esperado) {
      res.status(503).json({ error: "Token do webhook Asaas sandbox não configurado no cofre." });
      return;
    }
    const recebido = String(req.headers["asaas-access-token"] ?? "");
    if (!recebido || !tokenIgual(recebido, esperado)) {
      res.status(401).json({ error: "Assinatura de webhook inválida." });
      return;
    }
    const body = req.body as Record<string, any>;
    const evento = String(body?.event ?? "");
    const payment = body?.payment as Record<string, any> | undefined;
    if (!payment?.id) {
      res.status(400).json({ error: "Payload de pagamento inválido." });
      return;
    }
    if (evento !== "PAYMENT_RECEIVED" && evento !== "PAYMENT_CONFIRMED") {
      res.status(200).json({ ok: true, ignorado: true, evento });
      return;
    }
    const valorCentavos = Math.round(Number(payment.value ?? 0) * 100);
    const conf = await confirmarRecargaPix({
      provedorCobrancaId: String(payment.id),
      statusExterno: String(payment.status ?? "RECEIVED"),
      valorRecebidoCentavos: valorCentavos,
      ambienteRecebido: "teste",
      contaProvedorRecebida: CONTA_PROVEDOR_HOMOLOGACAO,
      webhookEventoId: typeof body?.id === "string" ? body.id : `${evento}:${payment.id}`,
    });
    if (!conf.ok) {
      res.status(conf.motivo === "DIVERGENCIA_BLOQUEADA" ? 409 : 202).json({ ok: false, motivo: conf.motivo });
      return;
    }
    res.status(200).json({ ok: true, repetido: conf.repetido, movimentoId: conf.movimentoId });
  } catch (err) {
    req.log.error({ err: String(err) }, "webhook asaas sandbox paxcare credits");
    res.status(500).json({ error: "Erro interno ao processar webhook." });
  }
});

// ======================= CORPORATE / PAX FINANCE (TITULAR) =======================

router.get("/paxcare/credits/admin/painel", requireCollaborator, exigeDono, async (_req, res): Promise<void> => {
  try {
    await semearPlanosMembershipRascunho();
    await semearCatalogoCamVoiceETarifas();

    const [tarifas, vozes, licencas, resumoCarteira, recargasRecentes] = await Promise.all([
      pool.query(`SELECT * FROM paxcare_credits_tarifas ORDER BY id ASC`),
      pool.query(`SELECT * FROM cam_voice_vozes ORDER BY id ASC`),
      pool.query(`SELECT * FROM cam_voice_licencas ORDER BY id DESC LIMIT 50`),
      pool.query(`
        SELECT
          COUNT(DISTINCT c.id)::int AS total_carteiras,
          COALESCE(SUM(c.disponivel_centavos), 0)::bigint AS saldo_disponivel_total,
          COALESCE(SUM(c.reservado_centavos), 0)::bigint AS saldo_reservado_total,
          COALESCE((SELECT SUM(valor_centavos) FROM paxcare_credits_movimentos WHERE natureza = 'credito_recarga'), 0)::bigint AS recargas_antecipadas_total,
          COALESCE((SELECT SUM(valor_centavos) FROM paxcare_credits_movimentos WHERE natureza = 'liquidacao'), 0)::bigint AS receita_consumida_total,
          COALESCE((SELECT SUM(valor_centavos) FROM paxcare_credits_movimentos WHERE natureza = 'estorno'), 0)::bigint AS estornos_total
        FROM paxcare_credits_carteiras c
        WHERE c.ambiente = 'teste'
      `),
      pool.query(`
        SELECT id, conta_id, entidade_credora_nome, conta_provedor_ref, ambiente, valor_centavos, status,
               provedor_cobranca_id, confirmada_em, conciliada_em, erro_detalhe, criada_em
        FROM paxcare_credits_recargas
        ORDER BY id DESC LIMIT 30
      `),
    ]);

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      ambienteAtivo: "teste",
      producaoBloqueada: true,
      motivoBloqueioProducao: "Conta PAXMED apenas para homologação; dinheiro real PAXCARE exige entidade credora e conta Asaas própria.",
      totaisFinanceiros: {
        totalCarteiras: Number(resumoCarteira.rows[0]?.total_carteiras ?? 0),
        saldoDisponivelTotalCentavos: Number(resumoCarteira.rows[0]?.saldo_disponivel_total ?? 0),
        saldoReservadoTotalCentavos: Number(resumoCarteira.rows[0]?.saldo_reservado_total ?? 0),
        recargasAntecipadasTotalCentavos: Number(resumoCarteira.rows[0]?.recargas_antecipadas_total ?? 0),
        receitaConsumidaTotalCentavos: Number(resumoCarteira.rows[0]?.receita_consumida_total ?? 0),
        estornosTotalCentavos: Number(resumoCarteira.rows[0]?.estornos_total ?? 0),
      },
      tarifas: tarifas.rows,
      vozesCamVoice: vozes.rows,
      licencasB2bRascunhoCatalogo: LICENCAS_CAM_B2B_RASCUNHO,
      licencasB2bRegistradas: licencas.rows,
      recargasRecentes: recargasRecentes.rows,
    });
  } catch (err) {
    res.status(500).json({ error: "Não foi possível carregar o painel Corporate PAXCARE Credits." });
  }
});

const TarifaPatchSchema = z.object({
  precoTabelaCentavos: z.number().int().min(0).nullable().optional(),
  custoEstimadoMicrorreais: z.number().int().min(0).nullable().optional(),
  custoConciliadoCentavos: z.number().int().min(0).nullable().optional(),
  margemMinimaPct: z.number().min(0).max(100).nullable().optional(),
  status: z.enum(["rascunho", "ativo", "encerrado"]).optional(),
}).strict();

router.patch("/paxcare/credits/admin/tarifas/:id", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const parsed = TarifaPatchSchema.safeParse(req.body);
  if (!Number.isSafeInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: "Dados de tarifa inválidos." });
    return;
  }
  const d = parsed.data;
  const atual = (await pool.query(`SELECT * FROM paxcare_credits_tarifas WHERE id = $1`, [id])).rows[0];
  if (!atual) { res.status(404).json({ error: "Tarifa não encontrada." }); return; }

  // Margem mínima: bloqueia ativar tarifa sem preço ou abaixo da margem mínima quando custo é conhecido
  const novoPreco = d.precoTabelaCentavos === undefined ? atual.preco_tabela_centavos : d.precoTabelaCentavos;
  const novoCustoConc = d.custoConciliadoCentavos === undefined ? atual.custo_conciliado_centavos : d.custoConciliadoCentavos;
  const novaMargem = d.margemMinimaPct === undefined ? atual.margem_minima_pct : d.margemMinimaPct;
  const novoStatus = d.status ?? atual.status;

  if (novoStatus === "ativo") {
    if (novoPreco === null) {
      res.status(409).json({ error: "Não é permitido ativar tarifa sem preço de tabela cadastrado." });
      return;
    }
    if (novaMargem !== null && novoCustoConc !== null && Number(novoPreco) > 0) {
      const margemReal = ((Number(novoPreco) - Number(novoCustoConc)) / Number(novoPreco)) * 100;
      if (margemReal < Number(novaMargem)) {
        res.status(409).json({ error: `Margem (${margemReal.toFixed(1)}%) abaixo da margem mínima configurada (${Number(novaMargem).toFixed(1)}%).` });
        return;
      }
    }
  }

  const r = await pool.query(
    `UPDATE paxcare_credits_tarifas
     SET preco_tabela_centavos = $1,
         custo_estimado_microrreais = $2,
         custo_conciliado_centavos = $3,
         margem_minima_pct = $4,
         status = $5,
         atualizado_em = NOW()
     WHERE id = $6
     RETURNING *`,
    [
      novoPreco,
      d.custoEstimadoMicrorreais === undefined ? atual.custo_estimado_microrreais : d.custoEstimadoMicrorreais,
      novoCustoConc,
      novaMargem,
      novoStatus,
      id,
    ],
  );
  res.json(r.rows[0]);
});

const VozPatchSchema = z.object({
  provedor: z.string().trim().min(2).max(60).nullable().optional(),
  providerVoiceId: z.string().trim().min(2).max(120).nullable().optional(),
  amostraUrl: z.string().trim().url().max(400).nullable().optional(),
  statusVerificacao: z.enum(["pendente_verificacao_provedor", "verificada", "indisponivel"]).optional(),
  ativa: z.boolean().optional(),
}).strict();

router.patch("/paxcare/credits/admin/vozes/:id", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const parsed = VozPatchSchema.safeParse(req.body);
  if (!Number.isSafeInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: "Dados de voz inválidos." });
    return;
  }
  const d = parsed.data;
  const atual = (await pool.query(`SELECT * FROM cam_voice_vozes WHERE id = $1`, [id])).rows[0];
  if (!atual) { res.status(404).json({ error: "Voz não encontrada." }); return; }

  const finalVoiceId = d.providerVoiceId === undefined ? atual.provider_voice_id : d.providerVoiceId;
  const finalStatus = d.statusVerificacao ?? atual.status_verificacao;
  const finalAtiva = d.ativa ?? atual.ativa;
  if (finalAtiva && (!finalVoiceId || finalStatus !== "verificada")) {
    res.status(409).json({ error: "Só é permitido ativar uma voz após informar o ID real verificado no provedor." });
    return;
  }

  const r = await pool.query(
    `UPDATE cam_voice_vozes
     SET provedor = $1, provider_voice_id = $2, amostra_url = $3, status_verificacao = $4, ativa = $5, atualizada_em = NOW()
     WHERE id = $6 RETURNING *`,
    [
      d.provedor === undefined ? atual.provedor : d.provedor,
      finalVoiceId,
      d.amostraUrl === undefined ? atual.amostra_url : d.amostraUrl,
      finalStatus,
      finalAtiva,
      id,
    ],
  );
  res.json(r.rows[0]);
});

router.post("/paxcare/credits/admin/cam-voice/revalidar", requireCollaborator, exigeDono, async (req, res): Promise<void> => {
  const s = z.object({
    empresaId: z.number().int().positive(),
    clienteId: z.number().int().positive(),
    funcao: z.enum(["voz", "expressividade"]),
    operacaoVoz: z.enum(["transcricao", "sintese"]),
    provedorVoz: z.string().trim().min(1),
    provedorExpressividade: z.string().trim().optional(),
  }).strict().safeParse(req.body);
  if (!s.success) { res.status(400).json({ error: "Parâmetros de revalidação inválidos." }); return; }
  const decisao = await revalidarAutorizacaoCamVoice({ ...s.data, ambiente: "teste" });
  res.json(decisao);
});

export default router;
