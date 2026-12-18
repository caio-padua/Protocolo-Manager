export type ContactPoint = { x: number; z: number };

const BIN = 0.25;
const MIN_DEPTH = 0.6;
const MAX_DISTANCE = 3.2;

function percentile(values: Array<number>, fraction: number): number {
  if (values.length === 0) { return Number.NaN; }
  const ordered = values.toSorted((a, b) => a - b);
  return ordered[Math.min(ordered.length - 1, Math.floor(ordered.length * fraction))] ?? Number.NaN;
}

/**
 * Finds a deep incisal contact around the calculated centre of an anterior crown.
 * Posterior occlusal grooves are deliberately excluded.
 * @param points - Crown centroids in the tooth frame, with z towards the biting edge.
 * @param tooth - FDI tooth number.
 * @returns Local x of the contact, or null when the evidence is insufficient.
 */
export function anteriorContactCut(points: ReadonlyArray<ContactPoint>, tooth: number): number | null {
  const position = tooth % 10;
  if (position < 1 || position > 3 || points.length < 40) { return null; }
  const xs = points.map((point) => point.x);
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  if (max - min < 4) { return null; }
  const count = Math.ceil((max - min) / BIN) + 1;
  type ProfileBucket = { x: number; values: Array<number> };
  const buckets = Array.from({ length: count }, (): ProfileBucket => ({ x: 0, values: [] }));
  buckets.forEach((bucket, index) => { bucket.x = min + index * BIN; });
  for (const point of points) {
    const index = Math.max(0, Math.min(count - 1, Math.round((point.x - min) / BIN)));
    buckets[index]?.values.push(point.z);
  }
  const profile = buckets.map((bucket) => percentile(bucket.values, 0.9));
  for (let index = 0; index < profile.length; index += 1) {
    if (Number.isFinite(profile[index])) { continue; }
    const previous = profile[index - 1];
    const next = profile[index + 1];
    let replacement = Number.NaN;
    if (Number.isFinite(previous)) { replacement = previous ?? Number.NaN; }
    else if (Number.isFinite(next)) { replacement = next ?? Number.NaN; }
    profile[index] = replacement;
  }
  let best: { x: number; depth: number } | null = null;
  for (let index = 0; index < count; index += 1) {
    const bucket = buckets[index];
    const value = profile[index];
    if (bucket === undefined || value === undefined || !Number.isFinite(value)) { continue; }
    const x = bucket.x;
    if (Math.abs(x) > MAX_DISTANCE || x < min + 1 || x > max - 1) { continue; }
    const left = profile.slice(Math.max(0, index - 5), index).filter((candidate) => Number.isFinite(candidate));
    const right = profile.slice(index + 1, Math.min(count, index + 6)).filter((candidate) => Number.isFinite(candidate));
    if (left.length === 0 || right.length === 0) { continue; }
    const depth = Math.min(Math.max(...left), Math.max(...right)) - value;
    if (depth >= MIN_DEPTH && (best === null || depth > best.depth)) { best = { x, depth }; }
  }
  if (best === null) { return null; }
  const kept = points.filter((point) => keepAnteriorSide(point.x, best.x, tooth));
  if (kept.length < points.length * 0.42 || kept.length > points.length * 0.96) { return null; }
  const keptXs = kept.map((point) => point.x);
  if (Math.max(...keptXs) - Math.min(...keptXs) < 3) { return null; }
  return best.x;
}

/** The right quadrants keep the surface before the contact; the left quadrants keep the other side.
 * @param x Local mesiodistal coordinate.
 * @param cut Contact boundary coordinate.
 * @param tooth FDI tooth number.
 * @returns Whether the point belongs to the selected tooth side.
 */
export function keepAnteriorSide(x: number, cut: number, tooth: number): boolean {
  const quadrant = Math.floor(tooth / 10);
  return quadrant === 1 || quadrant === 4 ? x <= cut : x >= cut;
}

export type ToothSide = "mesial" | "distal";
export type NeighbourState = { tooth: number | null; contact: "touching" | "none" };
export type ToothCutPlan = Record<ToothSide, NeighbourState>;

/**
 * Central incisors meet across the midline: 11↔21 and 31↔41.
 * @param quadrant - FDI quadrant 1–4.
 * @returns The quadrant on the other side of the midline.
 */
function midline(quadrant: number): number {
  return quadrant % 2 === 1 ? quadrant + 1 : quadrant - 1;
}

/**
 * Plans the mesial and distal boundaries by checking the adjacent FDI teeth. A terminal tooth,
 * or one next to a gap, gets `contact: "none"` on the free side, so its face stays whole and rounded.
 * @param tooth - FDI tooth number.
 * @param present - FDI teeth present in the same jaw.
 * @returns Neighbour on each side, or none.
 */
export function cutPlan(tooth: number, present: ReadonlySet<number>): ToothCutPlan {
  const quadrant = Math.floor(tooth / 10);
  const position = tooth % 10;
  const mesialNeighbour = position === 1 ? midline(quadrant) * 10 + 1 : quadrant * 10 + position - 1;
  const distalNeighbour = position < 8 ? quadrant * 10 + position + 1 : null;
  const state = (neighbour: number | null): NeighbourState => (neighbour !== null && present.has(neighbour) ? { tooth: neighbour, contact: "touching" } : { tooth: null, contact: "none" });
  return { mesial: state(mesialNeighbour), distal: state(distalNeighbour) };
}
