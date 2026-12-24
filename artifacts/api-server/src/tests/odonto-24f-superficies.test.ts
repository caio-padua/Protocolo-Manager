import { describe, expect, it } from "vitest";
import { lerGlb } from "../lib/odonto/glb-leitura";
import { paraGlb } from "../lib/odonto-4d/glb";

/**
 * PX-E1-24F, item 3 (perfil estrito de superfície do GLB). 100% sintético, sem banco e sem rede.
 * Os sete primeiros casos vieram do pedido (perfil.patch + pax-superficies.test.ts); os demais cobrem guia decorativa, área nula, índices inválidos e modo omitido.
 */
function make(edit: (o: any) => void, tris: number[][][] = [[[0, 0, 0], [10, 0, 0], [0, 10, 0]]]): Buffer {
  const b = paraGlb(tris as any, "base");
  const n = b.readUInt32LE(12), o = JSON.parse(b.subarray(20, 20 + n).toString());
  edit(o);
  let s = JSON.stringify(o); s += " ".repeat((4 - Buffer.byteLength(s) % 4) % 4);
  const r = Buffer.concat([b.subarray(0, 20), Buffer.from(s), b.subarray(20 + n)]);
  r.writeUInt32LE(r.length, 8); r.writeUInt32LE(Buffer.byteLength(s), 12); return r;
}
const config = { exigirSuperficies: true, incluirTriangulos: true };

describe("PX-E1-24F: perfil estrito de superfície", () => {
  it("triângulos íntegros permanecem verificáveis", () => expect(lerGlb(make(() => {}), config).valido).toBe(true));
  it("uma camada de pontos não pode suprir uma superfície no perfil estrito", () => {
    const b = make((o) => { o.nodes.push({ mesh: 1, name: "extra" }); o.scenes[0].nodes.push(1); o.meshes.push({ primitives: [{ attributes: { POSITION: 0 }, mode: 0 }] }); });
    expect(lerGlb(b, config).valido).toBe(false);
  });
  it("modo de pontos misturado a uma superfície não passa", () => expect(lerGlb(make((o) => o.meshes[0].primitives.push({ attributes: { POSITION: 0 }, mode: 0 })), config).valido).toBe(false));
  for (const [k, i, key] of [["bufferViews", 0, "byteOffset"], ["bufferViews", 0, "byteStride"], ["bufferViews", 1, "byteOffset"], ["accessors", 0, "byteOffset"], ["accessors", 1, "byteOffset"]] as const) {
    it(`${k}[${i}].${key} nulo é recusado`, () => expect(lerGlb(make((o) => { o[k][i][key] = null; }), config).valido).toBe(false));
  }
  it("cena só de pontos", () => expect(lerGlb(make((o) => { o.meshes[0].primitives[0].mode = 0; }), config).valido).toBe(false));
  it("modo nulo", () => expect(lerGlb(make((o) => { o.meshes[0].primitives[0].mode = null; }), config).valido).toBe(false));

  it("modo omitido vale 4 (triângulos): permanece verificável", () => {
    const b = make((o) => { delete o.meshes[0].primitives[0].mode; });
    expect(lerGlb(b, config).valido).toBe(true);
  });
  it("camada só de pontos declarada como superfície é recusada com motivo claro", () => {
    const b = make((o) => { o.meshes[0].primitives[0].mode = 0; });
    const r = lerGlb(b, config);
    expect(r.estado).toBe("nao_verificavel"); expect(r.motivo).toMatch(/triângulos em cada primitiva/);
  });
  it("área nula (três vértices iguais) é recusada", () => {
    const b = make(() => {}, [[[1, 1, 1], [1, 1, 1], [1, 1, 1]]]);
    // a caixa do acessor fica degenerada, mas válida; o que reprova é a área
    const r = lerGlb(b, config);
    expect(r.valido).toBe(false); expect(r.motivo).toMatch(/área nula|sem extensão|degenerad/);
  });
  it("área nula (três vértices colineares) é recusada", () => {
    const r = lerGlb(make(() => {}, [[[0, 0, 0], [5, 0, 0], [10, 0, 0]]]), config);
    expect(r.valido).toBe(false); expect(r.motivo).toMatch(/área nula/);
  });
  it("índice fora do intervalo é recusado", () => {
    const b = make(() => {});
    const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
    // localiza o bloco de índices e escreve um índice 9 (só existem 3 vértices)
    const bin = 28 + b.readUInt32LE(12), v = j.bufferViews[1], off = (v.byteOffset ?? 0) + (j.accessors[1].byteOffset ?? 0);
    const c = Buffer.from(b); const tam = j.accessors[1].componentType === 5125 ? 4 : j.accessors[1].componentType === 5123 ? 2 : 1;
    if (tam === 4) c.writeUInt32LE(9, bin + off); else if (tam === 2) c.writeUInt16LE(9, bin + off); else c.writeUInt8(9, bin + off);
    expect(lerGlb(c, config).valido).toBe(false);
  });
  it("sem a opção, o leitor continua aceitando o que aceitava (legado preservado)", () => {
    const b = make((o) => { o.meshes[0].primitives.push({ attributes: { POSITION: 0 }, mode: 0 }); });
    expect(lerGlb(b, { incluirTriangulos: true }).valido).toBe(true);
  });
  it("guia decorativa (linha) fora da lista de superfícies não derruba a prova e não entra nos triângulos", () => {
    const b = make((o) => {
      o.meshes[0].name = "dente"; o.nodes[0].name = "dente";
      o.nodes.push({ mesh: 1, name: "guia-margem" }); o.scenes[0].nodes.push(1);
      o.meshes.push({ primitives: [{ attributes: { POSITION: 0 }, mode: 1 }] });
    });
    const sem = lerGlb(b, { ...config });
    expect(sem.valido).toBe(false); // sem declarar a lista, toda camada é superfície
    const com = lerGlb(b, { ...config, camadasSuperficie: ["dente"] });
    expect(com.valido).toBe(true); expect(com.guias).toEqual(["guia-margem"]);
    expect(com.camadasReais.map((c) => c.nome)).toEqual(["dente"]);
    expect(com.malhas!.length).toBe(1);
  });
  it("a lista declarada não perdoa a camada de superfície: ponto declarado como superfície continua recusado", () => {
    const b = make((o) => { o.meshes[0].name = "dente"; o.nodes[0].name = "dente"; o.meshes[0].primitives[0].mode = 0; });
    expect(lerGlb(b, { ...config, camadasSuperficie: ["dente"] }).valido).toBe(false);
  });
});
