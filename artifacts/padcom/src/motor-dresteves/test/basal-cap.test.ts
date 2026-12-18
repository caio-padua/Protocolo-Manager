import { readFile } from "node:fs/promises";
import { BufferAttribute, BufferGeometry } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { closeMoldedCrown, closedCrown } from "@/motor-dresteves/lib/basal-cap";
import { signedVolume } from "@/motor-dresteves/lib/tooth-reconstruction";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";
import { buildAtlasTooth } from "@/motor-dresteves/components/odontogram/atlas-crown-geometry";

const atlasPath = process.env["PAXMIND_ATLAS_11"];

function mesh(g: BufferGeometry): SolidMesh {
  return {
    positions: Float32Array.from(g.getAttribute("position").array),
    index: Uint32Array.from(g.getIndex()?.array ?? []),
  };
}

function pyramid(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute(
    "position",
    new BufferAttribute(Float32Array.of(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, 0, 0, 2), 3),
  );
  g.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  return g;
}

// Independent reader. Count directed edge incidence without the production topology helper.
function unmatched(solid: SolidMesh): number {
  const uses = new Map<string, number>();
  for (let i = 0; i < solid.index.length; i++) {
    const a = solid.index[i] ?? 0;
    const b = solid.index[i - (i % 3) + ((i + 1) % 3)] ?? 0;
    const key = String(a) + ":" + String(b);
    uses.set(key, (uses.get(key) ?? 0) + 1);
  }
  let failures = 0;
  for (const [key, count] of uses) {
    if (count !== 1 || uses.get(key.split(":").toReversed().join(":")) !== 1) {
      failures++;
    }
  }
  return failures;
}

describe("fechamento do esmalte moldado", (): void => {
  it("preserva a superfície de entrada e acrescenta uma base orientada", (): void => {
    const input = pyramid();
    const initial = mesh(input);
    expect(closedCrown(initial)).toBe(false);
    const g = closeMoldedCrown(input, 11, 2);
    if (g === null) {
      throw new Error("Falhou o fechamento");
    }
    expect(mesh(input)).toEqual(initial);
    const closed = mesh(g);
    expect(unmatched(closed)).toBe(0);
    expect(closedCrown(closed)).toBe(true);
    expect(signedVolume(closed)).toBeCloseTo(8 / 3, 6);
    expect(g.userData["enamelIndexCount"]).toBe(initial.index.length);
    expect(g.userData["sealedCycles"]).toBe(1);
    for (let i = 0; i < initial.index.length; i++) {
      const before = (initial.index[i] ?? 0) * 3;
      const after = (closed.index[i] ?? 0) * 3;
      expect(closed.positions.slice(after, after + 3)).toEqual(
        initial.positions.slice(before, before + 3),
      );
    }
    g.dispose();
    input.dispose();
  });

  it("rejeita coordenadas inválidas, orientação invertida, degenerações e incidência tripla", (): void => {
    const g = pyramid();
    const bad = g.clone();
    bad.getAttribute("position").setX(1, Number.NaN);
    expect(closeMoldedCrown(bad, 11, 2)).toBeNull();
    const base = mesh(g);
    const lid = [0, 3, 2, 0, 2, 1];
    const solid = { positions: base.positions, index: Uint32Array.from([...base.index, ...lid]) };
    expect(closedCrown(solid)).toBe(true);
    expect(closedCrown({ ...solid, index: solid.index.toReversed() })).toBe(false);
    expect(closedCrown({ ...solid, index: Uint32Array.from([...solid.index, 0, 1, 4]) })).toBe(
      false,
    );
    expect(closedCrown({ ...solid, index: Uint32Array.from([...solid.index, 0, 0, 1]) })).toBe(
      false,
    );
    bad.dispose();
    g.dispose();
  });

  it("identifica a referência quando a nuvem não tem conectividade reparável", (): void => {
    const points: Array<number> = [];
    for (let row = 0; row < 12; row++) {
      for (let j = 0; j < 32; j++) {
        const angle = (j * Math.PI) / 16;
        points.push(3 * Math.cos(angle), 2 * Math.sin(angle), row * 0.65);
      }
    }
    const input = new BufferGeometry();
    input.setAttribute("position", new BufferAttribute(Float32Array.from(points), 3));
    const result = closeMoldedCrown(input, 11, 7.15);
    if (result === null) {
      throw new Error("A reconstrução de referência falhou");
    }
    expect(result.userData["projected"]).toBe(true);
    expect(closedCrown(mesh(result))).toBe(true);
    expect(unmatched(mesh(result))).toBe(0);
    const boundary = Number(result.userData["enamelIndexCount"]);
    const { index } = mesh(result);
    expect(boundary).toBeGreaterThan(0);
    expect(boundary).toBeLessThan(index.length);
    expect(index.slice(0, boundary).includes(0)).toBe(false);
    for (let i = boundary; i < index.length; i += 3) {
      expect(index[i]).toBe(0);
    }
    expect(result.getAttribute("uv").count).toBe(result.getAttribute("position").count);
    result.dispose();
    input.dispose();
  });

  it.skipIf(atlasPath === undefined)(
    "fecha o GLB do 11 sem substituir a escultura do atlas pela referência projetada",
    async (): Promise<void> => {
      if (atlasPath === undefined) {
        throw new Error("PAXMIND_ATLAS_11 ausente");
      }
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(Uint8Array.from(await readFile(atlasPath)).buffer, "");
      const points: Array<number> = [];
      for (let h = 0; h <= 10; h++) {
        for (let i = 0; i < 64; i++) {
          const angle = (2 * Math.PI * i) / 64;
          points.push(3.7 * Math.cos(angle), 2.2 * Math.sin(angle), h * 0.9);
        }
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(Float32Array.from(points), 3));
      const built = buildAtlasTooth(gltf.scene, 11, g, 9, { minX: -4.5, maxX: 4.5 });
      if (built === null) {
        throw new Error("O atlas não produziu coroa");
      }
      const { crown, root, canal } = built;
      const result = mesh(crown);
      expect(crown.userData["projected"]).not.toBe(true);
      expect(crown.userData["folds"]).toMatchObject({
        after: { enamel: 0, mixed: 0, base: 0 },
        cervicalShift: 0,
      });
      expect(crown.userData["retainedFaces"]).toBeGreaterThan(12_000);
      expect(crown.userData["sealedCycles"]).toBeGreaterThan(0);
      expect(crown.userData["enamelIndexCount"]).toBeLessThan(result.index.length);
      expect(unmatched(result)).toBe(0);
      expect(closedCrown(result)).toBe(true);
      expect(crown.getAttribute("color").count).toBe(result.positions.length / 3);
      expect(crown.getAttribute("uv").count).toBe(result.positions.length / 3);
      expect(root).not.toBeNull();
      expect(canal).not.toBeNull();
      if (root !== null && canal !== null) {
        expect(unmatched(mesh(root))).toBe(0);
        expect(unmatched(mesh(canal))).toBe(0);
      }
      crown.dispose();
      root?.dispose();
      canal?.dispose();
      g.dispose();
    },
    30_000,
  );
});
