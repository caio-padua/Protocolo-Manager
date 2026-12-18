import { describe, expect, it } from "vitest";
import { GINGIVA, clearLabel, exportMarking, faceCentroids, jawLabels, labelCounts, paintFaces } from "@/motor-dresteves/lib/scan-marking";

const tri = (x: number): Array<number> => [x, 0, 0, x + 3, 0, 0, x, 3, 0];
const positions = new Float32Array([...tri(0), ...tri(10), ...tri(20)]);

describe("scan marking", () => {
  it("upper jaw offers gingiva and teeth 18..28", () => {
    const labels = jawLabels("upper");
    expect(labels[0]).toBe(GINGIVA);
    expect(labels.slice(1, 3)).toEqual([18, 17]);
    expect(labels.at(-1)).toBe(28);
    expect(jawLabels("lower")).toContain(41);
  });
  it("paints only triangles inside the brush and erases with 0", () => {
    const c = faceCentroids(positions);
    const labels = new Uint8Array(3);
    expect(paintFaces(c, labels, [11, 1, 0], 2, 21)).toEqual([1]);
    expect(labelCounts(labels).get(21)).toBe(1);
    expect(paintFaces(c, labels, [11, 1, 0], 2, 0)).toEqual([1]);
    expect(labelCounts(labels).size).toBe(0);
  });
  it("clears one tooth and exports index lists", () => {
    const labels = new Uint8Array([11, GINGIVA, 11]);
    expect(exportMarking({ upper: labels, lower: null }).jaws["upper"]).toEqual({ "11": [0, 2], gengiva: [1] });
    expect(clearLabel(labels, 11)).toEqual([0, 2]);
    expect(Array.from(labels)).toEqual([0, GINGIVA, 0]);
  });
});
