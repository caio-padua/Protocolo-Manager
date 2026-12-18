import { suspectIslands } from "./tooth-islands";
import { GINGIVA, jawLabels } from "./scan-marking";
import type { ScanPart } from "./arch-compiler";
import type { SimJaw, ToothSegmentation } from "./scan-simulation";

type Point = [number, number, number];
export type Marker = { name: string; point: Point };
export type Inspection = {
  markers: Array<Marker>;
  signals: Array<string>;
  reviewLabel?: boolean;
  margin: Array<Point>;
  marginBreaks?: Array<number>;
};

function vertex(a: Float32Array, i: number): Point {
  return [a[i] ?? 0, a[i + 1] ?? 0, a[i + 2] ?? 0];
}
// Represent the existing 1 µm grid in 51 exact bits within ±65.536 mm.
// Translated or larger scans keep the string key, without truncation or clamping.
type VertexKey = number | string;
function key(p: Point): VertexKey {
  const x = Math.round(p[0] * 1000);
  const y = Math.round(p[1] * 1000);
  const z = Math.round(p[2] * 1000);
  if (x >= -65_536 && x < 65_536 && y >= -65_536 && y < 65_536 && z >= -65_536 && z < 65_536) {
    return ((x + 65_536) * 131_072 + y + 65_536) * 131_072 + z + 65_536;
  }
  return String(x) + "/" + String(y) + "/" + String(z);
}

// Weld coincident STL corners at 1 µm. Keep detached teeth and separate jaw sections.
export function cleanFaceIndices(a: Float32Array): Uint32Array {
  const n = a.length / 9;
  const parent = Uint32Array.from({ length: n }, (_, i): number => i);
  const owner = new Map<VertexKey, number>();
  function root(start: number): number {
    let i = start;
    while (parent[i] !== i) {
      parent[i] = parent[parent[i] ?? i] ?? i;
      i = parent[i] ?? i;
    }
    return i;
  }
  for (let i = 0; i < a.length; i += 3) {
    const k = key(vertex(a, i));
    const f = Math.floor(i / 9);
    const first = owner.get(k);
    if (first === undefined) {
      owner.set(k, f);
    } else {
      parent[root(f)] = root(first);
    }
  }
  const bounds = new Map<number, { min: Point; max: Point; count: number }>();
  let largest = 0;
  for (let f = 0; f < n; f++) {
    const r = root(f);
    const box = bounds.get(r) ?? { min: vertex(a, 9 * f), max: vertex(a, 9 * f), count: 0 };
    for (let i = f * 9; i < f * 9 + 9; i++) {
      const d = i % 3;
      box.min[d] = Math.min(box.min[d] ?? Infinity, a[i] ?? 0);
      box.max[d] = Math.max(box.max[d] ?? -Infinity, a[i] ?? 0);
    }
    box.count++;
    largest = Math.max(largest, box.count);
    bounds.set(r, box);
  }
  const debris = new Set<number>();
  for (const [id, b] of bounds) {
    const diagonal = Math.hypot(...b.max.map((v, i): number => v - (b.min[i] ?? v)));
    if (b.count < largest && b.count <= 16 && diagonal < 0.45) {
      debris.add(id);
    }
  }
  return Uint32Array.from(parent.keys()).filter((f): boolean => !debris.has(root(f)));
}

function largestPlateau(
  flat: Set<string>,
  cells: ReadonlyMap<string, { u: number; v: number; z: number }>,
): number {
  let largest = 0;
  for (const k of flat) {
    const queue = [k];
    flat.delete(k);
    let count = 0;
    while (queue.length > 0) {
      const c = cells.get(queue.pop() ?? "");
      if (c === undefined) {
        continue;
      }
      count++;
      for (const [du, dv] of [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1],
      ]) {
        const next = c.u + (du ?? 0) + "/" + (c.v + (dv ?? 0));
        if (flat.delete(next)) {
          queue.push(next);
        }
      }
    }
    largest = Math.max(largest, count);
  }
  return largest;
}

const neighbours = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

// Outer height fields in occlusal and both proximal directions. Require all 8 surrounding cells.
export function surfaceSignals(points: ReadonlyArray<Point>): Array<string> {
  const out: Array<string> = [];
  const step = 0.5;
  for (const view of [0, 1, 2]) {
    const cells = new Map<string, { u: number; v: number; z: number }>();
    let highest = -Infinity;
    for (const [x, y, h] of points) {
      const u = Math.floor((view === 0 ? x : y) / step);
      const v = Math.floor((view === 0 ? y : h) / step);
      const z = view === 0 ? h : view === 1 ? x : -x;
      const k = u + "/" + v;
      if (z > (cells.get(k)?.z ?? -Infinity)) {
        cells.set(k, { u, v, z });
      }
      highest = Math.max(highest, z);
    }
    let depth = 0;
    const flat = new Set<string>();
    for (const [k, c] of cells) {
      const ring: Array<number> = [];
      for (const [du, dv] of neighbours) {
        const s = cells.get(c.u + (du ?? 0) + "/" + (c.v + (dv ?? 0)));
        if (s !== undefined) {
          ring.push(s.z);
        }
      }
      if (ring.length !== 8) {
        continue;
      }
      ring.sort((a, b): number => a - b);
      depth = Math.max(depth, (ring[1] ?? c.z) - c.z);
      if (
        view === 0 &&
        c.z >= highest - 0.5 &&
        ring.every((z): boolean => Math.abs(z - c.z) <= 0.12)
      ) {
        flat.add(k);
      }
    }
    if (depth >= 0.6) {
      out.push(
        `Depressão ${view === 0 ? "oclusal/incisal" : "proximal"} · ${depth.toFixed(2)} mm · revisar`,
      );
    }
    const largest = largestPlateau(flat, cells);
    if (largest * step * step >= 2) {
      out.push(
        `Superfície de topo plana · ${(largest * step * step).toFixed(2)} mm² projetados · revisar desgaste`,
      );
    }
  }
  return out;
}

function edgeKey(first: VertexKey, second: VertexKey): string {
  const a = String(first);
  const b = String(second);
  return a < b ? a + "|" + b : b + "|" + a;
}

// Only walk edges shared by two triangles of different labels. Sorting all
// facial vertices by x would invent a bridge across a missing part of the scan.
type Trace = { margin: Array<Point>; marginBreaks: Array<number> };
function marginTrace(ordered: Array<Point>, pairs: Array<[VertexKey, VertexKey]>): Trace {
  const nodes = new Map<VertexKey, number>();
  const adjacent = ordered.map((p, i): Set<number> => {
    nodes.set(key(p), i);
    return new Set<number>();
  });
  for (const [a, b] of pairs) {
    const u = nodes.get(a),
      v = nodes.get(b);
    if (u !== undefined && v !== undefined && u !== v) {
      adjacent[u]?.add(v);
      adjacent[v]?.add(u);
    }
  }
  const paths: Array<Array<number>> = [];
  const degrees = adjacent.map((neighbors): number => neighbors.size);
  function walk(start: number): void {
    const path = [start];
    let current = start;
    do {
      const next = adjacent[current]?.values().next().value;
      if (next === undefined) {
        break;
      }
      adjacent[current]?.delete(next);
      adjacent[next]?.delete(current);
      path.push(next);
      current = next;
    } while (degrees[current] === 2 && current !== start);
    if (current < start) {
      path.reverse();
    }
    paths.push(path);
  }
  for (const [i, neighbors] of adjacent.entries()) {
    if (degrees[i] === 2) {
      continue;
    }
    if (degrees[i] === 0) {
      paths.push([i]);
    }
    while (neighbors.size > 0) {
      walk(i);
    }
  }
  for (const [i, neighbors] of adjacent.entries()) {
    // A cycle cannot be a single open facial arc. Record the closing edge
    // separately so that the measurement stays flagged until review.
    if (neighbors.size > 0) {
      walk(i);
      paths.push([i]);
    }
  }
  const margin: Array<Point> = [],
    marginBreaks: Array<number> = [];
  paths.sort((a, b): number => (a[0] ?? 0) - (b[0] ?? 0));
  for (const path of paths) {
    if (margin.length > 0) {
      marginBreaks.push(margin.length);
    }
    for (const index of path) {
      const p = ordered[index];
      if (p !== undefined) {
        margin.push(p);
      }
    }
  }
  return { margin, marginBreaks };
}

export function inspectParts(
  parts: ReadonlyArray<ScanPart>,
  seg: ToothSegmentation,
  jaw: SimJaw,
): Map<number, Inspection> {
  const result = new Map<number, Inspection>();
  // Most vertices belong to a single region. Allocate a Set only at a seam.
  const labels = new Map<VertexKey, number>();
  const seams = new Map<VertexKey, Set<number>>();
  function hasLabel(k: VertexKey, id: number): boolean {
    return labels.get(k) === id || seams.get(k)?.has(id) === true;
  }
  for (const part of parts) {
    for (let i = 0; i < part.positions.length; i += 3) {
      const k = key(vertex(part.positions, i));
      const first = labels.get(k);
      if (first === undefined) {
        labels.set(k,part.label);
      } else if (first !== part.label) {
        const extra = seams.get(k);
        if (extra === undefined) {
          seams.set(k, new Set([part.label]));
        } else {
          extra.add(part.label);
        }
      }
    }
  }
  const gumEdges = new Set<string>();
  for (const part of parts) {
    if (part.label !== GINGIVA) {
      continue;
    }
    const corners: Array<VertexKey> = [];
    for (let i = 0; i < part.positions.length; i += 3) {
      const k = key(vertex(part.positions, i));
      if (seams.has(k)) {
        for (const prev of corners) {
          gumEdges.add(edgeKey(prev, k));
        }
        corners.push(k);
      }
      if (i % 9 === 6) {
        corners.length = 0;
      }
    }
  }
  const order = jawLabels(jaw).slice(1);
  const sign = jaw === "upper" ? -1 : 1;
  for (const part of parts) {
    const site = seg.sites.find((s): boolean => s.tooth === part.label);
    if (site === undefined) {
      continue;
    }
    const unique = new Map<VertexKey, Point>();
    const pairs: Array<[VertexKey, VertexKey]> = [];
    const corners: Array<VertexKey> = [];
    for (let i = 0; i < part.positions.length; i += 3) {
      const p = vertex(part.positions, i);
      const k = key(p);
      unique.set(k, p);
      if (hasLabel(k, GINGIVA)) {
        corners.forEach((prev): void => {
          if (gumEdges.has(edgeKey(prev, k))) {
            pairs.push([prev, k]);
          }
        });
        corners.push(k);
      }
      if (i % 9 === 6) {
        corners.length = 0;
      }
    }
    const points = Array.from(unique.values());
    const margin: Array<Point> = [];
    const markers: Array<Marker> = [];
    const c = Math.cos(site.theta);
    const s = Math.sin(site.theta);
    const radial = (p: Point): number =>
      (p[0] - site.position[0]) * c + (p[1] - site.position[1]) * s;
    for (const [k, p] of unique) {
      if (hasLabel(k, GINGIVA) && radial(p) > 0) {
        margin.push(p);
      }
    }
    margin.sort((a, b): number => sign * (a[2] - b[2]) || radial(b) - radial(a));
    const zenith = margin[0];
    if (zenith !== undefined) {
      markers.push({ name: "Zênite gengival estimado", point: zenith });
    }
    const side = (p: Point): number => -s * p[0] + c * p[1];
    const ordered = margin.toSorted(
      (a, b): number => side(a) - side(b) || a[2] - b[2] || radial(a) - radial(b),
    );
    for (const fraction of [0.2, 0.8]) {
      const p = ordered[Math.floor(ordered.length * fraction)];
      if (p !== undefined) {
        markers.push({ name: "Margem cervical estimada", point: p });
      }
    }
    const index = order.indexOf(site.tooth);
    for (const id of [order[index - 1], order[index + 1]]) {
      if (id === undefined) {
        continue;
      }
      const contact = points.filter((p): boolean => hasLabel(key(p), id));
      if (contact.length === 0) {
        continue;
      }
      const average = contact.reduce((v, p): number => v + p[2], 0) / contact.length;
      contact.sort((a, b): number => Math.abs(a[2] - average) - Math.abs(b[2] - average));
      const p = contact[0];
      if (p !== undefined) {
        const sideName = id % 10 <= site.tooth % 10 ? "mesial" : "distal";
        markers.push({ name: "Contato " + sideName + " estimado com " + id, point: p });
      }
    }
    points.sort((a, b): number => sign * (b[2] - a[2]));
    const top = points[0];
    if (top === undefined) {
      continue;
    }
    const peaks: Array<Point> = [];
    const incisor = site.tooth % 10 <= 2;
    // Local maxima within a 1 mm disk; suppress duplicate apex samples on the same cusp.
    const summitBins = new Map<string, Array<Point>>();
    for (const q of points) {
      if (sign * (top[2] - q[2]) > 1.6) {
        break;
      }
      const k = Math.floor(q[0]) + "/" + Math.floor(q[1]);
      const bin = summitBins.get(k);
      if (bin === undefined) {
        summitBins.set(k, [q]);
      } else {
        bin.push(q);
      }
    }
    for (const p of points) {
      if (sign * (top[2] - p[2]) > 1.6 || peaks.length >= (incisor ? 1 : 5)) {
        break;
      }
      if (peaks.some((q): boolean => Math.hypot(q[0] - p[0], q[1] - p[1]) < 2)) {
        continue;
      }
      let higher = false;
      for (let dx = -1; dx <= 1 && !higher; dx++) {
        for (let dy = -1; dy <= 1 && !higher; dy++) {
          const bin = summitBins.get(Math.floor(p[0]) + dx + "/" + (Math.floor(p[1]) + dy));
          higher =
            bin?.some(
              (q): boolean =>
                sign * (q[2] - p[2]) > 0.03 && Math.hypot(q[0] - p[0], q[1] - p[1]) < 1,
            ) === true;
        }
      }
      if (higher) {
        continue;
      }
      peaks.push(p);
      markers.push({ name: incisor ? "Borda incisal estimada" : "Cúspide estimada", point: p });
    }
    const reviewLabel = suspectIslands(part.positions);
    const signals = surfaceSignals(points.map((p): Point => [side(p), radial(p), sign * p[2]]));
    if (reviewLabel) {
      signals.unshift("Conferir FDI e separação das superfícies antes da entrega");
    }
    result.set(site.tooth, {
      markers,
      reviewLabel,
      ...marginTrace(ordered, pairs),
      signals,
    });
  }
  return result;
}
