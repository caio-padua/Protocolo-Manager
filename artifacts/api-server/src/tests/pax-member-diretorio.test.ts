import { describe, expect, it } from "vitest";
import { montarDiretorio, ROTULO_ORIGEM, type LinhaClinica, type OrigemCliente } from "../lib/pax-member/diretorio";

// Teste determinístico (sem banco): a árvore categoria → especialidade → clínica e as marcas "sou cliente".
const L = (empresaId: number, nome: string, seg: [number, string, string, number], esp: [number, string] | null, cidade = "São Paulo", estado = "SP"): LinhaClinica => ({
  empresaId, nome, cidade, estado, segmentoId: seg[0], segmentoSlug: seg[1], segmentoNome: seg[2], segmentoOrdem: seg[3],
  especialidadeId: esp ? esp[0] : null, especialidadeNome: esp ? esp[1] : null, especialidadeOrdem: null,
});
const MED: [number, string, string, number] = [1, "medicina", "Medicina", 1];
const ODO: [number, string, string, number] = [2, "odontologia", "Odontologia", 2];
const PRO: [number, string, string, number] = [3, "protetico", "Protético", 3];

const LINHAS: LinhaClinica[] = [
  L(10, "Clínica Zeta", MED, [100, "Endocrinologia"]),
  L(11, "Clínica Alfa", MED, [100, "Endocrinologia"]),
  L(11, "Clínica Alfa", MED, [101, "Cardiologia"]), // mesma clínica, duas especialidades
  L(20, "Odonto Beta", ODO, [200, "Implantodontia"]),
  L(30, "Lab Gama", PRO, null),
];
const O = (...c: OrigemCliente[]) => new Set<OrigemCliente>(c);

describe("PAX Member: diretório de clínicas", () => {
  it("agrupa por categoria na ordem do cadastro e não repete a clínica dentro da categoria", () => {
    const d = montarDiretorio(LINHAS, new Map());
    expect(d.categorias.map((c) => c.slug)).toEqual(["medicina", "odontologia", "protetico"]);
    const med = d.categorias[0];
    expect(med.clinicas).toBe(2);
    expect(med.lista.map((c) => c.nome)).toEqual(["Clínica Alfa", "Clínica Zeta"]);
    expect(med.lista.find((c) => c.empresaId === 11)!.especialidades).toEqual(["Cardiologia", "Endocrinologia"]);
  });
  it("conta clínicas por especialidade e mostra o que não tem especialidade sem inventar nome", () => {
    const d = montarDiretorio(LINHAS, new Map());
    expect(d.categorias[0].especialidades.map((e) => [e.nome, e.clinicas])).toEqual([["Cardiologia", 1], ["Endocrinologia", 2]]);
    expect(d.categorias[2].especialidades.map((e) => [e.nome, e.clinicas])).toEqual([["Sem especialidade informada", 1]]);
  });
  it("marca onde sou cliente, com a origem de cada vínculo, e coloca essas clínicas primeiro", () => {
    const d = montarDiretorio(LINHAS, new Map([[10, O("cadastro")], [20, O("pax_member", "vinculo_adicional")]]));
    const med = d.categorias[0];
    expect(med.lista.map((c) => [c.nome, c.souCliente])).toEqual([["Clínica Zeta", true], ["Clínica Alfa", false]]);
    expect(med.souClienteEm).toBe(1);
    expect(med.especialidades.find((e) => e.nome === "Endocrinologia")!.souClienteEm).toBe(1);
    expect(med.especialidades.find((e) => e.nome === "Cardiologia")!.souClienteEm).toBe(0);
    const odo = d.categorias[1].lista[0];
    expect(odo.origens.map((o) => o.codigo)).toEqual(["vinculo_adicional", "pax_member"]);
    expect(odo.origens.map((o) => o.rotulo)).toEqual([ROTULO_ORIGEM.vinculo_adicional, ROTULO_ORIGEM.pax_member]);
  });
  it("totais contam cada clínica uma vez e fecham com as categorias", () => {
    const d = montarDiretorio(LINHAS, new Map([[11, O("cadastro")]]));
    expect(d.totais).toEqual({ clinicas: 4, categorias: 3, souClienteEm: 1 });
    expect(d.categorias.reduce((a, c) => a + c.clinicas, 0)).toBe(4);
  });
  it("clínica em duas categorias entra nas duas, mas conta uma vez no total", () => {
    const d = montarDiretorio([...LINHAS, L(10, "Clínica Zeta", ODO, [201, "Estética Dental"])], new Map([[10, O("cadastro")]]));
    expect(d.totais.clinicas).toBe(4);
    expect(d.totais.souClienteEm).toBe(1);
    expect(d.categorias[0].lista.some((c) => c.empresaId === 10)).toBe(true);
    expect(d.categorias[1].lista.some((c) => c.empresaId === 10)).toBe(true);
  });
  it("sem nenhuma linha devolve tudo zerado, nunca erro", () => {
    expect(montarDiretorio([], new Map())).toEqual({ totais: { clinicas: 0, categorias: 0, souClienteEm: 0 }, categorias: [] });
  });
  it("a resposta não carrega nenhum dado sensível da clínica além de nome, cidade e estado", () => {
    const d = montarDiretorio(LINHAS, new Map());
    expect(Object.keys(d.categorias[0].lista[0]).sort()).toEqual(["cidade", "empresaId", "especialidades", "estado", "nome", "origens", "souCliente"]);
  });
});
