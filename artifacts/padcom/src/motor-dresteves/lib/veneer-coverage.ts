import { Vector3 } from "three";
import type { BufferGeometry, Matrix4 } from "three";
import type { SolidMesh } from "./tooth-reconstruction";
import { veneerRim } from "./veneer-rim";

type Point = [number, number, number];
type Direction = "reference" | "cervical";
export type MarginInterval = {
  direction: Direction;
  fromMm: number;
  toMm: number;
  reason: "gap" | "deviation";
};
export type MarginCoverage = {
  within: number;
  sampled: number;
  worstMm: number;
  referenceWorstMm: number;
  cervicalWorstMm: number;
  referenceMm: number;
  cervicalMm: number;
  perimeterMm: number;
  analysedMm: number;
  pendingMm: number;
  gapMm: number;
  pendingSegments: Array<MarginInterval>;
  complete: boolean;
  toleranceMm: number;
  worstFrom: Direction;
  worstPoint: Point;
  worstTo: Point;
  upperBoundMm: number;
};
const LIMIT = 0.25;
const STEP = 0.05;
const PRECISION = 0.001;
type Segment = { a: Vector3; d: Vector3; length: number; gap: boolean };
type Match = { at: Vector3; touch: Vector3; distance: number; target: Segment };

function chain(points: ReadonlyArray<Vector3>, gaps?: ReadonlySet<number>): Array<Segment> {
  const segments: Array<Segment> = [];
  for (const [i, point] of points.entries()) {
    const prev = points[i - 1];
    if (prev === undefined) {
      continue;
    }
    const d = point.clone().sub(prev);
    const length = d.length();
    if (length > 0 || gaps?.has(i) === true) {
      segments.push({ a: prev, d, length, gap: gaps?.has(i) === true });
    }
  }
  return segments;
}

function targets(edges: ReadonlyArray<Segment>): Array<Segment> {
  const result = edges.filter((s): boolean => !s.gap);
  // A missing edge never becomes an imaginary straight support. Its two endpoints
  // still count as observed positions, even if either one is isolated.
  for (const edge of edges) {
    if (edge.gap) {
      result.push(
        { a: edge.a, d: new Vector3(), length: 0, gap: false },
        { a: edge.a.clone().add(edge.d), d: new Vector3(), length: 0, gap: false },
      );
    }
  }
  return result;
}

function cost(edges: ReadonlyArray<Segment>, candidates: number): number {
  let work = 1;
  for (const edge of edges) {
    work += edge.gap ? 1 : Math.ceil(edge.length / STEP);
  }
  return work > 50_000 ? Infinity : work * candidates;
}

function distanceSquared(p: Vector3, s: Segment): number {
  const x = p.x - s.a.x,
    y = p.y - s.a.y,
    z = p.z - s.a.z;
  const t =
    s.length === 0
      ? 0
      : Math.max(0, Math.min(1, (x * s.d.x + y * s.d.y + z * s.d.z) / (s.length * s.length)));
  return (x - s.d.x * t) ** 2 + (y - s.d.y * t) ** 2 + (z - s.d.z * t) ** 2;
}
function match(p: Vector3, to: ReadonlyArray<Segment>): Match {
  let selected: Segment | undefined;
  let best = Infinity;
  for (const s of to) {
    const dist = distanceSquared(p, s);
    if (dist < best) {
      best = dist;
      selected = s;
    }
  }
  if (selected === undefined) {
    throw new Error("Contorno sem segmento de referência.");
  }
  const { a, d, length } = selected;
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / (length * length)));
  return {
    at: p,
    touch: a.clone().addScaledVector(d, t),
    distance: Math.sqrt(best),
    target: selected,
  };
}
function append(list: Array<MarginInterval>, piece: MarginInterval): void {
  const last = list.at(-1);
  if (
    last !== undefined &&
    last.direction === piece.direction &&
    last.reason === piece.reason &&
    Math.abs(last.toMm - piece.fromMm) < 1e-8
  ) {
    last.toMm = piece.toMm;
  } else {
    list.push(piece);
  }
}

type Directed = {
  within: number;
  sampled: number;
  worst: Match;
  length: number;
  gaps: number;
  upper: number;
};

function assess(
  source: ReadonlyArray<Segment>,
  first: Vector3,
  to: ReadonlyArray<Segment>,
  direction: Direction,
  pending: Array<MarginInterval>,
): Directed {
  const initial = match(first, to);
  const state: Directed = {
    within: initial.distance <= LIMIT ? 1 : 0,
    sampled: 1,
    worst: initial,
    length: 0,
    gaps: 0,
    upper: initial.distance,
  };
  function check(p: Vector3, station: boolean): Match {
    const m = match(p, to);
    if (station) {
      state.sampled += 1;
      if (m.distance <= LIMIT) {
        state.within += 1;
      }
    }
    if (m.distance > state.worst.distance) {
      state.worst = m;
    }
    state.upper = Math.max(state.upper, m.distance);
    return m;
  }
  // Distance to the union is 1-Lipschitz. Distance to one segment is convex.
  // Use both bounds and refine near threshold crossings or unresolved peaks.
  function visit(a: Match, b: Match, from: number, toMm: number): void {
    const ds = toMm - from;
    const low = Math.max(a.distance, b.distance);
    const upper =
      a.target === b.target
        ? low
        : Math.min(
            (ds + a.distance + b.distance) / 2,
            Math.max(a.distance, Math.sqrt(distanceSquared(b.at, a.target))),
            Math.max(b.distance, Math.sqrt(distanceSquared(a.at, b.target))),
          );
    const inside = upper <= LIMIT;
    const outside = (a.distance + b.distance - ds) / 2 > LIMIT;
    if (ds > PRECISION && ((!inside && !outside) || upper > state.worst.distance + PRECISION)) {
      const mid = check(a.at.clone().lerp(b.at, 0.5), false);
      visit(a, mid, from, (from + toMm) / 2);
      visit(mid, b, (from + toMm) / 2, toMm);
      return;
    }
    state.upper = Math.max(state.upper, upper);
    if (!inside) {
      append(pending, { direction, fromMm: from, toMm, reason: "deviation" });
    }
  }
  let prev = initial;
  for (const seg of source) {
    const end = state.length + seg.length;
    if (seg.gap) {
      state.gaps += seg.length;
      append(pending, { direction, fromMm: state.length, toMm: end, reason: "gap" });
      prev = check(seg.a.clone().add(seg.d), true);
    } else {
      const count = Math.max(1, Math.ceil(seg.length / STEP));
      for (let j = 1; j <= count; j++) {
        const next = check(seg.a.clone().addScaledVector(seg.d, j / count), true);
        visit(
          prev,
          next,
          state.length + (seg.length * (j - 1)) / count,
          state.length + (seg.length * j) / count,
        );
        prev = next;
      }
    }
    state.length = end;
  }
  return state;
}

function tuple(v: Vector3): Point {
  return [v.x, v.y, v.z];
}

/**
 * Measure cervical correspondence in both directions. Pending intervals are
 * parametrized by length along their own curve. Reference gaps retain only
 * their end-to-end chord as an estimate of the missing span.
 * @param points - Ordered estimated facial margin in the scan.
 * @param mesh - Paired lens mesh in tooth-local millimetres.
 * @param toScan - Tooth matrix with the original height normalization restored.
 * @param breaks - Indices that begin a different connected trace, if supplied.
 * @returns A geometric comparison, or null without a usable lens or reference.
 */
export function measureMeshMargin(
  points: ReadonlyArray<Point>,
  mesh: SolidMesh,
  toScan: Matrix4,
  breaks?: ReadonlyArray<number>,
): MarginCoverage | null {
  if (
    points.length < 2 ||
    points.length > 20_000 ||
    points.some(
      (p): boolean =>
        p.length !== 3 || !p.every((v): boolean => Number.isFinite(v) && Math.abs(v) <= 1e6),
    ) ||
    breaks?.some((i): boolean => !Number.isInteger(i) || i < 1 || i >= points.length) === true
  ) {
    return null;
  }
  const rim = veneerRim(mesh, toScan);
  if (rim === null) {
    return null;
  }
  const source = points.map((p): Vector3 => new Vector3(...p));
  const start = source[0];
  const base = rim.cervical[0];
  if (start === undefined || base === undefined) {
    return null;
  }
  const gaps = new Set(breaks);
  // Legacy arrays carry no edge connectivity. Never count a long unsupported
  // jump as a measured interval. Reviewed scan edges can provide explicit breaks.
  if (breaks === undefined) {
    for (const [i, p] of source.entries()) {
      const q = source[i - 1];
      if (q !== undefined && q.distanceTo(p) > 0.75) {
        gaps.add(i);
      }
    }
  }
  const drawn = chain(source, gaps),
    outline = chain(rim.cervical);
  if (outline.length === 0 || drawn.length === 0) {
    return null;
  }
  const reverseTargets = targets(drawn);
  // Refuse unbounded work from damaged coordinates or implausibly large margins.
  if (
    reverseTargets.length === 0 ||
    cost(drawn, outline.length) + cost(outline, reverseTargets.length) > 10_000_000
  ) {
    return null;
  }
  const pendingSegments: Array<MarginInterval> = [];
  const fwd = assess(drawn, start, outline, "reference", pendingSegments);
  const reverse = assess(outline, base, reverseTargets, "cervical", pendingSegments);
  const fromRef = fwd.worst.distance >= reverse.worst.distance;
  const worst = fromRef ? fwd.worst : reverse.worst;
  const upperBoundMm = Math.max(fwd.upper, reverse.upper);
  return {
    within: fwd.within,
    sampled: fwd.sampled,
    worstMm: worst.distance,
    referenceWorstMm: fwd.worst.distance,
    cervicalWorstMm: reverse.worst.distance,
    referenceMm: fwd.length,
    cervicalMm: reverse.length,
    perimeterMm: rim.perimeterMm,
    analysedMm: Math.max(0, fwd.length - fwd.gaps),
    pendingMm: pendingSegments.reduce(
      (acc, s): number => acc + (s.direction === "reference" ? s.toMm - s.fromMm : 0),
      0,
    ),
    gapMm: fwd.gaps,
    pendingSegments,
    toleranceMm: LIMIT,
    complete: gaps.size === 0 && pendingSegments.length === 0 && upperBoundMm <= LIMIT,
    worstFrom: fromRef ? "reference" : "cervical",
    worstPoint: tuple(worst.at),
    worstTo: tuple(worst.touch),
    upperBoundMm,
  };
}

/**
 * Evaluate the internal cervical edge of the actual indexed preview geometry.
 * @param points - Ordered facial target in scan coordinates.
 * @param geometry - Paired local lens with a closed intaglio.
 * @param toScan - Placement matrix in millimetres, shared with the arch view.
 * @param breaks - Indices after unobserved spans of the scan margin.
 * @returns Bidirectional distances and pending arc-length intervals.
 */
export function measureMargin(
  points: ReadonlyArray<Point>,
  geometry: BufferGeometry,
  toScan: Matrix4,
  breaks?: ReadonlyArray<number>,
): MarginCoverage | null {
  const pos = geometry.getAttribute("position");
  const index = geometry.index;
  if (
    points.length === 0 ||
    index === null ||
    pos === undefined ||
    pos.itemSize !== 3 ||
    index.itemSize !== 1
  ) {
    return null;
  }
  const positions =
    pos.array.length === pos.count * 3 && !pos.normalized
      ? new Float32Array(pos.array)
      : Float32Array.from({ length: pos.count * 3 }, (_, i): number =>
          pos.getComponent(Math.floor(i / 3), i % 3),
        );
  return measureMeshMargin(
    points,
    {
      positions,
      index: new Uint32Array(index.array),
    },
    toScan,
    breaks,
  );
}
