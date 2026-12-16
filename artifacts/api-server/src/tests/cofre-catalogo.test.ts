import { describe, expect, it } from "vitest";
import { AREAS, validarEscolha } from "../lib/exames-cofre/catalogo";

describe("catálogo do cofre: ÁREA -> NATUREZA -> TIPO", () => {
  it("toda área tem exame, laudo e documento, e prescrição/atestado/pedido/comprovante nunca são exame", () => {
    for (const a of AREAS) {
      expect(a.tipos.some((t) => t.natureza === "exame")).toBe(true);
      expect(a.tipos.some((t) => t.natureza === "laudo")).toBe(true);
      expect(a.tipos.some((t) => t.natureza === "documento")).toBe(true);
      for (const t of a.tipos.filter((x) => /prescricao|receita|atestado|pedido|comprovante/.test(x.id))) expect(t.natureza).toBe("documento");
      expect(new Set(a.tipos.map((t) => t.id)).size).toBe(a.tipos.length);
    }
  });
  it("odontologia usa perfil odontológico; as demais áreas clínicas, médico", () => {
    expect(AREAS.find((a) => a.id === "odontologia")!.perfil).toBe("odontologico");
    expect(AREAS.find((a) => a.id === "nutricao")!.perfil).toBe("medico");
  });
  it("recusa área inválida, psicologia, tipo de outra área e natureza trocada", () => {
    expect(validarEscolha("x", "exame", "y")).toMatchObject({ status: 400 });
    expect(validarEscolha("psicologia", "exame", "avaliacao_psicologica")).toMatchObject({ status: 423 });
    expect(validarEscolha("nutricao", "exame", "ultrassom")).toMatchObject({ status: 400 });
    expect(validarEscolha("medicina", "documento", "exame_sangue")).toMatchObject({ status: 400 });
    expect(validarEscolha("medicina", "outra", "exame_sangue")).toMatchObject({ status: 400 });
  });
  it("prescrição odontológica é documento odontológico, e radiografia é exame odontológico", () => {
    const d = validarEscolha("odontologia", "documento", "prescricao_odontologica");
    expect("area" in d && d.area.perfil).toBe("odontologico");
    expect("tipo" in validarEscolha("odontologia", "exame", "radiografia")).toBe(true);
  });
});
