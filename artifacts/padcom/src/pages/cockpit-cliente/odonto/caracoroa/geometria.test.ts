import { describe, it, expect } from "vitest";
import { geometriaLente, posicaoDente, ARCO, camera, MIN_ESP } from "./geometria";
describe("geometria ilustrativa da lente", () => {
  it("não gera NaN nem infinito, mesmo com parâmetros inválidos ou zero", () => {
    for (const p of [{}, { espessuraCervicalMm: 0 }, { larguraMm: "x", espessuraIncisalMm: -3 }, { espessuraMeioMm: NaN }]) {
      const g = geometriaLente(p as any);
      expect(g.posicoes.every(Number.isFinite)).toBe(true);
      expect(g.indices.every((i) => i >= 0 && i < g.posicoes.length / 3)).toBe(true);
    }
  });
  it("a face interna fica recuada pela espessura local (cervical 0,15 vira o mínimo de 0,05 quando 0)", () => {
    const g = geometriaLente({ espessuraCervicalMm: 0.3, espessuraMeioMm: 0.4, espessuraIncisalMm: 0.5, larguraMm: 8 }, 4, 4);
    const n = 25; const zFora = g.posicoes[(0 * 5 + 2) * 3 + 2]!; // v=0,u=0.5
    const zDentro = g.posicoes[(n + 0 * 5 + 2) * 3 + 2]!;
    expect(zFora - zDentro).toBeCloseTo(0.3, 6);
    expect(geometriaLente({ espessuraCervicalMm: 0 }, 4, 4).posicoes.every(Number.isFinite)).toBe(true);
    expect(MIN_ESP).toBe(0.05);
  });
  it("margem distal alarga a peça", () => { expect(geometriaLente({ larguraMm: 8, margemDistalMm: 0.2 }).largura).toBeCloseTo(8.2, 6); });
  it("os 12 dentes têm posição, 11 e 21 são simétricos, e dente fora do arco é erro explícito", () => {
    for (const f of ARCO) expect(Number.isFinite(posicaoDente(f).x)).toBe(true);
    expect(posicaoDente(11).x).toBeCloseTo(-posicaoDente(21).x, 6);
    expect(() => posicaoDente(36)).toThrow();
  });
  it("câmera mantém a distância", () => { const [x, y, z] = camera(120, 15, 50); expect(Math.hypot(x, y, z)).toBeCloseTo(50, 6); });
});
