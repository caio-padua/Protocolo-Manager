import { describe, expect, it } from "vitest";
import { casoAnderson, iniciarHistorico, arrastarPapila, superficieSintetica, desfazer } from "@workspace/linha-unica";
import { caixa, caixaGrade, cunha, mapearVertices, type Tri } from "./helpers/stl-sintetico";
import { calcularIncerteza, iou, LIMITES_INCERTEZA_SINTETICOS, type SaidaVisaoIA, type SegmentoVisao } from "../lib/odonto/kaizen/incerteza-regioes";
import { aplicarPropostaNoHistorico, contarEdicoes, desfazerProposta, proporPapilaPorContorno, reducaoDeEdicoes, type PontoContorno, type RegistroEdicoes } from "../lib/odonto/kaizen/papila-contorno";
import { conferirViabilidadeFresagem, type PerfilFresagem, type PecaParaFresar } from "../lib/odonto/kaizen/viabilidade-fresagem";
import { conferirRegressaoGeometrica, type LimitesRegressao } from "../lib/odonto/kaizen/regressao-geometrica";
import { CATALOGO_CAUSAS, resumirDesfechos, validarDesfecho, type EntradaDesfecho, type RegistroDesfecho } from "../lib/odonto/kaizen/desfechos";
import * as aprendizado from "../lib/odonto/kaizen/aprendizado";
import { amostrasDaClinica, aprovarCalibracao, consentimentoAtivo, grupoDoDente, montarAmostrasGlobais, proporCalibracao } from "../lib/odonto/kaizen/aprendizado";

/**
 * PX-ODONTO-08-R3, item 3 (Kaizen): módulos PUROS preparados e NÃO ativados. 100% sintético; nenhum banco, nenhuma rede, nenhuma IA.
 * Estes testes provam os contratos e as contas. Eles NÃO provam a meta clínica (por exemplo, -30% de edições), que só se mede com casos reais em fase futura.
 */
const erro = (f: () => unknown): { status: number; message: string } => { try { f(); } catch (e: any) { return { status: e.status, message: e.message }; } throw new Error("era esperado erro e nada falhou"); };

// ---------------------------------------------------------------------------------------------------------------------
const seg = (fdi: number, tipo: string, x: number, y: number, conf = 0.9, vista = "frontal"): SegmentoVisao => ({ fdi, tipo, confianca: conf, origem: "observado", vista, caixa2d: { x, y, largura: 0.1, altura: 0.2 } });
const saida = (provedor: string, segmentos: SegmentoVisao[], naoVisto: number[] = []): SaidaVisaoIA => ({ provedor, segmentos, naoVisto });
const base = (): SegmentoVisao[] => [seg(11, "dente", 0.40, 0.40), seg(21, "dente", 0.55, 0.40), seg(11, "papila", 0.50, 0.55, 0.8)];
const tres = (mut?: (s: SegmentoVisao[][]) => void): SaidaVisaoIA[] => { const g = [base(), base(), base()]; mut?.(g); return g.map((s, i) => saida(`ia-${i + 1}`, s)); };

describe("Kaizen 1 — três IAs, discordância por região e mapa de incerteza", () => {
  it("concordância total: nada para revisar, mapa zerado, sem recaptura", () => {
    const r = calcularIncerteza(tres());
    expect(r.regioesParaRevisar).toEqual([]); expect(r.regioesConcordantes).toHaveLength(3); expect(r.fracaoParaRevisar).toBe(0);
    expect(r.mapaIncerteza.flat().every((v) => v === 0)).toBe(true); expect(r.recapturaParcial).toEqual([]);
  });
  it("uma IA discorda da posição do dente 11: SÓ essa região vai para revisão; o 21 e a papila ficam concordantes; o mapa marca só as células do 11", () => {
    const r = calcularIncerteza(tres((g) => { g[2]![0] = seg(11, "dente", 0.70, 0.10); }));
    expect(r.regioesParaRevisar.map((x) => x.chave)).toEqual(["11|dente|frontal"]);
    expect(r.regioesConcordantes.sort()).toEqual(["11|papila|frontal", "21|dente|frontal"]);
    expect(r.regioesParaRevisar[0]!.iouMinimo).toBe(0); expect(r.regioesParaRevisar[0]!.incerteza).toBe(1);
    expect(r.regioesParaRevisar[0]!.motivos[0]).toMatch(/posições discordam/);
    expect(r.fracaoParaRevisar).toBeGreaterThan(0); expect(r.fracaoParaRevisar).toBeLessThan(0.5); // revisão parcial, nunca a imagem inteira
    const marcadas = r.mapaIncerteza.flatMap((l, iy) => l.map((v, ix) => (v > 0 ? [ix, iy] : null))).filter(Boolean) as number[][];
    const uniao = r.regioesParaRevisar[0]!.caixaUniao;
    for (const [ix, iy] of marcadas) { // toda célula marcada toca a caixa de união da região; nenhuma célula longe dela
      expect(uniao.x < (ix! + 1) / 8 && uniao.x + uniao.largura > ix! / 8 && uniao.y < (iy! + 1) / 8 && uniao.y + uniao.altura > iy! / 8).toBe(true);
    }
  });
  it("região ausente em uma IA: incerteza máxima e a IA ausente é nomeada", () => {
    const r = calcularIncerteza(tres((g) => { g[1] = g[1]!.filter((s) => s.tipo !== "papila"); }));
    const x = r.regioesParaRevisar.find((y) => y.tipo === "papila")!;
    expect(x.incerteza).toBe(1); expect(x.provedoresAusentes).toEqual(["ia-2"]); expect(x.motivos[0]).toMatch(/ausente em 1 de 3 IAs \(ia-2\)/);
  });
  it("confianças discordantes com posição igual: revisão pelo motivo de confiança, incerteza = diferença", () => {
    const r = calcularIncerteza(tres((g) => { g[0]![1] = { ...g[0]![1]!, confianca: 0.95 }; g[2]![1] = { ...g[2]![1]!, confianca: 0.55 }; }));
    const x = r.regioesParaRevisar.find((y) => y.chave === "21|dente|frontal")!;
    expect(x.motivos.join(" ")).toMatch(/confianças discordam/); expect(x.incerteza).toBeCloseTo(0.4, 10); expect(x.iouMinimo).toBe(1);
  });
  it("confiança baixa e unânime: vai para revisão E gera pedido de recaptura parcial só dessa região/vista", () => {
    const r = calcularIncerteza(tres((g) => { for (const s of g) s[2] = { ...s[2]!, confianca: 0.3 }; }));
    expect(r.regioesParaRevisar.map((x) => x.chave)).toEqual(["11|papila|frontal"]);
    expect(r.recapturaParcial).toEqual([{ fdi: 11, vista: "frontal", motivo: "região 11|papila|frontal com confiança baixa unânime" }]);
  });
  it("dente 'não visto' pela maioria e achado por nenhuma: recaptura do dente; por uma só IA: nada", () => {
    const g = tres();
    const maioria = calcularIncerteza([saida("ia-1", base(), [22]), saida("ia-2", base(), [22]), saida("ia-3", base(), [])]);
    expect(maioria.recapturaParcial).toEqual([{ fdi: 22, vista: null, motivo: 'dente 22 declarado "não visto" por 2 de 3 IAs e não segmentado por nenhuma' }]);
    expect(calcularIncerteza([saida("ia-1", base(), [22]), saida("ia-2", base(), []), saida("ia-3", base(), [])]).recapturaParcial).toEqual([]);
    expect(g).toHaveLength(3);
  });
  it("determinístico: mesma entrada, mesmo resultado; ordem das IAs não muda quais regiões vão para revisão nem o mapa", () => {
    const e = tres((g) => { g[2]![0] = seg(11, "dente", 0.70, 0.10); });
    const a = calcularIncerteza(e), b = calcularIncerteza(e), c = calcularIncerteza([e[2]!, e[0]!, e[1]!]);
    expect(b).toEqual(a);
    expect(c.regioesParaRevisar.map((x) => x.chave)).toEqual(a.regioesParaRevisar.map((x) => x.chave)); expect(c.mapaIncerteza).toEqual(a.mapaIncerteza);
  });
  it("entrada inválida é recusada com 400 e mensagem em português: duas IAs, provedores repetidos, caixa fora do quadro, confiança fora de 0..1, mapa fora de 1..64", () => {
    expect(erro(() => calcularIncerteza(tres().slice(0, 2)))).toMatchObject({ status: 400, message: expect.stringMatching(/exatamente 3 saídas de IA independentes; recebi 2/) });
    expect(erro(() => calcularIncerteza([saida("x", base()), saida("x", base()), saida("y", base())])).message).toMatch(/mesma identificação/);
    expect(erro(() => calcularIncerteza(tres((g) => { g[0]![0] = { ...g[0]![0]!, caixa2d: { x: 0.95, y: 0.1, largura: 0.2, altura: 0.1 } }; }))).message).toMatch(/Caixa inválida/);
    expect(erro(() => calcularIncerteza(tres((g) => { g[0]![0] = { ...g[0]![0]!, caixa2d: { x: 0.1, y: 0.1, largura: 0, altura: 0.1 } }; }))).message).toMatch(/Caixa inválida/);
    expect(erro(() => calcularIncerteza(tres((g) => { g[1]![0] = { ...g[1]![0]!, confianca: 1.2 }; }))).message).toMatch(/Confiança inválida/);
    expect(erro(() => calcularIncerteza(tres((g) => { g[1]![0] = { ...g[1]![0]!, confianca: NaN }; }))).message).toMatch(/Confiança inválida/);
    for (const celulasMapa of [0, 65, 2.5]) expect(erro(() => calcularIncerteza(tres(), { ...LIMITES_INCERTEZA_SINTETICOS, celulasMapa })).status).toBe(400);
  });
  it("interseção sobre união: valores conhecidos", () => {
    const c = { x: 0, y: 0, largura: 0.2, altura: 0.2 };
    expect(iou(c, c)).toBe(1); expect(iou(c, { x: 0.5, y: 0.5, largura: 0.1, altura: 0.1 })).toBe(0);
    expect(iou(c, { x: 0.1, y: 0, largura: 0.2, altura: 0.2 })).toBeCloseTo(1 / 3, 10);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const PAPILA = "pap:11-21";
const contornoDe = (u0: number, v0: number, passos = 13): PontoContorno[] => Array.from({ length: passos }, (_, i) => { const u = u0 - 3 + i * 0.5; return { u, v: v0 + 1.2 - 0.6 * Math.abs(u - u0) }; });
describe("Kaizen 2 — crista e base da papila por contorno, linha editável e desfazer", () => {
  const caso = casoAnderson(), pap = caso.papilas.find((p) => p.id === PAPILA)!;
  it("a papila 11-21 existe no caso sintético e o contorno conhecido dá crista, base e altura exatas", () => {
    expect(pap).toBeTruthy();
    const r = proporPapilaPorContorno(contornoDe(pap.u, pap.v), PAPILA, [11, 21], { uMin: pap.u - 3, uMax: pap.u + 3 });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.proposta.crista).toEqual({ u: pap.u, v: pap.v + 1.2 }); expect(r.proposta.alturaMm).toBeCloseTo(1.8, 10);
    expect(r.proposta.base.v).toBeCloseTo(pap.v - 0.6, 10); expect(r.proposta.editavel).toBe(true); expect(r.proposta.origem).toBe("contorno");
    expect(r.proposta.pontosDeControle).toHaveLength(3); expect(r.proposta.pontosDeControle[1]).toEqual(r.proposta.crista);
  });
  it("recusa sem inventar: poucos pontos, sem pico definido (rampa), contorno plano, valor não finito e fora de ordem", () => {
    const j = { uMin: -3, uMax: 3 }, c = contornoDe(0, 0);
    const msg = (x: ReturnType<typeof proporPapilaPorContorno>) => (x.ok ? "ok" : x.motivo);
    expect(msg(proporPapilaPorContorno(c.slice(0, 6), PAPILA, [11, 21], j))).toMatch(/6 ponto\(s\) na janela interdental \(mínimo 7\)/);
    expect(msg(proporPapilaPorContorno(c.map((p) => ({ u: p.u, v: p.u })), PAPILA, [11, 21], j))).toMatch(/não há pico definido/);
    expect(msg(proporPapilaPorContorno(c.map((p) => ({ u: p.u, v: 5 })), PAPILA, [11, 21], j))).toMatch(/não há pico definido|plano demais/);
    expect(msg(proporPapilaPorContorno([...c.slice(0, 3), { u: 0, v: Number.NaN }, ...c.slice(4)], PAPILA, [11, 21], j))).toMatch(/não finito/);
    expect(msg(proporPapilaPorContorno([c[1]!, c[0]!, ...c.slice(2)], PAPILA, [11, 21], j))).toMatch(/fora de ordem/);
    const achatado = c.map((p, i) => ({ u: p.u, v: i === 6 ? 0.05 : 0 }));
    expect(msg(proporPapilaPorContorno(achatado, PAPILA, [11, 21], j))).toMatch(/plano demais/);
  });
  it("aplicar = UM passo no histórico; a linha continua editável (segundo arrasto = segundo passo); desfazer volta, byte a byte, ao estado anterior; o observado nunca muda", () => {
    const r = proporPapilaPorContorno(contornoDe(pap.u, pap.v), PAPILA, [11, 21], { uMin: pap.u - 3, uMax: pap.u + 3 }); if (!r.ok) throw new Error(r.motivo);
    const h0 = iniciarHistorico(caso), original = JSON.stringify(h0.presente);
    const { historico: h1, resultado } = aplicarPropostaNoHistorico(h0, superficieSintetica, r.proposta);
    expect(resultado.recusado).toBeNull(); expect(contarEdicoes(h1)).toBe(1);
    const movida = h1.presente.papilas.find((p) => p.id === PAPILA)!; expect(movida.v).toBeGreaterThan(pap.v);
    expect(JSON.stringify(h1.presente.dentes.map((d) => d.observado))).toBe(JSON.stringify(caso.dentes.map((d) => d.observado)));
    const segundo = arrastarPapila(h1.presente, superficieSintetica, PAPILA, { u: movida.u, v: movida.v - 0.3 }); expect(segundo.recusado).toBeNull(); // edição manual depois da proposta
    expect(JSON.stringify(desfazerProposta(h1).presente)).toBe(original); expect(contarEdicoes(desfazerProposta(h1))).toBe(0);
    expect(JSON.stringify(desfazer(desfazer(h1)).presente)).toBe(original); // desfazer além do início não quebra nada
  });
  it("proposta que a geometria recusa não registra passo nenhum (mesmo histórico)", () => {
    const r = proporPapilaPorContorno(contornoDe(pap.u, pap.v), PAPILA, [11, 21], { uMin: pap.u - 3, uMax: pap.u + 3 }); if (!r.ok) throw new Error(r.motivo);
    const h0 = iniciarHistorico(caso);
    const ruim = { ...r.proposta, crista: { u: Number.NaN, v: 0 } };
    const { historico, resultado } = aplicarPropostaNoHistorico(h0, superficieSintetica, ruim);
    expect(resultado.recusado).toMatch(/Posição inválida/); expect(historico).toBe(h0); expect(contarEdicoes(historico)).toBe(0);
  });
  const reg = (n: number, edicoes: number, fdis = [11, 21]): RegistroEdicoes[] => Array.from({ length: n }, (_, i) => ({ casoRef: `c${i}`, fdis, edicoes }));
  it("métrica da meta de -30%: 35% atinge; 20% não atinge; exatamente 30% atinge; casos sem 11/21 não entram na conta", () => {
    const base = reg(25, 10);
    const a = reducaoDeEdicoes(base, reg(25, 6.5)); expect(a.medido).toBe(true); expect(a.reducaoPercentual).toBeCloseTo(35, 9); expect(a.atingiuAlvo).toBe(true);
    const b = reducaoDeEdicoes(base, reg(25, 8)); expect(b.reducaoPercentual).toBeCloseTo(20, 9); expect(b.atingiuAlvo).toBe(false);
    expect(reducaoDeEdicoes(base, reg(25, 7)).atingiuAlvo).toBe(true);
    const ruido = reducaoDeEdicoes([...base, ...reg(40, 1, [46])], [...reg(25, 6.5), ...reg(40, 99, [36])]);
    expect(ruido.amostraBase).toBe(25); expect(ruido.amostraAtual).toBe(25); expect(ruido.reducaoPercentual).toBeCloseTo(35, 9);
  });
  it("sem amostra mínima ou sem base: NÃO MEDIDO — nunca declara que atingiu a meta", () => {
    const pouco = reducaoDeEdicoes(reg(5, 10), reg(5, 1)); expect(pouco.medido).toBe(false); expect(pouco.atingiuAlvo).toBeNull(); expect(pouco.motivo).toMatch(/Amostra insuficiente/);
    const zero = reducaoDeEdicoes(reg(25, 0), reg(25, 0)); expect(zero.medido).toBe(false); expect(zero.atingiuAlvo).toBeNull();
    expect(reducaoDeEdicoes([], []).atingiuAlvo).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const PERFIL: PerfilFresagem = { perfil: "maquina-sintetica-a", versao: 1, sintetico: true, raioBrocaMm: 0.5, espessuraMinimaPorMaterialMm: { zirconia: 0.5, dissilicato: 0.4 }, acessoMinimoMm: 1 };
const PECA_OK: PecaParaFresar = { material: "zirconia", espessuraMinimaMm: 0.6, raioConcavidadeMinimoMm: 0.8, acessoLivreMm: 1.5 };
const falhasDe = (p: PecaParaFresar, perfil = PERFIL) => conferirViabilidadeFresagem(p, perfil).verificacoes.filter((v) => v.ok !== true).map((v) => v.codigo).sort();
describe("Kaizen 3 — viabilidade de fresagem antes de fresar (espessura, raio da broca, acesso e material)", () => {
  it("peça dentro de tudo: viável, quatro verificações verdadeiras", () => {
    const r = conferirViabilidadeFresagem(PECA_OK, PERFIL); expect(r.viavel).toBe(true); expect(r.verificacoes.map((v) => v.codigo)).toEqual(["fresagem_material", "fresagem_espessura", "fresagem_raio_broca", "fresagem_acesso"]);
  });
  it("cada condição falha sozinha e só ela falha", () => {
    expect(falhasDe({ ...PECA_OK, espessuraMinimaMm: 0.49 })).toEqual(["fresagem_espessura"]);
    expect(falhasDe({ ...PECA_OK, raioConcavidadeMinimoMm: 0.49 })).toEqual(["fresagem_raio_broca"]);
    expect(falhasDe({ ...PECA_OK, acessoLivreMm: 0.99 })).toEqual(["fresagem_acesso"]);
    expect(falhasDe({ ...PECA_OK, material: "resina" })).toEqual(["fresagem_espessura", "fresagem_material"]); // material sem cadastro bloqueia também a espessura
  });
  it("limite exato passa; material diferente usa a própria espessura mínima", () => {
    expect(conferirViabilidadeFresagem({ material: "zirconia", espessuraMinimaMm: 0.5, raioConcavidadeMinimoMm: 0.5, acessoLivreMm: 1 }, PERFIL).viavel).toBe(true);
    expect(conferirViabilidadeFresagem({ ...PECA_OK, material: "dissilicato", espessuraMinimaMm: 0.45 }, PERFIL).viavel).toBe(true);
    expect(falhasDe({ ...PECA_OK, material: "zirconia", espessuraMinimaMm: 0.45 })).toEqual(["fresagem_espessura"]);
  });
  it("medida ausente = NÃO MEDIDO = bloqueia, uma de cada vez", () => {
    for (const [campo, codigo] of [["espessuraMinimaMm", "fresagem_espessura"], ["raioConcavidadeMinimoMm", "fresagem_raio_broca"], ["acessoLivreMm", "fresagem_acesso"]] as const) {
      const r = conferirViabilidadeFresagem({ ...PECA_OK, [campo]: null }, PERFIL);
      expect(r.viavel).toBe(false); expect(falhasDe({ ...PECA_OK, [campo]: null })).toEqual([codigo]); expect(r.verificacoes.find((v) => v.codigo === codigo)!.detalhe).toMatch(/^Não medido/);
    }
  });
  it("o valor da máquina vem do perfil (argumento): outro perfil, outro resultado, mesmo código", () => {
    const apertado: PerfilFresagem = { ...PERFIL, perfil: "maquina-sintetica-b", raioBrocaMm: 1 };
    expect(conferirViabilidadeFresagem(PECA_OK, PERFIL).viavel).toBe(true); expect(falhasDe(PECA_OK, apertado)).toEqual(["fresagem_raio_broca"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const flat = (t: Tri[]): Float64Array => Float64Array.from(t.flat(2));
const LIM: LimitesRegressao = { perfil: "perfil-sintetico", versao: 1, sintetico: true, maximoMm: 0.2, p95Mm: 0.1 };
describe("Kaizen 4 — regressão geométrica independente da margem (distância bidirecional e mapa de desvios)", () => {
  const aprovada = caixaGrade([0, 0, 0], [20, 20, 5], 4);
  it("peça idêntica: distância zero e passa", () => {
    const r = conferirRegressaoGeometrica(flat(aprovada), flat(aprovada), LIM); expect(r.medido).toBe(true); expect(r.ok).toBe(true); expect(r.maximoMm).toBeCloseTo(0, 9); expect(r.regioesForaDoLimite).toEqual([]);
  });
  it("mesma caixa e mesma borda (margem igual), mas vértice interior elevado em 1,5 mm: reprova e aponta ONDE (região central), nos dois sentidos", () => {
    const nova = mapearVertices(aprovada, ([x, y, z]) => (Math.abs(x - 10) < 1e-9 && Math.abs(y - 10) < 1e-9 && Math.abs(z - 5) < 1e-9 ? [x, y, z + 1.5] : [x, y, z]));
    const r = conferirRegressaoGeometrica(flat(nova), flat(aprovada), LIM);
    expect(r.medido).toBe(true); expect(r.ok).toBe(false); expect(r.maximoMm!).toBeGreaterThan(1.0); expect(r.maximoMm!).toBeLessThanOrEqual(1.5 + 1e-6);
    expect(r.regioesForaDoLimite.length).toBeGreaterThan(0);
    const c = r.regioesForaDoLimite[0]!.centroMm; expect(Math.abs(c[0] - 10)).toBeLessThanOrEqual(6); expect(Math.abs(c[1] - 10)).toBeLessThanOrEqual(6);
    expect(r.maximoNovaParaAprovadaMm).not.toBeNull(); expect(r.maximoAprovadaParaNovaMm).not.toBeNull();
    expect(Math.max(r.maximoNovaParaAprovadaMm!, r.maximoAprovadaParaNovaMm!)).toBeCloseTo(r.maximoMm!, 9);
    expect(r.detalhe).not.toMatch(/margem/i); // a conferência não usa nem cita a medida de margem
  });
  it("peça espelhada (forma assimétrica trocada de lado) reprova mesmo com a mesma caixa", () => {
    const cu = cunha([0, 0, 0], [20, 10, 6]), espelho = mapearVertices(cu, ([x, y, z]) => [20 - x, y, z]);
    expect(conferirRegressaoGeometrica(flat(espelho), flat(cu), LIM).ok).toBe(false);
    expect(conferirRegressaoGeometrica(flat(cu), flat(cu), LIM).ok).toBe(true);
  });
  it("limite do perfil decide: o mesmo desvio passa em perfil folgado e reprova em perfil rígido", () => {
    const nova = mapearVertices(caixa([0, 0, 0], [20, 20, 5]), ([x, y, z]) => [x, y, z * 1.02]); // 0,1 mm no topo
    const nova2 = flat(nova), ap = flat(caixa([0, 0, 0], [20, 20, 5]));
    expect(conferirRegressaoGeometrica(nova2, ap, { ...LIM, maximoMm: 0.2, p95Mm: 0.2 }).ok).toBe(true);
    expect(conferirRegressaoGeometrica(nova2, ap, { ...LIM, maximoMm: 0.05, p95Mm: 0.05 }).ok).toBe(false);
  });
  it("não medido bloqueia: malha vazia, malha inválida e malha acima do orçamento", () => {
    const vazio = conferirRegressaoGeometrica(new Float64Array(0), flat(aprovada), LIM); expect(vazio).toMatchObject({ medido: false, ok: false }); expect(vazio.detalhe).toMatch(/Sem medida, a peça não passa/);
    expect(conferirRegressaoGeometrica(new Float64Array(10), flat(aprovada), LIM).ok).toBe(false);
    const orc = conferirRegressaoGeometrica(flat(aprovada), flat(aprovada), LIM, { triangulosMax: 2 }); expect(orc.medido).toBe(false); expect(orc.ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const H = "a".repeat(64), S = "b".repeat(64);
const entrada = (o: Partial<EntradaDesfecho> = {}): EntradaDesfecho => ({ empresaId: 2, ordemRef: "OS-K-1", fdi: 11, pecaVersao: 2, pecaSha256: H, seloManifesto: S, desfecho: "acerto", registradoPor: 7, ...o });
describe("Kaizen 5 — desfechos acerto, ajuste e refação ligados à versão e à causa (sem 'desconhecido'); máquina separada de desenho", () => {
  it("acerto: sem causa, ligado à versão, ao hash da peça e ao selo do manifesto", () => {
    expect(validarDesfecho(entrada())).toMatchObject({ desfecho: "acerto", causa: null, origem: null, pecaVersao: 2, pecaSha256: H, seloManifesto: S });
    expect(erro(() => validarDesfecho(entrada({ causa: "margem_aberta" }))).message).toMatch(/Acerto não tem causa/);
  });
  it("ajuste e refação: a origem sai da causa do catálogo (máquina x desenho x material x clínica x captura)", () => {
    expect(validarDesfecho(entrada({ desfecho: "ajuste", causa: "margem_aberta" }))).toMatchObject({ origem: "desenho" });
    expect(validarDesfecho(entrada({ desfecho: "refacao", causa: "calibracao_da_maquina" }))).toMatchObject({ origem: "maquina" });
    expect(validarDesfecho(entrada({ desfecho: "refacao", causa: "retracao_de_forno" }))).toMatchObject({ origem: "maquina" });
    expect(validarDesfecho(entrada({ desfecho: "ajuste", causa: "material_com_defeito" }))).toMatchObject({ origem: "material" });
    expect(validarDesfecho(entrada({ desfecho: "ajuste", causa: "pedido_alterado_pela_clinica" }))).toMatchObject({ origem: "clinica" });
    expect(validarDesfecho(entrada({ desfecho: "refacao", causa: "erro_de_captura" }))).toMatchObject({ origem: "captura" });
    for (const [causa, origem] of Object.entries(CATALOGO_CAUSAS)) expect(validarDesfecho(entrada({ desfecho: "ajuste", causa })).origem).toBe(origem);
  });
  it("'desconhecido' e equivalentes são recusados (maiúsculas, acento, espaços, sinônimos), assim como causa vazia ou ausente", () => {
    for (const causa of ["desconhecido", "Desconhecida ", "DESCONHECIDO", "n/a", "N/A", "não sei", "nao sei", "indefinido", "outro", "unknown", "-", "", "   ", undefined, null]) {
      for (const desfecho of ["ajuste", "refacao"]) { const e = erro(() => validarDesfecho(entrada({ desfecho, causa: causa as string }))); expect(e.status).toBe(400); expect(e.message).toMatch(/exige uma causa do catálogo/); }
    }
    expect(Object.keys(CATALOGO_CAUSAS).some((c) => /desconhec|indefin|unknown/.test(c))).toBe(false);
  });
  it("causa fora do catálogo é recusada; a descrita exige texto de verdade (20+ caracteres, sem 'desconhecido') e origem informada", () => {
    expect(erro(() => validarDesfecho(entrada({ desfecho: "ajuste", causa: "porque_sim" }))).message).toMatch(/Causa fora do catálogo/);
    const d = "A fresa quebrou no meio da peça durante a usinagem.";
    expect(erro(() => validarDesfecho(entrada({ desfecho: "ajuste", causa: "outra_descrita", origem: "maquina" }))).message).toMatch(/explicação por escrito/);
    expect(erro(() => validarDesfecho(entrada({ desfecho: "ajuste", causa: "outra_descrita", origem: "maquina", descricao: "curto demais" }))).message).toMatch(/explicação por escrito/);
    expect(erro(() => validarDesfecho(entrada({ desfecho: "ajuste", causa: "outra_descrita", descricao: d }))).message).toMatch(/informe a origem/);
    expect(erro(() => validarDesfecho(entrada({ desfecho: "ajuste", causa: "outra_descrita", origem: "desconhecida", descricao: d }))).message).toMatch(/informe a origem/);
    expect(validarDesfecho(entrada({ desfecho: "refacao", causa: "outra_descrita", origem: "maquina", descricao: d }))).toMatchObject({ origem: "maquina", descricao: d });
  });
  it("origem enviada que contradiz a causa do catálogo é recusada", () => {
    expect(erro(() => validarDesfecho(entrada({ desfecho: "ajuste", causa: "margem_aberta", origem: "maquina" }))).message).toMatch(/pertence à origem desenho/);
  });
  it("ligação obrigatória: sem versão, sem hash da peça, sem selo, sem clínica, sem dente válido, sem quem registrou, desfecho inválido", () => {
    for (const [o, re] of [[{ pecaVersao: 0 }, /versão da peça/], [{ pecaSha256: "xx" }, /hash da peça/], [{ seloManifesto: "" }, /selo do manifesto/], [{ empresaId: 0 }, /clínica/], [{ fdi: 10 }, /FDI/], [{ registradoPor: 0 }, /quem registrou/], [{ desfecho: "talvez" }, /Desfecho inválido/], [{ ordemRef: "x" }, /ordemRef/]] as const) {
      const e = erro(() => validarDesfecho(entrada(o as Partial<EntradaDesfecho>))); expect(e.status).toBe(400); expect(e.message).toMatch(re);
    }
  });
  it("resumo por clínica separa máquina de desenho e NUNCA conta registro de outra clínica", () => {
    const mk = (empresaId: number, desfecho: string, causa?: string) => validarDesfecho(entrada({ empresaId, desfecho, causa }));
    const regs: RegistroDesfecho[] = [mk(2, "acerto"), mk(2, "acerto"), mk(2, "ajuste", "margem_aberta"), mk(2, "refacao", "calibracao_da_maquina"), mk(2, "refacao", "retracao_de_forno"), mk(3, "refacao", "margem_aberta"), mk(3, "acerto")];
    const r = resumirDesfechos(regs, 2);
    expect(r.total).toBe(5); expect(r.porDesfecho).toEqual({ acerto: 2, ajuste: 1, refacao: 2 });
    expect(r.porOrigem.maquina).toEqual({ ajuste: 0, refacao: 2 }); expect(r.porOrigem.desenho).toEqual({ ajuste: 1, refacao: 0 });
    expect(r.porCausa).toEqual({ margem_aberta: 1, calibracao_da_maquina: 1, retracao_de_forno: 1 });
    expect(resumirDesfechos(regs, 3).total).toBe(2); expect(resumirDesfechos(regs, 99).total).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
const AGORA = new Date("2026-12-24T12:00:00Z");
const reg = (empresaId: number, fdi: number, desfecho: string, causa?: string, ordemRef = `OS-${empresaId}-${fdi}`) => validarDesfecho(entrada({ empresaId, fdi, desfecho, causa, ordemRef, descricao: desfecho === "acerto" ? undefined : "texto livre com nome Fulano de Tal" }));
describe("Kaizen 6 — aprendizado isolado por clínica, global só anonimizado e com consentimento revogável; calibração versionada sem retreino automático", () => {
  const lote = (empresaId: number, n: number) => Array.from({ length: n }, (_, i) => reg(empresaId, 11, "refacao", "margem_aberta", `OS-${empresaId}-${i + 10}`));
  it("a clínica só enxerga os próprios desfechos", () => {
    const todos = [...lote(2, 3), ...lote(3, 4)];
    expect(amostrasDaClinica(todos, 2)).toHaveLength(3); expect(amostrasDaClinica(todos, 3)).toHaveLength(4); expect(amostrasDaClinica(todos, 9)).toEqual([]);
    expect(amostrasDaClinica(todos, 2).every((r) => r.empresaId === 2)).toBe(true);
  });
  it("consentimento: ativo, revogado, futuro, ausente e data ilegível (lado seguro = fora)", () => {
    const c = (o: Partial<aprendizado.Consentimento> = {}) => ({ empresaId: 2, concedidoEm: "2026-01-01T00:00:00Z", revogadoEm: null, ...o });
    expect(consentimentoAtivo(c(), AGORA)).toBe(true);
    expect(consentimentoAtivo(c({ revogadoEm: "2026-12-01T00:00:00Z" }), AGORA)).toBe(false);
    expect(consentimentoAtivo(c({ revogadoEm: "2027-01-01T00:00:00Z" }), AGORA)).toBe(true); // revogação marcada para o futuro ainda não vale
    expect(consentimentoAtivo(c({ concedidoEm: "2027-01-01T00:00:00Z" }), AGORA)).toBe(false);
    expect(consentimentoAtivo(undefined, AGORA)).toBe(false);
    expect(consentimentoAtivo(c({ revogadoEm: "lixo" }), AGORA)).toBe(false); expect(consentimentoAtivo(c({ concedidoEm: "lixo" }), AGORA)).toBe(false);
  });
  it("global: sem consentimento não entra; com consentimento entra ANONIMIZADO (só grupo do dente, desfecho, causa, origem) e nenhum identificador vaza", () => {
    const todos = [...lote(2, 6), ...lote(3, 6)];
    const so2 = montarAmostrasGlobais(todos, [{ empresaId: 2, concedidoEm: "2026-01-01T00:00:00Z", revogadoEm: null }], AGORA);
    expect(so2.clinicasIncluidas).toBe(1); expect(so2.amostras).toHaveLength(6);
    for (const a of so2.amostras) expect(Object.keys(a).sort()).toEqual(["causa", "desfecho", "grupoDente", "origem"]);
    const texto = JSON.stringify(so2.amostras);
    for (const proibido of ["empresaId", "ordemRef", "OS-", H, S, "pecaSha256", "seloManifesto", "registradoPor", "descricao", "Fulano", "\"fdi\""]) expect(texto).not.toContain(proibido);
    expect(montarAmostrasGlobais(todos, [], AGORA).amostras).toEqual([]);
  });
  it("revogar o consentimento tira a clínica do conjunto global na montagem seguinte", () => {
    const todos = [...lote(2, 6), ...lote(3, 6)], ativo = { empresaId: 2, concedidoEm: "2026-01-01T00:00:00Z", revogadoEm: null as string | null }, outro = { empresaId: 3, concedidoEm: "2026-01-01T00:00:00Z", revogadoEm: null as string | null };
    expect(montarAmostrasGlobais(todos, [ativo, outro], AGORA).amostras).toHaveLength(12);
    const depois = montarAmostrasGlobais(todos, [{ ...ativo, revogadoEm: "2026-12-24T11:59:59Z" }, outro], AGORA);
    expect(depois.amostras).toHaveLength(6); expect(depois.clinicasIncluidas).toBe(1);
  });
  it("piso de k: grupos com menos de k registros iguais são suprimidos (não reidentifica); o piso é parâmetro e kMinimo < 2 é recusado", () => {
    const c = [{ empresaId: 2, concedidoEm: "2026-01-01T00:00:00Z", revogadoEm: null }];
    const todos = [...lote(2, 4), reg(2, 46, "ajuste", "contato_proximal")];
    const r = montarAmostrasGlobais(todos, c, AGORA, 5); expect(r.amostras).toEqual([]); expect(r.suprimidas).toBe(5);
    const r2 = montarAmostrasGlobais(todos, c, AGORA, 4); expect(r2.amostras).toHaveLength(4); expect(r2.suprimidas).toBe(1);
    expect(erro(() => montarAmostrasGlobais(todos, c, AGORA, 1)).status).toBe(400);
  });
  it("grupo do dente: incisivo, canino, pré-molar, molar e decíduo", () => {
    expect([11, 22, 33, 44, 55, 46, 18, 51, 85].map(grupoDoDente)).toEqual(["incisivo", "incisivo", "canino", "pre_molar", "deciduo", "molar", "molar", "deciduo", "deciduo"]);
  });
  it("calibração: nasce como PROPOSTA versionada, nunca aplicada sozinha; aprovar exige pessoa identificada e não repete", () => {
    const p = proporCalibracao({ escopo: "clinica", empresaId: 2, versaoAtual: 3, amostras: 40, amostraMinima: 30, ajustes: { margem_minima_mm: 0.12 } });
    expect(p).toMatchObject({ versao: 4, escopo: "clinica", empresaId: 2, estado: "proposta", aprovadaPor: null, aplicadaAutomaticamente: false });
    expect(() => { (p.ajustes as Record<string, number>).margem_minima_mm = 9; }).toThrow(); // proposta congelada
    expect(erro(() => aprovarCalibracao(p, 0)).message).toMatch(/pessoa identificada/);
    const ok = aprovarCalibracao(p, 7); expect(ok).toMatchObject({ estado: "aprovada", aprovadaPor: 7, aplicadaAutomaticamente: false, versao: 4 });
    expect(erro(() => aprovarCalibracao(ok, 7)).status).toBe(409);
    const g = proporCalibracao({ escopo: "global", versaoAtual: 0, amostras: 100, amostraMinima: 50, ajustes: {} }); expect(g).toMatchObject({ versao: 1, empresaId: null });
  });
  it("calibração recusa: amostra insuficiente (409), clínica sem clínica, global com clínica, ajuste não finito", () => {
    expect(erro(() => proporCalibracao({ escopo: "clinica", empresaId: 2, versaoAtual: 0, amostras: 5, amostraMinima: 30, ajustes: {} })).status).toBe(409);
    expect(erro(() => proporCalibracao({ escopo: "clinica", versaoAtual: 0, amostras: 50, amostraMinima: 30, ajustes: {} })).message).toMatch(/exige a clínica/);
    expect(erro(() => proporCalibracao({ escopo: "global", empresaId: 2, versaoAtual: 0, amostras: 50, amostraMinima: 30, ajustes: {} })).message).toMatch(/não pode ser ligada a uma clínica/);
    expect(erro(() => proporCalibracao({ escopo: "clinica", empresaId: 2, versaoAtual: 0, amostras: 50, amostraMinima: 30, ajustes: { x: Number.NaN } })).status).toBe(400);
  });
  it("garantia semântica do contrato: o módulo NÃO exporta nenhuma função que treine, retreine ou aplique calibração", () => {
    expect(Object.keys(aprendizado).filter((k) => /trein|aplicar|retrein/i.test(k))).toEqual([]);
  });
});
