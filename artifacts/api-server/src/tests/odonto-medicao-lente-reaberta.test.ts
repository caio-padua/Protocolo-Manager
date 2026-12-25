/** Medição por raio sobre a casca REABERTA (ordem 25/12). Sintético (placa de 0,5 mm) + STL real da ficha 1924 quando o ZIP existe. Sem rede, sem IA, sem custo. */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { medirEspessuraRealLenteV2 } from "../lib/odonto-ia/medicao-lente-reaberta";
import { construirLente, separarDentes, type Regiao } from "../lib/odonto-ia/lente-real";
import { triangulosDoStl } from "../lib/odonto/espessura-stl";
import { lerStlBinario } from "../lib/odonto/segmentacao-arcada";

type V = [number, number, number]; type T = [V, V, V];
const grade = (z: number, invertido: boolean): T[] => { const o: T[] = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const a: V = [i, j, z], b: V = [i + 1, j, z], c: V = [i + 1, j + 1, z], d: V = [i, j + 1, z]; o.push(invertido ? [a, c, b] : [a, b, c], invertido ? [a, d, c] : [a, c, d]); } return o; };
const rec = { espessuraCervicalMm: 0.5, espessuraMeioMm: 0.5, espessuraIncisalMm: 0.5 };
const lenteSint = (parede: T[] = []) => { const externa = grade(0.5, false), interna = grade(0, true); return { externa, interna, casca: [...externa, ...interna, ...parede], receita: rec }; };
const reg = { fdi: 11, tris: [], labiais: [], zMin: 0, zMax: 1 } as unknown as Regiao;
const f64 = (ts: T[]) => Float64Array.from(ts.flat(2));

describe("determinístico: espessura por raio na casca reaberta (placa sintética de 0,5 mm)", () => {
  it("mede 0,5 mm em toda amostra, cobertura 100% e correspondência validada", () => {
    const l = lenteSint(), m = medirEspessuraRealLenteV2(l as any, f64(l.casca), reg);
    expect(m.correspondenciaValidada).toBe(true); expect(m.global.amostras).toBe(l.interna.length); expect(m.global.abstencoes).toBe(0);
    expect(m.global.coberturaAmostral).toBe(1); expect(m.global.coberturaArea).toBeCloseTo(1, 12);
    expect(m.global.minMm).toBeCloseTo(0.5, 6); expect(m.global.maxMm).toBeCloseTo(0.5, 6); expect(m.assinaturaReabertaSha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("assinatura independe da ordem das faces e do ciclo dos vértices", () => {
    const l = lenteSint(), a = medirEspessuraRealLenteV2(l as any, f64(l.casca), reg);
    const emb = [...l.casca].reverse().map(([p, q, r]) => [q, r, p] as T), b = medirEspessuraRealLenteV2(l as any, f64(emb), reg);
    expect(b.correspondenciaValidada).toBe(true); expect(b.assinaturaReabertaSha256).toBe(a.assinaturaReabertaSha256);
  });
  it("parede no caminho do raio vira abstenção rotulada, nunca espessura", () => {
    const parede: T[] = [[[0.2, 0.5, 0.2], [0.5, 0.5, 0.2], [0.33, 0.8, 0.2]]];
    const l = lenteSint(parede), m = medirEspessuraRealLenteV2(l as any, f64(l.casca), reg);
    expect(m.correspondenciaValidada).toBe(true);
    expect(m.global.abstencoes + m.global.amostras).toBe(l.interna.length);
    expect(m.global.motivosAbstencao["OBSTRUCAO_PAREDE"] ?? 0).toBeGreaterThanOrEqual(1);
  });
});

describe("semântico: reabertura que não corresponde é recusada, sem inventar medida", () => {
  it("vértice alterado, face removida, face duplicada, tamanho inválido e winding invertido", () => {
    const l = lenteSint(), base = l.casca.map((t) => t.map((v) => [...v] as V) as T);
    const alt = base.map((t) => t.map((v) => [...v] as V) as T); alt[3]![1]![2] = 0.7;
    expect(medirEspessuraRealLenteV2(l as any, f64(alt), reg).correspondenciaValidada).toBe(false);
    expect(medirEspessuraRealLenteV2(l as any, f64(base.slice(1)), reg).correspondenciaValidada).toBe(false);
    expect(medirEspessuraRealLenteV2(l as any, f64([...base.slice(1), base[1]!]), reg).correspondenciaValidada).toBe(false);
    const inv = base.map((t) => t.map((v) => [...v] as V) as T); inv[0] = [inv[0]![0], inv[0]![2], inv[0]![1]];
    const w = medirEspessuraRealLenteV2(l as any, f64(inv), reg); expect(w.correspondenciaValidada).toBe(false); expect(w.motivoFalhaCorrespondencia).toMatch(/Winding/);
    const ruim = medirEspessuraRealLenteV2(l as any, new Float64Array(10), reg); expect(ruim.correspondenciaValidada).toBe(false); expect(ruim.global.amostras).toBe(0); expect(ruim.global.minMm).toBeNull();
  });
});

const ZIP = "/home/runner/workspace/attached_assets/19555_1795810357523_CAIO_HENRIQUE_FERNANDES_STL_(1)_(2)_1798149606566.zip";
describe.skipIf(!existsSync(ZIP))("determinístico: lentes reais reabertas do STL da ficha 1924", () => {
  it("11 e 21: correspondência de toda a casca (inclusive paredes), cobertura alta e mediana perto da receita; sem 'mínimo contínuo' declarado", () => {
    const r = separarDentes(lerStlBinario(execFileSync("unzip", ["-p", ZIP, "upper.stl"], { maxBuffer: 64 * 1024 * 1024 })));
    for (const d of [11, 21] as const) {
      const l = construirLente(r[d], { espessuraCervicalMm: 0.3, espessuraMeioMm: 0.5, espessuraIncisalMm: 0.6 }, `t${d}`);
      const m = medirEspessuraRealLenteV2(l, triangulosDoStl(l.stl)!, r[d]);
      expect(m.correspondenciaValidada).toBe(true); expect(m.global.coberturaArea).toBeGreaterThan(0.9);
      expect(m.porRegiao.cervical.medianaMm!).toBeGreaterThan(0.25); expect(m.porRegiao.cervical.medianaMm!).toBeLessThan(0.45);
      expect(m.porRegiao.incisal.medianaMm!).toBeGreaterThan(0.5); expect(m.porRegiao.incisal.medianaMm!).toBeLessThan(0.75);
    }
  }, 120_000);
});
