import { describe, expect, it } from "vitest";
import { cervicalWeight, moldToScan, moldWindow, robustExtent } from "@/motor-dresteves/lib/tooth-fill";
import type { MoldOptions } from "@/motor-dresteves/lib/tooth-fill";
import { cutPlan } from "@/motor-dresteves/lib/tooth-contact";

describe("corte olhando os vizinhos", () => {
  it("incisivo central tem o outro central como vizinho mesial", () => {
    const plan = cutPlan(11, new Set([11, 12, 21]));
    expect(plan.mesial).toEqual({ tooth: 21, contact: "touching" });
    expect(plan.distal).toEqual({ tooth: 12, contact: "touching" });
  });
  it("dente terminal fica com a face distal livre", () => {
    const plan = cutPlan(47, new Set([45, 46, 47]));
    expect(plan.mesial.contact).toBe("touching");
    expect(plan.distal).toEqual({ tooth: null, contact: "none" });
  });
  it("dente ao lado de um espaço vazio também fica livre daquele lado", () => {
    expect(cutPlan(35, new Set([33, 35, 36])).mesial.contact).toBe("none");
    expect(cutPlan(48, new Set([47, 48])).distal.contact).toBe("none");
  });
  it("janela é justa do lado com vizinho e folgada do lado livre", () => {
    const area = moldWindow([-4, 4], 1, true, false);
    expect(area.maxX).toBeCloseTo(4.1);
    expect(area.minX).toBeCloseTo(-4.8);
  });
});

describe("dente-modelo moldado ao escaneamento", () => {
  const options: MoldOptions = { full: 0.35, reach: 1.6, neckFade: 0.6, baseZ: 0, centre: [0, 0, 2], window: { minX: -10, maxX: 10 } };

  it("puxa a superfície do modelo até o ponto escaneado próximo", () => {
    const positions = Float32Array.from([0, 3, 4]);
    const normals = [0, 1, 0];
    moldToScan(positions, normals, [new Set()], new Uint8Array([1]), [0, 3.2, 4], options);
    expect(positions[1]).toBeCloseTo(3.2);
  });
  it("não puxa a face vestibular para um ponto da face lingual", () => {
    const positions = Float32Array.from([0, 0.4, 4]);
    moldToScan(positions, [0, 1, 0], [new Set()], new Uint8Array([1]), [0, -0.4, 4], options);
    expect(positions[1]).toBeCloseTo(0.4);
  });
  it("ignora a casca do dente vizinho fora da janela", () => {
    const positions = Float32Array.from([4, 0, 4]);
    moldToScan(positions, [1, 0, 0], [new Set()], new Uint8Array([1]), [4.5, 0, 4], { ...options, window: { minX: -4.1, maxX: 4.1 } });
    expect(positions[0]).toBeCloseTo(4);
  });
  it("não mexe no colo, para a raiz encontrar a coroa sem degrau", () => {
    const positions = Float32Array.from([0, 3, 0]);
    moldToScan(positions, [0, 1, 0], [new Set()], new Uint8Array([1]), [0, 3.3, 0], options);
    expect(positions[1]).toBeCloseTo(3);
  });
  it("faixa de percentis ignora fragmentos soltos", () => {
    const points: Array<number> = [];
    for (let i = 0; i <= 100; i += 1) { points.push(-4 + i * 0.08, 0, 0); }
    points.push(9, 0, 0);
    const [low, high] = robustExtent(points, 0);
    expect(high).toBeLessThan(4.1);
    expect(low).toBeGreaterThan(-4);
  });
  it("trava a margem cervical inclusive quando vizinhos difundem deslocamento e relaxam", () => {
    const positions = Float32Array.from([0, 3, 2.1, 0, 3, 4, 0, 3, 2]);
    const original = positions.slice();
    const neighbours = [new Set([1]), new Set([0, 2]), new Set([1])];
    moldToScan(positions, [0, 1, 0, 0, 1, 0, 0, 1, 0], neighbours, new Uint8Array([1, 1, 1]), [0, 3.3, 4], { ...options, baseZ: 2 });
    expect(Array.from(positions.slice(0, 3))).toEqual(Array.from(original.slice(0, 3)));
    expect(Array.from(positions.slice(6, 9))).toEqual(Array.from(original.slice(6, 9)));
    expect(positions[4]).toBeGreaterThan(3);
  });
  it("não atrai nem difunde abas do scan sobre a face palatina do 11", () => {
    const positions = Float32Array.from([0, -3, 4, 0, 3, 4]);
    moldToScan(positions, [0, -1, 0, 0, 1, 0], [new Set([1]), new Set([0])], new Uint8Array([1, 1]), [0, -3.3, 4, 0, 3.3, 4], options);
    expect(Array.from(positions.slice(0, 3))).toEqual([0, -3, 4]);
  });
});

describe("cervical acastanhada", () => {
  it("é mais escura no colo e some no terço incisal", () => {
    expect(cervicalWeight(0, 9, 0)).toBeGreaterThan(0.5);
    expect(cervicalWeight(6, 9, 0.2)).toBe(0);
  });
  it("superfície rugosa na faixa cervical fica mais acastanhada que a lisa", () => {
    expect(cervicalWeight(1, 9, 0.1)).toBeGreaterThan(cervicalWeight(1, 9, 0));
  });
});

describe("colo fechado entre coroa e raiz", () => {
  it("a borda da coroa encosta na raiz e o meio da coroa fica onde está", async () => {
    const { seamToRoot } = await import("@/motor-dresteves/lib/tooth-fill");
    const positions = Float32Array.from([0, 3.4, 0, 0, 3.4, 3]);
    const moved = seamToRoot(positions, [0, 1, 0, 0, 1, 0], [0, 3, 0, 0, 3, 3], [0, 0, 0], 0.9, [0, 3]);
    expect(moved).toBe(1);
    expect(positions[1]).toBeCloseTo(3.04);
    expect(positions[2]).toBeLessThan(0);
    expect(positions[4]).toBeCloseTo(3.4);
  });
});

describe("borda cervical", () => {
  it("borda aberta no alto (incisal fina) não conta como colo", async () => {
    const { rimDistances } = await import("@/motor-dresteves/lib/tooth-fill");
    const positions = [0, 0, 0, 1, 0, 0, 0, 0, 8];
    const rim = rimDistances(positions, [0, 1, 2], 4);
    expect(rim[0]).toBe(0);
    expect(rim[2]).toBeGreaterThan(7);
  });
});
