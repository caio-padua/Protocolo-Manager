import { describe, expect, it } from "vitest";
import { Matrix4 } from "three";
import { SEM_AJUSTE, ajustar, assentoDoImplante, implanteInicial, materiaisDoTipo, stlDoImplante, temAjuste, tiposDoDente, trocarMaterial, trocarTipo } from "./implanteLogica";

describe("Implante do Estúdio: regras puras (motor DRESTEVES)", () => {
  it("o catálogo respeita a arcada e a posição do dente", () => {
    const ids11 = tiposDoDente(11).map((t) => t.id);
    expect(ids11).toContain("estreito"); expect(ids11).not.toContain("largo"); expect(ids11).not.toContain("zigomatico");
    expect(tiposDoDente(16).map((t) => t.id)).toContain("zigomatico");
    expect(tiposDoDente(46).map((t) => t.id)).not.toContain("zigomatico");
  });
  it("o implante sugerido sempre cabe no dente", () => {
    for (const fdi of [11, 13, 15, 16, 18, 31, 33, 36, 48]) expect(tiposDoDente(fdi).map((t) => t.id)).toContain(implanteInicial(fdi).type);
  });
  it("zircônia só em parafuso reto; troca para tipo inclinado devolve titânio", () => {
    expect(materiaisDoTipo("conico").map((m) => m.id)).toContain("zirconia");
    expect(materiaisDoTipo("zigomatico").map((m) => m.id)).not.toContain("zirconia");
    const zr = trocarMaterial(implanteInicial(16), "zirconia");
    expect(zr.material).toBe("zirconia");
    expect(trocarTipo(zr, 16, "zigomatico").material).toBe("ti4");
    expect(trocarMaterial(trocarTipo(zr, 16, "zigomatico"), "zirconia").material).toBe("ti4");
  });
  it("tipo que não cabe no dente é recusado sem mudar nada", () => {
    const a = implanteInicial(11); expect(trocarTipo(a, 11, "zigomatico")).toBe(a);
  });
  it("ajuste move a plataforma; zerar volta ao assento do motor", () => {
    const base = implanteInicial(11); const s0 = assentoDoImplante(11, base);
    expect(s0.platform[2]).toBeCloseTo(-2, 5); expect(s0.axis).toEqual([0, 0, 1]);
    const mov = ajustar(base, { xMm: 1, tiltXDeg: 10 }); expect(temAjuste(mov)).toBe(true);
    const s1 = assentoDoImplante(11, mov); expect(s1.platform[0]).not.toBeCloseTo(s0.platform[0], 3); expect(s1.axis[2]).toBeLessThan(1);
    expect(assentoDoImplante(11, { ...mov, adjustment: SEM_AJUSTE }).platform).toEqual(s0.platform);
  });
  it("STL do implante: tamanho confere com a contagem de triângulos; subperiosteal falha explícito", () => {
    const b = stlDoImplante(11, implanteInicial(11), new Matrix4());
    const tri = new DataView(b.buffer).getUint32(80, true);
    expect(tri).toBeGreaterThan(500); expect(b.length).toBe(84 + tri * 50);
    expect(() => stlDoImplante(11, { ...implanteInicial(11), type: "subperiosteo" }, new Matrix4())).toThrow(/subperiosteal/);
  });
});
