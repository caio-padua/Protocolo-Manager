import { describe, expect, it } from "vitest";
import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { compileScan } from "@/motor-dresteves/lib/arch-compiler";
import { segmentArch } from "@/motor-dresteves/lib/scan-simulation";
import { enamelCoordinates, enamelColor, PEARL_BASE } from "@/motor-dresteves/lib/enamel-finish";
import { applyReviewedFaces, editableFaces, registerScan, reviewedFaces, scanReview } from "@/motor-dresteves/lib/tissue-review";

describe("Revisão por tecido", (): void => {
  it("uma superfície plana não desloca o contorno até o início da faixa de busca", (): void => {
    for (const jaw of ["upper", "lower"]) {
      const points: Array<number> = [];
      const normals: Array<number> = [];
      for (let bin = 0; bin < 96; bin++) {
        const theta = ((bin + 0.5) * Math.PI) / 48;
        for (let level = 0; level < 88; level++) {
          points.push(30 * Math.cos(theta), 30 * Math.sin(theta), level * 0.2);
          normals.push(Math.cos(theta), Math.sin(theta), 0);
        }
      }
      const result = segmentArch(Float32Array.from(points), normals, jaw === "upper" ? "upper" : "lower", 0.45);
      for (const h of result.boundaries) { expect(h).toBeCloseTo(0.45); }
    }
  });
  it("preserva a face original revisada ao remover uma ilha antes dela", (): void => {
    const positions = Float32Array.of(0,0,0, 1,0,0, 0,1,0, 9,9,9, 9.1,9,9, 9,9.1,9, 0,1,0, 1,0,0, 1,1,0);
    const result = compileScan({ positions, normals: new Float32Array(positions.length), jaw: "upper", gumLine: 0.45, reviewed: Uint8Array.of(1,0,111) });
    expect(result.reviewed).toBe(true);
    expect(result.discarded).toBe(1);
    expect([...result.seg.faceTooth]).toEqual([0,0,11]);
    expect([...result.parts.find((part): boolean => part.label === 11)?.faces ?? []]).toEqual([2]);
  });
  it("a paleta quente não ativa estrias no esmalte não marcado", (): void => {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0, 0,0,0, 1,0,0, 0,1,8], 3));
    g.setAttribute("color", new Float32BufferAttribute(Array.from({length: 18}, (_, i): number => i % 3 === 0 ? 1 : 0.1), 3));
    enamelCoordinates(g, 1, Uint8Array.of(0,1));
    expect(g.getAttribute("uv").getX(0)).toBeCloseTo(0.5);
    expect(g.getAttribute("uv").getX(3)).toBeCloseTo(1/6);
    g.dispose();
  });
  it("reabre somente o mesmo STL, exame, sessão de acesso e arcada", async (): Promise<void> => {
    const a = Uint8Array.of(1, 3).buffer;
    const b = a.slice(0);
    await registerScan(a, "A", "1");
    const key = scanReview(a, "upper");
    editableFaces(key, 2)[1] = 111;
    await registerScan(b, "A", "1");
    expect(reviewedFaces(scanReview(b, "upper"))?.[1]).toBe(111);
    expect(reviewedFaces(scanReview(b, "lower"))).toBeUndefined();
    await registerScan(b, "B", "1");
    expect(reviewedFaces(scanReview(b, "upper"))).toBeUndefined();
    await registerScan(b, "A", "2");
    expect(reviewedFaces(scanReview(b, "upper"))).toBeUndefined();
    new Uint8Array(b)[0] = 9;
    await registerScan(b, "A", "1");
    expect(reviewedFaces(scanReview(b, "upper"))).toBeUndefined();
  });
  it("corrige rosa sobre dente e mantém a cervical no FDI escolhido", (): void => {
    const labels = Uint8Array.of(1, 1, 0, 1), teeth = Uint8Array.of(0, 0, 12, 0);
    applyReviewedFaces(labels, teeth, Uint8Array.of(11, 111, 1, 0), "upper");
    expect([...labels]).toEqual([0, 0, 1, 1]);
    expect([...teeth]).toEqual([11, 11, 0, 0]);
    expect(enamelColor(new Color(), new Color(PEARL_BASE), 5, 0, 9, 0.08, false).getHexString()).toBe("f8f6f0");
  });
});
