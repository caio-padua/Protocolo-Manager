import { describe, expect, it } from "vitest";
import type { ScanJob } from "../lib/arch-compiler";
import { compileScan, partitionScan, rehabilitationSites } from "../lib/arch-compiler";
import type { ToothSegmentation } from "../lib/scan-simulation";
import { veneerFromTriangles } from "../lib/scan-restorations";

function segmentation(labels: Array<number>, owners: Array<number>): ToothSegmentation {
  return { labels: Uint8Array.from(labels), faceTooth: Uint8Array.from(owners), sites: [], missing: [], stages: [], audit: { approved: false, score: 0, issues: [] } };
}

describe("compilação por tecido e sítio", (): void => {
  it("preserva cada face, a ordem original e as áreas sem identificação", (): void => {
    const job: ScanJob = { positions: Float32Array.from({ length: 45 }, (_, i): number => i), normals: new Float32Array(45), jaw: "upper", gumLine: 0.45 };
    const parts = partitionScan(job, segmentation([1, 0, 0, 0, 1], [0, 23, 0, 23, 0]));
    expect(parts.map((p): Array<number | Array<number>> => [p.label, [...p.faces]])).toEqual([[1, [0, 4]], [23, [1, 3]], [0, [2]]]);
    for (const part of parts) {
      part.faces.forEach((face, i): void => { expect(part.positions.slice(i * 9, i * 9 + 9)).toEqual(job.positions.slice(face * 9, face * 9 + 9)); });
    }
  });
  it("mantém os 32 sítios sem inventar posições numa arcada sem referências", (): void => {
    const seg = segmentation([], []);
    const both = [...rehabilitationSites("upper", seg, new Float32Array()), ...rehabilitationSites("lower", seg, new Float32Array())];
    expect(new Set(both.map((s): number => s.tooth)).size).toBe(32);
    expect(both.every((s): boolean => s.origin === null && s.source === "unlocated")).toBe(true);
  });
  it("interpola apenas com vizinhos e superfície de rebordo próxima", (): void => {
    const seg = segmentation([1], [0]); seg.missing = [23, 28];
    seg.sites = [{ tooth: 22, position: [0, 0, 4], theta: 3.1, width: 7, volume: 1 }, { tooth: 24, position: [14, 0, 4], theta: -3.1, width: 7, volume: 1 }];
    const sites = rehabilitationSites("upper", seg, Float32Array.of(7, 0, 4.5));
    expect(sites.find((s): boolean => s.tooth === 23)?.origin).toEqual([7, 0, 4.5]);
    expect(sites.find((s): boolean => s.tooth === 28)?.origin).toBeNull();
    expect(rehabilitationSites("upper", seg, Float32Array.of(70, 0, 4)).find((s): boolean => s.tooth === 23)?.source).toBe("unlocated");
  });
  it("tolera scan vazio sem construir assentos", (): void => {
    const compiled = compileScan({ positions: new Float32Array(), normals: new Float32Array(), jaw: "lower", gumLine: 0.45 });
    expect(compiled.seats.size).toBe(0); expect(compiled.sites.length).toBe(16);
  });
});

describe("folga de cimentação no STL de lente", (): void => {
  for (const thickness of [0.2, 0.4, 0.6]) {
    it(`preserva a espessura de ${String(thickness)} mm e sela o perímetro`, (): void => {
      const triangles: Array<number> = [];
      for (let x = 0; x < 4; x += 1) {
        for (let z = 0; z < 4; z += 1) { triangles.push(x, 2, z, x, 2, z + 1, x + 1, 2, z, x + 1, 2, z, x, 2, z + 1, x + 1, 2, z + 1); }
      }
      const mesh = veneerFromTriangles(triangles, thickness);
      expect(mesh).not.toBeNull();
      if (mesh === null) { throw new Error("Lente ausente"); }
      const half = mesh.positions.length / 2;
      for (let i = 0; i < half; i += 3) {
        const x = mesh.positions[i]; const z = mesh.positions[i + 2];
        const edge = x === 0 || x === 4 || z === 0 || z === 4;
        expect(mesh.positions[i + 1]).toBeCloseTo(edge ? 2 : 2.04, 5);
        expect((mesh.positions[half + i + 1] ?? 0) - (mesh.positions[i + 1] ?? 0)).toBeCloseTo(edge ? 0.05 : thickness, 5);
      }
      const edges = new Map<string, number>();
      for (let i = 0; i < mesh.index.length; i += 3) {
        for (let j = 0; j < 3; j += 1) {
          const a = mesh.index[i + j] ?? 0; const b = mesh.index[i + (j + 1) % 3] ?? 0;
          const key = [Math.min(a, b), Math.max(a, b)].join("/");
          edges.set(key, (edges.get(key) ?? 0) + 1);
        }
      }
      expect([...edges.values()].every((n): boolean => n === 2)).toBe(true);
    });
  }
});
