// Protético Pax: contas da apresentação do PAX Odonto 4D (cara e coroa).
// Tudo é cálculo local de simulação: nada é gravado, nada é enviado, nenhum valor aqui é medido.
// Regra: tempo em minutos inteiros, dinheiro em centavos inteiros (nunca ponto flutuante para valor).

export interface EntradaSimulacao {
  /** Lentes (dentes) no caso. */
  lentes: number;
  /** Minutos de desenho manual por dente hoje. */
  minutosPorDente: number;
  /** Meta de automação do desenho, em percentual inteiro (0 a 100). */
  automacaoPct: number;
  /** Casos que o laboratório faz por mês. */
  casosPorMes: number;
  /** Valor da hora do protético, em centavos. */
  horaCentavos: number;
  /** Valor cobrado por lente, em centavos. */
  lenteCentavos: number;
  /** Taxa da plataforma sobre cada lente, em percentual (ex.: 5 = 5%). */
  taxaPct: number;
}

export interface ResultadoSimulacao {
  minutosAntes: number;
  minutosDepois: number;
  minutosEconomizados: number;
  /** Minutos que sobram por dente depois da automação (arredondado). */
  minutosDepoisPorDente: number;
  economiaCentavosCaso: number;
  minutosEconomizadosMes: number;
  economiaCentavosMes: number;
  lentesMes: number;
  /** Faturamento do laboratório que passa pela Coroa por mês. */
  volumeCentavosMes: number;
  taxaCentavosMes: number;
}

export const LIMITES = {
  lentes: { min: 1, max: 28 },
  minutosPorDente: { min: 10, max: 90 },
  automacaoPct: { min: 0, max: 100 },
  casosPorMes: { min: 1, max: 100 },
} as const;

/** Padrões da apresentação. Os dois primeiros vêm do Dr. Caio (30 a 40 min por dente) e da meta do ChatGPT (91%). */
export const PADROES: EntradaSimulacao = {
  lentes: 10,
  minutosPorDente: 40,
  automacaoPct: 91,
  casosPorMes: 8,
  horaCentavos: 8000,
  lenteCentavos: 120000,
  taxaPct: 5,
};

const limita = (n: number, min: number, max: number): number => (Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : min);

export function simular(e: EntradaSimulacao): ResultadoSimulacao {
  const lentes = limita(e.lentes, LIMITES.lentes.min, LIMITES.lentes.max);
  const porDente = limita(e.minutosPorDente, LIMITES.minutosPorDente.min, LIMITES.minutosPorDente.max);
  const auto = limita(e.automacaoPct, LIMITES.automacaoPct.min, LIMITES.automacaoPct.max);
  const casos = limita(e.casosPorMes, LIMITES.casosPorMes.min, LIMITES.casosPorMes.max);
  const hora = Number.isFinite(e.horaCentavos) ? Math.max(0, Math.round(e.horaCentavos)) : 0;
  const lente = Number.isFinite(e.lenteCentavos) ? Math.max(0, Math.round(e.lenteCentavos)) : 0;
  const taxa = Number.isFinite(e.taxaPct) ? Math.min(100, Math.max(0, e.taxaPct)) : 0;

  const minutosAntes = lentes * porDente;
  const minutosDepois = Math.round((minutosAntes * (100 - auto)) / 100);
  const minutosEconomizados = minutosAntes - minutosDepois;
  const minutosEconomizadosMes = minutosEconomizados * casos;
  const lentesMes = lentes * casos;
  const volumeCentavosMes = lentesMes * lente;
  return {
    minutosAntes,
    minutosDepois,
    minutosEconomizados,
    minutosDepoisPorDente: Math.round((porDente * (100 - auto)) / 100),
    economiaCentavosCaso: Math.round((minutosEconomizados * hora) / 60),
    minutosEconomizadosMes,
    economiaCentavosMes: Math.round((minutosEconomizadosMes * hora) / 60),
    lentesMes,
    volumeCentavosMes,
    taxaCentavosMes: Math.round((volumeCentavosMes * taxa) / 100),
  };
}

/** Divide minutos em horas e minutos para exibir com o componente numérico do sistema. */
export function horasEMinutos(totalMinutos: number): { horas: number; minutos: number } {
  const t = Number.isFinite(totalMinutos) ? Math.max(0, Math.round(totalMinutos)) : 0;
  return { horas: Math.floor(t / 60), minutos: t % 60 };
}
