// Linha Única 3D — tipos do motor puro (TypeScript sem rede, banco ou navegador).
// Quadro da arcada, em milímetros: u = ao longo da arcada, v = vertical (incisal positivo), z = profundidade vestibular.
// Tudo aqui é ESTUDO. Hipótese (trecho inferido) nunca é tratada como escaneamento.

export interface Superficie {
  /** Profundidade vestibular da superfície no ponto (u, v). */
  z(u: number, v: number): number;
  readonly dominio: { uMin: number; uMax: number; vMin: number; vMax: number };
}

/** Ponto da camada OBSERVADA (travada, vem do scan). Confiança abaixo do limiar = inferido (âmbar). */
export interface PontoObservado { u: number; v: number; z: number; confianca: number }
/** Ponto da camada PROPOSTA (término protético, arrastável). */
export interface PontoTermino { u: number; v: number; z: number }

export interface Papila { id: string; u: number; v: number; z: number; fdis: [number, number] }

export interface Dente {
  fdi: number;
  larguraMm: number;
  alturaCoroaMm: number;
  uCentro: number;
  vIncisal: number;
  /** Quinas incisais proximais (u) usadas para medir contato; início = menor u, fim = maior u. */
  uQuinaInicioIncisal: number;
  uQuinaFimIncisal: number;
  /** Camada observada: imutável por qualquer operação do motor. */
  observado: PontoObservado[];
  /** Camada proposta: o que o protético arrasta. Mesmo comprimento do observado. */
  termino: PontoTermino[];
  /** Ids de papila compartilhada nas extremidades (null = extremidade livre, sem vizinho próximo). */
  papilaInicioId: string | null;
  papilaFimId: string | null;
  /** Profundidade da concavidade aplicada ao término, em mm (0 = sem). */
  concavidadeMm: number;
}

export interface ParametrosLinha {
  /** Confiança mínima para um ponto contar como observado. Abaixo = inferido (âmbar). */
  limiarObservadoConfianca: number;
  /** Maior virada (ângulo entre trechos consecutivos do término), em graus. Acima disso a fresa não segue a linha. */
  viradaMaximaGraus: number;
  /** Quantos pontos do vizinho acompanham a papila (com atenuação). Fora disso o vizinho fica idêntico. */
  janelaPreservacaoPontos: number;
  /** Distância máxima entre extremidades de dentes consecutivos para compartilharem papila. */
  toleranciaVizinhoMm: number;
  /** Distância máxima aceita entre contato e papila antes de sinalizar embrasura aberta. Parâmetro de estudo, não regra clínica. */
  limiteEmbrasuraMm: number;
  /** Fração da altura da coroa, medida a partir da borda incisal, onde fica o ponto de contato. */
  fracaoContatoIncisal: number;
  /** Maior folga aceita entre as quinas proximais no contato. */
  folgaContatoMaxMm: number;
  /** Maior sobreposição aceita entre as quinas proximais no contato. */
  sobreposicaoMaximaMm: number;
  /** Maior deslocamento subgengival do término em relação ao observado confiável. */
  profundidadeSubgengivalMaxMm: number;
  /** Maior deslocamento de uma única ação de arrasto. */
  deslocamentoMaxArrastoMm: number;
  /** Menor passo em u entre pontos consecutivos do término. */
  passoMinimoUMm: number;
  /** Maior concavidade que o término aceita. */
  concavidadeMaxMm: number;
}

export interface CasoLinha {
  chave: string;
  nome: string;
  sintetico: boolean;
  dentes: Dente[];
  papilas: Papila[];
  parametros: ParametrosLinha;
  /** Identifica a superfície usada nas medidas. Só "sintetica-anderson" é recomputável no servidor. */
  superficie: { tipo: string };
}

export type TipoTrecho = "observado" | "inferido";
export interface Trecho { de: number; ate: number; tipo: TipoTrecho; comprimentoMm: number }

export type CodigoFalha =
  | "invade_vizinho" | "ordem_u_invertida" | "passo_u_minimo" | "curvatura_excessiva" | "auto_interseccao"
  | "fora_da_superficie" | "profundidade_subgengival_excessiva" | "papila_desalinhada" | "tamanho_incoerente"
  | "contato_sobreposto" | "contato_com_folga" | "embrasura_aberta" | "valor_nao_finito";

export interface Falha { codigo: CodigoFalha; fdi?: number; indice?: number; detalhe: string }

export interface Contato {
  papilaId: string; fdiA: number; fdiB: number;
  vPapila: number; vContato: number;
  /** vContato - vPapila. */
  distanciaContatoPapilaMm: number;
  /** uQuinaInicio(B) - uQuinaFim(A): positivo = folga, negativo = sobreposição. */
  folgaMm: number;
  estado: "ok" | "embrasura_aberta" | "sobreposicao" | "folga";
}

export interface MedidasTermino {
  comprimentoMm: number;
  curvaturaMaxPorMm: number;
  viradaMaxGraus: number;
  trechoInferidoMm: number;
  trechoObservadoMm: number;
  profundidadeSubgengivalMm: number;
  concavidadeMm: number;
}

export interface Validacao {
  /** Verdadeiro quando NÃO há falha mecânica. Não significa liberado para fabricação. */
  ok: boolean;
  /** Falhas mecânicas (bloqueiam). */
  falhas: Falha[];
  /** Medidas clínicas fora do parâmetro de estudo (informam, não bloqueiam). */
  avisos: Falha[];
  /** Sempre falso enquanto houver item em `naoMedido`. */
  liberadoParaFabricacao: boolean;
  /** O que o motor não consegue medir sem volume ou dado externo. Nunca vira "aprovado". */
  naoMedido: string[];
  contatos: Contato[];
}

export interface Candidata {
  id: string; nome: string; deslocamentoMm: number; concavidadeMm: number;
  termino: PontoTermino[]; medidas: MedidasTermino; falhas: Falha[];
}

export interface RelatorioCorrecao {
  termino: PontoTermino[];
  correcoes: string[];
  falhasAntes: Falha[];
  falhasDepois: Falha[];
  pontosAlterados: number[];
}

export interface ResultadoOperacao {
  caso: CasoLinha;
  /** Avisos e limitações aplicadas (clamps). Vazio = aplicado como pedido. */
  ajustes: string[];
  recusado: string | null;
}
