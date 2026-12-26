import { describe, expect, it } from "vitest";
import { anteriorGaps, crownBuccal, posteriorGaps } from "../lib/arch-teeth";
import type { ArchSite } from "../lib/arch-teeth";

function site(tooth: number, x: number, y: number): ArchSite {
  return { tooth, position: [x, y, 0], theta: 0, width: 8, volume: 1 };
}

describe("espaço sem dono entre vizinhos anteriores", (): void => {
  it("acusa o par 11/21 quando há um incisivo central sem separar entre eles", (): void => {
    const sites = [site(12, -9.9, -21.8), site(11, -2.2, -25.1), site(21, 11.2, -22.3), site(22, 16, -18.4)];
    expect(anteriorGaps(sites, 1)).toEqual([[11, 21]]);
  });

  it("aceita incisivos centrais encostados, em cima e embaixo", (): void => {
    const upper = [site(12, -10.5, -21.8), site(11, -3.7, -25.1), site(21, 4.9, -25.1), site(22, 11.7, -21.8)];
    const lower = [site(42, -6.3, -21.4), site(41, -1.7, -23.2), site(31, 3.2, -23.1), site(32, 8, -21.5)];
    expect(anteriorGaps([...upper, ...lower], 1)).toEqual([]);
  });

  it("não acusa quando o vizinho não foi identificado", (): void => {
    expect(anteriorGaps([site(11, -4, -25), site(22, 12, -21)], 1)).toEqual([]);
  });
});

describe("espaço sem dono entre vizinhos posteriores", (): void => {
  it("acusa o par 36/37 quando os centros ficam a 18 mm, como na arcada real antes da correção", (): void => {
    expect(posteriorGaps([site(35, 19.5, -5.2), site(36, 21.1, 1.3), site(37, 29.8, 17.2), site(38, 27.5, 25.3)], 0.97)).toEqual([[36, 37]]);
  });

  it("aceita molares encostados e não julga os anteriores", (): void => {
    expect(posteriorGaps([site(36, 22.2, 2.5), site(37, 26.5, 14.9), site(38, 27.5, 25.3)], 0.97)).toEqual([]);
    expect(posteriorGaps([site(11, -2.2, -25.1), site(12, -30, -21.8)], 1)).toEqual([]);
  });

  it("não acusa quando falta o vizinho", (): void => {
    expect(posteriorGaps([site(35, 19.5, -5.2), site(37, 29.8, 17.2)], 1)).toEqual([]);
  });
});

describe("referência vestibular da coroa", (): void => {
  // Coroa de molar entre os raios 22 e 32 e uma faixa de bochecha solta entre 36 e 40.
  const crown = Array.from({ length: 400 }, (_, i): number => 22 + (i % 100) / 10);
  const cheek = Array.from({ length: 80 }, (_, i): number => 36 + (i % 40) / 10);

  it("ignora a bochecha captada por fora do molar e fica na coroa", (): void => {
    expect(crownBuccal([...crown, ...cheek], 11.5, true)).toBeLessThan(34);
  });

  it("mantém a borda medida quando não há tecido solto ou o dente não é molar", (): void => {
    expect(crownBuccal(crown, 11.5, true)).toBeGreaterThan(31.5);
    expect(crownBuccal([...crown, ...cheek], 11.5, false)).toBeGreaterThan(36);
  });
});
