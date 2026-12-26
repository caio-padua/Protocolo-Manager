import { describe, expect, it } from "vitest";
import { expectedFamily, mapTooth, mesialSide, familyAudit } from "../lib/tooth-landmarks";
import type { ToothMap, ToothPose } from "../lib/tooth-landmarks";

type Point = [number, number, number];
const pose: ToothPose = { origin: [0, 0, 0], theta: Math.PI / 2, occlusal: 1, mesial: 1 };

// Com theta = 90°, o eixo vestibular é +y e o mesial é -x.
function crown(width: number, depth: number, height: (m: number, b: number) => number): Array<Point> {
  const points: Array<Point> = [];
  for (let m = -width / 2; m <= width / 2; m += 0.2) {
    for (let b = -depth / 2; b <= depth / 2; b += 0.2) {
      const top = height(m, b);
      for (let z = 0; z <= top; z += 0.4) { points.push([-m, b, z]); }
      points.push([-m, b, top]);
    }
  }
  return points;
}

function bump(m: number, b: number, cm: number, cb: number): number {
  return 2.2 * Math.exp(-((m - cm) ** 2 + (b - cb) ** 2) / 2.2);
}

function names(map: ToothMap): Array<string> {
  return map.landmarks.map((l): string => l.name);
}

describe("mapa de acidentes da coroa", (): void => {
  it("lê uma lâmina larga e fina como incisivo, com borda e ângulos incisais", (): void => {
    const map = mapTooth(crown(8.5, 7, (_, b): number => 10 - 3.2 * Math.abs(b)), pose, 11);
    expect(map.measured).toBe("incisivo");
    expect(names(map)).toEqual(expect.arrayContaining(["Borda incisal", "Ângulo mésio-incisal", "Ângulo disto-incisal", "Cíngulo"]));
    const mesial = map.landmarks.find((l): boolean => l.name === "Ângulo mésio-incisal");
    const distal = map.landmarks.find((l): boolean => l.name === "Ângulo disto-incisal");
    expect(mesial?.local[0] ?? 0).toBeGreaterThan(distal?.local[0] ?? 1);
  });

  it("lê uma ponta única como canino", (): void => {
    const map = mapTooth(crown(7.5, 8, (m, b): number => 11 - 1.1 * Math.abs(m) - 3 * Math.abs(b)), pose, 13);
    expect(map.measured).toBe("canino");
    expect(names(map)).toContain("Ponta de cúspide");
  });

  it("lê duas cúspides atravessadas na arcada como pré-molar, com sulco entre elas", (): void => {
    const map = mapTooth(crown(7, 9, (m, b): number => 6 + bump(m, b, 0, 2.2) + bump(m, b, 0, -2.2)), pose, 14);
    expect(map.measured).toBe("pré-molar");
    expect(map.cusps).toBe(2);
    expect(names(map)).toEqual(expect.arrayContaining(["Cúspide vestibular", "Cúspide palatina", "Sulco central"]));
  });

  it("lê quatro cúspides como molar e dá um nome a cada uma", (): void => {
    const tips: ReadonlyArray<[number, number]> = [[2.4, 2.4], [-2.4, 2.4], [2.4, -2.4], [-2.4, -2.4]];
    const map = mapTooth(crown(10.5, 10.5, (m, b): number => 5 + tips.reduce((sum, [cm, cb]): number => sum + bump(m, b, cm, cb), 0)), pose, 46);
    expect(map.measured).toBe("molar");
    expect(names(map)).toEqual(expect.arrayContaining(["Cúspide mésio-vestibular", "Cúspide disto-vestibular", "Cúspide mésio-lingual", "Cúspide disto-lingual", "Fossa central"]));
  });

  it("não inventa acidentes numa coroa com poucos pontos", (): void => {
    expect(mapTooth([[0, 0, 0]], pose, 11)).toMatchObject({ landmarks: [], measured: null });
  });
});

function crownOf(measured: ToothMap["measured"]): ToothMap {
  return { landmarks: [], cusps: 0, size: { width: 1, depth: 1, height: 1 }, measured, apexDrop: 0 };
}

describe("conferência da numeração pela forma", (): void => {
  it("espera incisivo, canino, pré-molar e molar nas posições certas", (): void => {
    expect([11, 22, 33, 44, 15, 26, 37].map((tooth): string => expectedFamily(tooth))).toEqual(["incisivo", "incisivo", "canino", "pré-molar", "pré-molar", "molar", "molar"]);
  });

  it("acusa a âncora quando a numeração escorregou um dente", (): void => {
    // Numeração deslocada: o canino real recebeu 22 e o primeiro pré-molar recebeu 23.
    const audit = familyAudit(new Map([[21, crownOf("incisivo")], [22, crownOf("canino")], [23, crownOf("pré-molar")], [26, crownOf("molar")]]));
    expect(audit.differ).toEqual([22, 23]);
    expect(audit.anchors).toEqual([23]);
    expect(audit.agree).toBe(2);
  });

  it("não julga o terceiro molar nem a coroa sem medida", (): void => {
    const audit = familyAudit(new Map([[28, crownOf("pré-molar")], [14, crownOf(null)]]));
    expect(audit).toEqual({ checked: 0, agree: 0, differ: [], anchors: [] });
  });

  it("acha o lado mesial pelo vizinho, dos dois lados da arcada", (): void => {
    const centres = new Map<number, Point>([[11, [-4, -25, 0]], [21, [4, -25, 0]], [12, [-10, -22, 0]], [22, [10, -22, 0]]]);
    const theta = -Math.PI / 2;
    expect(mesialSide(12, [-10, -22, 0], theta, centres)).toBe(1);
    expect(mesialSide(22, [10, -22, 0], theta, centres)).toBe(-1);
    expect(mesialSide(11, [-4, -25, 0], theta, centres)).toBe(1);
  });
});
