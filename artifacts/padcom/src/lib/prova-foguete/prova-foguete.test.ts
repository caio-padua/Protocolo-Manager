import { describe, expect, it } from "vitest";
import { calcularPousoVerticalPopa, calcularRetornoLivreLunar } from "./index";

describe("Prova do foguete — CR3BP retorno livre e pouso vertical de popa", () => {
  it("trajetória de retorno livre conserva a constante de Jacobi e completa Terra -> Lua -> Terra", () => {
    const r = calcularRetornoLivreLunar();
    expect(r.pontos.length).toBeGreaterThan(200);
    // Conservação numérica da constante de Jacobi < 1e-7 com Dormand-Prince adaptativo.
    expect(r.desvioMaximoJacobi).toBeLessThan(1e-7);
    // Faixas físicas esperadas para retorno livre Terra-Lua.
    expect(r.periluneKm).toBeGreaterThan(150);
    expect(r.periluneKm).toBeLessThan(300);
    expect(r.perigeuPartidaKm).toBeGreaterThan(180);
    expect(r.perigeuPartidaKm).toBeLessThan(220);
    expect(r.perigeuRetornoKm).toBeGreaterThan(180);
    expect(r.perigeuRetornoKm).toBeLessThan(220);
    expect(r.deltaVTliKmS).toBeGreaterThan(3.0);
    expect(r.deltaVTliKmS).toBeLessThan(3.3);
    expect(r.tempoTotalDias).toBeGreaterThan(5.0);
    expect(r.tempoTotalDias).toBeLessThan(7.0);
    // Simetria de reversão temporal ("voltar de ré") verificada.
    expect(r.erroSimetriaReversaKm).toBeLessThan(50);
  });

  it("pouso vertical de popa na Lua zera a velocidade no toque com sobra de propelente", () => {
    const p = calcularPousoVerticalPopa();
    expect(Math.abs(p.velocidadeToqueMS)).toBeLessThan(0.5);
    expect(p.altitudeIgnicaoM).toBeGreaterThan(2000);
    expect(p.altitudeIgnicaoM).toBeLessThan(14500);
    expect(p.propelenteGastoKg).toBeGreaterThan(0);
    expect(p.propelenteRestanteKg).toBeGreaterThan(0);
    expect(p.pontos[p.pontos.length - 1].altitudeM).toBeCloseTo(0, 1);
  });
});
