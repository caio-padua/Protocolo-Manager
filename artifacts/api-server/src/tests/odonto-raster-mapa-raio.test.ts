/**
 * Delta MASTERMIND-2412: raster-labial (componente), mapaEspessuraFrontal integrado (PNG real e sintético) e espessura-raio-3d (CANDIDATO, só teste unitário).
 * Sem rede, sem banco, sem custo. A medição por raio 3D NÃO é medição anatômica: aqui só se prova a matemática sobre fixtures analíticas.
 */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { PNG } from "pngjs";
import { combinarVisibilidade, rasterizarTriangulo, VISIBILIDADE, type Tri3, type VisitaRaster } from "../lib/odonto-ia/raster-labial";
import { FIXTURES_RAIO_ESPESSURA as F, medirEspessuraPorRaio, type V3 } from "../lib/odonto-ia/espessura-raio-3d";
import { LEGENDA_MAPA_RECEITA, mapaEspessuraFrontal, separarDentes, construirLente, type Lente, type Regiao } from "../lib/odonto-ia/lente-real";
import { extrairUpperDoZip } from "../lib/odonto-ia/estudo-real-e1";
import { lerStlBinario } from "../lib/odonto/segmentacao-arcada";

const grid = (o: Partial<{ x0: number; z0: number; pxPorMm: number; width: number; height: number }> = {}) => ({ x0: 0, z0: 0, pxPorMm: 1, width: 10, height: 10, ...o });
const coletar = (t: Tri3, g = grid()) => { const v: VisitaRaster[] = []; rasterizarTriangulo(t, g, (p) => v.push(p)); return v; };

describe("determinístico: raster-labial", () => {
  it("centros de pixel e profundidade interpolada", () => {
    const v = coletar([[0, 0, 0], [10, 10, 0], [0, 0, 10]]);
    expect(v.length).toBeGreaterThan(30);
    for (const p of v) { expect(p.x * 0 + p.y).toBeCloseTo(p.x, 6); expect(p.x % 1).toBeCloseTo(0.5, 9); expect(p.z % 1).toBeCloseTo(0.5, 9); } // y = x neste triângulo (plano inclinado)
  });
  it("seis permutações dos vértices visitam os mesmos pixels com a mesma profundidade", () => {
    const [a, b, c] = [[0.3, 1, 0.2], [9.1, 4, 1.4], [3.3, 7, 8.8]] as unknown as [V3, V3, V3];
    const ref = new Map(coletar([a, b, c]).map((p) => [p.index, p.y]));
    for (const t of [[a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a]] as Tri3[]) { const m = new Map(coletar(t).map((p) => [p.index, p.y])); expect([...m.keys()].sort()).toEqual([...ref.keys()].sort()); for (const [k, y] of ref) expect(m.get(k)!).toBeCloseTo(y, 9); }
  });
  it("recorte de grade: nenhum índice fora da imagem", () => { const v = coletar([[-5, 0, -5], [30, 1, -5], [5, 2, 30]]); expect(v.every((p) => p.index >= 0 && p.index < 100)).toBe(true); expect(v.length).toBeGreaterThan(0); });
  it("degenerado, fora da grade e valores não finitos não visitam nada", () => {
    expect(coletar([[1, 0, 1], [2, 0, 2], [3, 0, 3]])).toEqual([]);
    expect(coletar([[50, 0, 50], [60, 0, 50], [55, 0, 60]])).toEqual([]);
    expect(coletar([[0, 0, 0], [NaN, 0, 5], [5, 0, 5]])).toEqual([]); expect(coletar([[0, 0, 0], [5, Infinity, 5], [0, 0, 5]])).toEqual([]);
    expect(coletar([[0, 0, 0], [5, 0, 0], [0, 0, 5]], grid({ pxPorMm: 0 }))).toEqual([]);
  });
  it("oclusão, ausência e empate; invariância à troca A/B", () => {
    const A = Float64Array.of(1, 2, Infinity, Infinity, 1), B = Float64Array.of(2, 1, 5, Infinity, 1.04);
    const ab = combinarVisibilidade(A, B, 0.05), ba = combinarVisibilidade(B, A, 0.05);
    expect([...ab]).toEqual([VISIBILIDADE.A_NA_FRENTE, VISIBILIDADE.B_NA_FRENTE, VISIBILIDADE.B_NA_FRENTE, VISIBILIDADE.NENHUM, VISIBILIDADE.EMPATE_ABSTER]);
    const troca = (x: number) => (x === VISIBILIDADE.A_NA_FRENTE ? VISIBILIDADE.B_NA_FRENTE : x === VISIBILIDADE.B_NA_FRENTE ? VISIBILIDADE.A_NA_FRENTE : x);
    expect([...ba]).toEqual([...ab].map(troca));
  });
  it("validação: -Infinity e NaN não são ausência; tamanhos e eps inválidos recusados", () => {
    expect(() => combinarVisibilidade(Float64Array.of(-Infinity), Float64Array.of(1), 0.1)).toThrow(RangeError);
    expect(() => combinarVisibilidade(Float64Array.of(NaN), Float64Array.of(1), 0.1)).toThrow(RangeError);
    expect(() => combinarVisibilidade(Float64Array.of(1), Float64Array.of(1, 2), 0.1)).toThrow(RangeError);
    expect(() => combinarVisibilidade(Float64Array.of(1), Float64Array.of(1), -1)).toThrow(RangeError);
  });
  it("unidade física: origem deslocada e escala 4 px/mm", () => {
    const v = coletar([[10, 0, 20], [14, 0, 20], [10, 0, 24]], grid({ x0: 10, z0: 20, pxPorMm: 4, width: 16, height: 16 }));
    expect(v.length).toBeGreaterThan(40); for (const p of v) { expect(p.x).toBeGreaterThan(10); expect(p.x).toBeLessThan(14); expect((p.x - 10) * 4 % 1).toBeCloseTo(0.5, 9); }
  });
});

// ---- mapa integrado (malha sintética mínima) ----
const quad = (y: number, x0: number, x1: number, z0: number, z1: number): Array<[V3, V3, V3]> => [[[x0, y, z0], [x1, y, z0], [x1, y, z1]], [[x0, y, z0], [x1, y, z1], [x0, y, z1]]];
const malha = (t: Array<[V3, V3, V3]>) => ({ n: t.length, pos: Float32Array.from(t.flat(2)) });
const regiao = (fdi: 11 | 21): Regiao => ({ fdi, tris: [], labiais: [], zMin: 0, zMax: 10 });
const lenteSint = (fdi: 11 | 21, externa: Array<[V3, V3, V3]>): Lente => ({ fdi, externa: externa as unknown as Lente["externa"], interna: [], casca: externa as unknown as Lente["casca"], stl: Buffer.alloc(0), glb: Buffer.alloc(0), receita: { espessuraCervicalMm: 0.3, espessuraMeioMm: 0.5, espessuraIncisalMm: 0.7 }, contornoArestas: 0, triangulosDescartados: 0 });
const px = (png: Buffer, x: number, z: number) => { const im = PNG.sync.read(png); const X = Math.round((x + 24) * 22), Y = im.height - 1 - Math.round((z + 2) * 22); const o = (Y * im.width + X) * 4; return [im.data[o]!, im.data[o + 1]!, im.data[o + 2]!]; };
describe("determinístico: mapaEspessuraFrontal integrado", () => {
  const arcada = malha(quad(-10, -20, 20, -1, 13));
  it("lente na frente aparece colorida; lente atrás da arcada fica cinza; empate dentro da tolerância fica amarelo", () => {
    const frente = mapaEspessuraFrontal(arcada, [lenteSint(11, quad(-10.5, -5, 0, 1, 9))], { 11: regiao(11), 21: regiao(21) });
    const c = px(frente.png, -2.5, 5); expect(c[2]).toBeGreaterThan(c[0]); // azulada (receita fina), não cinza
    const atras = mapaEspessuraFrontal(arcada, [lenteSint(11, quad(-9.5, -5, 0, 1, 9))], { 11: regiao(11), 21: regiao(21) });
    const g = px(atras.png, -2.5, 5); expect(Math.abs(g[0]! - g[2]!)).toBeLessThan(3); expect(g[0]).toBeGreaterThan(100);
    const empate = mapaEspessuraFrontal(arcada, [lenteSint(11, quad(-10.02, -5, 0, 1, 9))], { 11: regiao(11), 21: regiao(21) });
    expect(px(empate.png, -2.5, 5)).toEqual([255, 220, 0]);
  });
  it("empate entre dentes é invariante à ordem das lentes", () => {
    const a = lenteSint(11, quad(-10.5, -5, 2, 1, 9)), b = lenteSint(21, quad(-10.5, 0, 5, 1, 9)), R = { 11: regiao(11), 21: regiao(21) };
    expect(mapaEspessuraFrontal(arcada, [a, b], R).png.equals(mapaEspessuraFrontal(arcada, [b, a], R).png)).toBe(true);
    expect(px(mapaEspessuraFrontal(arcada, [a, b], R).png, 1, 5)).toEqual([255, 220, 0]); // sobreposição 0 a 2 mm: duas lentes à mesma profundidade
  });
  it("a legenda diz que a cor é espessura SOLICITADA e que NÃO é medição", () => {
    expect(LEGENDA_MAPA_RECEITA).toMatch(/NAO E MEDICAO REAL DE ESPESSURA/); expect(LEGENDA_MAPA_RECEITA).toMatch(/RECEITA solicitada/);
    expect(mapaEspessuraFrontal(arcada, [], { 11: regiao(11), 21: regiao(21) }).legenda).toBe(LEGENDA_MAPA_RECEITA);
  });
  it("uma lente por dente: duplicada é recusada", () => { expect(() => mapaEspessuraFrontal(arcada, [lenteSint(11, quad(-10.5, -5, 0, 1, 9)), lenteSint(11, quad(-10.5, 0, 5, 1, 9))], { 11: regiao(11), 21: regiao(21) })).toThrow(/uma lente por dente/i); });
});
const ZIP = "/home/runner/workspace/attached_assets/19555_1795810357523_CAIO_HENRIQUE_FERNANDES_STL_(1)_(2)_1798149606566.zip";
describe.skipIf(!existsSync(ZIP))("determinístico: mapa sobre o STL real da ficha 1924", () => {
  const m = lerStlBinario(extrairUpperDoZip(ZIP)), r = separarDentes(m), rec = { espessuraCervicalMm: 0.3, espessuraMeioMm: 0.5, espessuraIncisalMm: 0.6 };
  const lentes = [construirLente(r[11], rec, "t"), construirLente(r[21], rec, "t")];
  it("PNG verdadeiro, lente visível, repetível e invariante à ordem das lentes", () => {
    const a = mapaEspessuraFrontal(m, lentes, r), b = mapaEspessuraFrontal(m, [lentes[1]!, lentes[0]!], r), c = mapaEspessuraFrontal(m, lentes, r);
    const im = PNG.sync.read(a.png); expect(im.width).toBe(1056); expect(a.png.equals(b.png)).toBe(true); expect(a.png.equals(c.png)).toBe(true);
    let azuis = 0, amarelos = 0; for (let i = 0; i < im.data.length; i += 4) { if (im.data[i + 2]! > im.data[i]! + 40) azuis++; if (im.data[i] === 255 && im.data[i + 1] === 220 && im.data[i + 2] === 0) amarelos++; }
    expect(azuis).toBeGreaterThan(20_000); expect(amarelos).toBeLessThan(azuis / 50);
  });
});

describe("determinístico: espessura-raio-3d (candidato; não é medição anatômica)", () => {
  const medir = (f: { origem: V3; direcao: V3; externa: readonly Tri3[] }) => medirEspessuraPorRaio(f.origem, f.direcao, f.externa);
  it("plano 0,4 mm em ponto interior", () => { const r = medir(F.plana04MmInteriorSeparado); expect(r.status).toBe("medido"); if (r.status === "medido") expect(r.distanciaMm).toBeCloseTo(0.4, 9); });
  it("ponto sobre a aresta da diagonal: abstém ou mede sem ambiguidade; jamais valor errado", () => { const r = medir(F.plana04Mm); if (r.status === "medido") expect(r.distanciaMm).toBeCloseTo(0.4, 9); else expect(r.motivo).toBe("GRAZING_OU_ARESTA_AMBIGUA"); });
  it("sem cruzamento, superfície atrás e direção não normalizada", () => {
    const s = medirEspessuraPorRaio([0, 0, 0], [0, 1, 0], [[[20, 1, 20], [30, 1, 20], [25, 1, 30]]]); expect(s.status === "abster" && s.motivo).toBe("SEM_INTERSECAO");
    const atras = medir(F.semIntersecao); expect(atras.status === "abster" && atras.motivo).toBe("DISTANCIA_NAO_POSITIVA"); // a fixture "semIntersecao" do Gemini fica ATRAS da origem (y=-2): o módulo a trata como distância não positiva, não como "sem interseção"
    const i = medir(F.superficieInvertida); expect(i.status === "abster" && i.motivo).toBe("DISTANCIA_NAO_POSITIVA");
    const d = medirEspessuraPorRaio([0, 0, 0], [0, 2, 0], F.plana04Mm.externa); expect(d.status === "abster" && d.motivo).toBe("ENTRADA_INVALIDA");
  });
  it("dois cruzamentos interiores próximos abstêm", () => { const r = medir(F.duasIntersecoes); expect(r.status === "abster" && r.motivo).toBe("MULTIPLAS_INTERSECOES_AMBIGUAS"); });
  it("cruzamentos separados: distância da primeira face, em qualquer ordem", () => {
    const ext = F.plana04MmInteriorSeparado.externa, longe: Tri3[] = [[[-5, 0.8, -5], [5, 0.8, -5], [5, 0.8, 5]], [[-5, 0.8, -5], [5, 0.8, 5], [-5, 0.8, 5]]];
    for (const lista of [[...ext, ...longe], [...longe, ...ext]]) { const r = medirEspessuraPorRaio([1, 0, 0], [0, 1, 0], lista); expect(r.status).toBe("medido"); if (r.status === "medido") expect(r.distanciaMm).toBeCloseTo(0.4, 9); }
  });
  it("raio oblíquo mede distância 3D, não a diferença de Y", () => { const r = medirEspessuraPorRaio([0.3, 0, 0], [0.6, 0.8, 0], F.plana04Mm.externa); expect(r.status).toBe("medido"); if (r.status === "medido") expect(r.distanciaMm).toBeCloseTo(0.5, 9); });
  it("aresta próxima antes de hit posterior: abstém, não mede longe", () => { const r = medir(F.bordaProximaAntesDeHitPosterior); expect(r.status === "abster" && r.motivo).toBe("GRAZING_OU_ARESTA_AMBIGUA"); });
  it("tolerância inválida não gera medição", () => {
    for (const o of [{ epsBorda: 0.5 }, { tMin: 2, tMax: 1 }, { epsArea: 0 }, { epsAgrupamentoMm: -1 }]) { const r = medirEspessuraPorRaio([1, 0, 0], [0, 1, 0], F.plana04Mm.externa, o); expect(r.status === "abster" && r.motivo).toBe("ENTRADA_INVALIDA"); }
  });
  it("degenerado e não finito", () => {
    const deg = medirEspessuraPorRaio([0, 0, 0], [0, 1, 0], [[[0, 1, 0], [1, 1, 0], [2, 1, 0]]]); expect(deg.status === "abster" && deg.motivo).toBe("TRIANGULO_DEGENERADO");
    expect(medirEspessuraPorRaio([NaN, 0, 0], [0, 1, 0], F.plana04Mm.externa).status).toBe("abster");
  });
  it("borda de triângulo posterior não invalida o hit anterior", () => {
    const post: Tri3 = [[-5, 0.8, 0], [5, 0.8, 0], [0, 0.8, 5]]; const r = medirEspessuraPorRaio([1, 0, 0], [0, 1, 0], [...F.plana04MmInteriorSeparado.externa, post]);
    expect(r.status).toBe("medido"); if (r.status === "medido") expect(r.distanciaMm).toBeCloseTo(0.4, 9);
  });
  it("interior do plano triangulado fora da diagonal, nos dois triângulos", () => { for (const o of [[3, 0, -2], [-3, 0, 2]] as V3[]) { const r = medirEspessuraPorRaio(o, [0, 1, 0], F.plana04Mm.externa); expect(r.status).toBe("medido"); if (r.status === "medido") expect(r.distanciaMm).toBeCloseTo(0.4, 9); } });
});
