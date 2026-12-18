import { GINGIVA, jawLabels } from "./scan-marking";
import type { MarkJaw } from "./scan-marking";

const scans = new WeakMap<ArrayBuffer, string>();
const reviews = new Map<string, Uint8Array>();

// Identity includes the exam and the exact bytes whose triangles the brush indexed.
export async function registerScan(buffer: ArrayBuffer, token: string, id: string): Promise<void> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
  const hash = Array.from(digest, (v): string => v.toString(16).padStart(2, "0")).join("");
  scans.set(buffer, JSON.stringify([token, id, hash]));
}

export function scanReview(buffer: ArrayBuffer | null, jaw: MarkJaw): string | undefined {
  const identity = buffer === null ? undefined : scans.get(buffer);
  return identity === undefined ? undefined : identity + jaw;
}

export function reviewedFaces(key: string | undefined): Uint8Array | undefined {
  return key === undefined ? undefined : reviews.get(key);
}

export function editableFaces(key: string | undefined, count: number): Uint8Array {
  const existing = reviewedFaces(key);
  if (existing && existing.length === count) {
    return existing;
  }
  const fresh = new Uint8Array(count);
  if (key !== undefined) {
    reviews.set(key, fresh);
  }
  return fresh;
}

export function applyReviewedFaces(labels: Uint8Array, teeth: Uint8Array, marks: Uint8Array, jaw: MarkJaw): void {
  if (marks.length !== labels.length || teeth.length !== labels.length) {
    throw new RangeError("Marcação incompatível com a ordem dos triângulos.");
  }
  const allowed = new Set(jawLabels(jaw));
  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i] ?? 0;
    if (mark === 0) { continue; }
    const tooth = mark >= 100 ? mark - 100 : mark;
    if (!allowed.has(tooth) || mark === 101) { throw new RangeError("Marcação fora da arcada."); }
    labels[i] = tooth === GINGIVA ? GINGIVA : 0;
    teeth[i] = tooth === GINGIVA ? 0 : tooth;
  }
}

/** Replaces one scan's tissue marks, for example after projecting the painted photos onto it.
 * @param key - Scan identity from scanReview.
 * @param marks - Marks in original triangle order.
 */
export function setReviewedFaces(key: string, marks: Uint8Array): void {
  reviews.set(key, marks);
}
