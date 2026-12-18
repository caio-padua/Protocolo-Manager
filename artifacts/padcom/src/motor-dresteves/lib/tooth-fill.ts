/**
 * Pure geometry for the isolated real tooth: the same-FDI atlas tooth is molded onto the
 * patient's scanned crown, and the cervical band is shaded where the tooth narrows near the gum.
 * Tooth frame: z up (crown), cervical margin near z = baseZ, buccal towards +y.
 */

export type Vec3 = [number, number, number];

/** Mesiodistal window of scan points allowed to pull the crown (excludes the neighbour's shell). */
type Bounds = { minX: number; maxX: number };
type MoldProfile = { z0: number; step: number; samples: Array<Bounds> };
export type MoldWindow = Bounds & { profile?: MoldProfile };

export type MoldOptions = {
  /** Distance in mm up to which an atlas vertex is drawn fully onto the scan. */
  full: number;
  /** Distance in mm beyond which the scan has no influence. */
  reach: number;
  /** Height in mm above the margin over which the pull fades in, so the root meets the crown without a step. */
  neckFade: number;
  /** Cervical margin height in the tooth frame. */
  baseZ: number;
  /** Point inside the crown used to tell which side of the tooth a scan point belongs to. */
  centre: Vec3;
  window: MoldWindow;
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/**
 * @param edge0 - Lower edge.
 * @param edge1 - Upper edge.
 * @param x - Value.
 * @returns Hermite step between 0 and 1.
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(edge1 - edge0, 1e-9));
  return t * t * (3 - 2 * t);
}

type Grid = { cell: number; buckets: Map<string, Array<number>>; points: ArrayLike<number> };

function cellKey(x: number, y: number, z: number): string {
  return `${String(x)}:${String(y)}:${String(z)}`;
}

function buildGrid(points: ArrayLike<number>, cell: number, window: MoldWindow): Grid {
  const buckets = new Map<string, Array<number>>();
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i] ?? 0;
    const bounds = moldBoundsAt(window, points[i + 2] ?? 0);
    if (x < bounds.minX || x > bounds.maxX) {
      continue;
    }
    const key = cellKey(
      Math.floor(x / cell),
      Math.floor((points[i + 1] ?? 0) / cell),
      Math.floor((points[i + 2] ?? 0) / cell),
    );
    const list = buckets.get(key);
    if (list === undefined) {
      buckets.set(key, [i]);
    } else {
      list.push(i);
    }
  }
  return { cell, buckets, points };
}

const OFFSETS: ReadonlyArray<Vec3> = [-1, 0, 1].flatMap((dx): Array<Vec3> =>
  [-1, 0, 1].flatMap((dy): Array<Vec3> => [-1, 0, 1].map((dz): Vec3 => [dx, dy, dz])),
);

/**
 * Nearest scan point on the same side of the tooth as the vertex normal.
 * @param grid - Spatial grid of scan points.
 * @param p - Vertex position.
 * @param n - Vertex normal.
 * @param centre - Point inside the crown.
 * @param limitSq - Squared search radius.
 * @returns Index into the scan positions and squared distance, or null.
 */
function nearestSameSide(
  grid: Grid,
  p: Vec3,
  n: Vec3,
  centre: Vec3,
  limitSq: number,
): { index: number; distanceSq: number } | null {
  const gx = Math.floor(p[0] / grid.cell);
  const gy = Math.floor(p[1] / grid.cell);
  const gz = Math.floor(p[2] / grid.cell);
  let best = limitSq;
  let found = -1;
  const candidates = OFFSETS.flatMap(
    ([dx, dy, dz]): Array<number> => grid.buckets.get(cellKey(gx + dx, gy + dy, gz + dz)) ?? [],
  );
  for (const i of candidates) {
    const sx = grid.points[i] ?? 0;
    const sy = grid.points[i + 1] ?? 0;
    const sz = grid.points[i + 2] ?? 0;
    // Mesmo lado do dente: um vértice lingual nunca puxa a face vestibular de um incisivo fino.
    const sameSide =
      n[0] * (sx - centre[0]) + n[1] * (sy - centre[1]) + n[2] * (sz - centre[2]) > 0;
    const d = (sx - p[0]) ** 2 + (sy - p[1]) ** 2 + (sz - p[2]) ** 2;
    if (sameSide && d < best) {
      best = d;
      found = i;
    }
  }
  return found < 0 ? null : { index: found, distanceSq: best };
}

/**
 * Pulls atlas crown vertices onto the nearest scanned point on the same side of the tooth,
 * then relaxes the vertices the scanner never saw so they continue the real surface smoothly.
 * Mutates `positions`.
 * @param positions - Atlas vertex positions (indexed, welded) in the tooth frame.
 * @param normals - Outward vertex normals of the atlas surface.
 * @param neighbours - Vertex adjacency of the atlas surface.
 * @param moldable - 1 for vertices that may follow the scan (crown enamel).
 * @param scan - Scanned crown vertex positions in the same frame.
 * @param options - Snapping distances, margin and mesiodistal window.
 * @returns Per-vertex weight (0..1) of how much the scan moved each vertex.
 */
export function moldToScan(
  positions: Float32Array,
  normals: ArrayLike<number>,
  neighbours: ReadonlyArray<ReadonlySet<number>>,
  moldable: Uint8Array,
  scan: ArrayLike<number>,
  options: MoldOptions,
): Float32Array {
  const count = positions.length / 3;
  const weights = new Float32Array(count);
  // Keep the original cervical seam and the atlas palate fixed in every pass, including
  // displacement diffusion: zero attraction alone does not prevent neighbour drift.
  const locked = new Uint8Array(count);
  for (let v = 0; v < count; v += 1) {
    locked[v] =
      moldable[v] !== 1 ||
      (positions[v * 3 + 2] ?? 0) <= options.baseZ + 0.15 ||
      (normals[v * 3 + 1] ?? 0) < -0.25
        ? 1
        : 0;
  }
  const grid = buildGrid(scan, options.reach, options.window);
  const reachSq = options.reach * options.reach;
  const target = new Float32Array(positions.length);
  for (let v = 0; v < count; v += 1) {
    if (locked[v] === 1) {
      continue;
    }
    const px = positions[v * 3] ?? 0;
    const py = positions[v * 3 + 1] ?? 0;
    const pz = positions[v * 3 + 2] ?? 0;
    const nx = normals[v * 3] ?? 0;
    const ny = normals[v * 3 + 1] ?? 0;
    const nz = normals[v * 3 + 2] ?? 0;
    const hit = nearestSameSide(grid, [px, py, pz], [nx, ny, nz], options.centre, reachSq);
    if (hit === null) {
      continue;
    }
    const best = hit.distanceSq;
    const found = hit.index;
    const distance = Math.sqrt(best);
    const pull =
      distance <= options.full ? 1 : 1 - smoothstep(options.full, options.reach, distance);
    const weight = pull * smoothstep(0, options.neckFade, pz - options.baseZ);
    if (weight <= 0) {
      continue;
    }
    weights[v] = weight;
    target[v * 3] = grid.points[found] ?? px;
    target[v * 3 + 1] = grid.points[found + 1] ?? py;
    target[v * 3 + 2] = grid.points[found + 2] ?? pz;
  }
  let shift: Float32Array = new Float32Array(positions.length);
  for (let v = 0; v < count; v += 1) {
    const w = weights[v] ?? 0;
    if (w <= 0) {
      continue;
    }
    for (let k = 0; k < 3; k += 1) {
      const p = positions[v * 3 + k] ?? 0;
      shift[v * 3 + k] = ((target[v * 3 + k] ?? p) - p) * w;
    }
  }
  // O deslocamento é suavizado entre vizinhos: um fragmento solto do scan não cria aletas na coroa.
  for (let pass = 0; pass < SHIFT_SMOOTH_PASSES; pass += 1) {
    shift = smoothField(shift, neighbours, locked);
  }
  for (let i = 0; i < positions.length; i += 1) {
    positions[i] = (positions[i] ?? 0) + (shift[i] ?? 0);
  }
  relax(positions, neighbours, locked, weights, 4);
  return weights;
}

const SHIFT_SMOOTH_PASSES = 3;

function smoothField(
  field: Float32Array,
  neighbours: ReadonlyArray<ReadonlySet<number>>,
  locked: Uint8Array,
): Float32Array {
  const out = Float32Array.from(field);
  neighbours.forEach((adj, v): void => {
    if (locked[v] === 1 || adj.size === 0) {
      return;
    }
    for (let k = 0; k < 3; k += 1) {
      let sum = 0;
      for (const n of adj) {
        sum += field[n * 3 + k] ?? 0;
      }
      out[v * 3 + k] = 0.5 * (field[v * 3 + k] ?? 0) + 0.5 * (sum / adj.size);
    }
  });
  return out;
}

/**
 * Laplacian relaxation of moldable vertices, strongest where the scan did not hold them.
 * @param positions - Vertex positions, mutated.
 * @param neighbours - Vertex adjacency.
 * @param locked - Vertices that must remain at their original coordinates.
 * @param weights - Scan hold per vertex.
 * @param passes - Number of passes.
 */
function relax(
  positions: Float32Array,
  neighbours: ReadonlyArray<ReadonlySet<number>>,
  locked: Uint8Array,
  weights: Float32Array,
  passes: number,
): void {
  const count = positions.length / 3;
  for (let pass = 0; pass < passes; pass += 1) {
    const next = Float32Array.from(positions);
    for (let v = 0; v < count; v += 1) {
      const adj = neighbours[v];
      if (locked[v] === 1 || adj === undefined || adj.size === 0) {
        continue;
      }
      // Pontos vistos pelo scanner recebem só um polimento leve; o resto segue a superfície vizinha.
      const lambda = 0.15 + 0.45 * (1 - (weights[v] ?? 0));
      for (let k = 0; k < 3; k += 1) {
        let sum = 0;
        for (const n of adj) {
          sum += positions[n * 3 + k] ?? 0;
        }
        const p = positions[v * 3 + k] ?? 0;
        next[v * 3 + k] = p + (sum / adj.size - p) * lambda;
      }
    }
    positions.set(next);
  }
}

/**
 * Mean angular deviation between a vertex normal and its neighbours' normals: high on rough,
 * heterogeneous surface (the scanner's sign of exposed cervical), near 0 on smooth enamel.
 * @param normals - Vertex normals.
 * @param neighbours - Vertex adjacency.
 * @returns Roughness per vertex, 0 (smooth) upwards.
 */
export function surfaceRoughness(
  normals: ArrayLike<number>,
  neighbours: ReadonlyArray<ReadonlySet<number>>,
): Float32Array {
  const out = new Float32Array(neighbours.length);
  neighbours.forEach((adj, v): void => {
    if (adj.size === 0) {
      return;
    }
    let sum = 0;
    for (const n of adj) {
      const dot =
        (normals[v * 3] ?? 0) * (normals[n * 3] ?? 0) +
        (normals[v * 3 + 1] ?? 0) * (normals[n * 3 + 1] ?? 0) +
        (normals[v * 3 + 2] ?? 0) * (normals[n * 3 + 2] ?? 0);
      sum += Math.max(0, 1 - dot);
    }
    out[v] = sum / adj.size;
  });
  return out;
}

/**
 * Cervical shade weight (0 = pearl enamel, 1 = full cervical tone) for a crown or root vertex.
 * The band rises from the margin; rough surface inside the band deepens the tone.
 * @param heightAboveMargin - Vertex height above the cervical margin in mm (negative on the root).
 * @param crownHeight - Scanned crown height in mm.
 * @param roughness - Surface roughness from surfaceRoughness.
 * @returns Blend weight towards the cervical tone.
 */
export function cervicalWeight(
  heightAboveMargin: number,
  crownHeight: number,
  roughness: number,
): number {
  const band = Math.max(1.2, crownHeight * 0.24);
  if (heightAboveMargin < 0) {
    return 1 - smoothstep(0.3, 1.8, -heightAboveMargin);
  }
  const fade = 1 - smoothstep(band * 0.4, band, heightAboveMargin);
  return fade * (0.6 + 0.4 * clamp01(roughness / 0.08));
}

/**
 * Robust mesiodistal extent of the scanned crown: percentiles ignore stray neighbour fragments.
 * @param scan - Scanned crown positions.
 * @param axis - Coordinate index (0 x, 1 y, 2 z).
 * @param low - Lower percentile.
 * @param high - Upper percentile.
 * @returns Lower and upper value in mm.
 */
export function robustExtent(
  scan: ArrayLike<number>,
  axis: 0 | 1 | 2,
  low = 0.03,
  high = 0.97,
): [number, number] {
  const values: Array<number> = [];
  for (let i = axis; i < scan.length; i += 3) {
    values.push(scan[i] ?? 0);
  }
  if (values.length === 0) {
    return [0, 0];
  }
  values.sort((a, b): number => a - b);
  return [
    values[Math.floor((values.length - 1) * low)] ?? 0,
    values[Math.floor((values.length - 1) * high)] ?? 0,
  ];
}

/**
 * Window of scan points that may shape the crown: tight on a side touching a neighbour
 * (its shell must not stick to this tooth), relaxed on a free side (terminal tooth or gap).
 * @param extent - Robust mesiodistal extent of the scan crown.
 * @param mesialSign - +1 when the mesial neighbour lies towards +x, -1 otherwise.
 * @param mesialTouching - Mesial neighbour present.
 * @param distalTouching - Distal neighbour present.
 * @param scan - Optional local triangles, in mm. Each contacting side has its own envelope.
 * @returns Allowed x range.
 */
export function moldWindow(
  extent: [number, number],
  mesialSign: 1 | -1,
  mesialTouching: boolean,
  distalTouching: boolean,
  scan?: ArrayLike<number>,
): MoldWindow {
  const tight = 0.1;
  const free = 0.8;
  const plusTouching = mesialSign === 1 ? mesialTouching : distalTouching;
  const minusTouching = mesialSign === 1 ? distalTouching : mesialTouching;
  const bounds = {
    minX: extent[0] - (minusTouching ? tight : free),
    maxX: extent[1] + (plusTouching ? tight : free),
  };
  if (scan === undefined || (!plusTouching && !minusTouching)) {
    return bounds;
  }
  const span = extent[1] - extent[0];
  const [bottom, top] = robustExtent(scan, 2, 0.01, 0.99);
  if (!(span > 0.5 && top - bottom > 1)) {
    return bounds;
  }
  const bands = Array.from({ length: 9 }, (): Array<number> => []);
  const step = (top - bottom) / bands.length;
  for (let i = 0; i + 2 < scan.length; i += 3) {
    const x = scan[i];
    const z = scan[i + 2];
    if (x === undefined || z === undefined || !Number.isFinite(x) || z < bottom || z > top) {
      continue;
    }
    bands[Math.min(bands.length - 1, Math.floor((z - bottom) / step))]?.push(x);
  }
  if (bands.filter((band): boolean => band.length >= 24).length < 5) {
    return bounds;
  }
  // Keep the global fit for scaling. Only limit which points attract the surface.
  const limit = Math.min(0.65, span * 0.12);
  const bounded = (delta: number): number => Math.max(-limit, Math.min(limit, delta));
  const samples = bands.map((band, i): Bounds => {
    if (band.length < 24) {
      return bounds;
    }
    band.sort((a, b): number => a - b);
    const left = band[Math.floor((band.length - 1) * 0.07)] ?? extent[0];
    const right = band[Math.floor((band.length - 1) * 0.93)] ?? extent[1];
    // A weak convex prior only along the contact, strongest near the two shoulders.
    const shoulder = Math.min(0.1, span * 0.015) * ((2 * i) / (bands.length - 1) - 1) ** 2;
    return {
      minX: bounds.minX + (minusTouching ? bounded(left - extent[0] + shoulder) : 0),
      maxX: bounds.maxX + (plusTouching ? bounded(right - extent[1] - shoulder) : 0),
    };
  });
  return { ...bounds, profile: { z0: bottom + step / 2, step, samples } };
}

// Evaluate a quadratic B-spline within the local convex hull, without overshoot.
export function moldBoundsAt(window: MoldWindow, z: number): Bounds {
  const p = window.profile;
  if (p === undefined) {
    return window;
  }
  const x = Math.min(p.samples.length - 1, Math.max(0, (z - p.z0) / p.step));
  const i = Math.round(x);
  const t = x - i;
  const a = 0.5 * (0.5 - t) ** 2;
  const c = 0.5 * (0.5 + t) ** 2;
  const mid = p.samples[i] ?? window;
  const left = p.samples[i - 1] ?? mid;
  const right = p.samples[i + 1] ?? mid;
  return {
    minX: mid.minX + a * (left.minX - mid.minX) + c * (right.minX - mid.minX),
    maxX: mid.maxX + a * (left.maxX - mid.maxX) + c * (right.maxX - mid.maxX),
  };
}

/**
 * Distance from each vertex to the nearest open edge of a surface (the crown's cervical rim).
 * @param positions - Vertex positions.
 * @param index - Triangle indices.
 * @param maxZ - Open edges above this height (thin incisal edges, cusp tips) are not the cervical rim.
 * @returns Euclidean distance in mm to the closest rim vertex (Infinity when the surface is closed).
 */
export function rimDistances(
  positions: ArrayLike<number>,
  index: ArrayLike<number>,
  maxZ = Number.POSITIVE_INFINITY,
): Float32Array {
  const uses = new Map<string, number>();
  for (let i = 0; i < index.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const a = index[i + k] ?? 0;
      const b = index[i + ((k + 1) % 3)] ?? 0;
      const key = a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  const rim = new Set<number>();
  for (const [key, count] of uses) {
    if (count !== 1) {
      continue;
    }
    for (const part of key.split(":")) {
      const v = Number(part);
      if ((positions[v * 3 + 2] ?? 0) <= maxZ) {
        rim.add(v);
      }
    }
  }
  const rimList = [...rim];
  const out = new Float32Array(positions.length / 3).fill(Number.POSITIVE_INFINITY);
  for (let v = 0; v < out.length; v += 1) {
    let best = Number.POSITIVE_INFINITY;
    for (const r of rimList) {
      const d =
        ((positions[v * 3] ?? 0) - (positions[r * 3] ?? 0)) ** 2 +
        ((positions[v * 3 + 1] ?? 0) - (positions[r * 3 + 1] ?? 0)) ** 2 +
        ((positions[v * 3 + 2] ?? 0) - (positions[r * 3 + 2] ?? 0)) ** 2;
      if (d < best) {
        best = d;
      }
    }
    out[v] = Math.sqrt(best);
  }
  return out;
}

/** Rim sits this far outside the root surface and this far below its own height, in mm. */
export const SEAM_OVERLAP = 0.04;
export const SEAM_DROP = 0.25;

/**
 * Closes the cemento-enamel junction: crown vertices near the cervical rim are drawn onto the root's
 * own surface, fully at the rim and fading out over `band`, so crown and root read as one piece.
 * The rim follows the curved junction, higher on the proximal faces of anterior teeth.
 * Mutates `positions`.
 * @param positions - Crown vertex positions in the tooth frame.
 * @param normals - Crown vertex normals.
 * @param root - Root vertex positions near the junction.
 * @param centre - Point inside the tooth at the junction height.
 * @param band - Distance in mm from the rim over which the blend fades.
 * @param rim - Distance of each crown vertex to the cervical rim (rimDistances).
 * @returns Number of crown vertices moved.
 */
export function seamToRoot(
  positions: Float32Array,
  normals: ArrayLike<number>,
  root: ArrayLike<number>,
  centre: Vec3,
  band: number,
  rim: ArrayLike<number>,
): number {
  const reach = Math.max(band * 1.5, 1.2);
  const grid = buildGrid(root, reach, {
    minX: Number.NEGATIVE_INFINITY,
    maxX: Number.POSITIVE_INFINITY,
  });
  let moved = 0;
  for (let v = 0; v < positions.length / 3; v += 1) {
    const p: Vec3 = [positions[v * 3] ?? 0, positions[v * 3 + 1] ?? 0, positions[v * 3 + 2] ?? 0];
    const weight = 1 - smoothstep(0, band, rim[v] ?? Number.POSITIVE_INFINITY);
    if (weight <= 0) {
      continue;
    }
    const n: Vec3 = [normals[v * 3] ?? 0, normals[v * 3 + 1] ?? 0, 0];
    const hit = nearestSameSide(grid, p, n, centre, reach * reach);
    if (hit === null) {
      continue;
    }
    // O contorno encosta na raiz e a borda desce um pouco por fora dela: a junção fica coberta, sem fresta.
    const rx = (grid.points[hit.index] ?? p[0]) - centre[0];
    const ry = (grid.points[hit.index + 1] ?? p[1]) - centre[1];
    const radial = Math.max(Math.hypot(rx, ry), 1e-6);
    const tx = centre[0] + rx * (1 + SEAM_OVERLAP / radial);
    const ty = centre[1] + ry * (1 + SEAM_OVERLAP / radial);
    positions[v * 3] = p[0] + (tx - p[0]) * weight;
    positions[v * 3 + 1] = p[1] + (ty - p[1]) * weight;
    positions[v * 3 + 2] = p[2] - SEAM_DROP * weight * weight;
    moved += 1;
  }
  return moved;
}

/**
 * Spatial index answering "how far is the nearest point", within `cell` (farther returns Infinity).
 * @param points - xyz triples.
 * @param cell - Search radius and grid cell size.
 * @returns Distance query.
 */
export function distanceIndex(points: ArrayLike<number>, cell: number): (p: Vec3) => number {
  const grid = buildGrid(points, cell, {
    minX: Number.NEGATIVE_INFINITY,
    maxX: Number.POSITIVE_INFINITY,
  });
  return (p: Vec3): number => {
    const gx = Math.floor(p[0] / cell);
    const gy = Math.floor(p[1] / cell);
    const gz = Math.floor(p[2] / cell);
    let best = Number.POSITIVE_INFINITY;
    for (const [dx, dy, dz] of OFFSETS) {
      for (const i of grid.buckets.get(cellKey(gx + dx, gy + dy, gz + dz)) ?? []) {
        best = Math.min(
          best,
          ((grid.points[i] ?? 0) - p[0]) ** 2 +
            ((grid.points[i + 1] ?? 0) - p[1]) ** 2 +
            ((grid.points[i + 2] ?? 0) - p[2]) ** 2,
        );
      }
    }
    return Math.sqrt(best);
  };
}
