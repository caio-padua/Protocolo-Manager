import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry } from "three";
import { BASE_REFORM } from "@/motor-dresteves/lib/veneer-reform";
import { chaveDaArcada, estudoVazio, montarEstudo } from "./estudoGravado";

const geo = (v: number[]) => { const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(v), 3)); return g; };
describe("estudo gravado do MATRIX (determinístico)", () => {
  it("rascunho intocado não vira linha gravada; só o que foi mexido", () => {
    const e = montarEstudo({ "11/0.4": { design: BASE_REFORM, versions: [] }, "12/0.4": { design: { ...BASE_REFORM, mode: "soften", strength: 50 }, versions: [] } }, {});
    expect(Object.keys(e.rascunhos)).toEqual(["12/0.4"]);
  });
  it("estudo sem nada é vazio; com implante não é", () => {
    expect(estudoVazio(montarEstudo({}, {}))).toBe(true);
    const e = montarEstudo({}, { 21: { type: "conico", material: "titanio5", crown: true } });
    expect(estudoVazio(e)).toBe(false); expect(Object.keys(e.implantes)).toEqual(["21"]);
  });
  it("chave da arcada depende do CONTEÚDO do STL, não do objeto", async () => {
    const a = await chaveDaArcada(geo([0, 0, 0, 1.5, 2, 3, 4, 5, 6.25]), undefined);
    const b = await chaveDaArcada(geo([0, 0, 0, 1.5, 2, 3, 4, 5, 6.25]), undefined);
    const c = await chaveDaArcada(geo([0, 0, 0, 1.5, 2, 3, 4, 5, 6.5]), undefined);
    expect(a).toBe(b); expect(a).not.toBe(c); expect(a).toMatch(/^sup:[0-9a-f]{16}\|inf:nenhum$/);
  });
});
