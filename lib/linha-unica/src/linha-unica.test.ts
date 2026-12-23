import { describe, expect, it } from "vitest";
import {
  PARAMETROS_PADRAO, aplicarCandidata, aplicarTermino, arrastarLinha, arrastarPapila, arrastarPonto, carregarVersao, casoAnderson, clonar, construirDente,
  corrigirTermino, definirConcavidade, denteDe, desfazer, gerarCandidatas, impressao, iniciarHistorico, lerCaso, medirContatos, parearPorVizinhanca,
  provocarFalha, refazer, registrar, restaurarDente, restaurarOriginal, superficieSintetica as S, tangente2D, trechosDoDente, validarCaso, validarTermino, ErroLinha,
} from "./index";

const imp = (x: unknown) => impressao(x);
const caso0 = () => casoAnderson();

describe("caso sintético Anderson", () => {
  it("nasce válido, rotulado sintético, com papilas por vizinhança e extremidades coincidentes", () => {
    const c = caso0();
    expect(c.sintetico).toBe(true);
    expect(c.papilas.map((p) => p.id)).toEqual(["pap:12-11", "pap:11-21", "pap:21-22"]);
    const v = validarCaso(c, S);
    expect(v.falhas).toEqual([]);
    expect(v.ok).toBe(true);
    expect(c.dentes.map((d) => d.fdi)).toEqual([12, 11, 21, 22]);
  });
  it("o caso de partida não tem aviso nenhum: contatos ok e embrasuras dentro do parâmetro de estudo", () => {
    const v = validarCaso(caso0(), S);
    expect(v.avisos).toEqual([]);
    expect(medirContatos(caso0()).every((x) => x.estado === "ok")).toBe(true);
  });
  it("não medido nunca vira aprovado: liberadoParaFabricacao é falso e a lista de não medido aparece", () => {
    const v = validarCaso(caso0(), S);
    expect(v.liberadoParaFabricacao).toBe(false);
    expect(v.naoMedido.some((x) => x.startsWith("espessura_minima"))).toBe(true);
    expect(validarCaso(caso0(), null).naoMedido.some((x) => x.startsWith("z_sobre_superficie_real"))).toBe(true);
  });
  it("trechos nas pontas (confiança baixa) são INFERIDOS e o centro é observado", () => {
    const c = caso0(); const d = denteDe(c, 11);
    const t = trechosDoDente(d, d.termino, c.parametros);
    expect(t.map((x) => x.tipo)).toEqual(["inferido", "observado", "inferido"]);
    expect(t.reduce((s, x) => s + x.comprimentoMm, 0)).toBeGreaterThan(8.6);
  });
});

describe("pareamento da papila por vizinhança (sem número FDI)", () => {
  it("diastema acima da tolerância NÃO cria papila compartilhada", () => {
    const base = caso0();
    const d11 = clonar(denteDe(base, 11));
    const d21 = construirDente({ fdi: 21, uInicio: 3.0, larguraMm: 8.4, alturaCoroaMm: 10.4, vPapilaMm: 4.2 }, S);
    const r = parearPorVizinhanca([d11, d21], S, PARAMETROS_PADRAO);
    expect(r.papilas).toHaveLength(0);
    expect(r.dentes.every((d) => d.papilaInicioId === null && d.papilaFimId === null)).toBe(true);
  });
  it("a mesma regra vale para qualquer par de dentes (ex.: 31 e 41)", () => {
    const a = construirDente({ fdi: 31, uInicio: 0, larguraMm: 5.4, alturaCoroaMm: 9, vPapilaMm: 3 }, S);
    const b = construirDente({ fdi: 41, uInicio: -5.4, larguraMm: 5.4, alturaCoroaMm: 9, vPapilaMm: 3 }, S);
    const r = parearPorVizinhanca([a, b], S, PARAMETROS_PADRAO);
    expect(r.papilas.map((p) => p.id)).toEqual(["pap:41-31"]);
  });
});

describe("A1 arrasto ortogonal à curva e sobre a superfície", () => {
  it("deslocamento é perpendicular à tangente e o ponto continua na superfície", () => {
    const c = caso0(); const antes = clonar(denteDe(c, 11).termino);
    const r = arrastarPonto(c, S, 11, 4, { u: antes[4]!.u + 0.3, v: antes[4]!.v - 0.4 }, 0);
    expect(r.recusado).toBeNull();
    const dep = denteDe(r.caso, 11).termino;
    const [tu, tv] = tangente2D(antes, 4);
    const du = dep[4]!.u - antes[4]!.u, dv = dep[4]!.v - antes[4]!.v;
    expect(Math.abs(du * tu + dv * tv)).toBeLessThan(1e-9);
    expect(Math.hypot(du, dv)).toBeGreaterThan(0.01);
    expect(Math.abs(dep[4]!.z - S.z(dep[4]!.u, dep[4]!.v))).toBeLessThan(1e-9);
  });
  it("caso original não é mutado e o observado é intocável", () => {
    const c = caso0(); const h = imp(c);
    const r = arrastarPonto(c, S, 11, 4, { u: -4.3, v: -0.5 }, 1.5);
    expect(imp(c)).toBe(h);
    expect(imp(denteDe(r.caso, 11).observado)).toBe(imp(denteDe(c, 11).observado));
  });
  it("arrasto grande é limitado e informado", () => {
    const r = arrastarPonto(caso0(), S, 11, 4, { u: -4.3, v: -6 }, 1.5);
    expect(r.ajustes.join(" ")).toMatch(/limitado/);
  });
  it("ponto de papila só se move pela papila", () => {
    const r = arrastarPonto(caso0(), S, 11, 8, { u: 0, v: 1 }, 0);
    expect(r.recusado).toMatch(/papila/i);
    expect(r.caso).toBeDefined();
  });
  it("movimento que quebra a geometria é recusado e o caso não muda", () => {
    const c = caso0(); const h = imp(c);
    const r = arrastarPonto(c, S, 11, 4, { u: -4.3, v: -1.9 }, 0);
    expect(r.recusado).toMatch(/recusado/i);
    expect(imp(r.caso)).toBe(h);
  });
  it("dois toques idênticos geram o mesmo estado (determinismo)", () => {
    const a = arrastarPonto(caso0(), S, 21, 3, { u: 3.1, v: 0.9 }, 1.5), b = arrastarPonto(caso0(), S, 21, 3, { u: 3.1, v: 0.9 }, 1.5);
    expect(imp(a.caso)).toBe(imp(b.caso));
  });
});

describe("A3 arrastar o interior de um dente não mexe no vizinho nem na papila", () => {
  it("21, 12, 22 e as três papilas ficam idênticos", () => {
    const c = caso0();
    const r = arrastarPonto(c, S, 11, 4, { u: -4.3, v: -0.6 }, 1.5);
    expect(r.recusado).toBeNull();
    for (const f of [12, 21, 22]) expect(imp(denteDe(r.caso, f))).toBe(imp(denteDe(c, f)));
    expect(imp(r.caso.papilas)).toBe(imp(c.papilas));
  });
});

describe("A2 papila do par 11/21", () => {
  it("move as duas extremidades, recalcula o contato e preserva o resto do 21 (fora da janela)", () => {
    const c = caso0();
    const antesContato = medirContatos(c).find((x) => x.papilaId === "pap:11-21")!;
    const r = arrastarPapila(c, S, "pap:11-21", { u: 0, v: antesContato.vPapila - 0.8 }, 11);
    expect(r.recusado).toBeNull();
    const pa = r.caso.papilas.find((p) => p.id === "pap:11-21")!;
    expect(pa.v).toBeLessThan(antesContato.vPapila);
    const d11 = denteDe(r.caso, 11), d21 = denteDe(r.caso, 21);
    expect(d11.termino[d11.termino.length - 1]).toEqual({ u: pa.u, v: pa.v, z: pa.z });
    expect(d21.termino[0]).toEqual({ u: pa.u, v: pa.v, z: pa.z });
    const depois = medirContatos(r.caso).find((x) => x.papilaId === "pap:11-21")!;
    expect(depois.distanciaContatoPapilaMm).toBeGreaterThan(antesContato.distanciaContatoPapilaMm + 0.5);
    // áreas boas: pontos do 21 fora da janela (índices >= 1 + K + 1) idênticos
    const K = c.parametros.janelaPreservacaoPontos, o21 = denteDe(c, 21);
    for (let i = K + 1; i < o21.termino.length; i++) expect(imp(d21.termino[i])).toBe(imp(o21.termino[i]));
    // e a faixa da janela acompanhou (mudou)
    expect(imp(d21.termino[1])).not.toBe(imp(o21.termino[1]));
    // dentes não vizinhos desta papila continuam idênticos
    expect(imp(denteDe(r.caso, 22))).toBe(imp(denteDe(c, 22)));
    expect(imp(denteDe(r.caso, 12))).toBe(imp(denteDe(c, 12)));
    expect(validarCaso(r.caso, S).falhas).toEqual([]);
  });
  it("papila com embrasura aberta vira AVISO (não bloqueia) e some ao devolver", () => {
    const c = caso0();
    const r = arrastarPapila(c, S, "pap:11-21", { u: 0, v: 3.2 }, 11);
    expect(r.recusado).toBeNull();
    const v = validarCaso(r.caso, S);
    expect(v.avisos.some((a) => a.codigo === "embrasura_aberta")).toBe(true);
    expect(v.ok).toBe(true);
  });
});

describe("A4/A5 concavidade, desfazer, refazer, restaurar", () => {
  it("concavidade aprofunda o término apicalmente, respeita o limite e 0 desfaz o efeito", () => {
    const c = caso0();
    const r = definirConcavidade(c, S, 11, 0.8);
    expect(r.recusado).toBeNull();
    const a = denteDe(c, 11).termino[4]!, b = denteDe(r.caso, 11).termino[4]!;
    expect(b.v).toBeLessThan(a.v - 0.5);
    expect(denteDe(r.caso, 11).concavidadeMm).toBe(0.8);
    expect(definirConcavidade(c, S, 11, 9).recusado).toMatch(/fora de/);
    const volta = definirConcavidade(r.caso, S, 11, 0);
    expect(imp(denteDe(volta.caso, 11).termino)).toBe(imp(denteDe(c, 11).termino));
  });
  it("histórico: desfazer, refazer e restaurar original (restaurar é desfazível)", () => {
    let h = iniciarHistorico(caso0());
    const r1 = arrastarPonto(h.presente, S, 11, 4, { u: -4.3, v: -0.5 }, 1.5); h = registrar(h, r1.caso);
    const r2 = definirConcavidade(h.presente, S, 21, 0.5); h = registrar(h, r2.caso);
    const comDois = imp(h.presente);
    h = desfazer(h); expect(imp(h.presente)).toBe(imp(r1.caso));
    h = refazer(h); expect(imp(h.presente)).toBe(comDois);
    h = restaurarOriginal(h); expect(imp(h.presente)).toBe(imp(h.original));
    h = desfazer(h); expect(imp(h.presente)).toBe(comDois);
    h = carregarVersao(h, r1.caso); expect(imp(h.presente)).toBe(imp(r1.caso));
  });
  it("restaurar UM dente preserva as alterações dos outros e devolve a faixa vizinha da papila", () => {
    const c0 = caso0();
    const a = arrastarPapila(c0, S, "pap:11-21", { u: 0, v: 3.2 }, 11).caso;
    const b = definirConcavidade(a, S, 22, 0.6).caso;
    const r = restaurarDente(b, c0, 11);
    expect(imp(denteDe(r.caso, 11))).toBe(imp(denteDe(c0, 11)));
    expect(imp(denteDe(r.caso, 21))).toBe(imp(denteDe(c0, 21)));
    expect(denteDe(r.caso, 22).concavidadeMm).toBe(0.6);
    expect(validarCaso(r.caso, S).falhas).toEqual([]);
  });
});

describe("arrastar a linha inteira", () => {
  it("move o interior pela normal, mantém as papilas e o vizinho", () => {
    const c = caso0();
    const r = arrastarLinha(c, S, 11, -0.4);
    expect(r.recusado).toBeNull();
    const a = denteDe(c, 11), b = denteDe(r.caso, 11);
    expect(imp(b.termino[0])).toBe(imp(a.termino[0])); expect(imp(b.termino[8])).toBe(imp(a.termino[8]));
    expect(b.termino[4]!.v).toBeLessThan(a.termino[4]!.v - 0.3);
    expect(imp(denteDe(r.caso, 21))).toBe(imp(denteDe(c, 21)));
  });
});

describe("A6 candidatas medidas pelo motor", () => {
  it("quatro candidatas com medidas; equigengival igual ao observado; subgengival mais funda", () => {
    const c = caso0();
    const cs = gerarCandidatas(c, S, 11);
    expect(cs.map((x) => x.id)).toEqual(["supra", "equi", "sub", "sub-conc"]);
    const equi = cs.find((x) => x.id === "equi")!, sub = cs.find((x) => x.id === "sub")!, supra = cs.find((x) => x.id === "supra")!;
    expect(equi.falhas).toEqual([]);
    // as pontas ficam na papila compartilhada com o 12 (0,35 mm abaixo da ponta observada do 11); o interior de "equi" é o próprio contorno observado
    expect(equi.medidas.profundidadeSubgengivalMm).toBeCloseTo(0.35, 6);
    expect(supra.medidas.profundidadeSubgengivalMm).toBeCloseTo(0.35, 6);
    expect(sub.medidas.profundidadeSubgengivalMm).toBeGreaterThan(0.45);
    for (const x of cs) { expect(x.medidas.comprimentoMm).toBeGreaterThan(8); expect(x.medidas.trechoInferidoMm).toBeGreaterThan(0); }
    const ap = aplicarCandidata(c, S, 11, "sub");
    expect(ap.recusado).toBeNull();
    expect(denteDe(ap.caso, 11).termino[4]!.v).toBeLessThan(denteDe(c, 11).termino[4]!.v - 0.3);
    expect(aplicarCandidata(c, S, 11, "nao-existe").recusado).toMatch(/inexistente/);
  });
  it("candidata com falha é recusada ao aplicar (limite subgengival menor que a candidata)", () => {
    const c = caso0(); c.parametros.profundidadeSubgengivalMaxMm = 0.2;
    const cs = gerarCandidatas(c, S, 11);
    expect(cs.find((x) => x.id === "sub")!.falhas.some((f) => f.codigo === "profundidade_subgengival_excessiva")).toBe(true);
    expect(aplicarCandidata(c, S, 11, "sub").recusado).toMatch(/recusada/);
  });
});

describe("A7 falha provocada é detectada e corrigida preservando as áreas boas", () => {
  for (const tipo of ["invade_vizinho", "curvatura_excessiva", "auto_interseccao"] as const) {
    it(`${tipo}`, () => {
      const c = caso0(); const d = denteDe(c, 11);
      const ruim = provocarFalha(c, S, 11, tipo);
      const antes = validarTermino(d, ruim, c.parametros, S);
      expect(antes.length).toBeGreaterThan(0);
      if (tipo === "invade_vizinho") expect(antes.some((f) => f.codigo === "invade_vizinho")).toBe(true);
      if (tipo === "curvatura_excessiva") expect(antes.some((f) => f.codigo === "curvatura_excessiva")).toBe(true);
      if (tipo === "auto_interseccao") expect(antes.some((f) => f.codigo === "auto_interseccao")).toBe(true);
      const rel = corrigirTermino(c, S, 11, ruim);
      expect(rel.falhasAntes.length).toBeGreaterThan(0);
      expect(rel.falhasDepois).toEqual([]);
      expect(rel.correcoes.length).toBeGreaterThan(0);
      // áreas boas: pontos fora do conjunto alterado são idênticos ao ruim (que por sua vez era igual ao original fora do defeito)
      const n = ruim.length;
      for (let i = 0; i < n; i++) if (!rel.pontosAlterados.includes(i)) expect(imp(rel.termino[i])).toBe(imp(ruim[i]));
      expect(rel.pontosAlterados.length).toBeLessThan(n - 2);
      expect(imp(rel.termino[0])).toBe(imp(d.termino[0])); expect(imp(rel.termino[n - 1])).toBe(imp(d.termino[n - 1]));
      const ap = aplicarTermino(c, S, 11, rel.termino);
      expect(ap.recusado).toBeNull();
      expect(validarCaso(ap.caso, S).falhas).toEqual([]);
    });
  }
  it("término defeituoso não passa por aplicarTermino", () => {
    const c = caso0();
    expect(aplicarTermino(c, S, 11, provocarFalha(c, S, 11, "invade_vizinho")).recusado).toMatch(/recusado/i);
  });
});

describe("hipótese nunca vira escaneamento", () => {
  it("nenhuma operação altera o contorno observado nem a confiança", () => {
    let c = caso0(); const obs = imp(c.dentes.map((d) => d.observado));
    c = arrastarPonto(c, S, 11, 4, { u: -4.3, v: -0.5 }, 1.5).caso;
    c = arrastarPapila(c, S, "pap:11-21", { u: 0, v: 3.6 }, 11).caso;
    c = definirConcavidade(c, S, 12, 0.4).caso;
    c = arrastarLinha(c, S, 22, -0.3).caso;
    c = aplicarCandidata(c, S, 21, "sub").caso;
    expect(imp(c.dentes.map((d) => d.observado))).toBe(obs);
  });
  it("o trecho inferido é medido à parte e continua inferido depois de arrastar", () => {
    const c = arrastarPonto(caso0(), S, 11, 4, { u: -4.3, v: -0.5 }, 1.5).caso;
    const d = denteDe(c, 11);
    expect(trechosDoDente(d, d.termino, c.parametros).filter((x) => x.tipo === "inferido").length).toBe(2);
  });
});

describe("formato: leitura estrita (A9, contrato do servidor)", () => {
  it("round-trip do caso válido", () => {
    const c = caso0();
    expect(imp(lerCaso(JSON.parse(JSON.stringify(c))))).toBe(imp(c));
  });
  it("recusa NaN, FDI inválido, papila inexistente, tamanhos incoerentes e campo gigante", () => {
    const base = () => JSON.parse(JSON.stringify(caso0()));
    const m1 = base(); m1.dentes[0].termino[2].u = "x"; expect(() => lerCaso(m1)).toThrow(ErroLinha);
    const m2 = base(); m2.dentes[0].fdi = 99; expect(() => lerCaso(m2)).toThrow(/FDI/);
    const m3 = base(); m3.dentes[1].papilaFimId = "pap:xx"; expect(() => lerCaso(m3)).toThrow(/desconhecida/);
    const m4 = base(); m4.dentes[1].termino.pop(); expect(() => lerCaso(m4)).toThrow(/mesmo tamanho/);
    const m5 = base(); m5.parametros.viradaMaximaGraus = 999; expect(() => lerCaso(m5)).toThrow(/fora do limite/);
    const m6 = base(); m6.dentes[0].observado[0].confianca = 2; expect(() => lerCaso(m6)).toThrow(/confian/);
    const m7 = base(); m7.nome = "x".repeat(200_000); expect(() => lerCaso(m7)).toThrow(/tamanho/);
  });
  it("campo desconhecido é descartado", () => {
    const m = JSON.parse(JSON.stringify(caso0())); m.hackeado = true; m.dentes[0].extra = 1;
    const r = lerCaso(m) as unknown as Record<string, unknown>;
    expect(r.hackeado).toBeUndefined();
  });
  it("papila desalinhada (extremidade fora da papila) é falha mecânica", () => {
    const c = caso0(); denteDe(c, 21).termino[0]!.v += 0.5;
    expect(validarCaso(c, S).falhas.some((f) => f.codigo === "papila_desalinhada")).toBe(true);
  });
});
