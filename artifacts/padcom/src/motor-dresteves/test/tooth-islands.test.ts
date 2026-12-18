import { describe, expect, it } from "vitest";
import { inspectParts } from "@/motor-dresteves/lib/scan-inspection";
import { suspectIslands } from "@/motor-dresteves/lib/tooth-islands";

// Quadrado no plano YZ. Uma projeção na mesa XY mediria área zero.
function patch(x: number, side: number, divisions = 1): Array<number> {
  const result: Array<number> = [];
  for (let i = 0; i < divisions; i++) {
    for (let j = 0; j < divisions; j++) {
      const a = (side * i) / divisions;
      const b = (side * (i + 1)) / divisions;
      const c = (side * j) / divisions;
      const d = (side * (j + 1)) / divisions;
      result.push(x, a, c, x, b, c, x, a, d, x, b, d, x, b, c, x, a, d);
    }
  }
  return result;
}

describe("revisão de superfícies desconexas por FDI", (): void => {
  it("mede área tridimensional independentemente da densidade ou da ordem", (): void => {
    const large = patch(-5, 5, 12);
    const other = patch(3, 2);
    const a = Float32Array.from([...large, ...other]);
    const copy = a.slice();
    expect(suspectIslands(a)).toBe(true);
    expect(a).toEqual(copy);
    expect(suspectIslands(Float32Array.from([...other, ...large]))).toBe(true);
    expect(suspectIslands(Float32Array.from([...patch(3, 2, 6), ...patch(-5, 5)]))).toBe(true);
  });

  it("ignora detritos densos e aplica os limites absoluto e relativo por ilha", (): void => {
    const debris = [...patch(3, 1, 10), ...patch(5, 1, 12), ...patch(7, 1, 5)];
    expect(suspectIslands(Float32Array.from([...patch(0, 2), ...debris]))).toBe(false);
    expect(suspectIslands(Float32Array.from([...patch(0, 10), ...patch(3, 3)]))).toBe(false);
    expect(suspectIslands(Float32Array.from([...patch(0, 10), ...patch(3, 4)]))).toBe(true);
  });

  it("aceita uma aresta soldada na grade e não confunde contato pontual com união", (): void => {
    const left = [0, 0, 0, 4, 0, 0, 0, 4, 0];
    const right = [0, 4, 0.004, 4, 0, -0.004, 4, 4, 0];
    const corner = [0, 4, 0, 4, 4, 0, 0, 8, 0];
    expect(suspectIslands(Float32Array.from([...left, ...right]))).toBe(false);
    expect(suspectIslands(Float32Array.from([...left, ...corner]))).toBe(true);
    expect(suspectIslands(Float32Array.from(patch(8000, 6, 5)))).toBe(false);
  });

  it("um triângulo colinear não conecta artificialmente dois blocos", (): void => {
    const first = [0, 0, 0, 3, 0, 0, 0, 3, 0];
    const second = [3, 0, 0, 6, 0, 0, 6, 3, 0];
    const line = [0, 0, 0, 3, 0, 0, 6, 0, 0];
    expect(suspectIslands(Float32Array.from([...first, ...line, ...second]))).toBe(true);
  });

  it("registra a revisão na inspeção do dente sem alterar a numeração", (): void => {
    const positions = Float32Array.from([...patch(-3, 6), ...patch(2, 3)]);
    const part = {
      label: 26,
      positions,
      normals: new Float32Array(positions.length),
      faces: Uint32Array.of(0, 1, 2, 3),
    };
    const result = inspectParts(
      [part],
      {
        sites: [{ tooth: 26, position: [0, 0, 0], theta: 0, width: 8, volume: 1 }],
        labels: new Uint8Array(4),
        faceTooth: new Uint8Array(4).fill(26),
        missing: [],
        stages: [],
        audit: { approved: true, score: 95, issues: [] },
      },
      "upper",
    );
    expect(Array.from(result.keys())).toEqual([26]);
    expect(result.get(26)?.reviewLabel).toBe(true);
    expect(result.get(26)?.signals.join(" ")).toContain("FDI");
  });

  it("limita o trabalho e encaminha entradas inválidas para revisão", (): void => {
    expect(suspectIslands(new Float32Array())).toBe(false);
    expect(suspectIslands(new Float32Array(10))).toBe(true);
    expect(suspectIslands(new Float32Array(9).fill(Number.NaN))).toBe(true);
    expect(suspectIslands(Float32Array.from([...patch(0, 3), ...patch(1400, 4)]))).toBe(true);
    expect(suspectIslands(new Float32Array(100_001 * 9))).toBe(true);
  });
});
