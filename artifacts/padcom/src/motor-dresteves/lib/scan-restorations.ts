import { closedCrown } from "./basal-cap";
import { facialDisk, includeEnclosed } from "./facial-patch";
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";
import { extractScanCrown } from "@/motor-dresteves/lib/scan-crown";
import type { JawScan } from "@/motor-dresteves/components/odontogram/real-tooth";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";

export type VeneerProfileId = "resina" | "porcelana" | "ultrafina";
export type VeneerProfile = {
  id: VeneerProfileId;
  label: string;
  thicknessMm: number;
  detail: string;
};
export type TissueView = "arcada" | "gengiva" | "dentes";
export type CrownMeasurement = {
  tooth: number;
  jaw: "upper" | "lower";
  widthMm: number;
  heightMm: number;
  depthMm: number;
  ratioPercent: number;
};

/** Design profiles in millimetres; the dentist and prosthetist confirm the indication. */
export const veneerProfiles: ReadonlyArray<VeneerProfile> = [
  { id: "resina", label: "Resina", thicknessMm: 0.6, detail: "Mais volume · reparável" },
  { id: "porcelana", label: "Porcelana", thicknessMm: 0.4, detail: "Espessura intermediária" },
  { id: "ultrafina", label: "Ultrafina", thicknessMm: 0.2, detail: "Mínima espessura estudada" },
];

export function veneerProfile(id: VeneerProfileId): VeneerProfile {
  return (
    veneerProfiles.find((profile): boolean => profile.id === id) ??
    veneerProfiles[1] ?? {
      id: "porcelana",
      label: "Porcelana",
      thicknessMm: 0.4,
      detail: "Espessura intermediária",
    }
  );
}

const round = (value: number): number => Math.round(value * 10) / 10;

/**
 * Geometric aesthetic proposal for an 80% width/length ratio; probing still sets the surgical limit.
 * @param measure - Crown dimensions measured from the STL.
 * @returns Proposed marginal cut in millimetres, capped at 2 mm.
 */
export function aestheticCutMm(measure: CrownMeasurement): number {
  if (measure.tooth % 10 > 3 || measure.ratioPercent <= 85 || measure.heightMm <= 0) {
    return 0;
  }
  const targetHeight = measure.widthMm / 0.8;
  return Math.min(2, Math.max(0, Math.ceil((targetHeight - measure.heightMm) * 10) / 10));
}

/**
 * Measures the selected crown directly from its original STL vertices.
 * @param scan - Segmented patient jaw.
 * @param tooth - FDI tooth number.
 * @returns Crown dimensions in millimetres, or null when absent.
 */
export function measureScanCrown(scan: JawScan, tooth: number): CrownMeasurement | null {
  const body = scan.bodies.get(tooth);
  const site = scan.seg.sites.find((entry): boolean => entry.tooth === tooth);
  if (body === undefined || site === undefined) {
    return null;
  }
  const crown = extractScanCrown(
    scan.geometry.getAttribute("position").array,
    scan.seg.faceTooth,
    tooth,
    body.solid.frame,
  );
  if (crown === null) {
    return null;
  }
  const positions = crown.geometry.getAttribute("position").array;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  crown.geometry.dispose();
  const measuredWidth = maxX - minX;
  const widthMm = measuredWidth > 0 ? measuredWidth : site.width;
  const heightMm = crown.height;
  return {
    tooth,
    jaw: scan.jaw,
    widthMm: round(widthMm),
    heightMm: round(heightMm),
    depthMm: round(maxY - minY),
    ratioPercent: heightMm > 0 ? Math.round((widthMm / heightMm) * 100) : 0,
  };
}

type OrientedFace = { a: number; b: number; c: number };

// Keeps one edge-connected facial patch; point-only scan fragments cannot form a printable shell.
function largestFaceComponent(faces: Array<OrientedFace>): Array<OrientedFace> {
  const edgeFaces = new Map<string, Array<number>>();
  const adjacent: Array<Set<number>> = faces.map((): Set<number> => new Set<number>());
  faces.forEach((face, index): void => {
    const pairs = [
      [face.a, face.b],
      [face.b, face.c],
      [face.c, face.a],
    ];
    for (const [a = 0, b = 0] of pairs) {
      const key = a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
      const list = edgeFaces.get(key) ?? [];
      for (const other of list) {
        adjacent[index]?.add(other);
        adjacent[other]?.add(index);
      }
      list.push(index);
      edgeFaces.set(key, list);
    }
  });
  const visited = new Set<number>();
  let largest: Array<number> = [];
  for (let start = 0; start < faces.length; start += 1) {
    if (visited.has(start)) {
      continue;
    }
    const component: Array<number> = [];
    const stack = [start];
    visited.add(start);
    while (stack.length > 0) {
      const current = stack.pop();
      if (current === undefined) {
        continue;
      }
      component.push(current);
      for (const next of adjacent[current] ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          stack.push(next);
        }
      }
    }
    if (component.length > largest.length) {
      largest = component;
    }
  }
  return largest.flatMap((index): Array<OrientedFace> => {
    const face = faces[index];
    return face === undefined ? [] : [face];
  });
}

/**
 * Removes thin overlapping fins from a reconstructed surface before closing a veneer.
 * A closed source can still be non-manifold when three or more triangles share one edge;
 * mirroring that defect would multiply it in the exported shell.
 * @param input - Candidate facial triangles.
 * @param base - Source vertex coordinates.
 * @returns Faces with at most two triangles per edge.
 */
type IndexedFace = { face: OrientedFace; index: number };
function dropNonManifoldFins(
  input: Array<OrientedFace>,
  base: ReadonlyArray<number>,
): Array<OrientedFace> {
  const score = (face: OrientedFace): number => {
    const a = new Vector3(
      base[face.a * 3] ?? 0,
      base[face.a * 3 + 1] ?? 0,
      base[face.a * 3 + 2] ?? 0,
    );
    const b = new Vector3(
      base[face.b * 3] ?? 0,
      base[face.b * 3 + 1] ?? 0,
      base[face.b * 3 + 2] ?? 0,
    );
    const c = new Vector3(
      base[face.c * 3] ?? 0,
      base[face.c * 3 + 1] ?? 0,
      base[face.c * 3 + 2] ?? 0,
    );
    return new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).length();
  };
  const scores = input.map((face): number => score(face));
  let faces = input.map((face, index): IndexedFace => ({ face, index }));
  const rank = (left: number, right: number): number => {
    const leftEntry = faces[left];
    const rightEntry = faces[right];
    const difference = (scores[rightEntry?.index ?? 0] ?? 0) - (scores[leftEntry?.index ?? 0] ?? 0);
    return difference || (leftEntry?.index ?? 0) - (rightEntry?.index ?? 0);
  };
  for (let pass = 0; pass < input.length; pass += 1) {
    const edgeFaces = new Map<string, Array<number>>();
    faces.forEach((entry, localIndex): void => {
      const { a, b, c } = entry.face;
      const pairs: Array<[number, number]> = [
        [a, b],
        [b, c],
        [c, a],
      ];
      for (const [left, right] of pairs) {
        const key =
          left < right ? `${String(left)}:${String(right)}` : `${String(right)}:${String(left)}`;
        const list = edgeFaces.get(key) ?? [];
        list.push(localIndex);
        edgeFaces.set(key, list);
      }
    });
    const remove = new Set<number>();
    for (const list of edgeFaces.values()) {
      if (list.length <= 2) {
        continue;
      }
      const ranked = list.toSorted((left, right): number => rank(left, right));
      for (const index of ranked.slice(2)) {
        remove.add(index);
      }
    }
    if (remove.size === 0) {
      return faces.map((entry): OrientedFace => entry.face);
    }
    faces = faces.filter((_, index): boolean => !remove.has(index));
  }
  return faces.map((entry): OrientedFace => entry.face);
}

/** Facial faces: outward normal pointing to the buccal side of the tooth frame. */
const FACIAL_NORMAL_MIN = 0.15;
const NORMAL_SMOOTH_PASSES = 3;
/** Bevel width and edge thickness in millimetres: the veneer seals the cervical without a step. */
export const VENEER_TAPER_MM = 0.8;
export const VENEER_EDGE_MM = 0.05;

/**
 * Veneer thickness at a given distance from its margin (cervical or proximal edge).
 * @param thicknessMm - Body thickness of the chosen profile.
 * @param marginDistanceMm - Surface distance to the nearest open edge.
 * @returns Local thickness, smoothly rising from the edge value to the body value.
 */
export function veneerThicknessAt(thicknessMm: number, marginDistanceMm: number): number {
  const edge = Math.min(VENEER_EDGE_MM, thicknessMm);
  const t = Math.min(1, Math.max(0, marginDistanceMm / VENEER_TAPER_MM));
  const eased = t * t * (3 - 2 * t);
  return edge + (thicknessMm - edge) * eased;
}

function boundaryDistances(
  base: ReadonlyArray<number>,
  neighbours: ReadonlyArray<Set<number>>,
  edgeCount: ReadonlyMap<string, number>,
): Array<number> {
  const count = base.length / 3;
  const distance = Array.from({ length: count }, (): number => Number.POSITIVE_INFINITY);
  const queue: Array<number> = [];
  for (const [key, uses] of edgeCount) {
    if (uses !== 1) {
      continue;
    }
    for (const part of key.split(":")) {
      const index = Number(part);
      if (distance[index] !== 0) {
        distance[index] = 0;
        queue.push(index);
      }
    }
  }
  const length = (a: number, b: number): number =>
    Math.hypot(
      (base[a * 3] ?? 0) - (base[b * 3] ?? 0),
      (base[a * 3 + 1] ?? 0) - (base[b * 3 + 1] ?? 0),
      (base[a * 3 + 2] ?? 0) - (base[b * 3 + 2] ?? 0),
    );
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (current === undefined) {
      continue;
    }
    for (const next of neighbours[current] ?? []) {
      const candidate = (distance[current] ?? 0) + length(current, next);
      if (candidate < (distance[next] ?? Number.POSITIVE_INFINITY)) {
        distance[next] = candidate;
        queue.push(next);
      }
    }
  }
  return distance.map((value): number => (Number.isFinite(value) ? value : VENEER_TAPER_MM));
}

/**
 * @param geometry - Indexed or non-indexed triangles.
 * @returns A non-indexed copy with positions only (nine numbers per triangle).
 */
export function enamelTriangles(geometry: BufferGeometry): Float32Array {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const n = index?.count ?? position.count;
  const prefix = Number(geometry.userData["enamelIndexCount"]);
  // The closure is structural. Its generated triangles must not become veneer support.
  const count =
    Number.isSafeInteger(prefix) && prefix > 0 && prefix <= n && prefix % 3 === 0 ? prefix : n;
  const flat = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const v = index === null ? i : index.getX(i);
    flat[i * 3] = position.getX(v);
    flat[i * 3 + 1] = position.getY(v);
    flat[i * 3 + 2] = position.getZ(v);
  }
  return flat;
}

function nonIndexed(geometry: BufferGeometry): BufferGeometry {
  return new BufferGeometry().setAttribute(
    "position",
    new BufferAttribute(enamelTriangles(geometry), 3),
  );
}

/**
 * Builds a closed veneer shell over the facial surface of the original crown.
 * Selects every facial-facing triangle (incisal edge to cervical, no fixed depth
 * cut), smooths normals and bevels the thickness to 0.05 mm at the margins.
 * @param scan - Segmented patient jaw.
 * @param tooth - FDI tooth number.
 * @param thicknessMm - Outer offset in millimetres.
 * @param filledCrown - Optional filled crown in the tooth frame; the veneer then grows from it.
 * @returns Closed veneer mesh in the tooth frame, or null when unavailable.
 */
export function createVeneerMesh(
  scan: JawScan,
  tooth: number,
  thicknessMm: number,
  filledCrown?: BufferGeometry | null,
): SolidMesh | null {
  const source = filledCrown ?? scan;
  let meshes = veneerCache.get(source);
  if (meshes === undefined) {
    meshes = new Map();
    veneerCache.set(source, meshes);
  }
  const key = `${String(tooth)}:${String(thicknessMm)}`;
  const cached = meshes.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const mesh = buildVeneerMesh(scan, tooth, thicknessMm, filledCrown);
  meshes.set(key, mesh);
  return mesh;
}

const veneerCache = new WeakMap<object, Map<string, SolidMesh | null>>();

function buildVeneerMesh(
  scan: JawScan,
  tooth: number,
  thicknessMm: number,
  filledCrown?: BufferGeometry | null,
): SolidMesh | null {
  if (!Number.isFinite(thicknessMm) || thicknessMm <= 0 || thicknessMm > 2) {
    return null;
  }
  const body = scan.bodies.get(tooth);
  if (body === undefined) {
    return null;
  }
  // A lente nasce do dente preenchido quando existe; senão, da superfície original do STL.
  const crown =
    filledCrown === undefined || filledCrown === null
      ? extractScanCrown(
          scan.geometry.getAttribute("position").array,
          scan.seg.faceTooth,
          tooth,
          body.solid.frame,
        )
      : { geometry: nonIndexed(filledCrown) };
  if (crown === null) {
    return null;
  }
  const source = crown.geometry.getAttribute("position").array;
  try {
    return veneerFromTriangles(source, thicknessMm);
  } finally {
    crown.geometry.dispose();
  }
}

// Build a watertight veneer in normalized tooth mm from flat crown triangles.
export function veneerFromTriangles(
  source: ArrayLike<number>,
  thicknessMm: number,
): SolidMesh | null {
  if (
    !Number.isFinite(thicknessMm) ||
    thicknessMm <= 0 ||
    thicknessMm > 2 ||
    source.length % 9 !== 0
  ) {
    return null;
  }
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  // Surface area is invariant when only one side gets extra triangles.
  let mass = 0;
  const areaEdge = new Vector3();
  const areaA = new Vector3();
  const areaB = new Vector3();
  const areaC = new Vector3();
  const areaNormal = new Vector3();
  for (let offset = 0; offset < source.length; offset += 9) {
    areaA.fromArray(source, offset);
    areaB.fromArray(source, offset + 3);
    areaC.fromArray(source, offset + 6);
    minZ = Math.min(minZ, areaA.z, areaB.z, areaC.z);
    maxZ = Math.max(maxZ, areaA.z, areaB.z, areaC.z);
    areaNormal.subVectors(areaB, areaA).cross(areaEdge.subVectors(areaC,areaA));
    const weight = areaNormal.length();
    cx += (areaA.x + areaB.x + areaC.x) * weight;
    cy += (areaA.y + areaB.y + areaC.y) * weight;
    cz += (areaA.z + areaB.z + areaC.z) * weight;
    mass += weight;
  }
  if (!Number.isFinite(mass) || mass <= 0) {
    return null;
  }
  cx /= 3 * mass;
  cy /= 3 * mass;
  cz /= 3 * mass;
  const selected: Array<[number, number, number]> = [];
  for (let i = 0; i < source.length; i += 9) {
    const ax = source[i] ?? 0;
    const ay = source[i + 1] ?? 0;
    const az = source[i + 2] ?? 0;
    const ux = (source[i + 3] ?? 0) - ax;
    const uy = (source[i + 4] ?? 0) - ay;
    const uz = (source[i + 5] ?? 0) - az;
    const vx = (source[i + 6] ?? 0) - ax;
    const vy = (source[i + 7] ?? 0) - ay;
    const vz = (source[i + 8] ?? 0) - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    const mx = ax + (ux + vx) / 3 - cx;
    const my = ay + (uy + vy) / 3 - cy;
    const mz = az + (uz + vz) / 3 - cz;
    const outward = nx * mx + ny * my + nz * mz < 0 ? -1 : 1;
    // Include sloping facial cervical triangles while preserving the basal cap and palatal boundary.
    const cervical = mz + cz <= minZ + 0.28 * (maxZ - minZ) && my > 0 && Math.abs(mx) <= my * 1.4;
    if (length > 1e-12 && (outward * ny) / length > (cervical ? 0.12 : FACIAL_NORMAL_MIN)) {
      selected.push([i / 3, i / 3 + 1, i / 3 + 2]);
    }
  }
  if (selected.length === 0) {
    return null;
  }

  let base: Array<number> = [];
  let normalSums: Array<[number, number, number]> = [];
  const lookup = new Map<string, number>();
  const faceKeys = new Set<string>();
  let faces: Array<OrientedFace> = [];
  const indexOf = (sourceIndex: number): number => {
    const offset = sourceIndex * 3;
    const x = source[offset] ?? 0;
    const y = source[offset + 1] ?? 0;
    const z = source[offset + 2] ?? 0;
    const key = `${x.toFixed(5)}:${y.toFixed(5)}:${z.toFixed(5)}`;
    const existing = lookup.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const index = base.length / 3;
    base.push(x, y, z);
    normalSums.push([0, 0, 0]);
    lookup.set(key, index);
    return index;
  };

  includeEnclosed(selected, source.length, indexOf);
  for (const [sa, sb, sc] of selected) {
    const a = indexOf(sa);
    const b = indexOf(sb);
    const c = indexOf(sc);
    const faceKey = [a, b, c].toSorted((left, right): number => left - right).join(":");
    if (faceKeys.has(faceKey)) {
      continue;
    }
    faceKeys.add(faceKey);
    const av = new Vector3(base[a * 3] ?? 0, base[a * 3 + 1] ?? 0, base[a * 3 + 2] ?? 0);
    const bv = new Vector3(base[b * 3] ?? 0, base[b * 3 + 1] ?? 0, base[b * 3 + 2] ?? 0);
    const cv = new Vector3(base[c * 3] ?? 0, base[c * 3 + 1] ?? 0, base[c * 3 + 2] ?? 0);
    const normal = new Vector3().subVectors(bv, av).cross(new Vector3().subVectors(cv, av));
    if (normal.lengthSq() < 1e-12) {
      continue;
    }
    normal.normalize();
    const oriented = normal.y < 0 ? { a, b: c, c: b } : { a, b, c };
    if (normal.y < 0) {
      normal.negate();
    }
    for (const index of [oriented.a, oriented.b, oriented.c]) {
      const sum = normalSums[index];
      if (sum === undefined) {
        continue;
      }
      sum[0] += normal.x;
      sum[1] += normal.y;
      sum[2] += normal.z;
    }
    faces.push(oriented);
  }
  if (faces.length === 0) {
    return null;
  }
  const surface = facialDisk(largestFaceComponent(dropNonManifoldFins(faces, base)), base);
  if (surface.length === 0) {
    return null;
  }
  const compactBase: Array<number> = [];
  const compactNormals: Array<[number, number, number]> = [];
  const remap = new Map<number, number>();
  const compactIndex = (old: number): number => {
    const existing = remap.get(old);
    if (existing !== undefined) {
      return existing;
    }
    const next = compactBase.length / 3;
    compactBase.push(base[old * 3] ?? 0, base[old * 3 + 1] ?? 0, base[old * 3 + 2] ?? 0);
    compactNormals.push(normalSums[old] ?? [0, 1, 0]);
    remap.set(old, next);
    return next;
  };
  faces = surface.map((face): OrientedFace => ({
    a: compactIndex(face.a),
    b: compactIndex(face.b),
    c: compactIndex(face.c),
  }));
  base = compactBase;
  normalSums = compactNormals;

  const count = base.length / 3;
  const neighbours: Array<Set<number>> = Array.from(
    { length: count },
    (): Set<number> => new Set<number>(),
  );
  const edgeCount = new Map<string, number>();
  for (const face of faces) {
    const pairs: Array<[number, number]> = [
      [face.a, face.b],
      [face.b, face.c],
      [face.c, face.a],
    ];
    for (const [a, b] of pairs) {
      neighbours[a]?.add(b);
      neighbours[b]?.add(a);
      const key = a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
    }
  }
  let smooth: Array<[number, number, number]> = normalSums.map((sum): [number, number, number] => {
    const length = Math.hypot(sum[0], sum[1], sum[2]);
    return length < 1e-12 ? [0, 1, 0] : [sum[0] / length, sum[1] / length, sum[2] / length];
  });
  const smoothPass = (
    current: ReadonlyArray<[number, number, number]>,
  ): Array<[number, number, number]> =>
    current.map((normal, i): [number, number, number] => {
      const total: [number, number, number] = [normal[0], normal[1], normal[2]];
      for (const next of neighbours[i] ?? []) {
        const other = current[next];
        if (other !== undefined) {
          total[0] += other[0];
          total[1] += other[1];
          total[2] += other[2];
        }
      }
      const length = Math.hypot(total[0], total[1], total[2]);
      return length < 1e-12 ? normal : [total[0] / length, total[1] / length, total[2] / length];
    });
  for (let pass = 0; pass < NORMAL_SMOOTH_PASSES; pass += 1) {
    smooth = smoothPass(smooth);
  }
  const margin = boundaryDistances(base, neighbours, edgeCount);
  const positions = new Float32Array(count * 6);
  positions.set(base, 0);
  for (let i = 0; i < count; i++) {
    const normal = smooth[i] ?? [0, 1, 0];
    const sign = normal[1] < 0 ? -1 : 1;
    const local = veneerThicknessAt(thicknessMm, margin[i] ?? 0);
    const t = Math.min(1, Math.max(0, (margin[i] ?? 0) / VENEER_TAPER_MM));
    const cement = 0.04 * t * t * (3 - 2 * t);
    for (let axis = 0; axis < 3; axis += 1) {
      const offset = i * 3 + axis;
      const direction = sign * (normal[axis] ?? 0);
      positions[offset] = (base[offset] ?? 0) + direction * cement;
      positions[offset + count * 3] = (base[offset] ?? 0) + direction * (cement + local);
    }
  }

  const indices: Array<number> = [];
  const edges = new Map<string, { a: number; b: number; uses: number }>();
  const edge = (a: number, b: number): void => {
    const key = a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
    const existing = edges.get(key);
    if (existing === undefined) {
      edges.set(key, { a, b, uses: 1 });
    } else {
      existing.uses += 1;
    }
  };
  for (const face of faces) {
    indices.push(face.c, face.b, face.a, face.a + count, face.b + count, face.c + count);
    edge(face.a, face.b);
    edge(face.b, face.c);
    edge(face.c, face.a);
  }
  for (const entry of edges.values()) {
    if (entry.uses !== 1) {
      continue;
    }
    indices.push(entry.a, entry.b, entry.b + count, entry.a, entry.b + count, entry.a + count);
  }
  const shell = { positions, index: Uint32Array.from(indices) };
  if (!closedCrown(shell)) {
    return null;
  }
  // STL re-identifies shared points by coordinates, with no original vertex IDs.
  const unique = new Set<string>();
  for (let i = 0; i < positions.length; i += 3) {
    const key =
      String(positions[i]) + ":" + String(positions[i + 1]) + ":" + String(positions[i + 2]);
    if (unique.has(key)) {
      return null;
    }
    unique.add(key);
  }
  return shell;
}

/**
 * Reverses extractScanCrown's cervical normalization before returning a veneer to the arch.
 * The individual STL stays in millimetres in the normalized tooth frame, exactly like the panel.
 * @param toothMatrix - Original tooth-local to scan transform.
 * @param baseZ - Height removed from the scanned crown.
 * @returns Placement matrix; neither mesh vertices nor source matrix are changed.
 */
export function veneerArchMatrix(toothMatrix: Matrix4, baseZ: number): Matrix4 {
  return toothMatrix.clone().multiply(new Matrix4().makeTranslation(0, 0, baseZ));
}

export function meshGeometry(mesh: SolidMesh): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(mesh.positions, 3));
  geometry.setIndex(new BufferAttribute(mesh.index, 1));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Original gingiva triangles, without crowns or generated tissue.
 * @param scan - Segmented patient jaw.
 * @returns Original gingiva vertices in scan millimetres.
 */
export function extractGingivaPositions(scan: JawScan): Float32Array {
  const source = scan.geometry.getAttribute("position").array;
  const output: Array<number> = [];
  for (let face = 0; face < scan.seg.labels.length; face += 1) {
    if (scan.seg.labels[face] !== GINGIVA) {
      continue;
    }
    for (let offset = 0; offset < 9; offset += 1) {
      output.push(source[face * 9 + offset] ?? 0);
    }
  }
  return Float32Array.from(output);
}

/**
 * Binary STL in millimetres, accepted by CAD and print-preparation software.
 * @param positions - Vertex coordinates in millimetres.
 * @param index - Triangle vertex indices.
 * @returns Binary STL payload.
 */
export function binaryStl(
  positions: ArrayLike<number>,
  index: ArrayLike<number>,
): Uint8Array<ArrayBuffer> {
  const triangles = Math.floor(index.length / 3);
  const bytes = new Uint8Array(84 + triangles * 50);
  bytes.set(new TextEncoder().encode("PaxMed Odonto · planejamento em mm"), 0);
  new DataView(bytes.buffer).setUint32(80, triangles, true);
  const view = new DataView(bytes.buffer);
  for (let triangle = 0; triangle < triangles; triangle += 1) {
    const a = (index[triangle * 3] ?? 0) * 3;
    const b = (index[triangle * 3 + 1] ?? 0) * 3;
    const c = (index[triangle * 3 + 2] ?? 0) * 3;
    const av = new Vector3(positions[a] ?? 0, positions[a + 1] ?? 0, positions[a + 2] ?? 0);
    const bv = new Vector3(positions[b] ?? 0, positions[b + 1] ?? 0, positions[b + 2] ?? 0);
    const cv = new Vector3(positions[c] ?? 0, positions[c + 1] ?? 0, positions[c + 2] ?? 0);
    const normal = new Vector3()
      .subVectors(bv, av)
      .cross(new Vector3().subVectors(cv, av))
      .normalize();
    const offset = 84 + triangle * 50;
    const values = [
      normal.x,
      normal.y,
      normal.z,
      av.x,
      av.y,
      av.z,
      bv.x,
      bv.y,
      bv.z,
      cv.x,
      cv.y,
      cv.z,
    ];
    values.forEach((value, i): void => {
      view.setFloat32(offset + i * 4, value, true);
    });
  }
  return bytes;
}

export function downloadStl(
  fileName: string,
  positions: ArrayLike<number>,
  index: ArrayLike<number>,
): void {
  if (index.length < 3) {
    return;
  }
  const blob = new Blob([binaryStl(positions, index)], { type: "model/stl" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadVeneer(
  scan: JawScan,
  tooth: number,
  profile: VeneerProfileId,
  filledCrown?: BufferGeometry | null,
): void {
  const mesh = createVeneerMesh(scan, tooth, veneerProfile(profile).thicknessMm, filledCrown);
  if (mesh === null) {
    return;
  }
  downloadStl(`lente-${String(tooth)}-${profile}.stl`, mesh.positions, mesh.index);
}

export function downloadGingiva(scan: JawScan): void {
  const positions = extractGingivaPositions(scan);
  const index = Uint32Array.from({ length: positions.length / 3 }, (_, i): number => i);
  downloadStl(`gengiva-${scan.jaw === "upper" ? "superior" : "inferior"}.stl`, positions, index);
}

/**
 * Marginal gingiva hidden by the clinician's per-tooth cut, measured along the scan axis.
 * @param scan - Segmented patient jaw and original geometry.
 * @param cuts - Proposed cut per FDI tooth in millimetres.
 * @returns Original triangle indices hidden by the plan.
 */
export function gingivaCutFaces(
  scan: Pick<JawScan, "jaw" | "geometry" | "seg">,
  cuts: Readonly<Record<number, number>>,
): Set<number> {
  const removed = new Set<number>();
  const centroids = scan.geometry.getAttribute("position").array;
  for (let face = 0; face < scan.seg.labels.length; face += 1) {
    if (scan.seg.labels[face] !== GINGIVA) {
      continue;
    }
    const x =
      ((centroids[face * 9] ?? 0) +
        (centroids[face * 9 + 3] ?? 0) +
        (centroids[face * 9 + 6] ?? 0)) /
      3;
    const y =
      ((centroids[face * 9 + 1] ?? 0) +
        (centroids[face * 9 + 4] ?? 0) +
        (centroids[face * 9 + 7] ?? 0)) /
      3;
    const z =
      ((centroids[face * 9 + 2] ?? 0) +
        (centroids[face * 9 + 5] ?? 0) +
        (centroids[face * 9 + 8] ?? 0)) /
      3;
    let nearest: { distance: number; tooth: number; siteZ: number } | null = null;
    for (const site of scan.seg.sites) {
      const distance = Math.hypot(x - site.position[0], y - site.position[1]);
      if (nearest === null || distance < nearest.distance) {
        nearest = { distance, tooth: site.tooth, siteZ: site.position[2] };
      }
    }
    if (nearest === null) {
      continue;
    }
    const cut = cuts[nearest.tooth] ?? 0;
    const intoGingiva = scan.jaw === "upper" ? z - nearest.siteZ : nearest.siteZ - z;
    if (cut > 0 && intoGingiva >= -0.05 && intoGingiva <= cut) {
      removed.add(face);
    }
  }
  return removed;
}
