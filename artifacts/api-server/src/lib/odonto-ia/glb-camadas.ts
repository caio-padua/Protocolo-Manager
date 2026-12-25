// GLB com várias camadas (malhas) coloridas, para revisão visual pelo protético. Puro e testável. Cada camada vira uma malha e um material.
import type { Tri } from "../odonto-4d/malha";
const pad4 = (n: number) => (n + 3) & ~3;
export interface CamadaCor { nome: string; cor: [number, number, number, number]; tris: Tri[] }
export function glbEmCamadas(camadas: CamadaCor[], nomeCena: string): Buffer {
  const uteis = camadas.filter((c) => c.tris.length > 0);
  if (!uteis.length) throw new Error("Nenhuma camada com triângulos.");
  const bufs: Buffer[] = [], views: object[] = [], acc: object[] = [], meshes: object[] = [], nodes: object[] = [], mats: object[] = [];
  let off = 0;
  uteis.forEach((c, k) => {
    const pos = new Float32Array(c.tris.length * 9), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    c.tris.forEach((t, i) => t.forEach((v, j) => v.forEach((x, d) => { if (!Number.isFinite(x)) throw new Error("Vértice inválido."); pos[i * 9 + j * 3 + d] = x; mn[d] = Math.min(mn[d]!, x); mx[d] = Math.max(mx[d]!, x); })));
    const idx = new Uint32Array(c.tris.length * 3).map((_, i) => i), pb = Buffer.from(pos.buffer), ib = Buffer.from(idx.buffer);
    views.push({ buffer: 0, byteOffset: off, byteLength: pb.length, target: 34962 }); bufs.push(pb); off += pb.length;
    views.push({ buffer: 0, byteOffset: off, byteLength: ib.length, target: 34963 }); bufs.push(ib); off += ib.length;
    acc.push({ bufferView: k * 2, componentType: 5126, count: c.tris.length * 3, type: "VEC3", min: mn, max: mx }, { bufferView: k * 2 + 1, componentType: 5125, count: idx.length, type: "SCALAR" });
    mats.push({ name: c.nome, doubleSided: true, pbrMetallicRoughness: { baseColorFactor: c.cor, metallicFactor: 0, roughnessFactor: 0.8 }, ...(c.cor[3] < 1 ? { alphaMode: "BLEND" } : {}) });
    meshes.push({ name: c.nome, primitives: [{ attributes: { POSITION: k * 2 }, indices: k * 2 + 1, material: k, mode: 4 }] });
    nodes.push({ mesh: k, name: c.nome });
  });
  const bin = Buffer.concat(bufs);
  const json = { asset: { version: "2.0", generator: "PAX Odonto revisao do protetico" }, scene: 0, scenes: [{ name: nomeCena, nodes: nodes.map((_, i) => i) }], nodes, meshes, materials: mats, buffers: [{ byteLength: bin.length }], bufferViews: views, accessors: acc };
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc(pad4(j.length) - j.length, 0x20)]);
  const b = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length, 0)]);
  const h = Buffer.alloc(12); h.write("glTF", 0, "ascii"); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(j.length, 0); c1.write("JSON", 4, "ascii");
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(b.length, 0); c2.write("BIN\0", 4, "latin1");
  return Buffer.concat([h, c1, j, c2, b]);
}
