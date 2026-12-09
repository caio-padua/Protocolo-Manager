/**
 * Serviço de CAM Voice (homologação):
 * - Catálogo das 9 vozes propostas (sem inventar IDs de provedor nem amostras falsas).
 * - Licenças CAM B2B em rascunho (níveis substitutivos, não aprovados para cobrança).
 * - Consentimento específico individual e revalidação fail-closed antes de cada execução externa.
 * - Fallback automático para CAM Texto sem prejudicar atendimento textual.
 * - Proibido diagnóstico emocional ou persuasão comercial por voz.
 */
import { pool } from "@workspace/db";
import { avaliarPoliticaVoice, type DecisaoVoice, type FuncaoVoice } from "./cam-voice-politica.js";

export const NOVE_VOZES_PROPOSTAS = [
  { nome: "Helena", generoVocal: "feminina" as const },
  { nome: "Sofia", generoVocal: "feminina" as const },
  { nome: "Isabella", generoVocal: "feminina" as const },
  { nome: "Arthur", generoVocal: "masculina" as const },
  { nome: "Gabriel", generoVocal: "masculina" as const },
  { nome: "Rafael", generoVocal: "masculina" as const },
  { nome: "Alexa", generoVocal: "feminina" as const },
  { nome: "Ted", generoVocal: "masculina" as const },
  { nome: "Noah", generoVocal: "masculina" as const },
] as const;

/** Proposta B2B em rascunho (NÃO é aprovação de cobrança; níveis substitutivos). */
export const LICENCAS_CAM_B2B_RASCUNHO = [
  { codigo: "CAM.TEXT", nivel: "texto" as const, nome: "CAM Texto", implantacaoCentavos: 19700, mensalidadeCentavos: 9700, aprovacaoCobranca: false },
  { codigo: "CAM.VOICE", nivel: "voice" as const, nome: "CAM Voice", implantacaoCentavos: 49700, mensalidadeCentavos: 19700, aprovacaoCobranca: false },
  { codigo: "CAM.VOICE.PLUS", nivel: "voice_plus" as const, nome: "CAM Voice Plus", implantacaoCentavos: 99700, mensalidadeCentavos: 39700, aprovacaoCobranca: false },
] as const;

/** Tarifas técnicas e B2C semeáveis em rascunho (preço e custo nascem NULL — nunca inventados). */
export const TARIFAS_RASCUNHO_BASE = [
  { codigo: "CAM.TEXT", nome: "CAM Texto (mensagem opcional)", categoria: "cam_texto", unidade: "mensagem" },
  { codigo: "CAM.VOICE", nome: "CAM Voice (áudio/síntese)", categoria: "cam_voice", unidade: "minuto" },
  { codigo: "CAM.VOICE.PLUS", nome: "CAM Voice Plus (expressividade)", categoria: "cam_voice_plus", unidade: "minuto" },
  { codigo: "SOLICITACAO.OPCIONAL", nome: "Solicitação opcional no app", categoria: "solicitacao", unidade: "solicitacao" },
  { codigo: "DOCUMENTO.OPCIONAL", nome: "Documento opcional sob demanda", categoria: "documento_opcional", unidade: "documento" },
  { codigo: "STT.SECONDS", nome: "Transcrição de voz (STT)", categoria: "tecnico", unidade: "segundo" },
  { codigo: "TTS.CHARS", nome: "Síntese de voz (TTS)", categoria: "tecnico", unidade: "caractere" },
  { codigo: "PROSODY.SECONDS", nome: "Análise acústica / prosódia", categoria: "tecnico", unidade: "segundo" },
] as const;

/** Semeia as 9 vozes e tarifas em rascunho sem sobrescrever edições existentes. */
export async function semearCatalogoCamVoiceETarifas(): Promise<{ vozesInseridas: number; tarifasInseridas: number }> {
  let vozesInseridas = 0;
  for (const v of NOVE_VOZES_PROPOSTAS) {
    const r = await pool.query(
      `INSERT INTO cam_voice_vozes (nome, genero_vocal, idioma, status_verificacao, ativa)
       VALUES ($1, $2, 'pt-BR', 'pendente_verificacao_provedor', FALSE)
       ON CONFLICT (nome) DO NOTHING
       RETURNING id`,
      [v.nome, v.generoVocal],
    );
    if (r.rows.length > 0) vozesInseridas++;
  }
  let tarifasInseridas = 0;
  for (const t of TARIFAS_RASCUNHO_BASE) {
    const r = await pool.query(
      `INSERT INTO paxcare_credits_tarifas
        (codigo_servico, nome, categoria, unidade, versao, status, preco_tabela_centavos, custo_estimado_microrreais, custo_conciliado_centavos, margem_minima_pct, ambiente)
       VALUES ($1, $2, $3, $4, 1, 'rascunho', NULL, NULL, NULL, NULL, 'teste')
       ON CONFLICT (codigo_servico, versao, ambiente) DO NOTHING
       RETURNING id`,
      [t.codigo, t.nome, t.categoria, t.unidade],
    );
    if (r.rows.length > 0) tarifasInseridas++;
  }
  return { vozesInseridas, tarifasInseridas };
}

/**
 * Revalida no banco (fail-closed) licença única vigente + consentimento específico do cliente
 * imediatamente antes de qualquer chamada externa de voz/expressividade.
 * Se negado, o chamador deve executar fallback automático para CAM Texto.
 */
export async function revalidarAutorizacaoCamVoice(entrada: {
  empresaId: number;
  clienteId: number;
  ambiente: "teste" | "real";
  funcao: FuncaoVoice;
  operacaoVoz: "transcricao" | "sintese";
  provedorVoz: string;
  provedorExpressividade?: string;
  instanteMs?: number;
}): Promise<DecisaoVoice & { fallbackTexto: boolean }> {
  const licencas = (
    await pool.query(
      `SELECT empresa_id, ambiente, nivel, status, voz_ativa, expressividade_ativa,
              privacidade_voz_aprovada, privacidade_expressividade_aprovada,
              vigencia_inicio, vigencia_fim
       FROM cam_voice_licencas
       WHERE empresa_id = $1 AND ambiente = $2 AND status = 'ativa'`,
      [entrada.empresaId, entrada.ambiente],
    )
  ).rows;

  const lic = licencas.length === 1 ? licencas[0] : null;
  const consentRows = (
    await pool.query(
      `SELECT empresa_id, cliente_id, ambiente, provedor, finalidade, status, inicio_em, fim_em
       FROM cam_voice_consentimentos
       WHERE empresa_id = $1 AND cliente_id = $2 AND ambiente = $3`,
      [entrada.empresaId, entrada.clienteId, entrada.ambiente],
    )
  ).rows;

  const decisao = avaliarPoliticaVoice(entrada.funcao, {
    empresaId: entrada.empresaId,
    clienteId: entrada.clienteId,
    ambiente: entrada.ambiente,
    instanteMs: entrada.instanteMs ?? Date.now(),
    licencaUnicaConfirmada: licencas.length === 1,
    operacaoVoz: entrada.operacaoVoz,
    provedorVoz: entrada.provedorVoz,
    provedorExpressividade: entrada.provedorExpressividade ?? "",
    licenca: lic
      ? {
          empresaId: Number(lic.empresa_id),
          ambiente: lic.ambiente,
          nivel: lic.nivel,
          status: lic.status,
          inicioMs: lic.vigencia_inicio ? new Date(lic.vigencia_inicio).getTime() : 0,
          fimMs: lic.vigencia_fim ? new Date(lic.vigencia_fim).getTime() : 0,
        }
      : null,
    vozAtiva: Boolean(lic?.voz_ativa),
    expressividadeAtiva: Boolean(lic?.expressividade_ativa),
    privacidadeVozAprovada: Boolean(lic?.privacidade_voz_aprovada),
    privacidadeExpressividadeAprovada: Boolean(lic?.privacidade_expressividade_aprovada),
    consentimentos: consentRows.map((c) => ({
      empresaId: Number(c.empresa_id),
      clienteId: Number(c.cliente_id),
      ambiente: c.ambiente,
      provedor: String(c.provedor),
      finalidade: c.finalidade,
      status: c.status,
      inicioMs: new Date(c.inicio_em).getTime(),
      fimMs: c.fim_em ? new Date(c.fim_em).getTime() : null,
    })),
  });

  return { ...decisao, fallbackTexto: !decisao.permitido };
}
