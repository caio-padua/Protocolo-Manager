import { crownSize } from "@/motor-dresteves/lib/implants";
import { buccolingual } from "@/motor-dresteves/lib/arch-teeth";

/** Closed triangle mesh in the tooth's own frame (millimetres). */
export type SolidMesh = { positions: Float32Array; index: Uint32Array };

/** Tooth frame: origin at the cervical centre, x mesiodistal, y buccal, z towards the biting surface. */
export type ToothFrame = { origin: [number, number, number]; x: [number, number, number]; y: [number, number, number]; z: [number, number, number] };

/** One reconstructed tooth: crown filled like plaster in its mould, fitted root and pulp. */
export type ToothSolid = {
  tooth: number;
  frame: ToothFrame;
  full: SolidMesh;
  crown: SolidMesh;
  pulp: SolidMesh;
  rootModel: "fino" | "grosso";
  rootScale: number;
  rootLength: number;
  crownHeight: number;
  cervicalRadius: number;
  /** Long axis position in the frame's xy plane. */
  axis: [number, number];
};

export const SEGMENTS = 48;
const CROWN_ROWS = 24;
const ROOT_ROWS = 20;
const DOME_ROWS = 4;
// Colo típico em relação à média das larguras mesiodistal e vestíbulo-lingual da coroa.
const NECK = 1.04;

type Row = { z: number; r: Float64Array };

/**
 * Builds the tooth frame from its cervical site.
 * @param origin - Cervical centre in scan millimetres.
 * @param theta - Arch angle of the tooth around the arch centre.
 * @param upper - Upper teeth point down the scan z axis.
 * @returns Right-handed frame with z towards the biting surface.
 */
export function toothFrame(origin: [number, number, number], theta: number, upper: boolean): ToothFrame {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return upper
    ? { origin, x: [-s, c, 0], y: [c, s, 0], z: [0, 0, -1] }
    : { origin, x: [s, -c, 0], y: [c, s, 0], z: [0, 0, 1] };
}

/**
 * Typical number of roots by FDI tooth.
 * @param tooth - FDI number.
 * @returns One, two or three.
 */
export function rootCount(tooth: number): number {
  const position = tooth % 10;
  const upper = Math.floor(tooth / 10) <= 2;
  if (position >= 6) { return upper ? 3 : 2; }
  if (upper && position === 4) { return 2; }
  return 1;
}

/**
 * Typical root length in millimetres by FDI tooth.
 * @param tooth - FDI number.
 * @returns Root length before proportional scaling.
 */
export function typicalRootLength(tooth: number): number {
  const upper = Math.floor(tooth / 10) <= 2;
  const table = upper ? [0, 13, 13, 17, 14, 14, 13, 12.5, 11.5] : [0, 12.5, 13, 16, 14, 14, 13.5, 13, 11.5];
  return table[tooth % 10] ?? 13;
}

function lobeAngles(tooth: number): Array<number> {
  const count = rootCount(tooth);
  if (count === 3) { return [Math.PI / 3, (2 * Math.PI) / 3, (3 * Math.PI) / 2]; }
  if (count === 2 && Math.floor(tooth / 10) <= 2) { return [Math.PI / 2, -Math.PI / 2]; }
  if (count === 2) { return [0, Math.PI]; }
  return [];
}

const pick = (v: Array<number>, q: number): number => v[Math.floor((v.length - 1) * q)] ?? 0;

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function fillCircular(r: Float64Array): boolean {
  const known: Array<number> = [];
  for (let k = 0; k < SEGMENTS; k++) { if ((r[k] ?? 0) > 0) { known.push(k); } }
  if (known.length === 0) { return false; }
  for (let k = 0; k < SEGMENTS; k++) {
    if ((r[k] ?? 0) > 0) { continue; }
    let prev = known.at(-1) ?? 0;
    let next = known[0] ?? 0;
    for (const q of known) { if (q < k) { prev = q; } }
    for (let i = known.length - 1; i >= 0; i--) { const q = known[i] ?? 0; if (q > k) { next = q; } }
    const span = (next - prev + SEGMENTS) % SEGMENTS || SEGMENTS;
    const t = ((k - prev + SEGMENTS) % SEGMENTS) / span;
    r[k] = (r[prev] ?? 0) * (1 - t) + (r[next] ?? 0) * t;
  }
  return true;
}

// Esmeril virtual: média ponderada com os vizinhos em volta e acima/abaixo, sem mexer nos polos.
function grind(rows: Array<Row>, passes: number): void {
  for (let p = 0; p < passes; p++) {
    const copy = rows.map((row) => Float64Array.from(row.r));
    for (let j = 1; j < rows.length - 1; j++) {
      const row = rows[j];
      if (row === undefined) { continue; }
      for (let k = 0; k < SEGMENTS; k++) {
        const c = copy[j]?.[k] ?? 0;
        const l = copy[j]?.[(k + SEGMENTS - 1) % SEGMENTS] ?? c;
        const rr = copy[j]?.[(k + 1) % SEGMENTS] ?? c;
        const u = copy[j + 1]?.[k] ?? c;
        const d = copy[j - 1]?.[k] ?? c;
        row.r[k] = c * 0.5 + (l + rr + u + d) * 0.125;
      }
    }
  }
}

function buildMesh(rows: Array<Row>, bottom: number, top: number, cx: number, cy: number): SolidMesh {
  const ringCount = rows.length;
  const positions = new Float32Array((ringCount * SEGMENTS + 2) * 3);
  positions.set([cx, cy, bottom], 0);
  rows.forEach((row, j) => {
    for (let k = 0; k < SEGMENTS; k++) {
      const a = (k / SEGMENTS) * Math.PI * 2;
      const r = row.r[k] ?? 0;
      positions.set([cx + Math.cos(a) * r, cy + Math.sin(a) * r, row.z], (1 + j * SEGMENTS + k) * 3);
    }
  });
  const topIndex = 1 + ringCount * SEGMENTS;
  positions.set([cx, cy, top], topIndex * 3);
  const index: Array<number> = [];
  const v = (j: number, k: number): number => 1 + j * SEGMENTS + (k % SEGMENTS);
  for (let k = 0; k < SEGMENTS; k++) { index.push(0, v(0, k + 1), v(0, k)); }
  for (let j = 0; j < ringCount - 1; j++) {
    for (let k = 0; k < SEGMENTS; k++) {
      index.push(v(j, k), v(j, k + 1), v(j + 1, k + 1), v(j, k), v(j + 1, k + 1), v(j + 1, k));
    }
  }
  for (let k = 0; k < SEGMENTS; k++) { index.push(topIndex, v(ringCount - 1, k), v(ringCount - 1, k + 1)); }
  const mesh: SolidMesh = { positions, index: Uint32Array.from(index) };
  if (signedVolume(mesh) < 0) {
    for (let i = 0; i < mesh.index.length; i += 3) { const t = mesh.index[i + 1] ?? 0; mesh.index[i + 1] = mesh.index[i + 2] ?? 0; mesh.index[i + 2] = t; }
  }
  return mesh;
}

/**
 * Signed volume of a closed mesh (positive when faces point outwards).
 * @param mesh - Closed triangle mesh.
 * @returns Volume in cubic millimetres.
 */
export function signedVolume(mesh: SolidMesh): number {
  let volume = 0;
  const p = mesh.positions;
  for (let i = 0; i < mesh.index.length; i += 3) {
    const a = (mesh.index[i] ?? 0) * 3;
    const b = (mesh.index[i + 1] ?? 0) * 3;
    const c = (mesh.index[i + 2] ?? 0) * 3;
    const ax = p[a] ?? 0, ay = p[a + 1] ?? 0, az = p[a + 2] ?? 0;
    const bx = p[b] ?? 0, by = p[b + 1] ?? 0, bz = p[b + 2] ?? 0;
    const cx = p[c] ?? 0, cy = p[c + 1] ?? 0, cz = p[c + 2] ?? 0;
    volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  return volume;
}

function merge(meshes: Array<SolidMesh>): SolidMesh {
  const total = meshes.reduce((a, m) => a + m.positions.length, 0);
  const faces = meshes.reduce((a, m) => a + m.index.length, 0);
  const positions = new Float32Array(total);
  const index = new Uint32Array(faces);
  let pOff = 0;
  let iOff = 0;
  for (const m of meshes) {
    positions.set(m.positions, pOff);
    for (let i = 0; i < m.index.length; i++) { index[iOff + i] = (m.index[i] ?? 0) + pOff / 3; }
    pOff += m.positions.length;
    iOff += m.index.length;
  }
  return { positions, index };
}

// Raiz separada a partir da furca: tubo que afina até o ápice e diverge levemente.
function rootTube(cx: number, cy: number, angle: number, offset: number, radius: number, top: number, length: number, p: number, q: number): SolidMesh {
  const rows: Array<Row> = [];
  const centres: Array<[number, number]> = [];
  for (let i = 0; i < ROOT_ROWS; i++) {
    const t = i / ROOT_ROWS;
    const taper = Math.max(0.05, (1 - t ** p) ** q);
    rows.push({ z: top - t * length, r: new Float64Array(SEGMENTS).fill(radius * taper) });
    const spread = offset * (1 + 1.25 * t);
    centres.push([cx + Math.cos(angle) * spread, cy + Math.sin(angle) * spread]);
  }
  rows.reverse();
  centres.reverse();
  const mesh = buildMesh(rows, top - length, top + 0.3, 0, 0);
  const ringCount = rows.length;
  for (let j = 0; j < ringCount; j++) {
    const [ox, oy] = centres[j] ?? [cx, cy];
    for (let k = 0; k < SEGMENTS; k++) {
      const v = (1 + j * SEGMENTS + k) * 3;
      mesh.positions[v] = (mesh.positions[v] ?? 0) + ox;
      mesh.positions[v + 1] = (mesh.positions[v + 1] ?? 0) + oy;
    }
  }
  const apex = centres[0] ?? [cx, cy];
  mesh.positions[0] = apex[0];
  mesh.positions[1] = apex[1];
  const lastTop = centres[ringCount - 1] ?? [cx, cy];
  mesh.positions[(1 + ringCount * SEGMENTS) * 3] = lastTop[0];
  mesh.positions[(1 + ringCount * SEGMENTS) * 3 + 1] = lastTop[1];
  return mesh;
}

/**
 * Converts scan points to the tooth frame.
 * @param points - xyz triples in scan millimetres.
 * @param frame - Tooth frame.
 * @returns xyz triples in the tooth frame.
 */
export function toLocal(points: ArrayLike<number>, frame: ToothFrame): Float32Array {
  const out = new Float32Array(points.length);
  for (let i = 0; i < points.length; i += 3) {
    const dx = (points[i] ?? 0) - frame.origin[0];
    const dy = (points[i + 1] ?? 0) - frame.origin[1];
    const dz = (points[i + 2] ?? 0) - frame.origin[2];
    out[i] = dx * frame.x[0] + dy * frame.x[1] + dz * frame.x[2];
    out[i + 1] = dx * frame.y[0] + dy * frame.y[1] + dz * frame.y[2];
    out[i + 2] = dx * frame.z[0] + dy * frame.z[1] + dz * frame.z[2];
  }
  return out;
}

/**
 * Reconstructs a solid tooth from the crown surface of a scan: the outer envelope of every
 * height slab fills the crown like plaster poured in a mould (no hollows, no inner side), a
 * typical root is chosen thin or thick, scaled proportionally to the measured neck and joined
 * exactly on the cervical ring, and the joint is ground smooth.
 * @param local - Crown vertices in the tooth frame.
 * @param tooth - FDI number.
 * @param frame - Tooth frame kept with the result.
 * @returns The solid, or null when the crown is too small to rebuild.
 */
export function reconstructTooth(local: Float32Array, tooth: number, frame: ToothFrame): ToothSolid | null {
  const zs: Array<number> = [];
  for (let i = 2; i < local.length; i += 3) { const z = local[i] ?? 0; if (z > -1) { zs.push(z); } }
  if (zs.length < 30) { return null; }
  const sortedZ = zs.toSorted((a, b) => a - b);
  const height = sortedZ[Math.floor(sortedZ.length * 0.98)] ?? 0;
  if (height < 1.5) { return null; }
  const xs: Array<number> = [];
  const ys: Array<number> = [];
  for (let i = 0; i < local.length; i += 3) {
    const z = local[i + 2] ?? 0;
    if (z >= height * 0.4 && z <= height) { xs.push(local[i] ?? 0); ys.push(local[i + 1] ?? 0); }
  }
  if (xs.length < 10) { return null; }
  const sx = xs.toSorted((a, b) => a - b);
  const sy = ys.toSorted((a, b) => a - b);
  // Eixo no centro da silhueta oclusal (mais completa que as paredes do escaneamento).
  const cx = (pick(sx, 0.04) + pick(sx, 0.96)) / 2;
  const cy = (pick(sy, 0.04) + pick(sy, 0.96)) / 2;

  const crown: Array<Row> = [];
  const step = height / (CROWN_ROWS - 1);
  for (let j = 0; j < CROWN_ROWS; j++) { crown.push({ z: j * step * 0.97, r: new Float64Array(SEGMENTS) }); }
  for (let i = 0; i < local.length; i += 3) {
    const z = local[i + 2] ?? 0;
    if (z < -1 || z > height * 1.02) { continue; }
    const dx = (local[i] ?? 0) - cx;
    const dy = (local[i + 1] ?? 0) - cy;
    const r = Math.hypot(dx, dy);
    const k = Math.floor((((Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * SEGMENTS) % SEGMENTS;
    const j0 = Math.max(0, Math.floor(z / step - 0.75));
    const j1 = Math.min(CROWN_ROWS - 1, Math.ceil(z / step + 0.75));
    for (let j = j0; j <= j1; j++) {
      const row = crown[j];
      if (row !== undefined && r > (row.r[k] ?? 0)) { row.r[k] = r; }
    }
  }
  // Gesso de cima para baixo: setor sem parede (ou com parede rasa) herda a fatia de cima.
  const topRow = crown.findLastIndex((row) => row.r.some((v) => v > 0));
  if (topRow < 0) { return null; }
  for (let j = topRow - 1; j >= 0; j--) {
    const row = crown[j];
    const above = crown[j + 1];
    if (row === undefined || above === undefined) { continue; }
    for (let k = 0; k < SEGMENTS; k++) {
      const up = above.r[k] ?? 0;
      if ((row.r[k] ?? 0) < up * 0.75) { row.r[k] = Math.max(row.r[k] ?? 0, up * 0.97); }
    }
  }
  for (let j = 0; j <= topRow; j++) { fillCircular(crown[j]?.r ?? new Float64Array(SEGMENTS)); }
  for (let j = topRow + 1; j < CROWN_ROWS; j++) { crown[j]?.r.set(crown[topRow]?.r ?? new Float64Array(SEGMENTS)); }
  // Sem saliências soltas: cada setor fica perto da mediana da própria fatia.
  for (const row of crown) {
    const med = [...row.r].toSorted((x, y) => x - y)[Math.floor(SEGMENTS / 2)] ?? 0;
    for (let k = 0; k < SEGMENTS; k++) { row.r[k] = Math.max(med * 0.55, Math.min(row.r[k] ?? 0, med * 1.3)); }
  }
  // Sem abas: nenhuma fatia cresce de repente em relação à de baixo.
  for (let j = 1; j < CROWN_ROWS; j++) {
    const row = crown[j];
    const below = crown[j - 1];
    if (row === undefined || below === undefined) { continue; }
    const upperHalf = row.z > height * 0.6;
    for (let k = 0; k < SEGMENTS; k++) { row.r[k] = Math.min(row.r[k] ?? 0, upperHalf ? (below.r[k] ?? 0) * 1.02 + 0.04 : (below.r[k] ?? 0) * 1.1 + 0.25); }
  }
  // Colo: a junção amelocementária é mais estreita que o equador da coroa.
  const neckRows = Math.max(2, Math.round(CROWN_ROWS * 0.35));
  const cervical = Float64Array.from(crown[neckRows]?.r ?? new Float64Array(SEGMENTS)).map((v) => v * 0.82);
  for (let j = 0; j < neckRows; j++) {
    const row = crown[j];
    if (row === undefined) { continue; }
    const t = smoothstep(0, 1, j / neckRows);
    for (let k = 0; k < SEGMENTS; k++) { row.r[k] = (cervical[k] ?? 0) * (1 - t) + (crown[neckRows]?.r[k] ?? 0) * t; }
  }
  const cervicalRadius = cervical.reduce((a, b) => a + b, 0) / SEGMENTS;

  const width = crownSize(tooth).width;
  const ratio = (2 * cervicalRadius) / (((width + buccolingual(tooth)) / 2) * NECK);
  const rootModel: "fino" | "grosso" = ratio >= 1 ? "grosso" : "fino";
  const rootScale = Math.max(0.82, Math.min(1.18, Math.sqrt(ratio)));
  const rootLength = typicalRootLength(tooth) * rootScale;
  const [p, q] = rootModel === "grosso" ? [2.2, 0.55] : [1.5, 0.8];
  const lobes = lobeAngles(tooth);
  const furcation = lobes.length === 0 ? 1 : 0.22;
  const root: Array<Row> = [];
  for (let i = ROOT_ROWS - 1; i >= 1; i--) {
    const t = (i / ROOT_ROWS) * furcation;
    const taper = lobes.length === 0 ? Math.max(0.04, (1 - t ** p) ** q) : 1 - 0.35 * smoothstep(0, 1, t / furcation);
    const r = new Float64Array(SEGMENTS);
    for (let k = 0; k < SEGMENTS; k++) { r[k] = (cervical[k] ?? cervicalRadius) * taper; }
    root.push({ z: -t * rootLength, r });
  }
  const separate: Array<SolidMesh> = [];
  const separatePulp: Array<SolidMesh> = [];
  const neck = cervicalRadius * 0.75;
  for (const angle of lobes) {
    const k = Math.round((((angle + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * SEGMENTS) % SEGMENTS;
    const reach = (cervical[k] ?? cervicalRadius) * 0.55;
    const radius = neck * (lobes.length === 3 ? 0.5 : 0.58);
    const top = -furcation * rootLength * 0.55;
    const length = rootLength * (1 - furcation * 0.55);
    separate.push(rootTube(cx, cy, angle, reach, radius, top, length, p, q));
    separatePulp.push(rootTube(cx, cy, angle, reach, radius * 0.3, top, length * 0.94, p, q));
  }
  const last = crown[CROWN_ROWS - 1];
  const dome: Array<Row> = [];
  const topZ = height * 1.02;
  for (let d = 1; d <= DOME_ROWS; d++) {
    const u = d / (DOME_ROWS + 1);
    const r = new Float64Array(SEGMENTS);
    for (let k = 0; k < SEGMENTS; k++) { r[k] = (last?.r[k] ?? 0) * Math.sqrt(1 - u * u); }
    dome.push({ z: (last?.z ?? height) + (topZ - (last?.z ?? height)) * u, r });
  }
  const fullRows = [...root, ...crown, ...dome].map((row) => ({ z: row.z, r: Float64Array.from(row.r) }));
  grind(fullRows, 3);
  const trunk = buildMesh(fullRows, -rootLength * furcation * 1.02, topZ + 0.2, cx, cy);
  const full = separate.length === 0 ? trunk : merge([trunk, ...separate]);

  const crownRows = [...crown, ...dome].map((row) => ({ z: row.z, r: Float64Array.from(row.r) }));
  grind(crownRows, 3);
  const crownMesh = buildMesh(crownRows, -0.4, topZ + 0.2, cx, cy);

  const pulpRows = fullRows.flatMap((row) => (row.z <= height * 0.62 ? [{ z: row.z, r: row.r.map((v) => v * (row.z >= 0 ? 0.36 : 0.3)) }] : []));
  const pulpTrunk = buildMesh(pulpRows, -rootLength * furcation * 0.96, height * 0.66, cx, cy);
  const pulp = separatePulp.length === 0 ? pulpTrunk : merge([pulpTrunk, ...separatePulp]);
  return { tooth, frame, full, crown: crownMesh, pulp, rootModel, rootScale, rootLength, crownHeight: height, cervicalRadius, axis: [cx, cy] };
}

/**
 * Reconstructs every identified tooth of a jaw at once.
 * @param positions - Non-indexed scan vertex positions (9 numbers per triangle).
 * @param faceTooth - FDI per triangle (0 = none).
 * @param sites - Cervical centre and arch angle per tooth.
 * @param upper - Upper jaw.
 * @returns Solids keyed by FDI number.
 */
export function reconstructArch(positions: ArrayLike<number>, faceTooth: Uint8Array, sites: ReadonlyArray<{ tooth: number; position: [number, number, number]; theta: number }>, upper: boolean): Map<number, ToothSolid> {
  const buckets = new Map<number, Array<number>>();
  for (let f = 0; f < faceTooth.length; f++) {
    const t = faceTooth[f] ?? 0;
    if (t === 0) { continue; }
    const list = buckets.get(t) ?? [];
    for (let k = 0; k < 9; k++) { list.push(positions[f * 9 + k] ?? 0); }
    buckets.set(t, list);
  }
  const out = new Map<number, ToothSolid>();
  for (const site of sites) {
    const points = buckets.get(site.tooth);
    if (points === undefined) { continue; }
    const frame = toothFrame(site.position, site.theta, upper);
    const solid = reconstructTooth(toLocal(points, frame), site.tooth, frame);
    if (solid !== null) { out.set(site.tooth, solid); }
  }
  return out;
}
