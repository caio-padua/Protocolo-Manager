// ETAPA 2A (evidencia preservada) — casos negativos que tinham ficado so num script em /tmp, agora como testes.
// Rodam contra a REFERENCIA INTACTA (../referencia-regua-odonto/regua.ts). Sao testes NOVOS, nao fazem parte dos 63 originais.
import { describe, expect, test } from "bun:test";
import { ceuDeEntrada, medirBerco, medirBorda, medirFolga, resultadoDaPeca, type Vec3 } from "../referencia-regua-odonto/regua";

const rad = (g: number): number => (g * Math.PI) / 180;
function calota(R: number, meioAnguloGraus: number, n: number): { p: Vec3[]; a: number[] } {
  const p: Vec3[] = [], a: number[] = []; const zMin = Math.cos(rad(meioAnguloGraus)); const phi = Math.PI * (3 - Math.sqrt(5)); const area = (2 * Math.PI * R * R * (1 - zMin)) / n;
  for (let i = 0; i < n; i++) { const z = 1 - ((i + 0.5) / n) * (1 - zMin); const r = Math.sqrt(1 - z * z); p.push([r * Math.cos(phi * i) * R, r * Math.sin(phi * i) * R, z * R]); a.push(area); }
  return { p, a };
}
const FAIXA = { minMm: 0.02, maxMm: 0.08, areaForaToleradaPct: 0 };
const R = 5;
const folgaEsfera = (g: number, n = 4000, inc = 0.005) => { const c = calota(R + g, 60, n); return medirFolga(c.p.map((q) => Math.hypot(q[0], q[1], q[2]) - R), c.a, FAIXA, inc); };
function tronco(conicidadeGraus: number, n = 720): { nrm: Vec3[]; a: number[] } {
  const nrm: Vec3[] = [], a: number[] = []; const c = Math.cos(rad(conicidadeGraus)), s = Math.sin(rad(conicidadeGraus));
  for (let i = 0; i < n; i++) { const f = (2 * Math.PI * i) / n; nrm.push([c * Math.cos(f), c * Math.sin(f), s]); a.push(1); }
  for (let i = 0; i < 80; i++) { nrm.push([0, 0, 1]); a.push(1); }
  return { nrm, a };
}
const PE = { coneMinGraus: 6, areaRetentivaToleradaPct: 0 };

describe("2A · casos negativos da referencia (esperado x obtido)", () => {
  test("folga zero: NAO_ENCAIXA por sem_espaco_de_cimento", () => { const l = folgaEsfera(0); expect(l.status).toBe("NAO_ENCAIXA"); expect(l.motivo).toBe("sem_espaco_de_cimento"); });
  test("folga de 0,003 mm: NAO_ENCAIXA por sem_espaco_de_cimento", () => { const l = folgaEsfera(0.003); expect(l.status).toBe("NAO_ENCAIXA"); expect(l.motivo).toBe("sem_espaco_de_cimento"); });
  test("interferencia de -0,5 mm: NAO_ENCAIXA por interferencia, 63,6173 mm2 dentro do dente", () => { const l = folgaEsfera(-0.5); expect(l.status).toBe("NAO_ENCAIXA"); expect(l.motivo).toBe("interferencia"); expect(l.areaInterferenciaMm2).toBeCloseTo(63.6173, 3); });
  test("calombo em 2% da area: NAO_ENCAIXA por interferencia, 1,5960 mm2", () => {
    const c = calota(R + 0.04, 60, 4000); const d = c.p.map((q, i) => (i % 50 === 0 ? -0.1 : Math.hypot(q[0], q[1], q[2]) - R)); const l = medirFolga(d, c.a, FAIXA, 0.005);
    expect(l.status).toBe("NAO_ENCAIXA"); expect(l.motivo).toBe("interferencia"); expect(l.areaInterferenciaMm2).toBeCloseTo(1.596, 3);
  });
  test("entrada de referencia (tronco de 10 graus): ENCAIXA, cone 19,9881 graus, retentiva 0", () => { const t = tronco(10); const l = ceuDeEntrada(t.nrm, t.a, PE); expect(l.status).toBe("ENCAIXA"); expect(l.aberturaConeGraus).toBeCloseTo(19.9881, 3); expect(l.areaRetentivaMm2).toBe(0); });
  test("retencao em toda a volta: NAO_ENCAIXA, 360 mm2 (31,0345%)", () => {
    const t = tronco(10); for (let i = 0; i < 360; i++) { const f = rad(i); t.nrm.push([Math.cos(rad(20)) * Math.cos(f), Math.cos(rad(20)) * Math.sin(f), -Math.sin(rad(20))]); t.a.push(1); }
    const l = ceuDeEntrada(t.nrm, t.a, PE); expect(l.status).toBe("NAO_ENCAIXA"); expect(l.motivo).toBe("nenhuma_direcao_livre_sem_alivio"); expect(l.areaRetentivaMm2).toBe(360); expect(l.areaRetentivaPct).toBeCloseTo(31.0345, 3);
  });
  test("dados insuficientes: regua mais grossa que a faixa = NAO_MEDIDO", () => { const l = folgaEsfera(0.04, 4000, 0.05); expect(l.status).toBe("NAO_MEDIDO"); expect(l.motivo).toBe("regua_mais_grossa_que_a_faixa"); });
  test("dados insuficientes: sem amostras = NAO_MEDIDO em folga, berco, entrada; sem_borda na borda", () => {
    expect(medirFolga([], [], FAIXA, 0.005)).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_amostras" });
    expect(medirBerco([], [], [], 1e-6, 0)).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_amostras" });
    expect(ceuDeEntrada([], [], PE)).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_amostras" });
    expect(medirBorda([], 0.1, 0.01)).toMatchObject({ status: "NAO_MEDIDO", motivo: "sem_borda" });
  });
  test("borda com trecho INCERTO = NAO_MEDIDO", () => { expect(medirBorda([{ comprimentoMm: 18, desvioMm: 0.03, origem: "HUMANO" }, { comprimentoMm: 2, desvioMm: 0.03, origem: "INCERTO" }], 0.1, 0.01).status).toBe("NAO_MEDIDO"); });
  test("peca com 3 medidores = NAO_MEDIDO; com 4 verdes = ENCAIXA", () => { expect(resultadoDaPeca(["ENCAIXA", "ENCAIXA", "ENCAIXA"])).toBe("NAO_MEDIDO"); expect(resultadoDaPeca(["ENCAIXA", "ENCAIXA", "ENCAIXA", "ENCAIXA"])).toBe("ENCAIXA"); });
});
