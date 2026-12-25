/** Liquidação por provedor (ordem 25/12, item 4). Determinístico, sem rede, sem banco, sem IA. Preços inventados: entrada US$ 1/Mtok, saída US$ 10/Mtok. */
import { describe, expect, it } from "vitest";
import { GEMINI_SAIDA_MINIMA, liquidarChamada, maxTokensEfetivo } from "../lib/odonto-ia/liquidacao-chamada";

const preco = { precoIn: 1, precoOut: 10 };
const perto = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-12);

describe("determinístico: custo real por provedor", () => {
  it("OpenAI: raciocínio já está dentro da saída e NÃO é cobrado duas vezes (regressão da soma antiga)", () => {
    const r = liquidarChamada("openai", { reciboId: "r", tokensEntrada: 1000, tokensSaida: 500, tokensRaciocinio: 300, tokensTotal: 1500, tokensCachePrecoProprio: null }, preco, 0.02);
    expect(r.custoEstado).toBe("liquidado"); perto(r.custoUsd, (1000 * 1 + 500 * 10) / 1e6); // 0,006; a soma antiga daria 0,009
    perto(r.liquidacao.pagoUsd, 0.006); perto(r.liquidacao.liberarUsd, 0.014);
  });
  it("Gemini: raciocínio cobrado à parte; ferramenta entra na entrada; total do provedor fecha", () => {
    const r = liquidarChamada("gemini", { reciboId: "r", tokensEntrada: 1000, tokensSaida: 200, tokensRaciocinio: 300, tokensTotal: 1500, tokensFerramenta: 0 }, preco, 0.02);
    expect(r.custoEstado).toBe("liquidado"); perto(r.custoUsd, (1000 + 500 * 10) / 1e6);
  });
  it("Gemini sem raciocínio informado e total que não fecha: incompleto, não paga, não libera, mostra estimativa e NÃO vira zero", () => {
    const r = liquidarChamada("gemini", { reciboId: "r", tokensEntrada: 1000, tokensSaida: 200, tokensRaciocinio: null, tokensTotal: 1500 }, preco, 0.02);
    expect(r.custoEstado).toBe("estimativa_reserva_mantida"); expect(r.liquidacao.pagoUsd).toBe(0); expect(r.liquidacao.liberarUsd).toBe(0);
    expect(r.custoUsd).toBe(0.02); expect(r.reciboAvaliacao.faltas.join()).toMatch(/total não fecha/);
  });
  it("OpenAI sem bloco de cache: incompleto (o campo não foi repassado); Anthropic com cache informado null: completo", () => {
    expect(liquidarChamada("openai", { reciboId: "r", tokensEntrada: 10, tokensSaida: 5, tokensTotal: 15 }, preco, 0.01).custoEstado).toBe("estimativa_reserva_mantida");
    const a = liquidarChamada("anthropic", { reciboId: "r", tokensEntrada: 1000, tokensSaida: 500, tokensCachePrecoProprio: null }, preco, 0.01);
    expect(a.custoEstado).toBe("liquidado"); perto(a.custoUsd, 0.006);
  });
  it("sem identificador de recibo, preço ausente ou serviço sem regra: incompleto", () => {
    expect(liquidarChamada("anthropic", { reciboId: null, tokensEntrada: 1, tokensSaida: 1, tokensCachePrecoProprio: null }, preco, 0.01).custoEstado).toBe("estimativa_reserva_mantida");
    expect(liquidarChamada("anthropic", { reciboId: "r", tokensEntrada: 1, tokensSaida: 1, tokensCachePrecoProprio: null }, { precoIn: null, precoOut: 10 }, 0.01).custoEstado).toBe("estimativa_reserva_mantida");
    expect(liquidarChamada("openrouter", { reciboId: "r", tokensEntrada: 1, tokensSaida: 1 }, preco, 0.01).reciboAvaliacao.faltas[0]).toMatch(/sem regra/);
  });
  it("custo real acima da reserva é pago por inteiro e bloqueia NOVAS chamadas (não esconde excedente)", () => {
    const r = liquidarChamada("anthropic", { reciboId: "r", tokensEntrada: 1000, tokensSaida: 500, tokensCachePrecoProprio: null }, preco, 0.004);
    perto(r.liquidacao.pagoUsd, 0.006); expect(r.liquidacao.bloquearNovasChamadas).toBe(true); perto(r.liquidacao.excedenteUsd, 0.002);
  });
  it("piso conhecido acima da reserva sobe a reserva, sem pagar", () => {
    const r = liquidarChamada("gemini", { reciboId: "r", tokensEntrada: 100000, tokensSaida: 200, tokensRaciocinio: null, tokensTotal: 0 }, preco, 0.001);
    expect(r.liquidacao.pagoUsd).toBe(0); expect(r.liquidacao.manterReservadoUsd).toBeGreaterThan(0.001); expect(r.custoUsd).toBe(r.liquidacao.manterReservadoUsd);
  });
  it("Gemini: teto de saída mínimo de 24 mil; configuração maior prevalece; outros provedores não mudam", () => {
    expect(maxTokensEfetivo("gemini", 8192)).toBe(GEMINI_SAIDA_MINIMA); expect(maxTokensEfetivo("gemini", 32000)).toBe(32000);
    expect(maxTokensEfetivo("openai", 8192)).toBe(8192); expect(maxTokensEfetivo("anthropic", 4096)).toBe(4096);
  });
});
