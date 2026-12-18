import { describe, expect, it } from "vitest";
import { Matrix4, Vector3 } from "three";
import { meshGeometry, veneerArchMatrix, veneerFromTriangles } from "../lib/scan-restorations";
import { measureMargin, measureMeshMargin } from "../lib/veneer-coverage";
import type { SolidMesh } from "../lib/tooth-reconstruction";
import { chooseVeneerSource } from "../lib/veneer-margin-fit";
import { inspectParts } from "../lib/scan-inspection";
import type { ScanPart } from "../lib/arch-compiler";
import type { ToothSegmentation } from "../lib/scan-simulation";

type Point = [number, number, number];

function rectangle(): SolidMesh {
  const shell = veneerFromTriangles(
    Float32Array.from([0, 2, 0, 0, 2, 5, 4, 2, 0, 4, 2, 0, 0, 2, 5, 4, 2, 5]),
    0.4,
  );
  if (shell === null) {
    throw new Error("Falhou o fechamento da lente retangular.");
  }
  return shell;
}

function line(z = 0): Array<Point> {
  return Array.from({ length: 33 }, (_, i): Point => [i / 8, 2, z]);
}

describe("distância entre borda interna da lente e traçado cervical", (): void => {
  it("restaura altura e giro no referencial do escaneamento e mede o mesmo no painel e na exportação", (): void => {
    const matrix = veneerArchMatrix(
      new Matrix4().makeRotationX(Math.PI).setPosition(25, 30, -7),
      4.5,
    );
    const shell = rectangle();
    const g = meshGeometry(shell);
    const scanPoints = line().map((p): Point => new Vector3(...p).applyMatrix4(matrix).toArray());
    const report = measureMargin(scanPoints, g, matrix, []);
    g.dispose();
    expect(report).toEqual(measureMeshMargin(scanPoints, shell, matrix, []));
    expect(report?.complete).toBe(true);
    expect(report?.pendingSegments).toEqual([]);
    expect(report?.cervicalMm).toBeCloseTo(4);
    expect(report?.perimeterMm).toBeCloseTo(18);
    expect(report?.analysedMm).toBeCloseTo(4);
    expect(report?.referenceMm).toBeCloseTo(4);
    expect(report?.sampled).toBeGreaterThan(32);
    expect(report?.within).toBe(report?.sampled);
    expect(report?.worstMm).toBeCloseTo(0);
  });
  it("não aceita alvos no interior da face ou nas laterais como selo cervical", (): void => {
    const actual = measureMeshMargin(line(1.9), rectangle(), new Matrix4());
    expect(actual?.within).toBe(0);
    expect(actual?.complete).toBe(false);
    expect(actual?.pendingMm).toBeCloseTo(4);
    expect(actual?.worstMm).toBeCloseTo(1.9);
    expect(actual?.upperBoundMm).toBeCloseTo(1.9, 3);
    expect(actual?.pendingSegments).toHaveLength(2);
  });
  it("expõe os dois máximos mesmo se o pior excesso da lente encobrir um pico no traçado", (): void => {
    const target = Array.from({ length: 33 }, (_, i): Point => [1.9 + (0.2 * i) / 32, 2.04, 1.9]);
    target[16] = [2, 3.04, 1.9];
    const report = measureMeshMargin(target, rectangle(), new Matrix4(), []);
    expect(report?.referenceWorstMm).toBeCloseTo(Math.hypot(1.9, 1.04), 6);
    expect(report?.cervicalWorstMm).toBeCloseTo(Math.hypot(1.9, 1.9, 0.04), 6);
    expect(report?.worstMm).toBe(report?.cervicalWorstMm);
  });
  it("não omite a 17ª estação entre 33 pontos nem as extremidades", (): void => {
    for (const i of [0, 16, 32]) {
      const points = line();
      points[i] = [i / 8, 5, 0];
      const r = measureMeshMargin(points, rectangle(), new Matrix4(), []);
      expect(r?.worstFrom).toBe("reference");
      expect(r?.worstPoint).toEqual(points[i]);
      expect(r?.worstMm).toBeCloseTo(3, 6);
      expect(r?.complete).toBe(false);
    }
  });
  it("encontra excesso na própria lente mesmo com todas as estações de referência cobertas", (): void => {
    const partial = measureMeshMargin(line().slice(8, 25), rectangle(), new Matrix4(), []);
    expect(partial?.within).toBe(partial?.sampled);
    expect(partial?.worstFrom).toBe("cervical");
    expect(partial?.worstMm).toBeCloseTo(1);
    expect(partial?.complete).toBe(false);
    expect(partial?.pendingSegments).toHaveLength(2);
    expect(partial?.pendingSegments[0]?.direction).toBe("cervical");
    expect(partial?.pendingSegments[0]?.toMm).toBeCloseTo(0.75, 3);
  });
  it("trata lacunas curtas e longas como pendentes, sem inventar apoio", (): void => {
    const r = measureMeshMargin(line(), rectangle(), new Matrix4(), [16]);
    expect(r?.complete).toBe(false);
    expect(r?.pendingMm).toBeCloseTo(0.125);
    expect(r?.gapMm).toBeCloseTo(0.125);
    expect(r?.analysedMm).toBeCloseTo(3.875);
    expect(r?.pendingSegments[0]).toEqual({
      direction: "reference",
      reason: "gap",
      fromMm: 1.875,
      toMm: 2,
    });
    const endpoints: Array<Point> = [
      [0, 2, 0],
      [4, 2, 0],
    ];
    const absent = measureMeshMargin(endpoints, rectangle(), new Matrix4());
    expect(absent?.gapMm).toBe(4);
    expect(absent?.worstMm).toBeCloseTo(2);
    expect(absent?.complete).toBe(false);
    expect(measureMeshMargin(endpoints, rectangle(), new Matrix4(), [])?.complete).toBe(true);
  });
  it("prefere o perfil que remove o excesso bilateral mesmo quando os dois cobrem todas as estações", (): void => {
    const filled = Float32Array.from([
      -0.3, 2, 0, -0.3, 2, 5, 4.3, 2, 0, 4.3, 2, 0, -0.3, 2, 5, 4.3, 2, 5,
    ]);
    const observed = Float32Array.from([0, 2, 0, 0, 2, 5, 4, 2, 0, 4, 2, 0, 0, 2, 5, 4, 2, 5]);
    expect(chooseVeneerSource({ filled, observed, margin: line(), marginBreaks: [] })).toBe(
      observed,
    );
  });
  it("rejeita geometrias abertas, pontos sem suporte, coordenadas inválidas e matrizes singulares", (): void => {
    const mesh = rectangle();
    const open = { positions: mesh.positions, index: mesh.index.slice(3) };
    expect(measureMeshMargin(line(), open, new Matrix4())).toBeNull();
    expect(measureMeshMargin([], mesh, new Matrix4())).toBeNull();
    expect(measureMeshMargin(line(), mesh, new Matrix4().makeScale(0, 1, 1))).toBeNull();
    expect(measureMeshMargin(line(), mesh, new Matrix4(), [99])).toBeNull();
    for (const d of [Number.NaN, Infinity, 1e100, 100_000]) {
      expect(
        measureMeshMargin(
          [
            [0, 2, 0],
            [d, 2, 0],
          ],
          mesh,
          new Matrix4(),
          [],
        ),
      ).toBeNull();
    }
  });
});

function part(label: number, z: number): ScanPart {
  const positions = Float32Array.from(
    [
      [1, 0, 0, 1, 1, 1, 1, 0, z],
      [1, 1, 1, 1, 0.5, 2, 1, 1, z],
      [1, 1.25, 0, 1, 2, 0, 1, 2, z],
    ].flat(),
  );
  return {
    label,
    positions,
    normals: new Float32Array(positions.length),
    faces: Uint32Array.of(0, 1, 2),
  };
}

describe("traçado de referência", (): void => {
  it("preserva a ordem de arestas compartilhadas, sem inventar um segmento entre regiões desconexas", (): void => {
    const seg: ToothSegmentation = {
      sites: [{ tooth: 11, position: [0, 0, 0], theta: 0, width: 5, volume: 1 }],
      labels: new Uint8Array(),
      faceTooth: new Uint8Array(),
      missing: [],
      stages: [],
      audit: { approved: false, score: 0, issues: [] },
    };
    const ref = inspectParts([part(11, -4), part(1, 4)], seg, "upper").get(11);
    expect(ref?.margin).toEqual([
      [1, 0, 0],
      [1, 1, 1],
      [1, 0.5, 2],
      [1, 1.25, 0],
      [1, 2, 0],
    ]);
    expect(ref?.marginBreaks).toEqual([3]);
  });
});
