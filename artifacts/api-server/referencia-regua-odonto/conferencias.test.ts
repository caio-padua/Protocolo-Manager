import { describe, expect, test } from "bun:test";
import { conferirAlinhamento, maiorRegiaoLigada, purezaDosRetalhos, testeDaLingua, type Mascara, type PixelVisto } from "./conferencias";

function elipse(l: number, a: number, cx: number, cy: number, rx: number, ry: number): Mascara {
  const dentro = new Uint8Array(l * a); for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) dentro[y * l + x] = 1; return { largura: l, altura: a, dentro };
}
describe("a imagem voltou no lugar? (sem gastar IA)", () => {
  const render = elipse(160, 100, 80, 50, 50, 30);
  test("igual ao render -> ALINHADA", () => { expect(conferirAlinhamento(render, elipse(160, 100, 80, 50, 50, 30), 0.9, 8).veredito).toBe("ALINHADA"); });
  test("deslocada 6 px -> DESLOCADA, e diz para onde", () => { const r = conferirAlinhamento(render, elipse(160, 100, 86, 50, 50, 30), 0.9, 8); expect(r.veredito).toBe("DESLOCADA"); expect([r.melhorDx, r.melhorDy]).toEqual([-6, 0]); expect(r.iouNoMelhor).toBeCloseTo(1, 6); });
  test("redesenhada (outra forma) -> REJEITADA", () => { expect(conferirAlinhamento(render, elipse(160, 100, 80, 50, 38, 40), 0.9, 8).veredito).toBe("REJEITADA"); });
});
describe("pureza do retalho", () => {
  const px = (retalho: number, classe: PixelVisto["classe"], n: number, cos = 0.9): PixelVisto[] => Array.from({ length: n }, () => ({ retalho, classe, cosAngulo: cos }));
  const r = purezaDosRetalhos([...px(1, "dente", 98), ...px(1, "gengiva", 2), ...px(2, "dente", 55), ...px(2, "gengiva", 45), ...px(3, "gengiva", 500, 0.1), ...px(4, "gengiva", 60), ...px(4, "dente", 400, 0.2)], 0.25, 0.9, 10);
  test("retalho de uma classe so -> PURO", () => { expect(r[0]).toMatchObject({ retalho: 1, classe: "dente", veredito: "PURO" }); });
  test("retalho que engoliu dente e gengiva -> VAZADO (dividir)", () => { expect(r[1].veredito).toBe("VAZADO"); });
  test("retalho visto so de raspao -> SEM VISTA (abstencao, nao palpite)", () => { expect(r[2].veredito).toBe("SEM_VISTA"); });
  test("pixels rasantes nao contaminam o voto", () => { expect(r[3]).toMatchObject({ classe: "gengiva", veredito: "PURO" }); });
});
describe("triangulo solto", () => {
  test("a ilha sai da malha e e contada", () => { const tri: [number, number, number][] = [[0, 1, 2], [1, 2, 3], [2, 3, 4], [10, 11, 12]]; expect(maiorRegiaoLigada(tri, [0, 1, 2, 3])).toEqual({ mantidos: [0, 1, 2], soltos: [3] }); });
});
describe("teste da lingua (esfera rolando)", () => {
  const passo = 0.02; const liso = (n: number): number[] => Array.from({ length: n }, (_, i) => 0.4 * Math.sin((i * passo) / 6));
  const P = [passo, 3, 0.3, 0.01] as const;
  test("superficie lisa e curva: 0 saltos", () => { expect(testeDaLingua(liso(2500), ...P)).toEqual([]); });
  test("duas lentes desalinhadas 0,15 mm: 1 salto, no lugar certo", () => { const p = liso(2500).map((h, i) => (i >= 1250 ? h + 0.15 : h)); const s = testeDaLingua(p, ...P); expect(s.length).toBe(1); expect(Math.abs(s[0].xMm - 25)).toBeLessThan(1.5); });
  test("dois degraus: 2 saltos", () => { const p = liso(3000).map((h, i) => h + (i >= 1000 ? 0.15 : 0) + (i >= 2000 ? 0.15 : 0)); expect(testeDaLingua(p, ...P).length).toBe(2); });
  test("degrau de 0,005 mm fica abaixo do limite escolhido (0,01): 0 saltos", () => { const p = liso(2500).map((h, i) => (i >= 1250 ? h + 0.005 : h)); expect(testeDaLingua(p, ...P)).toEqual([]); });
});
