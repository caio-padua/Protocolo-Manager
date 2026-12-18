import { describe, expect, it } from "vitest";
import { anteriorContactCut, keepAnteriorSide } from "@/motor-dresteves/lib/tooth-contact";

function twoIncisors(): Array<{ x: number; z: number }> {
  const points: Array<{ x: number; z: number }> = [];
  for (let index = 0; index < 1600; index += 1) {
    const x = -5 + (index % 160) * 0.0625;
    const z = 1 + (Math.floor(index / 160) / 10) * 7;
    points.push({ x, z });
  }
  for (let index = 0; index < 200; index += 1) { points.push({ x: 2.5, z: 6.4 + index * 0.001 }); }
  return points;
}

describe("contato incisal dos anteriores", () => {
  it("encontra o contato profundo sem usar uma largura fixa", () => {
    const cut = anteriorContactCut(twoIncisors(), 11);
    expect(cut).not.toBeNull();
    expect(cut).toBeGreaterThan(2);
    expect(cut).toBeLessThan(3);
  });

  it("mantém o lado anatômico de cada quadrante", () => {
    expect(keepAnteriorSide(1, 2.5, 11)).toBe(true);
    expect(keepAnteriorSide(3, 2.5, 11)).toBe(false);
    expect(keepAnteriorSide(1, 2.5, 21)).toBe(false);
    expect(keepAnteriorSide(3, 2.5, 21)).toBe(true);
  });

  it("não confunde ranhura de molar com contato incisal", () => {
    expect(anteriorContactCut(twoIncisors(), 16)).toBeNull();
  });

  it("não corta quando o rebaixo é raso", () => {
    const shallow = twoIncisors().filter((point) => point.x !== 2.5);
    expect(anteriorContactCut(shallow, 11)).toBeNull();
  });
});
