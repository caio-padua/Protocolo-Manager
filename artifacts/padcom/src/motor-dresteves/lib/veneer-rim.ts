import { Vector3 } from "three";
import type { Matrix4 } from "three";
import type { SolidMesh } from "./tooth-reconstruction";
import { closedCrown } from "./basal-cap";

type Arc = { curve: Array<Vector3>; height: number };
type LensRim = {
  perimeterMm: number;
  cervical: Array<Vector3>;
};

// In a paired lens each side quad contributes exactly one directed intaglio edge.
// Require one connected ring. An open sheet or several rims are not a valid seal.
function innerLoop(mesh: SolidMesh): Array<Vector3> | null {
  const { positions, index } = mesh;
  const size = positions.length / 6;
  if (!Number.isInteger(size) || size < 3 || !closedCrown(mesh)) {
    return null;
  }
  const next = new Map<number, number>();
  for (let k = 0; k < index.length; k += 3) {
    const a = index[k] ?? 0;
    const b = index[k + 1] ?? 0;
    const c = index[k + 2] ?? 0;
    if (Math.max(a, b, c) < size || Math.min(a, b, c) >= size) {
      continue;
    }
    // Each side triangle must also connect one intaglio node to its own
    // exterior counterpart. An arbitrary indexed solid is not a paired lens.
    if (Math.abs(a - b) !== size && Math.abs(b - c) !== size && Math.abs(c - a) !== size) {
      return null;
    }
    for (let j = 0; j < 3; j++) {
      const u = index[k + j] ?? size;
      const v = index[k + ((j + 1) % 3)] ?? size;
      if (u < size && v < size) {
        if (next.has(u)) {
          return null;
        }
        next.set(u, v);
      }
    }
  }
  const first = next.keys().next().value;
  if (first === undefined || next.size < 3) {
    return null;
  }
  const loop: Array<Vector3> = [];
  let current = first;
  do {
    const v = next.get(current);
    if (v === undefined) {
      return null;
    }
    loop.push(new Vector3().fromArray(positions, current * 3));
    next.delete(current);
    current = v;
  } while (current !== first);
  return next.size === 0 ? loop : null;
}

// Local x is mesiodistal, +z is incisal on BOTH jaws. Choose the two lower
// lateral shoulders without looking at the reference line being evaluated.
// A gingival line drawn too high must never pull the candidate onto a side edge.
function cervicalArc(ring: ReadonlyArray<Vector3>): Array<Vector3> | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const v of ring) {
    minX = Math.min(v.x, minX);
    maxX = Math.max(v.x, maxX);
    minZ = Math.min(v.z, minZ);
    maxZ = Math.max(v.z, maxZ);
  }
  const w = maxX - minX;
  const h = maxZ - minZ;
  if (w < 1e-6 || h < 1e-6) {
    return null;
  }
  let left = -1;
  let right = -1;
  let lo = Infinity;
  let hi = Infinity;
  for (const [i, v] of ring.entries()) {
    const x = (v.x - minX) / w,
      z = (v.z - minZ) / h;
    const l = x + z * 0.55,
      r = 1 - x + z * 0.55;
    if (l < lo) {
      lo = l;
      left = i;
    }
    if (r < hi) {
      hi = r;
      right = i;
    }
  }
  const start = ring[left];
  const end = ring[right];
  if (start === undefined || end === undefined || end.x - start.x < 0.45 * w) {
    return null;
  }
  function walk(step: number): Arc {
    const curve: Array<Vector3> = [];
    let area = 0;
    let length = 0;
    for (let index = left; ; index = (index + step + ring.length) % ring.length) {
      const point = ring[index];
      if (point === undefined) {
        break;
      }
      const prev = curve.at(-1);
      if (prev !== undefined) {
        const ds = point.distanceTo(prev);
        length += ds;
        area += ds * (prev.z + point.z) * 0.5;
      }
      curve.push(point);
      if (index === right) {
        break;
      }
    }
    return { curve, height: area / length };
  }
  const a = walk(1),
    b = walk(-1);
  if (Math.abs(a.height - b.height) < 1e-6) {
    return null;
  }
  return a.height < b.height ? a.curve : b.curve;
}

/**
 * Extract the intaglio perimeter and its estimated facial cervical section.
 * @param mesh - Paired veneer shell with the inner nodes in the first half.
 * @param toScan - Local tooth to scan transformation including the original base height.
 * @returns Perimeter and cervical curve in scan millimetres, or null for an invalid rim.
 */
export function veneerRim(mesh: SolidMesh, toScan: Matrix4): LensRim | null {
  if (!toScan.elements.every(Number.isFinite) || Math.abs(toScan.determinant()) < 1e-12) {
    return null;
  }
  const ring = innerLoop(mesh);
  if (ring === null) {
    return null;
  }
  const cervical = cervicalArc(ring);
  if (cervical === null) {
    return null;
  }
  // The arc points are references to the same ring vertices. Transform each once.
  for (const point of ring) {
    point.applyMatrix4(toScan);
  }
  let perimeterMm = 0;
  for (const [i, v] of ring.entries()) {
    const other = ring[(i + 1) % ring.length];
    if (other !== undefined) {
      perimeterMm += v.distanceTo(other);
    }
  }
  return Number.isFinite(perimeterMm) ? { perimeterMm, cervical } : null;
}
