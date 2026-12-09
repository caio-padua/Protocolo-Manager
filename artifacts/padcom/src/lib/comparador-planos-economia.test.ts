import { describe, it, expect } from "vitest";
import {
  calcularValorLiquidoCentavos,
  PLANOS_B2B_CATALOGO_REFERENCIA,
  PLANOS_B2C_REFERENCIA_APROVADA,
  simularComparadorB2c,
  simularComparadorB2b,
} from "./comparador-planos-economia";

describe("Comparador B2C — Qual plano vale mais a pena? (centavos determinísticos)", () => {
  it("mantém apenas os 4 planos aprovados (Silver, Gold, Platinum, Diamond) sem Essential", () => {
    expect(PLANOS_B2C_REFERENCIA_APROVADA.map((p) => p.nome)).toEqual(["Silver", "Gold", "Platinum", "Diamond"]);
    expect(PLANOS_B2C_REFERENCIA_APROVADA.map((p) => p.mensalidadeCentavos)).toEqual([990, 1990, 3990, 7990]);
    expect(PLANOS_B2C_REFERENCIA_APROVADA.map((p) => p.descontoPct)).toEqual([5, 10, 20, 40]);
  });

  it("comprova empate exato dos 4 planos em R$ 199,90 para consumo bruto R$ 200,00", () => {
    const r = simularComparadorB2c({ consumoBrutoCentavos: 20_000 });
    expect(r.empateTotal).toBe(true);
    expect(r.menorCustoEntrePlanosCentavos).toBe(19_990);
    expect(r.planosMenorCustoNomes).toEqual(["Silver", "Gold", "Platinum", "Diamond"]);
    for (const l of r.linhas) {
      expect(l.totalMensalCentavos).toBe(19_990);
      expect(l.ehMenorCusto).toBe(true);
    }
  });

  it("comprova valores exatos a R$ 590,00: 570,40 / 550,90 / 511,90 / 433,90 (Diamond vence)", () => {
    const r = simularComparadorB2c({ consumoBrutoCentavos: 59_000 });
    expect(r.empateTotal).toBe(false);
    expect(r.linhas.map((l) => l.totalMensalCentavos)).toEqual([57_040, 55_090, 51_190, 43_390]);
    expect(r.planosMenorCustoNomes).toEqual(["Diamond"]);
    expect(r.menorCustoEntrePlanosCentavos).toBe(43_390);
  });

  it("comprova cenário R$ 50,00 (abaixo de R$ 200,00: Silver menor entre planos; avulso menor sem franquia)", () => {
    const r = simularComparadorB2c({ consumoBrutoCentavos: 5_000 });
    expect(r.linhas.map((l) => l.totalMensalCentavos)).toEqual([5_740, 6_490, 7_990, 10_990]);
    expect(r.planosMenorCustoNomes).toEqual(["Silver"]);
    expect(r.semPlanoEhMaisBarato).toBe(true);
  });

  it("comprova extremos e transição ao redor do empate (0, 1c, R$ 199,00, R$ 200,00, R$ 201,00 e R$ 1.000.000,00)", () => {
    expect(simularComparadorB2c({ consumoBrutoCentavos: 0 }).planosMenorCustoNomes).toEqual(["Silver"]);
    expect(simularComparadorB2c({ consumoBrutoCentavos: 1 }).planosMenorCustoNomes).toEqual(["Silver"]);
    expect(simularComparadorB2c({ consumoBrutoCentavos: 19_900 }).planosMenorCustoNomes).toEqual(["Silver"]);
    expect(simularComparadorB2c({ consumoBrutoCentavos: 20_000 }).empateTotal).toBe(true);
    expect(simularComparadorB2c({ consumoBrutoCentavos: 20_100 }).planosMenorCustoNomes).toEqual(["Diamond"]);
    const grande = simularComparadorB2c({ consumoBrutoCentavos: 100_000_000 });
    expect(grande.planosMenorCustoNomes).toEqual(["Diamond"]);
    expect(Number.isSafeInteger(grande.menorCustoEntrePlanosCentavos)).toBe(true);
  });

  it("arredonda centavos em BigInt de forma coerente com paxcare-planos.ts (half-up)", () => {
    // 1 centavo com 50% de desconto => 0,5 centavo => arredonda para 1 centavo (5000n + 5000n)/10000n = 1
    expect(calcularValorLiquidoCentavos(1, 50).liquidoCentavos).toBe(1);
    // 3 centavos com 5% de desconto => 2,85 => 3 centavos
    expect(calcularValorLiquidoCentavos(3, 5).liquidoCentavos).toBe(3);
  });
});

describe("Comparador B2B — Clínica / Licenciado (sem descontos B2C)", () => {
  it("preserva catálogo B2B: 497 / 997 / 1797 / 3500, franquias 0/0/500/4000, desconto anual 10%/10%/10%/0%", () => {
    expect(PLANOS_B2B_CATALOGO_REFERENCIA.map((p) => p.codigo)).toEqual(["nucleo", "operacao", "automacao", "full"]);
    expect(PLANOS_B2B_CATALOGO_REFERENCIA.map((p) => p.mensalidadeCentavos)).toEqual([49_700, 99_700, 179_700, 350_000]);
    expect(PLANOS_B2B_CATALOGO_REFERENCIA.map((p) => p.descontoAnualPct)).toEqual([10, 10, 10, 0]);
    expect(PLANOS_B2B_CATALOGO_REFERENCIA.map((p) => p.franquiaTextoCentavos)).toEqual([0, 0, 50_000, 400_000]);
  });

  it("aplica desconto anual apenas nos três primeiros planos e nunca aplica desconto B2C na clínica", () => {
    const res = simularComparadorB2b({
      consumoTextoMensalCentavos: 100_000,
      modulosAvulsosMensalCentavos: 0,
      prescritoresNecessarios: 2,
      unidadesNecessarias: 1,
      condicao: "anual_antecipado",
      custoAtualReferenciaCentavos: 149_700,
    });
    const nucleo = res.find((x) => x.codigo === "nucleo")!;
    const full = res.find((x) => x.codigo === "full")!;
    expect(nucleo.descontoAnualAplicadoPct).toBe(10);
    expect(nucleo.mensalidadeComCondicaoCentavos).toBe(44_730);
    expect(full.descontoAnualAplicadoPct).toBe(0);
    expect(full.mensalidadeComCondicaoCentavos).toBe(350_000);
    // Excedente de texto abate apenas a franquia de texto do plano, sem desconto percentual B2C
    expect(nucleo.excedenteTextoCentavos).toBe(100_000);
    expect(full.excedenteTextoCentavos).toBe(0);
  });

  it("filtra elegibilidade por prescritores e unidades antes de destacar menor custo", () => {
    const res = simularComparadorB2b({
      consumoTextoMensalCentavos: 20_000,
      modulosAvulsosMensalCentavos: 0,
      prescritoresNecessarios: 8,
      unidadesNecessarias: 2,
      condicao: "mensal",
      custoAtualReferenciaCentavos: null,
    });
    expect(res.filter((x) => x.atendeRequisitos).map((x) => x.codigo)).toEqual(["full"]);
    expect(res.find((x) => x.codigo === "full")!.ehMenorCustoElegivel).toBe(true);
  });
});
