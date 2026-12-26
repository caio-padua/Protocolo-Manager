import { describe, expect, it } from "vitest";
import { mirrorTooth, measureTip, wearSign } from "../lib/tooth-wear";
import type { ToothPose } from "../lib/tooth-landmarks";

type Point = [number, number, number];
const pose: ToothPose = { origin: [0, 0, 0], theta: Math.PI / 2, occlusal: 1, mesial: 1 };

// Canino sintético: ponta em cunha, cortada na altura `cut` para simular a ponta aplainada.
function canine(cut: number): Array<Point> {
  const points: Array<Point> = [];
  for (let m = -3.5; m <= 3.5; m += 0.1) {
    for (let b = -4; b <= 4; b += 0.1) {
      points.push([-m, b, Math.min(cut, 11 - 1.1 * Math.abs(m) - 3 * Math.abs(b))]);
    }
  }
  return points;
}

describe("sinais visuais na ponta do canino", (): void => {
  it("espelha o canino dentro da mesma arcada", (): void => {
    expect([13, 23, 33, 43].map((tooth): number => mirrorTooth(tooth))).toEqual([23, 13, 43, 33]);
  });

  it("mede aresta plana e área maiores na ponta cortada", (): void => {
    const sharp = measureTip(canine(11), pose, 0.9, 9);
    const flat = measureTip(canine(9.5), pose, 0.4, 7.5);
    expect(sharp).not.toBeNull();
    expect(flat).not.toBeNull();
    expect(flat?.flat ?? 0).toBeGreaterThan((sharp?.flat ?? 0) + 1.5);
    expect(flat?.area ?? 0).toBeGreaterThan((sharp?.area ?? 0) * 2);
    expect(flat?.facet.length ?? 0).toBeGreaterThan(2);
  });

  it("aponta o lado mais plano e descreve a diferença sem diagnóstico", (): void => {
    const sharp = measureTip(canine(11), pose, 0.9, 9);
    const flat = measureTip(canine(9.5), pose, 0.4, 7.5);
    if (sharp === null || flat === null) { throw new Error("ponta não medida"); }
    const worn = wearSign(flat, sharp, 13);
    const kept = wearSign(sharp, flat, 23);
    expect(worn.flatter).toBe(true);
    expect(kept.flatter).toBe(false);
    expect(worn.notes.join(" ")).toContain("Aresta plana da ponta mais longa que no 13");
    expect(worn.notes.join(" ")).toContain("Coroa mais curta que no 13");
    expect([...worn.notes, ...kept.notes].join(" ").toLowerCase()).not.toMatch(/desgaste|bruxismo|diagn/u);
  });

  it("não acusa diferença entre pontas iguais nem compara sem o espelho", (): void => {
    const tip = measureTip(canine(11), pose, 0.9, 9);
    if (tip === null) { throw new Error("ponta não medida"); }
    expect(wearSign(tip, tip, 23)).toMatchObject({ notes: ["Ponta semelhante à do 23"], flatter: false });
    expect(wearSign(tip, null, 23)).toMatchObject({ mirror: null, flatter: false });
    expect(measureTip([[0, 0, 0]], pose, 0, 0)).toBeNull();
  });
});
