import type { ParametrosLinha } from "./tipos";

/** VALORES INICIAIS DE ESTUDO. Não são regra clínica. Viajam dentro de cada versão gravada e podem ser editados no painel. */
export const PARAMETROS_PADRAO: Readonly<ParametrosLinha> = Object.freeze({
  limiarObservadoConfianca: 0.7,
  viradaMaximaGraus: 75,
  janelaPreservacaoPontos: 2,
  toleranciaVizinhoMm: 1.5,
  limiteEmbrasuraMm: 3.5,
  fracaoContatoIncisal: 0.3,
  folgaContatoMaxMm: 0.05,
  sobreposicaoMaximaMm: 0.1,
  profundidadeSubgengivalMaxMm: 1.0,
  deslocamentoMaxArrastoMm: 2.0,
  passoMinimoUMm: 0.2,
  concavidadeMaxMm: 1.5,
});
