import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AvisoLinhasSemAlimento,
  contarLinhasSemAlimento,
  mensagemLinhasSemAlimento,
  podeSalvarCardapio,
} from "./linhasSemAlimento";

describe("linhasSemAlimento", () => {
  it("conta apenas as linhas com alimentoId nulo ou ausente", () => {
    expect(contarLinhasSemAlimento([])).toBe(0);
    expect(contarLinhasSemAlimento([{ alimentoId: 10 }, { alimentoId: 20 }])).toBe(0);
    expect(contarLinhasSemAlimento([{ alimentoId: null }])).toBe(1);
    expect(
      contarLinhasSemAlimento([
        { alimentoId: 10 },
        { alimentoId: null },
        { alimentoId: null },
      ]),
    ).toBe(2);
  });

  it("mantém o salvamento habilitado quando há alimento preenchido junto com linha vazia", () => {
    expect(
      podeSalvarCardapio({
        clientId: 7,
        itens: [{ alimentoId: 10 }, { alimentoId: null }],
        algumForaJanela: false,
      }),
    ).toBe(true);
  });

  it("bloqueia o salvamento quando todas as linhas estão sem alimento, sem cliente ou fora da janela", () => {
    expect(
      podeSalvarCardapio({
        clientId: 7,
        itens: [{ alimentoId: null }],
        algumForaJanela: false,
      }),
    ).toBe(false);
    expect(
      podeSalvarCardapio({
        clientId: null,
        itens: [{ alimentoId: 10 }, { alimentoId: null }],
        algumForaJanela: false,
      }),
    ).toBe(false);
    expect(
      podeSalvarCardapio({
        clientId: 7,
        itens: [{ alimentoId: 10 }, { alimentoId: null }],
        algumForaJanela: true,
      }),
    ).toBe(false);
  });

  it("formata a mensagem no singular e no plural", () => {
    expect(mensagemLinhasSemAlimento(0)).toBeNull();
    expect(mensagemLinhasSemAlimento(1)).toBe(
      "1 linha sem alimento será ignorada ao salvar.",
    );
    expect(mensagemLinhasSemAlimento(3)).toBe(
      "3 linhas sem alimento serão ignoradas ao salvar.",
    );
  });

  it("renderiza o aviso âmbar quando há linhas vazias e omite quando todas têm alimento", () => {
    expect(renderToStaticMarkup(<AvisoLinhasSemAlimento quantidade={0} />)).toBe("");

    const singular = renderToStaticMarkup(<AvisoLinhasSemAlimento quantidade={1} />);
    expect(singular).toContain('role="status"');
    expect(singular).toContain("border-amber-500");
    expect(singular).toContain("1 linha sem alimento será ignorada ao salvar.");

    const plural = renderToStaticMarkup(<AvisoLinhasSemAlimento quantidade={2} />);
    expect(plural).toContain("2 linhas sem alimento serão ignoradas ao salvar.");
  });
});
