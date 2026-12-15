import { describe, expect, it } from "vitest";
import { PADROES, horasEMinutos, simular } from "./protetico-pax";

describe("Protético Pax: contas da simulação", () => {
  it("reproduz o exemplo do ChatGPT: 10 lentes, 40 min, meta de 91% = 6 h 40 min vira 36 min", () => {
    const r = simular(PADROES);
    expect(r.minutosAntes).toBe(400);
    expect(r.minutosDepois).toBe(36);
    expect(r.minutosEconomizados).toBe(364);
    expect(horasEMinutos(r.minutosEconomizados)).toEqual({ horas: 6, minutos: 4 });
  });
  it("0% de automação não economiza nada; 100% zera o desenho manual", () => {
    expect(simular({ ...PADROES, automacaoPct: 0 }).minutosEconomizados).toBe(0);
    expect(simular({ ...PADROES, automacaoPct: 100 }).minutosDepois).toBe(0);
  });
  it("dinheiro em centavos inteiros: 364 min a R$ 80,00 por hora = R$ 485,33", () => {
    expect(simular(PADROES).economiaCentavosCaso).toBe(48533);
  });
  it("taxa da plataforma: 8 casos x 10 lentes x R$ 1.200,00 x 5% = R$ 4.800,00 por mês", () => {
    const r = simular(PADROES);
    expect(r.lentesMes).toBe(80);
    expect(r.volumeCentavosMes).toBe(9600000);
    expect(r.taxaCentavosMes).toBe(480000);
  });
  it("valores fora do limite ou inválidos são contidos, nunca viram NaN", () => {
    const r = simular({ ...PADROES, lentes: Number.NaN, minutosPorDente: 9999, automacaoPct: 250, casosPorMes: -3, horaCentavos: Number.NaN, taxaPct: 400 });
    for (const v of Object.values(r)) expect(Number.isFinite(v)).toBe(true);
    expect(r.minutosDepois).toBe(0);
  });
  it("horas e minutos", () => {
    expect(horasEMinutos(0)).toEqual({ horas: 0, minutos: 0 });
    expect(horasEMinutos(400)).toEqual({ horas: 6, minutos: 40 });
    expect(horasEMinutos(-5)).toEqual({ horas: 0, minutos: 0 });
  });
});
