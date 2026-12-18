import { readFile } from "node:fs/promises";
import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { beforeAll, describe, expect, it } from "vitest";
import { buildAtlasTooth } from "@/motor-dresteves/components/odontogram/atlas-crown-geometry";
import { binaryStl, enamelTriangles, veneerFromTriangles } from "@/motor-dresteves/lib/scan-restorations";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";

const atlasPath = process.env["PAXMIND_ATLAS_11"];

// O STL não tem índices. Reconstrua-os por igualdade exata de XYZ, sem arredondar
// nem aproveitar os identificadores internos do gerador da lente.
function readStl(bytes: Uint8Array): SolidMesh {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const faces = view.getUint32(80, true);
  expect(bytes.byteLength).toBe(84 + faces * 50);
  const ids = new Map<string, number>();
  const positions: Array<number> = [];
  const index = new Uint32Array(faces * 3);
  for (let i = 0; i < index.length; i++) {
    const offset = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
    const x = view.getFloat32(offset, true);
    const y = view.getFloat32(offset + 4, true);
    const z = view.getFloat32(offset + 8, true);
    const key = [x, y, z].join(":");
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
      positions.push(x, y, z);
    }
    index[i] = id;
  }
  return { positions: Float32Array.from(positions), index };
}

type Audit = {
  unpaired: number;
  euler: number;
  degenerate: number;
  connected: boolean;
  volume: number;
};

// Verificação independente de malha, inclusive da orientação do volume.
function inspect({ positions, index }: SolidMesh): Audit {
  expect(index.length % 3).toBe(0);
  expect(positions.length % 3).toBe(0);
  expect(index.length).toBeGreaterThan(0);
  expect(positions.every((value): boolean => Number.isFinite(value))).toBe(true);
  const count = positions.length / 3;
  const edges = new Map<string, { forward: number; reverse: number }>();
  const links: Array<Array<number>> = Array.from({ length: count }, (): Array<number> => []);
  function add(a: number, b: number): void {
    const key = [Math.min(a, b), Math.max(a, b)].join(":");
    const uses = edges.get(key) ?? { forward: 0, reverse: 0 };
    if (a < b) {
      uses.forward++;
    } else {
      uses.reverse++;
    }
    edges.set(key, uses);
    links[a]?.push(b);
    links[b]?.push(a);
  }
  let degenerate = 0;
  let volume = 0;
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const u = index[i] ?? count;
    const v = index[i + 1] ?? count;
    const w = index[i + 2] ?? count;
    if (Math.max(u, v, w) >= count) {
      throw new Error("Índice fora da lente");
    }
    add(u, v);
    add(v, w);
    add(w, u);
    a.fromArray(positions, 3 * u);
    b.fromArray(positions, 3 * v).sub(a);
    c.fromArray(positions, 3 * w).sub(a);
    b.cross(c);
    if (b.lengthSq() === 0) {
      degenerate++;
    }
    volume += a.dot(b) / 6;
  }
  let unpaired = 0;
  for (const { forward, reverse } of edges.values()) {
    if (forward !== 1 || reverse !== 1) {
      unpaired++;
    }
  }
  const reachable = new Set([0]);
  for (const vertex of reachable) {
    for (const neighbor of links[vertex] ?? []) {
      reachable.add(neighbor);
    }
  }
  return {
    unpaired,
    euler: count - edges.size + index.length / 3,
    degenerate,
    connected: reachable.size === count,
    volume,
  };
}

it("a auditoria distingue uma abertura, um volume invertido e uma face invertida", (): void => {
  const positions = Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1);
  const index = Uint32Array.of(0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3);
  const correct = inspect(readStl(binaryStl(positions, index)));
  expect(correct).toEqual({ unpaired: 0, euler: 2, degenerate: 0, connected: true, volume: 1 / 6 });
  expect(inspect({ positions, index: index.slice(3) }).unpaired).toBe(3);
  expect(inspect({ positions, index: index.toReversed() }).volume).toBeLessThan(0);
  index.set([0, 1, 2]);
  expect(inspect({ positions, index }).unpaired).toBe(3);
});

describe.skipIf(atlasPath === undefined)("lente do 11 moldado no gabarito elíptico", (): void => {
  let enamel: Float32Array;
  beforeAll(async (): Promise<void> => {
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
    const scan = new BufferGeometry();
    scan.setAttribute("position", new BufferAttribute(Float32Array.from(points), 3));
    const built = buildAtlasTooth(gltf.scene, 11, scan, 9, { minX: -4.5, maxX: 4.5 });
    scan.dispose();
    if (built === null) {
      throw new Error("Faltou a coroa do dente 11");
    }
    try {
      expect(built.crown.userData["projected"]).not.toBe(true);
      enamel = enamelTriangles(built.crown);
      expect(enamel.length).toBeGreaterThan(12_000 * 9);
      expect(enamel.length).toBeLessThan((built.crown.getIndex()?.count ?? 0) * 3);
    } finally {
      built.crown.dispose();
      built.root?.dispose();
      built.canal?.dispose();
    }
  }, 30_000);

  it.each([0.2, 0.4, 0.6])(
    "fecha a lente de %s mm em memória e no STL",
    (thickness): void => {
      const mesh = veneerFromTriangles(enamel, thickness);
      if (mesh === null) {
        throw new Error("O gerador não produziu a lente");
      }
      const loaded = readStl(binaryStl(mesh.positions, mesh.index));
      expect.soft(loaded.index.length).toBe(mesh.index.length);
      expect.soft(loaded.positions.length).toBe(mesh.positions.length);
      const native = inspect(mesh);
      const exported = inspect(loaded);
      for (const [label, report] of Object.entries({ native, exported })) {
        expect
          .soft(report, label)
          .toMatchObject({ unpaired: 0, euler: 2, degenerate: 0, connected: true });
        expect.soft(report.volume, label).toBeGreaterThan(0);
      }
      expect.soft(exported.volume).toBe(native.volume);
    },
    30_000,
  );
});
