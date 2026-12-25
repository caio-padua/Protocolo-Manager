import { describe, expect, it } from "vitest";
import { fitBox, PAINT_SIZE } from "@/motor-dresteves/lib/paint-frame";

describe("fitBox", () => {
  it("mantém a proporção da captura e centraliza com faixas", () => {
    const box = fitBox(700, 560);
    expect(box.height).toBe(PAINT_SIZE.height);
    expect(box.width / box.height).toBeCloseTo(700 / 560, 2);
    expect(box.x).toBe((PAINT_SIZE.width - box.width) / 2);
    expect(box.y).toBe(0);
  });
  it("captura larga encosta nas laterais", () => {
    const box = fitBox(2000, 800);
    expect(box.width).toBe(PAINT_SIZE.width);
    expect(box.x).toBe(0);
  });
});
