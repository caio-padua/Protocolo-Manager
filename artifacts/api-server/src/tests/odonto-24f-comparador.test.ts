import { describe, expect, it } from "vitest";
import { compararSuperficies, type DesvioMedido } from "../lib/odonto/distancia-superficies";
import { inspecionarStl } from "../lib/odonto/stl-sem-cor";

/** PX-E1-24F, item 3: comparador com orçamento, interior x borda, tempo/memória e escala real (>235 mil triângulos). Sintético, sem banco. */
function esfera(linhas: number, colunas: number, raio: number): Float64Array {
  const P = (i: number, j: number): [number, number, number] => {
    const th = (Math.PI * i) / linhas, ph = (2 * Math.PI * (j % colunas)) / colunas;
    return [raio * Math.sin(th) * Math.cos(ph), raio * Math.sin(th) * Math.sin(ph), raio * Math.cos(th)];
  };
  const t: number[] = [];
  for (let i = 0; i < linhas; i++) for (let j = 0; j < colunas; j++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
    t.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  return Float64Array.from(t);
}
const medido = (r: ReturnType<typeof compararSuperficies>): DesvioMedido => { expect(r.medido).toBe(true); return r as DesvioMedido; };

describe("PX-E1-24F: comparador sob cota", () => {
  it("escala real: mais de 235 mil triângulos por lado são medidos sem força bruta quadrática, dentro do tempo", () => {
    const a = esfera(345, 345, 10), b = esfera(345, 345, 10.01);
    expect(a.length / 9).toBeGreaterThan(235_000);
    const t0 = Date.now();
    const r = medido(compararSuperficies(a, b, { amostrasMax: 3 * (a.length / 9), triangulosMax: 300_000 }));
    const ms = Date.now() - t0;
    expect(r.maximoMm).toBeGreaterThan(0.005); expect(r.maximoMm).toBeLessThan(0.02);
    expect(r.nivelAmostragemAB).toBe(1); expect(r.interiorMedido).toBe(false); expect(r.maximoInteriorMm).toBeNull();
    expect(ms).toBeLessThan(90_000); // força bruta (cada amostra contra cada triângulo) seria ~10^11 operações
    console.log(`[24F] comparador ${a.length / 9} triangulos por lado: ${ms} ms, amostras AB ${r.amostrasAB}`);
  }, 120_000);
  it("cota abaixo de 3 por triângulo: NÃO MEDIDO (nem todo vértice seria conferido)", () => {
    const a = esfera(20, 20, 10);
    const r = compararSuperficies(a, a, { amostrasMax: (a.length / 9) * 3 - 1 });
    expect(r.medido).toBe(false);
  });
  it("com cota maior, interior e borda são medidos e separados", () => {
    const a = esfera(10, 10, 10), b = esfera(10, 10, 10.5);
    const r = medido(compararSuperficies(a, b, { amostrasMax: 400_000 }));
    expect(r.interiorMedido).toBe(true); expect(r.bordaMedida).toBe(true);
    expect(r.maximoBordaMm).toBeGreaterThan(0.3); expect(r.maximoInteriorMm!).toBeGreaterThan(0.3);
  });
  it("buraco no interior que vértices e bordas não enxergam: só a cota de interior acusa", () => {
    // A = triângulo grande. B = A subdividida em 4 SEM o triângulo do meio (buraco). Todos os vértices de A e B estão sobre a outra superfície.
    const A = Float64Array.from([0, 0, 0, 12, 0, 0, 0, 12, 0]);
    const B = Float64Array.from([0, 0, 0, 6, 0, 0, 0, 6, 0, 6, 0, 0, 12, 0, 0, 6, 6, 0, 0, 6, 0, 6, 6, 0, 0, 12, 0]);
    const soVertices = medido(compararSuperficies(A, B, { amostrasMax: 9 }));
    expect(soVertices.interiorMedido).toBe(false); expect(soVertices.maximoMm).toBeCloseTo(0, 9); // a cota baixa NÃO prova igualdade: o resultado declara interiorMedido=false
    const comInterior = medido(compararSuperficies(A, B, { amostrasMax: 4000 }));
    expect(comInterior.interiorMedido).toBe(true); expect(comInterior.maximoMm).toBeGreaterThan(1);
  });
  it("tempo esgotado devolve NÃO MEDIDO, nunca aprovado", () => {
    const a = esfera(60, 60, 10), b = esfera(60, 60, 10.2);
    const r = compararSuperficies(a, b, { tempoMaxMs: 1e-9 as number });
    expect(r.medido).toBe(false); if (!r.medido) expect(r.motivo).toMatch(/tempo/);
  });
  it("memória estimada acima do teto devolve NÃO MEDIDO", () => {
    const a = esfera(20, 20, 10);
    const r = compararSuperficies(a, a, { memoriaMaxBytes: 1000 });
    expect(r.medido).toBe(false); if (!r.medido) expect(r.motivo).toMatch(/memória/);
  });
  it("STL ASCII vazio (solid/endsolid sem faces) é recusado", () => {
    expect(inspecionarStl(Buffer.from("solid vazio\nendsolid vazio\n")).formato).toBe("invalido");
    expect(inspecionarStl(Buffer.from("solid vazio\nendsolid vazio\n")).codigo).toBe("sem_faces");
  });
});
