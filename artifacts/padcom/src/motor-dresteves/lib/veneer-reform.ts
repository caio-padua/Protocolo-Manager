import type { SolidMesh } from "./tooth-reconstruction";
import { closedCrown } from "./basal-cap";
import { incisalReturn } from "./veneer-reform-wrap";

export type VeneerReform = {
  mode: "preserve" | "soften" | "repair";
  strength: number;
  contour: "natural" | "square" | "round" | "point";
  wrap: 0 | 0.4 | 0.8;
};

export const BASE_REFORM: VeneerReform = Object.freeze({
  mode: "preserve",
  strength: 0,
  contour: "natural",
  wrap: 0,
});

export type ReformResult = {
  mesh: SolidMesh;
  warning: string | null;
  // Displacement on the existing external face, excluding added strips.
  peakMm: number;
  changed: number;
};

type Layout = {
  count: number;
  walls: Map<number, number>;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

// A double skin in the exact format written by veneerFromTriangles.
// Never guess where the internal face ends in a third-party STL.
function layout({ positions, index }: SolidMesh): Layout | null {
  const count = positions.length / 6;
  if (
    !Number.isInteger(count) ||
    count < 3 ||
    index.length % 6 !== 0 ||
    !positions.every((v): boolean => Number.isFinite(v))
  ) {
    return null;
  }
  const walls = new Map<number, number>();
  for (let i = 0; i < index.length; i += 6) {
    const a = index[i] ?? count;
    const b = index[i + 1] ?? count;
    const c = index[i + 2] ?? count;
    if (a >= count || b >= count || index[i + 5] !== a + count) {
      return null;
    }
    if (c < count) {
      if (index[i + 3] !== c + count || index[i + 4] !== b + count) {
        return null;
      }
    } else {
      if (c !== b + count || index[i + 3] !== a || index[i + 4] !== c || walls.has(a)) {
        return null;
      }
      walls.set(a, b);
    }
  }
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < 3 * count; i += 3) {
    const x = positions[i] ?? Number.NaN;
    const z = positions[i + 2] ?? Number.NaN;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  if (walls.size < 3 || !(maxX > minX && maxZ > minZ)) {
    return null;
  }
  return { count, walls, minX, maxX, minZ, maxZ };
}

type Sampler = (x: number, z: number) => number;

// Fixed-cost depth image of the external envelope in the local tooth frame.
// A missing ray contributes no value. Only paired hits may add volume.
function vestibularDepth(mesh: SolidMesh, frame: Layout): Sampler {
  const { minX, maxX, minZ, maxZ, count } = frame;
  const { positions, index } = mesh;
  const step = Math.max(0.0625, (maxX - minX) / 192, (maxZ - minZ) / 192);
  const width = Math.ceil((maxX - minX) / step) + 2;
  const height = Math.ceil((maxZ - minZ) / step) + 2;
  const depth = new Float32Array(width * height).fill(-Infinity);
  for (let i = 0; i < index.length; i += 6) {
    if ((index[i + 2] ?? count) >= count) {
      continue;
    }
    const a = 3 * (index[i + 3] ?? 0);
    const b = 3 * (index[i + 4] ?? 0);
    const c = 3 * (index[i + 5] ?? 0);
    const x = ((positions[a] ?? 0) - minX) / step;
    const z = ((positions[a + 2] ?? 0) - minZ) / step;
    const y = positions[a + 1] ?? 0;
    const bx = ((positions[b] ?? 0) - minX) / step - x;
    const bz = ((positions[b + 2] ?? 0) - minZ) / step - z;
    const by = (positions[b + 1] ?? 0) - y;
    const cx = ((positions[c] ?? 0) - minX) / step - x;
    const cz = ((positions[c + 2] ?? 0) - minZ) / step - z;
    const cy = (positions[c + 1] ?? 0) - y;
    const det = bx * cz - bz * cx;
    if (det >= -1e-9) {
      continue;
    }
    const x0 = Math.max(0, Math.ceil(x + Math.min(0, bx, cx) - 1e-7));
    const x1 = Math.min(width - 1, Math.floor(x + Math.max(0, bx, cx) + 1e-7));
    const z0 = Math.max(0, Math.ceil(z + Math.min(0, bz, cz) - 1e-7));
    const z1 = Math.min(height - 1, Math.floor(z + Math.max(0, bz, cz) + 1e-7));
    for (let k = z0; k <= z1; k++) {
      for (let j = x0; j <= x1; j++) {
        const u = ((j - x) * cz - (k - z) * cx) / det;
        const v = (bx * (k - z) - bz * (j - x)) / det;
        if (u >= -1e-7 && v >= -1e-7 && u + v <= 1.0000001) {
          const at = k * width + j;
          depth[at] = Math.max(depth[at] ?? -Infinity, y + u * by + v * cy);
        }
      }
    }
  }
  return (x: number, z: number): number => {
    const u = (x - minX) / step;
    const v = (z - minZ) / step;
    const j = Math.floor(u);
    const k = Math.floor(v);
    if (j < 0 || k < 0 || j + 1 >= width || k + 1 >= height) {
      return Number.NaN;
    }
    const at = k * width + j;
    const a = depth[at] ?? Number.NaN;
    const b = depth[at + 1] ?? Number.NaN;
    const c = depth[at + width] ?? Number.NaN;
    const d = depth[at + width + 1] ?? Number.NaN;
    if (!Number.isFinite(a + b + c + d)) {
      return Number.NaN;
    }
    return (a + (b - a) * (u - j)) * (1 - v + k) + (c + (d - c) * (u - j)) * (v - k);
  };
}

// Estimate a small concavity by comparing opposed samples, so a tilted but
// already smooth face needs no correction. Never subtract material.
function fillField(mesh: SolidMesh, frame: Layout, design: VeneerReform): Sampler {
  if (design.mode === "preserve" || design.strength === 0) {
    return (): number => 0;
  }
  const sample = vestibularDepth(mesh, frame);
  const vectors: Array<[number, number]> = [];
  const limit = design.mode === "soften" ? 1.5 : 2.5;
  for (let r = 0.5; r <= limit; r += 0.5) {
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 8;
      vectors.push([r * Math.cos(angle), r * Math.sin(angle)]);
    }
  }
  return (x: number, z: number): number => {
    const y = sample(x, z);
    if (!Number.isFinite(y)) {
      return 0;
    }
    let target = y;
    for (const [dx, dz] of vectors) {
      const mid = (sample(x + dx, z + dz) + sample(x - dx, z - dz)) / 2;
      if (mid > target) {
        target = mid;
      }
    }
    return ((target - y) * design.strength) / 100;
  };
}

function ease(t: number): number {
  const v = Math.max(0, Math.min(1, t));
  return v * v * (3 - 2 * v);
}

// Use the actual upper silhouette for a straight edge. A fixed lift of the
// corners would turn an already straight incisor into a concave contour.
function straightEdge(p: Float32Array, frame: Layout): (x: number) => number {
  const { walls, minX, maxX, maxZ } = frame;
  const top = new Float32Array(129).fill(-Infinity);
  const at = (id: number): number => (128 * ((p[3 * id] ?? 0) - minX)) / (maxX - minX);
  for (const [a, b] of walls) {
    const start = at(a);
    const end = at(b);
    if (Math.abs(end - start) < 1e-6) {
      continue;
    }
    const left = p[3 * a + 2] ?? 0;
    const right = p[3 * b + 2] ?? 0;
    for (let i = Math.ceil(Math.min(start, end)); i <= Math.floor(Math.max(start, end)); i++) {
      top[i] = Math.max(top[i] ?? -Infinity, left + ((right - left) * (i - start)) / (end - start));
    }
  }
  return (x: number): number => {
    const k = Math.min(127, Math.max(0, Math.floor(64 * (x + 1))));
    const left = top[k] ?? maxZ;
    const right = top[k + 1] ?? maxZ;
    const h = left + (right - left) * (64 * (x + 1) - k);
    return Number.isFinite(h) ? Math.max(0, Math.min(0.35, maxZ - h)) : 0;
  };
}

// Smoothly fade the contour change below the incisal third. No shortening
// through the support or displacement of the original contact geometry.
function corner(
  contour: VeneerReform["contour"],
  x: number,
  z: number,
  squareLift: number,
): number {
  const band = ease((3 * z - 2) / 0.7);
  if (contour === "square") {
    return squareLift * band;
  }
  if (contour === "round") {
    return 0.28 * band * (1 - x * x);
  }
  if (contour === "point") {
    return 0.44 * band * Math.exp(-6 * x * x);
  }
  return 0;
}

export function reformVeneer(
  source: SolidMesh,
  design: VeneerReform,
  tooth: number,
  support?: Float32Array,
): ReformResult {
  const unchanged = (warning: string | null): ReformResult => ({
    mesh: source,
    warning,
    peakMm: 0,
    changed: 0,
  });
  const unit = tooth % 10;
  if (
    !Number.isInteger(tooth) ||
    tooth < 11 ||
    tooth > 48 ||
    unit < 1 ||
    unit > 8 ||
    !Number.isFinite(design.strength) ||
    design.strength < 0 ||
    design.strength > 100 ||
    !["preserve", "soften", "repair"].includes(design.mode) ||
    !["natural", "square", "round", "point"].includes(design.contour) ||
    ![0, 0.4, 0.8].includes(design.wrap)
  ) {
    return unchanged("FDI ou parâmetros de reforma inválidos.");
  }
  if (unit > 3 && (design.contour !== "natural" || design.wrap !== 0)) {
    return unchanged("Quinas e abraço incisal exigem um incisivo ou canino.");
  }
  if (design.mode === "preserve" && design.contour === "natural" && design.wrap === 0) {
    return unchanged(null);
  }
  const frame = layout(source);
  if (!frame) {
    return unchanged("A lente precisa de faces interna e externa pareadas.");
  }
  const { minX, maxX, minZ, maxZ, count, walls } = frame;
  const fill = fillField(source, frame, design);
  const straighten = design.contour === "square" ? straightEdge(source.positions, frame) : null;
  const positions = source.positions.slice();
  // The factory tapers the solid at its border. That intentional taper
  // should remain untouched even on a perfectly flat scan.
  function pairLength(i: number): number {
    const j = 3 * i;
    const k = 3 * (i + count);
    return Math.hypot(
      (positions[k] ?? 0) - (positions[j] ?? 0),
      (positions[k + 1] ?? 0) - (positions[j + 1] ?? 0),
      (positions[k + 2] ?? 0) - (positions[j + 2] ?? 0),
    );
  }
  let nominal = 0;
  for (let i = 0; i < count; i++) {
    nominal = Math.max(nominal, pairLength(i));
  }
  for (let i = 0; i < count; i++) {
    const at = 3 * (i + count);
    const x = positions[at] ?? 0;
    const y = positions[at + 1] ?? 0;
    const z = positions[at + 2] ?? 0;
    const lateral = (2 * ((positions[3 * i] ?? 0) - minX)) / (maxX - minX) - 1;
    const axial = ((positions[3 * i + 2] ?? 0) - minZ) / (maxZ - minZ);
    const dy =
      walls.has(i) || pairLength(i) < nominal - 1e-5 ? 0 : fill(x, z) * ease((z - minZ) / 0.6);
    const dz = corner(design.contour, lateral, axial, straighten?.(lateral) ?? 0);
    if (dy > 1.5) {
      return unchanged("Relevo acima do limite local de reforma. Revise a superfície.");
    }
    if (dy + dz > 1e-5) {
      positions[at + 1] = y + dy;
      positions[at + 2] = z + dz;
    }
  }
  let mesh: SolidMesh = { positions, index: source.index };
  if (design.wrap > 0) {
    const extended = support && incisalReturn(mesh, frame, support, design.wrap);
    if (!extended) {
      return unchanged("Abraço não aplicado. Falta apoio incisal contínuo na extensão solicitada.");
    }
    mesh = extended;
  }
  let changed = (mesh.positions.length - positions.length) / 6;
  let peakMm = 0;
  for (let i = 0; i < 3 * count; i += 3) {
    const a = 3 * count + i;
    const b = mesh.positions.length / 2 + i;
    const d = Math.hypot(
      (source.positions[a + 1] ?? 0) - (mesh.positions[b + 1] ?? 0),
      (source.positions[a + 2] ?? 0) - (mesh.positions[b + 2] ?? 0),
    );
    if (d > 0) {
      changed++;
      peakMm = Math.max(peakMm, d);
    }
  }
  if (changed === 0) {
    return unchanged(null);
  }
  if (!closedCrown(mesh)) {
    return unchanged("Reforma cancelada. A malha perdeu a continuidade.");
  }
  return { mesh, peakMm, changed, warning: null };
}
