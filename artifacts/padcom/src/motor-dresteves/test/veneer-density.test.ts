import { expect, it } from "vitest";
import { veneerFromTriangles, binaryStl } from "@/motor-dresteves/lib/scan-restorations";
import { closedCrown } from "@/motor-dresteves/lib/basal-cap";
import { Vector3, Ray } from "three";
export function support(d: number, dense = true): Float32Array {
  const xyz = (i: number, j: number): Array<number> => {
    const x = i / 8,
      z = j / 8;
    const r2 = (x * x + (z - 4) ** 2) / 2.25;
    return [x, 3 - d * Math.max(0, 1 - r2) ** 3, z];
  };
  const faces: Array<number> = [];
  for (let i = -32; i < 32; i++) {
    for (let j = 0; j < 64; j++) {
      const p = xyz(i, j),
        q = xyz(i, j + 1),
        s = xyz(i + 1, j + 1),
        t = xyz(i + 1, j);
      faces.push(...p, ...q, ...s, ...p, ...s, ...t);
      if (dense) {
        for (const v of [p, s, q, p, t, s]) {
          faces.push(v[0] ?? 0, -3, v[2] ?? 0);
        }
      }
    }
  }
  if (!dense) {
    faces.push(-4, -3, 0, 4, -3, 0, 4, -3, 8, -4, -3, 0, 4, -3, 8, -4, -3, 8);
  }
  return Float32Array.from(faces);
}
export function yAt(p: Float32Array, indices: Uint32Array, x: number, z: number): Array<number> {
  const ray = new Ray(new Vector3(x, 30, z), new Vector3(0, -1, 0));
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    out = new Vector3();
  const hits = new Set<number>();
  for (let i = 0; i < indices.length; i += 3) {
    a.fromArray(p, 3 * (indices[i] ?? 0));
    b.fromArray(p, 3 * (indices[i + 1] ?? 0));
    c.fromArray(p, 3 * (indices[i + 2] ?? 0));
    if (ray.intersectTriangle(a, b, c, false, out)) {
      hits.add(Math.round(out.y * 1e6) / 1e6);
    }
  }
  return [...hits].toSorted((first, second): number => first - second);
}
function block(dense: boolean): Float32Array {
  const f = Array.from(support(0.45, dense));
  if (!dense) {
    f.splice(-18);
    for (let k = 0; k < 64; k++) {
      const u = k / 8 - 4,
        v = u + 0.125;
      f.push(
        0,
        -3,
        4,
        u,
        -3,
        0,
        v,
        -3,
        0,
        0,
        -3,
        4,
        v,
        -3,
        8,
        u,
        -3,
        8,
        0,
        -3,
        4,
        -4,
        -3,
        v + 4,
        -4,
        -3,
        u + 4,
        0,
        -3,
        4,
        4,
        -3,
        u + 4,
        4,
        -3,
        v + 4,
      );
    }
  }
  for (let k = 0; k < 64; k++) {
    const u = k / 8 - 4,
      v = u + 0.125;
    const edges: Array<[number, number, number, number]> = [
      [u, 0, v, 0],
      [v, 8, u, 8],
      [-4, v + 4, -4, u + 4],
      [4, u + 4, 4, v + 4],
    ];
    for (const [x, z, X, Z] of edges) {
      f.push(x, -3, z, x, 3, z, X, 3, Z, x, -3, z, X, 3, Z, X, -3, Z);
    }
  }
  return Float32Array.from(f);
}
it("bloco fechado • mesma superfície e outra triangulação posterior", (): void => {
  for (const detailed of [true, false]) {
    const f = block(detailed);
    const vertices: Array<number> = [];
    const indices: Array<number> = [];
    const lookup = new Map<string, number>();
    for (let k = 0; k < f.length; k += 3) {
      const v = f.slice(k, k + 3);
      const key = v.join(",");
      if (!lookup.has(key)) {
        lookup.set(key, vertices.length / 3);
        vertices.push(...v);
      }
      indices.push(lookup.get(key) ?? 0);
    }
    const solid = { positions: Float32Array.from(vertices), index: Uint32Array.from(indices) };
    const shell = veneerFromTriangles(f, 0.4);
    if (!shell) {
      throw new Error("faltou lente");
    }
    const depth = yAt(shell.positions, shell.index, 0, 4);
    expect(closedCrown(solid)).toBe(true);
    expect(closedCrown(shell)).toBe(true);
    expect(depth.length).toBe(2);
  }
});

it("baricentro por área preserva os dois raios e gera o mesmo STL", (): void => {
  const s = veneerFromTriangles(block(true), 0.4),
    t = veneerFromTriangles(block(false), 0.4);
  if (!s || !t) {
    throw new Error("faltou lente");
  }
  expect(yAt(s.positions, s.index, 0, 4)).toEqual([2.59, 2.99]);
  expect(yAt(t.positions, t.index, 0, 4)).toEqual([2.59, 2.99]);
  expect(
    Buffer.from(binaryStl(s.positions, s.index)).equals(
      Buffer.from(binaryStl(t.positions, t.index)),
    ),
  ).toBe(true);
});
