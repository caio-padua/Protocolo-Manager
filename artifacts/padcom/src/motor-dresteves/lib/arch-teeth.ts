import { applyReviewedFaces } from "./tissue-review";
import { contactBoundary } from "./curved-contact";
import type { ContactObservation } from "./curved-contact";
import { GINGIVA, jawLabels } from "@/motor-dresteves/lib/scan-marking";
import { crownSize } from "@/motor-dresteves/lib/implants";
import { anteriorContactCut, keepAnteriorSide } from "@/motor-dresteves/lib/tooth-contact";

/** Upper or lower arch of a surface scan. */
export type ArchJaw = "upper" | "lower";

/** One tooth found on the scan: FDI, cervical centre, arch angle and measured size. */
export type ArchSite = { tooth: number; position: [number, number, number]; theta: number; width: number; volume: number };

/** What one of the three checking stages did. */
export type StageReport = { name: string; detail: string };

/** Final verdict of the audit stage. */
export type ArchAudit = { score: number; approved: boolean; issues: Array<string> };

/** Result of the three-stage tooth identification. */
export type ArchTeeth = { labels: Uint8Array; faceTooth: Uint8Array; sites: Array<ArchSite>; missing: Array<number>; stages: Array<StageReport>; audit: ArchAudit };

const BINS = 720;
const CELL = 0.25;
const PRESENT = 0.25;
const LOW_VOLUME = 0.5;
// Vizinhos anteriores mais afastados que isto, em larguras de coroa, deixaram um dente sem separar entre eles.
const ANTERIOR_GAP = 1.45;
// O mesmo limite para vizinhos posteriores: além dele sobra superfície sem dono entre as duas coroas.
const POSTERIOR_GAP = 1.45;
const POSTERIOR_GAP_COST = 10;
// Um dente anterior não contém ameia: entalhe incisal fundo no miolo da coroa é a divisa de outro dente.
const INNER_MARGIN = 2.5;
const INNER_NOTCH = 0.3;
const INNER_COST = 6;
// Distância (mm) entre a borda vestibular medida e o grosso da coroa a partir da qual a borda é tecido solto.
const BUCCAL_STRAY = 2.5;
const BUCCAL_SLACK = 0.5;

// Espessura vestíbulo-lingual típica da coroa (mm) por posição FDI 1 a 8.
const BUCCOLINGUAL_UPPER = [0, 7, 6.2, 8, 9, 9, 11, 11, 10];
const BUCCOLINGUAL_LOWER = [0, 6, 6.2, 7.5, 7.7, 8.2, 10.5, 10.3, 9.8];

/**
 * Anterior neighbours whose centres sit farther apart than their crowns allow: a crown between them was not separated.
 * @param sites - Identified tooth sites.
 * @param scale - Patient crown scale chosen by the validation stage.
 * @returns Pairs of FDI numbers with an unexplained space between them.
 */
export function anteriorGaps(sites: ReadonlyArray<ArchSite>, scale: number): Array<[number, number]> {
  const byTooth = new Map(sites.map((site): [number, ArchSite] => [site.tooth, site]));
  const gaps: Array<[number, number]> = [];
  const check = (a: number, b: number): void => {
    const first = byTooth.get(a);
    const second = byTooth.get(b);
    if (first === undefined || second === undefined) { return; }
    const distance = Math.hypot(first.position[0] - second.position[0], first.position[1] - second.position[1]);
    const expected = ((crownSize(a).width + crownSize(b).width) / 2) * scale;
    if (distance > expected * ANTERIOR_GAP) { gaps.push([a, b]); }
  };
  for (const [qa, qb] of [[1, 2], [4, 3]]) {
    if (qa === undefined || qb === undefined) { continue; }
    check(qa * 10 + 1, qb * 10 + 1);
    for (const q of [qa, qb]) {
      check(q * 10 + 1, q * 10 + 2);
      check(q * 10 + 2, q * 10 + 3);
    }
  }
  return gaps;
}

/**
 * Posterior neighbours (canine to third molar) whose centres sit farther apart than their crowns allow: surface between them has no owner.
 * @param sites - Identified tooth sites.
 * @param scale - Patient crown scale chosen by the validation stage.
 * @returns Pairs of FDI numbers with an unexplained space between them.
 */
export function posteriorGaps(sites: ReadonlyArray<ArchSite>, scale: number): Array<[number, number]> {
  const byTooth = new Map(sites.map((site): [number, ArchSite] => [site.tooth, site]));
  const gaps: Array<[number, number]> = [];
  for (const first of sites.toSorted((a, b): number => a.tooth - b.tooth)) {
    const second = byTooth.get(first.tooth + 1);
    if (first.tooth % 10 < 3 || second === undefined) { continue; }
    const distance = Math.hypot(first.position[0] - second.position[0], first.position[1] - second.position[1]);
    const expected = ((crownSize(first.tooth).width + crownSize(second.tooth).width) / 2) * scale;
    if (distance > expected * POSTERIOR_GAP) { gaps.push([first.tooth, second.tooth]); }
  }
  return gaps;
}

/**
 * Typical buccolingual crown depth.
 * @param tooth - FDI number.
 * @returns Depth in millimetres.
 */
export function buccolingual(tooth: number): number {
  const table = Math.floor(tooth / 10) <= 2 ? BUCCOLINGUAL_UPPER : BUCCOLINGUAL_LOWER;
  return table[tooth % 10] ?? 8;
}

// Vestibular edge of the radial window of width `depth` that holds the most crown faces.
function bulkBuccal(rho: ReadonlyArray<number>, depth: number): number {
  const sorted = rho.toSorted((a, b): number => a - b);
  let best = 0;
  let edge = sorted.at(-1) ?? 0;
  let lo = 0;
  for (let hi = 0; hi < sorted.length; hi++) {
    while ((sorted[hi] ?? 0) - (sorted[lo] ?? 0) > depth) { lo += 1; }
    if (hi - lo + 1 >= best) { best = hi - lo + 1; edge = sorted[hi] ?? edge; }
  }
  return edge;
}

/**
 * Vestibular reference of a crown along the arch radius. Cheek tissue caught at crown height pushes the measured edge outwards,
 * and the lingual cut would then discard the crown itself; on molars the reference follows the bulk of the crown instead.
 * @param rho - Radius of every face assigned to the tooth.
 * @param depth - Allowed buccolingual depth of the crown.
 * @param molar - Whether the tooth is a molar.
 * @returns Radius of the vestibular reference.
 */
export function crownBuccal(rho: ReadonlyArray<number>, depth: number, molar: boolean): number {
  const outer = percentile([...rho], 0.97);
  if (!molar) { return outer; }
  const bulk = bulkBuccal(rho, depth);
  return outer - bulk > BUCCAL_STRAY ? bulk : outer;
}

type Walk = { boundaries: Array<number>; density: Array<number>; snapped: Array<boolean> };
type Side = { quadrant: number; dir: 1 | -1; walk: Walk };

function quadrants(jaw: ArchJaw): [number, number] {
  return jaw === "upper" ? [1, 2] : [4, 3];
}

function median(values: Array<number>): number {
  if (values.length === 0) { return 0; }
  const sorted = values.toSorted((a, b): number => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function percentile(values: Array<number>, p: number): number {
  if (values.length === 0) { return 0; }
  const sorted = values.toSorted((a, b): number => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))] ?? 0;
}

/** Arc-length coordinate of every crown face, measured along the arch from its distal end. */
type ArchLine = { faceS: Float64Array; crown: Uint8Array; density: Float64Array; notch: Float64Array; midline: number; end: number };

function archLine(centroids: Float32Array, labels: Uint8Array, center: [number, number], jaw: ArchJaw): ArchLine | null {
  const count = labels.length;
  const crown = new Uint8Array(count);
  const theta = new Float64Array(count);
  const bins = new Uint32Array(BINS);
  const radius = new Float64Array(BINS);
  let crownFaces = 0;
  for (let f = 0; f < count; f++) {
    if (labels[f] === GINGIVA) { continue; }
    const x = (centroids[f * 3] ?? 0) - center[0];
    const y = (centroids[f * 3 + 1] ?? 0) - center[1];
    const t = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2);
    const b = Math.min(BINS - 1, Math.floor((t / (Math.PI * 2)) * BINS));
    crown[f] = 1;
    theta[f] = t;
    bins[b] = (bins[b] ?? 0) + 1;
    radius[b] = (radius[b] ?? 0) + Math.hypot(x, y);
    crownFaces += 1;
  }
  if (crownFaces < 50) { return null; }
  // A abertura da arcada (atrás dos molares) é o maior trecho angular sem coroa.
  const floor = Math.max(1, crownFaces / BINS / 20);
  let bestStart = 0;
  let bestLength = 0;
  let runStart = -1;
  for (let i = 0; i < BINS * 2; i++) {
    const empty = (bins[i % BINS] ?? 0) <= floor;
    if (empty && runStart < 0) { runStart = i; }
    if ((!empty || i === BINS * 2 - 1) && runStart >= 0) {
      const length = i - runStart;
      if (length > bestLength && length < BINS) { bestLength = length; bestStart = runStart; }
      runStart = -1;
    }
  }
  const first = (bestStart + bestLength) % BINS;
  const anterior = (bestStart + bestLength / 2 + BINS / 2) % BINS;
  const meanRadius = new Float64Array(BINS);
  let global = 0;
  let globalCount = 0;
  for (let b = 0; b < BINS; b++) { if ((bins[b] ?? 0) > 0) { global += radius[b] ?? 0; globalCount += bins[b] ?? 0; } }
  global /= Math.max(globalCount, 1);
  for (let b = 0; b < BINS; b++) { meanRadius[b] = (bins[b] ?? 0) > floor ? (radius[b] ?? 0) / (bins[b] ?? 1) : global; }
  const step = (Math.PI * 2) / BINS;
  const cumulative = new Float64Array(BINS + 1);
  const order = new Int32Array(BINS);
  for (let k = 0; k < BINS; k++) {
    const b = (first + k) % BINS;
    order[b] = k;
    cumulative[k + 1] = (cumulative[k] ?? 0) + (meanRadius[b] ?? global) * step;
  }
  const faceS = new Float64Array(count);
  let end = 0;
  for (let f = 0; f < count; f++) {
    if (crown[f] !== 1) { continue; }
    const t = theta[f] ?? 0;
    const exact = (t / step - first + BINS) % BINS;
    const k = Math.floor(exact);
    const s = (cumulative[k] ?? 0) + ((cumulative[k + 1] ?? 0) - (cumulative[k] ?? 0)) * (exact - k);
    faceS[f] = s;
    end = Math.max(end, s);
  }
  const cells = Math.ceil(end / CELL) + 2;
  const raw = new Float64Array(cells);
  for (let f = 0; f < count; f++) {
    if (crown[f] !== 1) { continue; }
    const c = Math.floor((faceS[f] ?? 0) / CELL);
    raw[c] = (raw[c] ?? 0) + 1;
  }
  const density = new Float64Array(cells);
  for (let c = 0; c < cells; c++) {
    let sum = 0;
    for (let d = -3; d <= 3; d++) { sum += raw[Math.max(0, Math.min(cells - 1, c + d))] ?? 0; }
    density[c] = sum / 7;
  }
  // Perfil oclusal: as ameias entre dentes são entalhes (mínimos) na altura da coroa.
  const top = new Float64Array(cells).fill(Number.NEGATIVE_INFINITY);
  for (let f = 0; f < count; f++) {
    if (crown[f] !== 1) { continue; }
    const c = Math.floor((faceS[f] ?? 0) / CELL);
    const e = jaw === "upper" ? -(centroids[f * 3 + 2] ?? 0) : (centroids[f * 3 + 2] ?? 0);
    if (e > (top[c] ?? Number.NEGATIVE_INFINITY)) { top[c] = e; }
  }
  let lowest = Number.POSITIVE_INFINITY;
  for (const v of top) { if (Number.isFinite(v)) { lowest = Math.min(lowest, v); } }
  for (let c = 0; c < cells; c++) { if (!Number.isFinite(top[c] ?? Number.NaN)) { top[c] = lowest; } }
  const height = new Float64Array(cells);
  for (let c = 0; c < cells; c++) {
    const w = [top[Math.max(0, c - 1)] ?? 0, top[c] ?? 0, top[Math.min(cells - 1, c + 1)] ?? 0].toSorted((a, b): number => a - b);
    height[c] = w[1] ?? 0;
  }
  const notch = new Float64Array(cells);
  const reach = Math.round(4 / CELL);
  for (let c = 0; c < cells; c++) {
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    let sum = 0;
    for (let d = -2; d <= 2; d++) { sum += height[Math.max(0, Math.min(cells - 1, c + d))] ?? 0; }
    for (let d = -reach; d <= reach; d++) {
      const v = height[Math.max(0, Math.min(cells - 1, c + d))] ?? 0;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    notch[c] = Math.max(0, Math.min(1, (sum / 5 - lo) / (hi - lo + 0.3)));
  }
  const ak = order[Math.floor(anterior)] ?? 0;
  return { faceS, crown, density, notch, midline: cumulative[ak] ?? end / 2, end };
}

function densityAt(line: ArchLine, s: number): number {
  return line.density[Math.max(0, Math.min(line.density.length - 1, Math.floor(s / CELL)))] ?? 0;
}

function meanDensity(line: ArchLine, a: number, b: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  let sum = 0;
  let n = 0;
  for (let s = lo; s < hi; s += CELL) { sum += densityAt(line, s); n += 1; }
  return n === 0 ? 0 : sum / n;
}

// As faces proximais (mesial e distal) ficam alinhadas ao raio: a densidade angular faz pico no limite entre dentes.
function wallCost(line: ArchLine, s: number, ref: number): number {
  const notch = line.notch[Math.max(0, Math.min(line.notch.length - 1, Math.floor(s / CELL)))] ?? 1;
  return 1.4 * notch + 0.4 * Math.max(0, 1.5 - densityAt(line, s) / Math.max(ref, 1e-6));
}

function walkSide(line: ArchLine, dir: 1 | -1, jaw: ArchJaw, scale: number, midline: number, reference: number): Walk & { cost: number } {
  // Programação dinâmica: cada limite cai num vale de densidade e cada largura fica perto da típica.
  const base = jaw === "upper" ? 10 : 40;
  const limit = dir === 1 ? line.end + 2 : -2;
  const span = Math.abs(limit - midline);
  const cells = Math.max(2, Math.ceil(span / CELL) + 1);
  const at = (c: number): number => midline + dir * c * CELL;
  const ref = Math.max(reference, 1e-6);
  const toothCells = 28;
  // Wall cost depends only on the destination cell within this walk.
  const wall = new Float64Array(cells);
  for (let c = 0; c < cells; c++) { wall[c] = wallCost(line, at(c), ref); }
  const notch = new Float64Array(cells);
  for (let c = 0; c < cells; c++) { notch[c] = line.notch[Math.max(0, Math.min(line.notch.length - 1, Math.floor(at(c) / CELL)))] ?? 1; }
  const margin = Math.round(INNER_MARGIN / CELL);
  const tail = new Float64Array(cells + 1);
  for (let c = cells - 1; c >= 0; c--) { tail[c] = (tail[c + 1] ?? 0) + densityAt(line, at(c)); }
  let prev = new Float64Array(cells).fill(Number.POSITIVE_INFINITY);
  prev[0] = 0;
  const back: Array<Int32Array> = [];
  let bestEnd = { cost: Number.POSITIVE_INFINITY, pos: 0, cell: 0 };
  for (let pos = 1; pos <= 8; pos++) {
    const w = crownSize(base + pos).width * scale;
    const lo = Math.max(1, Math.floor((w * 0.6) / CELL));
    const hi = Math.ceil((w * 1.5) / CELL);
    const penalty = new Float64Array(hi + 1);
    for (let d = lo; d <= hi; d++) {
      const rel = (d * CELL - w) / w;
      penalty[d] = 8 * rel * rel;
    }
    const next = new Float64Array(cells).fill(Number.POSITIVE_INFINITY);
    const from = new Int32Array(cells).fill(-1);
    for (let c = 0; c < cells; c++) {
      const start = prev[c] ?? Number.POSITIVE_INFINITY;
      if (!Number.isFinite(start)) { continue; }
      let inner = 1;
      for (let d = 2 * margin; d < lo; d++) { inner = Math.min(inner, notch[c + d - margin] ?? 1); }
      for (let d = lo; d <= hi && c + d < cells; d++) {
        if (pos <= 3 && d >= 2 * margin) { inner = Math.min(inner, notch[c + d - margin] ?? 1); }
        const swallowed = pos <= 3 ? (INNER_COST * Math.max(0, INNER_NOTCH - inner)) / INNER_NOTCH : 0;
        const cost = start + (penalty[d] ?? 0) + (wall[c + d] ?? 0) + swallowed;
        if (cost < (next[c + d] ?? Number.POSITIVE_INFINITY)) { next[c + d] = cost; from[c + d] = c; }
      }
    }
    back.push(from);
    if (pos >= 5) {
      for (let c = 0; c < cells; c++) {
        const v = next[c] ?? Number.POSITIVE_INFINITY;
        if (!Number.isFinite(v)) { continue; }
        const total = v + (3 * (tail[c] ?? 0)) / (ref * toothCells) + (pos === 8 ? 0.6 : 0);
        if (total < bestEnd.cost) { bestEnd = { cost: total, pos, cell: c }; }
      }
    }
    prev = next;
  }
  const cellsPath: Array<number> = [bestEnd.cell];
  for (let pos = bestEnd.pos; pos >= 1; pos--) {
    const from = back[pos - 1];
    const c = from?.[cellsPath[0] ?? 0] ?? 0;
    cellsPath.unshift(Math.max(0, c));
  }
  const boundaries = cellsPath.map((c): number => at(c));
  const density: Array<number> = [];
  const snapped: Array<boolean> = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const inside = meanDensity(line, boundaries[i] ?? 0, boundaries[i + 1] ?? 0);
    density.push(inside);
    snapped.push(densityAt(line, boundaries[i + 1] ?? 0) < inside * 0.6);
  }
  return { boundaries, density, snapped, cost: bestEnd.cost };
}

function presentTeeth(sides: Array<Side>): Map<number, { side: Side; index: number }> {
  const reference = median(sides.flatMap((s): Array<number> => s.walk.density.slice(0, 7)).filter((d): boolean => d > 0));
  const out = new Map<number, { side: Side; index: number }>();
  for (const side of sides) {
    side.walk.density.forEach((d, index): void => {
      const pos = index + 1;
      const threshold = pos === 8 ? reference * 0.45 : reference * PRESENT;
      if (d >= threshold && reference > 0) { out.set(side.quadrant * 10 + pos, { side, index }); }
    });
  }
  return out;
}

type ToothInterval = { tooth: number; lo: number; hi: number };
type ContactRefinement = { protectedFaces: Uint8Array; accepted: number; reassigned: number };

// Estimate one border per adjacent pair. Never fit across a missing site or move
// faces to gingiva. The narrow search strips of successive pairs cannot overlap.
function refineContacts(
  intervals: ReadonlyMap<number, ToothInterval>,
  faces: Map<number, Array<number>>,
  line: ArchLine,
  centroids: Float32Array,
  center: [number, number],
  jaw: ArchJaw,
  faceTooth: Uint8Array,
): ContactRefinement {
  const protectedFaces = new Uint8Array(faceTooth.length);
  const ordered = jawLabels(jaw).slice(1);
  const height = (f: number): number => (jaw === "upper" ? -1 : 1) * (centroids[3 * f + 2] ?? 0);
  let accepted = 0; let reassigned = 0;
  for (let i = 1; i < ordered.length; i++) {
    const left = intervals.get(ordered[i - 1] ?? 0); const right = intervals.get(ordered[i] ?? 0);
    if (left === undefined || right === undefined || Math.abs(left.hi - right.lo) > 1e-6) { continue; }
    const a = faces.get(left.tooth); const b = faces.get(right.tooth);
    if (a === undefined || b === undefined) { continue; }
    const limit = Math.min(1, 0.2 * (left.hi - left.lo), 0.2 * (right.hi - right.lo));
    const boundary = left.hi;
    const strip: Array<ContactObservation> = [];
    for (const list of [a, b]) {
      for (const f of list) {
        const s = (line.faceS[f] ?? 0) - boundary;
        if (Math.abs(s) > limit + 1.3) { continue; }
        const radius = Math.hypot((centroids[3 * f] ?? 0) - center[0], (centroids[3 * f + 1] ?? 0) - center[1]);
        strip.push({ s, h: height(f), radius });
      }
    }
    const border = contactBoundary(strip, limit);
    if (border === null) { continue; }
    const measured: Array<number> = [];
    const move = (list: ReadonlyArray<number>, direction: -1 | 1): Array<number> => list.filter((f): boolean => {
      const delta = (line.faceS[f] ?? 0) - boundary;
      if (Math.abs(delta) > limit + 0.3) { return false; }
      const target = border(height(f));
      if (target === null) { return false; }
      measured.push(f);
      return direction === -1 ? delta >= target : delta < target;
    });
    const toRight = move(a, -1); const toLeft = move(b, 1);
    if (toRight.length > a.length * 0.25 || toLeft.length > b.length * 0.25) { continue; }
    for (const f of measured) { protectedFaces[f] = 1; }
    for (const f of toRight) { faceTooth[f] = right.tooth; }
    for (const f of toLeft) { faceTooth[f] = left.tooth; }
    reassigned += toLeft.length + toRight.length;
    accepted++;
  }
  if (reassigned > 0) {
    for (const list of faces.values()) { list.length = 0; }
    faceTooth.forEach((owner, f): void => { faces.get(owner)?.push(f); });
  }
  return { protectedFaces, accepted, reassigned };
}

/**
 * Identifies every tooth on a segmented arch scan in three stages: a proposal from the gaps
 * between crowns, a validation that rescales tooth widths to the measured arch and corrects the
 * boundaries, and an audit that scores the result.
 * @param centroids - xyz per triangle, in scan millimetres.
 * @param labels - Gingiva or crown per triangle.
 * @param jaw - Upper or lower scan.
 * @param center - Arch centre in the occlusal plane.
 * @param reviewed - Optional tissue markings in triangle order for this scan.
 * @returns FDI per triangle, tooth sites, missing teeth and the stage reports.
 */
export function identifyTeeth(centroids: Float32Array, labels: Uint8Array, jaw: ArchJaw, center: [number, number], reviewed?: Uint8Array): ArchTeeth {
  const faceTooth = new Uint8Array(labels.length);
  const line = archLine(centroids, labels, center, jaw);
  if (line === null) {
    if (reviewed !== undefined) { applyReviewedFaces(labels, faceTooth, reviewed, jaw); }
    return { labels, faceTooth, sites: [], missing: [], stages: [{ name: "Proposta", detail: "Sem coroas suficientes" }], audit: { score: 0, approved: false, issues: ["Escaneamento sem dentes reconhecíveis"] } };
  }
  const [qa, qb] = quadrants(jaw);
  const reference = median(Array.from(line.density).filter((d): boolean => d > 0)) * 1.1;
  const run = (scale: number): { sides: Array<Side>; cost: number } => {
    let best: { sides: Array<Side>; cost: number } | null = null;
    for (let m = line.midline - 4; m <= line.midline + 4; m += CELL) {
      const a = walkSide(line, -1, jaw, scale, m, reference);
      const b = walkSide(line, 1, jaw, scale, m, reference);
      const cost = a.cost + b.cost + wallCost(line, m, reference);
      if (best === null || cost < best.cost) { best = { sides: [{ quadrant: qa, dir: -1, walk: a }, { quadrant: qb, dir: 1, walk: b }], cost }; }
    }
    return best ?? { sides: [], cost: Number.POSITIVE_INFINITY };
  };
  let chosen = run(1);
  const first = chosen.sides;
  const firstPresent = presentTeeth(first);
  let scale = 1;
  for (const k of [0.86, 0.92, 0.97, 1.03, 1.08, 1.14]) {
    const trial = run(k);
    if (trial.cost < chosen.cost) { chosen = trial; scale = k; }
  }
  const sides = chosen.sides;
  const present = presentTeeth(sides);
  let moved = 0;
  for (const side of sides) {
    const before = first.find((s): boolean => s.quadrant === side.quadrant)?.walk.boundaries ?? [];
    moved += side.walk.boundaries.filter((b, i): boolean => Math.abs(b - (before[i] ?? b)) > 0.5).length;
  }

  const faces = new Map<number, Array<number>>();
  let crownTotal = 0;
  let unassigned = 0;
  for (let f = 0; f < labels.length; f++) {
    if (line.crown[f] !== 1) { continue; }
    crownTotal += 1;
    const s = line.faceS[f] ?? 0;
    const side = s < (sides[0]?.walk.boundaries[0] ?? line.midline) ? sides[0] : sides[1];
    let tooth = 0;
    if (side !== undefined) {
      const bs = side.walk.boundaries;
      for (let i = 0; i < bs.length - 1; i++) {
        const lo = Math.min(bs[i] ?? 0, bs[i + 1] ?? 0);
        const hi = Math.max(bs[i] ?? 0, bs[i + 1] ?? 0);
        if (s >= lo && s < hi) { tooth = side.quadrant * 10 + i + 1; break; }
      }
    }
    if (tooth === 0 || !present.has(tooth)) { unassigned += 1; continue; }
    faceTooth[f] = tooth;
    const list = faces.get(tooth) ?? [];
    list.push(f);
    faces.set(tooth, list);
  }

  // Palato e mucosa lingual entram no recorte angular: corta tudo além da espessura da coroa.
  const refined = Uint8Array.from(labels);
  for (const [tooth, list] of faces) {
    const rho = list.map((f): number => Math.hypot((centroids[f * 3] ?? 0) - center[0], (centroids[f * 3 + 1] ?? 0) - center[1]));
    const depth = buccolingual(tooth) * 1.12;
    const outer = percentile(rho, 0.97);
    const buccal = crownBuccal(rho, depth, tooth % 10 >= 6);
    const inner = buccal - depth;
    // Só corta por fora quando a referência foi trazida para a coroa: o que sobra além dela é tecido mole.
    const limit = buccal < outer ? buccal + BUCCAL_SLACK : Number.POSITIVE_INFINITY;
    const inside = (r: number): boolean => r >= inner && r <= limit;
    const kept = list.filter((_, i): boolean => inside(rho[i] ?? 0));
    for (let i = 0; i < list.length; i++) {
      if (!inside(rho[i] ?? 0)) { const f = list[i] ?? 0; faceTooth[f] = 0; refined[f] = GINGIVA; }
    }
    faces.set(tooth, kept);
  }
  const intervals = new Map<number, ToothInterval>();
  for (const [tooth, entry] of present) {
    const bs = entry.side.walk.boundaries;
    const start = bs[entry.index] ?? 0; const end = bs[entry.index + 1] ?? 0;
    intervals.set(tooth, { tooth, lo: Math.min(start, end), hi: Math.max(start, end) });
  }
  const contacts = refineContacts(intervals, faces, line, centroids, center, jaw, faceTooth);
  const elevation = (f: number): number => (jaw === "upper" ? -1 : 1) * (centroids[f * 3 + 2] ?? 0);
  const measure = (tooth: number, list: ReadonlyArray<number>): ArchSite => {
    let x = 0; let y = 0;
    const zs: Array<number> = [];
    for (const f of list) {
      x += centroids[f * 3] ?? 0; y += centroids[f * 3 + 1] ?? 0; zs.push(centroids[f * 3 + 2] ?? 0);
    }
    x /= list.length; y /= list.length;
    const range = intervals.get(tooth);
    return {
      tooth,
      position: [x, y, percentile(zs, jaw === "upper" ? 0.92 : 0.08)],
      theta: Math.atan2(y - center[1], x - center[0]),
      width: range === undefined ? 0 : range.hi - range.lo,
      volume: 0,
    };
  };
  const sites: Array<ArchSite> = [];
  // Nos anteriores, um rebaixo incisal profundo fecha o contato sem impor largura ao paciente.
  type LocalContact = { face: number; x: number; z: number };
  let contactCuts = 0;
  let widthCuts = 0;
  for (const [tooth, list] of [...faces].toSorted((a, b): number => a[0] - b[0])) {
    if (list.length === 0) { faces.delete(tooth); continue; }
    const site = measure(tooth, list);
    const local = list.map((face): LocalContact => {
      const dx = (centroids[face * 3] ?? 0) - site.position[0];
      const dy = (centroids[face * 3 + 1] ?? 0) - site.position[1];
      const dz = (centroids[face * 3 + 2] ?? 0) - site.position[2];
      const sine = Math.sin(site.theta);
      const cosine = Math.cos(site.theta);
      return {
        face,
        x: jaw === "upper" ? -dx * sine + dy * cosine : dx * sine - dy * cosine,
        z: jaw === "upper" ? -dz : dz,
      };
    });
    const cut = anteriorContactCut(local, site.tooth);
    let rejected = cut === null ? [] : local.filter((point): boolean => !keepAnteriorSide(point.x, cut, site.tooth));
    if (cut === null && site.width > 0) {
      const xs = local.map((point): number => point.x);
      const measuredSpan = Math.max(...xs) - Math.min(...xs);
      if (measuredSpan > site.width * 1.12) {
        const half = site.width / 2;
        const outside = local.filter((point): boolean => Math.abs(point.x) > half);
        if (outside.length <= local.length * 0.45) { rejected = outside; }
      }
    }
    const toRemove = rejected.filter((p): boolean => contacts.protectedFaces[p.face] !== 1);
    if (toRemove.length === 0) { sites.push(site); continue; }
    for (const point of toRemove) { faceTooth[point.face] = 0; }
    const retained = list.filter((f): boolean => faceTooth[f] === tooth);
    faces.set(tooth, retained);
    sites.push(measure(tooth, retained));
    unassigned += toRemove.length;
    if (cut === null) { widthCuts += 1; } else { contactCuts += 1; }
  }
  if (reviewed !== undefined) {
    applyReviewedFaces(refined, faceTooth, reviewed, jaw);
    sites.length = 0;
    faces.clear();
    for (let f = 0; f < faceTooth.length; f++) {
      const id = faceTooth[f] ?? 0;
      if (id === 0) { continue; }
      const group = faces.get(id);
      if (group === undefined) { faces.set(id, [f]); } else { group.push(f); }
    }
    for (const [id, group] of faces) { sites.push(measure(id, group)); }
  }
  // Sítio, direção e volume devem refletir a mesma distribuição final de faces.
  const ratios = sites.map((site): number => {
    const heights = (faces.get(site.tooth) ?? []).map((f): number => elevation(f));
    return (percentile(heights, 0.97) - percentile(heights, 0.03)) / crownSize(site.tooth).height;
  });
  const volumeRef = median(ratios);
  sites.forEach((site, i): void => { site.volume = volumeRef === 0 ? 0 : (ratios[i] ?? 0) / volumeRef; });

  const expected = [qa, qb].flatMap((q): Array<number> => [1, 2, 3, 4, 5, 6, 7].map((p): number => q * 10 + p));
  const missing = expected.filter((t): boolean => !faces.has(t));

  const issues: Array<string> = [];
  const countA = sites.filter((s): boolean => Math.floor(s.tooth / 10) === qa).length;
  const countB = sites.filter((s): boolean => Math.floor(s.tooth / 10) === qb).length;
  if (missing.length > 0) { issues.push(`Ausentes · ${missing.join(" · ")}`); }
  const low = sites.flatMap((s): Array<number> => (s.volume < LOW_VOLUME ? [s.tooth] : []));
  if (low.length > 0) { issues.push(`Volume reduzido · ${low.join(" · ")}`); }
  const odd = sites.flatMap((s): Array<number> => (Math.abs(s.width / (crownSize(s.tooth).width * scale) - 1) > 0.35 ? [s.tooth] : []));
  if (odd.length > 0) { issues.push(`Largura fora do padrão · ${odd.join(" · ")}`); }
  const gaps = anteriorGaps(sites, scale);
  if (gaps.length > 0) { issues.push(`Dente sem separar entre vizinhos · numeração a rever · ${gaps.map((pair): string => pair.join("/")).join(" · ")}`); }
  const spaces = posteriorGaps(sites, scale);
  if (spaces.length > 0) { issues.push(`Espaço sem dono entre vizinhos posteriores · a rever · ${spaces.map((pair): string => pair.join("/")).join(" · ")}`); }
  const loose = crownTotal === 0 ? 0 : unassigned / crownTotal;
  if (loose > 0.08) { issues.push(`Superfície sem dono · ${String(Math.round(loose * 100))}%`); }
  const score = Math.max(0, Math.round(100 - missing.length * 2 - low.length * 3 - odd.length * 6 - Math.max(0, loose - 0.03) * 200 - Math.abs(countA - countB) * 2 - gaps.length * 25 - spaces.length * POSTERIOR_GAP_COST));
  const approved = score >= 70 && loose <= 0.12 && gaps.length === 0 && spaces.length === 0;
  return {
    labels: refined,
    faceTooth,
    sites,
    missing,
    stages: [
      { name: "Proposta", detail: `${String(firstPresent.size)} dentes pelos vãos entre coroas` },
      { name: "Validação", detail: `Escala ${scale.toFixed(2)} · ${String(moved)} limites corrigidos · ${String(contactCuts)} contatos · ${String(widthCuts)} larguras · ${contacts.accepted} curvas · ${contacts.reassigned} faces redistribuídas` },
      { name: "Auditoria", detail: `${String(sites.length)} dentes · nota ${String(score)}` },
    ],
    audit: { score, approved, issues },
  };
}
