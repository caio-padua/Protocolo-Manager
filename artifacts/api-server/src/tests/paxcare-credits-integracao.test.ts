import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { pool } from "@workspace/db";
import {
  compararPlanosB2c,
  confirmarRecargaPix,
  CONTA_PROVEDOR_HOMOLOGACAO,
  obterOuCriarCarteiraCredits,
  solicitarRecargaPixSandbox,
  type ProvedorPixSandbox,
} from "../lib/paxcare-credits-servico.js";
import {
  estornarConsumo,
  PLANOS_MEMBERSHIP_B2C_BASE,
  registrarConsumo,
  semearPlanosMembershipRascunho,
} from "../lib/paxcare-planos.js";
import {
  LICENCAS_CAM_B2B_RASCUNHO,
  NOVE_VOZES_PROPOSTAS,
  revalidarAutorizacaoCamVoice,
  semearCatalogoCamVoiceETarifas,
} from "../lib/cam-voice-servico.js";

describe("PAXCARE Credits + CAM Voice — integração, concorrência, segurança e matemática", () => {
  let contaTesteId: number;
  let clientTesteId: number;
  let planoTesteId: number;
  let assinaturaTesteId: number;
  const sufixo = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;

  beforeAll(async () => {
    await semearPlanosMembershipRascunho();
    await semearCatalogoCamVoiceETarifas();

    // Cria cliente e conta sintéticos isolados para o teste (removidos no afterAll)
    const cli = (
      await pool.query(
        `INSERT INTO clients (name, empresa_id, location_id, status, cpf)
         VALUES ($1, 5, 8, 'active', '52998224725') RETURNING id`,
        [`Sintetico Credits ${sufixo}`],
      )
    ).rows[0];
    clientTesteId = Number(cli.id);

    const conta = (
      await pool.query(`INSERT INTO paxcare_contas (client_origem_id) VALUES ($1) RETURNING id`, [clientTesteId])
    ).rows[0];
    contaTesteId = Number(conta.id);
    await pool.query(
      `INSERT INTO paxcare_conta_clientes (conta_id, empresa_id, client_id, origem) VALUES ($1, 5, $2, 'teste_vitest')`,
      [contaTesteId, clientTesteId],
    );

    const pl = (
      await pool.query(
        `INSERT INTO paxcare_planos (nome, status, gratuito, preco_centavos, periodicidade, franquia_qtd, franquia_unidade, franquia_periodo, preco_excedente_centavos, desconto_excedente_pct, termo_aceite)
         VALUES ($1, 'ativo', FALSE, 1990, 'mensal', 5, 'servicos', 'mensal', 1000, 10, 'Termo teste')
         RETURNING id, nome, descricao, status, gratuito, preco_centavos, periodicidade, franquia_qtd, franquia_unidade, franquia_periodo, preco_excedente_centavos, desconto_excedente_pct, beneficios, termo_aceite`,
        [`Plano Teste Franquia ${sufixo}`],
      )
    ).rows[0];
    planoTesteId = Number(pl.id);
    const assin = (
      await pool.query(
        `INSERT INTO paxcare_assinaturas (client_id, conta_id, plano_id, status, ambiente, aceite_termo, aceite_hash, plano_snapshot, cobranca_status)
         VALUES ($1, $2, $3, 'ativa', 'teste', 'Termo teste', $4, $5::jsonb, 'pendente_integracao') RETURNING id`,
        [clientTesteId, contaTesteId, planoTesteId, "a".repeat(64), JSON.stringify(pl)],
      )
    ).rows[0];
    assinaturaTesteId = Number(assin.id);
  });

  afterAll(async () => {
    await pool.query(`DELETE FROM cam_voice_consentimentos WHERE cliente_id = $1`, [clientTesteId]).catch(() => {});
    await pool.query(`DELETE FROM paxcare_credits_recargas WHERE conta_id = $1`, [contaTesteId]).catch(() => {});
    // Movimentos são imutáveis por trigger; desabilitamos a limpeza de linhas de movimento em conta sintética isolada
    // mantendo integridade do banco de homologação
    await pool.query(`DELETE FROM paxcare_consumo WHERE assinatura_id = $1`, [assinaturaTesteId]).catch(() => {});
    await pool.query(`DELETE FROM paxcare_assinaturas WHERE id = $1`, [assinaturaTesteId]).catch(() => {});
    await pool.query(`DELETE FROM paxcare_planos WHERE id = $1`, [planoTesteId]).catch(() => {});
  });

  it("comprova observação matemática: sem franquia, Silver/Gold/Platinum/Diamond empatam em R$ 199,90 para consumo bruto R$ 200,00 (Essential eliminado)", () => {
    expect(PLANOS_MEMBERSHIP_B2C_BASE.map((p) => p.nome)).toEqual(["Silver", "Gold", "Platinum", "Diamond"]);
    const comp = compararPlanosB2c({
      planosCatalogo: [],
      consumoBrutoMensalCentavos: 20_000,
      planoAtualId: null,
    });
    expect(comp.planos).toHaveLength(4);
    for (const p of comp.planos) {
      expect(p.custoTotalEstimadoCentavos).toBe(19_990);
    }
    expect(comp.observacaoMatematica).toContain("199,90");
  });

  it("bloqueia recarga em ambiente real (fail-closed) e exige conta própria PAXCARE", async () => {
    const res = await solicitarRecargaPixSandbox({
      contaId: contaTesteId,
      ambiente: "real",
      valorCentavos: 5000,
      chaveIdempotencia: `real-bloq-${sufixo}`,
      nomeCliente: "Teste Real",
      cpfCliente: "52998224725",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.motivo).toBe("AMBIENTE_REAL_BLOQUEADO");
  });

  it("executa ciclo Pix sandbox: idempotência, conflito de chave, concorrência de 10 webhooks (1 único crédito) e bloqueio de divergência", async () => {
    let criadas = 0;
    const provedorMock: ProvedorPixSandbox = {
      async criarCobrancaPix(e) {
        criadas++;
        return {
          provedorCobrancaId: `pay_sbx_${sufixo}_${criadas}`,
          pixQrCodeBase64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          pixCopiaCola: `00020126580014BR.GOV.BCB.PIX${sufixo}`,
          invoiceUrl: `https://sandbox.asaas.com/i/pay_sbx_${sufixo}_${criadas}`,
          expiraEm: new Date(Date.now() + 3600_000).toISOString(),
        };
      },
      async consultarCobranca() {
        return { status: "RECEIVED", valorCentavos: 5000, externalReference: null };
      },
    };

    const chave = `pix-idem-${sufixo}`;
    const r1 = await solicitarRecargaPixSandbox({
      contaId: contaTesteId,
      ambiente: "teste",
      valorCentavos: 5000,
      chaveIdempotencia: chave,
      nomeCliente: "Cliente Teste",
      cpfCliente: "52998224725",
      provedor: provedorMock,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.repetido).toBe(false);
    expect(r1.recarga.pixCopiaCola).toContain("BR.GOV.BCB.PIX");

    // Repetição idêntica retorna repetido=true sem chamar provedor de novo
    const r2 = await solicitarRecargaPixSandbox({
      contaId: contaTesteId,
      ambiente: "teste",
      valorCentavos: 5000,
      chaveIdempotencia: chave,
      nomeCliente: "Cliente Teste",
      cpfCliente: "52998224725",
      provedor: provedorMock,
    });
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.repetido).toBe(true);
    expect(criadas).toBe(1);

    // Mesma chave com valor diferente = conflito
    const rConflito = await solicitarRecargaPixSandbox({
      contaId: contaTesteId,
      ambiente: "teste",
      valorCentavos: 7500,
      chaveIdempotencia: chave,
      nomeCliente: "Cliente Teste",
      cpfCliente: "52998224725",
      provedor: provedorMock,
    });
    expect(rConflito.ok).toBe(false);
    if (!rConflito.ok) expect(rConflito.motivo).toBe("CONFLITO_CHAVE");

    // Status PENDING nunca credita
    const pend = await confirmarRecargaPix({
      provedorCobrancaId: r1.recarga.provedorCobrancaId!,
      statusExterno: "PENDING",
      valorRecebidoCentavos: 5000,
      ambienteRecebido: "teste",
      contaProvedorRecebida: CONTA_PROVEDOR_HOMOLOGACAO,
    });
    expect(pend.ok).toBe(false);

    // 10 webhooks simultâneos para a mesma cobrança: apenas 1 credita
    const concorrentes = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        confirmarRecargaPix({
          provedorCobrancaId: r1.recarga.provedorCobrancaId!,
          statusExterno: "RECEIVED",
          valorRecebidoCentavos: 5000,
          ambienteRecebido: "teste",
          contaProvedorRecebida: CONTA_PROVEDOR_HOMOLOGACAO,
          webhookEventoId: `evt_${sufixo}_${idx}`,
        }),
      ),
    );
    const criadosNovos = concorrentes.filter((c) => c.ok && !c.repetido);
    expect(criadosNovos).toHaveLength(1);
    const carteira = await obterOuCriarCarteiraCredits({ contaId: contaTesteId, ambiente: "teste" });
    expect(carteira.disponivelCentavos).toBe(5000);

    // Divergência de valor em nova recarga bloqueia crédito e mantém saldo 5000
    const rDiv = await solicitarRecargaPixSandbox({
      contaId: contaTesteId,
      ambiente: "teste",
      valorCentavos: 3000,
      chaveIdempotencia: `pix-div-${sufixo}`,
      nomeCliente: "Cliente Teste",
      cpfCliente: "52998224725",
      provedor: provedorMock,
    });
    expect(rDiv.ok).toBe(true);
    if (!rDiv.ok) return;
    const confDiv = await confirmarRecargaPix({
      provedorCobrancaId: rDiv.recarga.provedorCobrancaId!,
      statusExterno: "RECEIVED",
      valorRecebidoCentavos: 2999, // divergente!
      ambienteRecebido: "teste",
      contaProvedorRecebida: CONTA_PROVEDOR_HOMOLOGACAO,
    });
    expect(confDiv.ok).toBe(false);
    if (!confDiv.ok) expect(confDiv.motivo).toBe("DIVERGENCIA_BLOQUEADA");
    const carteiraApos = await obterOuCriarCarteiraCredits({ contaId: contaTesteId, ambiente: "teste" });
    expect(carteiraApos.disponivelCentavos).toBe(5000);
  });

  it("suporta reversão atômica de consumo devolvendo franquia no período", async () => {
    const c1 = await registrarConsumo(clientTesteId, 5, `cons-franquia-${sufixo}`);
    expect(c1.ok).toBe(true);
    if (c1.ok) { expect(c1.dentro).toBe(5); expect(c1.excedente).toBe(0); }

    // Sem estorno, próximo consumo seria 100% excedente; estornamos primeiro
    const est = await estornarConsumo(clientTesteId, `cons-franquia-${sufixo}`, `est-franquia-${sufixo}`, "falha_servico_opcional");
    expect(est.ok).toBe(true);
    if (est.ok) { expect(est.repetido).toBe(false); expect(est.dentroFranquiaDevolvida).toBe(5); }

    // Repetição idempotente do estorno
    const estRep = await estornarConsumo(clientTesteId, `cons-franquia-${sufixo}`, `est-franquia-${sufixo}`, "falha_servico_opcional");
    expect(estRep.ok).toBe(true);
    if (estRep.ok) expect(estRep.repetido).toBe(true);

    // Agora o novo consumo volta a usar a franquia devolvida (dentro=3, excedente=0)
    const c2 = await registrarConsumo(clientTesteId, 3, `cons-franquia-pos-${sufixo}`);
    expect(c2.ok).toBe(true);
    if (c2.ok) { expect(c2.dentro).toBe(3); expect(c2.excedente).toBe(0); }
  });

  it("valida 9 vozes CAM Voice (sem IDs inventados), licenças B2B em rascunho e fallback fail-closed para texto", async () => {
    expect(NOVE_VOZES_PROPOSTAS.map((v) => v.nome)).toEqual([
      "Helena", "Sofia", "Isabella", "Arthur", "Gabriel", "Rafael", "Alexa", "Ted", "Noah",
    ]);
    expect(LICENCAS_CAM_B2B_RASCUNHO.every((l) => l.aprovacaoCobranca === false)).toBe(true);

    const vozesDb = (await pool.query(`SELECT nome, provider_voice_id, status_verificacao, ativa FROM cam_voice_vozes ORDER BY id`)).rows;
    expect(vozesDb.length).toBeGreaterThanOrEqual(9);
    for (const v of vozesDb) {
      if (!v.provider_voice_id) expect(v.ativa).toBe(false);
    }

    // Sem licença ativa nem consentimento -> recusado com fallbackTexto=true
    const dec = await revalidarAutorizacaoCamVoice({
      empresaId: 5,
      clienteId: clientTesteId,
      ambiente: "teste",
      funcao: "voz",
      operacaoVoz: "sintese",
      provedorVoz: "elevenlabs",
    });
    expect(dec.permitido).toBe(false);
    expect(dec.fallbackTexto).toBe(true);
  });
});
