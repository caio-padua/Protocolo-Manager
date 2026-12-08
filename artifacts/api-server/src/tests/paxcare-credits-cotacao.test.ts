import { describe, expect, it, vi } from "vitest";

vi.mock("@workspace/db", () => ({ db: {} }));
import { cotarUsoCredits, type CotacaoUso } from "../lib/paxcare-credits-cotacao";

const base: CotacaoUso = {
  plano: { franquia_qtd: 2, desconto_excedente_pct: "20.00" },
  precoTabelaUnitarioCentavos: 100,
  usadoNoPeriodo: 1,
  quantidade: 3,
  custoTotalCentavos: 90,
};

describe("cotação de uso do PAXCARE Credits", () => {
  it("reutiliza franquia e desconto do plano existente com centavos inteiros", () => {
    expect(cotarUsoCredits(base)).toEqual({
      ok: true, unidadesIncluidas: 1, unidadesExcedentes: 2,
      valorTabelaCentavos: 300, valorCobradoCentavos: 160,
      economiaBrutaCentavos: 140, custoTotalCentavos: 90, contribuicaoUsoCentavos: 70,
    });
  });
  it("não fabrica custo desconhecido nem margem líquida de plano", () => {
    expect(cotarUsoCredits({ ...base, custoTotalCentavos: null })).toMatchObject({
      ok: true, custoTotalCentavos: null, contribuicaoUsoCentavos: null,
    });
  });
  it("não transforma franquia não configurada ou tarifa zero em gratuidade presumida", () => {
    expect(cotarUsoCredits({ ...base, plano: { ...base.plano, franquia_qtd: null } }))
      .toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(cotarUsoCredits({ ...base, precoTabelaUnitarioCentavos: 0 }))
      .toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
  });
  it("expõe contribuição negativa sem esconder o custo de uso incluído", () => {
    expect(cotarUsoCredits({ ...base, quantidade: 1 }))
      .toMatchObject({ ok: true, valorCobradoCentavos: 0, contribuicaoUsoCentavos: -90 });
  });
  it("arredonda meio centavo de forma consistente com o plano existente", () => {
    expect(cotarUsoCredits({ ...base, plano: { franquia_qtd: 0, desconto_excedente_pct: "50.00" },
      precoTabelaUnitarioCentavos: 1, quantidade: 1 }))
      .toMatchObject({ ok: true, valorCobradoCentavos: 1 });
  });
  it.each([-1, 1.5, NaN, Infinity, 2_147_483_648])("recusa custo inválido %s", custo => {
    expect(cotarUsoCredits({ ...base, custoTotalCentavos: custo })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
  });
  it("recusa valores de tabela fora do limite antes de convertê-los", () => {
    expect(cotarUsoCredits({ ...base, precoTabelaUnitarioCentavos: 2_147_483_647, quantidade: 2 }))
      .toEqual({ ok: false, motivo: "VALOR_FORA_LIMITE" });
  });
  it("recusa quantidade zero e desconto inválido", () => {
    expect(cotarUsoCredits({ ...base, quantidade: 0 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(cotarUsoCredits({ ...base, plano: { ...base.plano, desconto_excedente_pct: "101" } }))
      .toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
  });
});
