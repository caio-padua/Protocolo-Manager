import { describe, expect, it } from "vitest";
import { identifyTeeth } from "@/motor-dresteves/lib/arch-teeth";
import { contactBoundary } from "@/motor-dresteves/lib/curved-contact";
import type { ContactObservation } from "@/motor-dresteves/lib/curved-contact";
import { crownSize } from "@/motor-dresteves/lib/implants";

const RADIUS = 25;
const BORDER = 11.1;

// Surface sample fixture in mm with a known reference curve between 32 and 33.
function append(points: Array<number>, s: number, z: number, radius: number): void {
  points.push(radius * Math.sin(s / RADIUS), -radius * Math.cos(s / RADIUS), z);
}
function grooveAt(h: number): number {
  return 10.74 + 0.14 * (h - 2) ** 2;
}

function lower(withGroove: boolean): Array<number> {
  const points: Array<number> = [];
  function addCrown(tooth: number, direction: number, mid: number, width: number): void {
    for (let i = 0; i <= 40; i++) {
      const u = i / 40 - 0.5;
      const s = direction * (mid + u * width * 0.98);
      const edge = 1 - (2 * Math.abs(u)) ** 4;
      const depth = 3.5 * Math.sqrt(edge);
      for (let j = 0; j <= 24; j++) {
        const notch =
          !withGroove && tooth === 32
            ? 2.1 * Math.exp(-(((i / 40 - 0.65) * width) ** 2) / 0.13)
            : 0;
        const z = (j / 24) * (7 * (0.6 + 0.4 * edge) - notch);
        if (withGroove && Math.abs(s - BORDER) <= 2.5 && z <= 4.4) {
          continue;
        }
        for (const offset of [-depth, depth, 0]) {
          append(points, s, z, RADIUS + offset);
        }
      }
    }
  }
  for (const quadrant of [3, 4]) {
    let start = 0.15;
    for (let n = 1; n <= 7; n++) {
      const tooth = quadrant * 10 + n;
      const width = crownSize(tooth).width;
      addCrown(tooth, quadrant === 3 ? 1 : -1, start + width / 2, width);
      start += width + 0.3;
    }
  }
  return points;
}

describe("fronteira compartilhada de dentes vizinhos", (): void => {
  it("acompanha um sulco conhecido sem abrir faixa órfã entre 32 e 33", (): void => {
    const points = lower(true);
    const first = points.length / 3;
    for (let row = 0; row <= 8; row++) {
      const h = row * 0.5;
      for (let i = -24; i <= 24; i++) {
        const s = BORDER + i * 0.1;
        const radius = 3 - 1.8 * Math.exp(-((s - grooveAt(h)) ** 2) / 0.15);
        append(points, s, h, RADIUS - radius);
        append(points, s, h, RADIUS + radius);
      }
    }
    const result = identifyTeeth(
      Float32Array.from(points),
      new Uint8Array(points.length / 3),
      "lower",
      [0, 0],
    );
    expect(result.sites).toHaveLength(14);
    const errors: Array<number> = [];
    for (let row = 0; row <= 8; row++) {
      const begin = first + row * 98;
      const owners = Array.from(result.faceTooth.slice(begin, begin + 98));
      const cut = owners.indexOf(33);
      expect(cut).toBeGreaterThan(0);
      expect(owners.slice(0, cut).every((id): boolean => id === 32)).toBe(true);
      expect(owners.slice(cut).every((id): boolean => id === 33)).toBe(true);
      const measured = BORDER + (cut / 2 - 24 - 0.5) * 0.1;
      errors.push(Math.abs(measured - grooveAt(row * 0.5)));
    }
    expect(Math.max(...errors)).toBeLessThan(0.1);
  });

  it("recalcula a posição e a orientação do sítio após refinar o recorte incisal", (): void => {
    const points = Float32Array.from(lower(false));
    const result = identifyTeeth(points, new Uint8Array(points.length / 3), "lower", [0, 0]);
    const site = result.sites.find((s): boolean => s.tooth === 32);
    let x = 0;
    let y = 0;
    let count = 0;
    result.faceTooth.forEach((id, i): void => {
      if (id === 32) {
        x += points[3 * i] ?? 0;
        y += points[3 * i + 1] ?? 0;
        count++;
      }
    });
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(41 * 25 * 3);
    expect(site?.position[0]).toBeCloseTo(x / count, 7);
    expect(site?.position[1]).toBeCloseTo(y / count, 7);
    expect(site?.theta).toBeCloseTo(Math.atan2(y, x), 7);
  });

  it("ignora lacunas de amostragem, inclinações planas e sulcos pouco documentados", (): void => {
    const flat: Array<ContactObservation> = [];
    for (let row = 0; row <= 12; row++) {
      for (let i = -12; i <= 12; i++) {
        for (const r of [22, 28]) {
          flat.push({ h: row / 2, s: i / 5, radius: r + i / 10 });
        }
      }
    }
    expect(contactBoundary(flat, 1)).toBeNull();
    expect(
      contactBoundary(
        flat.filter((p): boolean => Math.abs(p.s) > 0.3),
        1,
      ),
    ).toBeNull();
    expect(
      contactBoundary(
        flat.filter((p): boolean => p.h < 1.5),
        1,
      ),
    ).toBeNull();
  });
});
