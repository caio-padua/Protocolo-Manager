import { describe, expect, test } from "bun:test";
import { ceuDeEntrada, medirBerco, medirBorda, medirFolga, resultadoDaPeca, type Status, type TrechoBorda, type Vec3 } from "./regua";

const rad = (g: number): number => (g * Math.PI) / 180;
function calota(R: number, meioAnguloGraus: number, n: number): { p: Vec3[]; nrm: Vec3[]; a: number[] } {
  const p: Vec3[] = [], nrm: Vec3[] = [], a: number[] = []; const zMin = Math.cos(rad(meioAnguloGraus)); const phi = Math.PI * (3 - Math.sqrt(5));
  const area = (2 * Math.PI * R * R * (1 - zMin)) / n;
  for (let i = 0; i < n; i++) { const z = 1 - ((i + 0.5) / n) * (1 - zMin); const r = Math.sqrt(1 - z * z); const u: Vec3 = [r * Math.cos(phi * i), r * Math.sin(phi * i), z]; nrm.push(u); p.push([u[0] * R, u[1] * R, u[2] * R]); a.push(area); }
  return { p, nrm, a };
}
const FAIXA = { minMm: 0.02, maxMm: 0.08, areaForaToleradaPct: 0 };
const R = 5;
const folgaEsfera = (g: number, n = 4000, inc = 0.005) => { const c = calota(R + g, 60, n); return medirFolga(c.p.map((q) => Math.hypot(q[0], q[1], q[2]) - R), c.a, FAIXA, inc); };

describe("FOLGA em forma de gabarito (esfera, folga conhecida)", () => {
  test("devolve a folga conhecida e aprova", () => { const l = folgaEsfera(0.04); expect(l.status).toBe("ENCAIXA"); expect(l.p50Mm).toBeCloseTo(0.04, 6); expect(l.areaNaFaixaPct).toBeCloseTo(100, 6); });
  test("folga zero REPROVA (nao 'ajusta')", () => { const l = folgaEsfera(0); expect(l.status).toBe("NAO_ENCAIXA"); expect(l.motivo).toBe("sem_espaco_de_cimento"); });
  test("0,003 mm e -0,5 mm reprovam por motivos DIFERENTES", () => { expect(folgaEsfera(0.003).motivo).toBe("sem_espaco_de_cimento"); expect(folgaEsfera(-0.5).motivo).toBe("interferencia"); });
  test("folga apertada mas positiva = AJUSTA; sobrando = AJUSTA", () => { expect(folgaEsfera(0.012).motivo).toBe("folga_apertada"); expect(folgaEsfera(0.2).motivo).toBe("folga_sobrando"); });
  test("calombo interno em 2% da area reprova por interferencia e informa mm2", () => {
    const c = calota(R + 0.04, 60, 4000); const d = c.p.map((q, i) => (i % 50 === 0 ? -0.1 : Math.hypot(q[0], q[1], q[2]) - R));
    const l = medirFolga(d, c.a, FAIXA, 0.005); expect(l.status).toBe("NAO_ENCAIXA"); expect(l.motivo).toBe("interferencia"); expect(l.areaInterferenciaMm2).toBeGreaterThan(0);
  });
  test("regua mais grossa que a faixa = NAO MEDIDO, nunca verde", () => { expect(folgaEsfera(0.04, 4000, 0.05).status).toBe("NAO_MEDIDO"); });
  test("resultado nao depende da densidade da malha (conta area)", () => { const a = folgaEsfera(0.04, 300), b = folgaEsfera(0.04, 30000); expect(a.status).toBe(b.status); expect(a.p50Mm).toBeCloseTo(b.p50Mm, 6); });
  test("1 amostra ruim em 10 mil nao muda o status quando a area tolerada e 0,1%", () => {
    const c = calota(R + 0.04, 60, 10000); const d = c.p.map((q, i) => (i === 7 ? 0.2 : Math.hypot(q[0], q[1], q[2]) - R));
    expect(medirFolga(d, c.a, { ...FAIXA, areaForaToleradaPct: 0.1 }, 0.005).status).toBe("ENCAIXA");
  });
  test("PROVA DO DEFEITO G6: somar a folga AO LONGO DO EIXO da folga real = folga x cos(angulo)", () => {
    const g = 0.04; for (const ang of [0, 30, 60, 80]) { const p: Vec3 = [R * Math.sin(rad(ang)), 0, R * Math.cos(rad(ang))]; const real = Math.hypot(p[0], p[1], p[2] + g) - R; expect(real).toBeCloseTo(g * Math.cos(rad(ang)), 3); }
    const a60 = Math.hypot(R * Math.sin(rad(60)), 0, R * Math.cos(rad(60)) + g) - R; expect(a60).toBeLessThan(FAIXA.minMm + 0.001);   // a 60 graus cai pela metade
  });
  test("CIMENTO PRIMEIRO (R1): engordar pela normal da a folga pedida em todo ponto", () => { const c = calota(R, 80, 2000); const d = c.p.map((q, i) => Math.hypot(q[0] + 0.04 * c.nrm[i][0], q[1] + 0.04 * c.nrm[i][1], q[2] + 0.04 * c.nrm[i][2]) - R); expect(Math.min(...d)).toBeCloseTo(0.04, 6); expect(Math.max(...d)).toBeCloseTo(0.04, 6); });
});

function tronco(conicidadeGraus: number, n = 720): { nrm: Vec3[]; a: number[] } {
  const nrm: Vec3[] = [], a: number[] = []; const c = Math.cos(rad(conicidadeGraus)), s = Math.sin(rad(conicidadeGraus));
  for (let i = 0; i < n; i++) { const f = (2 * Math.PI * i) / n; nrm.push([c * Math.cos(f), c * Math.sin(f), s]); a.push(1); }
  for (let i = 0; i < 80; i++) { nrm.push([0, 0, 1]); a.push(1); }
  return { nrm, a };
}
const girarX = (v: Vec3, g: number): Vec3 => [v[0], v[1] * Math.cos(rad(g)) - v[2] * Math.sin(rad(g)), v[1] * Math.sin(rad(g)) + v[2] * Math.cos(rad(g))];
const PE = { coneMinGraus: 6, areaRetentivaToleradaPct: 0 };

describe("ENTRADA: o ceu de entrada (tronco de cone com conicidade conhecida)", () => {
  test("acha o eixo e mede o cone: conicidade 10 graus -> cone de 20 graus", () => { const t = tronco(10); const l = ceuDeEntrada(t.nrm, t.a, PE); expect(l.status).toBe("ENCAIXA"); expect(l.eixo[2]).toBeGreaterThan(0.9999); expect(l.aberturaConeGraus).toBeCloseTo(20, 1); expect(l.areaRetentivaMm2).toBe(0); });
  test("conicidade 2 graus -> cone de 4 graus -> AJUSTA (cone estreito)", () => { const t = tronco(2); const l = ceuDeEntrada(t.nrm, t.a, PE); expect(l.aberturaConeGraus).toBeCloseTo(4, 1); expect(l.status).toBe("AJUSTA"); });
  test("dente inclinado 15 graus: o eixo acompanha e o cone nao muda", () => { const t = tronco(10); const l = ceuDeEntrada(t.nrm.map((v) => girarX(v, 15)), t.a, PE); const esperado = girarX([0, 0, 1], 15); expect(l.eixo[0] * esperado[0] + l.eixo[1] * esperado[1] + l.eixo[2] * esperado[2]).toBeGreaterThan(0.9999); expect(l.aberturaConeGraus).toBeCloseTo(20, 1); });
  test("retencao em toda a volta: nenhuma direcao livre -> NAO ENCAIXA e informa a area retentiva", () => {
    const t = tronco(10); for (let i = 0; i < 360; i++) { const f = rad(i); t.nrm.push([Math.cos(rad(20)) * Math.cos(f), Math.cos(rad(20)) * Math.sin(f), -Math.sin(rad(20))]); t.a.push(1); }
    const l = ceuDeEntrada(t.nrm, t.a, PE); expect(l.status).toBe("NAO_ENCAIXA"); expect(l.areaRetentivaMm2).toBeGreaterThan(0);
  });
  test("ruido de escaneamento (0,5% de normais contrarias) nao reprova quando 1% e tolerado", () => {
    const t = tronco(10); for (let i = 0; i < 4; i++) { t.nrm.push([0, 0, -1]); t.a.push(1); }
    expect(ceuDeEntrada(t.nrm, t.a, PE).status).toBe("NAO_ENCAIXA");
    const l = ceuDeEntrada(t.nrm, t.a, { ...PE, areaRetentivaToleradaPct: 1 }); expect(l.status).toBe("ENCAIXA"); expect(l.areaRetentivaPct).toBeCloseTo(0.4975, 2);
  });
});

function plano(normal: Vec3, origem: Vec3, u: Vec3, v: Vec3, lado: number, n = 12): { p: Vec3[]; nrm: Vec3[]; a: number[] } {
  const p: Vec3[] = [], nrm: Vec3[] = [], a: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (i / (n - 1) - 0.5) * lado, y = (j / (n - 1) - 0.5) * lado; p.push([origem[0] + x * u[0] + y * v[0], origem[1] + x * u[1] + y * v[1], origem[2] + x * u[2] + y * v[2]]); nrm.push(normal); a.push((lado * lado) / (n * n)); }
  return { p, nrm, a };
}
const junta = (...s: { p: Vec3[]; nrm: Vec3[]; a: number[] }[]) => ({ p: s.flatMap((x) => x.p), nrm: s.flatMap((x) => x.nrm), a: s.flatMap((x) => x.a) });
const livres = (s: { p: Vec3[]; nrm: Vec3[]; a: number[] }): number => medirBerco(s.p, s.nrm, s.a, 1e-6, 0).direcoesLivres;

describe("BERCO: tabela 6x6 em formas de resposta conhecida", () => {
  test("plano escorrega em 3 de 6", () => { expect(livres(plano([0, 0, 1], [0, 0, 0], [1, 0, 0], [0, 1, 0], 8))).toBe(3); });
  test("esfera gira em 3 de 6", () => { const c = calota(8, 180, 3000); expect(livres(c)).toBe(3); });
  test("cilindro: desliza e gira no proprio eixo = 2 de 6", () => {
    const p: Vec3[] = [], nrm: Vec3[] = [], a: number[] = []; for (let i = 0; i < 90; i++) for (let k = 0; k < 20; k++) { const f = rad(i * 4); p.push([3 * Math.cos(f), 3 * Math.sin(f), k * 0.5]); nrm.push([Math.cos(f), Math.sin(f), 0]); a.push(1); }
    expect(livres({ p, nrm, a })).toBe(2);
  });
  test("tres faces em canto = 0 de 6", () => { expect(livres(junta(plano([0, 0, 1], [3, 3, 0], [1, 0, 0], [0, 1, 0], 4), plano([0, 1, 0], [3, 0, 3], [1, 0, 0], [0, 0, 1], 4), plano([1, 0, 0], [0, 3, 3], [0, 1, 0], [0, 0, 1], 4)))).toBe(0); });
  test("lente lisa (calota rasa) escorrega em 3; com UM abraco incisal sobra 1; com dois, 0", () => {
    const face = calota(8, 20, 1500); expect(livres(face)).toBe(3);
    const abraco1 = plano([0, 1, 0], [0, 2.7, 7.2], [1, 0, 0], [0, 0, 1], 1.2); expect(livres(junta(face, abraco1))).toBe(1);
    const abraco2 = plano([1, 0, 0], [2.7, 0, 7.2], [0, 1, 0], [0, 0, 1], 1.2); expect(livres(junta(face, abraco1, abraco2))).toBe(0);
    expect(medirBerco(face.p, face.nrm, face.a, 1e-6, 0).status).toBe("NAO_ENCAIXA");
  });
});

const borda = (origem: TrechoBorda["origem"], desvio = 0.03): TrechoBorda[] => [{ comprimentoMm: 18, desvioMm: desvio, origem: "HUMANO" }, { comprimentoMm: 2, desvioMm: desvio, origem }];
describe("BORDA herda a confianca da origem", () => {
  test("sobre HUMANO/ACORDO pode ficar verde", () => { expect(medirBorda(borda("ACORDO"), 0.1, 0.01).status).toBe("ENCAIXA"); });
  test("trecho sobre uma testemunha so = no maximo AJUSTA", () => { expect(medirBorda(borda("COLORACAO"), 0.1, 0.01).status).toBe("AJUSTA"); expect(medirBorda(borda("GEOMETRIA"), 0.1, 0.01).status).toBe("AJUSTA"); });
  test("trecho sobre INCERTO ou LEGADO = NAO MEDIDO", () => { expect(medirBorda(borda("INCERTO"), 0.1, 0.01).status).toBe("NAO_MEDIDO"); expect(medirBorda(borda("LEGADO"), 0.1, 0.01).status).toBe("NAO_MEDIDO"); });
  test("margem encurtada 0,5 mm = NAO ENCAIXA", () => { expect(medirBorda(borda("HUMANO", 0.5), 0.1, 0.01).status).toBe("NAO_ENCAIXA"); });
  test("regua mais grossa que o limite = NAO MEDIDO", () => { expect(medirBorda(borda("HUMANO"), 0.1, 0.2).status).toBe("NAO_MEDIDO"); });
});

describe("SABOTAGEM CONTROLADA: cada estrago derruba o medidor certo, e so ele", () => {
  const dente = tronco(10); const contato = junta(calota(8, 20, 800), plano([0, 1, 0], [0, 2.7, 7.2], [1, 0, 0], [0, 0, 1], 1.2), plano([1, 0, 0], [2.7, 0, 7.2], [0, 1, 0], [0, 0, 1], 1.2));
  const prova = (o: { g?: number; inc?: number; calombo?: boolean; borda?: TrechoBorda[]; plana?: boolean }): Record<string, Status> => {
    const c = calota(R + (o.g ?? 0.04), 60, 2000); const d = c.p.map((q, i) => (o.calombo && i % 40 === 0 ? -0.1 : Math.hypot(q[0], q[1], q[2]) - R));
    const n = o.calombo ? [...dente.nrm, ...Array.from({ length: 360 }, (_, i): Vec3 => [Math.cos(rad(i)) * 0.9, Math.sin(rad(i)) * 0.9, -0.436])] : dente.nrm;
    const ct = o.plana ? plano([0, 0, 1], [0, 0, 0], [1, 0, 0], [0, 1, 0], 8) : contato;
    return { FOLGA: medirFolga(d, c.a, FAIXA, o.inc ?? 0.005).status, ENTRADA: ceuDeEntrada(n, n.map(() => 1), PE).status, BORDA: medirBorda(o.borda ?? borda("ACORDO"), 0.1, o.inc ?? 0.005).status, BERCO: medirBerco(ct.p, ct.nrm, ct.a, 1e-6, 0).status };
  };
  const boa = { FOLGA: "ENCAIXA", ENTRADA: "ENCAIXA", BORDA: "ENCAIXA", BERCO: "ENCAIXA" } as const;
  test("peca boa: 4 verdes -> ENCAIXA", () => { expect(prova({})).toEqual(boa); expect(resultadoDaPeca(Object.values(prova({})))).toBe("ENCAIXA"); });
  test("folga zero -> so FOLGA", () => { expect(prova({ g: 0 })).toEqual({ ...boa, FOLGA: "NAO_ENCAIXA" }); });
  test("calombo interno -> FOLGA e ENTRADA", () => { expect(prova({ calombo: true })).toEqual({ ...boa, FOLGA: "NAO_ENCAIXA", ENTRADA: "NAO_ENCAIXA" }); });
  test("margem encurtada -> so BORDA", () => { expect(prova({ borda: borda("HUMANO", 0.5) })).toEqual({ ...boa, BORDA: "NAO_ENCAIXA" }); });
  test("margem sobre retalho incerto -> so BORDA, NAO MEDIDO", () => { const r = prova({ borda: borda("INCERTO") }); expect(r).toEqual({ ...boa, BORDA: "NAO_MEDIDO" }); expect(resultadoDaPeca(Object.values(r))).toBe("NAO_MEDIDO"); });
  test("face interna lisa como um plano -> so BERCO", () => { expect(prova({ plana: true })).toEqual({ ...boa, BERCO: "NAO_ENCAIXA" }); });
  test("malha grosseira demais -> FOLGA e BORDA viram NAO MEDIDO", () => { expect(prova({ inc: 0.2 })).toEqual({ ...boa, FOLGA: "NAO_MEDIDO", BORDA: "NAO_MEDIDO" }); });
  test("faltou um medidor -> NAO MEDIDO, nunca verde", () => { expect(resultadoDaPeca(["ENCAIXA", "ENCAIXA", "ENCAIXA"])).toBe("NAO_MEDIDO"); });
});
