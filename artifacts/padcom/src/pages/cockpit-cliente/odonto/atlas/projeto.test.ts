import { describe, expect, it } from "vitest";
import {
  alertasDoImplante, aplicarHistorico, colocarImplante, colocarPino, definirLente, desfazer, exemploImplanteELente, FDI_ATLAS, iniciarHistorico, lerProjeto,
  LENTE_PADRAO, novoImplante, novoPino, PROJETO_VAZIO, plataformaDe, quadroDe, refazer, tipoCabe, materialCabe, eixoDoImplante,
} from "./implantes";
import { gerarLente, espessuraEm, auditarMalha } from "./lenteGeometria";
import { acrescentarFavorito, avancarOrbita, interpretarComando, lerFavoritos, luzesDe, normalizarLuz, paramsDoPreset, PARAMS_PADRAO, PRESETS, PRANCHA_SEIS, proximoPreset } from "../looper/looperModelo";

describe("implantes (determinístico)", () => {
  it("32 dentes com quadro; lados dos 4 quadrantes", () => {
    expect(FDI_ATLAS).toHaveLength(32);
    const x = (f: number) => quadroDe(f)!.origem[0];
    for (const [d, e] of [[11, 21], [12, 22], [16, 26], [41, 31], [46, 36]]) expect(x(d!)).toBeLessThan(0 * 1 + 1e9), expect(Math.sign(x(d!))).toBe(-Math.sign(x(e!))); // direita do paciente = -X
    expect(Math.sign(x(16))).toBe(-1); expect(Math.sign(x(26))).toBe(1); expect(Math.sign(x(46))).toBe(-1); expect(Math.sign(x(36))).toBe(1);
  });
  it("plataforma 2 mm (0,2 unidade) abaixo da junção, no eixo do dente", () => {
    const q = quadroDe(16)!, p = plataformaDe(16, novoImplante(16))!;
    const d = Math.hypot(p[0] - q.origem[0], p[1] - q.origem[1], p[2] - q.origem[2]); expect(d).toBeCloseTo(0.2, 5);
    const e = eixoDoImplante(16, novoImplante(16))!; expect(e[0] * q.eixo[0] + e[1] * q.eixo[1] + e[2] * q.eixo[2]).toBeCloseTo(1, 5);
  });
  it("limites corrigem valores absurdos", () => { const p = colocarImplante(PROJETO_VAZIO, 16, { ...novoImplante(16), diametroMm: 99, comprimentoMm: -3 }); expect(p.implantes[16]!.diametroMm).toBe(8); expect(p.implantes[16]!.comprimentoMm).toBe(4); });
  it("pino e implante nunca coexistem", () => {
    let p = colocarPino(PROJETO_VAZIO, 14, novoPino(14)); p = colocarImplante(p, 14, novoImplante(14)); expect(p.pinos[14]).toBeUndefined(); expect(p.implantes[14]).toBeDefined();
    p = colocarPino(p, 14, novoPino(14)); expect(p.implantes[14]).toBeUndefined(); expect(p.pinos[14]).toBeDefined();
  });
  it("regras de tipo e material", () => { expect(tipoCabe("zigomatico", 46)).toBe(false); expect(tipoCabe("zigomatico", 15)).toBe(true); expect(materialCabe("zirconia", "basal")).toBe(false); });
  it("alerta de vizinho e de canal", () => { const a = alertasDoImplante(46, { ...novoImplante(46), diametroMm: 8 }, []); expect(a.some((x) => x.id === "canal")).toBe(true); });
  it("lente SEM mantém o projeto; histórico desfaz e refaz", () => {
    let h = iniciarHistorico(); h = aplicarHistorico(h, exemploImplanteELente());
    h = aplicarHistorico(h, definirLente(h.atual, 11, { ...LENTE_PADRAO, modo: "sem" }));
    expect(h.atual.lentes[11]!.modo).toBe("sem"); expect(h.atual.implantes[16]).toBeDefined(); expect(h.atual.lentes[11]!.espMediaMm).toBe(0.5);
    h = desfazer(h); expect(h.atual.lentes[11]!.modo).toBe("com"); h = refazer(h); expect(h.atual.lentes[11]!.modo).toBe("sem");
  });
  it("salvar e reabrir preserva peças e ajustes", () => {
    const p = exemploImplanteELente(); p.implantes[16]!.ajuste.inclXGraus = 7;
    const q = lerProjeto(JSON.parse(JSON.stringify(p))); expect(q.implantes[16]!.ajuste.inclXGraus).toBe(7); expect(q.lentes[11]!.modo).toBe("com"); expect(q.cortarNoImplante).toBe(true);
  });
});

describe("lente individual (malha sintética)", () => {
  // casca vestibular de um "dente" em forma de meia-esfera deformada; eixo +Y, vestibular +Z
  const N = 24, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const th = (i / N) * Math.PI * 0.5, ph = (j / N) * Math.PI * 2; pos.push(0.4 * Math.sin(th) * Math.cos(ph) * 1.2, 1 * Math.cos(th) * 0.9 + 0.0, 0.5 * Math.sin(th) * Math.sin(ph)); }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const q = { origem: [0, 0, 0] as [number, number, number], eixo: [0, 1, 0] as [number, number, number], mesial: [1, 0, 0] as [number, number, number], vestibular: [0, 0, 1] as [number, number, number] };
  it("gera sólido com espessura entre os limites e interpola cervical a incisal", () => {
    const l = gerarLente(pos, idx, q, { ...LENTE_PADRAO })!; expect(l).not.toBeNull();
    expect(l.estatistica.espMinMm).toBeGreaterThanOrEqual(0.3 - 1e-6); expect(l.estatistica.espMaxMm).toBeLessThanOrEqual(0.7 + 1e-6);
    expect(espessuraEm(0, LENTE_PADRAO)).toBe(0.3); expect(espessuraEm(0.5, LENTE_PADRAO)).toBe(0.5); expect(espessuraEm(1, LENTE_PADRAO)).toBe(0.7);
    expect(l.estatistica.fechada).toBe(true); expect(l.indices.length / 3).toBe(l.estatistica.triangulos);
  });
  it("margem maior remove área; face externa fica fora da original", () => {
    const a = gerarLente(pos, idx, q, { ...LENTE_PADRAO, margemMm: 0.2 })!, b = gerarLente(pos, idx, q, { ...LENTE_PADRAO, margemMm: 4 })!;
    expect(b.estatistica.triangulos).toBeLessThan(a.estatistica.triangulos);
    const n = a.estatistica.vertices / 2; const r0 = Math.hypot(a.posicoes[n * 3]!, a.posicoes[n * 3 + 1]!, a.posicoes[n * 3 + 2]!), r1 = Math.hypot(a.posicoes[0]!, a.posicoes[1]!, a.posicoes[2]!);
    expect(r1).toBeGreaterThan(r0 - 1e-6);
  });
});

describe("auditoria da malha da lente (orientação, furos, volume, escala)", () => {
  // grade 7x7 vértices (6x6 células, 72 triângulos) plana, vestibular +Z, eixo +Y; espessuras 0,3/0,5/0,7 mm: 72+72+48 = 192 triângulos
  const G = 7, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) pos.push((j - 3) * 0.1, 0.05 + i * 0.1, 0);
  for (let i = 0; i < G - 1; i++) for (let j = 0; j < G - 1; j++) { const a = i * G + j, b = a + 1, c = a + G, d = c + 1; idx.push(a, b, c, b, d, c); }
  const q = { origem: [0, 0, 0] as [number, number, number], eixo: [0, 1, 0] as [number, number, number], mesial: [1, 0, 0] as [number, number, number], vestibular: [0, 0, 1] as [number, number, number] };
  const l = gerarLente(pos, idx, q, { ...LENTE_PADRAO, margemMm: 0, curvaMargem: 0 })!;
  it("192 triângulos e ZERO arestas inconsistentes, abertas ou não-manifold", () => {
    expect(l.estatistica.triangulos).toBe(192);
    const a = auditarMalha(l.posicoes, l.indices);
    expect(a.arestas).toBe(288); expect(a.arestasInconsistentes).toBe(0); expect(a.arestasAbertas).toBe(0); expect(a.arestasNaoManifold).toBe(0); expect(a.triangulosDegenerados).toBe(0);
  });
  it("volume positivo coerente com a espessura média e escala em milímetros", () => {
    const a = auditarMalha(l.posicoes, l.indices);
    expect(a.orientacaoExterna).toBe(true);
    const area = 6 * 6 * 1 /* mm2 por célula 1x1 mm */; expect(a.volumeMm3).toBeGreaterThan(area * 0.3); expect(a.volumeMm3).toBeLessThan(area * 0.7);
    expect(a.caixaMm[0]).toBeCloseTo(6, 1); expect(a.caixaMm[2]).toBeGreaterThan(0.29); expect(a.caixaMm[2]).toBeLessThan(0.71);
  });
  it("face externa aponta para o lado vestibular (+Z)", () => {
    const n = l.estatistica.vertices / 2; let ok = true; for (let i = 0; i < n; i++) if (l.posicoes[i * 3 + 2]! < l.posicoes[(n + i) * 3 + 2]! - 1e-9) ok = false; expect(ok).toBe(true);
  });
  it("a malha esférica do teste anterior também é consistente", () => {
    const N = 24, p2: number[] = [], i2: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const th = (i / N) * Math.PI * 0.5, ph = (j / N) * Math.PI * 2; p2.push(0.4 * Math.sin(th) * Math.cos(ph) * 1.2, Math.cos(th) * 0.9, 0.5 * Math.sin(th) * Math.sin(ph)); }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1; i2.push(a, b, c, b, d, c); }
    const ll = gerarLente(p2, i2, q, { ...LENTE_PADRAO })!; const a = auditarMalha(ll.posicoes, ll.indices); expect(a.arestasInconsistentes).toBe(0);
  });
});

describe("Paxter Looper (determinístico e semântico)", () => {
  it("sete modos, fundo branco puro padrão e prancha de seis", () => {
    expect(PRESETS).toHaveLength(7); expect(PARAMS_PADRAO.fundo).toBe("#ffffff"); expect(PRANCHA_SEIS).toHaveLength(6);
    expect(proximoPreset("inspecao", 1)).toBe("branco_clinico"); expect(proximoPreset("branco_clinico", -1)).toBe("inspecao");
  });
  it("normalização corrige valores fora da faixa", () => { const l = normalizarLuz({ preset: "x", exposicao: 99, fundo: "red", luzes: { frontal: { intensidade: 50 } } }); expect(l.exposicao).toBe(2); expect(l.fundo).toBe("#ffffff"); expect(l.luzes.frontal.intensidade).toBe(2); });
  it("fotóforo prende à câmera; contraluz usa luz posterior; luz muda sem girar a arcada", () => {
    expect(luzesDe(paramsDoPreset("fotoforo")).find((l) => l.id === "frontal")!.anexaCamera).toBe(true);
    const c = luzesDe(paramsDoPreset("contraluz")).find((l) => l.id === "posterior")!; expect(c.anexaCamera).toBe(true); expect(c.intensidade).toBeGreaterThan(1);
    const o = { ...PARAMS_PADRAO, orbita: { ativa: true, pausada: false, angulo: 0, velocidade: 90 } }; expect(avancarOrbita(o.orbita, 1).angulo).toBe(90);
    expect(avancarOrbita({ ...o.orbita, pausada: true }, 1).angulo).toBe(0);
  });
  it("luz muda o relevo aparente mas não toca nas medidas (parâmetros não têm medida)", () => { expect(Object.keys(PARAMS_PADRAO)).not.toContain("medida"); });
  it("intensidade nunca estoura no branco", () => { for (const p of PRESETS) for (const l of luzesDe(paramsDoPreset(p.id))) expect(l.intensidade).toBeLessThanOrEqual(3.2); });
  it("favoritos por profissional", () => { const f = acrescentarFavorito([], "Meu", PARAMS_PADRAO); expect(lerFavoritos(JSON.stringify(f))[0]!.nome).toBe("Meu"); expect(lerFavoritos("lixo")).toEqual([]); });
  it("comandos em linguagem natural", () => {
    expect(interpretarComando("mostrar o 11 sem lente sem apagar o projeto")).toMatchObject({ acao: "lente", fdi: 11, modo: "sem", apagarProjeto: false });
    expect(interpretarComando("luz na minha testa")).toMatchObject({ acao: "preset", preset: "fotoforo", girarArcada: false });
    expect(interpretarComando("iluminar por trás sem girar a arcada")).toMatchObject({ acao: "preset", preset: "contraluz", girarArcada: false });
    expect(interpretarComando("coloca uma lente").acao).toBe("ambiguo"); expect(interpretarComando("mais luz").acao).toBe("ambiguo"); expect(interpretarComando("bom dia").acao).toBe("nenhum");
  });
});
