import { applyReviewedFaces } from "./tissue-review";
import { GINGIVA, UNMARKED } from "@/motor-dresteves/lib/scan-marking";
import { identifyTeeth } from "@/motor-dresteves/lib/arch-teeth";
import type { ArchAudit, ArchSite, StageReport } from "@/motor-dresteves/lib/arch-teeth";

/** Arch side of a surface scan: the upper arch carries its base above the teeth. */
export type SimJaw = "upper" | "lower";

/** Appearance the clinician paints over the original scan surface. */
export type Simulation = {
  enabled: boolean;
  gumLine: number;
  gumColor: string;
  toothColor: string;
  roots: boolean;
  pulp: boolean;
};

export const defaultSimulation: Simulation = { enabled: false, gumLine: 0.45, gumColor: "#d9828f", toothColor: "#f8f6f0", roots: false, pulp: false };

export const gumSwatches: ReadonlyArray<{ color: string; label: string }> = [
  { color: "#d06b7c", label: "Rosa intenso" },
  { color: "#e8a9b2", label: "Rosa claro" },
];

export const toothSwatches: ReadonlyArray<{ color: string; label: string }> = [
  { color: "#f7f4ec", label: "BL1" },
  { color: "#f2ead8", label: "BL2" },
  { color: "#e9dcc2", label: "A1" },
  { color: "#ddc9a6", label: "A2" },
];

const CONTOUR_BINS = 96;
const HEIGHT_LEVELS = 88;
const MIN_PROFILE_FACES = 8;
const MIN_TOOTH_FACES = 20;
const TOOTH_COUNT = 14;

/** Geometric labels and the adaptive cervical margin found in one scan. */
export type ArchAnalysis = {
  labels: Uint8Array;
  heights: Float32Array;
  bins: Uint16Array;
  outer: Uint8Array;
  boundaries: Float64Array;
  center: [number, number];
};

/** One anatomically shaped illustrative root, attached to an FDI tooth position. */
export type RootPlacement = {
  position: [number, number, number];
  theta: number;
  length: number;
  radius: number;
  tooth: number;
  tilt: number;
};

/**
 * Normalises every triangle centroid to the arch axis: 0 at the biting surface, 1 at the base.
 * @param centroids - xyz per triangle, in scan millimetres.
 * @param jaw - Upper arches put their base above the teeth, lower arches below.
 * @returns One normalised height per triangle.
 */
export function archHeights(centroids: Float32Array, jaw: SimJaw): Float32Array {
  const count = Math.floor(centroids.length / 3);
  const out = new Float32Array(count);
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let f = 0; f < count; f++) {
    const z = centroids[f * 3 + 2] ?? 0;
    if (z < min) { min = z; }
    if (z > max) { max = z; }
  }
  const span = max - min === 0 ? 1 : max - min;
  for (let f = 0; f < count; f++) {
    const z = centroids[f * 3 + 2] ?? 0;
    out[f] = jaw === "upper" ? (z - min) / span : (max - z) / span;
  }
  return out;
}

function smoothLine(values: Float64Array, radius: number): Float64Array {
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let count = 0;
    for (let d = -radius; d <= radius; d++) {
      const index = Math.max(0, Math.min(values.length - 1, i + d));
      sum += values[index] ?? 0;
      count += 1;
    }
    out[i] = sum / count;
  }
  return out;
}

function smoothBoundary(values: Float64Array): Float64Array {
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    for (let d = -3; d <= 3; d++) {
      sum += values[(i + d + values.length) % values.length] ?? 0;
    }
    out[i] = sum / 7;
  }
  return out;
}

function profileIndex(side: number, bin: number, level: number): number {
  return (side * CONTOUR_BINS + bin) * HEIGHT_LEVELS + level;
}

function fillProfile(profile: Float64Array, sums: Float64Array, counts: Uint32Array, side: number, bin: number): boolean {
  let valid = 0;
  for (let level = 0; level < HEIGHT_LEVELS; level++) {
    const index = profileIndex(side, bin, level);
    const count = counts[index] ?? 0;
    if (count > 0) {
      profile[level] = (sums[index] ?? 0) / count;
      valid += 1;
    } else {
      profile[level] = Number.NaN;
    }
  }
  if (valid < MIN_PROFILE_FACES) { return false; }
  let previous = -1;
  for (let level = 0; level < HEIGHT_LEVELS; level++) {
    if (Number.isFinite(profile[level])) { previous = level; continue; }
    let next = level + 1;
    while (next < HEIGHT_LEVELS && !Number.isFinite(profile[next])) { next += 1; }
    const left = previous >= 0 ? (profile[previous] ?? 0) : (profile[next] ?? 0);
    const right = next < HEIGHT_LEVELS ? (profile[next] ?? 0) : left;
    const span = next - previous;
    profile[level] = left + ((right - left) * (level - previous)) / Math.max(span, 1);
  }
  return true;
}

/**
 * Finds a scalloped cervical contour from radial surface transitions, not a horizontal cut.
 * The outer and inner surfaces of every angular sector receive their own margin.
 * @param centroids - xyz per triangle, in scan millimetres.
 * @param normals - xyz normal per triangle.
 * @param jaw - Upper or lower scan.
 * @param gumLine - Centre of the search band and manual contour adjustment.
 * @returns Triangle labels and geometric measurements used by anatomical roots.
 */
export function segmentArch(centroids: Float32Array, normals: ArrayLike<number>, jaw: SimJaw, gumLine: number): ArchAnalysis {
  const heights = archHeights(centroids, jaw);
  const count = heights.length;
  const bins = new Uint16Array(count);
  const outer = new Uint8Array(count);
  const sums = new Float64Array(CONTOUR_BINS * HEIGHT_LEVELS * 2);
  const counts = new Uint32Array(CONTOUR_BINS * HEIGHT_LEVELS * 2);
  let cx = 0;
  let cy = 0;
  let centerCount = 0;
  for (let f = 0; f < count; f++) {
    const h = heights[f] ?? 0;
    if (h >= 0.1 && h <= 0.35) {
      cx += centroids[f * 3] ?? 0;
      cy += centroids[f * 3 + 1] ?? 0;
      centerCount += 1;
    }
  }
  if (centerCount === 0) {
    for (let f = 0; f < count; f++) {
      cx += centroids[f * 3] ?? 0;
      cy += centroids[f * 3 + 1] ?? 0;
    }
    centerCount = count;
  }
  cx /= Math.max(centerCount, 1);
  cy /= Math.max(centerCount, 1);
  for (let f = 0; f < count; f++) {
    const x = (centroids[f * 3] ?? 0) - cx;
    const y = (centroids[f * 3 + 1] ?? 0) - cy;
    const radius = Math.hypot(x, y);
    const theta = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2);
    const bin = Math.min(CONTOUR_BINS - 1, Math.floor((theta / (Math.PI * 2)) * CONTOUR_BINS));
    const radialNormal = ((normals[f * 3] ?? 0) * x + (normals[f * 3 + 1] ?? 0) * y) / Math.max(radius, 0.0001);
    const side = radialNormal > 0 ? 1 : 0;
    const level = Math.max(0, Math.min(HEIGHT_LEVELS - 1, Math.floor((heights[f] ?? 0) * HEIGHT_LEVELS)));
    const index = profileIndex(side, bin, level);
    bins[f] = bin;
    outer[f] = side;
    sums[index] = (sums[index] ?? 0) + radius;
    counts[index] = (counts[index] ?? 0) + 1;
  }
  const rawBoundaries = new Float64Array(CONTOUR_BINS * 2);
  const low = Math.max(0.06, gumLine - 0.22);
  const high = Math.min(0.9, gumLine + 0.22);
  for (let side = 0; side < 2; side++) {
    for (let bin = 0; bin < CONTOUR_BINS; bin++) {
      const profile = new Float64Array(HEIGHT_LEVELS);
      if (!fillProfile(profile, sums, counts, side, bin)) {
        rawBoundaries[side * CONTOUR_BINS + bin] = gumLine;
        continue;
      }
      const smooth = smoothLine(profile, 2);
      const derivative = new Float64Array(HEIGHT_LEVELS);
      for (let level = 1; level < HEIGHT_LEVELS - 1; level++) {
        derivative[level] = (smooth[level + 1] ?? 0) - (smooth[level - 1] ?? 0);
      }
      const score = smoothLine(derivative, 2);
      const start = Math.max(1, Math.floor(low * HEIGHT_LEVELS));
      const end = Math.min(HEIGHT_LEVELS - 2, Math.ceil(high * HEIGHT_LEVELS));
      let supportedLevels = 0;
      let maxSlope = 0;
      let best = start;
      let bestScore = Number.NEGATIVE_INFINITY;
      for (let level = start; level <= end; level++) {
        const value = side === 1 ? -(score[level] ?? 0) : (score[level] ?? 0);
        if ((counts[profileIndex(side, bin, level)] ?? 0) > 0) { supportedLevels++; }
        maxSlope = Math.max(maxSlope, Math.abs(value));
        if (value > bestScore) {
          bestScore = value;
          best = level;
        }
      }
      rawBoundaries[side * CONTOUR_BINS + bin] =
        supportedLevels >= MIN_PROFILE_FACES && maxSlope < 0.001 ? gumLine : (best + 0.5) / HEIGHT_LEVELS;
    }
  }
  const boundaries = new Float64Array(CONTOUR_BINS * 2);
  boundaries.set(smoothBoundary(rawBoundaries.subarray(0, CONTOUR_BINS)), 0);
  boundaries.set(smoothBoundary(rawBoundaries.subarray(CONTOUR_BINS)), CONTOUR_BINS);
  const labels = new Uint8Array(count);
  for (let f = 0; f < count; f++) {
    const side = outer[f] ?? 0;
    const boundary = boundaries[side * CONTOUR_BINS + (bins[f] ?? 0)] ?? gumLine;
    const h = heights[f] ?? 0;
    const bitingNormal = jaw === "upper" ? -(normals[f * 3 + 2] ?? 0) : (normals[f * 3 + 2] ?? 0);
    let gingiva = h > boundary;
    if (bitingNormal > 0.55 && h < 0.55) { gingiva = false; }
    if (bitingNormal < -0.55 && h > 0.45) { gingiva = true; }
    labels[f] = gingiva ? GINGIVA : UNMARKED;
  }
  return { labels, heights, bins, outer, boundaries, center: [cx, cy] };
}

/**
 * Labels triangles using the automatic geometric contour.
 * @param centroids - xyz per triangle.
 * @param normals - xyz normal per triangle.
 * @param jaw - Upper or lower scan.
 * @param gumLine - Manual contour adjustment.
 * @returns Gingiva or tooth label per triangle.
 */
export function simulateLabels(centroids: Float32Array, normals: ArrayLike<number>, jaw: SimJaw, gumLine: number): Uint8Array {
  return segmentArch(centroids, normals, jaw, gumLine).labels;
}

/**
 * Returns the usual number of roots for presentation by FDI tooth.
 * @param tooth - FDI tooth id.
 * @returns One, two or three illustrative roots.
 */
export function anatomicalRootCount(tooth: number): number {
  const position = tooth % 10;
  const upper = Math.floor(tooth / 10) <= 2;
  if (position >= 6) { return upper ? 3 : 2; }
  if (upper && position === 4) { return 2; }
  return 1;
}

type RootDimensions = { length: number; radius: number };

function rootDimensions(tooth: number): RootDimensions {
  const upper = Math.floor(tooth / 10) <= 2;
  const position = tooth % 10;
  const lengths = upper ? [0, 13, 13, 16, 14, 14, 13, 13, 12] : [0, 12, 13, 15, 14, 14, 13, 13, 12];
  const radii = [0, 1.5, 1.4, 1.8, 1.35, 1.3, 1.2, 1.2, 1.1];
  const multiple = anatomicalRootCount(tooth) > 1;
  return { length: (lengths[position] ?? 13) * (multiple ? 0.92 : 1), radius: radii[position] ?? 1.4 };
}

function rootOffsets(tooth: number): Array<[number, number]> {
  const count = anatomicalRootCount(tooth);
  const upper = Math.floor(tooth / 10) <= 2;
  if (count === 3) { return [[-1.6, 0.7], [1.6, 0.7], [0, -1.8]]; }
  if (count === 2 && upper && tooth % 10 === 4) { return [[0, 0.9], [0, -0.9]]; }
  if (count === 2) { return [[-1.5, 0], [1.5, 0]]; }
  return [[0, 0]];
}

function orderedArchBins(analysis: ArchAnalysis): Array<number> {
  const counts = new Uint32Array(CONTOUR_BINS);
  for (let f = 0; f < analysis.labels.length; f++) {
    if (analysis.outer[f] === 1 && analysis.labels[f] !== GINGIVA) {
      const bin = analysis.bins[f] ?? 0;
      counts[bin] = (counts[bin] ?? 0) + 1;
    }
  }
  const occupied = Array.from(counts.keys()).filter((bin): boolean => (counts[bin] ?? 0) > MIN_TOOTH_FACES);
  if (occupied.length < TOOTH_COUNT) { return []; }
  let largestGap = -1;
  let start = 0;
  for (let i = 0; i < occupied.length; i++) {
    const current = occupied[i] ?? 0;
    const next = occupied[(i + 1) % occupied.length] ?? 0;
    const gap = (next - current + CONTOUR_BINS) % CONTOUR_BINS;
    if (gap > largestGap) {
      largestGap = gap;
      start = (i + 1) % occupied.length;
    }
  }
  return occupied.slice(start).concat(occupied.slice(0, start));
}

/**
 * Places typical single and multiple roots on the real crown positions.
 * @param centroids - xyz per triangle, in scan millimetres.
 * @param normals - xyz normal per triangle.
 * @param jaw - Upper or lower scan.
 * @param gumLine - Manual contour adjustment.
 * @returns FDI-identified illustrative roots in scan millimetres.
 */
export function rootPlacements(centroids: Float32Array, normals: ArrayLike<number>, jaw: SimJaw, gumLine: number): Array<RootPlacement> {
  return placementsFrom(segmentArch(centroids, normals, jaw, gumLine), centroids, jaw, gumLine);
}

function placementsFrom(analysis: ArchAnalysis, centroids: Float32Array, jaw: SimJaw, gumLine: number): Array<RootPlacement> {
  const ordered = orderedArchBins(analysis);
  if (ordered.length === 0) { return []; }
  const [cx, cy] = analysis.center;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let f = 0; f < analysis.labels.length; f++) {
    const z = centroids[f * 3 + 2] ?? 0;
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const out: Array<RootPlacement> = [];
  for (let k = 0; k < TOOTH_COUNT; k++) {
    const bin = ordered[Math.round((k * (ordered.length - 1)) / (TOOTH_COUNT - 1))];
    if (bin === undefined) { continue; }
    const boundary = analysis.boundaries[CONTOUR_BINS + bin] ?? gumLine;
    let x = 0;
    let y = 0;
    let seen = 0;
    for (let f = 0; f < analysis.labels.length; f++) {
      if (analysis.bins[f] !== bin || analysis.outer[f] !== 1 || Math.abs((analysis.heights[f] ?? 0) - boundary) > 0.06) { continue; }
      x += centroids[f * 3] ?? 0;
      y += centroids[f * 3 + 1] ?? 0;
      seen += 1;
    }
    if (seen === 0) { continue; }
    x /= seen;
    y /= seen;
    const theta = Math.atan2(y - cy, x - cx);
    const quadrant = jaw === "upper" ? (k < 7 ? 1 : 2) : (k < 7 ? 4 : 3);
    const positionInQuadrant = k < 7 ? 7 - k : k - 6;
    const tooth = quadrant * 10 + positionInQuadrant;
    const dimensions = rootDimensions(tooth);
    const boundaryZ = jaw === "upper" ? minZ + boundary * (maxZ - minZ) : maxZ - boundary * (maxZ - minZ);
    for (const [tangential, radial] of rootOffsets(tooth)) {
      const tx = -Math.sin(theta);
      const ty = Math.cos(theta);
      const rx = Math.cos(theta);
      const ry = Math.sin(theta);
      out.push({
        position: [x + tx * tangential + rx * radial, y + ty * tangential + ry * radial, boundaryZ],
        theta,
        length: dimensions.length,
        radius: dimensions.radius,
        tooth,
        tilt: (k < 7 ? -1 : 1) * 0.1,
      });
    }
  }
  return out;
}

/** One detected tooth on the real scan: FDI, cervical centre and arch angle. */
export type ToothSite = ArchSite;

/** Per-face FDI tooth (0 = gingiva or unassigned), detected sites and the three-stage report. */
export type ToothSegmentation = { labels: Uint8Array; faceTooth: Uint8Array; sites: Array<ToothSite>; missing: Array<number>; stages: Array<StageReport>; audit: ArchAudit };

/**
 * Splits a real scan into gingiva and individual FDI teeth: the cervical contour comes from
 * radial surface transitions, then three stages propose, validate and audit each tooth.
 * @param centroids - xyz per triangle.
 * @param normals - xyz normal per triangle.
 * @param jaw - Upper or lower scan.
 * @param gumLine - Manual contour adjustment.
 * @param reviewed - Optional tissue markings in triangle order for this scan.
 * @returns Face labels, tooth sites, missing teeth and the stage reports.
 */
export function toothSegmentation(centroids: Float32Array, normals: ArrayLike<number>, jaw: SimJaw, gumLine: number, reviewed?: Uint8Array): ToothSegmentation {
  const analysis = segmentArch(centroids, normals, jaw, gumLine);
  if (reviewed !== undefined) {
    applyReviewedFaces(analysis.labels, new Uint8Array(reviewed.length), reviewed, jaw);
  }
  const teeth = identifyTeeth(centroids, analysis.labels, jaw, analysis.center, reviewed);
  return { labels: teeth.labels, faceTooth: teeth.faceTooth, sites: teeth.sites, missing: teeth.missing, stages: teeth.stages, audit: teeth.audit };
}
