import { BufferAttribute, Color, DataTexture, LinearFilter, RepeatWrapping } from "three";
import type { BufferGeometry } from "three";
import { cervicalWeight, smoothstep } from "./tooth-fill";

export const PEARL_BASE = "#f8f6f0";
export const CERVICAL_TONE = "#b88c56";
const INCISAL_DEPTH_MM = 1.2;
const STRIA_PITCH_MM = 0.24;
const cervical = new Color(CERVICAL_TONE);
const groove = new Color("#9e7342");
const opal = new Color("#dce6f2");

// The three columns encode cervical, middle and incisal response. The second
// coordinate is axial distance, so striae remain horizontal as the tooth turns.
function finishMap(transmission: boolean): DataTexture {
  const rows = transmission ? 1 : 32;
  const pixels = new Uint8Array(3 * rows * 4).fill(255);
  for (let row = 0; row < rows; row++) {
    const offset = row * 12;
    if (transmission) {
      pixels[offset] = 0;
      pixels[offset + 4] = 0;
      continue;
    }
    const stria = Math.cos((Math.PI * row) / rows) ** 8;
    pixels[offset] = Math.round(255 * (1 - stria * (1 - groove.r / cervical.r)));
    pixels[offset + 1] = Math.round(255 * (1 - stria * (1 - groove.g / cervical.g)));
    pixels[offset + 2] = Math.round(255 * (1 - stria * (1 - groove.b / cervical.b)));
  }
  const texture = new DataTexture(pixels, 3, rows);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export const pearlMaterial = {
  clearcoat: 0.85,
  clearcoatRoughness: 0.14,
  sheen: 0.45,
  sheenColor: new Color("#fffbf4"),
  sheenRoughness: 0.38,
  map: finishMap(false),
  transmission: 0.075,
  transmissionMap: finishMap(true),
  thickness: 0.32,
  ior: 1.5,
};

export function toothTip(positions: ArrayLike<number>, sign: number): number {
  let peak = -Infinity;
  for (let i = 2; i < positions.length; i += 3) {
    peak = Math.max(peak, sign * (positions[i] ?? 0));
  }
  return peak;
}

/**
 * Height of every vertex above the cervical end of its own crown slice.
 * The reference is the gum-side extreme of the displayed tooth part, so the
 * cervical tint always meets the gingiva and never lands mid-crown.
 * @param positions - xyz per vertex of one tooth part.
 * @param sign - -1 for upper arches, 1 for lower arches.
 * @param origin - Tooth site centre (x, y).
 * @param theta - Tooth site rotation.
 * @returns Non-negative millimetres above the local cervical edge.
 */
export function heightAboveOwnCervix(
  positions: ArrayLike<number>,
  sign: number,
  origin: readonly [number, number],
  theta: number,
): Float32Array {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const count = Math.floor(positions.length / 3);
  const keys = new Int32Array(count);
  const bottom = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const dx = (positions[i * 3] ?? 0) - origin[0];
    const dy = (positions[i * 3 + 1] ?? 0) - origin[1];
    const along = Math.round((-s * dx + c * dy) / 0.75);
    const front = c * dx + s * dy > 0 ? 1 : 0;
    const key = along * 2 + front;
    keys[i] = key;
    const z = sign * (positions[i * 3 + 2] ?? 0);
    const current = bottom.get(key);
    if (current === undefined || z < current) {
      bottom.set(key, z);
    }
  }
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const z = sign * (positions[i * 3 + 2] ?? 0);
    out[i] = Math.max(0, z - (bottom.get(keys[i] ?? 0) ?? z));
  }
  return out;
}

// An unconfirmed surface keeps its enamel shade. This is a display
// material, independent of tooth classification and the fabrication geometry.
export function enamelColor(
  output: Color,
  shade: Color,
  edgeDistance: number,
  marginDistance: number,
  height: number,
  roughness: number,
  supported: boolean,
): Color {
  const incisal = 1 - smoothstep(0, INCISAL_DEPTH_MM, edgeDistance);
  const weight = cervicalWeight(marginDistance, height, roughness);
  const band = supported ? weight : 0;
  return output.copy(shade).lerp(cervical, band).lerp(opal, incisal);
}

// Reconstruct the display UVs from the transferred vertex colours and axial
// positions. Atlas worker buffers and saved STL coordinates remain untouched.
export function enamelCoordinates(geometry: BufferGeometry, sign: number, confirmedFaces?: Uint8Array): void {
  const positions = geometry.getAttribute("position");
  const colors = geometry.getAttribute("color");
  if (positions === undefined || colors === undefined || positions.count === 0) {
    return;
  }
  const tip = toothTip(positions.array, sign);
  const previous = geometry.getAttribute("uv");
  const uv =
    previous === undefined || previous.count !== positions.count || previous.itemSize !== 2
      ? new BufferAttribute(new Float32Array(positions.count * 2), 2)
      : previous;
  for (let i = 0; i < positions.count; i++) {
    const z = positions.getZ(i) * sign;
    const incisal = 1 - smoothstep(0, INCISAL_DEPTH_MM, tip - z);
    const warmth = 1 - colors.getZ(i) / Math.max(0.001, colors.getX(i));
    const striae = confirmedFaces === undefined ? smoothstep(0.53, 0.8, warmth) : (confirmedFaces[Math.floor(i / 3)] ?? 0);
    uv.setXY(i, 0.5 + (incisal - striae) / 3, z / STRIA_PITCH_MM);
  }
  uv.needsUpdate = true;
  if (uv !== previous) {
    geometry.setAttribute("uv", uv);
  }
}

export function paintLocalTooth(
  geometry: BufferGeometry,
  crownHeight: number,
  roughness: Float32Array | null = null,
  heights: Float32Array | null = null,
  root = false,
): void {
  const pos = geometry.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const shade = new Color(PEARL_BASE);
  const mixed = new Color();
  const peak = toothTip(pos.array, 1);
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (root) {
      const stria = Math.cos((Math.PI * z) / STRIA_PITCH_MM) ** 8;
      mixed.copy(cervical).lerp(groove, stria * (1 - smoothstep(0.4, 2, Math.abs(z))));
    } else {
      enamelColor(
        mixed,
        shade,
        peak - z,
        heights?.[i] ?? z,
        crownHeight,
        roughness?.[i] ?? 0.08,
        true,
      );
    }
    mixed.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  if (!root) {
    enamelCoordinates(geometry, 1);
  }
}
