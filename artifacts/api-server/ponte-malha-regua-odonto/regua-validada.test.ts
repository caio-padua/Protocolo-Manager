// ETAPA 2B · item 2 — lacuna da referencia (desvio D1). Grupo "D1": EVIDENCIA do defeito na referencia intacta.
// Grupo "validada": a correcao (NAO_MEDIDO + null) e a paridade com a referencia em entrada valida.
import { describe, expect, test } from "bun:test";
import { ceuDeEntrada, medirBerco, medirBorda, medirFolga, resultadoDaPeca, type Status } from "../referencia-regua-odonto/regua";
import { ceuDeEntradaValidado, medirBercoValidado, medirBordaValidada, medirFolgaValidada, resultadoDaPecaValidado } from "./regua-validada";

const F = { minMm: 0.02, maxMm: 0.08, areaForaToleradaPct: 0 };
const PE = { coneMinGraus: 6, areaRetentivaToleradaPct: 0 };
const nenhumNumeroInvalido = (o: unknown): boolean => JSON.stringify(o, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "INVALIDO" : v === undefined ? "INVALIDO" : v)).indexOf("INVALIDO") < 0;
const todosNulos = (o: Record<string, unknown>, exceto: string[]): boolean => Object.entries(o).every(([k, v]) => exceto.includes(k) || v === null);

describe("D1 · a referencia INTACTA calcula antes de validar (evidencia do desvio)", () => {
  test("lista vazia: status sai certo, mas maxMm = -Infinity e quantis undefined", () => { const l = medirFolga([], [], F, 0.005); expect(l.status).toBe("NAO_MEDIDO"); expect(l.maxMm).toBe(-Infinity); expect(l.p50Mm).toBeUndefined(); });
  test("berco sem amostras inventa direcoesLivres = 6", () => { expect(medirBerco([], [], [], 1e-6, 0).direcoesLivres).toBe(6); });
  test("entrada sem amostras inventa eixo [0,0,1] e cone de -180 graus", () => { const l = ceuDeEntrada([], [], PE); expect(l.eixo).toEqual([0, 0, 1]); expect(l.aberturaConeGraus).toBe(-180); });
  test("borda sem trechos devolve p95 = 0 e pior = 0 (zero inventado)", () => { const l = medirBorda([], 0.1, 0.01); expect(l.p95Mm).toBe(0); expect(l.piorMm).toBe(0); });
  test("areas a mais que distancias: sai ENCAIXA", () => { expect(medirFolga([0.04, 0.04], [1, 1, 5], F, 0.005).status).toBe("ENCAIXA"); });
  test("areas a menos que distancias: sai ENCAIXA", () => { expect(medirFolga([0.04, 0.04, 0.04], [1, 1], F, 0.005).status).toBe("ENCAIXA"); });
  test("area NaN: sai ENCAIXA", () => { expect(medirFolga([0.04, 0.04], [1, NaN], F, 0.005).status).toBe("ENCAIXA"); });
  test("distancia NaN: sai ENCAIXA", () => { expect(medirFolga([0.04, NaN], [1, 1], F, 0.005).status).toBe("ENCAIXA"); });
  test("desvio NaN na borda: sai ENCAIXA com p95 NaN", () => { const l = medirBorda([{ comprimentoMm: 1, desvioMm: NaN, origem: "HUMANO" }], 0.1, 0.01); expect(l.status).toBe("ENCAIXA"); expect(Number.isNaN(l.p95Mm)).toBe(true); });
  test("resultado da peca com status desconhecido: sai ENCAIXA", () => { expect(resultadoDaPeca(["ENCAIXA", "ENCAIXA", "ENCAIXA", "XYZ" as unknown as Status])).toBe("ENCAIXA"); });
});

describe("validada · FOLGA", () => {
  test("sem amostras: NAO_MEDIDO, sem_amostras, tudo null", () => { const l = medirFolgaValidada([], [], F, 0.005); expect(l.status).toBe("NAO_MEDIDO"); expect(l.motivo).toBe("sem_amostras"); expect(todosNulos(l as never, ["status", "motivo", "incertezaMm"])).toBe(true); expect(nenhumNumeroInvalido(l)).toBe(true); });
  test("comprimentos incompativeis (areas a mais ou a menos): NAO_MEDIDO", () => { expect(medirFolgaValidada([0.04, 0.04], [1, 1, 5], F, 0.005)).toMatchObject({ status: "NAO_MEDIDO", motivo: "comprimentos_incompativeis" }); expect(medirFolgaValidada([0.04, 0.04, 0.04], [1, 1], F, 0.005).motivo).toBe("comprimentos_incompativeis"); });
  test("distancia NaN, Infinity ou texto: NAO_MEDIDO", () => { for (const x of [NaN, Infinity, -Infinity, "0.04"]) expect(medirFolgaValidada([0.04, x], [1, 1], F, 0.005)).toMatchObject({ status: "NAO_MEDIDO", motivo: "distancia_nao_finita" }); });
  test("area NaN, Infinity, zero ou negativa: NAO_MEDIDO", () => { for (const a of [NaN, Infinity, 0, -1]) expect(medirFolgaValidada([0.04, 0.04], [1, a], F, 0.005)).toMatchObject({ status: "NAO_MEDIDO", motivo: "area_invalida" }); });
  test("faixa ou incerteza invalidas: NAO_MEDIDO", () => { expect(medirFolgaValidada([0.04], [1], { minMm: 0.08, maxMm: 0.02, areaForaToleradaPct: 0 }, 0.005).motivo).toBe("faixa_invalida"); expect(medirFolgaValidada([0.04], [1], F, NaN).motivo).toBe("incerteza_invalida"); expect(medirFolgaValidada([0.04], [1], F, -1).motivo).toBe("incerteza_invalida"); });
  test("entrada que nao e lista: NAO_MEDIDO", () => { expect(medirFolgaValidada(undefined, [1], F, 0.005).motivo).toBe("entrada_nao_e_lista"); });
  test("paridade: entrada valida da exatamente o que a referencia da", () => { const d = [0.04, 0.05, 0.03], a = [1, 2, 3]; const o = medirFolga(d, a, F, 0.005), v = medirFolgaValidada(d, a, F, 0.005); expect(v.status).toBe(o.status); expect(v.motivo).toBe(o.motivo); expect(v.p50Mm).toBe(o.p50Mm); expect(v.areaNaFaixaPct).toBe(o.areaNaFaixaPct); });
});

describe("validada · ENTRADA, BERCO, BORDA, PECA", () => {
  test("entrada sem amostras: NAO_MEDIDO com eixo e angulos null (nada de [0,0,1] nem -180)", () => { const l = ceuDeEntradaValidado([], [], PE); expect(l).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_amostras", eixo: null, aberturaConeGraus: null, areaRetentivaMm2: null }); });
  test("entrada: normal NaN, nao unitaria, area invalida e comprimentos incompativeis = NAO_MEDIDO", () => {
    expect(ceuDeEntradaValidado([[0, 0, NaN]], [1], PE).motivo).toBe("normal_nao_finita"); expect(ceuDeEntradaValidado([[0, 0, 2]], [1], PE).motivo).toBe("normal_nao_unitaria");
    expect(ceuDeEntradaValidado([[0, 0, 1]], [-1], PE).motivo).toBe("area_invalida"); expect(ceuDeEntradaValidado([[0, 0, 1]], [1, 1], PE).motivo).toBe("comprimentos_incompativeis");
  });
  test("entrada valida: mesmo resultado da referencia", () => { const n: [number, number, number][] = [[0, 0, 1], [0.1736481776669303, 0, 0.984807753012208], [-0.1736481776669303, 0, 0.984807753012208]]; const a = [1, 1, 1]; const o = ceuDeEntrada(n, a, PE), v = ceuDeEntradaValidado(n, a, PE); expect(v.status).toBe(o.status); expect(v.aberturaConeGraus).toBe(o.aberturaConeGraus); });
  test("berco sem amostras: direcoesLivres = null (nao 6)", () => { expect(medirBercoValidado([], [], [], 1e-6, 0)).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_amostras", direcoesLivres: null, autovaloresRelativos: null }); });
  test("berco: vetor NaN, area invalida, comprimentos incompativeis, parametro invalido = NAO_MEDIDO", () => {
    const p = Array.from({ length: 6 }, (_, i): [number, number, number] => [i, 0, 0]), n = p.map((): [number, number, number] => [0, 0, 1]), a = p.map(() => 1);
    expect(medirBercoValidado([...p.slice(1), [NaN, 0, 0]], n, a, 1e-6, 0).motivo).toBe("vetor_nao_finito"); expect(medirBercoValidado(p, n, a.map((x, i) => (i ? x : 0)), 1e-6, 0).motivo).toBe("area_invalida");
    expect(medirBercoValidado(p, n, a.slice(1), 1e-6, 0).motivo).toBe("comprimentos_incompativeis"); expect(medirBercoValidado(p, n, a, NaN, 0).motivo).toBe("parametro_invalido"); expect(medirBercoValidado(p, n, a, 1e-6, 7).motivo).toBe("parametro_invalido");
  });
  test("borda sem trechos: NAO_MEDIDO sem_amostras, p95 e pior null (nao 0)", () => { expect(medirBordaValidada([], 0.1, 0.01)).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_amostras", p95Mm: null, piorMm: null, pctPorOrigem: null }); });
  test("borda: desvio NaN, comprimento zero, origem desconhecida = NAO_MEDIDO (nunca ENCAIXA)", () => {
    expect(medirBordaValidada([{ comprimentoMm: 1, desvioMm: NaN, origem: "HUMANO" }], 0.1, 0.01)).toMatchObject({ status: "NAO_MEDIDO", motivo: "desvio_nao_finito" });
    expect(medirBordaValidada([{ comprimentoMm: 0, desvioMm: 0.01, origem: "HUMANO" }], 0.1, 0.01).motivo).toBe("comprimento_invalido"); expect(medirBordaValidada([{ comprimentoMm: 1, desvioMm: 0.01, origem: "TESTEMUNHA" }], 0.1, 0.01).motivo).toBe("origem_invalida");
  });
  test("borda valida: mesmo resultado da referencia", () => { const t = [{ comprimentoMm: 18, desvioMm: 0.03, origem: "HUMANO" as const }, { comprimentoMm: 2, desvioMm: 0.03, origem: "COLORACAO" as const }]; expect(medirBordaValidada(t, 0.1, 0.01).status).toBe(medirBorda(t, 0.1, 0.01).status); });
  test("peca: so aceita 4 status conhecidos; o resto e NAO_MEDIDO", () => {
    expect(resultadoDaPecaValidado(["ENCAIXA", "ENCAIXA", "ENCAIXA", "XYZ"])).toBe("NAO_MEDIDO"); expect(resultadoDaPecaValidado(["ENCAIXA", "ENCAIXA", "ENCAIXA"])).toBe("NAO_MEDIDO"); expect(resultadoDaPecaValidado(null)).toBe("NAO_MEDIDO");
    expect(resultadoDaPecaValidado(["ENCAIXA", "ENCAIXA", "ENCAIXA", "ENCAIXA"])).toBe("ENCAIXA"); expect(resultadoDaPecaValidado(["ENCAIXA", "AJUSTA", "ENCAIXA", "ENCAIXA"])).toBe("AJUSTA"); expect(resultadoDaPecaValidado(["ENCAIXA", "NAO_MEDIDO", "AJUSTA", "ENCAIXA"])).toBe("NAO_MEDIDO"); expect(resultadoDaPecaValidado(["NAO_ENCAIXA", "NAO_MEDIDO", "ENCAIXA", "ENCAIXA"])).toBe("NAO_ENCAIXA");
  });
});
