import { describe, expect, it } from "vitest";
import { categoriaInicial, filtrarClinicas, localDaClinica, minhasClinicas, normalizar, type ClinicaDto, type DiretorioDto } from "./pax-member-diretorio";

const C = (empresaId: number, nome: string, cidade: string | null, esp: string[], cliente = false): ClinicaDto => ({
  empresaId, nome, cidade, estado: cidade ? "SP" : null, especialidades: esp, souCliente: cliente,
  origens: cliente ? [{ codigo: "cadastro", rotulo: "Cadastro original" }] : [],
});
const DIR: DiretorioDto = {
  totais: { clinicas: 4, categorias: 2, souClienteEm: 2 },
  categorias: [
    { id: 1, slug: "medicina", nome: "Medicina", clinicas: 3, souClienteEm: 0, especialidades: [], lista: [
      C(1, "Instituto Alfa", "São Paulo", ["Cardiologia"]), C(2, "Instituto Beta", "Brasília", ["Endocrinologia"]), C(3, "Instituto Gama", "Recife", ["Cardiologia", "Endocrinologia"]) ] },
    { id: 2, slug: "odontologia", nome: "Odontologia", clinicas: 2, souClienteEm: 2, especialidades: [], lista: [
      C(2, "Instituto Beta", "Brasília", ["Implantodontia"], true), C(4, "Odonto Delta", null, ["Implantodontia"], true) ] },
  ],
};

describe("PAX Member: filtros do diretório", () => {
  it("busca ignora acento e caixa, em nome e cidade", () => {
    expect(filtrarClinicas(DIR.categorias[0], { especialidade: null, soMinhas: false, busca: "sao paulo" }).map((c) => c.nome)).toEqual(["Instituto Alfa"]);
    expect(filtrarClinicas(DIR.categorias[0], { especialidade: null, soMinhas: false, busca: "BRASILIA" }).map((c) => c.nome)).toEqual(["Instituto Beta"]);
    expect(normalizar("  São Paulo ")).toBe("sao paulo");
  });
  it("especialidade filtra e uma clínica com duas especialidades aparece nas duas", () => {
    const f = (e: string) => filtrarClinicas(DIR.categorias[0], { especialidade: e, soMinhas: false, busca: "" }).map((c) => c.nome);
    expect(f("Cardiologia")).toEqual(["Instituto Alfa", "Instituto Gama"]);
    expect(f("Endocrinologia")).toEqual(["Instituto Beta", "Instituto Gama"]);
  });
  it("'só onde sou cliente' esconde o resto e combina com os outros filtros", () => {
    expect(filtrarClinicas(DIR.categorias[0], { especialidade: null, soMinhas: true, busca: "" })).toEqual([]);
    expect(filtrarClinicas(DIR.categorias[1], { especialidade: null, soMinhas: true, busca: "delta" }).map((c) => c.nome)).toEqual(["Odonto Delta"]);
  });
  it("categoria inicial é a primeira em que sou cliente; sem nenhuma, a primeira; sem categorias, nada", () => {
    expect(categoriaInicial(DIR)).toBe(2);
    expect(categoriaInicial({ ...DIR, categorias: [{ ...DIR.categorias[0] }] })).toBe(1);
    expect(categoriaInicial({ totais: { clinicas: 0, categorias: 0, souClienteEm: 0 }, categorias: [] })).toBeNull();
  });
  it("'onde sou cliente' lista cada clínica uma vez e sem inventar nada", () => {
    expect(minhasClinicas(DIR).map((m) => [m.nome, m.categorias])).toEqual([["Instituto Beta", ["Odontologia"]], ["Odonto Delta", ["Odontologia"]]]);
  });
  it("local ausente nunca vira texto inventado", () => {
    expect(localDaClinica({ cidade: null, estado: null })).toBe("Local não informado");
    expect(localDaClinica({ cidade: "Recife", estado: "PE" })).toBe("Recife / PE");
  });
});
