/**
 * Cálculo puro de uma cotação de uso. Não autoriza, reserva nem debita.
 * A identificação, publicação, aceite e vigência devem ser verificados pelo
 * servidor que integrar este cálculo antes de qualquer operação financeira.
 */
import { calcularConsumo, type Plano } from "./paxcare-planos";

const LIMITE = 2_147_483_647;
const inteiro = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= LIMITE;

export interface CotacaoUso {
  plano: Pick<Plano, "franquia_qtd" | "desconto_excedente_pct">;
  precoTabelaUnitarioCentavos: number;
  usadoNoPeriodo: number;
  quantidade: number;
  /** Custo estimado do uso completo; null significa que ainda é desconhecido. */
  custoTotalCentavos: number | null;
}

export type ResultadoCotacaoUso =
  | { ok: false; motivo: "DADOS_INVALIDOS" | "VALOR_FORA_LIMITE" }
  | {
      ok: true;
      unidadesIncluidas: number;
      unidadesExcedentes: number;
      valorTabelaCentavos: number;
      valorCobradoCentavos: number;
      economiaBrutaCentavos: number;
      custoTotalCentavos: number | null;
      /** Diferença apenas do uso, não a margem líquida do plano. */
      contribuicaoUsoCentavos: number | null;
    };

export function cotarUsoCredits(entrada: CotacaoUso): ResultadoCotacaoUso {
  if (!entrada || typeof entrada !== "object" || !entrada.plano
      || entrada.plano.franquia_qtd === null
      || !inteiro(entrada.precoTabelaUnitarioCentavos) || entrada.precoTabelaUnitarioCentavos === 0
      || !inteiro(entrada.usadoNoPeriodo)
      || !inteiro(entrada.quantidade) || entrada.quantidade === 0
      || !(entrada.custoTotalCentavos === null || inteiro(entrada.custoTotalCentavos))) {
    return { ok: false, motivo: "DADOS_INVALIDOS" };
  }

  const resultado = calcularConsumo({
    franquia_qtd: entrada.plano.franquia_qtd,
    desconto_excedente_pct: entrada.plano.desconto_excedente_pct,
    preco_excedente_centavos: entrada.precoTabelaUnitarioCentavos,
  }, entrada.usadoNoPeriodo, entrada.quantidade);
  if (!resultado.ok) {
    return { ok: false, motivo: resultado.motivo === "VALOR_FORA_LIMITE" ? "VALOR_FORA_LIMITE" : "DADOS_INVALIDOS" };
  }

  const tabela = BigInt(entrada.quantidade) * BigInt(entrada.precoTabelaUnitarioCentavos);
  if (tabela > BigInt(LIMITE)) return { ok: false, motivo: "VALOR_FORA_LIMITE" };
  const valorTabelaCentavos = Number(tabela);
  const valorCobradoCentavos = resultado.valorCentavos ?? 0;
  return {
    ok: true,
    unidadesIncluidas: resultado.dentro,
    unidadesExcedentes: resultado.excedente,
    valorTabelaCentavos,
    valorCobradoCentavos,
    economiaBrutaCentavos: valorTabelaCentavos - valorCobradoCentavos,
    custoTotalCentavos: entrada.custoTotalCentavos,
    contribuicaoUsoCentavos: entrada.custoTotalCentavos === null ? null : valorCobradoCentavos - entrada.custoTotalCentavos,
  };
}

/**
 * Estimativa fracionária em reais de um consumo do fornecedor.
 * É apenas cálculo: não reserva, debita ou comprova custo conciliado.
 * A conversão cambial, a versão e a origem do custo são responsabilidade da
 * integração; tarifa ausente e operação incerta não se convertem em zero.
 * A fração preserva precisão subcentavo: a integração deverá agregar frações
 * e arredondar apenas no fechamento, nunca por chamada.
 */
export function estimarCustoFornecedor(entrada: {
  resultado: "faturavel" | "nao_faturado" | "incerto";
  quantidade: number;
  minimoFaturavel: number;
  unidadesPorPacote: number;
  microrreaisPorPacote: number | null;
}):
  | { ok: false; motivo: "DADOS_INVALIDOS" }
  | { ok: true; unidadesEstimadas: number | null; custoMicrorreais: { numerador: string; denominador: number } | null; situacao: "estimativa" | "nao_faturado" | "incerto" | "custo_nao_informado" } {
  if (!entrada || typeof entrada !== "object"
      || !["faturavel", "nao_faturado", "incerto"].includes(entrada.resultado)
      || !inteiro(entrada.quantidade) || !inteiro(entrada.minimoFaturavel)
      || !inteiro(entrada.unidadesPorPacote) || entrada.unidadesPorPacote === 0
      || !(entrada.microrreaisPorPacote === null
        || (Number.isSafeInteger(entrada.microrreaisPorPacote) && entrada.microrreaisPorPacote > 0)))
    return { ok: false, motivo: "DADOS_INVALIDOS" };
  if (entrada.resultado === "incerto")
    return { ok: true, unidadesEstimadas: null, custoMicrorreais: null, situacao: "incerto" };
  if (entrada.resultado === "nao_faturado")
    return { ok: true, unidadesEstimadas: 0, custoMicrorreais: { numerador: "0", denominador: 1 }, situacao: "nao_faturado" };
  if (entrada.quantidade === 0) return { ok: false, motivo: "DADOS_INVALIDOS" };
  const unidadesEstimadas = Math.max(entrada.quantidade, entrada.minimoFaturavel);
  if (entrada.microrreaisPorPacote === null)
    return { ok: true, unidadesEstimadas, custoMicrorreais: null, situacao: "custo_nao_informado" };
  const numerador = BigInt(unidadesEstimadas) * BigInt(entrada.microrreaisPorPacote);
  return { ok: true, unidadesEstimadas, custoMicrorreais: { numerador: numerador.toString(), denominador: entrada.unidadesPorPacote }, situacao: "estimativa" };
}
