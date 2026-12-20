import { describe, expect, it } from "vitest";
import { MARCA_POR_CATEGORIA, arteDaCategoria, nomeMarcaTextual } from "./marca-categoria";

describe("marca por categoria", () => {
  it("Medicina, vazio e desconhecido usam a arte oficial (null)", () => {
    expect(nomeMarcaTextual("medicina")).toBeNull();
    expect(nomeMarcaTextual(null)).toBeNull();
    expect(nomeMarcaTextual("inexistente")).toBeNull();
  });
  it("cada uma das 12 demais categorias tem nome proprio e unico", () => {
    const outras = Object.keys(MARCA_POR_CATEGORIA).filter((k) => k !== "medicina");
    expect(outras).toHaveLength(12);
    const nomes = outras.map((k) => nomeMarcaTextual(k));
    expect(nomes.every((n) => !!n)).toBe(true);
    expect(new Set(nomes).size).toBe(12);
  });
  it("Protetico usa a arte oficial PAX DentalWorks e tem as duas artes no molde das demais", () => {
    expect(nomeMarcaTextual("protetico")).toBe("PAX DentalWorks");
    const arte = arteDaCategoria("protetico");
    expect(arte).not.toBeNull();
    expect(arte?.face).toBeTruthy();
    expect(arte?.limpa).toBeTruthy();
  });
});
