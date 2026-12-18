import { Euler, MathUtils, Vector3 } from "three";
import { PLATFORM_BELOW_CEJ_MM } from "@/motor-dresteves/lib/implant-placement";
import type { AnatomicalImplantSeat, Point3 } from "@/motor-dresteves/lib/implant-placement";
import type { ImplantAdjustment } from "@/motor-dresteves/lib/implants";

export type CrownAxisEstimate = { center: Point3; axis: Point3; sections: number };

type Section = { z: number; x: number; y: number };

function quantile(values: Array<number>, fraction: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * fraction)] ?? 0;
}

function sectionAt(positions: ArrayLike<number>, low: number, high: number): Section | null {
  const x: Array<number> = [];
  const y: Array<number> = [];
  const z: Array<number> = [];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    const px = positions[i]; const py = positions[i + 1]; const pz = positions[i + 2];
    if (px === undefined || py === undefined || pz === undefined || !Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) || pz < low || pz >= high) { continue; }
    x.push(px); y.push(py); z.push(pz);
  }
  if (x.length < 24) { return null; }
  const xLow = quantile(x, 0.1); const xHigh = quantile(x, 0.9);
  const yLow = quantile(y, 0.1); const yHigh = quantile(y, 0.9);
  if (xHigh - xLow < 0.2 || yHigh - yLow < 0.2) { return null; }
  return { z: quantile(z, 0.5), x: (xLow + xHigh) / 2, y: (yLow + yHigh) / 2 };
}

function medianSlope(sections: ReadonlyArray<Section>, coordinate: "x" | "y"): number {
  const slopes: Array<number> = [];
  for (let i = 0; i < sections.length; i += 1) {
    const a = sections[i];
    if (a === undefined) { continue; }
    for (let j = i + 1; j < sections.length; j += 1) {
      const b = sections[j];
      if (b === undefined || Math.abs(b.z - a.z) < 0.25) { continue; }
      slopes.push((b[coordinate] - a[coordinate]) / (b.z - a.z));
    }
  }
  return slopes.length === 0 ? 0 : quantile(slopes, 0.5);
}

/**
 * Estimates a crown centreline from trimmed cross-sections in normalized tooth millimetres.
 * @param positions - Crown points as x, y, z triples.
 * @param height - Normalized crown height in millimetres.
 * @returns Suggested centreline, or null when the sections are insufficient.
 */
export function estimateCrownAxis(positions: ArrayLike<number>, height: number): CrownAxisEstimate | null {
  if (!Number.isFinite(height) || height <= 0 || positions.length < 72 || positions.length % 3 !== 0) { return null; }
  const sections: Array<Section> = [];
  for (let i = 0; i < 8; i += 1) {
    const section = sectionAt(positions, height * (0.04 + i * 0.09), height * (0.13 + i * 0.09));
    if (section !== null) { sections.push(section); }
  }
  if (sections.length < 4) { return null; }
  const slopeX = medianSlope(sections, "x"); const slopeY = medianSlope(sections, "y");
  // Bound a numerically unstable fit; the operator can still change either inclination.
  if (Math.hypot(slopeX, slopeY) > Math.tan(Math.PI / 4)) { return null; }
  const centerX = quantile(sections.map((section) => section.x - slopeX * section.z), 0.5);
  const centerY = quantile(sections.map((section) => section.y - slopeY * section.z), 0.5);
  const length = Math.hypot(slopeX, slopeY, 1);
  return { center: [centerX, centerY, 0], axis: [slopeX / length, slopeY / length, 1 / length], sections: sections.length };
}

/**
 * Applies reversible tooth-frame adjustments while keeping the cervical pivot fixed on rotation.
 * @param seat - Suggested seat in tooth coordinates in millimetres.
 * @param adjustment - User translation and inclination, when present.
 * @returns Adjusted seat in the same coordinates.
 */
export function adjustedImplantSeat(seat: AnatomicalImplantSeat, adjustment: ImplantAdjustment | undefined): AnatomicalImplantSeat {
  if (adjustment === undefined || !Object.values(adjustment).every((value) => Number.isFinite(value))) { return seat; }
  const oldAxis = new Vector3(...seat.axis).normalize();
  const pivot = new Vector3(...seat.platform).addScaledVector(oldAxis, PLATFORM_BELOW_CEJ_MM);
  const rotation = new Euler(MathUtils.degToRad(adjustment.tiltXDeg), MathUtils.degToRad(adjustment.tiltYDeg), 0);
  const axis = oldAxis.clone().applyEuler(rotation).normalize();
  const platform = pivot.add(new Vector3(adjustment.xMm, adjustment.yMm, adjustment.zMm)).addScaledVector(axis, -PLATFORM_BELOW_CEJ_MM);
  return { ...seat, platform: [platform.x, platform.y, platform.z], axis: [axis.x, axis.y, axis.z] };
}
