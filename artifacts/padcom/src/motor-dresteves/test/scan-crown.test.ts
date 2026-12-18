import { describe, expect, it } from "vitest";
import { extractArchCrownPositions, extractScanCrown } from "@/motor-dresteves/lib/scan-crown";
import { toothFrame, toLocal } from "@/motor-dresteves/lib/tooth-reconstruction";

const frame = toothFrame([4, -2, 8], 0.7, true);

// Two asymmetric triangles: only the first belongs to the requested molar.
const positions = Float32Array.from([
  2, 3, 1,
  7, 4, 2,
  3, 9, 5,
  20, 20, 20,
  24, 20, 20,
  20, 24, 20,
]);

describe("coroa original do escaneamento", () => {
  it("copia os vértices reais do dente sem reconstruir ou arredondar a forma", () => {
    const crown = extractScanCrown(positions, new Uint8Array([16, 13]), 16, frame);
    expect(crown).not.toBeNull();
    if (crown === null) { return; }
    const actual = crown.geometry.getAttribute("position").array;
    const expected = toLocal(positions.slice(0, 9), frame);
    const base = Math.min(expected[2] ?? 0, expected[5] ?? 0, expected[8] ?? 0);
    expected[2] = (expected[2] ?? 0) - base;
    expected[5] = (expected[5] ?? 0) - base;
    expected[8] = (expected[8] ?? 0) - base;
    expect(Array.from(actual)).toEqual(Array.from(expected));
    expect(actual).toHaveLength(9);
    crown.geometry.dispose();
  });

  it("não mistura triângulos de outro dente", () => {
    const crown = extractScanCrown(positions, new Uint8Array([16, 13]), 13, frame);
    expect(crown).not.toBeNull();
    if (crown === null) { return; }
    const actual = crown.geometry.getAttribute("position").array;
    const expected = toLocal(positions.slice(9), frame);
    const base = Math.min(expected[2] ?? 0, expected[5] ?? 0, expected[8] ?? 0);
    expected[2] = (expected[2] ?? 0) - base;
    expected[5] = (expected[5] ?? 0) - base;
    expected[8] = (expected[8] ?? 0) - base;
    expect(Array.from(actual)).toEqual(Array.from(expected));
    crown.geometry.dispose();
  });

  it("não inventa uma coroa quando o dente não foi delimitado", () => {
    expect(extractScanCrown(positions, new Uint8Array([0, 0]), 16, frame)).toBeNull();
  });

  it("a coroa usada com o implante conserva as coordenadas originais na arcada", () => {
    const crown = extractArchCrownPositions(positions, new Uint8Array([16, 13]), 16);
    expect(crown).not.toBeNull();
    expect(Array.from(crown ?? [])).toEqual(Array.from(positions.slice(0, 9)));
  });
});
