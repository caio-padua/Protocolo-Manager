import { teeth } from "@/motor-dresteves/lib/odontogram";

/** Label stored per scan triangle: 0 unmarked, 1 gingiva, otherwise an FDI tooth id. */
export const UNMARKED = 0;
export const GINGIVA = 1;

export type MarkJaw = "upper" | "lower";
export type MarkStore = { upper: Uint8Array | null; lower: Uint8Array | null };

export const MARK_JAWS: ReadonlyArray<MarkJaw> = ["upper", "lower"];

/**
 * Lists the labels a clinician may paint on one jaw.
 * @param jaw - Upper or lower scan.
 * @returns Gingiva followed by FDI teeth in chart order.
 */
export function jawLabels(jaw: MarkJaw): Array<number> {
  const right = jaw === "upper" ? 1 : 4;
  const left = jaw === "upper" ? 2 : 3;
  return [GINGIVA, ...[8, 7, 6, 5, 4, 3, 2, 1].map((p): number => right * 10 + p), ...[1, 2, 3, 4, 5, 6, 7, 8].map((p): number => left * 10 + p)];
}

/**
 * Returns the display color of a label as 0..1 RGB.
 * @param label - Triangle label.
 * @returns RGB tuple, or null for unmarked surfaces.
 */
export function labelColor(label: number): [number, number, number] | null {
  if (label === UNMARKED) { return null; }
  if (label > 100) { return [184 / 255, 140 / 255, 86 / 255]; }
  if (label === GINGIVA) { return [0.86, 0.45, 0.5]; }
  const tooth = teeth.find((t): boolean => t.id === label);
  if (tooth === undefined) { return null; }
  const hue = ((tooth.position * 47 + tooth.quadrant * 13) % 360) / 360;
  const f = (n: number): number => { const k = (n + hue * 12) % 12; return 0.62 - 0.32 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return [f(0), f(8), f(4)];
}

/**
 * Computes one centroid per triangle of a non-indexed position buffer.
 * @param positions - xyz per vertex, three vertices per triangle.
 * @returns xyz per triangle.
 */
export function faceCentroids(positions: ArrayLike<number>): Float32Array {
  const count = Math.floor(positions.length / 9);
  const out = new Float32Array(count * 3);
  for (let f = 0; f < count; f++) {
    for (let a = 0; a < 3; a++) {
      out[f * 3 + a] = ((positions[f * 9 + a] ?? 0) + (positions[f * 9 + 3 + a] ?? 0) + (positions[f * 9 + 6 + a] ?? 0)) / 3;
    }
  }
  return out;
}

/**
 * Paints every triangle whose centroid lies within the brush radius.
 * @param centroids - Triangle centroids.
 * @param labels - Mutable label per triangle.
 * @param point - Brush center in scan units (mm).
 * @param radius - Brush radius in mm.
 * @param label - Label to apply; UNMARKED erases.
 * @returns Indices of triangles that changed.
 */
export function paintFaces(centroids: Float32Array, labels: Uint8Array, point: readonly [number, number, number], radius: number, label: number): Array<number> {
  const changed: Array<number> = [];
  const r2 = radius * radius;
  for (let f = 0; f < labels.length; f++) {
    const dx = (centroids[f * 3] ?? 0) - point[0];
    const dy = (centroids[f * 3 + 1] ?? 0) - point[1];
    const dz = (centroids[f * 3 + 2] ?? 0) - point[2];
    if (dx * dx + dy * dy + dz * dz <= r2 && labels[f] !== label) { labels[f] = label; changed.push(f); }
  }
  return changed;
}

/**
 * Counts triangles per label, ignoring unmarked ones.
 * @param labels - Label per triangle.
 * @returns Label to triangle count.
 */
export function labelCounts(labels: Uint8Array | null): Map<number, number> {
  const counts = new Map<number, number>();
  if (labels === null) { return counts; }
  for (const l of labels) { if (l !== UNMARKED) { counts.set(l, (counts.get(l) ?? 0) + 1); } }
  return counts;
}

/**
 * Removes one label from a jaw.
 * @param labels - Label per triangle.
 * @param label - Label to clear.
 * @returns Indices of cleared triangles.
 */
export function clearLabel(labels: Uint8Array, label: number): Array<number> {
  const changed: Array<number> = [];
  for (let f = 0; f < labels.length; f++) { if (labels[f] === label) { labels[f] = UNMARKED; changed.push(f); } }
  return changed;
}

export type MarkingExport = { format: string; jaws: Record<string, Record<string, Array<number>>> };

/** Builds the downloadable marking.
 * @param store - Labels for both jaws.
 * @returns Plain JSON-ready object.
 */
export function exportMarking(store: MarkStore): MarkingExport {
  const jaws: Record<string, Record<string, Array<number>>> = {};
  for (const jaw of MARK_JAWS) {
    const labels = store[jaw];
    if (labels === null) { continue; }
    const groups: Record<string, Array<number>> = {};
    labels.forEach((l, f): void => { if (l !== UNMARKED) { const key = l === GINGIVA ? "gengiva" : l > 100 ? "cervical-" + String(l - 100) : String(l); (groups[key] ??= []).push(f); } });
    jaws[jaw] = groups;
  }
  const result: MarkingExport = { format: "paxmed-scan-marking/1 (índices de triângulos do STL original)", jaws };
  return result;
}
