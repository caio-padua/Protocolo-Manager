import { crownSize, implantTypes } from "@/motor-dresteves/lib/implants";
import type { PlacedImplant } from "@/motor-dresteves/lib/implants";
import { Quaternion, Vector3 } from "three";
import { robustExtent } from "@/motor-dresteves/lib/tooth-fill";

export type ImplantJaw = "upper" | "lower";

/**
 * @param tooth - FDI tooth number.
 * @returns The jaw that owns the implant; placing one never changes the opposite jaw.
 */
export function implantJaw(tooth: number): ImplantJaw {
  return Math.floor(tooth / 10) <= 2 ? "upper" : "lower";
}

/**
 * A crowned implant keeps the original crown visible. Without a crown, the original tooth is
 * treated as extracted. No coordinates or tooth geometry are changed by this state transition.
 * @param extracted - Teeth currently hidden from the arch.
 * @param tooth - FDI tooth receiving the implant.
 * @param crown - Whether the original crown remains visible.
 * @returns Updated extraction state without changing any tooth coordinates.
 */
export function extractionAfterImplant(extracted: ReadonlyArray<number>, tooth: number, crown: boolean): Array<number> {
  const without = extracted.filter((id) => id !== tooth);
  if (crown) { return without; }
  return without.includes(tooth) ? without : [...without, tooth].toSorted((a, b) => a - b);
}

/**
 * @param implants - Implants placed in either jaw.
 * @param jaw - Jaw being rendered.
 * @param manual - Whether the dentist explicitly selected Raízes.
 * @returns Transparency only for the affected jaw, unless Raízes was requested.
 */
export function implantXray(implants: Readonly<Record<number, PlacedImplant>>, jaw: ImplantJaw, manual: boolean): boolean {
  if (manual) { return true; }
  return Object.keys(implants).some((key) => implantJaw(Number(key)) === jaw);
}

/**
 * Closed crowns hide their internal connection; open crowns use a fixed translucent value.
 * @param open - Whether Coroa vazada is selected.
 * @returns One for closed crowns or 0.24 for open crowns.
 */
export function implantCrownOpacity(open: boolean): number {
  return open ? 0.24 : 1;
}

/**
 * Placing an implant never makes the gingiva transparent automatically; only Raízes does that.
 * @param manual - Whether the dentist explicitly selected Raízes.
 * @returns Whether gingival tissue is transparent.
 */
export function implantGingivaXray(manual: boolean): boolean {
  return manual;
}

export type ImplantConnection = {
  fixtureBottom: number;
  fixtureTop: number;
  abutmentBottom: number;
  abutmentTop: number;
  crownHeight: number;
};

/**
 * Millimetres relative to the cervical platform. The fixture goes into the bone (-Y); the short
 * connection enters the unchanged crown (+Y) and always ends below its incisal/occlusal surface.
 * @param tooth - FDI tooth number.
 * @param typeId - Chosen implant type.
 * @returns Fixture and connection limits relative to the cervical platform.
 */
export function implantConnection(tooth: number, typeId: string): ImplantConnection | null {
  const type = implantTypes.find((candidate) => candidate.id === typeId);
  if (type === undefined) { return null; }
  const crownHeight = crownSize(tooth).height;
  return {
    fixtureBottom: -type.length,
    fixtureTop: 0,
    abutmentBottom: 0,
    abutmentTop: Math.min(2.2, crownHeight * 0.24),
    crownHeight,
  };
}

/**
 * @param tooth - FDI tooth number.
 * @returns Tilt direction for angled fixtures: patient's right quadrants (1, 4) tilt to -1.
 */
export function implantSide(tooth: number): number {
  const quadrant = Math.floor(tooth / 10);
  return quadrant === 1 || quadrant === 4 ? -1 : 1;
}

export type Point3 = readonly [number, number, number];
export type CrownEmergenceOutline = { center: Point3; radii: readonly [number, number] };

export type CervicalSeat = {
  /** Centre of the curved cemento-enamel junction (CEJ), in model units. */
  center: Point3;
  /** Unit long axis through the crown, pointing from the CEJ to the occlusal/incisal surface. */
  axis: Point3;
  /** Median CEJ radius around the axis, in model units. */
  radius: number;
};

/** Bone-level platform depth below the CEJ: biologic width keeps the crown margin at the gingiva. */
export const PLATFORM_BELOW_CEJ_MM = 2;

export type AnatomicalImplantSeat = {
  /** Bone-level platform in the crown's coordinate system. */
  platform: Point3;
  /** Unit axis from the CEJ towards the crown. */
  axis: Point3;
  /** Emergence radius in millimetres, matched to the crown's cervical outline. */
  emergenceRadiusMm: number;
  /** Half-width and half-depth in the implant's local X/Z plane. */
  emergenceRadiiMm: readonly [number, number];
};

/**
 * Seats an implant from a reviewed cervical frame. Used directly when a surface scan has been
 * reconstructed, because an open STL shell does not contain a complete enamel CEJ to sample.
 * @param center - Cervical centre in the destination coordinate system.
 * @param direction - Unit or non-unit axis from the gingiva towards the crown.
 * @param cervicalRadius - Reviewed cervical radius in the same units as the centre.
 * @param unitsPerMm - Coordinate units per millimetre; STL scans normally use 1.
 * @returns Platform, axis and emergence size, or null for invalid dimensions.
 */
export function implantSeatFromCervical(center: Point3, direction: Point3, cervicalRadius: number, unitsPerMm = 1): AnatomicalImplantSeat | null {
  const valid = [...center, ...direction, cervicalRadius, unitsPerMm].every((value) => Number.isFinite(value));
  if (!valid || cervicalRadius <= 0 || unitsPerMm <= 0 || Math.hypot(...direction) < 1e-9) { return null; }
  const axis = unit(direction);
  return {
    platform: [
      center[0] - axis[0] * PLATFORM_BELOW_CEJ_MM * unitsPerMm,
      center[1] - axis[1] * PLATFORM_BELOW_CEJ_MM * unitsPerMm,
      center[2] - axis[2] * PLATFORM_BELOW_CEJ_MM * unitsPerMm,
    ],
    axis,
    emergenceRadiusMm: (cervicalRadius / unitsPerMm) * 0.94,
    emergenceRadiiMm: [(cervicalRadius / unitsPerMm) * 0.94, (cervicalRadius / unitsPerMm) * 0.94],
  };
}

/**
 * Seats a complete atlas crown by its own cervical rim, in the same coordinate system as the input.
 * @param positions - Crown xyz triples; original coordinates remain unchanged.
 * @param guess - Approximate axis from the gingiva towards the biting surface.
 * @param unitsPerMm - Coordinate units per millimetre; STL scans normally use 1.
 * @returns Platform, axis and emergence size, or null for an insufficient crown.
 */
export function implantSeatFromCrown(positions: ArrayLike<number>, guess: Point3, unitsPerMm = 1): AnatomicalImplantSeat | null {
  if (positions.length < 36 || positions.length % 3 !== 0 || !Number.isFinite(unitsPerMm) || unitsPerMm <= 0) { return null; }
  const points: Array<Point3> = [];
  const vertexCount = positions.length / 3;
  const step = Math.max(1, Math.floor(vertexCount / 4000));
  for (let vertex = 0; vertex < vertexCount; vertex += step) {
    const offset = vertex * 3;
    const point: Point3 = [positions[offset] ?? 0, positions[offset + 1] ?? 0, positions[offset + 2] ?? 0];
    if (point.every((value) => Number.isFinite(value))) { points.push(point); }
  }
  const seat = cervicalSeat(points, guess);
  if (seat === null) { return null; }
  const result = implantSeatFromCervical(seat.center, seat.axis, seat.radius, unitsPerMm);
  if (result === null) { return null; }
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...seat.axis)).invert();
  const local: Array<number> = [];
  for (const point of cervicalRim(points, mean(points), seat.axis)) {
    const p = new Vector3(...point).sub(new Vector3(...seat.center)).applyQuaternion(turn);
    local.push(p.x / unitsPerMm, p.z / unitsPerMm, 0);
  }
  return { ...result, emergenceRadiiMm: crownEmergenceRadii(local, 0) };
}

/**
 * Uses robust cervical-band extents, not a circular average of crown width and depth.
 * @param positions - Crown triples with X mesiodistal, Y buccal and Z towards the crown.
 * @param height - Crown height above normalized cervical zero, in millimetres.
 * @returns Cervical half-width and half-depth, with a small inset into the crown.
 */
export function crownEmergenceRadii(positions: ArrayLike<number>, height: number): readonly [number, number] {
  return crownEmergenceOutline(positions, height).radii;
}

/**
 * Keeps the emergence centred on the same cervical band that supplies its two radii.
 * @param positions - Normalized crown positions in the tooth frame.
 * @param height - Crown height in millimetres.
 * @returns Cervical centre and independent half-width/half-depth.
 */
export function crownEmergenceOutline(positions: ArrayLike<number>, height: number): CrownEmergenceOutline {
  const band: Array<number> = [];
  for (let i = 0; i < positions.length; i += 3) {
    if ((positions[i + 2] ?? 0) <= Math.max(0.15, height * 0.25)) { band.push(positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0); }
  }
  const source = band.length >= 9 ? band : positions;
  const x = robustExtent(source, 0, 0.02, 0.98);
  const y = robustExtent(source, 1, 0.02, 0.98);
  return { center: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, 0], radii: [Math.max(0.1, (x[1] - x[0]) * 0.47), Math.max(0.1, (y[1] - y[0]) * 0.47)] };
}

const dot = (a: Point3, b: Point3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function unit(v: Point3): Point3 {
  const length = Math.hypot(v[0], v[1], v[2]);
  return length === 0 ? [0, 1, 0] : [v[0] / length, v[1] / length, v[2] / length];
}

function mean(points: ReadonlyArray<Point3>): Point3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) { x += p[0]; y += p[1]; z += p[2]; }
  const n = Math.max(points.length, 1);
  return [x / n, y / n, z / n];
}

/**
 * Finds where the real crown meets the gingiva, from the tooth's own enamel vertices: the CEJ rim is the
 * enamel band nearest the root, and the crown axis runs from the rim centre to the enamel centroid. The
 * implant is then seated from the tooth's anatomy instead of a fixed root length, which misplaced molars.
 * @param enamel - Enamel vertices of one tooth.
 * @param guess - Approximate long axis pointing to the crown.
 * @returns CEJ centre, refined crown axis and CEJ radius, or null without enough vertices.
 */
export function cervicalSeat(enamel: ReadonlyArray<Point3>, guess: Point3): CervicalSeat | null {
  if (enamel.length < 12) { return null; }
  const centroid = mean(enamel);
  let axis = unit(guess);
  let center: Point3 = centroid;
  for (let pass = 0; pass < 4; pass += 1) {
    center = mean(cervicalRim(enamel, centroid, axis));
    const toCrown = unit([centroid[0] - center[0], centroid[1] - center[1], centroid[2] - center[2]]);
    // Blend with the anatomical guess so an asymmetric molar crown cannot tip the axis sideways.
    const g = unit(guess);
    axis = unit([toCrown[0] * 2 + g[0], toCrown[1] * 2 + g[1], toCrown[2] * 2 + g[2]]);
  }
  const rim = cervicalRim(enamel, centroid, axis);
  center = mean(rim);
  const radii = rim.map((p) => {
    const d: Point3 = [p[0] - center[0], p[1] - center[1], p[2] - center[2]];
    const along = dot(d, axis);
    return Math.hypot(d[0] - axis[0] * along, d[1] - axis[1] * along, d[2] - axis[2] * along);
  }).toSorted((a, b) => a - b);
  return { center, axis, radius: radii[Math.floor(radii.length / 2)] ?? 0 };
}

const SECTORS = 24;

// The curved CEJ: the most apical enamel vertex in each angular sector around the axis.
function cervicalRim(enamel: ReadonlyArray<Point3>, centroid: Point3, axis: Point3): Array<Point3> {
  const helper: Point3 = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
  const along = dot(helper, axis);
  const u = unit([helper[0] - axis[0] * along, helper[1] - axis[1] * along, helper[2] - axis[2] * along]);
  const v: Point3 = [axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0]];
  const lowest: Array<{ h: number; p: Point3 } | null> = Array.from({ length: SECTORS }, () => null);
  for (const p of enamel) {
    const d: Point3 = [p[0] - centroid[0], p[1] - centroid[1], p[2] - centroid[2]];
    const sector = Math.floor(((Math.atan2(dot(d, v), dot(d, u)) + Math.PI) / (Math.PI * 2)) * SECTORS) % SECTORS;
    const h = dot(d, axis);
    const best = lowest[sector];
    if (best === null || best === undefined || h < best.h) { lowest[sector] = { h, p }; }
  }
  return lowest.flatMap((entry) => (entry === null ? [] : [entry.p]));
}
