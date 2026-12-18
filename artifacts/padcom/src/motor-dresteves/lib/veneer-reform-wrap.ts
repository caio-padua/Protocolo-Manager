import type { SolidMesh } from "./tooth-reconstruction";

type Rim = {
  count: number;
  walls: Map<number, number>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

// Find the broadest usable incisal run. A reversal of X can fold a ruled
// strip back through itself. Refuse a short fragment or a one-sided patch.
function incisalRun(p: Float32Array, rim: Rim): Array<number> | null {
  const { walls, minX, maxX, minZ, maxZ } = rim;
  const center = 0.5 * (minX + maxX);
  const width = maxX - minX;
  const threshold = minZ + 0.72 * (maxZ - minZ);
  const x = (i: number): number => p[3 * i] ?? Number.NaN;
  const z = (i: number): number => p[3 * i + 2] ?? Number.NaN;
  let low = -1;
  for (const id of walls.keys()) {
    if (low < 0 || z(id) < z(low)) {
      low = id;
    }
  }
  let run: Array<number> = [];
  let best: Array<number> = [];
  let span = 0;
  let id = low;
  for (let k = 0; k < walls.size; k++) {
    const next = walls.get(id);
    if (next === undefined) {
      return null;
    }
    if (z(id) >= threshold && z(next) >= threshold && x(next) > x(id) + 1e-4) {
      if (run.length === 0) {
        run.push(id);
      }
      run.push(next);
      const start = x(run[0] ?? id);
      if (
        start < center - width * 0.1 &&
        x(next) > center + width * 0.1 &&
        x(next) - start > span
      ) {
        best = run;
        span = x(next) - start;
      }
    } else {
      run = [];
    }
    id = next;
  }
  return id === low && span > 0.35 * width ? best : null;
}

// Find the first incisal surface along -Z at each new support point.
// Work is proportional to triangles plus the candidates of each X slice.
function slice(support: Float32Array, x: number): (y: number) => number {
  const candidates: Array<number> = [];
  for (let i = 0; i < support.length; i += 9) {
    const a = support[i] ?? 0;
    const b = support[i + 3] ?? 0;
    const c = support[i + 6] ?? 0;
    if (x >= Math.min(a, b, c) - 1e-6 && x <= Math.max(a, b, c) + 1e-6) {
      candidates.push(i);
    }
  }
  return (y: number): number => {
    let top = -Infinity;
    for (const i of candidates) {
      const ax = support[i] ?? 0;
      const ay = support[i + 1] ?? 0;
      const az = support[i + 2] ?? 0;
      const bx = (support[i + 3] ?? 0) - ax;
      const by = (support[i + 4] ?? 0) - ay;
      const cx = (support[i + 6] ?? 0) - ax;
      const cy = (support[i + 7] ?? 0) - ay;
      const det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-12) {
        continue;
      }
      const u = ((x - ax) * cy - (y - ay) * cx) / det;
      const v = (bx * (y - ay) - by * (x - ax)) / det;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) {
        top = Math.max(
          top,
          az + u * ((support[i + 5] ?? 0) - az) + v * ((support[i + 8] ?? 0) - az),
        );
      }
    }
    return top;
  };
}

// Width is the horizontal extent along local -Y, not an increase in height.
// Only extend where *all* rays hit the supplied crown. No flat bridge over
// absent support, disconnected surface, or an incisal crest still ascending.
export function incisalReturn(
  mesh: SolidMesh,
  rim: Rim,
  support: Float32Array,
  width: number,
): SolidMesh | null {
  const { positions: p, index } = mesh;
  const { count, minZ, maxZ } = rim;
  const chain = incisalRun(p, rim);
  if (
    !chain ||
    support.length % 9 !== 0 ||
    support.length === 0 ||
    chain.length * support.length > 180_000_000 ||
    !support.every((v): boolean => Number.isFinite(v))
  ) {
    return null;
  }
  const steps = Math.round(width * 10);
  const total = count + steps * chain.length;
  const positions = new Float32Array(total * 6);
  positions.set(p.subarray(0, count * 3));
  positions.set(p.subarray(count * 3), total * 3);
  const vertex = (j: number, step: number): number =>
    step === 0 ? (chain[j] ?? -1) : count + j * steps + step - 1;
  for (const [j, id] of chain.entries()) {
    const x = p[3 * id] ?? Number.NaN;
    const y = p[3 * id + 1] ?? Number.NaN;
    const ray = slice(support, x);
    let prev = p[3 * id + 2] ?? Number.NaN;
    for (let s = 1; s <= steps; s++) {
      const rear = y - (s * width) / steps;
      const h = ray(rear);
      const middle = ray(rear + width / (2 * steps));
      if (
        !Number.isFinite(h + middle) ||
        Math.abs(middle - 0.5 * (prev + h)) > 0.1 ||
        h < minZ + (maxZ - minZ) * 0.55 ||
        Math.abs(h - prev) > 0.5 ||
        (s === steps && h > prev + 0.015)
      ) {
        return null;
      }
      // At the turn, carry the former facial rim above the support.
      // A purely horizontal seam can otherwise cross the descending wall.
      if (s === 1) {
        const out = 3 * (id + total);
        const reach = Math.max(0, (positions[out + 1] ?? y) - y);
        const lift = Math.max(0, prev - h) * reach * (steps / width);
        positions[out + 2] = Math.max(positions[out + 2] ?? prev, prev + 0.05 + lift);
      }
      const i = vertex(j, s);
      const fade = Math.min(1, j, chain.length - 1 - j, (steps - s) * 0.5, s * 0.5);
      const z = h + 0.04 * fade;
      positions.set([x, rear, z], i * 3);
      positions.set([x, rear, z + 0.05 + 0.11 * fade], (i + total) * 3);
      prev = h;
    }
  }
  const pairs: Array<number> = [];
  const sides: Array<number> = [];
  const face = (a: number, b: number, c: number): void => {
    pairs.push(c, b, a, a + total, b + total, c + total);
  };
  const wall = (a: number, b: number): void => {
    sides.push(a, b, b + total, a, b + total, a + total);
  };
  const seam = new Set(chain.slice(0, -1));
  for (let i = 0; i < index.length; i += 6) {
    const a = index[i] ?? count;
    const b = index[i + 1] ?? count;
    const c = index[i + 2] ?? count;
    if (c < count) {
      face(c, b, a);
    } else if (!seam.has(a)) {
      wall(a, b);
    }
  }
  for (let j = 0; j + 1 < chain.length; j++) {
    const left = 3 * vertex(j, 0);
    const right = 3 * vertex(j + 1, 0);
    const middleX = ((p[left] ?? 0) + (p[right] ?? 0)) / 2;
    const ray = slice(support, middleX);
    for (let s = 1; s <= steps; s++) {
      const a = vertex(j, s - 1);
      const b = vertex(j + 1, s - 1);
      const c = vertex(j + 1, s);
      const d = vertex(j, s);
      // Probe the middle of the shared diagonal, including between columns.
      const middleY = ((positions[a * 3 + 1] ?? 0) + (positions[c * 3 + 1] ?? 0)) / 2;
      const middleZ = ((positions[a * 3 + 2] ?? 0) + (positions[c * 3 + 2] ?? 0)) / 2;
      const seat = ray(middleY);
      if (!Number.isFinite(seat) || Math.abs(seat - middleZ) > 0.12) {
        return null;
      }
      face(a, d, c);
      face(a, c, b);
      if (j === 0) {
        wall(a, d);
      }
      if (s === steps) {
        wall(d, c);
      }
      if (j === chain.length - 2) {
        wall(c, b);
      }
    }
  }
  return { positions, index: Uint32Array.from(pairs.concat(sides)) };
}
