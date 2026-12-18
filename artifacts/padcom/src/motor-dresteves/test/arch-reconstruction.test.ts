import { describe, expect, it } from "vitest";
import { identifyTeeth } from "@/motor-dresteves/lib/arch-teeth";
import { crownSize } from "@/motor-dresteves/lib/implants";
import { reconstructTooth, rootCount, signedVolume, toothFrame, toLocal, typicalRootLength } from "@/motor-dresteves/lib/tooth-reconstruction";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";

const R = 25;
const BL = 7;

function pushWalls(points: Array<number>, a: number, edge: number, z: number): void {
  for (const depth of [-BL / 2, BL / 2, 0]) {
    const r = R + (depth === 0 ? 0 : depth * Math.sqrt(Math.max(0, edge)));
    points.push(r * Math.sin(a), -r * Math.cos(a), z);
  }
}

type Options = { missing?: ReadonlyArray<number>; broken?: ReadonlyArray<number> };

// Arcada inferior sintética: coroas em arco de raio R, vão posterior em +y e linha média em -y.
function syntheticLower(options: Options = {}): Float32Array {
  const points: Array<number> = [];
  for (const quadrant of [3, 4]) {
    const side = quadrant === 3 ? 1 : -1;
    let s = 0.15;
    for (let pos = 1; pos <= 7; pos++) {
      const tooth = quadrant * 10 + pos;
      const w = crownSize(tooth).width;
      const mid = s + w / 2;
      s += w + 0.3;
      if (options.missing?.includes(tooth) === true) { continue; }
      const height = options.broken?.includes(tooth) === true ? 3 : 7;
      for (let i = 0; i <= 40; i++) {
        for (let j = 0; j <= 24; j++) {
          const u = i / 40 - 0.5;
          const along = mid + u * w * 0.98;
          const edge = 1 - (2 * Math.abs(u)) ** 4;
          const z = (j / 24) * height * (0.6 + 0.4 * edge);
          pushWalls(points, (side * along) / R, edge, z);
        }
      }
    }
  }
  return Float32Array.from(points);
}

function identify(options: Options = {}): ReturnType<typeof identifyTeeth> {
  const centroids = syntheticLower(options);
  return identifyTeeth(centroids, new Uint8Array(centroids.length / 3), "lower", [0, 0]);
}

function edgesClosed(mesh: SolidMesh): boolean {
  const count = new Map<string, number>();
  for (let i = 0; i < mesh.index.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const a = mesh.index[i + e] ?? 0;
      const b = mesh.index[i + ((e + 1) % 3)] ?? 0;
      const key = a < b ? `${String(a)}-${String(b)}` : `${String(b)}-${String(a)}`;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  return [...count.values()].every((n) => n === 2);
}

describe("identificação dos dentes em três etapas", () => {
  it("numera a arcada completa com 14 dentes e aprova", () => {
    const result = identify();
    expect(result.sites.map((s) => s.tooth).toSorted((a, b) => a - b)).toEqual([31, 32, 33, 34, 35, 36, 37, 41, 42, 43, 44, 45, 46, 47]);
    expect(result.missing).toEqual([]);
    expect(result.audit.approved).toBe(true);
    expect(result.stages.map((s) => s.name)).toEqual(["Proposta", "Validação", "Auditoria"]);
  });

  it("aponta o dente ausente e mantém a numeração dos vizinhos", () => {
    const result = identify({ missing: [36] });
    expect(result.missing).toEqual([36]);
    const found = result.sites.map((s) => s.tooth);
    expect(found).toContain(35);
    expect(found).toContain(37);
    expect(found).not.toContain(36);
  });

  it("mantém o dente quebrado e avisa o volume reduzido", () => {
    const result = identify({ broken: [45] });
    expect(result.sites.map((s) => s.tooth)).toContain(45);
    expect(result.audit.issues.some((i) => i.startsWith("Volume reduzido") && i.includes("45"))).toBe(true);
  });

  it("coloca o quadrante 4 de um lado e o 3 do outro", () => {
    const result = identify();
    for (const site of result.sites) {
      expect(Math.sign(site.position[0])).toBe(Math.floor(site.tooth / 10) === 3 ? 1 : -1);
    }
  });

  it("não inventa dentes num escaneamento sem coroas", () => {
    const result = identifyTeeth(new Float32Array(0), new Uint8Array(0), "lower", [0, 0]);
    expect(result.sites).toEqual([]);
    expect(result.audit.approved).toBe(false);
  });
});

function crown(tooth: number): ReturnType<typeof reconstructTooth> {
  const pts: Array<number> = [];
  const w = crownSize(tooth).width;
  for (let i = 0; i < 60; i++) {
    for (let j = 0; j <= 20; j++) {
      const a = (i / 60) * Math.PI * 2;
      // Só meia parede capturada: o gesso precisa fechar o resto.
      if (Math.cos(a) < -0.3 && j < 14) { continue; }
      pts.push((Math.cos(a) * w) / 2, (Math.sin(a) * BL) / 2, (j / 20) * 7);
    }
  }
  const frame = toothFrame([0, 0, 0], -Math.PI / 2, false);
  return reconstructTooth(toLocal(pts, frame), tooth, frame);
}


describe("reconstrução do dente em gesso virtual", () => {
  it("fecha coroa, raiz e polpa sem furos e com volume", () => {
    const solid = crown(41);
    expect(solid).not.toBeNull();
    if (solid === null) { return; }
    expect(edgesClosed(solid.crown)).toBe(true);
    expect(edgesClosed(solid.full)).toBe(true);
    expect(edgesClosed(solid.pulp)).toBe(true);
    expect(signedVolume(solid.crown)).toBeGreaterThan(0);
    expect(signedVolume(solid.full)).toBeGreaterThan(signedVolume(solid.crown));
    expect(signedVolume(solid.pulp)).toBeLessThan(signedVolume(solid.full) * 0.2);
    expect(Array.from(solid.full.positions).every((v) => Number.isFinite(v))).toBe(true);
  });

  it("ajusta a raiz na proporção do colo, entre 82% e 118% da típica", () => {
    const solid = crown(41);
    if (solid === null) { throw new Error("sem dente"); }
    expect(solid.rootLength / typicalRootLength(41)).toBeCloseTo(solid.rootScale, 5);
    expect(solid.rootScale).toBeGreaterThanOrEqual(0.82);
    expect(solid.rootScale).toBeLessThanOrEqual(1.18);
    expect(["fino", "grosso"]).toContain(solid.rootModel);
  });

  it("separa duas raízes no molar inferior", () => {
    const solid = crown(46);
    if (solid === null) { throw new Error("sem dente"); }
    expect(rootCount(46)).toBe(2);
    const single = crown(41);
    expect(solid.full.positions.length).toBeGreaterThan((single?.full.positions.length ?? 0) * 1.5);
  });

  it("monta um referencial com a coroa para cima", () => {
    for (const upper of [true, false]) {
      const f = toothFrame([0, 0, 0], 0.7, upper);
      const cross = [f.x[1] * f.y[2] - f.x[2] * f.y[1], f.x[2] * f.y[0] - f.x[0] * f.y[2], f.x[0] * f.y[1] - f.x[1] * f.y[0]];
      expect(cross[2]).toBeCloseTo(f.z[2], 6);
      expect(f.z[2]).toBe(upper ? -1 : 1);
    }
  });
});
