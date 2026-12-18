import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { contarAutoInterseccoes, empacotarStl4, exportarStlBinario, lerStlBinario, relerPeca, verificarPacoteStl4 } from "./stl4";
import { gerarLente } from "./lenteGeometria";
import { LENTE_PADRAO } from "./implantes";

const G = 9, pos: number[] = [], idx: number[] = [];
for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) pos.push((j - 4) * 0.1, 0.05 + i * 0.1, 0.05 * Math.cos((j - 4) / 3));
for (let i = 0; i < G - 1; i++) for (let j = 0; j < G - 1; j++) { const a = i * G + j, b = a + 1, c = a + G, d = c + 1; idx.push(a, b, c, b, d, c); }
const q = { origem: [0, 0, 0] as [number, number, number], eixo: [0, 1, 0] as [number, number, number], mesial: [1, 0, 0] as [number, number, number], vestibular: [0, 0, 1] as [number, number, number] };
const par = { ...LENTE_PADRAO, margemMm: 0, curvaMargem: 0 };
const l = gerarLente(pos, idx, q, par)!;
const h = { nome: "Restauração", fdi: 11, versao: 1 };

describe("STL-4 binário verdadeiro", () => {
  const stl = exportarStlBinario(h, l.posicoes, l.indices);
  it("tamanho exato 84 + 50 por triângulo e cabeçalho com unidade mm", () => {
    expect(stl.length).toBe(84 + 50 * l.estatistica.triangulos); const r = lerStlBinario(stl);
    expect(r.cabecalho).toContain("unidade=mm"); expect(r.cabecalho).toContain("FDI 11"); expect(r.triangulos.length).toBe(l.estatistica.triangulos);
  });
  it("releitura independente: escala mm, volume, faces orientadas, sem furos, degenerados nem auto-interseção", () => {
    const r = relerPeca(stl);
    expect(r.aprovadoGeometria).toBe(true); expect(r.motivos).toEqual([]); expect(r.autoInterseccoes).toBe(0);
    expect(r.auditoria.arestasInconsistentes).toBe(0); expect(r.auditoria.arestasAbertas).toBe(0); expect(r.auditoria.volumeMm3).toBeGreaterThan(0);
    expect(r.caixaMm[0]).toBeGreaterThan(7.9); expect(r.caixaMm[0]).toBeLessThan(8.5); expect(r.caixaMm[1]).toBeCloseTo(8, 0);
  });
  it("rejeita arquivo truncado e peça defeituosa (buraco, normal invertida)", () => {
    expect(() => lerStlBinario(stl.slice(0, stl.length - 10))).toThrow(/inconsistente/);
    const furo = new Uint8Array(stl.length - 50); furo.set(stl.slice(0, stl.length - 50)); new DataView(furo.buffer).setUint32(80, l.estatistica.triangulos - 1, true);
    const rf = relerPeca(furo); expect(rf.aprovadoGeometria).toBe(false); expect(rf.motivos.join()).toMatch(/abertas/);
    const inv = Array.from(l.indices); for (let t = 0; t < inv.length; t += 3) [inv[t + 1], inv[t + 2]] = [inv[t + 2]!, inv[t + 1]!];
    const ri = relerPeca(exportarStlBinario(h, l.posicoes, inv)); expect(ri.aprovadoGeometria).toBe(false); expect(ri.motivos.join()).toMatch(/dentro/);
  });
  it("detecta auto-interseção", () => {
    const p2 = Array.from(l.posicoes), i2 = Array.from(l.indices); const n0 = p2.length / 3;
    p2.push(-0.2, 0.5, 0.3, 0.2, 0.5, 0.3, 0, 0.5, -0.3); i2.push(n0, n0 + 1, n0 + 2); // triângulo atravessando a lente
    expect(relerPeca(exportarStlBinario(h, p2, i2)).autoInterseccoes).toBeGreaterThan(0);
  });
  it("alterar a linha cervical (margem) muda a geometria onde esperado: menos triângulos e caixa mais baixa", () => {
    const a = gerarLente(pos, idx, q, { ...par, margemMm: 0 })!, b = gerarLente(pos, idx, q, { ...par, margemMm: 2 })!;
    const ra = relerPeca(exportarStlBinario(h, a.posicoes, a.indices)), rb = relerPeca(exportarStlBinario(h, b.posicoes, b.indices));
    expect(rb.triangulos).toBeLessThan(ra.triangulos); expect(rb.caixaMm[1]).toBeLessThanOrEqual(ra.caixaMm[1] - 0.9); expect(rb.aprovadoGeometria).toBe(true);
  });
  it("espessura muda o volume proporcionalmente", () => {
    const fino = gerarLente(pos, idx, q, { ...par, espCervicalMm: 0.3, espMediaMm: 0.3, espIncisalMm: 0.3 })!, grosso = gerarLente(pos, idx, q, { ...par, espCervicalMm: 0.6, espMediaMm: 0.6, espIncisalMm: 0.6 })!;
    const vf = relerPeca(exportarStlBinario(h, fino.posicoes, fino.indices)).auditoria.volumeMm3, vg = relerPeca(exportarStlBinario(h, grosso.posicoes, grosso.indices)).auditoria.volumeMm3;
    expect(vg / vf).toBeGreaterThan(1.8); expect(vg / vf).toBeLessThan(2.2);
  });
});
describe("pacote ZIP versionado", () => {
  it("manifesto com mm, orientação, origem e SHA-256; reabre íntegro; adulteração é recusada", async () => {
    const stl = exportarStlBinario(h, l.posicoes, l.indices);
    const { zip, manifesto } = await empacotarStl4(h, stl, { ...par, material: "dissilicato" }, { veredito: "cabe" }, "2026-12-18T12:00:00Z");
    expect(manifesto.unidade).toBe("mm"); expect(manifesto.sha256).toHaveLength(64); expect(manifesto.avisoClinico).toMatch(/Não declarado imprimível/);
    const ok = await verificarPacoteStl4(zip); expect(ok.ok).toBe(true); expect(ok.manifesto.arquivo).toBe("STL-4_FDI11_v1.stl");
    const z = await JSZip.loadAsync(zip); const bad = new Uint8Array(await z.file(manifesto.arquivo)!.async("uint8array")); bad[200] ^= 0xff; z.file(manifesto.arquivo, bad);
    const r = await verificarPacoteStl4(await z.generateAsync({ type: "uint8array" })); expect(r.ok).toBe(false); expect(r.motivo).toMatch(/SHA-256/);
  });
});

describe("aceleração da auto-interseção (sem enfraquecer a auditoria)", () => {
  it("grade e busca exaustiva dão o MESMO resultado, com e sem defeito, em malha grande", () => {
    const N = 40, P: number[] = [], I: number[] = [];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) P.push((j - 20) * 0.1, 0.05 + i * 0.1, 0.03 * Math.sin(j / 3));
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1; I.push(a, b, c, b, d, c); }
    const g = gerarLente(P, I, q, par)!; expect(g.estatistica.triangulos).toBeGreaterThan(5000);
    const limpa = lerStlBinario(exportarStlBinario(h, g.posicoes, g.indices));
    expect(contarAutoInterseccoes(limpa)).toBe(contarAutoInterseccoes(limpa, true)); expect(contarAutoInterseccoes(limpa)).toBe(0);
    const p2 = Array.from(g.posicoes), i2 = Array.from(g.indices), n0 = p2.length / 3; p2.push(-0.2, 2, 0.3, 0.2, 2, 0.3, 0, 2, -0.3); i2.push(n0, n0 + 1, n0 + 2);
    const suja = lerStlBinario(exportarStlBinario(h, p2, i2)); const a = contarAutoInterseccoes(suja), b = contarAutoInterseccoes(suja, true);
    expect(a).toBe(b); expect(a).toBeGreaterThan(0);
    expect(relerPeca(exportarStlBinario(h, p2, i2)).autoInterseccoes).toBe(a);
  }, 120000);
});
