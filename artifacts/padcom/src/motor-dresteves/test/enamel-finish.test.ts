import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { describe, expect, it } from "vitest";
import {
  CERVICAL_TONE,
  PEARL_BASE,
  enamelColor,
  enamelCoordinates,
  paintLocalTooth,
  pearlMaterial,
  toothTip,
} from "@/motor-dresteves/lib/enamel-finish";
import { defaultSimulation, gumSwatches, toothSwatches } from "@/motor-dresteves/lib/scan-simulation";

describe("acabamento visual da superfície", (): void => {
  it("preserva a paleta selecionada no corpo e inicia a opalescência a 1,2 mm da ponta", (): void => {
    const color = new Color();
    for (const swatch of toothSwatches) {
      const shade = new Color(swatch.color);
      expect(enamelColor(color, shade, 1.2, 5, 9, 0, true).getHexString()).toBe(
        shade.getHexString(),
      );
      expect(enamelColor(color, shade, 0, 6.2, 9, 0, true).getHexString()).toBe("dce6f2");
    }
    expect(defaultSimulation.toothColor).toBe(PEARL_BASE);
    expect(gumSwatches.map((s): string => s.color)).toEqual(["#d06b7c", "#e8a9b2"]);
  });

  it("limita o acabamento cervical à faixa sustentada pela margem", (): void => {
    const shade = new Color(PEARL_BASE);
    const measured = enamelColor(new Color(), shade, 8, 0, 8, 0.08, true);
    const estimate = enamelColor(new Color(), shade, 8, 0, 8, 0.08, false);
    expect(measured.getHexString()).toBe(CERVICAL_TONE.slice(1));
    expect(estimate.b).toBeGreaterThan(measured.b);
  });

  it("a transmissão usa a ponta de cada arcada e a pintura não move vértices", (): void => {
    const g = new BufferGeometry();
    const vertices = [1, 0, 0, 1, 0, 3, 1, 0, 7.4, 1, 0, 8];
    const pos = new Float32BufferAttribute(vertices, 3);
    g.setAttribute("position", pos);
    paintLocalTooth(g, 8);
    const uv = g.getAttribute("uv");
    expect(uv.getX(0)).toBeCloseTo(1 / 6);
    expect(uv.getX(1)).toBeCloseTo(0.5);
    expect(uv.getX(2)).toBeCloseTo(2 / 3);
    expect(uv.getX(3)).toBeCloseTo(5 / 6);
    expect(uv.getY(3) - uv.getY(2)).toBeCloseTo(2.5);
    expect(Array.from(pos.array)).toEqual(Array.from(Float32Array.from(vertices)));
    expect(toothTip(pos.array, -1)).toBeCloseTo(0);
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, -pos.getZ(i));
    }
    enamelCoordinates(g, -1);
    expect(g.getAttribute("uv")).toBe(uv);
    expect(g.getAttribute("uv").getX(3)).toBeCloseTo(5 / 6);
    expect(pearlMaterial.transmissionMap.image.data?.[0]).toBe(0);
    expect(pearlMaterial.transmissionMap.image.data?.[4]).toBe(0);
    expect(pearlMaterial.transmissionMap.image.data?.[8]).toBe(255);
    g.dispose();
  });
});
