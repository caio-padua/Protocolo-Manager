// ETAPA 2B · ponte MALHA -> REGUA, provada em malhas sinteticas de revolucao (resposta conhecida; nao e anatomia nem tolerancia clinica).
// Valores de aprovacao abaixo sao VALORES DE TESTE explicitos (faixa de folga 0,02 a 0,08 mm etc.), nao tolerancias clinicas.
import { createHash } from "node:crypto";
import { describe, expect, test } from "bun:test";
import { medirEncaixe, type EntradaPonte, type FronteiraEntrada, type ParametrosPonte, type ResultadoPonte } from "./ponte";
import { aplicar, comCalombo, comTranslacao, denteDeRevolucao, fronteiraDoAnel, lenteDeOffset, perfilBarril, perfilTronco, rotacao } from "./sinteticos";
import type { V3 } from "./geometria";

const PAR: ParametrosPonte = {
  regua: { folga: { minMm: 0.02, maxMm: 0.08, areaForaToleradaPct: 0 }, entrada: { coneMinGraus: 6, areaRetentivaToleradaPct: 0 }, bercoLimiteRelativo: 1e-3, bercoLivresTolerados: 1, bordaDesvioMaxMm: 0.1 },
  malha: { incertezaBaseMm: 0.005, subdivisoes: 2, passoAmostraMaxMm: 0.5, coberturaMm: 0.2, contatoMm: 0.1, alinhamentoMaxMm: 0.5, escalaMinMm: 2, escalaMaxMm: 200, passoBordaMm: 0.1, permitirDenteAberto: false, toleranciaRigida: 1e-6, amostrasMax: 50_000, paresMax: 5e8 },
};
const N_ANG = 90, ZS = [0, 1, 1.5, 4, 8];
const dente = denteDeRevolucao(perfilTronco(10, ZS), N_ANG);
const barril = denteDeRevolucao(perfilBarril([0, 1, 2, 4, 6, 8]), N_ANG);
const humano = (d = dente, anel = 1): FronteiraEntrada => ({ pontos: fronteiraDoAnel(d, anel), fechada: true, origem: "HUMANO", revisao: { revisada: true, por: "teste" } });
const par = (mut?: (p: ParametrosPonte) => void): ParametrosPonte => { const p: ParametrosPonte = JSON.parse(JSON.stringify(PAR)); mut?.(p); return p; };

function montar(o: { d?: typeof dente; folga?: number; inicio?: number; fronteira?: FronteiraEntrada | null; lenteV?: Float64Array; parametros?: ParametrosPonte } = {}): EntradaPonte {
  const d = o.d ?? dente; const l = lenteDeOffset(d, o.inicio ?? 1, o.folga ?? 0.04);
  return {
    dente: { vertices: d.vertices, triangulos: d.triangulos, unidade: "mm", versao: { id: "dente-v1" } },
    lente: { vertices: o.lenteV ?? l.vertices, triangulos: l.triangulos, unidade: "mm", versao: { id: "lente-v1" }, faceInterna: l.faceInterna },
    fronteira: o.fronteira === undefined ? humano(d) : o.fronteira, parametros: o.parametros ?? PAR,
  };
}
const todosNulos = (r: ResultadoPonte): boolean => (["FOLGA", "ENTRADA", "BERCO", "BORDA"] as const).every((k) => r.medidores[k].laudo === null && r.medidores[k].alimentadoPelaMalha === false);
const semNumeroInvalido = (r: unknown): boolean => JSON.stringify(r, (_k, v) => (typeof v === "number" && !Number.isFinite(v) ? "INVALIDO" : v === undefined ? "INVALIDO" : v)).indexOf("INVALIDO") < 0;
const sha = (a: ArrayLike<number>, b: ArrayLike<number>): string => { const x = Float64Array.from(a as ArrayLike<number>), y = Uint32Array.from(b as ArrayLike<number>); return createHash("sha256").update(Buffer.from(x.buffer)).update(Buffer.from(y.buffer)).digest("hex"); };

describe("ponte · peca boa e espaco de cimento conhecido", () => {
  const r = medirEncaixe(montar());
  test("os 4 medidores aprovam e sao alimentados pela malha", () => {
    expect(r.status).toBe("ENCAIXA"); expect(r.motivoGeral).toBeNull();
    for (const k of ["FOLGA", "ENTRADA", "BERCO", "BORDA"] as const) { expect(r.medidores[k].status).toBe("ENCAIXA"); expect(r.medidores[k].alimentadoPelaMalha).toBe(true); expect(r.medidores[k].laudo).not.toBeNull(); expect(r.medidores[k].limitacoes.length).toBeGreaterThan(0); }
    expect(semNumeroInvalido(r)).toBe(true);
  });
  test("FOLGA devolve o espaco de cimento construido (0,04 mm), medido por distancia ponto-triangulo", () => { const l = r.medidores.FOLGA.laudo!; expect(l.p50Mm!).toBeCloseTo(0.04, 2); expect(l.minMm!).toBeGreaterThan(0.039); expect(l.maxMm!).toBeLessThan(0.0401); expect(l.areaNaFaixaPct).toBeCloseTo(100, 6); });
  for (const g of [0.03, 0.05, 0.07]) test(`FOLGA acompanha o espaco conhecido de ${g} mm`, () => { const x = medirEncaixe(montar({ folga: g })); expect(x.medidores.FOLGA.status).toBe("ENCAIXA"); expect(x.medidores.FOLGA.laudo!.p50Mm!).toBeCloseTo(g, 2); });
  test("ENTRADA acha o eixo e o cone do tronco de 10 graus (cone de 20 graus)", () => { const l = r.medidores.ENTRADA.laudo!; expect(l.eixo![2]).toBeGreaterThan(0.9999); expect(l.aberturaConeGraus!).toBeCloseTo(20, 0); expect(Math.abs(l.aberturaConeGraus! - 20)).toBeLessThan(0.1); expect(l.areaRetentivaMm2).toBe(0); });
  test("BERCO: simetria de revolucao deixa exatamente 1 direcao livre (giro no proprio eixo), tolerada por parametro", () => { expect(r.medidores.BERCO.laudo!.direcoesLivres).toBe(1); expect(r.medidores.BERCO.motivo).toBe("berco_definido"); });
  test("BORDA: margem a 0,04 mm da fronteira HUMANO revisada", () => { const l = r.medidores.BORDA.laudo!; expect(l.p95Mm!).toBeCloseTo(0.04, 2); expect(l.pctPorOrigem!.HUMANO).toBeCloseTo(100, 6); });
  test("cobertura amostrada, incerteza e alinhamento sao devolvidos", () => {
    expect(r.cobertura.triangulosFaceInterna).toBe(630); expect(r.cobertura.amostrasFolga).toBe(2520); expect(r.cobertura.trianglesDenteCobertos).toBe(630); expect(r.cobertura.fracaoDenteCobertaPct!).toBeGreaterThan(60); expect(r.cobertura.fracaoDenteCobertaPct!).toBeLessThan(75);
    expect(r.incerteza.baseMm).toBe(0.005); expect(r.incerteza.passoAmostraMm!).toBeLessThan(0.5); expect(r.alinhamento.ok).toBe(true); expect(r.alinhamento.medianaAbsMm!).toBeCloseTo(0.04, 2);
  });
});

describe("ponte · folga zero, apertada, sobrando e interferencia localizada", () => {
  test("folga zero: so a FOLGA reprova (sem_espaco_de_cimento) e a peca nao encaixa", () => {
    const r = medirEncaixe(montar({ folga: 0 })); expect(r.medidores.FOLGA).toMatchObject({ status: "NAO_ENCAIXA", motivo: "sem_espaco_de_cimento" });
    for (const k of ["ENTRADA", "BERCO", "BORDA"] as const) expect(r.medidores[k].status).toBe("ENCAIXA"); expect(r.status).toBe("NAO_ENCAIXA"); expect(r.medidores.FOLGA.laudo!.areaSemCimentoMm2!).toBeGreaterThan(190);
  });
  test("folga apertada 0,012 mm = AJUSTA; folga 0,15 mm = AJUSTA (sobrando), berco sem contato e borda fora (0,15 > 0,10)", () => {
    expect(medirEncaixe(montar({ folga: 0.012 })).medidores.FOLGA).toMatchObject({ status: "AJUSTA", motivo: "folga_apertada" });
    const s = medirEncaixe(montar({ folga: 0.15 })); expect(s.medidores.FOLGA).toMatchObject({ status: "AJUSTA", motivo: "folga_sobrando" }); expect(s.medidores.BERCO).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_contato_suficiente_dentro_do_limiar", laudo: null }); expect(s.medidores.BORDA.status).toBe("NAO_ENCAIXA"); expect(s.status).toBe("NAO_ENCAIXA");
  });
  test("interferencia localizada (calombo de 0,3 mm em parte da face interna): NAO_ENCAIXA por interferencia, com area em mm2", () => {
    const l = lenteDeOffset(dente, 1, 0.04); const v = comCalombo(l, N_ANG, [1, 3], [0, 40], 0.3);
    const r = medirEncaixe(montar({ lenteV: v })); const f = r.medidores.FOLGA;
    expect(f).toMatchObject({ status: "NAO_ENCAIXA", motivo: "interferencia" }); expect(f.laudo!.areaInterferenciaMm2!).toBeGreaterThan(5); expect(f.laudo!.areaInterferenciaMm2!).toBeLessThan(0.15 * r.cobertura.areaFaceInternaMm2!); expect(f.laudo!.minMm!).toBeLessThan(-0.1);
    expect(r.status).toBe("NAO_ENCAIXA"); expect(r.alinhamento.ok).toBe(true);
  });
  test("a face interna sem calombo continua com 0 mm2 de interferencia (o teste acima nao e artefato do medidor)", () => { expect(medirEncaixe(montar()).medidores.FOLGA.laudo!.areaInterferenciaMm2).toBe(0); });
});

describe("ponte · retencao na trajetoria de entrada e berco", () => {
  test("dente em barril: ENTRADA reprova (nenhuma direcao livre) e informa area retentiva; a FOLGA continua boa", () => {
    const r = medirEncaixe(montar({ d: barril })); const e = r.medidores.ENTRADA;
    expect(e).toMatchObject({ status: "NAO_ENCAIXA", motivo: "nenhuma_direcao_livre_sem_alivio" }); expect(e.laudo!.areaRetentivaMm2!).toBeGreaterThan(50); expect(e.laudo!.areaRetentivaPct!).toBeGreaterThan(20); expect(e.laudo!.aberturaConeGraus!).toBeLessThan(0);
    expect(r.medidores.FOLGA.status).toBe("ENCAIXA"); expect(r.status).toBe("NAO_ENCAIXA");
  });
  test("o mesmo barril com a retencao tolerada em 100% da area deixa de reprovar (a trava e o parametro, nao o numero fixo)", () => {
    const r = medirEncaixe(montar({ d: barril, parametros: par((p) => { p.regua.entrada.areaRetentivaToleradaPct = 100; }) })); expect(r.medidores.ENTRADA.status).not.toBe("NAO_ENCAIXA");
  });
  test("lente que toca so o topo plano: BERCO escorrega em 3 de 6 (plano) e reprova", () => {
    const ult = dente.perfil.length - 1; const r = medirEncaixe(montar({ inicio: ult }));
    expect(r.medidores.BERCO).toMatchObject({ status: "NAO_ENCAIXA", motivo: "escorrega_em_3_de_6" }); expect(r.medidores.BERCO.laudo!.direcoesLivres).toBe(3);
  });
});

describe("ponte · fronteira ausente, incerta ou sem revisao nunca vira BORDA verde", () => {
  const borda = (f: FronteiraEntrada | null | undefined, ini = 1) => medirEncaixe(montar({ fronteira: f, inicio: ini }));
  test("fronteira ausente: BORDA NAO_MEDIDO, sem numeros, peca NAO_MEDIDO (os outros medidores seguem medidos)", () => {
    for (const f of [null, undefined]) { const r = medirEncaixe({ ...montar(), fronteira: f }); expect(r.medidores.BORDA).toMatchObject({ status: "NAO_MEDIDO", motivo: "fronteira_ausente", laudo: null, alimentadoPelaMalha: false }); expect(r.status).toBe("NAO_MEDIDO"); expect(r.medidores.FOLGA.status).toBe("ENCAIXA"); }
  });
  test("fronteira de origem INCERTO ou LEGADO: NAO_MEDIDO", () => { for (const o of ["INCERTO", "LEGADO"] as const) { const r = borda({ ...humano(), origem: o }); expect(r.medidores.BORDA).toMatchObject({ status: "NAO_MEDIDO", motivo: "borda_sobre_fronteira_nao_confirmada" }); expect(r.status).toBe("NAO_MEDIDO"); } });
  test("fronteira HUMANO mas SEM REVISAO (ausente ou revisada=false): NAO_MEDIDO", () => {
    expect(borda({ ...humano(), revisao: { revisada: false } }).medidores.BORDA).toMatchObject({ status: "NAO_MEDIDO", motivo: "fronteira_sem_revisao", laudo: null });
    const sem = { ...humano() } as Partial<FronteiraEntrada>; delete sem.revisao; expect(borda(sem as FronteiraEntrada).medidores.BORDA.motivo).toBe("fronteira_sem_revisao");
  });
  test("um unico segmento INCERTO no meio de uma fronteira HUMANO derruba para NAO_MEDIDO", () => { const n = N_ANG; const origem = Array.from({ length: n }, (_, i) => (i === 10 ? "INCERTO" : "HUMANO")) as FronteiraEntrada["origem"]; expect(borda({ ...humano(), origem }).medidores.BORDA.status).toBe("NAO_MEDIDO"); });
  test("origem COLORACAO ou GEOMETRIA (testemunha unica): no maximo AJUSTA", () => { for (const o of ["COLORACAO", "GEOMETRIA"] as const) expect(borda({ ...humano(), origem: o }).medidores.BORDA).toMatchObject({ status: "AJUSTA", motivo: "borda_sobre_testemunha_unica" }); });
  test("origem ACORDO revisada: ENCAIXA", () => { expect(borda({ ...humano(), origem: "ACORDO" }).medidores.BORDA.status).toBe("ENCAIXA"); });
  test("margem da lente 0,5 mm acima da fronteira: NAO_ENCAIXA, p95 de ordem 0,5 mm", () => { const r = borda(humano(), 2); expect(r.medidores.BORDA).toMatchObject({ status: "NAO_ENCAIXA", motivo: "margem_fora_da_linha" }); expect(r.medidores.BORDA.laudo!.p95Mm!).toBeGreaterThan(0.45); expect(r.medidores.BORDA.laudo!.p95Mm!).toBeLessThan(0.6); });
  test("fronteira longe do dente ou malformada: NAO_MEDIDO", () => {
    const longe = humano().pontos.map((p): V3 => [p[0] + 5, p[1], p[2]]); expect(borda({ ...humano(), pontos: longe }).medidores.BORDA.motivo).toBe("fronteira_fora_do_dente");
    expect(borda({ ...humano(), pontos: [[0, 0, 0], [1, 0, 0]] }).medidores.BORDA.motivo).toBe("fronteira_invalida:pontos"); expect(borda({ ...humano(), origem: "TESTEMUNHA" as never }).medidores.BORDA.motivo).toBe("fronteira_invalida:origem");
  });
});

describe("ponte · unidade, alinhamento e condicoes da malha", () => {
  test("unidade declarada diferente de mm (lente em metros): NAO_MEDIDO nos 4, sem numero algum", () => {
    const e = montar(); const r = medirEncaixe({ ...e, lente: { ...e.lente, unidade: "m", vertices: Float64Array.from(e.lente.vertices, (x) => x / 1000) } });
    expect(r.status).toBe("NAO_MEDIDO"); expect(r.motivoGeral).toBe("unidade_invalida:lente"); expect(todosNulos(r)).toBe(true); expect(r.cobertura.amostrasFolga).toBeNull(); expect(semNumeroInvalido(r)).toBe(true);
  });
  test("declarou mm mas os numeros estao em metros (escala implausivel): NAO_MEDIDO", () => { const e = montar(); const r = medirEncaixe({ ...e, dente: { ...e.dente, vertices: Float64Array.from(e.dente.vertices, (x) => x / 1000) } }); expect(r.motivoGeral).toBe("escala_implausivel:dente"); expect(todosNulos(r)).toBe(true); });
  test("lente deslocada 3 mm do dente (desalinhada): NAO_MEDIDO nos 4 por alinhamento_invalido, sem folga inventada", () => {
    const e = montar(); const r = medirEncaixe({ ...e, lente: { ...e.lente, transformacao: comTranslacao(rotacao([0, 0, 1], 0), [3, 0, 0]) } });
    expect(r.status).toBe("NAO_MEDIDO"); expect(r.motivoGeral).toBe("alinhamento_invalido:lente_longe_do_dente"); expect(todosNulos(r)).toBe(true); expect(r.alinhamento.ok).toBe(false); expect(r.alinhamento.medianaAbsMm!).toBeGreaterThan(0.5);
  });
  test("lente em outra regiao do espaco: caixas disjuntas", () => { const e = montar(); const r = medirEncaixe({ ...e, lente: { ...e.lente, transformacao: comTranslacao(rotacao([0, 0, 1], 0), [80, 0, 0]) } }); expect(r.motivoGeral).toBe("alinhamento_invalido:caixas_disjuntas"); });
  test("transformacao que nao e rigida (escala 1,1) ou mal formada: NAO_MEDIDO", () => {
    const e = montar(); const esc = [1.1, 0, 0, 0, 0, 1.1, 0, 0, 0, 0, 1.1, 0, 0, 0, 0, 1];
    expect(medirEncaixe({ ...e, lente: { ...e.lente, transformacao: esc } }).motivoGeral).toBe("transformacao_nao_rigida:lente"); expect(medirEncaixe({ ...e, dente: { ...e.dente, transformacao: [1, 0, 0] } }).motivoGeral).toBe("transformacao_formato:dente");
    const refl = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; expect(medirEncaixe({ ...e, lente: { ...e.lente, transformacao: refl } }).motivoGeral).toBe("transformacao_nao_rigida:lente");
  });
  test("versao sem identidade, impressao digital divergente, indice fora da faixa, vertice NaN: NAO_MEDIDO", () => {
    const e = montar();
    expect(medirEncaixe({ ...e, dente: { ...e.dente, versao: { id: " " } } }).motivoGeral).toBe("versao_sem_identidade:dente");
    expect(medirEncaixe({ ...e, dente: { ...e.dente, versao: { id: "v1", sha256: "0".repeat(64) } } }).motivoGeral).toBe("versao_divergente:dente");
    expect(medirEncaixe({ ...e, dente: { ...e.dente, versao: { id: "v1", sha256: sha(e.dente.vertices, e.dente.triangulos) } } }).status).toBe("ENCAIXA");
    const t = Uint32Array.from(e.lente.triangulos); t[0] = 999999; expect(medirEncaixe({ ...e, lente: { ...e.lente, triangulos: t } }).motivoGeral).toBe("malha_invalida:lente:indice_fora_da_faixa");
    const v = Float64Array.from(e.dente.vertices); v[5] = NaN; expect(medirEncaixe({ ...e, dente: { ...e.dente, vertices: v } }).motivoGeral).toBe("malha_invalida:dente:vertice_nao_finito");
  });
  test("malha do dente aberta: NAO_MEDIDO (dente_malha_aberta); permitida por parametro, mede e avisa", () => {
    const e = montar(); const furo = Array.from(e.dente.triangulos).slice(0, e.dente.triangulos.length - 3); const aberto = { ...e, dente: { ...e.dente, triangulos: furo } };
    expect(medirEncaixe(aberto).motivoGeral).toBe("dente_malha_aberta"); const r = medirEncaixe({ ...aberto, parametros: par((p) => { p.malha.permitirDenteAberto = true; }) });
    expect(r.medidores.FOLGA.status).toBe("ENCAIXA"); expect(r.avisos.some((a) => a.startsWith("dente_aberto"))).toBe(true);
  });
  test("face interna ausente, vazia ou com indice repetido/fora da faixa: NAO_MEDIDO", () => {
    const e = montar(); expect(medirEncaixe({ ...e, lente: { ...e.lente, faceInterna: [] } }).motivoGeral).toBe("face_interna_nao_informada");
    expect(medirEncaixe({ ...e, lente: { ...e.lente, faceInterna: [0, 0] } }).motivoGeral).toBe("face_interna_invalida"); expect(medirEncaixe({ ...e, lente: { ...e.lente, faceInterna: [-1] } }).motivoGeral).toBe("face_interna_invalida");
  });
  test("amostragem mais grossa que o permitido: NAO_MEDIDO (amostragem_grossa) e informa o passo", () => { const r = medirEncaixe(montar({ parametros: par((p) => { p.malha.passoAmostraMaxMm = 0.1; }) })); expect(r.motivoGeral).toBe("amostragem_grossa"); expect(r.incerteza.passoAmostraMm!).toBeGreaterThan(0.1); expect(todosNulos(r)).toBe(true); });
  test("parametros invalidos ou faltando: NAO_MEDIDO com o nome do campo", () => {
    expect(medirEncaixe(montar({ parametros: par((p) => { p.malha.subdivisoes = 0; }) })).motivoGeral).toBe("parametro_invalido:malha.subdivisoes"); expect(medirEncaixe(montar({ parametros: par((p) => { p.regua.bordaDesvioMaxMm = NaN; }) })).motivoGeral).toBe("parametro_invalido:regua.bordaDesvioMaxMm");
    expect(medirEncaixe({ ...montar(), parametros: undefined as never }).motivoGeral).toBe("parametro_invalido:parametros");
  });
});

describe("ponte · movimento rigido conjunto preserva as medicoes", () => {
  const base = medirEncaixe(montar());
  const Q = comTranslacao(rotacao([1, 2, 3], 37), [12, -7, 30]);
  const comparar = (r: ResultadoPonte): void => {
    expect(r.status).toBe(base.status); for (const k of ["FOLGA", "ENTRADA", "BERCO", "BORDA"] as const) expect(r.medidores[k].status).toBe(base.medidores[k].status);
    const f = r.medidores.FOLGA.laudo!, f0 = base.medidores.FOLGA.laudo!; for (const c of ["minMm", "p5Mm", "p50Mm", "p95Mm", "maxMm", "areaNaFaixaPct"] as const) expect(Math.abs(f[c]! - f0[c]!)).toBeLessThan(1e-6);
    const e = r.medidores.ENTRADA.laudo!, e0 = base.medidores.ENTRADA.laudo!; expect(Math.abs(e.aberturaConeGraus! - e0.aberturaConeGraus!)).toBeLessThan(0.05); expect(Math.abs(e.areaRetentivaMm2! - e0.areaRetentivaMm2!)).toBeLessThan(1e-6);
    const b = r.medidores.BERCO.laudo!, b0 = base.medidores.BERCO.laudo!; expect(b.direcoesLivres).toBe(b0.direcoesLivres); b.autovaloresRelativos!.forEach((x, i) => expect(Math.abs(x - b0.autovaloresRelativos![i])).toBeLessThan(1e-6));
    const o = r.medidores.BORDA.laudo!, o0 = base.medidores.BORDA.laudo!; expect(Math.abs(o.p95Mm! - o0.p95Mm!)).toBeLessThan(1e-6); expect(Math.abs(o.piorMm! - o0.piorMm!)).toBeLessThan(1e-6);
    expect(r.cobertura.trianglesDenteCobertos).toBe(base.cobertura.trianglesDenteCobertos); expect(r.cobertura.amostrasFolga).toBe(base.cobertura.amostrasFolga);
  };
  test("A) a MESMA transformacao declarada nas duas malhas (fronteira anda com o dente)", () => { const e = montar(); comparar(medirEncaixe({ ...e, dente: { ...e.dente, transformacao: Q }, lente: { ...e.lente, transformacao: Q } })); });
  test("B) o movimento ja embutido nas coordenadas de dente, lente e fronteira", () => {
    const e = montar(); const f = e.fronteira!; comparar(medirEncaixe({ ...e, dente: { ...e.dente, vertices: aplicar(Q, e.dente.vertices) }, lente: { ...e.lente, vertices: aplicar(Q, e.lente.vertices) }, fronteira: { ...f, pontos: f.pontos.map((p): V3 => { const o = aplicar(Q, p); return [o[0], o[1], o[2]]; }) } }));
  });
  test("C) cada malha em seu proprio referencial, com a transformacao de cada uma levando ao referencial comum", () => {
    const W = comTranslacao(rotacao([0, 1, 0], -52), [-3, 9, 4]); const inv = (m: readonly number[]): number[] => [m[0], m[4], m[8], -(m[0] * m[3] + m[4] * m[7] + m[8] * m[11]), m[1], m[5], m[9], -(m[1] * m[3] + m[5] * m[7] + m[9] * m[11]), m[2], m[6], m[10], -(m[2] * m[3] + m[6] * m[7] + m[10] * m[11]), 0, 0, 0, 1];
    const e = montar(); comparar(medirEncaixe({ ...e, lente: { ...e.lente, vertices: aplicar(inv(W), e.lente.vertices), transformacao: W } }));
  });
  test("a lente deslocada de verdade em relacao ao dente NAO e confundida com movimento conjunto", () => { const e = montar(); const r = medirEncaixe({ ...e, dente: { ...e.dente, transformacao: Q }, lente: { ...e.lente } }); expect(r.status).toBe("NAO_MEDIDO"); });
});

describe("ponte · nao altera a malha original nem a face interna", () => {
  test("vertices, indices, face interna e fronteira de entrada continuam identicos; impressao digital da face interna e devolvida", () => {
    const e = montar(); const hDv = sha(e.dente.vertices, e.dente.triangulos), hLv = sha(e.lente.vertices, e.lente.triangulos); const fi = Array.from(e.lente.faceInterna); const fr = JSON.stringify(e.fronteira);
    const r = medirEncaixe({ ...e, dente: { ...e.dente, transformacao: Q0() }, lente: { ...e.lente, transformacao: Q0() } });
    expect(sha(e.dente.vertices, e.dente.triangulos)).toBe(hDv); expect(sha(e.lente.vertices, e.lente.triangulos)).toBe(hLv); expect(Array.from(e.lente.faceInterna)).toEqual(fi); expect(JSON.stringify(e.fronteira)).toBe(fr);
    expect(r.identidade.dente.sha256Calculado).toBe(hDv); expect(r.identidade.lente.sha256Calculado).toBe(hLv); expect(r.identidade.lente.id).toBe("lente-v1");
    const tri = new Uint32Array(fi.length * 3); fi.forEach((f, k) => { for (let c = 0; c < 3; c++) tri[3 * k + c] = e.lente.triangulos[3 * f + c]; }); expect(r.identidade.lente.faceInternaSha256).toBe(sha(e.lente.vertices, tri));
  });
  test("dente com orientacao invertida: corrige so a copia interna, avisa e mede igual; a entrada continua intacta", () => {
    const e = montar(); const t = Uint32Array.from(e.dente.triangulos); for (let f = 0; f < t.length / 3; f++) { const x = t[3 * f + 1]; t[3 * f + 1] = t[3 * f + 2]; t[3 * f + 2] = x; } const h = sha(e.dente.vertices, t);
    const r = medirEncaixe({ ...e, dente: { ...e.dente, triangulos: t } }); expect(r.avisos.some((a) => a.startsWith("dente_invertido"))).toBe(true); expect(r.medidores.FOLGA.laudo!.p50Mm!).toBeCloseTo(0.04, 2); expect(r.status).toBe("ENCAIXA"); expect(sha(e.dente.vertices, t)).toBe(h);
  });
});
function Q0(): number[] { return rotacao([0, 0, 1], 0); }
