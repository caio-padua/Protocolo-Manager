import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GINGIVA, UNMARKED } from "@/motor-dresteves/lib/scan-marking";
import { anatomicalRootCount, archHeights, rootPlacements, segmentArch, toothSegmentation } from "@/motor-dresteves/lib/scan-simulation";

const BINS = 96;
const LEVELS = 88;

function syntheticArch(jaw: "upper" | "lower") {
  const centroids = new Float32Array(BINS * LEVELS * 3);
  const normals = new Float32Array(BINS * LEVELS * 3);
  for (let bin = 0; bin < BINS; bin++) {
    const theta = (bin / BINS) * Math.PI * 2;
    const boundary = bin < BINS / 2 ? 0.35 : 0.6;
    for (let level = 0; level < LEVELS; level++) {
      const h = level / (LEVELS - 1);
      const radius = 30 - 8 / (1 + Math.exp(-(h - boundary) / 0.02));
      const index = bin * LEVELS + level;
      const z = jaw === "upper" ? -10 + 20 * h : 10 - 20 * h;
      centroids[index * 3] = Math.cos(theta) * radius;
      centroids[index * 3 + 1] = Math.sin(theta) * radius;
      centroids[index * 3 + 2] = z;
      normals[index * 3] = Math.cos(theta);
      normals[index * 3 + 1] = Math.sin(theta);
      normals[index * 3 + 2] = 0;
    }
  }
  return { centroids, normals };
}

describe("altura da arcada", () => {
  it("põe a base da arcada superior no topo e a da inferior embaixo", () => {
    const points = new Float32Array([0, 0, 13, 0, 0, -8]);
    expect(Array.from(archHeights(points, "upper"))).toEqual([1, 0]);
    expect(Array.from(archHeights(points, "lower"))).toEqual([0, 1]);
  });
});

describe("contorno geométrico sem IA", () => {
  it("adapta a margem ao setor em vez de cortar por uma altura única", () => {
    const { centroids, normals } = syntheticArch("upper");
    const analysis = segmentArch(centroids, normals, "upper", 0.45);
    const leftBoundary = analysis.boundaries[BINS + 12] ?? 0;
    const rightBoundary = analysis.boundaries[BINS + 72] ?? 0;
    expect(Math.abs(leftBoundary - rightBoundary)).toBeGreaterThan(0.12);
  });

  it("mantém dente abaixo da margem e gengiva acima dela", () => {
    const { centroids, normals } = syntheticArch("upper");
    const labels = segmentArch(centroids, normals, "upper", 0.45).labels;
    expect(labels[12 * LEVELS + 9]).toBe(UNMARKED);
    expect(labels[12 * LEVELS + 70]).toBe(GINGIVA);
  });

  it("não cria regiões quando o exame está vazio", () => {
    expect(segmentArch(new Float32Array(0), new Float32Array(0), "upper", 0.45).labels.length).toBe(0);
  });
});

describe("anatomia radicular por FDI", () => {
  it("usa uma raiz nos incisivos, duas no primeiro pré-molar superior e três nos molares superiores", () => {
    expect(anatomicalRootCount(11)).toBe(1);
    expect(anatomicalRootCount(14)).toBe(2);
    expect(anatomicalRootCount(16)).toBe(3);
    expect(anatomicalRootCount(46)).toBe(2);
  });

  it("posiciona 24 raízes e 14 dentes na arcada superior", () => {
    const { centroids, normals } = syntheticArch("upper");
    const roots = rootPlacements(centroids, normals, "upper", 0.45);
    expect(roots).toHaveLength(24);
    expect(new Set(roots.map((root) => root.tooth)).size).toBe(14);
    expect(roots.every((root) => root.length >= 11 && root.length <= 16)).toBe(true);
  });

  it("posiciona 18 raízes na arcada inferior", () => {
    const { centroids, normals } = syntheticArch("lower");
    expect(rootPlacements(centroids, normals, "lower", 0.45)).toHaveLength(18);
  });

  it("não inventa raízes sem superfície", () => {
    expect(rootPlacements(new Float32Array(0), new Float32Array(0), "upper", 0.45)).toEqual([]);
  });
});

describe("separação de cada dente no escaneamento real", () => {
  it("nunca atribui dente a uma face de gengiva", () => {
    const { centroids, normals } = syntheticArch("upper");
    const seg = toothSegmentation(centroids, normals, "upper", 0.45);
    for (let f = 0; f < seg.labels.length; f++) {
      if (seg.labels[f] === GINGIVA) { expect(seg.faceTooth[f]).toBe(0); }
    }
    expect(seg.stages.map((s) => s.name)).toEqual(["Proposta", "Validação", "Auditoria"]);
  });
});
