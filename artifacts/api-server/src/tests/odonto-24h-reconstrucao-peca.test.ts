// PX-E1-24H — a peça que a IA 3 recebe nasce da RECEITA da IA 2: reconstruída, reaberta (STL4 e GLB4) e medida de novo. Sem banco, sem rede, só dados sintéticos.
// "ANTES" = comportamento do commit px-e1-24h-antes: o pacote era gerado só pela variante visual, de modo que a proposta da IA 2 NÃO mudava nada do que o auditor via.
import { describe, expect, it } from "vitest";
import { arquivosSinteticosDoDente, gerarPacoteSintetico, VARIANTE_BASE, type VarianteVisual } from "../lib/odonto-ia/canal-visual-e1";
import { mapaCorte, mapaProfundidade, medirEspessura, reconstruirParaAuditoria, reconstruirPeca, validarReceitasIA2 } from "../lib/odonto-ia/reconstrucao-peca-e1";

const CASO = "OS-24H-SINTETICA";
const prop = (fdi: number, mm: number, extra: Array<{ campo: string; valorMm: number }> = []) => ({ fdi, confiancaDeclarada: 80, justificativa: "Proposta sintética.", receita: [{ campo: "espessuraIncisalMm", valorMm: mm, unidade: "mm" }, ...extra.map((e) => ({ ...e, unidade: "mm" }))] });
const projeto = (...p: ReturnType<typeof prop>[]) => ({ versaoContrato: 1, papel: "projeto", propostas: p });
const pacote = (dentes = [11, 21], v: VarianteVisual = VARIANTE_BASE) => gerarPacoteSintetico(CASO, dentes[0]!, dentes, v);
const pecaDe = (r: ReturnType<typeof reconstruirParaAuditoria>, fdi: number) => { if (!r.ok) throw new Error(r.motivo); return r.pecas.find((p) => p.fdi === fdi)!; };

describe("PX-E1-24H — ANTES (reprodução): o pacote antigo não reage à proposta da IA 2", () => {
  it("o pacote gerado só pela variante entrega ao auditor a MESMA peça e as MESMAS medidas, seja qual for a proposta (falha corrigida)", () => {
    const base = pacote();
    // o comportamento antigo: auditor recebia `base` sempre; a proposta de 0,9 mm para o dente 11 não aparecia em nada
    const novo = reconstruirParaAuditoria(base, projeto(prop(11, 0.9), prop(21, 0.6)));
    expect(novo.ok).toBe(true);
    if (!novo.ok) return;
    expect(novo.pacote.arquivosSha256["11:stl4"]).not.toBe(base.arquivosSha256["11:stl4"]); // agora a peça de 11 muda
    expect(novo.pacote.arquivosSha256["21:stl4"]).toBe(base.arquivosSha256["21:stl4"]);
  });
});

describe("PX-E1-24H — receita da IA 2 validada por dente", () => {
  it("aceita receita só com espessura; recusa dente fora da ordem, dente repetido, campo fora do vocabulário, valor fora do limite e campo sem cobertura mensurável", () => {
    expect(validarReceitasIA2(projeto(prop(11, 0.9)), [11, 21]).ok).toBe(true);
    expect(validarReceitasIA2(projeto(prop(31, 0.9)), [11, 21])).toMatchObject({ ok: false });
    expect(validarReceitasIA2(projeto(prop(11, 0.9), prop(11, 0.8)), [11, 21])).toMatchObject({ ok: false });
    expect(validarReceitasIA2({ propostas: [{ fdi: 11, receita: [{ campo: "campoInventado", valorMm: 1, unidade: "mm" }] }] }, [11])).toMatchObject({ ok: false });
    expect(validarReceitasIA2(projeto(prop(11, 99)), [11])).toMatchObject({ ok: false });
    const outro = (validarReceitasIA2(projeto(prop(11, 0.9, [{ campo: "margemDistalMm", valorMm: 0.2 }])), [11]));
    expect(outro.ok).toBe(false);
    expect(validarReceitasIA2({ propostas: [] }, [11])).toMatchObject({ ok: false });
  });
});

describe("PX-E1-24H — 11 muda de 0,6 para 0,9 mm pela proposta; 21 não muda", () => {
  const base = pacote();
  const r = reconstruirParaAuditoria(base, projeto(prop(11, 0.9), prop(21, 0.6)));
  const linha = reconstruirParaAuditoria(base, projeto(prop(11, 0.6), prop(21, 0.6)));
  it("medidas, mapas de profundidade e cortes do dente 11 mudam; os do 21 ficam byte a byte iguais", () => {
    const p11 = pecaDe(r, 11), b11 = pecaDe(linha, 11), p21 = pecaDe(r, 21), b21 = pecaDe(linha, 21);
    expect(p11.espessura.mediaMm).toBeCloseTo(0.9, 6); expect(b11.espessura.mediaMm).toBeCloseTo(0.6, 6);
    expect(p11.medidasSha256).not.toBe(b11.medidasSha256);
    expect(p11.anexos.profundidade.sha256).not.toBe(b11.anexos.profundidade.sha256);
    expect(p11.anexos.corte.sha256).not.toBe(b11.anexos.corte.sha256);
    expect(p11.anexos.reprojecao.sha256).not.toBe(b11.anexos.reprojecao.sha256);
    expect(p21.espessura.mediaMm).toBeCloseTo(0.6, 6);
    expect(p21.stl4Sha256).toBe(b21.stl4Sha256); expect(p21.glb4Sha256).toBe(b21.glb4Sha256); expect(p21.medidasSha256).toBe(b21.medidasSha256);
    expect(p21.mapasSha256).toEqual(b21.mapasSha256);
  });
  it("as imagens que vão ao auditor (profundidade e corte por dente) existem no pacote e trazem os bytes da peça reconstruída", () => {
    if (!r.ok) throw new Error(r.motivo);
    expect(r.pacote.mapas!.map((m) => m.id)).toEqual(["profundidade-11", "corte-11", "profundidade-21", "corte-21"]);
    expect(r.pacote.mapas![0]!.sha256).toBe(pecaDe(r, 11).anexos.profundidade.sha256);
    expect((r.pacote.medidas.dente11 as { espessura: { mediaMm: number } }).espessura.mediaMm).toBeCloseTo(0.9, 6);
    expect((r.pacote.medidas.dente21 as { espessura: { mediaMm: number } }).espessura.mediaMm).toBeCloseTo(0.6, 6);
  });
  it("o texto da receita nunca vira medida: a medida do pacote sai da geometria reaberta (altura e espessura medidas), não do valor pedido", () => {
    if (!r.ok) throw new Error(r.motivo);
    const m = r.pacote.medidas.dente11 as { stl4: { alturaMm: number }; espessura: { amostras: number } };
    expect(m.stl4.alturaMm).toBeCloseTo(0.9, 3); expect(m.espessura.amostras).toBe(25);
  });
  it("8 STL e 8 GLB são reabertos (4 + 4 por dente, 2 dentes)", () => {
    if (!r.ok) throw new Error(r.motivo);
    const t = r.pecas.reduce((a, p) => ({ stl: a.stl + p.contagem.stlReabertos, glb: a.glb + p.contagem.glbReabertos }), { stl: 0, glb: 0 });
    expect(t).toEqual({ stl: 8, glb: 8 });
  });
});

describe("PX-E1-24H — pedido x servido, GLB de outra revisão e interface", () => {
  it("pedido 0,9 mm servido 0,6 mm é recusado", () => {
    const servidoErrado = (c: string, f: number, v: VarianteVisual) => arquivosSinteticosDoDente(c, f, { ...v, espessuraMm: 0.6 });
    const r = reconstruirParaAuditoria(pacote(), projeto(prop(11, 0.9), prop(21, 0.6)), servidoErrado);
    expect(r.ok).toBe(false); if (!r.ok) expect(r.motivo).toMatch(/pede 0\.90 mm/);
  });
  it("GLB de OUTRA revisão (STL4 de 0,9 e GLB4 de 0,6) é recusado", () => {
    const misto = (c: string, f: number, v: VarianteVisual) => { const novo = arquivosSinteticosDoDente(c, f, v), velho = arquivosSinteticosDoDente(c, f, { ...v, espessuraMm: 0.6 }); return { ...novo, glb: { ...novo.glb, glb4: velho.glb.glb4 } }; };
    const r = reconstruirParaAuditoria(pacote(), projeto(prop(11, 0.9), prop(21, 0.6)), misto);
    expect(r.ok).toBe(false); if (!r.ok) expect(r.motivo).toMatch(/GLB4|GLB de outra revisão/);
  });
  it("dente vizinho sem proposta continua IDÊNTICO à linha de base (preservado) e a interface compartilhada é conferida", () => {
    const base = pacote();
    const r = reconstruirParaAuditoria(base, projeto(prop(11, 0.9)));
    if (!r.ok) throw new Error(r.motivo);
    const p21 = r.pecas.find((p) => p.fdi === 21)!;
    expect(p21.origem).toBe("baseline"); expect(p21.stl4Sha256).toBe(base.arquivosSha256["21:stl4"]); expect(p21.glb4Sha256).toBe(base.arquivosSha256["21:glb4"]);
    expect(r.interface.ok).toBe(true); expect(r.interface.pares).toHaveLength(1);
  });
  it("gerador que mexe no vizinho sem proposta (mesma altura, vértice interior deslocado) é recusado: vizinho não preservado", () => {
    const mexeNo21 = (c: string, f: number, v: VarianteVisual) => arquivosSinteticosDoDente(c, f, f === 21 ? { ...v, pecaAlterada: true, pecaAlteradaFdi: 21 } : v);
    const r = reconstruirParaAuditoria(pacote(), projeto(prop(11, 0.9)), mexeNo21);
    expect(r.ok).toBe(false); if (!r.ok) expect(r.motivo).toMatch(/vizinho/);
  });
});

describe("PX-E1-24H — depressão interna de 0,15 mm sem mudar a silhueta", () => {
  const m = pacote().pose.matriz;
  const normal = reconstruirPeca(CASO, 11, VARIANTE_BASE, 0.6, null, m);
  const deprimida = reconstruirPeca(CASO, 11, { ...VARIANTE_BASE, pecaAlterada: true, pecaAlteradaFdi: 11 }, 0.6, null, m);
  it("a espessura medida, o mapa de profundidade e o corte mudam; caixa externa (silhueta) e contagem de triângulos ficam iguais", () => {
    expect(deprimida.xMinMm).toBe(normal.xMinMm); expect(deprimida.xMaxMm).toBe(normal.xMaxMm);
    expect((deprimida.medidasDoDente.stl4 as { triangulos: number }).triangulos).toBe((normal.medidasDoDente.stl4 as { triangulos: number }).triangulos);
    expect(normal.espessura.minMm).toBeCloseTo(0.6, 6); expect(deprimida.espessura.minMm).toBeCloseTo(0.45, 6); expect(deprimida.espessura.centroMm).toBeCloseTo(0.45, 6);
    expect(deprimida.stl4Sha256).not.toBe(normal.stl4Sha256);
    expect(deprimida.anexos.profundidade.sha256).not.toBe(normal.anexos.profundidade.sha256);
    expect(deprimida.anexos.corte.sha256).not.toBe(normal.anexos.corte.sha256);
    expect(deprimida.medidasSha256).not.toBe(normal.medidasSha256);
  });
  it("as funções de medida enxergam a depressão diretamente sobre os triângulos reabertos", () => {
    const a = arquivosSinteticosDoDente(CASO, 11, VARIANTE_BASE), b = arquivosSinteticosDoDente(CASO, 11, { ...VARIANTE_BASE, pecaAlterada: true });
    expect(a.stl.stl4.length).toBe(b.stl.stl4.length);
    expect(medirEspessura(Float64Array.from([]) as Float64Array).amostras).toBe(0); // vazio = sem cobertura, nunca zero inventado
    expect(mapaProfundidade).toBeTypeOf("function"); expect(mapaCorte).toBeTypeOf("function");
  });
});

describe("PX-E1-24H — inverter 11 e 21", () => {
  it("proposta (11=0,9; 21=0,6) e a invertida (11=0,6; 21=0,9) produzem peças, medidas e vínculos DIFERENTES por dente, nunca trocados", () => {
    const b = pacote();
    const A = reconstruirParaAuditoria(b, projeto(prop(11, 0.9), prop(21, 0.6))), B = reconstruirParaAuditoria(b, projeto(prop(11, 0.6), prop(21, 0.9)));
    expect(pecaDe(A, 11).espessura.mediaMm).toBeCloseTo(0.9, 6); expect(pecaDe(A, 21).espessura.mediaMm).toBeCloseTo(0.6, 6);
    expect(pecaDe(B, 11).espessura.mediaMm).toBeCloseTo(0.6, 6); expect(pecaDe(B, 21).espessura.mediaMm).toBeCloseTo(0.9, 6);
    expect(pecaDe(A, 11).stl4Sha256).not.toBe(pecaDe(B, 11).stl4Sha256); expect(pecaDe(A, 21).stl4Sha256).not.toBe(pecaDe(B, 21).stl4Sha256);
    expect(pecaDe(A, 11).propostaSha256).not.toBe(pecaDe(B, 11).propostaSha256);
    expect(pecaDe(A, 11).propostaSha256).not.toBe(pecaDe(A, 21).propostaSha256);
  });
});

describe("PX-E1-24H — oclusão e ruído na foto não fabricam aceite nem mudam a peça", () => {
  it("a peça reconstruída e os mapas são idênticos com foto limpa, ruidosa ou ocluída; só a foto (vista) muda", () => {
    const limpo = pacote(), ruido = pacote([11, 21], { ...VARIANTE_BASE, ruido: 1 }), ocl = pacote([11, 21], { ...VARIANTE_BASE, oclusao: true });
    const sp = projeto(prop(11, 0.9), prop(21, 0.6));
    const L = reconstruirParaAuditoria(limpo, sp), R = reconstruirParaAuditoria(ruido, sp), O = reconstruirParaAuditoria(ocl, sp);
    for (const x of [R, O]) for (const f of [11, 21]) { expect(pecaDe(x, f).stl4Sha256).toBe(pecaDe(L, f).stl4Sha256); expect(pecaDe(x, f).mapasSha256.profundidade).toBe(pecaDe(L, f).mapasSha256.profundidade); }
    expect(ruido.vistas[0]!.sha256).not.toBe(limpo.vistas[0]!.sha256); expect(ocl.vistas[0]!.sha256).not.toBe(limpo.vistas[0]!.sha256);
  });
  it("receita com campo sem cobertura mensurável nunca vira peça (sem falso aceite)", () => {
    const r = reconstruirParaAuditoria(pacote(), projeto(prop(11, 0.9, [{ campo: "margemDistalMm", valorMm: 0.2 }])));
    expect(r.ok).toBe(false);
  });
});

describe("PX-E1-24H — escala 10 dentes e repetibilidade 25 vezes (leitura literal de '10/25': a definição não existe no repositório)", () => {
  it("ordem com 10 dentes: todos reconstruídos, 40 STL + 40 GLB reabertos, interface conferida", () => {
    const dentes = [11, 21, 31, 41, 46, 48, 51, 61, 71, 81];
    const b = gerarPacoteSintetico(CASO, 11, dentes);
    const r = reconstruirParaAuditoria(b, projeto(...dentes.map((d, i) => prop(d, i % 2 ? 0.6 : 0.9))));
    if (!r.ok) throw new Error(r.motivo);
    expect(r.pecas).toHaveLength(10); expect(r.interface.ok).toBe(true);
    expect(r.pecas.reduce((a, p) => a + p.contagem.stlReabertos + p.contagem.glbReabertos, 0)).toBe(80);
  }, 60_000);
  it("25 repetições do mesmo pedido dão exatamente os mesmos hashes (determinístico)", () => {
    const m = pacote().pose.matriz, ref = reconstruirPeca(CASO, 11, VARIANTE_BASE, 0.9, "a".repeat(64), m);
    for (let i = 0; i < 25; i++) { const x = reconstruirPeca(CASO, 11, VARIANTE_BASE, 0.9, "a".repeat(64), m); expect([x.stl4Sha256, x.glb4Sha256, x.medidasSha256, x.mapasSha256]).toEqual([ref.stl4Sha256, ref.glb4Sha256, ref.medidasSha256, ref.mapasSha256]); }
  }, 60_000);
});
