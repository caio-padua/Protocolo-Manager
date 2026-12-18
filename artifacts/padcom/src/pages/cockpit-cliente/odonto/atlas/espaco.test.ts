import { describe, expect, it } from "vitest";
import { alternativasCompativeis, calcularEspaco, compararReimportacao, exportarDxf, exportarStl, importarDxf, importarStl, MATERIAIS_LENTE, type PontoEspaco } from "./espacoEIntercambio";
import { auditarMalha, gerarLente } from "./lenteGeometria";
import { LENTE_PADRAO } from "./implantes";

const mat = MATERIAIS_LENTE[0]!;
const pontos = (livre: number): PontoEspaco[] => Array.from({ length: 9 }, (_, i) => ({ espacoLivreMm: livre, origem: "antagonista" as const, ateContornoFinalMm: 0.5 + (i % 3) * 0.1 }));
describe("espaço disponível (engenharia reversa própria)", () => {
  it("caso 1: espaço normal cabe, mapas de espessura e de espaço são distintos", () => {
    const r = calcularEspaco({ pontos: pontos(1.0), registroMordida: true, material: mat });
    expect(r.veredito).toBe("cabe"); expect(r.contagem.cabe).toBe(9); expect(r.mapaEspessuraMm).not.toEqual(r.mapaEspacoMm.map(Number)); expect(r.pontos[0]!.origem).toBe("antagonista");
  });
  it("caso 2: igual ao 1 exceto espaço reduzido: não cabe, diz onde e por quê, e pede revisão", () => {
    const r = calcularEspaco({ pontos: pontos(0.55), registroMordida: true, material: mat });
    expect(r.veredito).toBe("nao_cabe"); expect(r.precisaRevisao).toBe(true); expect(r.contagem.interferencia).toBeGreaterThan(0);
    expect(r.pontos.find((p) => p.status === "interferencia")!.motivo).toMatch(/faltam .* mm/);
    expect(alternativasCompativeis({ pontos: pontos(0.55), registroMordida: true, material: mat })[0]!.espessuraMm).toBeCloseTo(0.45, 2);
  });
  it("caso 3: sem registro de mordida suficiente: inconclusivo, nada estimado", () => {
    const r = calcularEspaco({ pontos: pontos(1.0), registroMordida: false, material: mat });
    expect(r.veredito).toBe("inconclusivo"); expect(r.contagem.incerto).toBe(9); expect(r.pontos.every((p) => p.folgaMm === null)).toBe(true);
    expect(alternativasCompativeis({ pontos: pontos(1.0), registroMordida: false, material: mat })[0]!.compativel).toBe(false);
  });
  it("recalcula depois de ajuste de espessura e respeita o mínimo do material", () => {
    const base = { pontos: pontos(0.55), registroMordida: true, material: mat };
    expect(calcularEspaco({ ...base, espessuraAjusteMm: 0.4 }).veredito).toBe("cabe");
    expect(calcularEspaco({ ...base, espessuraAjusteMm: 0.2 }).contagem.interferencia).toBe(9);
    expect(calcularEspaco({ ...base, material: MATERIAIS_LENTE[2]!, espessuraAjusteMm: 0.4 }).veredito).toBe("nao_cabe");
  });
  it("ponto sem medida nunca é completado", () => {
    const p = pontos(1.0); p[4] = { espacoLivreMm: null, origem: "sem_medida", ateContornoFinalMm: 0.5 };
    const r = calcularEspaco({ pontos: p, registroMordida: true, material: mat }); expect(r.pontos[4]!.status).toBe("incerto"); expect(r.veredito).toBe("inconclusivo");
  });
});
describe("intercâmbio STL (exocad) e DXF (AutoCAD)", () => {
  const G = 7, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) pos.push((j - 3) * 0.1, 0.05 + i * 0.1, 0);
  for (let i = 0; i < G - 1; i++) for (let j = 0; j < G - 1; j++) { const a = i * G + j, b = a + 1, c = a + G, d = c + 1; idx.push(a, b, c, b, d, c); }
  const q = { origem: [0, 0, 0] as [number, number, number], eixo: [0, 1, 0] as [number, number, number], mesial: [1, 0, 0] as [number, number, number], vestibular: [0, 0, 1] as [number, number, number] };
  const l = gerarLente(pos, idx, q, { ...LENTE_PADRAO, margemMm: 0, curvaMargem: 0 })!;
  const h = { nome: "Lente 11", versao: 3, unidade: "mm" as const };
  it("STL: unidade, versão no cabeçalho, 192 triângulos, ida e volta sem deslocamento e malha íntegra", () => {
    const txt = exportarStl(h, l.posicoes, l.indices); expect(txt.split("\n")[0]).toContain("v3_unidade_mm"); expect((txt.match(/facet normal/g) ?? []).length).toBe(192);
    const c = compararReimportacao(l.posicoes, l.indices, importarStl(txt)); expect(c.triangulosIguais).toBe(true); expect(c.desvioMaxUm).toBeLessThan(1); expect(c.auditoria.arestasInconsistentes).toBe(0); expect(c.auditoria.arestasAbertas).toBe(0);
  });
  it("DXF: 3DFACE por triângulo, $INSUNITS em mm, ida e volta íntegra", () => {
    const txt = exportarDxf(h, l.posicoes, l.indices); expect(txt).toContain("$INSUNITS\n70\n4"); expect((txt.match(/3DFACE/g) ?? []).length).toBe(192);
    const c = compararReimportacao(l.posicoes, l.indices, importarDxf(txt)); expect(c.triangulosIguais).toBe(true); expect(c.desvioMaxUm).toBeLessThan(1); expect(auditarMalha(l.posicoes, l.indices).arestasInconsistentes).toBe(0);
  });
  it("modificação detectada na reimportação (retorno para comparar alterações)", () => {
    const m = importarStl(exportarStl(h, l.posicoes, l.indices)); m.pos[2] += 0.05; // 50 micrômetros em um vértice
    expect(compararReimportacao(l.posicoes, l.indices, m).desvioMaxUm).toBeGreaterThan(40);
  });
});
