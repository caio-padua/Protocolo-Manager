import { describe, expect, it } from "vitest";
import { estimarCustoFornecedor } from "../lib/paxcare-credits-cotacao";

const base = () => ({
  resultado: "faturavel" as const,
  quantidade: 4, minimoFaturavel: 10, unidadesPorPacote: 3600,
  microrreaisPorPacote: 200_000,
});

describe("estimativa de custo de fornecedor sem cobrança", () => {
  it("considera o mínimo contratado sem arredondar custo subcentavo", () => {
    expect(estimarCustoFornecedor(base())).toEqual({ ok: true, unidadesEstimadas: 10, custoMicrorreais: { numerador: "2000000", denominador: 3600 }, situacao: "estimativa" });
  });
  it("não aplica mínimo novamente a quantidades maiores", () => {
    expect(estimarCustoFornecedor({ ...base(), quantidade: 3600 })).toEqual({ ok: true, unidadesEstimadas: 3600, custoMicrorreais: { numerador: "720000000", denominador: 3600 }, situacao: "estimativa" });
  });
  it("não inventa custo quando falta valor ou resultado é incerto", () => {
    expect(estimarCustoFornecedor({ ...base(), microrreaisPorPacote: null })).toEqual({ ok: true, unidadesEstimadas: 10, custoMicrorreais: null, situacao: "custo_nao_informado" });
    expect(estimarCustoFornecedor({ ...base(), resultado: "incerto" })).toEqual({ ok: true, unidadesEstimadas: null, custoMicrorreais: null, situacao: "incerto" });
  });
  it("considera zero apenas quando a falta de faturamento foi confirmada", () => {
    expect(estimarCustoFornecedor({ ...base(), resultado: "nao_faturado" })).toEqual({ ok: true, unidadesEstimadas: 0, custoMicrorreais: { numerador: "0", denominador: 1 }, situacao: "nao_faturado" });
  });
  it("recusa quantidades, preços e limites inválidos", () => {
    for (const valor of [-1, 1.5, NaN, Infinity]) {
      expect(estimarCustoFornecedor({ ...base(), quantidade: valor })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    }
    expect(estimarCustoFornecedor({ ...base(), quantidade: 0 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor({ ...base(), unidadesPorPacote: 0 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor({ ...base(), microrreaisPorPacote: -1 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor({ ...base(), microrreaisPorPacote: 0 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor({ ...base(), microrreaisPorPacote: Number.MAX_SAFE_INTEGER + 1 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor({ ...base(), minimoFaturavel: -1 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor({ ...base(), unidadesPorPacote: 1.5 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor({ ...base(), resultado: "invalido" as never })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
    expect(estimarCustoFornecedor(null as never)).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
  });
  it("preserva precisão para pacotes acima do limite em centavos", () => {
    expect(estimarCustoFornecedor({ ...base(), quantidade: 2_147_483_647, minimoFaturavel: 0, microrreaisPorPacote: 3_000_000_000, unidadesPorPacote: 1 }))
      .toEqual({ ok: true, unidadesEstimadas: 2_147_483_647, custoMicrorreais: { numerador: "6442450941000000000", denominador: 1 }, situacao: "estimativa" });
    expect(estimarCustoFornecedor({ ...base(), quantidade: 2_147_483_648 })).toEqual({ ok: false, motivo: "DADOS_INVALIDOS" });
  });
  it("distingue zero de unidades confirmadamente não faturadas de resultado incerto", () => {
    expect(estimarCustoFornecedor({ ...base(), resultado: "incerto", quantidade: 0 }).ok).toBe(true);
    expect(estimarCustoFornecedor({ ...base(), resultado: "nao_faturado", quantidade: 0 }).ok).toBe(true);
  });
});
