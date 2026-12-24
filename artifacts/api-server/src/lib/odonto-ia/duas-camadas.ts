// PX-E1-24G: gravador CONTROLADO de teste (adaptado da bancada do Dr. Caio). Monta um GLB com DUAS malhas, cada uma com os próprios acessores (POSITION e índices) dentro do mesmo buffer.
// Não aceita GLB externo. Conserva o referencial numérico local do teste (em interoperabilidade glTF, exportar em metros).
// Uso: GLB4 = peça + contexto (nomes padrão); GLB2 = dente + gengiva (nomes parametrizados), sempre com partição real das faces.
import { paraGlb } from "../odonto-4d/glb";
type Tris = Parameters<typeof paraGlb>[0];
export function duasCamadas(a: Tris, b: Tris, nomes: readonly [string, string] = ["peca", "contexto"]): Buffer {
  const partes = [paraGlb(a, nomes[0]), paraGlb(b, nomes[1])];
  const doc = { asset: { version: "2.0", generator: "PAX sintetico duas camadas" }, scene: 0, scenes: [{ nodes: [0, 1] }], nodes: [] as any[], meshes: [] as any[], buffers: [{ byteLength: 0 }], bufferViews: [] as any[], accessors: [] as any[] };
  const bins: Buffer[] = [];
  for (const [i, part] of partes.entries()) {
    const n = part.readUInt32LE(12), obj = JSON.parse(part.toString("utf8", 20, 20 + n)), bin = part.subarray(28 + n);
    if (obj.bufferViews.length !== 2 || obj.accessors.length !== 2 || bin.length % 4 !== 0) throw new Error("Revisar gravador sintético");
    const base = doc.accessors.length, offset = doc.bufferViews.length;
    doc.nodes.push({ ...obj.nodes[0], mesh: i });
    doc.meshes.push({ name: nomes[i], primitives: [{ attributes: { POSITION: base }, indices: base + 1, mode: 4 }] });
    for (const v of obj.bufferViews) doc.bufferViews.push({ ...v, byteOffset: doc.buffers[0]!.byteLength + (v.byteOffset ?? 0) });
    for (const ac of obj.accessors) doc.accessors.push({ ...ac, bufferView: offset + ac.bufferView });
    bins.push(bin); doc.buffers[0]!.byteLength += bin.length;
  }
  const j = Buffer.from(JSON.stringify(doc)), json = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]);
  const bin = Buffer.concat(bins), h = Buffer.alloc(20), c = Buffer.alloc(8);
  h.write("glTF"); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + json.length + bin.length, 8);
  h.writeUInt32LE(json.length, 12); h.write("JSON", 16);
  c.writeUInt32LE(bin.length); c.write("BIN", 4);
  return Buffer.concat([h, json, c, bin]);
}
