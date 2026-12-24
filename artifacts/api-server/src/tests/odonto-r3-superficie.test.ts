import { describe, expect, it } from "vitest";
import { compararSuperficies, type DesvioMedido } from "../lib/odonto/distancia-superficies";
import { lerGlb } from "../lib/odonto/glb-leitura";
import { triangulosDoStl } from "../lib/odonto/espessura-stl";
import { caixa, caixaGrade, cunha, glbMinimo, mapearVertices, stlBinario, type Tri, type V3 } from "./helpers/stl-sintetico";

/**
 * PX-ODONTO-08-R3, item 2 (parte "superfície"): caixa idêntica NÃO prova superfície igual.
 * Sintético, sem banco. Cada forma tem verdade conhecida (deslocamento em milímetros).
 */
const flat = (t: Tri[]): Float64Array => Float64Array.from(t.flat(2));
const medido = (r: ReturnType<typeof compararSuperficies>): DesvioMedido => { expect(r.medido).toBe(true); return r as DesvioMedido; };
const BASE = caixaGrade([0, 0, 0], [10, 8, 6], 4);
const caixaDe = (t: Tri[]) => { const f = t.flat(2); return [0, 1, 2].map((k) => [Math.min(...f.filter((_, i) => i % 3 === k)), Math.max(...f.filter((_, i) => i % 3 === k))]); };

describe("distância bidirecional entre superfícies", () => {
  it("a mesma superfície dá zero, nos dois sentidos", () => {
    const r = medido(compararSuperficies(flat(BASE), flat(BASE)));
    expect(r.maximoMm).toBeCloseTo(0, 9); expect(r.p95Mm).toBeCloseTo(0, 9); expect(r.mediaMm).toBeCloseTo(0, 9);
  });
  it("a MESMA forma triangulada de outro jeito (caixa simples x caixa em grade) dá zero: triangulação não é forma", () => {
    const r = medido(compararSuperficies(flat(caixa([0, 0, 0], [10, 8, 6])), flat(BASE)));
    expect(r.maximoMm).toBeCloseTo(0, 6);
  });
  it("vértice INTERIOR deslocado 1,5 mm com os extremos (e a caixa) idênticos: a caixa não vê, a superfície vê", () => {
    // (5, 4, 6) é interior da face de cima (grade 4x4 com passo 2,5 x 2): sobe 1,5 mm para fora; a caixa do sólido NÃO é a mesma (z passa de 6 para 7,5),
    // então o deslocamento é para DENTRO: desce 1,5 mm e a caixa continua exatamente igual.
    const alvo = (v: V3) => v[0] === 5 && v[1] === 4 && v[2] === 6;
    const movido = mapearVertices(BASE, (v) => (alvo(v) ? [v[0], v[1], v[2] - 1.5] : v));
    expect(caixaDe(movido)).toEqual(caixaDe(BASE)); // caixa idêntica: a conferência por caixa aprovaria
    const r = medido(compararSuperficies(flat(BASE), flat(movido)));
    expect(r.maximoMm).toBeGreaterThan(1.0); expect(r.maximoMm).toBeLessThanOrEqual(1.5 + 1e-9);
    expect(r.mapa[0]!.maximoMm).toBeCloseTo(r.maximoMm, 9);
    expect(r.mapa[0]!.centroMm[2]).toBeGreaterThan(4.5); // o pior ponto do mapa está na face de cima, onde o vértice foi movido
  });
  it("o deslocamento tangente (dentro do próprio plano) não muda a superfície e dá zero", () => {
    const alvo = (v: V3) => v[0] === 5 && v[1] === 4 && v[2] === 6;
    const deslizado = mapearVertices(BASE, (v) => (alvo(v) ? [v[0] + 0.4, v[1] - 0.3, v[2]] : v));
    expect(medido(compararSuperficies(flat(BASE), flat(deslizado))).maximoMm).toBeLessThan(1e-6);
  });
  it("peça ESPELHADA (formas assimétricas): mesma caixa, superfície diferente", () => {
    const peca = cunha([0, 0, 0], [8, 6, 4]);
    const espelho = mapearVertices(peca, (v) => [8 - v[0], v[1], v[2]]);
    expect(caixaDe(espelho)).toEqual(caixaDe(peca));
    const r = medido(compararSuperficies(flat(peca), flat(espelho)));
    expect(r.maximoMm).toBeGreaterThan(2.0);
    expect(medido(compararSuperficies(flat(peca), flat(peca))).maximoMm).toBeCloseTo(0, 9);
  });
  it("erro de escala de 1000x (metros no lugar de milímetros) aparece como desvio enorme", () => {
    const grande = mapearVertices(BASE, (v) => [v[0] * 1000, v[1] * 1000, v[2] * 1000]);
    expect(medido(compararSuperficies(flat(BASE), flat(grande))).maximoMm).toBeGreaterThan(5000);
  });
  it("escala de 5% a mais (peça um pouco maior): desvio proporcional, igual ao deslocamento do canto", () => {
    const maior = mapearVertices(BASE, (v) => [v[0] * 1.05, v[1] * 1.05, v[2] * 1.05]);
    const r = medido(compararSuperficies(flat(BASE), flat(maior)));
    expect(r.maximoMm).toBeCloseTo(Math.hypot(0.5, 0.4, 0.3), 6); // o canto (10, 8, 6) vai para (10,5, 8,4, 6,3)
  });
  it("uma face a menos na outra superfície (malha aberta): o sentido A->B ou B->A acusa a lacuna", () => {
    const aberta = BASE.slice(0, BASE.length - 32); // tira a última face (4x4x2 = 32 triângulos)
    const r = medido(compararSuperficies(flat(BASE), flat(aberta)));
    expect(r.maximoMm).toBeCloseTo(3, 6); // o centro da face removida (10, 4, 3) está a 3 mm da face de cima ou de baixo
    expect(Math.max(r.maximoABMm, r.maximoBAMm)).toBe(r.maximoMm);
  });
  it("é simétrica e determinística: A contra B dá o mesmo que B contra A, e repetir dá o mesmo resultado", () => {
    const b = mapearVertices(BASE, (v) => (v[0] === 5 && v[1] === 4 && v[2] === 6 ? [v[0], v[1], v[2] - 1] : v));
    const x = medido(compararSuperficies(flat(BASE), flat(b))), y = medido(compararSuperficies(flat(b), flat(BASE))), z = medido(compararSuperficies(flat(BASE), flat(b)));
    expect(x.maximoMm).toBeCloseTo(y.maximoMm, 12); expect(x.p95Mm).toBeCloseTo(y.p95Mm, 12); expect(x.mediaMm).toBeCloseTo(y.mediaMm, 12);
    expect(JSON.stringify(z)).toBe(JSON.stringify(x));
  });
  it("um ponto isolado ruim sobe o máximo mas não o percentil 95: os dois números são entregues", () => {
    const b = mapearVertices(BASE, (v) => (v[0] === 5 && v[1] === 4 && v[2] === 6 ? [v[0], v[1], v[2] - 1.2] : v));
    const r = medido(compararSuperficies(flat(BASE), flat(b)));
    expect(r.maximoMm).toBeGreaterThan(1.0); expect(r.p95Mm).toBeLessThan(0.3);
  });
  it("GLB real lido do arquivo contra STL real lido do arquivo: forma igual dá zero; vértice interior movido no GLB é acusado", () => {
    const stl = triangulosDoStl(stlBinario(BASE))!;
    const glbBom = lerGlb(glbMinimo(BASE, ["a"]), { incluirTriangulos: true }), glbMau = lerGlb(glbMinimo(mapearVertices(BASE, (v) => (v[0] === 5 && v[1] === 4 && v[2] === 6 ? [v[0], v[1], v[2] - 1.5] : v)), ["a"]), { incluirTriangulos: true });
    expect(glbBom.valido && glbMau.valido).toBe(true); // o GLB mau é um GLB VÁLIDO e com a mesma caixa: só a superfície o denuncia
    expect(glbBom.caixa).toEqual(glbMau.caixa);
    expect(medido(compararSuperficies(glbBom.malhas![0]!.triangulos, stl)).maximoMm).toBeLessThan(1e-5);
    expect(medido(compararSuperficies(glbMau.malhas![0]!.triangulos, stl)).maximoMm).toBeGreaterThan(1.0);
  });
  it("limites: superfície vazia, triângulos demais, orçamento de amostras curto, mapa fora de 1 a 32, coordenada não finita, sem extensão", () => {
    const f = flat(BASE);
    expect(compararSuperficies(new Float64Array(0), f).medido).toBe(false);
    expect(compararSuperficies(new Float64Array(10), f).medido).toBe(false);
    expect((compararSuperficies(f, f, { triangulosMax: 10 }) as any).motivo).toMatch(/mais de 10 triângulos/);
    expect((compararSuperficies(f, f, { amostrasMax: 5 }) as any).motivo).toMatch(/limite de amostras/);
    expect((compararSuperficies(f, f, { celulasMapa: 0 }) as any).motivo).toMatch(/mapa/);
    expect((compararSuperficies(f, f, { celulasMapa: 33 }) as any).motivo).toMatch(/mapa/);
    const nan = Float64Array.from(f); nan[4] = NaN; expect((compararSuperficies(nan, f) as any).motivo).toMatch(/não finita/);
    expect((compararSuperficies(new Float64Array(9), f) as any).medido).toBe(false); // um triângulo de área e extensão zero
  });
  it("mapa de desvios: no máximo 64 células, piores primeiro, e as amostras de cada célula são contadas", () => {
    const r = medido(compararSuperficies(flat(BASE), flat(mapearVertices(BASE, (v) => [v[0] * 1.1, v[1] * 1.1, v[2] * 1.1])), { celulasMapa: 10 }));
    expect(r.mapa.length).toBeLessThanOrEqual(64); expect(r.mapa.length).toBeGreaterThan(1);
    for (let i = 1; i < r.mapa.length; i++) expect(r.mapa[i - 1]!.maximoMm).toBeGreaterThanOrEqual(r.mapa[i]!.maximoMm);
    expect(r.mapa.every((c) => c.amostras > 0)).toBe(true);
  });
  it("ponto muito longe da outra superfície: a busca termina e devolve a distância real", () => {
    const longe = mapearVertices(caixa([0, 0, 0], [1, 1, 1]), (v) => [v[0] + 500, v[1], v[2]]);
    const r = medido(compararSuperficies(flat(longe), flat(BASE)));
    expect(r.maximoMm).toBeGreaterThan(480); expect(r.maximoMm).toBeLessThan(520);
  });
});
