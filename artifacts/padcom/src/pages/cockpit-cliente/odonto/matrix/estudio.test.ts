import { describe, expect, it } from "vitest";
import { ABRACOS, ESPESSURAS, arcadaDoDente, mm, nomeSeguro, unidadeDoDente } from "./estudioLogica";
import { veneerProfiles } from "@/motor-dresteves/lib/scan-restorations";
import { BASE_REFORM } from "@/motor-dresteves/lib/veneer-reform";
import { reformVeneer } from "@/motor-dresteves/lib/veneer-reform";

describe("Estúdio do MATRIX: regras puras", () => {
  it("FDI 11-28 = superior; 31-48 = inferior; unidade = último dígito", () => {
    expect([11, 28].map(arcadaDoDente)).toEqual(["upper", "upper"]);
    expect([31, 48].map(arcadaDoDente)).toEqual(["lower", "lower"]);
    expect([13, 21, 48].map(unidadeDoDente)).toEqual([3, 1, 8]);
  });
  it("milímetros com vírgula decimal", () => { expect(mm(0.4)).toBe("0,40 mm"); expect(mm(1.234)).toBe("1,23 mm"); });
  it("espessuras da tela = espessuras dos perfis do motor", () => {
    expect(ESPESSURAS.map(([v]) => v).sort()).toEqual(veneerProfiles.map((p) => p.thicknessMm).sort());
  });
  it("abraços oferecidos são exatamente os aceitos pelo motor", () => {
    expect([...ABRACOS]).toEqual([0, 0.4, 0.8]);
    const vazio = { positions: new Float32Array(0), index: new Uint32Array(0) };
    expect(reformVeneer(vazio, { ...BASE_REFORM, wrap: 0.4 }, 11).warning).toMatch(/pareadas|apoio|inválid/i);
    expect(reformVeneer(vazio, BASE_REFORM, 18).warning).toBeNull();
  });
  it("quina em pré-molar/molar é recusada pelo motor (a tela nem oferece)", () => {
    const vazio = { positions: new Float32Array(0), index: new Uint32Array(0) };
    expect(reformVeneer(vazio, { ...BASE_REFORM, contour: "round" }, 16).warning).toMatch(/incisivo ou canino/);
  });
  it("nome de arquivo seguro", () => { expect(nomeSeguro("V1 / teste?")).toBe("V1___teste_"); });
});
