import { describe, expect, it } from "vitest";
import { veneerFromTriangles } from "@/motor-dresteves/lib/scan-restorations";
import { BASE_REFORM, reformVeneer } from "@/motor-dresteves/lib/veneer-reform";
import type { VeneerReform } from "@/motor-dresteves/lib/veneer-reform";
import { validateDeliveryMesh } from "@/motor-dresteves/lib/review-geometry";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";

function crown(dip = 0.45): Float32Array {
  const mesh: Array<number> = [];
  const point = (x: number, z: number): Array<number> => [
    x,
    3 - dip * Math.max(0, 1 - (x * x + (z - 4) ** 2) / 2.25) ** 3,
    z,
  ];
  for (let x = -4; x < 4; x += 0.25) {
    for (let z = 0; z < 8; z += 0.25) {
      const a = point(x, z);
      const b = point(x, z + 0.25);
      const c = point(x + 0.25, z + 0.25);
      const d = point(x + 0.25, z);
      mesh.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (const p of [a, c, b, a, d, c]) {
        mesh.push(p[0] ?? 0, -3, p[2] ?? 0);
      }
    }
  }
  return Float32Array.from(mesh);
}

function support(): Float32Array {
  const top: Array<number> = [];
  for (let i = 0; i < 10; i++) {
    const y = 3 - 0.1 * i;
    const z = 8 - 0.04 * i;
    top.push(
      -4,
      y,
      z,
      -4,
      y - 0.1,
      z - 0.04,
      4,
      y - 0.1,
      z - 0.04,
      -4,
      y,
      z,
      4,
      y - 0.1,
      z - 0.04,
      4,
      y,
      z,
    );
  }
  return Float32Array.from(top);
}

function fixture(dip?: number): SolidMesh {
  const mesh = veneerFromTriangles(crown(dip), 0.4);
  if (!mesh) {
    throw new Error("Lente de referência indisponível");
  }
  return mesh;
}

function externalZ(mesh: SolidMesh, x: number): number {
  let peak = -Infinity;
  for (let i = mesh.positions.length / 2; i < mesh.positions.length; i += 3) {
    if (Math.abs((mesh.positions[i] ?? 0) - x) < 0.01) {
      peak = Math.max(peak, mesh.positions[i + 2] ?? 0);
    }
  }
  return peak;
}

const repair: VeneerReform = { ...BASE_REFORM, mode: "repair", strength: 100 };

describe("Reforma de lentes", (): void => {
  it("mantém a cópia fiel e protege a malha de origem, o encaixe e toda a margem", (): void => {
    const mesh = fixture();
    const backup = mesh.positions.slice();
    const ids = mesh.index.slice();
    expect(reformVeneer(mesh, BASE_REFORM, 26).mesh).toBe(mesh);
    const result = reformVeneer(mesh, repair, 26);
    expect(result.warning).toBeNull();
    expect(result.changed).toBeGreaterThan(1);
    expect(mesh.positions).toEqual(backup);
    expect(mesh.index).toEqual(ids);
    const n = backup.length / 6;
    const after = result.mesh.positions;
    expect(after.slice(0, 3 * n)).toEqual(backup.slice(0, 3 * n));
    for (let i = 0; i < ids.length; i += 6) {
      if ((ids[i + 2] ?? 0) >= n) {
        const j = 3 * ((ids[i] ?? 0) + n);
        expect(after.slice(j, j + 3)).toEqual(backup.slice(j, j + 3));
      }
    }
    expect(validateDeliveryMesh(result.mesh)).toBeNull();
  });
  it("preenche a depressão de 0,45 mm de modo gradual e reprodutível", (): void => {
    const mesh = fixture();
    const half = reformVeneer(mesh, { ...repair, mode: "soften", strength: 50 }, 26);
    const full = reformVeneer(mesh, repair, 26);
    expect(half.peakMm).toBeCloseTo(0.225, 2);
    expect(full.peakMm).toBeCloseTo(0.45, 2);
    expect(reformVeneer(mesh, repair, 26)).toEqual(full);
    expect(reformVeneer(mesh, { ...repair, strength: 0 }, 26).changed).toBe(0);
    expect(reformVeneer(fixture(0), repair, 26).changed).toBe(0);
  });
  it("modela quinas e ponta com referência local sem alterar a face interna", (): void => {
    const mesh = fixture(0);
    const change = (contour: VeneerReform["contour"]): SolidMesh => {
      const out = reformVeneer(mesh, { ...BASE_REFORM, contour }, 13);
      expect(out.warning).toBeNull();
      expect(validateDeliveryMesh(out.mesh)).toBeNull();
      const n = mesh.positions.length / 2;
      expect(out.mesh.positions.slice(0, n)).toEqual(mesh.positions.slice(0, n));
      return out.mesh;
    };
    const square = change("square");
    const round = change("round");
    const point = change("point");
    expect(externalZ(square, 4)).toBeCloseTo(externalZ(square, 0), 5);
    expect(externalZ(round, 4)).toBeLessThan(externalZ(round, 0));
    expect(externalZ(point, 0)).toBeGreaterThan(externalZ(round, 0));
    expect(externalZ(point, 2)).toBeLessThan(externalZ(round, 2));
  });
  it("eleva apenas os cantos curtos ao retificar uma borda abaulada", (): void => {
    const mesh = fixture(0);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i] ?? 0;
      const z = mesh.positions[i + 2] ?? 0;
      mesh.positions[i + 2] = z - 0.2 * (x / 4) ** 2 * (z / 8) ** 3;
    }
    const result = reformVeneer(mesh, { ...BASE_REFORM, contour: "square" }, 21);
    expect(result.warning).toBeNull();
    expect(result.peakMm).toBeCloseTo(0.2, 3);
    expect(externalZ(result.mesh, 4)).toBeCloseTo(externalZ(result.mesh, 0), 3);
    expect(validateDeliveryMesh(result.mesh)).toBeNull();
  });
  it.each([0.4, 0.8])(
    "envolve a borda por %s mm seguindo o apoio palatino decrescente",
    (width): void => {
      const wrap = width === 0.4 ? 0.4 : 0.8;
      const mesh = fixture(0);
      const result = reformVeneer(mesh, { ...BASE_REFORM, wrap }, 11, support());
      expect(result.warning).toBeNull();
      const p = result.mesh.positions;
      expect(p.length).toBeGreaterThan(mesh.positions.length);
      expect(p.slice(0, mesh.positions.length / 2)).toEqual(
        mesh.positions.slice(0, mesh.positions.length / 2),
      );
      let minY = Infinity;
      let rearZ = 0;
      for (let i = mesh.positions.length / 2; i < p.length / 2; i += 3) {
        if ((p[i + 1] ?? Infinity) < minY) {
          minY = p[i + 1] ?? 0;
          rearZ = p[i + 2] ?? 0;
        }
      }
      expect(minY).toBeCloseTo(3 - wrap, 5);
      expect(rearZ).toBeCloseTo(8 - 0.4 * wrap, 5);
      expect(validateDeliveryMesh(result.mesh)).toBeNull();
    },
  );
  it("cancela toda a edição no caso de apoio ausente, posterior ou desconexo", (): void => {
    const mesh = fixture();
    const design: VeneerReform = { ...repair, wrap: 0.8 };
    for (const result of [
      reformVeneer(mesh, design, 11),
      reformVeneer(mesh, design, 26, support()),
      reformVeneer(mesh, design, 11, support().slice(0, 36)),
      reformVeneer(
        mesh,
        design,
        11,
        Float32Array.from([...support().slice(0, 36), ...support().slice(54)]),
      ),
      reformVeneer(mesh, { ...repair, strength: Number.NaN }, 11),
      reformVeneer(mesh, repair, 19),
    ]) {
      expect(result.mesh).toBe(mesh);
      expect(result.warning).toBeTruthy();
      expect(result.changed).toBe(0);
    }
  });
});
