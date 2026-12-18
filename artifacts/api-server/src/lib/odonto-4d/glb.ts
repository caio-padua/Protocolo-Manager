// Gravador mínimo de GLB (glTF 2.0 binário) a partir de triângulos. Puro e testável.
import type { Tri } from "./malha";
const pad4 = (n: number) => (n + 3) & ~3;
export function paraGlb(tris: Tri[], nome: string): Buffer {
  if (!tris.length) throw new Error("Malha vazia.");
  const pos = new Float32Array(tris.length * 9);
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  tris.forEach((t, i) => t.forEach((v, j) => v.forEach((c, k) => { if (!Number.isFinite(c)) throw new Error("Vértice inválido."); pos[i * 9 + j * 3 + k] = c; min[k] = Math.min(min[k]!, c); max[k] = Math.max(max[k]!, c); })));
  const idx = new Uint32Array(tris.length * 3).map((_, i) => i);
  const posB = Buffer.from(pos.buffer), idxB = Buffer.from(idx.buffer);
  const bin = Buffer.concat([posB, idxB]);
  const json = {
    asset: { version: "2.0", generator: "PAX Odonto 4D (demonstração)" },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: nome }],
    meshes: [{ name: nome, primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: posB.length, target: 34962 }, { buffer: 0, byteOffset: posB.length, byteLength: idxB.length, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: tris.length * 3, type: "VEC3", min, max }, { bufferView: 1, componentType: 5125, count: idx.length, type: "SCALAR" }],
  };
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc(pad4(j.length) - j.length, 0x20)]);
  const b = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length, 0)]);
  const total = 12 + 8 + j.length + 8 + b.length;
  const h = Buffer.alloc(12); h.write("glTF", 0, "ascii"); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(j.length, 0); c1.write("JSON", 4, "ascii");
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(b.length, 0); c2.write("BIN\0", 4, "latin1");
  return Buffer.concat([h, c1, j, c2, b]);
}
