import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry } from "three";
import { finishScanSurface, smoothAtlasSurface } from "@/motor-dresteves/lib/scan-surface-finish";

function planePoint(x: number, y: number): Array<number> { return [x, y, 0]; }

function geometryFromTriangles(values: Array<number>): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(values), 3));
  return geometry;
}

describe("acabamento da coroa escaneada", () => {
  it("fecha a base aberta sem acrescentar vértices nem apagar os triângulos originais", () => {
    const source = geometryFromTriangles([
      -1, -1, 0, 1, -1, 0, 0, 0, 2,
      1, -1, 0, 1, 1, 0, 0, 0, 2,
      1, 1, 0, -1, 1, 0, 0, 0, 2,
      -1, 1, 0, -1, -1, 0, 0, 0, 2,
    ]);
    const finished = finishScanSurface(source);
    expect(finished.sourceTriangles).toBe(4);
    expect(finished.patchedTriangles).toBe(2);
    expect(finished.geometry.getAttribute("position").count).toBe(5);
    expect((finished.geometry.getIndex()?.count ?? 0) / 3).toBe(6);
    source.dispose();
    finished.geometry.dispose();
  });

  it("fecha separadamente o furo interno e o contorno externo", () => {
    const positions: Array<number> = [];
    const triangle = (a: Array<number>, b: Array<number>, c: Array<number>): void => { positions.push(...a, ...b, ...c); };
    for (let y = 0; y < 3; y += 1) {
      for (let x = 0; x < 3; x += 1) {
        if (x === 1 && y === 1) { continue; }
        triangle(planePoint(x, y), planePoint(x + 1, y), planePoint(x + 1, y + 1));
        triangle(planePoint(x, y), planePoint(x + 1, y + 1), planePoint(x, y + 1));
      }
    }
    const source = geometryFromTriangles(positions);
    const finished = finishScanSurface(source);
    expect(finished.sourceTriangles).toBe(16);
    expect(finished.patchedTriangles).toBe(12);
    expect(finished.geometry.getAttribute("position").count).toBe(16);
    source.dispose();
    finished.geometry.dispose();
  });

  it("solda vértices mesmo quando o STL já trouxe normais diferentes por triângulo", () => {
    const source = geometryFromTriangles([
      -1, -1, 0, 1, -1, 0, 0, 0, 2,
      1, -1, 0, 1, 1, 0, 0, 0, 2,
    ]);
    source.computeVertexNormals();
    const finished = finishScanSurface(source);
    expect(finished.sourceTriangles).toBe(2);
    expect(finished.geometry.getAttribute("position").count).toBe(4);
    expect(finished.geometry.getIndex()).not.toBeNull();
    source.dispose();
    finished.geometry.dispose();
  });

  it("não fecha um contorno dobrado com um remendo esticado", () => {
    const source = geometryFromTriangles([
      0, 0, 0, 1, 0, 0, 0, 1, 0,
      1, 0, 0, 1, 1, 2, 0, 1, 0,
    ]);
    source.computeVertexNormals();
    const finished = finishScanSurface(source);
    expect(finished.patchedTriangles).toBe(0);
    source.dispose();
    finished.geometry.dispose();
  });

  it("não apaga um escaneamento fragmentado sem uma superfície principal", () => {
    const values = Array.from({ length: 100 }, (_, index) => [index * 3, 0, 0, index * 3 + 1, 0, 0, index * 3, 1, 0]).flat();
    const source = geometryFromTriangles(values);
    source.computeVertexNormals();
    const finished = finishScanSurface(source);
    expect(finished.sourceTriangles).toBe(100);
    expect(finished.removedTriangles).toBe(0);
    source.dispose();
    finished.geometry.dispose();
  });

  it("remove somente um fragmento minúsculo desconectado de uma coroa maior", () => {
    const values: Array<number> = [];
    for (let y = 0; y < 10; y += 1) {
      for (let x = 0; x < 10; x += 1) {
        values.push(x, y, 0, x + 1, y, 0, x + 1, y + 1, 0, x, y, 0, x + 1, y + 1, 0, x, y + 1, 0);
      }
    }
    values.push(30, 30, 0, 31, 30, 0, 30, 31, 0);
    const source = geometryFromTriangles(values);
    source.computeVertexNormals();
    const finished = finishScanSurface(source);
    expect(finished.sourceTriangles).toBe(201);
    expect(finished.removedTriangles).toBe(1);
    source.dispose();
    finished.geometry.dispose();
  });

  it("não duplica um triângulo isolado já existente", () => {
    const source = geometryFromTriangles([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const finished = finishScanSurface(source);
    expect(finished.patchedTriangles).toBe(0);
    expect((finished.geometry.getIndex()?.count ?? 0) / 3).toBe(1);
    source.dispose();
    finished.geometry.dispose();
  });
});

describe("acabamento da raiz do atlas", () => {
  it("suaviza um pico sem remover vértices da anatomia", () => {
    const source = geometryFromTriangles([
      -1, 0, 0, 0, 0, 2, 0, 1, 0,
      0, 0, 2, 1, 0, 0, 0, 1, 0,
    ]);
    const smoothed = smoothAtlasSurface(source);
    const position = smoothed.getAttribute("position");
    let highest = 0;
    for (let index = 0; index < position.count; index += 1) { highest = Math.max(highest, position.getZ(index)); }
    expect(highest).toBeLessThan(2);
    expect(highest).toBeGreaterThan(0);
    expect(smoothed.getAttribute("normal")).toBeDefined();
    source.dispose();
    smoothed.dispose();
  });
});
