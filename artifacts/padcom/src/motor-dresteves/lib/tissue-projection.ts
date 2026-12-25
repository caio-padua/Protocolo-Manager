import { z } from "zod";
import { GINGIVA } from "./scan-marking";

/** Tissue read from one painted pixel. */
export const TISSUE = { none: 0, gum: 1, tooth: 2, cervical: 3 } as const;
export type Tissue = (typeof TISSUE)[keyof typeof TISSUE];

/** Camera of one painted view: canvas size and, per jaw, the column-major model-view-projection matrix. */
export const viewCameraSchema = z.object({
  width: z.number().int().min(16).max(8192),
  height: z.number().int().min(16).max(8192),
  upper: z.array(z.number()).length(16).optional(),
  lower: z.array(z.number()).length(16).optional(),
});
export type ViewCamera = z.infer<typeof viewCameraSchema>;

function hsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) { h = ((g - b) / d) % 6; } else if (max === g) { h = (b - r) / d + 2; } else { h = (r - g) / d + 4; }
  }
  h *= 60;
  if (h < 0) { h += 360; }
  return [h, max === 0 ? 0 : d / max, max / 255];
}

/** Saturation of the chosen enamel shade; enamel pixels sit close to it.
 * @param hex - Shade as #rrggbb.
 * @returns HSV saturation 0..1.
 */
export function shadeSaturation(hex: string): number {
  const v = Number.parseInt(hex.slice(1), 16);
  return hsv((v >> 16) & 255, (v >> 8) & 255, v & 255)[1];
}

/** Classifies one painted pixel as gingiva, enamel, exposed cervical or nothing (background, shadow).
 * @param r - Red 0..255.
 * @param g - Green 0..255.
 * @param b - Blue 0..255.
 * @param enamelSat - Saturation of the chosen tooth shade.
 * @returns Tissue code.
 */
export function classifyPixel(r: number, g: number, b: number, enamelSat: number): Tissue {
  const [h, s, v] = hsv(r, g, b);
  if (v < 0.28 || b > r) { return TISSUE.none; }
  if ((h >= 330 || h <= 16) && s >= 0.25) { return TISSUE.gum; }
  if (v >= 0.55 && s < enamelSat + 0.09) { return TISSUE.tooth; }
  if (h > 16 && h <= 50 && s >= enamelSat + 0.12 && s < 0.5 && v >= 0.6) { return TISSUE.cervical; }
  return TISSUE.none;
}

/** Adds one view's votes: ids hold face+1 per pixel (0 = empty), pixels the painted RGBA in the same order.
 * @param votes - Three counters per face (gum, tooth, cervical).
 * @param ids - Face id per pixel.
 * @param pixels - Painted RGBA per pixel.
 * @param enamelSat - Saturation of the chosen shade.
 */
export function addVotes(votes: Uint16Array, ids: ArrayLike<number>, pixels: ArrayLike<number>, enamelSat: number): void {
  for (let p = 0; p < ids.length; p++) {
    const id = ids[p] ?? 0;
    if (id === 0) { continue; }
    const t = classifyPixel(pixels[p * 4] ?? 0, pixels[p * 4 + 1] ?? 0, pixels[p * 4 + 2] ?? 0, enamelSat);
    if (t === TISSUE.none) { continue; }
    const slot = (id - 1) * 3 + t - 1;
    if (slot < votes.length && (votes[slot] ?? 0) < 65_535) { votes[slot] = (votes[slot] ?? 0) + 1; }
  }
}

const CELL = 1.5;

function cellKey(x: number, y: number, w: number): string {
  return `${String(x)},${String(y)},${String(w)}`;
}

function cellOf(centroids: Float32Array, f: number): [number, number, number] {
  return [Math.floor((centroids[f * 3] ?? 0) / CELL), Math.floor((centroids[f * 3 + 1] ?? 0) / CELL), Math.floor((centroids[f * 3 + 2] ?? 0) / CELL)];
}

function distance2(centroids: Float32Array, a: number, b: number): number {
  return ((centroids[a * 3] ?? 0) - (centroids[b * 3] ?? 0)) ** 2 + ((centroids[a * 3 + 1] ?? 0) - (centroids[b * 3 + 1] ?? 0)) ** 2 + ((centroids[a * 3 + 2] ?? 0) - (centroids[b * 3 + 2] ?? 0)) ** 2;
}

function neighbourCells(cell: [number, number, number]): Array<string> {
  const keys: Array<string> = [];
  for (let d = 0; d < 125; d++) {
    keys.push(cellKey(cell[0] + (d % 5) - 2, cell[1] + (Math.floor(d / 5) % 5) - 2, cell[2] + Math.floor(d / 25) - 2));
  }
  return keys;
}

function nearestTooth(centroids: Float32Array, auto: Uint8Array): (face: number) => number {
  const grid = new Map<string, Array<number>>();
  for (let f = 0; f < auto.length; f++) {
    if ((auto[f] ?? 0) === 0) { continue; }
    const k = cellKey(...cellOf(centroids, f));
    const list = grid.get(k);
    if (list === undefined) { grid.set(k, [f]); } else { list.push(f); }
  }
  return (face): number => {
    let best = 0; let dist = Infinity;
    const candidates = neighbourCells(cellOf(centroids, face)).flatMap((k): Array<number> => grid.get(k) ?? []);
    for (const f of candidates) {
      const d = distance2(centroids, f, face);
      if (d < dist) { dist = d; best = auto[f] ?? 0; }
    }
    return best;
  };
}

const MARGIN_MM2 = 1.2 ** 2;

// Exposed cervical sits against the gingiva: warm shading elsewhere on a crown stays enamel.
function keepCervicalAtMargin(marks: Uint8Array, auto: Uint8Array, centroids: Float32Array): number {
  const gumFaces = Uint8Array.from(marks, (m, f): number => (m === GINGIVA || (m === 0 && (auto[f] ?? 0) === 0) ? 1 : 0));
  const grid = new Map<string, Array<number>>();
  gumFaces.forEach((isGum, f): void => {
    if (isGum === 0) { return; }
    const k = cellKey(...cellOf(centroids, f));
    const list = grid.get(k);
    if (list === undefined) { grid.set(k, [f]); } else { list.push(f); }
  });
  let demoted = 0;
  for (let f = 0; f < marks.length; f++) {
    const m = marks[f] ?? 0;
    if (m < 100) { continue; }
    const near = neighbourCells(cellOf(centroids, f)).some((k): boolean => (grid.get(k) ?? []).some((g): boolean => distance2(centroids, g, f) <= MARGIN_MM2));
    if (!near) { marks[f] = m - 100; demoted++; }
  }
  return demoted;
}

/** Tissue marks from the painted photos and how many faces each tissue received. */
export type ProjectionMarks = { marks: Uint8Array; gum: number; tooth: number; cervical: number };

/** Turns accumulated votes into tissue marks in original triangle order (GINGIVA, FDI, or 100 + FDI for exposed cervical).
 * Faces without a clear majority keep the automatic segmentation (mark 0).
 * @param votes - Three counters per face.
 * @param auto - Automatic FDI per face (0 = gingiva).
 * @param centroids - Face centroids, used to name enamel the automatic cut called gingiva.
 * @returns Marks plus how many faces each tissue received.
 */
export function votesToMarks(votes: Uint16Array, auto: Uint8Array, centroids: Float32Array): ProjectionMarks {
  const marks = new Uint8Array(auto.length);
  const lookup = nearestTooth(centroids, auto);
  let gum = 0; let tooth = 0; let cervical = 0;
  for (let f = 0; f < auto.length; f++) {
    const g = votes[f * 3] ?? 0; const t = votes[f * 3 + 1] ?? 0; const c = votes[f * 3 + 2] ?? 0;
    const total = g + t + c;
    if (total === 0) { continue; }
    // Gingiva against hard tissue first; exposed cervical only where it clearly dominates the enamel votes.
    if (g / total >= 0.6) { marks[f] = GINGIVA; gum++; continue; }
    if ((t + c) / total < 0.6) { continue; }
    const fdi = (auto[f] ?? 0) === 0 ? lookup(f) : auto[f] ?? 0;
    if (fdi === 0) { continue; }
    if (c >= 3 && c / (t + c) >= 0.75) { marks[f] = 100 + fdi; cervical++; } else { marks[f] = fdi; tooth++; }
  }
  cervical -= keepCervicalAtMargin(marks, auto, centroids);
  tooth = auto.length - gum - cervical - marks.filter((m): boolean => m === 0).length;
  return { marks, gum, tooth, cervical };
}
