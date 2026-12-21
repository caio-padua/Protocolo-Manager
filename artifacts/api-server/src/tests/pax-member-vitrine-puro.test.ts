import { describe, expect, it } from "vitest";
import {
  agregarAvaliacoes, filtrarRecomendacoes, limparTexto, montarFacetas, montarNota, montarRecomendacoes, normalizar, SEM_NOTA,
  validarAvaliacao, validarConteudo, type LinhaRecomendacao, type NotaDto, type RecomendacaoDto,
} from "../lib/pax-member/vitrine";
import { ErroMember } from "../lib/pax-member/servico";
import { textoConviteClinica } from "../lib/pax-member/vinculo-clinica";

// Teste determinístico (sem banco): nota, validações, recomendações, facetas e filtros.
const cod = (fn: () => unknown): string | null => { try { fn(); return null; } catch (e) { return e instanceof ErroMember ? e.codigo : "outro"; } };

describe("PAX Member vitrine: nota dos clientes", () => {
  it("sem avaliação não existe nota (nunca zero)", () => {
    const n = montarNota(agregarAvaliacoes([]));
    expect(n.total).toBe(0); expect(n.geral).toBeNull(); expect(n.atendimento).toBeNull(); expect(n.qualidade).toBeNull();
    expect(n.distribuicao).toEqual([0, 0, 0, 0, 0]);
  });
  it("nota geral é a média dos dois quesitos, com uma casa decimal", () => {
    const n = montarNota(agregarAvaliacoes([{ atendimento: 5, qualidade: 4 }, { atendimento: 4, qualidade: 4 }, { atendimento: 5, qualidade: 5 }]));
    expect(n.total).toBe(3); expect(n.atendimento).toBe(4.7); expect(n.qualidade).toBe(4.3); expect(n.geral).toBe(4.5);
  });
  it("distribuição de 1 a 5 usa a média dos quesitos arredondada, o meio sobe", () => {
    const n = montarNota(agregarAvaliacoes([{ atendimento: 5, qualidade: 4 }, { atendimento: 1, qualidade: 1 }, { atendimento: 3, qualidade: 2 }, { atendimento: 4, qualidade: 4 }]));
    expect(n.distribuicao).toEqual([1, 0, 1, 1, 1]);
  });
  it("uma única avaliação máxima dá 5,0 e uma mínima dá 1,0", () => {
    expect(montarNota(agregarAvaliacoes([{ atendimento: 5, qualidade: 5 }])).geral).toBe(5);
    expect(montarNota(agregarAvaliacoes([{ atendimento: 1, qualidade: 1 }])).geral).toBe(1);
  });
});

describe("PAX Member vitrine: conteúdo editado pela clínica", () => {
  const ok = { chamada: "Medicina integrativa", diferencial: "Plano individual com acompanhamento", sobre: "Texto", destaques: ["A", "B"], publicada: true };
  it("publica com chamada e diferencial preenchidos", () => { expect(validarConteudo(ok).publicada).toBe(true); });
  it("não publica sem chamada ou sem diferencial (422)", () => {
    expect(cod(() => validarConteudo({ ...ok, chamada: "   " }))).toBe("conteudo_minimo");
    expect(cod(() => validarConteudo({ ...ok, diferencial: "" }))).toBe("conteudo_minimo");
  });
  it("rascunho sem texto é permitido (não publicado)", () => { expect(validarConteudo({ publicada: false }).publicada).toBe(false); });
  it("mais de 6 destaques é recusado e destaque vazio é descartado", () => {
    expect(cod(() => validarConteudo({ ...ok, destaques: ["1", "2", "3", "4", "5", "6", "7"] }))).toBe("destaques");
    expect(validarConteudo({ ...ok, destaques: ["Um", "  ", "Dois"] }).destaques).toEqual(["Um", "Dois"]);
  });
  it("texto é puro: marcação fica como texto, caracteres de controle somem, tamanhos são cortados", () => {
    expect(limparTexto("<b>oi</b>\u0000\u0007", 50)).toBe("<b>oi</b>");
    expect(limparTexto("x".repeat(300), 120)).toHaveLength(120);
    expect(limparTexto(null, 10)).toBe("");
    expect(limparTexto("linha 1\r\nlinha 2", 50)).toBe("linha 1\nlinha 2");
  });
  it("publicada só vale com booleano verdadeiro (texto 'true' não publica)", () => {
    expect(validarConteudo({ ...ok, publicada: "true" }).publicada).toBe(false);
  });
});

describe("PAX Member vitrine: avaliação do cliente", () => {
  it("aceita notas inteiras de 1 a 5 e guarda o comentário limpo", () => {
    expect(validarAvaliacao({ atendimento: 5, qualidade: 3, comentario: "  Ótimo  " })).toEqual({ atendimento: 5, qualidade: 3, comentario: "Ótimo" });
  });
  it("recusa nota fora de 1 a 5, decimal, texto, nula ou ausente (400)", () => {
    for (const v of [0, 6, 4.5, "5", null, undefined, NaN, -1]) expect(cod(() => validarAvaliacao({ atendimento: v, qualidade: 5 }))).toBe("nota");
    expect(cod(() => validarAvaliacao({ atendimento: 5, qualidade: 0 }))).toBe("nota");
  });
  it("comentário só com espaços vira vazio e comentário com 501 caracteres é recusado, 500 passa", () => {
    expect(validarAvaliacao({ atendimento: 4, qualidade: 4, comentario: "     " }).comentario).toBe("");
    expect(cod(() => validarAvaliacao({ atendimento: 4, qualidade: 4, comentario: "a".repeat(501) }))).toBe("comentario");
    expect(validarAvaliacao({ atendimento: 4, qualidade: 4, comentario: "a".repeat(500) }).comentario).toHaveLength(500);
  });
});

const L = (empresaId: number, nome: string, o: Partial<LinhaRecomendacao> = {}): LinhaRecomendacao => ({
  empresaId, nome, cidade: "São Paulo", estado: "SP", regiao: "Sudeste", ufNome: "São Paulo", chamada: `Chamada ${nome}`, diferencial: `Diferencial ${nome}`,
  segSlug: "medicina", segNome: "Medicina", segOrdem: 1, espNome: "Endocrinologia", ...o,
});
const nota = (geral: number, total: number): NotaDto => ({ total, geral, atendimento: geral, qualidade: geral, distribuicao: [0, 0, 0, 0, total] });

describe("PAX Member vitrine: recomendações, facetas e filtros", () => {
  const LINHAS: LinhaRecomendacao[] = [
    L(1, "Clínica Alfa"),
    L(1, "Clínica Alfa", { segSlug: "estetica", segNome: "Estética", espNome: "Harmonização" }), // duas categorias na mesma clínica
    L(2, "Odonto Beta", { segSlug: "odontologia", segNome: "Odontologia", espNome: "Implantodontia", cidade: "Curitiba", estado: "PR", regiao: "Sul", ufNome: "Paraná" }),
    L(3, "Clínica Gama", { cidade: "Belo Horizonte", estado: "MG", regiao: "Sudeste", ufNome: "Minas Gerais" }),
    L(4, "Clínica Sem UF", { estado: "ZZ", regiao: null, ufNome: null, cidade: null }),
  ];
  const notas = new Map<number, NotaDto>([[2, nota(4.9, 10)], [3, nota(4.2, 30)], [1, nota(4.9, 25)]]);

  it("uma entrada por clínica, com as duas categorias, ordenada por nota, depois por mais avaliações, depois por nome", () => {
    const r = montarRecomendacoes(LINHAS, new Set(), notas);
    expect(r.map((x) => x.nome)).toEqual(["Clínica Alfa", "Odonto Beta", "Clínica Gama", "Clínica Sem UF"]);
    expect(r[0]!.categorias.map((c) => c.slug)).toEqual(["estetica", "medicina"]);
    expect(r[0]!.especialidades).toEqual(["Endocrinologia", "Harmonização"]);
  });
  it("clínica sem nenhuma avaliação fica depois das avaliadas e mostra 'sem nota', nunca zero", () => {
    const r = montarRecomendacoes(LINHAS, new Set(), notas);
    const sem = r.find((x) => x.empresaId === 4)!;
    expect(sem.nota).toEqual(SEM_NOTA); expect(sem.nota.geral).toBeNull();
  });
  it("tira as clínicas onde a pessoa já é cliente", () => {
    expect(montarRecomendacoes(LINHAS, new Set([1, 3]), notas).map((x) => x.empresaId)).toEqual([2, 4]);
  });
  it("UF fora da tabela deixa a região em branco e a clínica continua na lista", () => {
    const r = montarRecomendacoes(LINHAS, new Set(), notas).find((x) => x.empresaId === 4)!;
    expect(r.regiao).toBeNull(); expect(r.nome).toBe("Clínica Sem UF");
  });

  const LISTA: RecomendacaoDto[] = montarRecomendacoes(LINHAS, new Set(), notas);
  it("as opções de cada filtro vêm só do que existe na lista", () => {
    const f = montarFacetas(LISTA, new Map([["SP", "São Paulo"], ["PR", "Paraná"], ["MG", "Minas Gerais"]]));
    expect(f.categorias.map((c) => c.nome)).toEqual(["Estética", "Medicina", "Odontologia"]);
    expect(f.regioes).toEqual(["Sudeste", "Sul"]);
    expect(f.estados.map((e) => e.uf)).toEqual(["MG", "PR", "SP", "ZZ"]);
    expect(f.estados.find((e) => e.uf === "ZZ")!.nome).toBe("ZZ");
    expect(f.cidades).toEqual(["Belo Horizonte", "Curitiba", "São Paulo"]);
  });
  it("filtra por categoria, especialidade, região, estado e cidade, combinando com E", () => {
    expect(filtrarRecomendacoes(LISTA, { categoria: "odontologia" }).map((x) => x.empresaId)).toEqual([2]);
    expect(filtrarRecomendacoes(LISTA, { especialidade: "harmonizacao" }).map((x) => x.empresaId)).toEqual([1]);
    expect(filtrarRecomendacoes(LISTA, { regiao: "sul" }).map((x) => x.empresaId)).toEqual([2]);
    expect(filtrarRecomendacoes(LISTA, { estado: "mg" }).map((x) => x.empresaId)).toEqual([3]);
    expect(filtrarRecomendacoes(LISTA, { regiao: "Sudeste", categoria: "medicina" }).map((x) => x.empresaId)).toEqual([1, 3]);
    expect(filtrarRecomendacoes(LISTA, { regiao: "Sul", categoria: "medicina" })).toEqual([]);
  });
  it("cidade digitada sem acento e em minúsculas acha a mesma cidade", () => {
    expect(filtrarRecomendacoes(LISTA, { cidade: "sao paulo" }).map((x) => x.empresaId)).toEqual([1]);
    expect(filtrarRecomendacoes(LISTA, { cidade: "  BELO HORIZONTE " }).map((x) => x.empresaId)).toEqual([3]);
    expect(normalizar("São Luís")).toBe("sao luis");
  });
  it("filtro vazio devolve tudo e filtro sem resultado devolve lista vazia (nunca erro)", () => {
    expect(filtrarRecomendacoes(LISTA, {})).toHaveLength(4);
    expect(filtrarRecomendacoes(LISTA, { cidade: "Atlântida" })).toEqual([]);
  });
});

describe("PAX Member vínculo de clínica: texto do aviso (teste semântico)", () => {
  const t = textoConviteClinica("Dayana Ludman Alves", "Odontologia Esteves", "Atendimento em Odontologia Esteves");
  it("diz quem pede, para quê e onde responder, usando o primeiro nome", () => {
    expect(t).toContain("Olá, Dayana!"); expect(t).toContain("Odontologia Esteves"); expect(t).toContain("Finalidade: Atendimento em Odontologia Esteves");
    expect(t).toContain("PAXCARE"); expect(t).toContain("SIM ou NÃO");
  });
  it("afirma que a escolha é do titular e que nada clínico é liberado, sem prometer aceite nem trazer link ou CPF", () => {
    expect(t).toContain("a escolha é sua"); expect(t).toContain("NÃO são liberados");
    expect(t).not.toMatch(/https?:\/\//); expect(t).not.toMatch(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/);
    expect(t.toLowerCase()).not.toContain("paciente"); expect(t.toLowerCase()).not.toContain("aceito automaticamente");
  });
  it("nome vazio não quebra o texto", () => { expect(textoConviteClinica("   ", "Clínica X", "Teste de finalidade")).toContain("Olá, membro!"); });
});
