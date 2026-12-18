import { closeMoldedCrown, closedCrown } from "@/motor-dresteves/lib/basal-cap";
import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry } from "three";
import { moldBoundsAt, moldToScan, moldWindow } from "@/motor-dresteves/lib/tooth-fill";
import { enamelTriangles } from "@/motor-dresteves/lib/scan-restorations";
import { packLayer, unpackLayer } from "@/motor-dresteves/components/odontogram/atlas-transfer";

function curvedSample(): Float32Array {
  const points: Array<number> = [];
  for (let z = 1; z <= 9; z += 1) {
    const radius = 4.2 - 0.06 * (z - 5) ** 2;
    for (let i = 0; i < 30; i += 1) {
      points.push(radius, i / 10, z, -radius, i / 10, z);
    }
    points.push(21, 0, z);
  }
  return Float32Array.from(points);
}

describe("Perfil proximal na moldagem", (): void => {
  it("segue o equador, conserva o lado livre e aceita a troca de sinal mesial", (): void => {
    const sample = curvedSample();
    const right = structuredClone(moldWindow([-4, 4], 1, true, false, sample));
    const left = moldWindow([-4, 4], -1, true, false, sample);
    for (const z of [1, 5, 9]) {
      expect(moldBoundsAt(right, z).minX).toBe(-4.8);
      expect(moldBoundsAt(left, z).maxX).toBe(4.8);
      expect(moldBoundsAt(right, z).maxX).toBeCloseTo(-moldBoundsAt(left, z).minX);
    }
    expect(moldBoundsAt(right, 5).maxX).toBeGreaterThan(moldBoundsAt(right, 1).maxX + 0.5);
    expect(moldBoundsAt(right, 5).maxX).toBeGreaterThan(moldBoundsAt(right, 9).maxX + 0.5);
    expect(moldBoundsAt(right, 5).maxX).toBeLessThan(4.4);
  });
  it("impede o vizinho de tracionar perto do colo, aceitando o mesmo X na convexidade", (): void => {
    const window = moldWindow([-4, 4], 1, true, false, curvedSample());
    const verts = Float32Array.of(3.9, 2, 1, 3.9, 2, 5);
    const weights = moldToScan(
      verts,
      [1, 0, 0, 1, 0, 0],
      [new Set<number>(), new Set<number>()],
      Uint8Array.of(1, 1),
      [4, 2, 1, 4, 2, 5],
      { baseZ: 0, neckFade: 0.5, full: 0.25, reach: 1, centre: [0, 0, 3], window },
    );
    expect([...weights]).toEqual([0, 1]);
    expect(verts[0]).toBeCloseTo(3.9);
    expect(verts[3]).toBeCloseTo(4);
  });
  it("evita inventar contatos com poucas amostras ou sem vizinho", (): void => {
    expect(moldWindow([-4, 4], 1, true, true, [0, 0, 0, 1, 0, 2]).profile).toBeUndefined();
    expect(moldWindow([-4, 4], 1, false, false, curvedSample()).profile).toBeUndefined();
  });
  it("preserva a tampa no transporte e a exclui da superfície que gera a lente", (): void => {
    const geometry = new BufferGeometry().setAttribute(
      "position",
      new BufferAttribute(Float32Array.of(0, 0, 0, 2, 0, 0, 0, 1, 1, 0, 0, -1), 3),
    );
    geometry.setIndex([0, 1, 2, 1, 0, 3, 2, 1, 3, 0, 2, 3]);
    geometry.computeVertexNormals();
    geometry.userData["enamelIndexCount"] = 3;
    const rebuilt = unpackLayer(structuredClone(packLayer(geometry)));
    expect(rebuilt.index?.count).toBe(12);
    expect([...enamelTriangles(rebuilt)]).toEqual([0, 0, 0, 2, 0, 0, 0, 1, 1]);
    rebuilt.dispose();
    geometry.dispose();
  });
});

it("um fragmento colapsado isolado não força a troca da superfície moldada pela referência", (): void => {
  const points: Array<number> = [0, 0, 2];
  const index: Array<number> = [];
  for (let n = 0; n < 12; n += 1) {
    const a = (n * Math.PI) / 6;
    points.push(2 * Math.cos(a), 2 * Math.sin(a), 0);
    index.push(n + 1, ((n + 1) % 12) + 1, 0);
  }
  points.push(7, 7, 7, 7, 7, 7, 7, 7, 7);
  index.push(13, 14, 15);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(Float32Array.from(points), 3));
  g.setIndex(index);
  const patched = closeMoldedCrown(g, 11, 2);
  if (patched === null) {
    throw new Error("O fragmento impediu a reconstrução");
  }
  expect(patched.userData["projected"]).not.toBe(true);
  expect(patched.userData["retainedFaces"]).toBe(12);
  expect(
    closedCrown({
      positions: Float32Array.from(patched.getAttribute("position").array),
      index: Uint32Array.from(patched.getIndex()?.array ?? []),
    }),
  ).toBe(true);
  patched.dispose();
  g.dispose();
});
