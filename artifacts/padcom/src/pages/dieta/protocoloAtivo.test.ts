import { describe, expect, it } from "vitest";
import {
  protocoloIdAtivoMaisRecente,
  resolverNomeProtocolo,
  rotuloFiltroProtocolo,
  tituloFiltroProtocolo,
} from "./protocoloAtivo";

describe("protocoloAtivo", () => {
  it("retorna o protocoloId da prescrição ativa mais recente", () => {
    expect(
      protocoloIdAtivoMaisRecente([
        { status: "rascunho", protocoloId: 9 },
        { status: "ativa", protocoloId: null },
        { status: "ativa", protocoloId: 4 },
        { status: "ativa", protocoloId: 2 },
      ]),
    ).toBe(4);
  });

  it("resolve o nome do protocolo a partir da lista carregada", () => {
    const protocolos = [
      { id: 1, nome: "Low Carb" },
      { id: 2, nome: "  Cetogênica  " },
    ];
    expect(resolverNomeProtocolo(protocolos, 1)).toBe("Low Carb");
    expect(resolverNomeProtocolo(protocolos, 2)).toBe("Cetogênica");
    expect(resolverNomeProtocolo(protocolos, 99)).toBeNull();
    expect(resolverNomeProtocolo(undefined, 1)).toBeNull();
    expect(resolverNomeProtocolo(protocolos, null)).toBeNull();
  });

  it("exibe o nome do tipo de dieta no badge quando o filtro está ativo", () => {
    expect(rotuloFiltroProtocolo(true, "Low Carb")).toBe("Filtrado: Low Carb");
    expect(rotuloFiltroProtocolo(true, null)).toBe("Filtrado pelo tipo de dieta");
    expect(rotuloFiltroProtocolo(false, "Low Carb")).toBe("Todas as receitas");
    expect(rotuloFiltroProtocolo(false, null)).toBe("Todas as receitas");
  });

  it("mantém tooltip explicativo para remover ou reativar o filtro", () => {
    expect(tituloFiltroProtocolo(true, "Low Carb")).toBe(
      "Filtrando por Low Carb. Clique para ver todas as receitas",
    );
    expect(tituloFiltroProtocolo(true, null)).toBe("Clique para ver todas as receitas");
    expect(tituloFiltroProtocolo(false, "Low Carb")).toBe(
      "Clique para filtrar por Low Carb",
    );
    expect(tituloFiltroProtocolo(false, null)).toBe(
      "Clique para filtrar pelo tipo de dieta do paciente",
    );
  });
});
