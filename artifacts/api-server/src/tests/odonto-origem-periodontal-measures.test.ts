import { describe, expect, it } from "vitest";
import { planTooth } from "../lib/odonto/periodontal-measures";

const base = { tooth: "11", probingMm: 3, crownWidthMm: 8.5, crownLengthMm: 9 };

describe("Medidas com sonda periodontal", () => {
  it("indica só gengivoplastia quando o corte respeita 3 mm até o osso", () => {
    const plan = planTooth({ ...base, boneSoundingMm: 5, targetLengthMm: 11 });
    expect(plan.gumCutMm).toBe(2);
    expect(plan.boneRemovalMm).toBe(0);
    expect(plan.procedure).toBe("Gengivoplastia");
  });

  it("pede osteotomia quando o corte invadiria a distância biológica", () => {
    const plan = planTooth({ ...base, boneSoundingMm: 4, targetLengthMm: 11 });
    expect(plan.gumCutMm).toBe(1);
    expect(plan.boneRemovalMm).toBe(1);
    expect(plan.procedure).toBe("Aumento de coroa com osteotomia");
  });

  it("calcula a lente pelo comprimento alvo e a proporção largura/comprimento", () => {
    const plan = planTooth({ ...base, boneSoundingMm: 5, targetLengthMm: 10.5 });
    expect(plan.veneerLengthMm).toBe(10.5);
    expect(plan.widthRatioPercent).toBe(81);
  });
});
