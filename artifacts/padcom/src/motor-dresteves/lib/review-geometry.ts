import { Triangle, Vector3 } from "three";
import { closedCrown } from "./basal-cap";
import type { SolidMesh } from "./tooth-reconstruction";

const EPS = 1e-9;
type Face = {
  points: [Vector3, Vector3, Vector3];
  low: Vector3;
  high: Vector3;
  normal: Vector3;
  inward: [Vector3, Vector3, Vector3];
};

// Signed half-planes are evaluated in 3D, including for coplanar overlaps.
function face(a: Vector3, b: Vector3, c: Vector3): Face {
  const normal = Triangle.getNormal(a, b, c, new Vector3());
  function inward(p: Vector3, q: Vector3): Vector3 {
    return new Vector3().subVectors(q, p).cross(normal).normalize().negate();
  }
  return {
    points: [a, b, c],
    low: a.clone().min(b).min(c),
    high: a.clone().max(b).max(c),
    normal,
    inward: [inward(a, b), inward(b, c), inward(c, a)],
  };
}

function offset(p: Vector3, origin: Vector3, n: Vector3): number {
  return (p.x - origin.x) * n.x + (p.y - origin.y) * n.y + (p.z - origin.z) * n.z;
}

function intersects(a: Vector3, b: Vector3, target: Face): boolean {
  const begin = target.points.includes(a);
  const end = target.points.includes(b);
  if (begin && end) {
    return false;
  }
  const x = offset(a, target.points[0], target.normal);
  const y = offset(b, target.points[0], target.normal);
  if (Math.min(x, y) > EPS || Math.max(x, y) < -EPS) {
    return false;
  }
  let lo = 0;
  let hi = 1;
  if (Math.max(Math.abs(x), Math.abs(y)) > EPS) {
    if (begin || end) {
      return false;
    }
    lo = Math.max(0, Math.min(1, x / (x - y)));
    hi = lo;
  }
  // Clip even an in-plane segment against the three half-planes. A contact
  // exclusively at a shared vertex is valid, additional overlap is a fold.
  for (const i of [0, 1, 2]) {
    const p = target.points[i];
    const n = target.inward[i];
    if (!p || !n) {
      return true;
    }
    const u = begin && a !== target.points[(i + 2) % 3] ? 0 : offset(a, p, n);
    const v = end && b !== target.points[(i + 2) % 3] ? 0 : offset(b, p, n);
    if (u < 0 && v < 0) {
      return false;
    }
    if (u < 0) {
      lo = Math.max(lo, u / (u - v));
    }
    if (v < 0) {
      hi = Math.min(hi, u / (u - v));
    }
    if (lo > hi + EPS) {
      return false;
    }
  }
  return (!begin || hi > EPS) && (!end || lo < 1 - EPS);
}

function crosses(f: Face, g: Face): boolean {
  const [a, b, c] = f.points;
  return intersects(a, b, g) || intersects(b, c, g) || intersects(c, a, g);
}

// Sweep-and-prune, with a hard budget. Inconclusive means blocked.
export function validateDeliveryMesh(mesh: SolidMesh): string | null {
  if (mesh.index.length > 450_000 || mesh.positions.length > 450_000) {
    return "A lente excede o limite da verificação local.";
  }
  if (!closedCrown(mesh)) {
    return "Malha aberta, degenerada, desconexa ou com orientação inválida.";
  }
  const points = Array.from({ length: mesh.positions.length / 3 }, (_, i): Vector3 =>
    new Vector3().fromArray(mesh.positions, 3 * i),
  );
  const faces: Array<Face> = [];
  for (let i = 0; i < mesh.index.length; i += 3) {
    const a = points[mesh.index[i] ?? -1];
    const b = points[mesh.index[i + 1] ?? -1];
    const c = points[mesh.index[i + 2] ?? -1];
    if (!a || !b || !c) {
      return "Índice inválido na malha.";
    }
    faces.push(face(a, b, c));
  }
  const sorted = faces.toSorted((a, b): number => a.low.x - b.low.x);
  let checks = 0;
  for (const [i, f] of sorted.entries()) {
    for (let j = i + 1; j < sorted.length; j++) {
      const g = sorted[j];
      if (!g || g.low.x > f.high.x) {
        break;
      }
      if (++checks > 25_000_000) {
        return "Verificação de interseções inconclusiva.";
      }
      if (g.low.y > f.high.y || g.high.y < f.low.y || g.low.z > f.high.z || g.high.z < f.low.z) {
        continue;
      }
      if (crosses(f, g) || crosses(g, f)) {
        return "Autointerseção ou sobreposição nas faces da lente.";
      }
    }
  }
  return null;
}
