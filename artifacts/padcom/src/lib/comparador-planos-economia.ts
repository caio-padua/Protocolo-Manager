/**
 * Motor puro e determinístico em centavos para comparação de planos:
 * - B2C (PAXCARE Credits): Silver / Gold / Platinum / Diamond (aprovados pelo CEO; Essential eliminado).
 * - B2B (Clínica / Licenciado): Núcleo (Silver) / Operação (Gold) / Automação (Platinum) / Full (Diamond).
 *
 * Regras de integridade:
 * - Todos os cálculos usam inteiros em centavos e BigInt no arredondamento ((num + 5000n) / 10000n),
 *   coerente com artifacts/api-server/src/lib/paxcare-planos.ts.
 * - NUNCA mistura descontos B2C no cálculo B2B.
 * - NUNCA autoriza contratação ou troca de plano pelo simulador.
 * - Separa explicitamente referência hipotética de cenário x extrato real.
 */

export type EstadoBind = "carregando" | "disponivel" | "indisponivel";

export interface FeatureFlagsComparador {
  comparadorB2cAtivo: boolean;
  comparadorB2bAtivo: boolean;
  usarConsumoRealQuandoDisponivel: boolean;
  exibirLicencasCamRascunhoComoInformativo: boolean;
}

export const FEATURE_FLAGS_PADRAO: FeatureFlagsComparador = {
  comparadorB2cAtivo: true,
  comparadorB2bAtivo: true,
  usarConsumoRealQuandoDisponivel: true,
  exibirLicencasCamRascunhoComoInformativo: true,
};

// ============================= B2C (PAXCARE CREDITS) =============================

export interface PlanoB2cEntrada {
  id: number;
  codigo: string;
  nome: string;
  status: string;
  mensalidadeCentavos: number;
  descontoPct: number; // 0..100
  franquiaQtd: number | null;
  franquiaUnidade: string | null;
  beneficios: string[]; // somente cadastrados; nunca inventados
  origemDados: "catalogo_autorizado" | "referencia_aprovada_cenario";
}

export interface ComparadorB2cDatabinds {
  estado: EstadoBind;
  planoVigente: { id: number | null; nome: string | null; mensalidadeCentavos: number | null; descontoPct: number | null };
  consumoReal30dCentavos: number | null;
  consumoReal90dCentavos: number | null;
  tarifaPublicadaDisponivel: boolean;
  franquiaAprovadaDisponivel: boolean;
  descontoAplicadoRealCentavos: number | null;
  economiaRealPeriodoCentavos: number | null;
  saldoDisponivelCentavos: number | null;
  saldoReservadoCentavos: number | null;
  recomendacaoFonte: "consumo_real" | "cenario_editavel";
  flags: FeatureFlagsComparador;
}

/** Referência aprovada pelo CEO para cenário B2C (Essential eliminado; franquias nulas até aprovação). */
export const PLANOS_B2C_REFERENCIA_APROVADA: readonly PlanoB2cEntrada[] = [
  {
    id: -1, codigo: "PAXCARE.SILVER", nome: "Silver", status: "rascunho",
    mensalidadeCentavos: 990, descontoPct: 5, franquiaQtd: null, franquiaUnidade: null,
    beneficios: [], origemDados: "referencia_aprovada_cenario",
  },
  {
    id: -2, codigo: "PAXCARE.GOLD", nome: "Gold", status: "rascunho",
    mensalidadeCentavos: 1990, descontoPct: 10, franquiaQtd: null, franquiaUnidade: null,
    beneficios: [], origemDados: "referencia_aprovada_cenario",
  },
  {
    id: -3, codigo: "PAXCARE.PLATINUM", nome: "Platinum", status: "rascunho",
    mensalidadeCentavos: 3990, descontoPct: 20, franquiaQtd: null, franquiaUnidade: null,
    beneficios: [], origemDados: "referencia_aprovada_cenario",
  },
  {
    id: -4, codigo: "PAXCARE.DIAMOND", nome: "Diamond", status: "rascunho",
    mensalidadeCentavos: 7990, descontoPct: 40, franquiaQtd: null, franquiaUnidade: null,
    beneficios: [], origemDados: "referencia_aprovada_cenario",
  },
] as const;

export const EXEMPLOS_CONSUMO_B2C_CENTAVOS = [5_000, 20_000, 59_000] as const;

/** Aplica desconto percentual (em centésimos de %) sobre centavos usando BigInt, igual ao backend. */
export function calcularValorLiquidoCentavos(brutoCentavos: number, descontoPct: number): {
  liquidoCentavos: number;
  descontoCentavos: number;
} {
  const bruto = Math.max(0, Math.round(brutoCentavos));
  const descCentesimos = Math.min(10_000, Math.max(0, Math.round(descontoPct * 100)));
  const numerador = BigInt(bruto) * BigInt(10_000 - descCentesimos);
  const liquido = Number((numerador + 5_000n) / 10_000n);
  return { liquidoCentavos: liquido, descontoCentavos: bruto - liquido };
}

export interface ResultadoPlanoB2c {
  id: number;
  codigo: string;
  nome: string;
  status: string;
  origemDados: "catalogo_autorizado" | "referencia_aprovada_cenario";
  mensalidadeCentavos: number;
  descontoPct: number;
  franquiaQtd: number | null;
  franquiaUnidade: string | null;
  beneficios: string[];
  consumoBrutoCentavos: number;
  descontoCentavos: number;
  consumoLiquidoCentavos: number;
  totalMensalCentavos: number;
  economiaVsSemPlanoCentavos: number;
  economiaVsPlanoAtualCentavos: number;
  ehAtual: boolean;
  ehMenorCusto: boolean;
}

export interface ResultadoComparadorB2c {
  consumoBrutoCentavos: number;
  custoSemPlanoCentavos: number;
  custoPlanoAtualCentavos: number;
  menorCustoEntrePlanosCentavos: number;
  empateTotal: boolean;
  planosMenorCustoNomes: string[];
  semPlanoEhMaisBarato: boolean;
  hipoteseCalculo: string;
  linhas: ResultadoPlanoB2c[];
}

export function simularComparadorB2c(entrada: {
  consumoBrutoCentavos: number;
  planos?: PlanoB2cEntrada[];
  planoAtualId?: number | null;
}): ResultadoComparadorB2c {
  const bruto = Math.min(100_000_000, Math.max(0, Math.round(entrada.consumoBrutoCentavos)));
  const lista = entrada.planos && entrada.planos.length > 0 ? entrada.planos : [...PLANOS_B2C_REFERENCIA_APROVADA];

  const preliminares = lista.map((p) => {
    const { liquidoCentavos, descontoCentavos } = calcularValorLiquidoCentavos(bruto, p.descontoPct);
    const totalMensalCentavos = p.mensalidadeCentavos + liquidoCentavos;
    return {
      ...p,
      consumoBrutoCentavos: bruto,
      descontoCentavos,
      consumoLiquidoCentavos: liquidoCentavos,
      totalMensalCentavos,
      economiaVsSemPlanoCentavos: bruto - totalMensalCentavos,
      ehAtual: entrada.planoAtualId != null && p.id === entrada.planoAtualId,
    };
  });

  const atual = preliminares.find((x) => x.ehAtual) ?? null;
  const custoPlanoAtualCentavos = atual ? atual.totalMensalCentavos : bruto;
  const menorCustoEntrePlanosCentavos = Math.min(...preliminares.map((x) => x.totalMensalCentavos));
  const vencedores = preliminares.filter((x) => x.totalMensalCentavos === menorCustoEntrePlanosCentavos);

  const linhas: ResultadoPlanoB2c[] = preliminares.map((x) => ({
    ...x,
    economiaVsPlanoAtualCentavos: custoPlanoAtualCentavos - x.totalMensalCentavos,
    ehMenorCusto: x.totalMensalCentavos === menorCustoEntrePlanosCentavos,
  }));

  return {
    consumoBrutoCentavos: bruto,
    custoSemPlanoCentavos: bruto,
    custoPlanoAtualCentavos,
    menorCustoEntrePlanosCentavos,
    empateTotal: vencedores.length === preliminares.length && preliminares.length > 1,
    planosMenorCustoNomes: vencedores.map((v) => v.nome),
    semPlanoEhMaisBarato: bruto < menorCustoEntrePlanosCentavos,
    hipoteseCalculo:
      "Hipótese simplificada sem franquias incluídas (ainda não aprovadas) e sobre consumo elegível homogêneo antes dos descontos. Projeção hipotética — não promete economia real, não inventa preços de serviços e não contrata nem altera plano.",
    linhas,
  };
}

// ============================= B2B (CLÍNICA / LICENCIADO) =============================

export interface PlanoB2bReferencia {
  codigo: "nucleo" | "operacao" | "automacao" | "full";
  nomeCatalogo: string;
  nomeVisualAcordado: string;
  mensalidadeCentavos: number;
  descontoAnualPct: number;
  compromissoMeses: number;
  prescritoresIncluidos: number;
  unidadesIncluidas: number;
  franquiaTextoCentavos: number;
  statusCatalogo: "proposta" | "rascunho" | "ativo" | "inativo";
}

/** Catálogo B2B conforme catalogo-comercial.ts (identificadores preservados; nunca usa descontos B2C). */
export const PLANOS_B2B_CATALOGO_REFERENCIA: readonly PlanoB2bReferencia[] = [
  {
    codigo: "nucleo", nomeCatalogo: "Núcleo", nomeVisualAcordado: "Núcleo / Silver",
    mensalidadeCentavos: 49_700, descontoAnualPct: 10, compromissoMeses: 0,
    prescritoresIncluidos: 2, unidadesIncluidas: 1, franquiaTextoCentavos: 0, statusCatalogo: "proposta",
  },
  {
    codigo: "operacao", nomeCatalogo: "Operação", nomeVisualAcordado: "Operação / Gold",
    mensalidadeCentavos: 99_700, descontoAnualPct: 10, compromissoMeses: 0,
    prescritoresIncluidos: 5, unidadesIncluidas: 1, franquiaTextoCentavos: 0, statusCatalogo: "proposta",
  },
  {
    codigo: "automacao", nomeCatalogo: "Automação", nomeVisualAcordado: "Automação / Platinum",
    mensalidadeCentavos: 179_700, descontoAnualPct: 10, compromissoMeses: 0,
    prescritoresIncluidos: 10, unidadesIncluidas: 1, franquiaTextoCentavos: 50_000, statusCatalogo: "proposta",
  },
  {
    codigo: "full", nomeCatalogo: "Full", nomeVisualAcordado: "Full / Diamond",
    mensalidadeCentavos: 350_000, descontoAnualPct: 0, compromissoMeses: 12,
    prescritoresIncluidos: 10, unidadesIncluidas: 2, franquiaTextoCentavos: 400_000, statusCatalogo: "proposta",
  },
] as const;

export interface ComparadorB2bDatabinds {
  estado: EstadoBind;
  planoAtualCodigo: string | null;
  mensalidadeAtualCentavos: number | null;
  franquiaTextoAtualCentavos: number | null;
  consumoRealMensageriaCentavos: number | null;
  tarifasPublicadas: { tipoEvento: string; valorCentavos: number | null }[];
  licencasCamPublicadas: { codigo: string; nome: string; status: string; mensalidadeCentavos: number | null }[];
  ligacoesFuturasPendentes: string[];
}

export interface ResultadoPlanoB2b {
  codigo: string;
  nomeVisualAcordado: string;
  statusCatalogo: string;
  mensalidadeBaseCentavos: number;
  mensalidadeComCondicaoCentavos: number;
  descontoAnualAplicadoPct: number;
  modulosAvulsosCentavos: number;
  franquiaTextoCentavos: number;
  excedenteTextoCentavos: number;
  custoTotalMensalCentavos: number;
  economiaVsAtualCentavos: number | null;
  atendePrescritores: boolean;
  atendeUnidades: boolean;
  atendeRequisitos: boolean;
  ehMenorCustoElegivel: boolean;
}

export function simularComparadorB2b(entrada: {
  consumoTextoMensalCentavos: number;
  modulosAvulsosMensalCentavos: number;
  prescritoresNecessarios: number;
  unidadesNecessarias: number;
  condicao: "mensal" | "anual_antecipado";
  custoAtualReferenciaCentavos: number | null;
  planos?: PlanoB2bReferencia[];
}): ResultadoPlanoB2b[] {
  const consumo = Math.max(0, Math.round(entrada.consumoTextoMensalCentavos));
  const avulsos = Math.max(0, Math.round(entrada.modulosAvulsosMensalCentavos));
  const lista = entrada.planos && entrada.planos.length > 0 ? entrada.planos : [...PLANOS_B2B_CATALOGO_REFERENCIA];

  const prelim = lista.map((p) => {
    const descPct = entrada.condicao === "anual_antecipado" ? p.descontoAnualPct : 0;
    const { liquidoCentavos: mensalidadeComCondicaoCentavos } = calcularValorLiquidoCentavos(p.mensalidadeCentavos, descPct);
    const excedenteTextoCentavos = Math.max(0, consumo - p.franquiaTextoCentavos);
    const custoTotalMensalCentavos = mensalidadeComCondicaoCentavos + avulsos + excedenteTextoCentavos;
    const atendePrescritores = p.prescritoresIncluidos >= entrada.prescritoresNecessarios;
    const atendeUnidades = p.unidadesIncluidas >= entrada.unidadesNecessarias;
    return {
      codigo: p.codigo,
      nomeVisualAcordado: p.nomeVisualAcordado,
      statusCatalogo: p.statusCatalogo,
      mensalidadeBaseCentavos: p.mensalidadeCentavos,
      mensalidadeComCondicaoCentavos,
      descontoAnualAplicadoPct: descPct,
      modulosAvulsosCentavos: avulsos,
      franquiaTextoCentavos: p.franquiaTextoCentavos,
      excedenteTextoCentavos,
      custoTotalMensalCentavos,
      economiaVsAtualCentavos:
        entrada.custoAtualReferenciaCentavos === null ? null : entrada.custoAtualReferenciaCentavos - custoTotalMensalCentavos,
      atendePrescritores,
      atendeUnidades,
      atendeRequisitos: atendePrescritores && atendeUnidades,
    };
  });

  const elegiveis = prelim.filter((x) => x.atendeRequisitos);
  const menorElegivel = elegiveis.length ? Math.min(...elegiveis.map((x) => x.custoTotalMensalCentavos)) : null;

  return prelim.map((x) => ({
    ...x,
    ehMenorCustoElegivel: x.atendeRequisitos && menorElegivel !== null && x.custoTotalMensalCentavos === menorElegivel,
  }));
}
