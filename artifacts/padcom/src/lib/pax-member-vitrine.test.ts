import { describe, expect, it } from "vitest";
import {
  FILTROS_VAZIOS, avaliacaoValida, barrasDistribuicao, consultaDosFiltros, estrelasCheias, filtrarRecomendacoes, filtrosAtivos, minhasPorCategoria, notaTexto,
  limparFiltrosOrfaos, opcoesDisponiveis, temNota, type NotaDto, type RecomendacaoDto,
} from "./pax-member-vitrine";
import type { DiretorioDto } from "./pax-member-diretorio";

const SEM: NotaDto = { total: 0, geral: null, atendimento: null, qualidade: null, distribuicao: [0, 0, 0, 0, 0] };
const R = (empresaId: number, nome: string, cidade: string | null, estado: string | null, regiao: string | null, cats: [string, string][], esp: string[]): RecomendacaoDto => ({
  empresaId, nome, cidade, estado, regiao, categorias: cats.map(([slug, n]) => ({ slug, nome: n })), especialidades: esp, chamada: "c", diferencial: "d", nota: SEM,
});
const LISTA = [
  R(1, "Alfa", "São Paulo", "SP", "Sudeste", [["medicina", "Medicina"]], ["Endocrinologia"]),
  R(2, "Beta", "Curitiba", "PR", "Sul", [["odontologia", "Odontologia"]], ["Implantodontia"]),
  R(3, "Gama", "Porto Alegre", "RS", "Sul", [["medicina", "Medicina"], ["estetica", "Estética"]], ["Endocrinologia", "Harmonização"]),
  R(4, "Delta", null, null, null, [["estetica", "Estética"]], []),
];

describe("PAX Member: filtros das recomendações (determinístico)", () => {
  it("sem filtro devolve tudo na ordem do servidor", () => {
    expect(filtrarRecomendacoes(LISTA, FILTROS_VAZIOS).map((r) => r.empresaId)).toEqual([1, 2, 3, 4]);
  });
  it("cada filtro isolado: categoria, especialidade, região, estado e cidade, sem acento nem caixa", () => {
    const f = (p: Partial<typeof FILTROS_VAZIOS>) => filtrarRecomendacoes(LISTA, { ...FILTROS_VAZIOS, ...p }).map((r) => r.empresaId);
    expect(f({ categoria: "estetica" })).toEqual([3, 4]);
    expect(f({ especialidade: "harmonizacao" })).toEqual([3]);
    expect(f({ regiao: "SUL" })).toEqual([2, 3]);
    expect(f({ estado: "pr" })).toEqual([2]);
    expect(f({ cidade: "sao paulo" })).toEqual([1]);
  });
  it("filtros combinam (E) e uma combinação impossível dá lista vazia, nunca erro", () => {
    expect(filtrarRecomendacoes(LISTA, { ...FILTROS_VAZIOS, regiao: "Sul", categoria: "medicina" }).map((r) => r.empresaId)).toEqual([3]);
    expect(filtrarRecomendacoes(LISTA, { ...FILTROS_VAZIOS, regiao: "Sudeste", estado: "RS" })).toEqual([]);
  });
  it("clínica sem cidade, estado ou região some quando esse filtro é usado e nunca quebra", () => {
    expect(filtrarRecomendacoes(LISTA, { ...FILTROS_VAZIOS, cidade: "x" })).toEqual([]);
    expect(filtrarRecomendacoes(LISTA, { ...FILTROS_VAZIOS, estado: "SP" }).map((r) => r.empresaId)).toEqual([1]);
  });
  it("opções em cascata: nenhuma opção oferecida leva a lista vazia", () => {
    const f = { ...FILTROS_VAZIOS, regiao: "Sul" };
    const o = opcoesDisponiveis(LISTA, f);
    expect(o.estados.map((e) => e.uf)).toEqual(["PR", "RS"]);
    expect(o.cidades).toEqual(["Curitiba", "Porto Alegre"]);
    expect(o.categorias.map((c) => c.slug).sort()).toEqual(["estetica", "medicina", "odontologia"]);
    for (const uf of o.estados) expect(filtrarRecomendacoes(LISTA, { ...f, estado: uf.uf }).length).toBeGreaterThan(0);
    for (const c of o.cidades) expect(filtrarRecomendacoes(LISTA, { ...f, cidade: c }).length).toBeGreaterThan(0);
    // a própria região escolhida continua oferecida (para poder trocar sem limpar)
    expect(opcoesDisponiveis(LISTA, f).regioes).toEqual(["Sudeste", "Sul"]);
  });
  it("filtro cuja opção sumiu da lista é solto; filtro ainda válido é mantido", () => {
    const sem3 = LISTA.filter((r) => r.empresaId !== 3); // a clínica 3 (Porto Alegre / RS / Harmonização) saiu das recomendações
    const solto = limparFiltrosOrfaos(sem3, { ...FILTROS_VAZIOS, estado: "RS", cidade: "Porto Alegre" });
    expect(solto).toEqual(FILTROS_VAZIOS);
    expect(filtrarRecomendacoes(sem3, solto).map((r) => r.empresaId)).toEqual([1, 2, 4]);
    const mantido = { ...FILTROS_VAZIOS, categoria: "odontologia", estado: "PR" };
    expect(limparFiltrosOrfaos(sem3, mantido)).toEqual(mantido);
    // só o filtro órfão sai; o outro, ainda válido, fica
    expect(limparFiltrosOrfaos(sem3, { ...FILTROS_VAZIOS, categoria: "odontologia", especialidade: "Harmonização" })).toEqual({ ...FILTROS_VAZIOS, categoria: "odontologia" });
    // depois de limpar, nunca sobra uma opção escolhida fora das oferecidas
    expect(limparFiltrosOrfaos([], { ...FILTROS_VAZIOS, regiao: "Sul" })).toEqual(FILTROS_VAZIOS);
  });
  it("consulta e contagem só consideram filtros preenchidos", () => {
    expect(consultaDosFiltros(FILTROS_VAZIOS)).toBe("");
    expect(consultaDosFiltros({ ...FILTROS_VAZIOS, cidade: " São Paulo ", categoria: "medicina" })).toBe("?categoria=medicina&cidade=S%C3%A3o+Paulo");
    expect(filtrosAtivos({ ...FILTROS_VAZIOS, estado: "SP", cidade: "  " })).toBe(1);
  });
});

describe("PAX Member: nota (determinístico)", () => {
  it("sem avaliação mostra texto e nunca zero; com nota usa vírgula decimal", () => {
    expect(notaTexto(null)).toBe("Sem avaliações"); expect(notaTexto(undefined)).toBe("Sem avaliações"); expect(notaTexto(Number.NaN)).toBe("Sem avaliações");
    expect(notaTexto(4.1)).toBe("4,1"); expect(notaTexto(5)).toBe("5,0");
    expect(temNota(SEM)).toBe(false); expect(temNota({ ...SEM, total: 2, geral: 4.5 })).toBe(true);
  });
  it("estrelas cheias arredondam e ficam entre 0 e 5", () => {
    expect([estrelasCheias(null), estrelasCheias(0.4), estrelasCheias(4.5), estrelasCheias(4.4), estrelasCheias(9), estrelasCheias(-2)]).toEqual([0, 0, 5, 4, 5, 0]);
  });
  it("barras da distribuição: a maior vale 100 e sem avaliação tudo é zero", () => {
    expect(barrasDistribuicao({ ...SEM, total: 6, geral: 4, distribuicao: [0, 0, 1, 2, 3] }).map((b) => b.percentual)).toEqual([100, 67, 33, 0, 0]);
    expect(barrasDistribuicao(SEM).every((b) => b.percentual === 0 && b.quantidade === 0)).toBe(true);
  });
  it("avaliação só é válida com as duas notas de 1 a 5 inteiras e comentário até 500", () => {
    expect(avaliacaoValida({ atendimento: 5, qualidade: 1, comentario: "" })).toBe(true);
    expect(avaliacaoValida({ atendimento: 0, qualidade: 5, comentario: "" })).toBe(false);
    expect(avaliacaoValida({ atendimento: 4.5, qualidade: 5, comentario: "" })).toBe(false);
    expect(avaliacaoValida({ atendimento: 6, qualidade: 5, comentario: "" })).toBe(false);
    expect(avaliacaoValida({ atendimento: 5, qualidade: 5, comentario: "x".repeat(501) })).toBe(false);
    expect(avaliacaoValida({ atendimento: 5, qualidade: 5, comentario: "x".repeat(500) })).toBe(true);
  });
});

describe("PAX Member: onde sou cliente por categoria e especialidade (determinístico)", () => {
  const C = (empresaId: number, nome: string, esp: string[], cliente: boolean) => ({ empresaId, nome, cidade: "São Paulo", estado: "SP", especialidades: esp, souCliente: cliente, origens: cliente ? [{ codigo: "pax_member" as const, rotulo: "Vínculo PAX Member" }] : [] });
  const DIR: DiretorioDto = {
    totais: { clinicas: 3, categorias: 2, souClienteEm: 2 },
    categorias: [
      { id: 1, slug: "medicina", nome: "Medicina", clinicas: 2, souClienteEm: 1, especialidades: [], lista: [C(1, "Alfa", ["Endocrinologia"], true), C(2, "Beta", ["Cardiologia"], false)] },
      { id: 2, slug: "odontologia", nome: "Odontologia", clinicas: 2, souClienteEm: 2, especialidades: [], lista: [C(1, "Alfa", ["Implantodontia"], true), C(3, "Gama", ["Ortodontia"], true)] },
    ],
  };
  it("agrupa por categoria, mantém só as clínicas em que sou cliente e traz as especialidades daquela categoria", () => {
    const g = minhasPorCategoria(DIR);
    expect(g.map((x) => x.categoria)).toEqual(["Medicina", "Odontologia"]);
    expect(g[0].clinicas.map((c) => [c.nome, c.especialidades])).toEqual([["Alfa", ["Endocrinologia"]]]);
    expect(g[1].clinicas.map((c) => [c.nome, c.especialidades])).toEqual([["Alfa", ["Implantodontia"]], ["Gama", ["Ortodontia"]]]);
  });
  it("sem nenhuma clínica de cliente não cria grupo vazio", () => {
    expect(minhasPorCategoria({ totais: { clinicas: 0, categorias: 0, souClienteEm: 0 }, categorias: [] })).toEqual([]);
    expect(minhasPorCategoria({ ...DIR, categorias: [{ ...DIR.categorias[0], lista: [C(2, "Beta", [], false)] }] })).toEqual([]);
  });
});

import { destaquesDoTexto, errosDaVitrine, pendenciasDeExibicao } from "./pax-member-vitrine";
describe("PAX Member: edição da vitrine (determinístico)", () => {
  const ok = { chamada: "Chamada", diferencial: "Diferencial", sobre: "", destaquesTexto: "", publicada: true };
  it("destaques: um por linha, em branco ignorado, espaços aparados", () => {
    expect(destaquesDoTexto(" A \n\n  B\r\n   \nC")).toEqual(["A", "B", "C"]);
    expect(destaquesDoTexto("")).toEqual([]);
  });
  it("publicar exige chamada e diferencial; rascunho vazio pode salvar", () => {
    expect(errosDaVitrine(ok)).toEqual([]);
    expect(errosDaVitrine({ ...ok, chamada: "  " })).toEqual(["Preencha a chamada e o diferencial para publicar a vitrine."]);
    expect(errosDaVitrine({ ...ok, chamada: "", diferencial: "", publicada: false })).toEqual([]);
  });
  it("limites de tamanho e de quantidade de destaques", () => {
    expect(errosDaVitrine({ ...ok, chamada: "x".repeat(121) })).toHaveLength(1);
    expect(errosDaVitrine({ ...ok, chamada: "x".repeat(120) })).toEqual([]);
    expect(errosDaVitrine({ ...ok, destaquesTexto: "1\n2\n3\n4\n5\n6\n7" })).toEqual(["No máximo 6 destaques."]);
    expect(errosDaVitrine({ ...ok, destaquesTexto: "x".repeat(81) })).toEqual(["Cada destaque pode ter até 80 caracteres."]);
  });
  it("pendências de exibição dizem exatamente o que falta", () => {
    expect(pendenciasDeExibicao({ moduloAtivo: true, publicada: true, chamada: "a", diferencial: "b" })).toEqual([]);
    expect(pendenciasDeExibicao({ moduloAtivo: false, publicada: false, chamada: "", diferencial: " " })).toHaveLength(4);
    expect(pendenciasDeExibicao({ moduloAtivo: false, publicada: true, chamada: "a", diferencial: "b" })).toEqual(["O módulo ainda não foi ligado pelo titular da plataforma."]);
  });
});
