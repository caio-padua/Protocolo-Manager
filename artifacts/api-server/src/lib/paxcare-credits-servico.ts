/**
 * Serviço de domínio PAXCARE Credits (B2C) — homologação.
 *
 * Regras invioláveis:
 * - Identidade global derivada da sessão em paxcare_contas (nunca de IDs enviados pelo navegador).
 * - Carteira segregada por (conta_id, entidade_id, ambiente) — totalmente separada de msg_carteira (clínica B2B).
 * - Uma operação = um pagador (cliente_b2c). Recarga antecipada != receita consumida.
 * - Ambiente "real" bloqueado (fail-closed) até autorização jurídico-contábil e conta PAXCARE própria.
 * - Conta PAXMED usada apenas em homologação (conta_provedor_ref = 'paxmed_homologacao').
 * - Atendimento essencial e documentos próprios NUNCA dependem de saldo.
 * - Extrato NUNCA exibe conteúdo clínico.
 */
import { pool } from "@workspace/db";
import { brtISODate } from "./brt.js";
import {
  asaasCreateCharge,
  asaasCreateCustomer,
  asaasGetCharge,
  asaasGetPixQrCode,
  asaasSandboxConfigurado,
} from "./asaas.js";
import { PLANOS_MEMBERSHIP_B2C_BASE, type Plano } from "./paxcare-planos.js";

export type AmbienteCredits = "teste" | "real";
export type CategoriaServicoCredits =
  | "cam_texto"
  | "cam_voice"
  | "cam_voice_plus"
  | "solicitacao"
  | "documento_opcional"
  | "recarga"
  | "ajuste_conciliacao";

export const CATEGORIAS_CONSUMO: readonly CategoriaServicoCredits[] = [
  "cam_texto",
  "cam_voice",
  "cam_voice_plus",
  "solicitacao",
  "documento_opcional",
] as const;

export const ENTIDADE_HOMOLOGACAO_PADRAO_ID = 5; // Instituto Pádua (conta PAXMED apenas para homologação)
export const CONTA_PROVEDOR_HOMOLOGACAO = "paxmed_homologacao";
const LIMITE_CENTAVOS = 2_147_483_647;

export interface ProvedorPixSandbox {
  criarCobrancaPix(entrada: {
    nomeCliente: string;
    cpfCliente: string;
    emailCliente?: string | null;
    valorCentavos: number;
    externalReference: string;
    descricao: string;
  }): Promise<{
    provedorCobrancaId: string;
    pixQrCodeBase64: string | null;
    pixCopiaCola: string | null;
    invoiceUrl: string | null;
    expiraEm: string | null;
  }>;
  consultarCobranca(provedorCobrancaId: string): Promise<{
    status: string;
    valorCentavos: number;
    externalReference: string | null;
  }>;
}

/** Adaptador real do Asaas Sandbox (nunca usa credencial ou URL de produção). */
export const provedorAsaasSandboxReal: ProvedorPixSandbox = {
  async criarCobrancaPix(entrada) {
    const configurado = await asaasSandboxConfigurado();
    if (!configurado) {
      throw Object.assign(
        new Error("Asaas sandbox não configurado no cofre (asaas.sandbox.apiKey ausente)."),
        { codigo: "ASAAS_SANDBOX_NAO_CONFIGURADO" },
      );
    }
    const customer = await asaasCreateCustomer(
      { name: entrada.nomeCliente, cpfCnpj: entrada.cpfCliente, email: entrada.emailCliente ?? null },
      "sandbox",
      { semNotificacao: true },
    );
    const vencimento = brtISODate();
    const charge = await asaasCreateCharge(
      {
        customerId: customer.id,
        value: Number((entrada.valorCentavos / 100).toFixed(2)),
        dueDate: vencimento,
        description: entrada.descricao,
        externalReference: entrada.externalReference,
        billingType: "PIX",
      },
      "sandbox",
    );
    let pixQrCodeBase64: string | null = null;
    let pixCopiaCola: string | null = null;
    let expiraEm: string | null = null;
    try {
      const qr = await asaasGetPixQrCode(charge.id, "sandbox");
      pixQrCodeBase64 = qr.encodedImage ?? null;
      pixCopiaCola = qr.payload ?? null;
      expiraEm = qr.expirationDate ?? null;
    } catch {
      // Cobrança existe no sandbox; QR pode ser consultado posteriormente
    }
    return {
      provedorCobrancaId: charge.id,
      pixQrCodeBase64,
      pixCopiaCola,
      invoiceUrl: charge.invoiceUrl ?? null,
      expiraEm,
    };
  },
  async consultarCobranca(provedorCobrancaId) {
    const c = await asaasGetCharge(provedorCobrancaId, "sandbox");
    return {
      status: String(c.status ?? ""),
      valorCentavos: Math.round(Number(c.value ?? 0) * 100),
      externalReference: c.externalReference ?? null,
    };
  },
};

/** Resolve ou cria a identidade global PAXCARE (paxcare_contas) vinculada ao cliente autenticado. */
export async function resolverContaPaxcareDoCliente(clientId: number): Promise<{
  contaId: number;
  clientId: number;
  empresaId: number;
  nome: string;
  cpf: string | null;
  email: string | null;
} | null> {
  const cli = (
    await pool.query(
      `SELECT id, empresa_id, name, cpf, email FROM clients WHERE id = $1`,
      [clientId],
    )
  ).rows[0];
  if (!cli) return null;

  const vinculo = (
    await pool.query(
      `SELECT conta_id FROM paxcare_conta_clientes WHERE client_id = $1 ORDER BY id ASC LIMIT 1`,
      [clientId],
    )
  ).rows[0];
  if (vinculo) {
    return {
      contaId: Number(vinculo.conta_id),
      clientId: Number(cli.id),
      empresaId: Number(cli.empresa_id ?? ENTIDADE_HOMOLOGACAO_PADRAO_ID),
      nome: String(cli.name ?? "Cliente PAXCARE"),
      cpf: cli.cpf ?? null,
      email: cli.email ?? null,
    };
  }

  const cx = await pool.connect();
  try {
    await cx.query("BEGIN");
    await cx.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`paxcare-conta-cli:${clientId}`]);
    const ja = (
      await cx.query(`SELECT conta_id FROM paxcare_conta_clientes WHERE client_id = $1 LIMIT 1`, [clientId])
    ).rows[0];
    let contaId: number;
    if (ja) {
      contaId = Number(ja.conta_id);
    } else {
      const origem = (
        await cx.query(`SELECT id FROM paxcare_contas WHERE client_origem_id = $1 LIMIT 1`, [clientId])
      ).rows[0];
      if (origem) {
        contaId = Number(origem.id);
      } else {
        const criada = (
          await cx.query(`INSERT INTO paxcare_contas (client_origem_id) VALUES ($1) RETURNING id`, [clientId])
        ).rows[0];
        contaId = Number(criada.id);
      }
      await cx.query(
        `INSERT INTO paxcare_conta_clientes (conta_id, empresa_id, client_id, origem)
         VALUES ($1, $2, $3, 'sessao_credits')
         ON CONFLICT DO NOTHING`,
        [contaId, Number(cli.empresa_id ?? ENTIDADE_HOMOLOGACAO_PADRAO_ID), clientId],
      );
    }
    await cx.query("COMMIT");
    return {
      contaId,
      clientId: Number(cli.id),
      empresaId: Number(cli.empresa_id ?? ENTIDADE_HOMOLOGACAO_PADRAO_ID),
      nome: String(cli.name ?? "Cliente PAXCARE"),
      cpf: cli.cpf ?? null,
      email: cli.email ?? null,
    };
  } catch (err) {
    await cx.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    cx.release();
  }
}

/** Obtém ou cria a carteira PAXCARE Credits segregada por (conta_id, entidade_id, ambiente). */
export async function obterOuCriarCarteiraCredits(params: {
  contaId: number;
  entidadeId?: number;
  ambiente: AmbienteCredits;
}): Promise<{
  id: string;
  contaId: number;
  entidadeId: number;
  entidadeCredoraNome: string;
  contaProvedorRef: string;
  ambiente: AmbienteCredits;
  disponivelCentavos: number;
  reservadoCentavos: number;
}> {
  if (params.ambiente === "real") {
    throw Object.assign(
      new Error("Operação em ambiente real bloqueada até autorização jurídico-contábil e conta PAXCARE própria."),
      { codigo: "OPERACAO_REAL_BLOQUEADA" },
    );
  }
  const entidadeId = params.entidadeId ?? ENTIDADE_HOMOLOGACAO_PADRAO_ID;
  const emp = (await pool.query(`SELECT id, nome FROM empresas WHERE id = $1`, [entidadeId])).rows[0];
  const entidadeNome = emp ? `${String(emp.nome)} (homologação PAXMED)` : "Conta PAXMED (homologação)";

  await pool.query(
    `INSERT INTO paxcare_credits_carteiras
      (conta_id, entidade_id, ambiente, entidade_credora_nome, conta_provedor_ref, pagador_tipo)
     VALUES ($1, $2, $3, $4, $5, 'cliente_b2c')
     ON CONFLICT (conta_id, entidade_id, ambiente) DO NOTHING`,
    [params.contaId, entidadeId, params.ambiente, entidadeNome, CONTA_PROVEDOR_HOMOLOGACAO],
  );
  const row = (
    await pool.query(
      `SELECT id, conta_id, entidade_id, ambiente, disponivel_centavos, reservado_centavos,
              COALESCE(entidade_credora_nome, $4) AS entidade_credora_nome,
              COALESCE(conta_provedor_ref, $5) AS conta_provedor_ref
       FROM paxcare_credits_carteiras
       WHERE conta_id = $1 AND entidade_id = $2 AND ambiente = $3`,
      [params.contaId, entidadeId, params.ambiente, entidadeNome, CONTA_PROVEDOR_HOMOLOGACAO],
    )
  ).rows[0];
  return {
    id: String(row.id),
    contaId: Number(row.conta_id),
    entidadeId: Number(row.entidade_id),
    entidadeCredoraNome: String(row.entidade_credora_nome),
    contaProvedorRef: String(row.conta_provedor_ref),
    ambiente: row.ambiente as AmbienteCredits,
    disponivelCentavos: Number(row.disponivel_centavos),
    reservadoCentavos: Number(row.reservado_centavos),
  };
}

/** Solicita recarga Pix no sandbox Asaas (idempotente por chaveIdempotencia; nunca credita antes da confirmação). */
export async function solicitarRecargaPixSandbox(entrada: {
  contaId: number;
  entidadeId?: number;
  ambiente: AmbienteCredits;
  valorCentavos: number;
  chaveIdempotencia: string;
  nomeCliente: string;
  cpfCliente: string | null;
  emailCliente?: string | null;
  provedor?: ProvedorPixSandbox;
}): Promise<
  | {
      ok: true;
      repetido: boolean;
      recarga: {
        id: string;
        status: string;
        valorCentavos: number;
        provedor: string;
        provedorCobrancaId: string | null;
        pixQrCodeBase64: string | null;
        pixCopiaCola: string | null;
        invoiceUrl: string | null;
        expiraEm: string | null;
        entidadeCredoraNome: string;
        contaProvedorRef: string;
        ambiente: AmbienteCredits;
      };
    }
  | { ok: false; motivo: "AMBIENTE_REAL_BLOQUEADO" | "VALOR_INVALIDO" | "CPF_OBRIGATORIO" | "CONFLITO_CHAVE" | "ASAAS_SANDBOX_NAO_CONFIGURADO" | "ERRO_PROVEDOR"; mensagem: string }
> {
  if (entrada.ambiente === "real") {
    return { ok: false, motivo: "AMBIENTE_REAL_BLOQUEADO", mensagem: "Recarga real bloqueada até autorização jurídico-contábil e conta PAXCARE própria." };
  }
  if (!Number.isSafeInteger(entrada.valorCentavos) || entrada.valorCentavos < 500 || entrada.valorCentavos > 500_000) {
    return { ok: false, motivo: "VALOR_INVALIDO", mensagem: "Valor de recarga em homologação deve ficar entre R$ 5,00 e R$ 5.000,00." };
  }
  const cpfLimpo = (entrada.cpfCliente ?? "").replace(/\D/g, "");
  if (cpfLimpo.length !== 11 && cpfLimpo.length !== 14) {
    return { ok: false, motivo: "CPF_OBRIGATORIO", mensagem: "CPF válido é necessário para gerar cobrança Pix no sandbox Asaas." };
  }
  const chave = entrada.chaveIdempotencia.trim();
  if (!chave || chave.length > 180) {
    return { ok: false, motivo: "VALOR_INVALIDO", mensagem: "Chave de idempotência inválida." };
  }

  const carteira = await obterOuCriarCarteiraCredits({
    contaId: entrada.contaId,
    entidadeId: entrada.entidadeId,
    ambiente: "teste",
  });

  // Verifica idempotência antes de chamar provedor externo
  const existente = (
    await pool.query(
      `SELECT * FROM paxcare_credits_recargas WHERE chave_idempotencia = $1`,
      [chave],
    )
  ).rows[0];
  if (existente) {
    if (
      Number(existente.conta_id) !== entrada.contaId ||
      Number(existente.valor_centavos) !== entrada.valorCentavos ||
      String(existente.ambiente) !== "teste"
    ) {
      return { ok: false, motivo: "CONFLITO_CHAVE", mensagem: "Chave de recarga já utilizada com parâmetros divergentes." };
    }
    return {
      ok: true,
      repetido: true,
      recarga: {
        id: String(existente.id),
        status: String(existente.status),
        valorCentavos: Number(existente.valor_centavos),
        provedor: String(existente.provedor),
        provedorCobrancaId: existente.provedor_cobranca_id ?? null,
        pixQrCodeBase64: existente.pix_qr_code_base64 ?? null,
        pixCopiaCola: existente.pix_copia_cola ?? null,
        invoiceUrl: existente.invoice_url ?? null,
        expiraEm: existente.expira_em ? new Date(existente.expira_em).toISOString() : null,
        entidadeCredoraNome: String(existente.entidade_credora_nome),
        contaProvedorRef: String(existente.conta_provedor_ref),
        ambiente: existente.ambiente as AmbienteCredits,
      },
    };
  }

  const provedor = entrada.provedor ?? provedorAsaasSandboxReal;
  const externalRef = `paxcare_credits:${carteira.id}:${chave}`;
  try {
    const cob = await provedor.criarCobrancaPix({
      nomeCliente: entrada.nomeCliente,
      cpfCliente: cpfLimpo,
      emailCliente: entrada.emailCliente ?? null,
      valorCentavos: entrada.valorCentavos,
      externalReference: externalRef,
      descricao: `PAXCARE Credits [HOMOLOGAÇÃO] — Recarga conta #${entrada.contaId}`,
    });

    const ins = (
      await pool.query(
        `INSERT INTO paxcare_credits_recargas
          (carteira_id, conta_id, entidade_id, ambiente, entidade_credora_nome, conta_provedor_ref, provedor,
           valor_centavos, chave_idempotencia, provedor_cobranca_id, status, pix_qr_code_base64, pix_copia_cola,
           invoice_url, expira_em)
         VALUES ($1,$2,$3,'teste',$4,$5,'asaas_sandbox',$6,$7,$8,'pendente',$9,$10,$11,$12)
         ON CONFLICT (chave_idempotencia) DO NOTHING
         RETURNING *`,
        [
          carteira.id,
          entrada.contaId,
          carteira.entidadeId,
          carteira.entidadeCredoraNome,
          carteira.contaProvedorRef,
          entrada.valorCentavos,
          chave,
          cob.provedorCobrancaId,
          cob.pixQrCodeBase64,
          cob.pixCopiaCola,
          cob.invoiceUrl,
          cob.expiraEm,
        ],
      )
    ).rows[0];

    const rec = ins ?? (await pool.query(`SELECT * FROM paxcare_credits_recargas WHERE chave_idempotencia = $1`, [chave])).rows[0];
    return {
      ok: true,
      repetido: !ins,
      recarga: {
        id: String(rec.id),
        status: String(rec.status),
        valorCentavos: Number(rec.valor_centavos),
        provedor: String(rec.provedor),
        provedorCobrancaId: rec.provedor_cobranca_id ?? null,
        pixQrCodeBase64: rec.pix_qr_code_base64 ?? null,
        pixCopiaCola: rec.pix_copia_cola ?? null,
        invoiceUrl: rec.invoice_url ?? null,
        expiraEm: rec.expira_em ? new Date(rec.expira_em).toISOString() : null,
        entidadeCredoraNome: String(rec.entidade_credora_nome),
        contaProvedorRef: String(rec.conta_provedor_ref),
        ambiente: rec.ambiente as AmbienteCredits,
      },
    };
  } catch (err: any) {
    if (err?.codigo === "ASAAS_SANDBOX_NAO_CONFIGURADO") {
      return { ok: false, motivo: "ASAAS_SANDBOX_NAO_CONFIGURADO", mensagem: err.message };
    }
    // Registra operação incerta para impedir repetição cega
    await pool.query(
      `INSERT INTO paxcare_credits_recargas
        (carteira_id, conta_id, entidade_id, ambiente, entidade_credora_nome, conta_provedor_ref, provedor,
         valor_centavos, chave_idempotencia, status, erro_detalhe)
       VALUES ($1,$2,$3,'teste',$4,$5,'asaas_sandbox',$6,$7,'incerta',$8)
       ON CONFLICT (chave_idempotencia) DO NOTHING`,
      [
        carteira.id,
        entrada.contaId,
        carteira.entidadeId,
        carteira.entidadeCredoraNome,
        carteira.contaProvedorRef,
        entrada.valorCentavos,
        chave,
        String(err?.message ?? "Falha no provedor sandbox").slice(0, 300),
      ],
    );
    return { ok: false, motivo: "ERRO_PROVEDOR", mensagem: "Não foi possível confirmar a criação da recarga Pix no sandbox. Consulte a conciliação antes de repetir." };
  }
}

/**
 * Confirma e credita uma recarga Pix via webhook autenticado ou conciliação explícita.
 * Bloqueia crédito em caso de cobrança desconhecida, pendente, valor divergente, conta ou ambiente errado.
 */
export async function confirmarRecargaPix(entrada: {
  provedorCobrancaId: string;
  statusExterno: string;
  valorRecebidoCentavos: number;
  ambienteRecebido: AmbienteCredits;
  contaProvedorRecebida: string;
  webhookEventoId?: string | null;
}): Promise<
  | { ok: true; repetido: boolean; carteiraId: string; disponivelCentavos: number; movimentoId: string }
  | { ok: false; motivo: "AMBIENTE_BLOQUEADO" | "NAO_ENCONTRADA" | "NAO_CONFIRMADA" | "DIVERGENCIA_BLOQUEADA" | "LIMITE_EXCEDIDO"; detalhe: string }
> {
  if (entrada.ambienteRecebido === "real") {
    return { ok: false, motivo: "AMBIENTE_BLOQUEADO", detalhe: "Crédito em ambiente real está bloqueado." };
  }
  const st = entrada.statusExterno.toUpperCase();
  if (st !== "RECEIVED" && st !== "CONFIRMED") {
    return { ok: false, motivo: "NAO_CONFIRMADA", detalhe: `Status externo '${st}' não autoriza crédito.` };
  }

  const cx = await pool.connect();
  let descartar = false;
  try {
    await cx.query("BEGIN");
    const rec = (
      await cx.query(
        `SELECT * FROM paxcare_credits_recargas
         WHERE provedor = 'asaas_sandbox' AND provedor_cobranca_id = $1
         FOR UPDATE`,
        [entrada.provedorCobrancaId],
      )
    ).rows[0];
    if (!rec) {
      await cx.query("ROLLBACK");
      return { ok: false, motivo: "NAO_ENCONTRADA", detalhe: "Cobrança desconhecida no livro de recargas PAXCARE Credits." };
    }
    if (rec.status === "confirmada" && rec.movimento_id) {
      const cart = (await cx.query(`SELECT disponivel_centavos FROM paxcare_credits_carteiras WHERE id = $1`, [rec.carteira_id])).rows[0];
      await cx.query("ROLLBACK");
      return {
        ok: true,
        repetido: true,
        carteiraId: String(rec.carteira_id),
        disponivelCentavos: Number(cart?.disponivel_centavos ?? 0),
        movimentoId: String(rec.movimento_id),
      };
    }
    // Verificação estrita de ambiente, conta recebedora e valor exato
    if (
      String(rec.ambiente) !== entrada.ambienteRecebido ||
      String(rec.conta_provedor_ref) !== entrada.contaProvedorRecebida ||
      Number(rec.valor_centavos) !== entrada.valorRecebidoCentavos
    ) {
      const motivoDiv = `Divergência detectada: esperado(amb=${rec.ambiente},conta=${rec.conta_provedor_ref},valor=${rec.valor_centavos}) recebido(amb=${entrada.ambienteRecebido},conta=${entrada.contaProvedorRecebida},valor=${entrada.valorRecebidoCentavos})`;
      await cx.query(
        `UPDATE paxcare_credits_recargas SET status='divergente', erro_detalhe=$1, atualizada_em=NOW() WHERE id=$2`,
        [motivoDiv, rec.id],
      );
      await cx.query("COMMIT");
      return { ok: false, motivo: "DIVERGENCIA_BLOQUEADA", detalhe: motivoDiv };
    }

    const cart = (
      await cx.query(
        `SELECT id, disponivel_centavos, reservado_centavos FROM paxcare_credits_carteiras WHERE id = $1 FOR UPDATE`,
        [rec.carteira_id],
      )
    ).rows[0];
    const novoDisp = Number(cart.disponivel_centavos) + Number(rec.valor_centavos);
    const reservado = Number(cart.reservado_centavos);
    if (novoDisp > LIMITE_CENTAVOS) {
      await cx.query("ROLLBACK");
      return { ok: false, motivo: "LIMITE_EXCEDIDO", detalhe: "Saldo excede o limite técnico da carteira." };
    }

    await cx.query(
      `UPDATE paxcare_credits_carteiras SET disponivel_centavos = $1 WHERE id = $2`,
      [novoDisp, cart.id],
    );
    const chaveMov = `recarga:${rec.id}:${entrada.provedorCobrancaId}`;
    const mov = (
      await cx.query(
        `INSERT INTO paxcare_credits_movimentos
          (carteira_id, reserva_id, chave, natureza, valor_centavos, disponivel_apos_centavos, reservado_apos_centavos,
           categoria_servico, canal, unidades, preco_tabela_centavos, franquia_abatida, desconto_centavos,
           comprovante_ref, recarga_id, entidade_credora_nome, conta_provedor_ref, estado_operacao)
         VALUES ($1, NULL, $2, 'credito_recarga', $3, $4, $5, 'recarga', 'pix', 1, $3, 0, 0, $6, $7, $8, $9, 'confirmado')
         RETURNING id`,
        [
          cart.id,
          chaveMov,
          Number(rec.valor_centavos),
          novoDisp,
          reservado,
          entrada.provedorCobrancaId,
          rec.id,
          String(rec.entidade_credora_nome),
          String(rec.conta_provedor_ref),
        ],
      )
    ).rows[0];

    await cx.query(
      `UPDATE paxcare_credits_recargas
       SET status='confirmada', confirmada_em=NOW(), conciliada_em=NOW(), movimento_id=$1,
           webhook_evento_id=COALESCE($2, webhook_evento_id), atualizada_em=NOW()
       WHERE id=$3`,
      [mov.id, entrada.webhookEventoId ?? null, rec.id],
    );
    await cx.query("COMMIT");
    return {
      ok: true,
      repetido: false,
      carteiraId: String(cart.id),
      disponivelCentavos: novoDisp,
      movimentoId: String(mov.id),
    };
  } catch (err) {
    descartar = true;
    await cx.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    cx.release(descartar);
  }
}

/** Calcula comparador dinâmico dos 4 planos B2C (Silver/Gold/Platinum/Diamond) com base no consumo real do cliente. */
export function compararPlanosB2c(entrada: {
  planosCatalogo: Plano[];
  consumoBrutoMensalCentavos: number;
  planoAtualId: number | null;
}) {
  const basePlanos = entrada.planosCatalogo.length > 0
    ? entrada.planosCatalogo.map((p) => ({
        id: p.id,
        nome: p.nome,
        status: p.status,
        mensalidadeCentavos: p.gratuito ? 0 : (p.preco_centavos ?? 0),
        descontoPct: p.desconto_excedente_pct === null ? 0 : Number(p.desconto_excedente_pct),
        franquiaQtd: p.franquia_qtd,
        franquiaUnidade: p.franquia_unidade,
      }))
    : PLANOS_MEMBERSHIP_B2C_BASE.map((p, idx) => ({
        id: -(idx + 1),
        nome: p.nome,
        status: "rascunho" as const,
        mensalidadeCentavos: p.precoCentavos,
        descontoPct: p.descontoExcedentePct,
        franquiaQtd: null as number | null,
        franquiaUnidade: null as string | null,
      }));

  const consumoBruto = Math.max(0, Math.round(entrada.consumoBrutoMensalCentavos));
  const comparacao = basePlanos.map((p) => {
    const descontoCentavos = Math.round((consumoBruto * p.descontoPct) / 100);
    const consumoLiquidoCentavos = consumoBruto - descontoCentavos;
    const custoTotalEstimadoCentavos = p.mensalidadeCentavos + consumoLiquidoCentavos;
    const economiaVsSemPlanoCentavos = consumoBruto - custoTotalEstimadoCentavos;
    return {
      ...p,
      consumoBrutoCentavos: consumoBruto,
      descontoEstimadoCentavos: descontoCentavos,
      consumoLiquidoCentavos,
      custoTotalEstimadoCentavos,
      economiaVsSemPlanoCentavos,
      atual: entrada.planoAtualId !== null && p.id === entrada.planoAtualId,
    };
  });

  // Sugestão transparente (somente quando há consumo real > 0 e existe ganho líquido positivo)
  const melhor = comparacao.length
    ? comparacao.reduce((acc, cur) => (cur.custoTotalEstimadoCentavos < acc.custoTotalEstimadoCentavos ? cur : acc))
    : null;
  const atualItem = comparacao.find((c) => c.atual) ?? null;
  let sugestao: {
    tipo: "upgrade" | "downgrade" | "manter" | "sem_consumo";
    planoSugeridoNome: string | null;
    economiaMensalEstimadaCentavos: number;
    exigeAceite: true;
  } = { tipo: "sem_consumo", planoSugeridoNome: null, economiaMensalEstimadaCentavos: 0, exigeAceite: true };

  if (consumoBruto > 0 && melhor) {
    const custoAtual = atualItem ? atualItem.custoTotalEstimadoCentavos : consumoBruto;
    const ganho = custoAtual - melhor.custoTotalEstimadoCentavos;
    if (ganho > 0 && (!atualItem || melhor.id !== atualItem.id)) {
      sugestao = {
        tipo: !atualItem || melhor.mensalidadeCentavos > atualItem.mensalidadeCentavos ? "upgrade" : "downgrade",
        planoSugeridoNome: melhor.nome,
        economiaMensalEstimadaCentavos: ganho,
        exigeAceite: true,
      };
    } else {
      sugestao = { tipo: "manter", planoSugeridoNome: atualItem?.nome ?? null, economiaMensalEstimadaCentavos: 0, exigeAceite: true };
    }
  }

  return {
    baseConsumoBrutoCentavos: consumoBruto,
    observacaoMatematica:
      "Sem franquia incluída e com uso homogêneo elegível, os quatro planos (Silver, Gold, Platinum e Diamond) empatam exatamente em R$ 199,90 para consumo bruto de R$ 200,00. Franquias e diferenciais de Gold e Platinum permanecem configuráveis e sujeitos à aprovação do CEO.",
    planos: comparacao,
    sugestao,
  };
}

/** Constrói a série diária em BRT (todos os dias e somente dias ativos) + barras horizontais por serviço. */
export async function resumirPainelCredits(params: {
  contaId: number;
  clientId: number;
  entidadeId?: number;
  ambiente: AmbienteCredits;
  dias?: number;
}) {
  const dias = Math.min(Math.max(params.dias ?? 30, 7), 90);
  const carteira = await obterOuCriarCarteiraCredits({
    contaId: params.contaId,
    entidadeId: params.entidadeId,
    ambiente: params.ambiente,
  });

  const hojeBrt = brtISODate();
  const baseMs = new Date(`${hojeBrt}T12:00:00-03:00`).getTime();
  const inicioIso = brtISODate(new Date(baseMs - (dias - 1) * 86_400_000));

  const movs = (
    await pool.query(
      `SELECT natureza, categoria_servico, canal, valor_centavos, preco_tabela_centavos,
              desconto_centavos, franquia_abatida, unidades,
              to_char(criado_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS dia_brt
       FROM paxcare_credits_movimentos
       WHERE carteira_id = $1
         AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date >= $2::date
       ORDER BY criado_em ASC`,
      [carteira.id, inicioIso],
    )
  ).rows;

  const porDia = new Map<string, { data: string; consumoCentavos: number; recargaCentavos: number; operacoes: number }>();
  for (let i = dias - 1; i >= 0; i--) {
    const d = brtISODate(new Date(baseMs - i * 86_400_000));
    porDia.set(d, { data: d, consumoCentavos: 0, recargaCentavos: 0, operacoes: 0 });
  }

  const porServicoMap = new Map<string, { categoria: string; unidades: number; valorCentavos: number; descontoCentavos: number }>();
  for (const cat of CATEGORIAS_CONSUMO) {
    porServicoMap.set(cat, { categoria: cat, unidades: 0, valorCentavos: 0, descontoCentavos: 0 });
  }

  let consumoMensalCentavos = 0;
  let recargasAntecipadasCentavos = 0;
  let economiaRealCentavos = 0;
  let consumoBrutoCentavos = 0;

  for (const m of movs) {
    const dia = porDia.get(String(m.dia_brt));
    const val = Number(m.valor_centavos ?? 0);
    const desc = Number(m.desconto_centavos ?? 0);
    const tab = Number(m.preco_tabela_centavos ?? val);
    const unid = Number(m.unidades ?? 1);
    const nat = String(m.natureza);
    const cat = String(m.categoria_servico ?? "cam_texto");

    if (nat === "credito_recarga") {
      recargasAntecipadasCentavos += val;
      if (dia) { dia.recargaCentavos += val; dia.operacoes += 1; }
    } else if (nat === "liquidacao") {
      consumoMensalCentavos += val;
      consumoBrutoCentavos += tab;
      economiaRealCentavos += desc;
      if (dia) { dia.consumoCentavos += val; dia.operacoes += 1; }
      const s = porServicoMap.get(cat) ?? { categoria: cat, unidades: 0, valorCentavos: 0, descontoCentavos: 0 };
      s.unidades += unid;
      s.valorCentavos += val;
      s.descontoCentavos += desc;
      porServicoMap.set(cat, s);
    } else if (nat === "estorno") {
      consumoMensalCentavos = Math.max(0, consumoMensalCentavos - val);
      economiaRealCentavos = Math.max(0, economiaRealCentavos - desc);
      if (dia) { dia.consumoCentavos = Math.max(0, dia.consumoCentavos - val); }
      const s = porServicoMap.get(cat);
      if (s) {
        s.unidades = Math.max(0, s.unidades - unid);
        s.valorCentavos = Math.max(0, s.valorCentavos - val);
        s.descontoCentavos = Math.max(0, s.descontoCentavos - desc);
      }
    }
  }

  const todosDias = [...porDia.values()];
  const diasAtivos = todosDias.filter((d) => d.consumoCentavos > 0 || d.recargaCentavos > 0);
  const porServico = [...porServicoMap.values()];

  const planosRows = (await pool.query(`SELECT * FROM paxcare_planos ORDER BY ordem ASC, id ASC`)).rows as Plano[];
  const assin = (
    await pool.query(
      `SELECT id, plano_id, aceite_em, plano_snapshot, cobranca_status, ambiente
       FROM paxcare_assinaturas
       WHERE (conta_id = $1 OR client_id = $2) AND status = 'ativa'
       ORDER BY id DESC LIMIT 1`,
      [params.contaId, params.clientId],
    )
  ).rows[0];

  const comparador = compararPlanosB2c({
    planosCatalogo: planosRows,
    consumoBrutoMensalCentavos: consumoBrutoCentavos,
    planoAtualId: assin ? Number(assin.plano_id) : null,
  });

  const recargasPendentes = (
    await pool.query(
      `SELECT id, valor_centavos, status, pix_qr_code_base64, pix_copia_cola, invoice_url, expira_em, criada_em
       FROM paxcare_credits_recargas
       WHERE carteira_id = $1 AND status IN ('pendente', 'incerta')
       ORDER BY id DESC LIMIT 5`,
      [carteira.id],
    )
  ).rows;

  return {
    carteira,
    sandboxConfigurado: await asaasSandboxConfigurado(),
    resumoPeriodo: {
      dias,
      consumoMensalCentavos,
      recargasAntecipadasCentavos,
      economiaRealCentavos,
      consumoBrutoCentavos,
      garantiaAssistencial: "Atendimento essencial e acesso aos seus documentos próprios permanecem disponíveis mesmo sem saldo.",
    },
    assinaturaAtual: assin
      ? {
          id: Number(assin.id),
          planoId: Number(assin.plano_id),
          nome: String(assin.plano_snapshot?.nome ?? "Plano"),
          descontoPct: assin.plano_snapshot?.desconto_excedente_pct ?? null,
          cobrancaStatus: String(assin.cobranca_status),
          ambiente: String(assin.ambiente),
          aceiteEm: assin.aceite_em,
        }
      : null,
    serieDiaria: { todosDias, diasAtivos },
    porServico,
    comparador,
    recargasPendentes,
  };
}

/** Extrato paginado sem conteúdo clínico, com filtros por período, canal e serviço. */
export async function consultarExtratoCredits(params: {
  carteiraId: string;
  pagina: number;
  limite: number;
  dias?: number | null;
  canal?: string | null;
  categoriaServico?: string | null;
}) {
  const limite = Math.min(Math.max(params.limite, 1), 100);
  const pagina = Math.max(params.pagina, 1);
  const where: string[] = ["carteira_id = $1"];
  const vals: unknown[] = [params.carteiraId];

  if (params.dias && params.dias > 0) {
    const hojeBrt = brtISODate();
    const baseMs = new Date(`${hojeBrt}T12:00:00-03:00`).getTime();
    const inicio = brtISODate(new Date(baseMs - (params.dias - 1) * 86_400_000));
    vals.push(inicio);
    where.push(`(criado_em AT TIME ZONE 'America/Sao_Paulo')::date >= $${vals.length}::date`);
  }
  if (params.canal) {
    vals.push(params.canal);
    where.push(`canal = $${vals.length}`);
  }
  if (params.categoriaServico) {
    vals.push(params.categoriaServico);
    where.push(`categoria_servico = $${vals.length}`);
  }

  const totalRow = (
    await pool.query(`SELECT COUNT(*)::int AS total FROM paxcare_credits_movimentos WHERE ${where.join(" AND ")}`, vals)
  ).rows[0];
  const total = Number(totalRow?.total ?? 0);

  vals.push(limite, (pagina - 1) * limite);
  const rows = (
    await pool.query(
      `SELECT id, natureza, categoria_servico, canal, unidades, preco_tabela_centavos,
              franquia_abatida, desconto_centavos, valor_centavos, disponivel_apos_centavos,
              reservado_apos_centavos, estado_operacao, comprovante_ref, entidade_credora_nome,
              conta_provedor_ref, criado_em
       FROM paxcare_credits_movimentos
       WHERE ${where.join(" AND ")}
       ORDER BY id DESC
       LIMIT $${vals.length - 1} OFFSET $${vals.length}`,
      vals,
    )
  ).rows;

  return {
    pagina,
    limite,
    total,
    temProxima: pagina * limite < total,
    itens: rows.map((r) => ({
      id: String(r.id),
      natureza: String(r.natureza),
      categoriaServico: r.categoria_servico ?? "nao_informado",
      canal: r.canal ?? "app",
      unidades: r.unidades === null ? 1 : Number(r.unidades),
      precoTabelaCentavos: r.preco_tabela_centavos === null ? null : Number(r.preco_tabela_centavos),
      franquiaAbatida: Number(r.franquia_abatida ?? 0),
      descontoCentavos: Number(r.desconto_centavos ?? 0),
      valorCentavos: Number(r.valor_centavos),
      disponivelAposCentavos: Number(r.disponivel_apos_centavos),
      reservadoAposCentavos: Number(r.reservado_apos_centavos),
      estado: String(r.estado_operacao ?? "confirmado"),
      comprovanteRef: r.comprovante_ref ?? null,
      entidadeCredoraNome: r.entidade_credora_nome ?? null,
      criadoEm: new Date(r.criado_em).toISOString(),
    })),
  };
}
