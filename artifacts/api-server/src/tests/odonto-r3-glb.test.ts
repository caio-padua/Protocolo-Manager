import { describe, expect, it } from "vitest";
import { paraGlb } from "../lib/odonto-4d/glb";
import { glbBruto, glbMinimo, jsonGlb, caixa, caixaGrade, type V3 } from "./helpers/stl-sintetico";

/**
 * PX-ODONTO-08-R3, item 2: BUG do GLB. A leitura do E1 aceitava um GLB cujo limite máximo DECLARADO no JSON era falso (vértice real em 25, máximo informado 10).
 * Este arquivo roda contra a leitura nova e, com R3_GLB_IMPL=antiga, contra a cópia congelada da leitura do E1 (prova do "antes").
 * 100% sintético, sem banco e sem rede.
 */
const antiga = process.env.R3_GLB_IMPL === "antiga";
const impl: { lerGlb: (b: Buffer, o?: any) => any } = antiga ? await import("./helpers/glb-leitura-e1-antiga") : await import("../lib/odonto/glb-leitura");
const { lerGlb } = impl;
const so = (nova: () => void) => { if (!antiga) nova(); }; // asserções que só existem na leitura nova (campos novos)

/** GLB de uma malha só com layout configurável: passo (stride), deslocamentos, limites declarados e tipo do acessor. */
function glbPos(verts: V3[], o: { stride?: number; viewOffset?: number; accOffset?: number; min?: number[] | null; max?: number[] | null; acessor?: Record<string, unknown>; view?: Record<string, unknown>; json?: Record<string, unknown>; mexerBin?: (bin: Buffer) => void } = {}): Buffer {
  const passo = o.stride ?? 12, vo = o.viewOffset ?? 0, ao = o.accOffset ?? 0;
  const dados = Buffer.alloc(vo + ao + verts.length * passo + 16, 0x7f);
  verts.forEach((v, i) => v.forEach((c, k) => dados.writeFloatLE(c, vo + ao + i * passo + 4 * k)));
  o.mexerBin?.(dados);
  const mn = [0, 1, 2].map((k) => Math.min(...verts.map((v) => v[k]!))), mx = [0, 1, 2].map((k) => Math.max(...verts.map((v) => v[k]!)));
  const acessor: Record<string, unknown> = { bufferView: 0, componentType: 5126, count: verts.length, type: "VEC3", ...(ao ? { byteOffset: ao } : {}), ...o.acessor };
  if (o.min !== null) acessor.min = o.min ?? mn; if (o.max !== null) acessor.max = o.max ?? mx;
  const view: Record<string, unknown> = { buffer: 0, byteOffset: vo, byteLength: dados.length - vo, ...(o.stride ? { byteStride: o.stride } : {}), ...o.view };
  return glbBruto(jsonGlb({ buffers: [{ byteLength: dados.length }], bufferViews: [view], accessors: [acessor], ...o.json }), dados);
}
const TRI: V3[] = [[0, 0, 0], [10, 0, 0], [0, 10, 0]];
const reempacotar = (g: Buffer, mut: (j: any) => void): Buffer => {
  const tj = g.readUInt32LE(12), j = JSON.parse(g.toString("utf8", 20, 20 + tj)); mut(j);
  let nj = Buffer.from(JSON.stringify(j)); nj = Buffer.concat([nj, Buffer.alloc(((nj.length + 3) & ~3) - nj.length, 0x20)]);
  const resto = g.subarray(20 + tj), cab = Buffer.from(g.subarray(0, 20));
  cab.writeUInt32LE(nj.length, 12); cab.writeUInt32LE(20 + nj.length + resto.length, 8);
  return Buffer.concat([cab, nj, resto]);
};

describe("teste mínimo do Dr. Caio: limite declarado falso", () => {
  const ok = paraGlb([[[0, 0, 0], [0.01, 0, 0], [0, 0.01, 0]]], "FDI-11");
  const errado = Buffer.from(ok);
  errado.writeFloatLE(0.025, 28 + ok.readUInt32LE(12) + 12); // deslocamento válido SÓ para este fixture: x do segundo vértice vai a 0,025, o JSON continua dizendo 0,01
  it("GLB bom é válido", () => { expect(lerGlb(ok).valido).toBe(true); });
  it("GLB com vértice real fora do limite declarado é INVÁLIDO", () => { expect(lerGlb(errado).valido).toBe(false); });
  it("o motivo diz o eixo e o valor real versus o declarado", () => so(() => { expect(lerGlb(errado).motivo).toMatch(/não batem com os limites declarados no eixo X/); }));
});

describe("GLB: limites declarados contra os vértices reais (cada caso isolado)", () => {
  const casos: Array<[string, () => Buffer, boolean]> = [
    ["gravador real (paraGlb) com índices", () => paraGlb(caixa([0, 0, 0], [8, 6, 0.6]), "FDI-11"), true],
    ["glbMinimo de uma camada", () => glbMinimo(caixa([0, 0, 0], [8, 6, 0.6]), ["lente"]), true],
    ["glbMinimo de três camadas", () => glbMinimo(caixa([25, 15, 3], [8, 6, 0.6]), ["gengiva", "lente", "papila"]), true],
    ["limite máximo declarado 10, vértice real 25 (o bug original)", () => glbPos([[0, 0, 0], [25, 0, 0], [0, 10, 0]], { min: [0, 0, 0], max: [10, 10, 0] }), false],
    ["limite mínimo falso (declara 1, real 0)", () => glbPos(TRI, { min: [1, 0, 0] }), false],
    ["limite mínimo ausente", () => glbPos(TRI, { min: null }), false],
    ["limite máximo ausente", () => glbPos(TRI, { max: null }), false],
    ["limites com tamanho errado", () => glbPos(TRI, { min: [0, 0], max: [10, 10, 0] }), false],
    ["vértice com NaN", () => glbPos(TRI, { mexerBin: (b) => b.writeFloatLE(NaN, 12) }), false],
    ["vértice com infinito", () => glbPos(TRI, { mexerBin: (b) => b.writeFloatLE(Infinity, 12) }), false],
    ["vértice com menos infinito", () => glbPos(TRI, { mexerBin: (b) => b.writeFloatLE(-Infinity, 16) }), false],
    ["BIN ausente", () => glbBruto(jsonGlb({ buffers: [{ byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [10, 10, 0] }] }), Buffer.alloc(36), { semBin: true }), false],
    ["passo (stride) 24, deslocamento da visão 8 e do acessor 4: layout VÁLIDO", () => glbPos(TRI, { stride: 24, viewOffset: 8, accOffset: 4 }), true],
    ["passo (stride) 12 explícito: layout VÁLIDO", () => glbPos(TRI, { stride: 12 }), true],
    ["passo (stride) curto (8)", () => glbPos(TRI, { view: { byteStride: 8 } }), false],
    ["passo (stride) não múltiplo de 4 (14)", () => glbPos(TRI, { view: { byteStride: 14 } }), false],
    ["passo (stride) acima de 252", () => glbPos(TRI, { view: { byteStride: 256 } }), false],
    ["contagem maior que o buffer", () => glbPos(TRI, { acessor: { count: 5000 } }), false],
    ["contagem zero", () => glbPos(TRI, { acessor: { count: 0 } }), false],
    ["contagem gigantesca (sem alocar memória)", () => glbPos(TRI, { acessor: { count: 4_000_000_000 } }), false],
    ["deslocamento do acessor além da visão", () => glbPos(TRI, { acessor: { byteOffset: 4000 } }), false],
    ["deslocamento do acessor sem alinhamento (2)", () => glbPos(TRI, { acessor: { byteOffset: 2 } }), false],
    ["visão de buffer além do buffer", () => glbPos(TRI, { view: { byteLength: 100000 } }), false],
    ["visão apontando para o buffer 1 (inexistente)", () => glbPos(TRI, { view: { buffer: 1 } }), false],
    ["tipo de componente errado (inteiro sem sinal de 16 bits)", () => glbPos(TRI, { acessor: { componentType: 5123 } }), false],
    ["tipo errado (VEC2)", () => glbPos(TRI, { acessor: { type: "VEC2" } }), false],
    ["tipo errado (SCALAR)", () => glbPos(TRI, { acessor: { type: "SCALAR" } }), false],
    ["segunda primitiva SEM POSITION", () => glbPos(TRI, { json: { meshes: [{ name: "peca", primitives: [{ attributes: { POSITION: 0 }, mode: 4 }, { attributes: { NORMAL: 0 }, mode: 4 }] }] } }), false],
    ["POSITION aponta para acessor inexistente", () => glbPos(TRI, { json: { meshes: [{ name: "peca", primitives: [{ attributes: { POSITION: 7 } }] }] } }), false],
    ["malha sem primitivas", () => glbPos(TRI, { json: { meshes: [{ name: "peca", primitives: [] }] } }), false],
    ["limite declarado em dupla precisão que arredonda para o mesmo float32 (como os exportadores gravam)", () => glbPos([[0, 0, 0], [0.1, 0, 0], [0, 0.2, 0]], { min: [0, 0, 0], max: [0.1, 0.2, 0] }), true],
    ["limite declarado 1 unidade de float32 acima do real", () => glbPos([[0, 0, 0], [0.1, 0, 0], [0, 0.2, 0]], { min: [0, 0, 0], max: [0.1000001, 0.2, 0] }), false],
  ];
  for (const [nome, fazer, esperado] of casos) it(`${esperado ? "válido" : "INVÁLIDO"}: ${nome}`, () => { expect(lerGlb(fazer()).valido).toBe(esperado); });

  it("arquivo truncado e cabeçalho que mente sobre o tamanho", () => {
    const b = glbMinimo(caixa(), ["a"]);
    expect(lerGlb(b.subarray(0, b.length - 4)).valido).toBe(false);
    expect(lerGlb(b.subarray(0, 40)).valido).toBe(false);
    const sobra = Buffer.concat([b, Buffer.alloc(8)]); expect(lerGlb(sobra).valido).toBe(false);
    const alinh = Buffer.from(b); alinh.writeUInt32LE(b.readUInt32LE(12) + 2, 12); expect(lerGlb(alinh).valido).toBe(false);
  });
  it("bloco BIN com tamanho que não fecha com o arquivo, ou fora do alinhamento de 4", () => {
    const b = glbMinimo(caixa(), ["a"]), h = 20 + b.readUInt32LE(12);
    const t = Buffer.from(b); t.writeUInt32LE(b.readUInt32LE(h) - 4, h); expect(lerGlb(t).valido).toBe(false);
    const u = Buffer.from(b); u.writeUInt32LE(0x004e4943, h + 4); expect(lerGlb(u).valido).toBe(false);
  });
});

describe("o que está fora do perfil NÃO vira válido: fica 'não verificável' (e continua visualizável)", () => {
  const naoVerificavel: Array<[string, () => Buffer, RegExp]> = [
    ["buffer externo (uri)", () => glbPos(TRI, { json: { buffers: [{ byteLength: 64, uri: "externo.bin" }] } }), /buffer externo/],
    ["buffer embutido por endereço (data:)", () => glbPos(TRI, { json: { buffers: [{ byteLength: 64, uri: "data:application/octet-stream;base64,AAAA" }] } }), /buffer externo/],
    ["dois buffers", () => glbPos(TRI, { json: { buffers: [{ byteLength: 64 }, { byteLength: 8, uri: "x.bin" }] } }), /mais de um buffer/],
    ["acessor esparso (sparse)", () => glbPos(TRI, { acessor: { sparse: { count: 1, indices: { bufferView: 0, componentType: 5123 }, values: { bufferView: 0 } } } }), /esparso/],
    ["posições normalizadas", () => glbPos(TRI, { acessor: { normalized: true } }), /normalizad/],
    ["animação", () => glbPos(TRI, { json: { animations: [{ channels: [], samplers: [] }] } }), /animação/],
    ["esqueleto (skin)", () => glbPos(TRI, { json: { skins: [{ joints: [0] }] } }), /esqueleto/],
    ["extensão obrigatória", () => glbPos(TRI, { json: { extensionsRequired: ["KHR_mesh_quantization"] } }), /extensão obrigatória/],
    ["compressão Draco", () => glbPos(TRI, { json: { meshes: [{ primitives: [{ attributes: { POSITION: 0 }, extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: 0 } } } }] }] } }), /draco/i],
    ["compressão de visão (meshopt)", () => glbPos(TRI, { view: { extensions: { EXT_meshopt_compression: { buffer: 0, byteLength: 4, byteStride: 12, count: 1, mode: "ATTRIBUTES" } } } }), /meshopt/],
    ["alvos de morfologia (morph targets)", () => glbPos(TRI, { json: { meshes: [{ primitives: [{ attributes: { POSITION: 0 }, targets: [{ POSITION: 0 }] }] }] } }), /morfologia/],
    ["sem cena ativa", () => glbPos(TRI, { json: { scene: undefined } }), /cena ativa/],
  ];
  for (const [nome, fazer, motivo] of naoVerificavel) it(`${nome}`, () => {
    const r = lerGlb(fazer());
    expect(r.valido).toBe(false);
    so(() => { expect(r.estado).toBe("nao_verificavel"); expect(r.visualizavel).toBe(true); expect(r.motivo).toMatch(motivo); });
  });
  it("arquivo acima do limite de bytes ou JSON acima do limite: não verificável, nunca válido", () => so(() => {
    const b = glbMinimo(caixa(), ["a"]);
    expect(lerGlb(b, { limites: { maxBytes: 100 } }).estado).toBe("nao_verificavel");
    expect(lerGlb(b, { limites: { maxJsonBytes: 8 } }).estado).toBe("nao_verificavel");
    expect(lerGlb(b, { limites: { maxVertices: 3 } }).estado).toBe("nao_verificavel");
    expect(lerGlb(b, { limites: { maxNos: 0 } }).estado).toBe("nao_verificavel");
    expect(lerGlb(b, { limites: { maxAcessores: 0 } }).estado).toBe("nao_verificavel");
    expect(lerGlb(b).estado).toBe("verificado");
  }));
  it("o inválido de verdade continua inválido e NÃO visualizável", () => so(() => {
    const r = lerGlb(glbPos([[0, 0, 0], [25, 0, 0], [0, 10, 0]], { min: [0, 0, 0], max: [10, 10, 0] }));
    expect(r.estado).toBe("invalido"); expect(r.visualizavel).toBe(false);
  }));
});

describe("cena ativa, camadas reais, índices e transformações", () => {
  it("camada REAL é malha alcançável na cena, não nome: três nós para a mesma malha contam uma camada real", () => so(() => {
    const g = glbPos(TRI, { json: { scenes: [{ nodes: [0, 1, 2] }], nodes: [{ mesh: 0, name: "gengiva" }, { mesh: 0, name: "lente" }, { mesh: 0, name: "papila" }] } });
    const r = lerGlb(g);
    expect(r.valido).toBe(true); expect(r.camadas).toEqual(["gengiva", "lente", "papila"]); expect(r.camadasReais).toHaveLength(1); expect(r.camadasReais[0].nomes).toEqual(["gengiva", "lente", "papila"]);
  }));
  it("duas malhas distintas = duas camadas reais", () => so(() => {
    const r = lerGlb(glbMinimo(caixa(), ["gengiva", "lente"]));
    expect(r.camadasReais.map((c: any) => c.nome)).toEqual(["gengiva", "lente"]); expect(r.camadasReais.every((c: any) => c.triangulos === 12)).toBe(true);
  }));
  it("nó com nome mas FORA da cena ativa não conta como camada", () => so(() => {
    const g = glbPos(TRI, { json: { scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "visivel" }, { mesh: 0, name: "escondida" }] } });
    expect(lerGlb(g).camadas).toEqual(["visivel"]);
  }));
  it("nó filho alcançável conta; ciclo de nós é recusado", () => so(() => {
    const filho = glbPos(TRI, { json: { nodes: [{ name: "raiz", children: [1] }, { mesh: 0, name: "filho" }] } });
    expect(lerGlb(filho).camadas).toEqual(["raiz", "filho"]); expect(lerGlb(filho).camadasReais).toHaveLength(1);
    const ciclo = glbPos(TRI, { json: { nodes: [{ mesh: 0, name: "a", children: [1] }, { name: "b", children: [0] }] } });
    expect(lerGlb(ciclo).valido).toBe(true); // o ciclo é cortado ao visitar o nó pela segunda vez; a malha segue conferida
  }));
  it("cena que aponta para nó inexistente ou sem malha exibida é inválida", () => {
    expect(lerGlb(glbPos(TRI, { json: { scenes: [{ nodes: [9] }] } })).valido).toBe(false);
    expect(lerGlb(glbPos(TRI, { json: { nodes: [{ name: "vazio" }] } })).valido).toBe(false);
    expect(lerGlb(glbPos(TRI, { json: { scenes: [{ nodes: [] }] } })).valido).toBe(false);
  });
  it("transformação: translação, rotação, escala e matriz não identidade são sinalizadas; identidade não", () => so(() => {
    const com = (n: object) => lerGlb(glbPos(TRI, { json: { nodes: [{ mesh: 0, name: "p", ...n }] } })).temTransformacao;
    expect(com({ translation: [1, 0, 0] })).toBe(true); expect(com({ rotation: [0, 0, 0.7071, 0.7071] })).toBe(true); expect(com({ scale: [1000, 1000, 1000] })).toBe(true);
    expect(com({ matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1] })).toBe(true);
    expect(com({ translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] })).toBe(false); expect(com({})).toBe(false);
  }));
  it("índices de 8, 16 e 32 bits válidos; índice fora do intervalo e quantidade não múltipla de 3 são recusados", () => {
    const comIndices = (tipo: number, tam: number, valores: number[], extra: Record<string, unknown> = {}) => {
      const pos = Buffer.alloc(36); TRI.forEach((v, i) => v.forEach((c, k) => pos.writeFloatLE(c, i * 12 + k * 4)));
      const idx = Buffer.alloc(((valores.length * tam + 3) & ~3)); valores.forEach((x, i) => (tam === 1 ? idx.writeUInt8(x, i) : tam === 2 ? idx.writeUInt16LE(x, i * 2) : idx.writeUInt32LE(x, i * 4)));
      return glbBruto(jsonGlb({ buffers: [{ byteLength: 36 + idx.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: idx.length }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [10, 10, 0] }, { bufferView: 1, componentType: tipo, count: valores.length, type: "SCALAR", ...extra }],
        meshes: [{ name: "peca", primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }] }), Buffer.concat([pos, idx]));
    };
    for (const [tipo, tam] of [[5121, 1], [5123, 2], [5125, 4]] as const) { const r = lerGlb(comIndices(tipo, tam, [0, 1, 2])); expect(r.valido).toBe(true); so(() => expect(r.triangulos).toBe(1)); }
    expect(lerGlb(comIndices(5125, 4, [0, 1, 7])).valido).toBe(false);
    expect(lerGlb(comIndices(5123, 2, [0, 1, 2, 0])).valido).toBe(false);
    expect(lerGlb(comIndices(5126, 4, [0, 1, 2])).valido).toBe(false);
    so(() => expect(lerGlb(comIndices(5125, 4, [0, 1, 2], { sparse: { count: 1 } })).estado).toBe("nao_verificavel"));
  });
  it("triângulos devolvidos (para comparar superfície) acompanham os vértices reais e os índices", () => so(() => {
    const r = lerGlb(glbMinimo(caixa([0, 0, 0], [2, 2, 2]), ["a"]), { incluirTriangulos: true });
    expect(r.malhas).toHaveLength(1); expect(r.malhas[0].triangulos).toHaveLength(12 * 9);
    expect(lerGlb(paraGlb(caixa([0, 0, 0], [2, 2, 2]), "x"), { incluirTriangulos: true }).malhas[0].triangulos).toHaveLength(12 * 9);
    expect(lerGlb(glbMinimo(caixa(), ["a"])).malhas).toBeUndefined();
  }));
  it("caixa devolvida vem dos vértices reais, e a grade interior (vértices que não são extremos) também é lida", () => so(() => {
    const r = lerGlb(glbMinimo(caixaGrade([0, 0, 0], [10, 8, 6], 4), ["a"]));
    expect(r.caixa.min).toEqual([0, 0, 0]); expect(r.caixa.max).toEqual([10, 8, 6]); expect(r.triangulos).toBe(6 * 4 * 4 * 2);
  }));
});
