import { describe, expect, it } from "vitest";
import { analisarIntegridade, conferirIntegridade } from "../lib/odonto/integridade-malha";
import { conferirLastro, escalaPlausivelMm, paraMilimetros, validarPoseRigida } from "../lib/odonto/pose-rigida";
import { caixa } from "./helpers/stl-sintetico";

const flat = (t: number[][][]) => Float64Array.from(t.flat(2));
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
describe("PX-E1-24F: integridade STL1 x STL4", () => {
  const fechada = flat(caixa([0, 0, 0], [10, 8, 6]) as any);
  it("caixa fechada: STL4 aprova, STL1 aprova", () => {
    expect(conferirIntegridade(fechada, "peca_fechada").ok).toBe(true);
    expect(conferirIntegridade(fechada, "arcada_aberta_catalogada").ok).toBe(true);
  });
  it("caixa sem uma face: STL1 aceita e CATALOGA as bordas abertas; STL4 recusa", () => {
    const aberta = fechada.slice(0, fechada.length - 18); // tira as 2 últimas faces triangulares
    const s1 = conferirIntegridade(aberta, "arcada_aberta_catalogada"), s4 = conferirIntegridade(aberta, "peca_fechada");
    expect(s1.ok).toBe(true); expect(s1.integridade!.arestasAbertas).toBeGreaterThan(0); expect(s1.detalhe).toMatch(/aresta\(s\) aberta\(s\)/);
    expect(s4.ok).toBe(false);
  });
  it("aresta compartilhada por três faces e triângulo degenerado reprovam o STL4", () => {
    const tri3 = flat([[[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [0, -1, 0]], [[0, 0, 0], [1, 0, 0], [0, 0, 1]]]);
    expect(analisarIntegridade(tri3).arestasNaoVariedade).toBe(1);
    const deg = Float64Array.from([...fechada, 1, 1, 1, 1, 1, 1, 2, 2, 2]);
    expect(conferirIntegridade(deg, "peca_fechada").ok).toBe(false);
  });
  it("sem triângulos: não medido", () => expect(conferirIntegridade(undefined, "peca_fechada").ok).toBe(false));
});

describe("PX-E1-24F: pose rígida, lastro e escala", () => {
  const Rz90 = [0, -1, 0, 5, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  it("identidade e rotação própria são aceitas", () => { expect(validarPoseRigida({ matriz: I }).ok).toBe(true); expect(validarPoseRigida({ matriz: Rz90 }).ok).toBe(true); });
  it("espelho (determinante -1), escala embutida e perspectiva são recusados", () => {
    expect(validarPoseRigida({ matriz: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }).ok).toBe(false);
    expect(validarPoseRigida({ matriz: [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1] }).ok).toBe(false);
    expect(validarPoseRigida({ matriz: [...I.slice(0, 12), 0, 0, 0.1, 1] }).ok).toBe(false);
  });
  it("matriz com NaN, tamanho errado ou campo 'confirmed' autodeclarado é recusada", () => {
    expect(validarPoseRigida({ matriz: [...I.slice(0, 15), NaN] }).ok).toBe(false);
    expect(validarPoseRigida({ matriz: I.slice(0, 15) }).ok).toBe(false);
    const r = validarPoseRigida({ matriz: I, confirmed: true }); expect(r.ok).toBe(false); expect(r.motivo).toMatch(/calculada pelo servidor/);
  });
  const ref: Array<[number, number, number]> = [[0, 0, 0], [10, 0, 0], [0, 5, 0], [0, 0, 3]];
  const alvoRz = ref.map(([x, y, z]) => [-y + 5, x, z] as [number, number, number]);
  it("lastro correto confirma; deslocado 2 mm não confirma com tolerância 0,1", () => {
    expect(conferirLastro({ matriz: Rz90 }, ref, alvoRz, 0.1).confirmada).toBe(true);
    const torto = alvoRz.map(([x, y, z], i) => (i === 1 ? [x + 2, y, z] : [x, y, z]) as [number, number, number]);
    expect(conferirLastro({ matriz: Rz90 }, ref, torto, 0.1).confirmada).toBe(false);
  });
  it("lastro com menos de 3 pontos ou colinear não confirma", () => {
    expect(conferirLastro({ matriz: I }, ref.slice(0, 2), ref.slice(0, 2), 1).confirmada).toBe(false);
    const linha: Array<[number, number, number]> = [[0, 0, 0], [1, 0, 0], [2, 0, 0]];
    expect(conferirLastro({ matriz: I }, linha, linha, 1).confirmada).toBe(false);
  });
  it("metro vira milímetro uma vez; a segunda conversão é recusada", () => {
    const mm = paraMilimetros([0.008, 0.01], "m", false);
    expect(Array.from(mm)).toEqual([8, 10]);
    expect(() => paraMilimetros(mm, "m", true)).toThrow(/já convertida/);
    expect(escalaPlausivelMm(8)).toBe(true); expect(escalaPlausivelMm(8000)).toBe(false); expect(escalaPlausivelMm(0.008)).toBe(false);
  });
});
