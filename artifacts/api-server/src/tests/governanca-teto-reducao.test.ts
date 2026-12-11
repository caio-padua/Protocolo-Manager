import { describe, expect, it } from "vitest";
import {
  PAPEIS, todasFerramentas, permissoesDefault, normalizeMatriz, matrizEfetiva, normalizeReducoes,
  estadoCelula, normalizeVagas, normalizePrecos, resumoVagas, podeUsar,
} from "@workspace/governanca";

describe("governanca: teto menos reducao", () => {
  const teto = permissoesDefault();

  it("sem reducao a efetiva e igual ao teto", () => {
    expect(matrizEfetiva(teto, {})).toEqual(teto);
    expect(matrizEfetiva(teto, null)).toEqual(teto);
  });

  it("reducao desliga somente a celula pedida", () => {
    const ef = matrizEfetiva(teto, { prescricao: { medico: true } });
    expect(podeUsar(ef, "prescricao", "medico")).toBe(false);
    expect(podeUsar(ef, "prescricao", "enfermagem")).toBe(true);
    expect(podeUsar(ef, "pedido_exames", "medico")).toBe(true);
  });

  it("a efetiva NUNCA excede o teto (propriedade, todas as celulas)", () => {
    const tudo: Record<string, Record<string, boolean>> = {};
    for (const f of todasFerramentas()) { tudo[f.id] = {}; for (const p of PAPEIS) tudo[f.id][p.id] = true; }
    const ef = matrizEfetiva(teto, { agenda: { medico: true } });
    for (const f of todasFerramentas()) for (const p of PAPEIS) {
      if (!teto[f.id][p.id]) expect(ef[f.id][p.id]).toBe(false);
    }
    // reducao "ligando" algo fora do teto nao tem efeito: so true desliga, e fora do teto ja e falso
    expect(matrizEfetiva(teto, tudo)).toEqual(Object.fromEntries(todasFerramentas().map((f) => [f.id, Object.fromEntries(PAPEIS.map((p) => [p.id, false]))])));
  });

  it("tela reservada ao CEO nunca e liberada por papel, mesmo com teto adulterado", () => {
    const adulterado = JSON.parse(JSON.stringify(teto));
    adulterado.governanca = { medico: true };
    const ef = matrizEfetiva(adulterado, {});
    expect(ef.governanca.medico).toBe(false);
  });

  it("reducao com lixo e descartada (ferramenta/cargo desconhecido, valor nao verdadeiro)", () => {
    const r = normalizeReducoes({ inexistente: { medico: true }, agenda: { fantasma: true, medico: "sim", enfermagem: false, recepcao: true }, x: 1 });
    expect(r).toEqual({ agenda: { recepcao: true } });
    expect(normalizeReducoes("texto")).toEqual({});
    expect(normalizeReducoes([1, 2])).toEqual({});
  });

  it("estado da celula: fora do teto, reduzida, liberada", () => {
    const red = { prescricao: { medico: true } };
    expect(estadoCelula(teto, red, "prescricao", "medico")).toBe("reduzida");
    expect(estadoCelula(teto, red, "prescricao", "enfermagem")).toBe("liberada");
    expect(estadoCelula(teto, red, "prescricao", "financeiro")).toBe("fora_do_teto");
  });

  it("matriz guardada antiga continua valendo como teto (nada se perde)", () => {
    const guardada = { prescricao: { medico: false, enfermagem: true } };
    const ef = matrizEfetiva(guardada, {});
    expect(ef.prescricao.medico).toBe(false);
    expect(ef.prescricao.enfermagem).toBe(true);
    expect(ef).toEqual(normalizeMatriz(guardada));
  });
});

describe("governanca: vagas e preco (centavos inteiros)", () => {
  it("normaliza so inteiros validos", () => {
    expect(normalizeVagas({ medico: 3, enfermagem: -1, recepcao: 1.5, financeiro: "2", administrativo: 1001, x: 4 })).toEqual({ medico: 3 });
    expect(normalizePrecos({ medico: 50000, enfermagem: 0.5, recepcao: -3, financeiro: 100_000_001 })).toEqual({ medico: 50000 });
  });

  it("resumo: subtotal, livres, excedente e total exatos", () => {
    const r = resumoVagas({ medico: 2, recepcao: 1 }, { medico: 50000, recepcao: 20000, enfermagem: 10000 }, { medico: 1, recepcao: 3, enfermagem: 2 });
    const por = Object.fromEntries(r.linhas.map((l) => [l.papelId, l]));
    expect(por.medico).toMatchObject({ vagas: 2, usadas: 1, livres: 1, excedente: 0, subtotalCentavos: 100000 });
    expect(por.recepcao).toMatchObject({ vagas: 1, usadas: 3, livres: 0, excedente: 2, subtotalCentavos: 20000 });
    expect(por.enfermagem).toMatchObject({ vagas: 0, usadas: 2, livres: 0, excedente: 2, subtotalCentavos: 0 });
    expect(r.totalCentavos).toBe(120000);
  });

  it("sem dados nada e inventado: tudo zero", () => {
    const r = resumoVagas({}, {}, {});
    expect(r.totalCentavos).toBe(0);
    expect(r.linhas.every((l) => l.vagas === 0 && l.subtotalCentavos === 0)).toBe(true);
  });
});
