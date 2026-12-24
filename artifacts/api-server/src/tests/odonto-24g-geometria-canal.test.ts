import { describe, expect, it } from "vitest";
import { PNG } from "pngjs";
import { lerGlb } from "../lib/odonto/glb-leitura";
import { triangulosDoStl } from "../lib/odonto/espessura-stl";
import { conferirParticao } from "../lib/odonto/particao-glb2";
import { cascaUnica } from "../lib/odonto/peca-unica";
import { compararSuperficies, planejarCotasInterior, OPCOES_SUPERFICIE_PADRAO } from "../lib/odonto/distancia-superficies";
import { duasCamadas } from "../lib/odonto-ia/duas-camadas";
import { alvoIndependente, arquivosSinteticosDoDente, compararRevisoesPorDente, gerarPacoteSintetico, glbCamadasDuplicadas, metricaValida, particaoPorCentroide, pixelsDiscriminantes, provarVinculoGeometria, VARIANTE_BASE, type MetricaDente } from "../lib/odonto-ia/canal-visual-e1";
import { INSTRUCOES_FIXAS, montarUsuario } from "../lib/odonto-ia/rodada-e1";
import { piorCustoUsd } from "../lib/odonto-ia/orcamento-e1";
import { classificarOrigem } from "../lib/odonto-ia/transportes";

type V3 = [number, number, number]; type Tri = [V3, V3, V3];
function caixa(o: V3, d: V3, n = 1): Tri[] {
  const t: Tri[] = [], P = (u: number, v: number, w: number): V3 => [o[0] + u * d[0], o[1] + v * d[1], o[2] + w * d[2]];
  const face = (f: (a: number, b: number) => V3, inv: boolean) => { for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = f(i / n, j / n), b = f((i + 1) / n, j / n), c = f((i + 1) / n, (j + 1) / n), e = f(i / n, (j + 1) / n); if (inv) t.push([a, c, b], [a, e, c]); else t.push([a, b, c], [a, c, e]); } };
  face((a, b) => P(a, b, 0), true); face((a, b) => P(a, b, 1), false); face((a, b) => P(a, 0, b), false); face((a, b) => P(a, 1, b), true); face((a, b) => P(0, a, b), true); face((a, b) => P(1, a, b), false);
  return t;
}
const plano = (t: Tri[]) => Float64Array.from(t.flat(2));
const camadasDe = (glb: Buffer) => { const g = lerGlb(glb, { incluirTriangulos: true, exigirSuperficies: true }); expect(g.valido).toBe(true); return g.malhas!; };

describe("PX-E1-24G — geometria: GLB2 é PARTIÇÃO exata do STL2", () => {
  const estudo = caixa([10, 10, 2], [20, 15, 8], 1), part = particaoPorCentroide(estudo, 6);
  it("cubo de teste: 12 faces viram 6 + 6 por centroide (nunca em dente real)", () => { expect(part.dente.length).toBe(6); expect(part.gengiva.length).toBe(6); });
  it("CONTROLE POSITIVO: GLB gravado com 6+6 reaberto pelo leitor passa na partição", () => {
    const m = camadasDe(duasCamadas(part.dente, part.gengiva, ["dente", "gengiva"]));
    const r = conferirParticao(plano(estudo), [{ id: "a", papel: "dente", xyz: m[0]!.triangulos }, { id: "b", papel: "gengiva", xyz: m[1]!.triangulos }], 1000);
    expect(r).toEqual({ ok: true, faces: 12 });
  });
  it("ERRO REPRODUZIDO: GLB2 com as MESMAS 12 faces nas duas camadas (defeito do 24F) é reprovado", () => {
    const g = lerGlb(glbCamadasDuplicadas(estudo, ["dente", "gengiva"]), { incluirTriangulos: true, exigirSuperficies: true }); expect(g.valido).toBe(true);
    const r = conferirParticao(plano(estudo), g.malhas!.map((m, i) => ({ id: `m${i}`, papel: (i === 0 ? "dente" : "gengiva") as "dente" | "gengiva", xyz: m.triangulos })), 1000);
    expect(r.ok).toBe(false);
  });
  it("nomes de nós não são prova: trocar nomes não muda o veredito; papéis invertidos continuam sendo partição (a identidade vem do manifesto)", () => {
    const m = camadasDe(duasCamadas(part.dente, part.gengiva, ["gengiva", "dente"]));
    expect(conferirParticao(plano(estudo), [{ id: "a", papel: "dente", xyz: m[0]!.triangulos }, { id: "b", papel: "gengiva", xyz: m[1]!.triangulos }], 1000).ok).toBe(true);
  });
  it("face faltando, face estranha e face repetida são reprovadas", () => {
    const f = (d: Tri[], g: Tri[]) => conferirParticao(plano(estudo), [{ id: "a", papel: "dente", xyz: plano(d) }, { id: "b", papel: "gengiva", xyz: plano(g) }], 1000).ok;
    expect(f(part.dente, part.gengiva.slice(1))).toBe(false);
    expect(f(part.dente, [...part.gengiva, ...caixa([100, 100, 100], [1, 1, 1])].slice(0, 7))).toBe(false);
    expect(f([...part.dente, part.dente[0]!], part.gengiva)).toBe(false);
  });
  it("ordem das faces trocada continua sendo partição", () => { expect(conferirParticao(plano(estudo), [{ id: "a", papel: "dente", xyz: plano([...part.dente].reverse()) }, { id: "b", papel: "gengiva", xyz: plano([...part.gengiva].reverse()) }], 1000).ok).toBe(true); });
  it("a fixture 24G entrega arquivos de partição real com os papéis registrados", () => {
    const a = arquivosSinteticosDoDente("caso-g", 11, VARIANTE_BASE);
    expect(a.papeis.glb2.map((x) => x.papel)).toEqual(["dente", "gengiva"]); expect(a.papeis.glb4.map((x) => x.papel)).toEqual(["peca", "contexto"]);
    expect(camadasDe(a.glb.glb2).length).toBe(2); expect(camadasDe(a.glb.glb4).length).toBe(2);
  });
});

describe("PX-E1-24G — STL4 de casca única", () => {
  const peca = caixa([0, 0, 0], [8, 6, 0.6], 2);
  it("uma peça fechada orientada passa e informa volume", () => { const r = cascaUnica(plano(peca), 100_000); expect(r.ok).toBe(true); if (r.ok) expect(r.volumeMm3).toBeCloseTo(28.8, 4); });
  it("duas peças separadas, face repetida, face invertida, área zero e NaN são recusadas", () => {
    expect(cascaUnica(plano([...peca, ...caixa([50, 0, 0], [8, 6, 0.6], 2)]), 100_000).ok).toBe(false);
    expect(cascaUnica(plano([...peca, peca[0]!]), 100_000).ok).toBe(false);
    expect(cascaUnica(plano(peca.map((t, i) => (i === 0 ? ([t[0], t[2], t[1]] as Tri) : t))), 100_000).ok).toBe(false);
    expect(cascaUnica(plano([...peca, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]]), 100_000).ok).toBe(false);
    const nan = plano(peca); nan[4] = Number.NaN; expect(cascaUnica(nan, 100_000).ok).toBe(false);
  });
  it("orientação para dentro (volume negativo) é recusada", () => { expect(cascaUnica(plano(peca.map((t) => [t[0], t[2], t[1]] as Tri)), 100_000).ok).toBe(false); });
  it("acima do teto de faces: recusa, nunca aprova", () => { expect(cascaUnica(plano(peca), 10).ok).toBe(false); });
});

describe("PX-E1-24G — cache e cotas", () => {
  it("cache exato: resultado integralmente IGUAL com e sem cache, nos dois sentidos", () => {
    const A = plano(caixa([0, 0, 0], [10, 10, 10], 40)), B = plano(caixa([0.3, 0.1, 0.2], [10, 10, 10], 38));
    const base = { amostrasMax: 200_000, triangulosMax: 300_000, tempoMaxMs: 120_000 };
    for (const [x, y] of [[A, B], [B, A]] as const) {
      const com = compararSuperficies(x, y, { ...base, cacheDistancia: true }), sem = compararSuperficies(x, y, { ...base, cacheDistancia: false });
      expect(com.medido).toBe(true); expect(JSON.stringify(com)).toBe(JSON.stringify(sem));
    }
  });
  it("235 mil triângulos por lado: cotas parametrizadas e memória conferida ANTES do interior", () => {
    const ok = planejarCotasInterior(235_000, 235_000, { amostrasMax: 400_000, triangulosMax: 300_000, memoriaMaxBytes: OPCOES_SUPERFICIE_PADRAO.memoriaMaxBytes });
    expect(ok.viavel).toBe(true); expect(ok.amostrasNecessarias).toBe(235_000 * 15);
    const semMemoria = planejarCotasInterior(235_000, 235_000, { amostrasMax: 400_000, triangulosMax: 300_000, memoriaMaxBytes: 16 * 1048576 });
    expect(semMemoria.viavel).toBe(false); if (!semMemoria.viavel) expect(semMemoria.motivo).toContain("não medido");
    const semTriangulos = planejarCotasInterior(235_000, 235_000, { amostrasMax: 400_000, triangulosMax: 200_000, memoriaMaxBytes: OPCOES_SUPERFICIE_PADRAO.memoriaMaxBytes });
    expect(semTriangulos.viavel).toBe(false);
  });
  it("GLB4: só a peça é medida (a caixa de contexto não vira 17,5 mm falsos)", () => {
    const p = gerarPacoteSintetico("caso-g4", 11, [11, 21]), m = (p.medidas.dente11 as any);
    expect(m.glb4PecaVsStl4.maximoMm).toBeLessThan(0.01); expect(m.stl4.alturaMm).toBeCloseTo(0.6, 4); expect(m.stl4.volumeMm3).toBeCloseTo(28.8, 3);
    expect(m.glb2Particao).toEqual({ facesDoStl2: 12, exata: true });
  });
});

describe("PX-E1-24G — canal visual: máscara, semente, hashes e pose", () => {
  const dentes = [11, 21], vis = (d: 11 | 21, extra = {}) => gerarPacoteSintetico("caso-canal", 11, dentes, { ...VARIANTE_BASE, defeitoFdi: d, oclusao: true, ...extra });
  it("a oclusão cobre 200 de 200 pixels que distinguem 11 de 21", () => { expect(pixelsDiscriminantes()).toEqual({ total: 200, cobertos: 200 }); });
  it("com oclusão a imagem do defeito em 11 e em 21 é IDÊNTICA, byte a byte, com e sem ruído", () => {
    for (const ruido of [0, 0.5]) expect(vis(11, { ruido }).vistas[0]!.sha256).toBe(vis(21, { ruido }).vistas[0]!.sha256);
  });
  it("sem oclusão a imagem difere SÓ nos pixels da mancha, mesmo com ruído (mesma semente)", () => {
    const a = PNG.sync.read(gerarPacoteSintetico("caso-canal", 11, dentes, { ...VARIANTE_BASE, defeitoFdi: 11, ruido: 0.5 }).vistas[0]!.bytes), b = PNG.sync.read(gerarPacoteSintetico("caso-canal", 11, dentes, { ...VARIANTE_BASE, defeitoFdi: 21, ruido: 0.5 }).vistas[0]!.bytes);
    let dif = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) dif++;
    expect(dif).toBeLessThanOrEqual(200); expect(dif).toBeGreaterThan(100);
  });
  it("o que o modelo enxerga não traz hash, resposta anterior ou identificador de variante", () => {
    const p = vis(11), entrada = { versaoContrato: 1, casoChave: "caso-canal", sintetico: true, vistas: p.vistas.map((v) => ({ id: v.id, sha256: v.sha256, formato: v.formato })) };
    const txt = montarUsuario("visao", entrada, { pose: p.pose, parametros: p.parametros }) + INSTRUCOES_FIXAS.visao;
    expect(txt).not.toMatch(/[0-9a-f]{64}/); expect(txt).not.toMatch(/sha256|hash/i); expect(p.vistas[0]!.id).toBe("vista-1");
    const aud = montarUsuario("auditoria", { projeto: { saidaSha256: "a".repeat(64), propostas: [] } }, { medidas: p.medidas });
    expect(aud).not.toMatch(/[0-9a-f]{64}/);
  });
  it("manifesto e pose: alvo calculado por caminho independente (Rodrigues); matriz transposta é recusada", () => {
    expect(alvoIndependente([0, 0, 0])).toEqual([1, 2, 0.5]);
    expect(gerarPacoteSintetico("caso-pose", 11, dentes).pose.lastro.confirmada).toBe(true);
    const th = 0.0872665, c = Math.cos(th), s = Math.sin(th), transposta = [c, s, 0, 1, -s, c, 0, 2, 0, 0, 1, 0.5, 0, 0, 0, 1];
    expect(() => gerarPacoteSintetico("caso-pose", 11, dentes, VARIANTE_BASE, { matriz: transposta })).toThrow(/pose não confirmada/);
  });
});

describe("PX-E1-24G — comparação por dente: não medido é estado tipado", () => {
  const ok: MetricaDente = { mediaMm: 0.02, p95Mm: 0.05, coberturaPct: 100, pontosReservados: 4, pontosReservadosPerdidos: 0 };
  it("cobertura NaN ou ausente marca SÓ aquele dente como nao_medido, preserva o vizinho e não lança", () => {
    const r = compararRevisoesPorDente({ 11: ok, 21: ok }, { 11: { ...ok, coberturaPct: Number.NaN }, 21: ok });
    expect(r.map((d) => [d.fdi, d.decisao])).toEqual([[11, "nao_medido"], [21, "aceitar"]]);
    expect(compararRevisoesPorDente({ 11: ok }, { 11: { ...ok, coberturaPct: undefined as never } })[0]!.decisao).toBe("nao_medido");
    expect(compararRevisoesPorDente({ 11: ok }, { 11: undefined as never })[0]!.decisao).toBe("nao_medido");
  });
  it("pontos reservados incomparáveis e fora de faixa são nao_medido; piora real preserva a anterior", () => {
    expect(compararRevisoesPorDente({ 11: ok }, { 11: { ...ok, pontosReservados: 5 } })[0]!.decisao).toBe("nao_medido");
    expect(metricaValida({ ...ok, coberturaPct: 120 })).toBe(false);
    expect(compararRevisoesPorDente({ 11: ok }, { 11: { ...ok, mediaMm: 0.5 } })[0]!.decisao).toBe("preservar_anterior");
    expect(compararRevisoesPorDente({ 11: ok }, { 11: ok })[0]!.decisao).toBe("aceitar");
  });
});

describe("PX-E1-24G — vínculo projeto -> medição -> reprojeção", () => {
  it("parâmetro que muda a espessura altera bytes de STL4 e GLB4, medições e reprojeção: só então se afirma que o desenho mudou", () => {
    const a = gerarPacoteSintetico("caso-v", 11, [11, 21]), b = gerarPacoteSintetico("caso-v", 11, [11, 21], { ...VARIANTE_BASE, espessuraMm: 0.9 });
    expect(provarVinculoGeometria(a, b)).toEqual({ parametroMudou: true, bytesStl4Mudaram: true, bytesGlb4Mudaram: true, medicaoMudou: true, reprojecaoMudou: true, podeAfirmarQueODesenhoMudou: true });
    expect((b.medidas.dente11 as any).stl4.alturaMm).toBeCloseTo(0.9, 4);
  });
  it("parâmetro que NÃO altera bytes: não se afirma que a IA desenhou a peça", () => {
    const a = gerarPacoteSintetico("caso-v", 11, [11, 21]), b = gerarPacoteSintetico("caso-v", 11, [11, 21], { ...VARIANTE_BASE, parametrosVersao: "param-local-v2" });
    const v = provarVinculoGeometria(a, b); expect(v.bytesStl4Mudaram).toBe(false); expect(v.podeAfirmarQueODesenhoMudou).toBe(false);
  });
});

describe("PX-E1-24G — pior custo e origem oficial", () => {
  const base = { servico: "anthropic" as const, bytesTexto: 20_000, imagens: 1, maxTokensSaida: 8192, precoEntradaUsdMtok: 2, precoSaidaUsdMtok: 10 };
  it("pior custo soma entrada, imagens, saída máxima e taxas; Gemini reserva o raciocínio em dobro", () => {
    const a = piorCustoUsd(base); expect(a.ok).toBe(true); if (a.ok) expect(a.usd).toBeCloseTo(((24_000 * 2 + 8192 * 10) / 1e6) * 1.1, 3);
    const g = piorCustoUsd({ ...base, servico: "gemini", precoEntradaUsdMtok: 3, precoSaidaUsdMtok: 15 }); expect(g.ok && g.tokensSaidaMax).toBe(16384);
  });
  it("sem preço, ou entrada acima do degrau de contexto longo: sem estimativa (bloqueia)", () => {
    expect(piorCustoUsd({ ...base, precoEntradaUsdMtok: null }).ok).toBe(false);
    expect(piorCustoUsd({ ...base, bytesTexto: 250_000 }).ok).toBe(false);
  });
  it("origem: localhost exato do serviço é oficial só em desenvolvimento; outra porta, outro serviço e produção não são", () => {
    const env = (extra: Record<string, string>) => ({ AI_INTEGRATIONS_ANTHROPIC_API_KEY: "x", AI_INTEGRATIONS_ANTHROPIC_BASE_URL: "http://localhost:1106/modelfarm/anthropic", ...extra }) as NodeJS.ProcessEnv;
    expect(classificarOrigem("anthropic", env({})).tipo).toBe("oficial");
    expect(classificarOrigem("anthropic", env({ AI_INTEGRATIONS_ANTHROPIC_BASE_URL: "http://127.0.0.1:5555" })).tipo).toBe("nao_oficial");
    expect(classificarOrigem("anthropic", env({ AI_INTEGRATIONS_ANTHROPIC_BASE_URL: "http://localhost:1106/modelfarm/gemini" })).tipo).toBe("nao_oficial");
    expect(classificarOrigem("anthropic", env({ AI_INTEGRATIONS_ANTHROPIC_BASE_URL: "https://destino-qualquer.exemplo/v1" })).tipo).toBe("nao_oficial");
    expect(classificarOrigem("anthropic", env({ REPLIT_DEPLOYMENT: "1" })).tipo).toBe("nao_oficial");
    expect(classificarOrigem("gemini", {} as NodeJS.ProcessEnv).tipo).toBe("ausente");
  });
});
