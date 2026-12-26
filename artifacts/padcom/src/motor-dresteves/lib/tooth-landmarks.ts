// Mapa de acidentes anatômicos de uma coroa do escaneamento, medido na própria superfície do paciente.
// Eixos locais: m = mésio-distal (positivo para mesial), b = vestíbulo-lingual (positivo para vestibular), h = altura para oclusal.

type Point = [number, number, number];

/** Shape family a dentist reads from the crown. */
export type ToothFamily = "incisivo" | "canino" | "pré-molar" | "molar";

/** One named landmark: scan coordinates plus its place inside the crown (0 to 1 on each local axis). */
export type Landmark = { name: string; point: Point; local: Point };

/** Crown size along the three local axes, in millimetres. */
export type CrownMeasure = { width: number; depth: number; height: number };

/** Landmarks, measured size and the shape family they describe. */
export type ToothMap = { landmarks: Array<Landmark>; cusps: number; size: CrownMeasure; measured: ToothFamily | null; apexDrop: number };

/** Where the crown sits: centre, arch angle, occlusal direction and which tangent side is mesial. */
export type ToothPose = { origin: Point; theta: number; occlusal: 1 | -1; mesial: 1 | -1 };

const CELL = 0.4;
const CUSP_BAND = 3;
const CUSP_GAP = 2;
const CUSP_DIP = 0.3;
const EDGE_SLAB = 1.2;
const EDGE_SKIP = 0.03;
// Medidos nas 32 coroas do primeiro escaneamento real; rever a cada paciente novo.
const INCISOR_EDGE = 0.78;
const BLADE = 3.5;

/**
 * Shape family expected at a FDI position.
 * @param tooth - FDI number.
 * @returns Incisor, canine, premolar or molar.
 */
export function expectedFamily(tooth: number): ToothFamily {
  const position = tooth % 10;
  if (position <= 2) { return "incisivo"; }
  if (position === 3) { return "canino"; }
  return position <= 5 ? "pré-molar" : "molar";
}

function quantile(sorted: ReadonlyArray<number>, fraction: number): number {
  if (sorted.length === 0) { return 0; }
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(fraction * (sorted.length - 1))))] ?? 0;
}

type Local = { m: number; b: number; h: number; source: Point };
type Peak = { i: number; j: number; h: number };
type Grid = { top: Float64Array; pick: Int32Array; nm: number; nb: number; m0: number; b0: number };

function heightGrid(points: ReadonlyArray<Local>, m0: number, b0: number, m1: number, b1: number): Grid {
  const nm = Math.max(1, Math.ceil((m1 - m0) / CELL) + 1);
  const nb = Math.max(1, Math.ceil((b1 - b0) / CELL) + 1);
  const top = new Float64Array(nm * nb).fill(Number.NEGATIVE_INFINITY);
  const pick = new Int32Array(nm * nb).fill(-1);
  points.forEach((p, index): void => {
    const i = Math.min(nm - 1, Math.max(0, Math.floor((p.m - m0) / CELL)));
    const j = Math.min(nb - 1, Math.max(0, Math.floor((p.b - b0) / CELL)));
    if (p.h > (top[i * nb + j] ?? Number.NEGATIVE_INFINITY)) { top[i * nb + j] = p.h; pick[i * nb + j] = index; }
  });
  return { top, pick, nm, nb, m0, b0 };
}

// Finite heights of the cells within `reach` of (i, j), the cell itself included only when asked.
function around(values: Float64Array, grid: Grid, i: number, j: number, reach: number, self: boolean): Array<number> {
  const out: Array<number> = [];
  for (let a = Math.max(0, i - reach); a <= Math.min(grid.nm - 1, i + reach); a++) {
    for (let c = Math.max(0, j - reach); c <= Math.min(grid.nb - 1, j + reach); c++) {
      const v = values[a * grid.nb + c] ?? Number.NaN;
      if (Number.isFinite(v) && (self || a !== i || c !== j)) { out.push(v); }
    }
  }
  return out;
}

function smoothed(grid: Grid): Float64Array {
  const out = new Float64Array(grid.top.length).fill(Number.NEGATIVE_INFINITY);
  for (let i = 0; i < grid.nm; i++) {
    for (let j = 0; j < grid.nb; j++) {
      if (!Number.isFinite(grid.top[i * grid.nb + j] ?? Number.NaN)) { continue; }
      const near = around(grid.top, grid, i, j, 1, true);
      out[i * grid.nb + j] = near.reduce((sum, v): number => sum + v, 0) / near.length;
    }
  }
  return out;
}

// Lowest surface height on the straight path between two peaks: the saddle a groove leaves.
function saddle(surface: Float64Array, grid: Grid, a: Peak, b: Peak): { h: number; i: number; j: number } {
  const steps = Math.max(1, Math.round(Math.hypot(a.i - b.i, a.j - b.j) * 2));
  let low = { h: Math.min(a.h, b.h), i: a.i, j: a.j };
  for (let k = 0; k <= steps; k++) {
    const i = Math.round(a.i + ((b.i - a.i) * k) / steps);
    const j = Math.round(a.j + ((b.j - a.j) * k) / steps);
    const v = surface[i * grid.nb + j] ?? Number.NaN;
    if (Number.isFinite(v) && v < low.h) { low = { h: v, i, j }; }
  }
  return low;
}

function findPeaks(surface: Float64Array, grid: Grid, summit: number): Array<Peak> {
  const reach = Math.round(1.2 / CELL);
  const found: Array<Peak> = [];
  for (let i = 0; i < grid.nm; i++) {
    for (let j = 0; j < grid.nb; j++) {
      const h = surface[i * grid.nb + j] ?? Number.NaN;
      if (!Number.isFinite(h) || h < summit - CUSP_BAND) { continue; }
      // A borda do recorte (cíngulo, margem palatina) não é cúspide.
      if (i < grid.nm * EDGE_SKIP || i > (grid.nm - 1) * (1 - EDGE_SKIP) || j < grid.nb * EDGE_SKIP || j > (grid.nb - 1) * (1 - EDGE_SKIP)) { continue; }
      const highest = around(surface, grid, i, j, reach, false).every((v): boolean => v <= h);
      if (highest) { found.push({ i, j, h }); }
    }
  }
  found.sort((a, b): number => b.h - a.h);
  const kept: Array<Peak> = [];
  for (const peak of found) {
    const merged = kept.some((other): boolean =>
      Math.hypot(other.i - peak.i, other.j - peak.j) * CELL < CUSP_GAP || peak.h - saddle(surface, grid, other, peak).h < CUSP_DIP);
    if (!merged) { kept.push(peak); }
  }
  return kept;
}

/**
 * Maps the anatomical landmarks of one scanned crown and reads its shape family from them.
 * @param points - Crown vertices in scan millimetres.
 * @param pose - Crown centre, arch angle, occlusal direction and mesial side.
 * @param tooth - FDI number, used only to name lingual or palatal features.
 * @returns Named landmarks, crown size and the measured shape, or null shape when the crown is too sparse.
 */
export function mapTooth(points: ReadonlyArray<Point>, pose: ToothPose, tooth: number): ToothMap {
  const empty: ToothMap = { landmarks: [], cusps: 0, size: { width: 0, depth: 0, height: 0 }, measured: null, apexDrop: 0 };
  if (points.length < 30) { return empty; }
  const c = Math.cos(pose.theta);
  const s = Math.sin(pose.theta);
  const locals = points.map((p): Local => {
    const dx = p[0] - pose.origin[0]; const dy = p[1] - pose.origin[1];
    return { m: pose.mesial * (-s * dx + c * dy), b: c * dx + s * dy, h: pose.occlusal * p[2], source: p };
  });
  const ms = locals.map((p): number => p.m).toSorted((a, b): number => a - b);
  const bs = locals.map((p): number => p.b).toSorted((a, b): number => a - b);
  const hs = locals.map((p): number => p.h).toSorted((a, b): number => a - b);
  const m0 = quantile(ms, 0.01); const m1 = quantile(ms, 0.99);
  const b0 = quantile(bs, 0.01); const b1 = quantile(bs, 0.99);
  const h0 = quantile(hs, 0.02); const h1 = quantile(hs, 0.995);
  const size: CrownMeasure = { width: m1 - m0, depth: b1 - b0, height: h1 - h0 };
  if (size.width <= 0 || size.depth <= 0 || size.height <= 0) { return empty; }
  const grid = heightGrid(locals, m0, b0, m1, b1);
  const surface = smoothed(grid);
  const peaks = findPeaks(surface, grid, h1);
  const landmarks: Array<Landmark> = [];
  const add = (name: string, p: Local | undefined): void => {
    if (p === undefined) { return; }
    landmarks.push({ name, point: p.source, local: [(p.m - m0) / size.width, (p.b - b0) / size.depth, (p.h - h0) / size.height] });
  };
  const at = (i: number, j: number): Local | undefined => locals[grid.pick[i * grid.nb + j] ?? -1];
  const lingual = Math.floor(tooth / 10) <= 2 ? "palatina" : "lingual";
  const slab = locals.filter((p): boolean => p.h >= h1 - EDGE_SLAB);
  const slabM = slab.map((p): number => p.m).toSorted((a, b): number => a - b);
  const slabB = slab.map((p): number => p.b).toSorted((a, b): number => a - b);
  const edgeLength = quantile(slabM, 0.97) - quantile(slabM, 0.03);
  const edgeThickness = quantile(slabB, 0.97) - quantile(slabB, 0.03);
  // Queda do perfil oclusal a 35% da largura de cada lado do ápice: plana no incisivo, em ponta no canino.
  const profile = (centre: number): number => {
    const column = locals.filter((p): boolean => Math.abs(p.m - centre) < 0.5);
    return column.reduce((best, p): number => Math.max(best, p.h), h0);
  };
  const middle = (m0 + m1) / 2;
  const apexDrop = profile(middle) - (profile(middle - size.width * 0.35) + profile(middle + size.width * 0.35)) / 2;
  const first = peaks[0];
  const second = peaks[1];
  let measured: ToothFamily;
  const large = size.width >= 8 && size.depth >= 10;
  const single = edgeThickness > BLADE ? "pré-molar" : edgeLength / size.width >= INCISOR_EDGE ? "incisivo" : "canino";
  if (peaks.length >= 3) { measured = "molar"; }
  else if (first !== undefined && second !== undefined) {
    const acrossArch = Math.abs(first.j - second.j) >= Math.abs(first.i - second.i);
    if (acrossArch) { measured = large ? "molar" : "pré-molar"; } else { measured = edgeThickness > BLADE ? "molar" : single; }
  } else { measured = large ? "molar" : single; }

  if (measured === "incisivo" || measured === "canino") {
    const ridge = slab.toSorted((a, b): number => a.m - b.m);
    const summit = locals.reduce((best, p): Local => (p.h > best.h ? p : best), locals[0] ?? { m: 0, b: 0, h: 0, source: [0, 0, 0] });
    if (measured === "incisivo") {
      add("Ângulo disto-incisal", ridge[Math.floor(ridge.length * 0.03)]);
      add("Borda incisal", ridge.toSorted((a, b): number => Math.abs(a.m - (m0 + m1) / 2) - Math.abs(b.m - (m0 + m1) / 2))[0]);
      add("Ângulo mésio-incisal", ridge[Math.floor(ridge.length * 0.97)]);
    } else {
      add("Ponta de cúspide", summit);
      const band = locals.filter((p): boolean => Math.abs(p.h - (h1 - 2)) < 0.25 && p.b > (b0 + b1) / 2).toSorted((a, b): number => a.m - b.m);
      add("Aresta distal", band[0]);
      add("Aresta mesial", band.at(-1));
    }
    const cervicalThird = locals.filter((p): boolean => p.h < h0 + size.height * 0.45 && p.h > h0 + size.height * 0.15 && Math.abs(p.m - (m0 + m1) / 2) < size.width * 0.2);
    add("Cíngulo", cervicalThird.toSorted((a, b): number => a.b - b.b)[0]);
  } else {
    const tips = peaks.slice(0, 6).flatMap((peak): Array<Local> => { const p = at(peak.i, peak.j); return p === undefined ? [] : [p]; });
    const several = tips.length >= 2;
    const centreM = several ? tips.reduce((sum, p): number => sum + p.m, 0) / tips.length : (m0 + m1) / 2;
    const centreB = several ? tips.reduce((sum, p): number => sum + p.b, 0) / tips.length : b0;
    const used = new Set<string>();
    for (const p of tips) {
      const buccal = p.b >= centreB ? "vestibular" : lingual;
      let name = "Cúspide " + buccal;
      if (measured === "molar") { name = "Cúspide " + (p.m >= centreM ? "mésio-" : "disto-") + buccal; }
      if (used.has(name)) { name = "Cúspide acessória " + buccal; }
      used.add(name);
      add(name, p);
    }
    let pit: { h: number; i: number; j: number } | null = null;
    for (let a = 0; a < peaks.length; a++) {
      for (let k = a + 1; k < peaks.length; k++) {
        const pa = peaks[a]; const pk = peaks[k];
        if (pa === undefined || pk === undefined) { continue; }
        const low = saddle(surface, grid, pa, pk);
        if (pit === null || low.h < pit.h) { pit = low; }
      }
    }
    if (pit !== null) { add(measured === "molar" ? "Fossa central" : "Sulco central", at(pit.i, pit.j)); }
    const tableB = several ? centreB : (tips[0]?.b ?? (b0 + b1) / 2) - size.depth * 0.15;
    const table = locals.filter((p): boolean => Math.abs(p.b - tableB) < size.depth * 0.18 && p.h > h1 - CUSP_BAND);
    const ridgeAt = (lo: number, hi: number): Local | undefined => table.filter((p): boolean => p.m >= lo && p.m <= hi).toSorted((a, b): number => b.h - a.h)[0];
    add("Crista marginal distal", ridgeAt(m0 + size.width * 0.06, m0 + size.width * 0.2));
    add("Crista marginal mesial", ridgeAt(m1 - size.width * 0.2, m1 - size.width * 0.06));
  }
  const belly = locals.filter((p): boolean => p.h < h0 + size.height * 0.6 && Math.abs(p.m - (m0 + m1) / 2) < size.width * 0.2);
  add("Bossa vestibular", belly.toSorted((a, b): number => b.b - a.b)[0]);
  return { landmarks, cusps: peaks.length, size, measured, apexDrop };
}

/** How many crowns have the shape their number expects, and which do not. */
export type FamilyAudit = { checked: number; agree: number; differ: Array<number>; anchors: Array<number> };

/**
 * Independent check of the numbering: canines and first molars are recognised by shape alone and must sit at positions 3 and 6.
 * Third molars vary too much to judge and are left out.
 * @param maps - Landmark map per FDI number.
 * @returns Agreement counts, crowns whose shape differs and anchor crowns that contradict their number.
 */
export function familyAudit(maps: ReadonlyMap<number, ToothMap>): FamilyAudit {
  const audit: FamilyAudit = { checked: 0, agree: 0, differ: [], anchors: [] };
  for (const [tooth, map] of [...maps].toSorted((a, b): number => a[0] - b[0])) {
    const position = tooth % 10;
    if (map.measured === null || position === 8) { continue; }
    audit.checked += 1;
    if (map.measured === expectedFamily(tooth)) { audit.agree += 1; continue; }
    audit.differ.push(tooth);
    if (position === 3 || position === 6) { audit.anchors.push(tooth); }
  }
  return audit;
}

/**
 * Which tangent side of a crown faces the midline, read from its neighbours on the same scan.
 * @param tooth - FDI number.
 * @param origin - Crown centre.
 * @param theta - Arch angle of the crown.
 * @param centres - Centre of every identified crown, by FDI number.
 * @returns 1 when the counter-clockwise tangent points mesially, otherwise -1.
 */
export function mesialSide(tooth: number, origin: Point, theta: number, centres: ReadonlyMap<number, Point>): 1 | -1 {
  const quadrant = Math.floor(tooth / 10);
  const opposite = quadrant % 2 === 1 ? quadrant + 1 : quadrant - 1;
  const candidates = [...Array.from({ length: (tooth % 10) - 1 }, (_, i): number => tooth - 1 - i), ...[1, 2, 3, 4, 5, 6, 7, 8].map((p): number => opposite * 10 + p)];
  for (const id of candidates) {
    const target = centres.get(id);
    if (target === undefined) { continue; }
    const along = -Math.sin(theta) * (target[0] - origin[0]) + Math.cos(theta) * (target[1] - origin[1]);
    if (along !== 0) { return along > 0 ? 1 : -1; }
  }
  return 1;
}
