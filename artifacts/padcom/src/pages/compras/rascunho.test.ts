import { describe, expect, it } from "vitest";
import { podeAprovar, quantidadesValidas, rascunhoAlterado } from "./rascunho";

const itens = [{ id: 1, caixas: 2 }, { id: 2, caixas: 1 }];
describe("aprovação do rascunho", () => {
  it("sem edição pendente, pode aprovar", () => {
    const alterado = rascunhoAlterado(itens, { 1: "2", 2: "1" }, null, "");
    expect(alterado).toBe(false);
    expect(podeAprovar({ editavel: true, itens: 2, alterado, salvando: false })).toBe(true);
  });
  it("quantidade editada e não salva bloqueia a aprovação", () => {
    const alterado = rascunhoAlterado(itens, { 1: "5", 2: "1" }, null, "");
    expect(alterado).toBe(true);
    expect(podeAprovar({ editavel: true, itens: 2, alterado, salvando: false })).toBe(false);
  });
  it("observação editada e não salva bloqueia a aprovação", () => {
    expect(rascunhoAlterado(itens, { 1: "2", 2: "1" }, "Urgente", "Urgente demais")).toBe(true);
    expect(rascunhoAlterado(itens, { 1: "2", 2: "1" }, null, "  ")).toBe(false);
  });
  it("salvando, sem itens ou fora do rascunho não aprova", () => {
    expect(podeAprovar({ editavel: true, itens: 2, alterado: false, salvando: true })).toBe(false);
    expect(podeAprovar({ editavel: true, itens: 0, alterado: false, salvando: false })).toBe(false);
    expect(podeAprovar({ editavel: false, itens: 2, alterado: false, salvando: false })).toBe(false);
  });
  it("recusa quantidade vazia, zero ou acima do limite", () => {
    expect(quantidadesValidas(itens, { 1: "", 2: "1" })).toBe(false);
    expect(quantidadesValidas(itens, { 1: "0", 2: "1" })).toBe(false);
    expect(quantidadesValidas(itens, { 1: "10000", 2: "1" })).toBe(false);
    expect(quantidadesValidas(itens, { 1: "3", 2: "1" })).toBe(true);
  });
});
