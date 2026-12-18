import { BufferAttribute, BufferGeometry } from "three";
import { toLocal } from "@/motor-dresteves/lib/tooth-reconstruction";
import type { ToothFrame } from "@/motor-dresteves/lib/tooth-reconstruction";

/** Exact crown surface copied from the original STL, expressed in the tooth's local frame. */
export type ScanCrown = {
  geometry: BufferGeometry;
  height: number;
  /** Height removed to put the cervical margin at local z = 0; restore before arch placement. */
  baseZ: number;
  axis: [number, number];
};

function middle(values: Array<number>): number {
  const low = values[Math.floor(values.length * 0.05)] ?? 0;
  const high = values[Math.floor(values.length * 0.95)] ?? low;
  return (low + high) / 2;
}

/**
 * @param positions - Non-indexed STL positions, nine numbers per triangle.
 * @param faceTooth - FDI number assigned to each source triangle.
 * @param tooth - Requested FDI tooth.
 * @returns Original tooth triangles in arch coordinates, without transforms or generated vertices.
 */
export function extractArchCrownPositions(positions: ArrayLike<number>, faceTooth: Uint8Array, tooth: number): Float32Array | null {
  const source: Array<number> = [];
  for (let face = 0; face < faceTooth.length; face += 1) {
    if (faceTooth[face] !== tooth) { continue; }
    for (let offset = 0; offset < 9; offset += 1) { source.push(positions[face * 9 + offset] ?? 0); }
  }
  return source.length < 9 ? null : Float32Array.from(source);
}

/**
 * Extracts only the triangles assigned to one FDI tooth. No envelope, smoothing, filling or
 * procedural vertices are applied: every output coordinate comes from the patient's STL.
 * @param positions - Non-indexed STL positions, nine numbers per triangle.
 * @param faceTooth - FDI number assigned to each source triangle.
 * @param tooth - Requested FDI tooth.
 * @param frame - Cervical frame used only to rotate and centre the original coordinates.
 * @returns The unchanged scan surface in local coordinates, or null when the tooth is absent.
 */
export function extractScanCrown(positions: ArrayLike<number>, faceTooth: Uint8Array, tooth: number, frame: ToothFrame): ScanCrown | null {
  const source = extractArchCrownPositions(positions, faceTooth, tooth);
  if (source === null) { return null; }

  return crownFromSurface(source, frame);
}

export function crownFromSurface(source: Float32Array, frame: ToothFrame): ScanCrown {
  const local = toLocal(source, frame);
  const heights: Array<number> = [];
  for (let index = 2; index < local.length; index += 3) { heights.push(local[index] ?? 0); }
  heights.sort((a, b): number => a - b);
  const base = heights[Math.floor(heights.length * 0.02)] ?? 0;
  let height = Number.NEGATIVE_INFINITY;
  const neckX: Array<number> = [];
  const neckY: Array<number> = [];
  for (let index = 2; index < local.length; index += 3) {
    const z = (local[index] ?? 0) - base;
    local[index] = z;
    height = Math.max(height, z);
  }
  for (let index = 0; index < local.length; index += 3) {
    if ((local[index + 2] ?? 0) > height * 0.18) { continue; }
    neckX.push(local[index] ?? 0);
    neckY.push(local[index + 1] ?? 0);
  }
  neckX.sort((a, b): number => a - b);
  neckY.sort((a, b): number => a - b);

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(local, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, height, baseZ: base, axis: [middle(neckX), middle(neckY)] };
}
