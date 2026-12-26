// Sinais visuais na ponta do canino, medidos na superfície do escaneamento e comparados com o canino espelhado.
// São medidas de forma, não diagnóstico: quem conclui desgaste é o dentista.
import type { ToothPose } from "./tooth-landmarks";

type Point = [number, number, number];

/** Measured shape of a canine tip: flat edge length, tip area, how far the tip stands out, crown height and the points of the flat area. */
export type CanineTip = { flat: number; area: number; drop: number; height: number; facet: Array<Point> };

/** Visual finding on one canine: its tip shape, the mirrored tooth it was compared with and the differences found. */
export type WearSign = { tip: CanineTip; mirror: number | null; notes: Array<string>; flatter: boolean };

type Local = { m: number; b: number; h: number; source: Point };

const FACET_BAND = 0.3;
const AREA_BAND = 0.5;
const CELL = 0.2;
const FACET_POINTS = 16;
// Diferenças mínimas entre os dois lados para virar achado. Medidas num único escaneamento real; rever a cada paciente novo.
const FLAT_DIFF = 0.8;
const AREA_RATIO = 0.2;
const DROP_DIFF = 0.2;
const HEIGHT_DIFF = 0.8;

function quantile(sorted: ReadonlyArray<number>, fraction: number): number {
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(fraction * (sorted.length - 1))))] ?? 0;
}

/**
 * The canine on the other side of the same arch.
 * @param tooth - FDI number.
 * @returns Mirrored FDI number.
 */
export function mirrorTooth(tooth: number): number {
  const quadrant = Math.floor(tooth / 10);
  return (quadrant % 2 === 1 ? quadrant + 1 : quadrant - 1) * 10 + (tooth % 10);
}

/**
 * Measures the tip of one scanned crown.
 * @param points - Crown vertices in scan millimetres.
 * @param pose - Crown centre, arch angle and occlusal direction.
 * @param drop - How far the tip stands above the shoulders, from the landmark map.
 * @param height - Crown height from the landmark map.
 * @returns Tip shape, or null when the crown is too sparse.
 */
export function measureTip(points: ReadonlyArray<Point>, pose: ToothPose, drop: number, height: number): CanineTip | null {
  if (points.length < 30) { return null; }
  const c = Math.cos(pose.theta);
  const s = Math.sin(pose.theta);
  const locals = points.map((p): Local => {
    const dx = p[0] - pose.origin[0];
    const dy = p[1] - pose.origin[1];
    return { m: -s * dx + c * dy, b: c * dx + s * dy, h: pose.occlusal * p[2], source: p };
  });
  const top = quantile(locals.map((p): number => p.h).toSorted((a, b): number => a - b), 0.999);
  const slab = locals.filter((p): boolean => p.h >= top - FACET_BAND).toSorted((a, b): number => a.m - b.m);
  if (slab.length < 3) { return null; }
  const along = slab.map((p): number => p.m);
  const cells = new Set<string>();
  for (const p of locals) {
    if (p.h >= top - AREA_BAND) { cells.add(String(Math.floor(p.m / CELL)) + "/" + String(Math.floor(p.b / CELL))); }
  }
  const stride = Math.max(1, Math.floor(slab.length / FACET_POINTS));
  return {
    flat: quantile(along, 0.97) - quantile(along, 0.03),
    area: cells.size * CELL * CELL,
    drop,
    height,
    facet: slab.filter((_, i): boolean => i % stride === 0).slice(0, FACET_POINTS).map((p): Point => p.source),
  };
}

function mm(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

/**
 * Compares a canine tip with the mirrored canine and words the differences as visual findings.
 * @param tip - Tip of the tooth being described.
 * @param other - Tip of the mirrored tooth, or null when it was not found.
 * @param mirror - FDI number of the mirrored tooth.
 * @returns The finding for this tooth; `flatter` marks the side whose tip is flatter.
 */
export function wearSign(tip: CanineTip, other: CanineTip | null, mirror: number): WearSign {
  if (other === null) { return { tip, mirror: null, notes: ["Sem o canino espelhado para comparar"], flatter: false }; }
  const notes: Array<string> = [];
  const side = String(mirror);
  let score = 0;
  const compare = (own: number, theirs: number, limit: number, more: string, less: string, unit: string, flatWhenMore: boolean): void => {
    if (Math.abs(own - theirs) < limit) { return; }
    notes.push((own > theirs ? more : less) + " que no " + side + " · " + mm(own) + " contra " + mm(theirs) + " " + unit);
    score += (own > theirs) === flatWhenMore ? 1 : -1;
  };
  compare(tip.flat, other.flat, FLAT_DIFF, "Aresta plana da ponta mais longa", "Aresta plana da ponta mais curta", "mm", true);
  compare(tip.area, other.area, Math.min(tip.area, other.area) * AREA_RATIO, "Área da ponta maior", "Área da ponta menor", "mm²", true);
  compare(tip.drop, other.drop, DROP_DIFF, "Ponta mais saliente", "Ponta menos saliente", "mm", false);
  compare(tip.height, other.height, HEIGHT_DIFF, "Coroa mais alta", "Coroa mais curta", "mm (da gengiva à ponta)", false);
  if (notes.length === 0) { notes.push("Ponta semelhante à do " + side); }
  return { tip, mirror, notes, flatter: score > 0 };
}
