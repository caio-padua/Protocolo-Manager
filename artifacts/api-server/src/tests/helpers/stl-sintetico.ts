// Arquivos 3D 100% sintéticos e de verdade conhecida (PX-ODONTO-08, E1): cubos com medida exata, em STL binário, STL ASCII e GLB mínimo.
export type V3 = [number, number, number];
export type Tri = [V3, V3, V3];

/** Sólido de 6 faces a partir de 8 vértices (0-3 base, 4-7 topo, na ordem do retângulo). Normais para fora; `invertido` vira do avesso (volume negativo). */
export function hexaedro(V: V3[], invertido = false): Tri[] {
  const F: [number, number, number][] = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
  return F.map(([a, b, c]) => (invertido ? [V[a]!, V[c]!, V[b]!] : [V[a]!, V[b]!, V[c]!]) as Tri);
}
/** Caixa de arestas `d` (mm) com o canto mínimo em `o` (volume positivo = produto das arestas). */
export function caixa(o: V3 = [0, 0, 0], d: V3 = [10, 10, 10], invertido = false): Tri[] {
  const [x, y, z] = o, [dx, dy, dz] = d;
  return hexaedro([[x, y, z], [x + dx, y, z], [x + dx, y + dy, z], [x, y + dy, z], [x, y, z + dz], [x + dx, y, z + dz], [x + dx, y + dy, z + dz], [x, y + dy, z + dz]], invertido);
}
/** Cubo de aresta `lado` (mm) com o canto mínimo em `o`. */
export const cubo = (o: V3 = [0, 0, 0], lado = 10, invertido = false): Tri[] => caixa(o, [lado, lado, lado], invertido);
const normal = (t: Tri): V3 => {
  const u = [t[1][0] - t[0][0], t[1][1] - t[0][1], t[1][2] - t[0][2]], v = [t[2][0] - t[0][0], t[2][1] - t[0][1], t[2][2] - t[0][2]];
  const n: V3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; const l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};

export function stlBinario(tris: Tri[], cabecalho = "PAX sintetico", atributo = 0): Buffer {
  const b = Buffer.alloc(84 + tris.length * 50);
  b.write(cabecalho.slice(0, 79), 0, "latin1"); b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => { const o = 84 + i * 50; [...normal(t), ...t.flat()].forEach((x, k) => b.writeFloatLE(x, o + k * 4)); b.writeUInt16LE(atributo, o + 48); });
  return b;
}
export function stlAscii(tris: Tri[], opcoes: { nome?: string; eol?: string; maiusculas?: boolean; cientifica?: boolean; bom?: boolean } = {}): Buffer {
  const eol = opcoes.eol ?? "\n", K = (s: string) => (opcoes.maiusculas ? s.toUpperCase() : s);
  const n = (x: number) => (opcoes.cientifica ? x.toExponential(6) : String(x));
  const nome = opcoes.nome ?? "sintetico";
  const l = [`${K("solid")} ${nome}`];
  for (const t of tris) {
    l.push(`  ${K("facet normal")} ${normal(t).map(n).join(" ")}`, `    ${K("outer loop")}`);
    for (const p of t) l.push(`      ${K("vertex")} ${p.map(n).join(" ")}`);
    l.push(`    ${K("endloop")}`, `  ${K("endfacet")}`);
  }
  l.push(`${K("endsolid")} ${nome}`);
  return Buffer.concat([opcoes.bom ? Buffer.from([0xef, 0xbb, 0xbf]) : Buffer.alloc(0), Buffer.from(l.join(eol) + eol, "latin1")]);
}

/** GLB mínimo (glTF 2.0 binário): só posições, com caixa declarada. `camadas` vira UMA MALHA por nó nomeado (camadas reais; todas apontam para as mesmas posições). */
export function glbMinimo(tris: Tri[], camadas: string[] = ["gengiva"], opcoes: { escala?: number; transformacao?: boolean } = {}): Buffer {
  if (opcoes.escala !== undefined) tris = tris.map((t) => t.map((v) => v.map((c) => c * opcoes.escala!)) as unknown as Tri);
  const pos = new Float32Array(tris.length * 9); const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  tris.forEach((t, i) => t.forEach((v, j) => v.forEach((c, k) => { pos[i * 9 + j * 3 + k] = c; min[k] = Math.min(min[k]!, c); max[k] = Math.max(max[k]!, c); })));
  const bin = Buffer.from(pos.buffer);
  const json = {
    asset: { version: "2.0", generator: "PAX sintetico" }, scene: 0, scenes: [{ nodes: camadas.map((_, i) => i) }],
    nodes: camadas.map((nome, i) => ({ mesh: i, name: nome, ...(opcoes.transformacao ? { translation: [1, 0, 0] } : {}) })),
    meshes: camadas.map((nome) => ({ name: nome, primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] })),
    buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: tris.length * 3, type: "VEC3", min, max }],
  };
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc(((j.length + 3) & ~3) - j.length, 0x20)]);
  const b = Buffer.concat([bin, Buffer.alloc(((bin.length + 3) & ~3) - bin.length, 0)]);
  const h = Buffer.alloc(12); h.write("glTF", 0, "ascii"); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(j.length, 0); c1.write("JSON", 4, "ascii");
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(b.length, 0); c2.write("BIN\0", 4, "latin1");
  return Buffer.concat([h, c1, j, c2, b]);
}

/** Caixa cuja face de cima e de baixo é uma grade n x n (vértices INTERIORES que não são extremos da caixa). Fechada, normais para fora. */
export function caixaGrade(o: V3 = [0, 0, 0], d: V3 = [10, 10, 10], n = 4): Tri[] {
  const out: Tri[] = [];
  const P = (u: number, v: number, w: number): V3 => [o[0] + d[0] * u, o[1] + d[1] * v, o[2] + d[2] * w];
  const face = (f: (a: number, b: number) => V3, inverte: boolean) => {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = f(i / n, j / n), b = f((i + 1) / n, j / n), c = f((i + 1) / n, (j + 1) / n), e = f(i / n, (j + 1) / n);
      if (inverte) out.push([a, c, b], [a, e, c]); else out.push([a, b, c], [a, c, e]);
    }
  };
  face((a, b) => P(a, b, 0), true); face((a, b) => P(a, b, 1), false);
  face((a, b) => P(a, 0, b), false); face((a, b) => P(a, 1, b), true);
  face((a, b) => P(0, a, b), true); face((a, b) => P(1, a, b), false);
  return out;
}
/** Cunha assimétrica (alturas diferentes nas quatro quinas de cima): o espelho dela NÃO coincide com ela mesma. */
export function cunha(o: V3 = [0, 0, 0], d: V3 = [8, 6, 1]): Tri[] {
  const [x, y, z] = o, [dx, dy, dz] = d;
  return hexaedro([[x, y, z], [x + dx, y, z], [x + dx, y + dy, z], [x, y + dy, z], [x, y, z + dz * 0.2], [x + dx, y, z + dz], [x + dx, y + dy, z + dz * 0.6], [x, y + dy, z + dz * 0.2]]);
}
/** Aplica uma função aos vértices (mover, espelhar, mudar escala) devolvendo novos triângulos. */
export const mapearVertices = (tris: Tri[], f: (v: V3) => V3): Tri[] => tris.map((t) => [f(t[0]), f(t[1]), f(t[2])] as Tri);

/** Monta um GLB a partir de um JSON e de um bloco BIN já prontos (JSON e BIN preenchidos para múltiplo de 4). `semBin` gera um GLB só com o bloco JSON. */
export function glbBruto(json: unknown, bin: Buffer, opcoes: { semBin?: boolean } = {}): Buffer {
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc(((j.length + 3) & ~3) - j.length, 0x20)]);
  const b = Buffer.concat([bin, Buffer.alloc(((bin.length + 3) & ~3) - bin.length, 0)]);
  const h = Buffer.alloc(12); h.write("glTF", 0, "ascii"); h.writeUInt32LE(2, 4);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(j.length, 0); c1.write("JSON", 4, "ascii");
  if (opcoes.semBin) { h.writeUInt32LE(12 + 8 + j.length, 8); return Buffer.concat([h, c1, j]); }
  h.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(b.length, 0); c2.write("BIN\0", 4, "latin1");
  return Buffer.concat([h, c1, j, c2, b]);
}
/** Cabeça padrão de um GLB de uma malha, com os acessores/visões que o teste quiser trocar. */
export const jsonGlb = (extra: Record<string, unknown> = {}) => ({
  asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "peca" }],
  meshes: [{ name: "peca", primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] }], ...extra,
});
