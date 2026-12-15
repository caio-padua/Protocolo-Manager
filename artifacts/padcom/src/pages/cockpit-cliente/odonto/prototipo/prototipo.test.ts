import { beforeAll, describe, expect, it } from "vitest";
import { FDI_TODOS, arcadaDoFdi, fdiValido, gerarArcadaSintetica, malhaDaArcada, type ArcadaSinteticaCompleta } from "./arcadaSintetica";
import { compararVertices, provarIdaEVoltaGlb, provarIdaEVoltaStl, serializarStlBinario, sha256Hex } from "./provasMalha";
import { estadoInicial, reduzir, VISTAS, type EstadoProto } from "./estadoProto";

// O exportador de GLB do three usa FileReader (existe no navegador, não no Node). Só para o teste:
beforeAll(() => {
  if (typeof (globalThis as { FileReader?: unknown }).FileReader === "undefined") {
    class FileReaderNode {
      result: ArrayBuffer | string | null = null; onloadend: (() => void) | null = null;
      readAsArrayBuffer(b: Blob) { void b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
      readAsDataURL(b: Blob) { void b.arrayBuffer().then((r) => { this.result = `data:${b.type};base64,${Buffer.from(r).toString("base64")}`; this.onloadend?.(); }); }
    }
    (globalThis as unknown as { FileReader: unknown }).FileReader = FileReaderNode;
  }
});

/** Volume com sinal de uma malha fechada: positivo = faces para fora. */
function volume(p: Float32Array): number {
  let v = 0;
  for (let i = 0; i < p.length; i += 9) {
    v += p[i]! * (p[i + 4]! * p[i + 8]! - p[i + 5]! * p[i + 7]!) - p[i + 1]! * (p[i + 3]! * p[i + 8]! - p[i + 5]! * p[i + 6]!) + p[i + 2]! * (p[i + 3]! * p[i + 7]! - p[i + 4]! * p[i + 6]!);
  }
  return v / 6;
}

let a: ArcadaSinteticaCompleta;
beforeAll(() => { a = gerarArcadaSintetica(); });

describe("fixture sintética: 32 dentes FDI", () => {
  it("tem exatamente os 32 números FDI, sem repetição, na ordem canônica", () => {
    expect(a.dentes.map((d) => d.fdi)).toEqual([...FDI_TODOS]);
    expect(new Set(a.dentes.map((d) => d.fdi)).size).toBe(32);
    expect(a.dentes.every((d) => arcadaDoFdi(d.fdi) === d.arcada)).toBe(true);
    expect(fdiValido(11)).toBe(true); expect(fdiValido(19)).toBe(false); expect(fdiValido(51)).toBe(false);
  });
  it("lado direito do paciente fica à esquerda de quem olha (quadrantes 1 e 4 com x negativo)", () => {
    const cx = (f: number) => { const p = a.dentes.find((d) => d.fdi === f)!.posicoes; let s = 0; for (let i = 0; i < p.length; i += 3) s += p[i]!; return s / (p.length / 3); };
    expect(cx(11)).toBeLessThan(0); expect(cx(21)).toBeGreaterThan(0); expect(cx(31)).toBeGreaterThan(0); expect(cx(41)).toBeLessThan(0);
    expect(cx(18)).toBeLessThan(cx(11)); expect(cx(28)).toBeGreaterThan(cx(21));
  });
  it("toda malha é fechada com faces para fora (volume positivo) e sem coordenada inválida", () => {
    for (const d of a.dentes) { expect(volume(d.posicoes)).toBeGreaterThan(0); expect(d.posicoes.every(Number.isFinite)).toBe(true); }
    expect(volume(a.gengiva.superior)).toBeGreaterThan(0);
    expect(volume(a.gengiva.inferior)).toBeGreaterThan(0);
  });
  it("é determinística: duas gerações dão o mesmo SHA-256 por arcada", async () => {
    const b = gerarArcadaSintetica();
    for (const arc of ["superior", "inferior"] as const) {
      expect(await sha256Hex(serializarStlBinario(malhaDaArcada(a, arc)))).toBe(await sha256Hex(serializarStlBinario(malhaDaArcada(b, arc))));
    }
  });
  it("imprime hashes e medidas da fixture (evidência)", async () => {
    for (const arc of ["superior", "inferior"] as const) {
      const m = malhaDaArcada(a, arc);
      const stl = serializarStlBinario(m);
      console.log(`FIXTURE ${arc}: ${m.length / 9} triângulos, ${stl.byteLength} bytes, SHA-256 ${await sha256Hex(stl)}`);
    }
    let minX = 1e9; let maxX = -1e9;
    for (const d of a.dentes) for (let i = 0; i < d.posicoes.length; i += 3) { minX = Math.min(minX, d.posicoes[i]!); maxX = Math.max(maxX, d.posicoes[i]!); }
    console.log(`largura total da fixture em x: ${(maxX - minX).toFixed(2)} (unidades da fixture)`);
    expect(maxX - minX).toBeGreaterThan(40);
  });
});

describe("ida e volta com distâncias reais (não só contagem de triângulos)", () => {
  it("STL: reabre com o leitor do produto; distância máxima é zero e o hash reexportado é idêntico", async () => {
    for (const arc of ["superior", "inferior"] as const) {
      const r = await provarIdaEVoltaStl(malhaDaArcada(a, arc));
      console.log(`STL ${arc}: ${r.triangulos} triângulos, distância máxima ${r.distanciaMaxima} mm, média ${r.distanciaMedia}, hash ${r.hashOriginal} -> ${r.hashReexportado}`);
      expect(r.vertices).toBe(r.triangulos * 3);
      expect(r.distanciaMaxima).toBe(0);
      expect(r.hashReexportado).toBe(r.hashOriginal);
    }
  });
  it("a comparação detecta deslocamento (o teste não passa por acaso)", () => {
    const m = malhaDaArcada(a, "superior");
    const alterada = Float32Array.from(m); alterada[10] = alterada[10]! + 0.5;
    expect(compararVertices(m, alterada).distanciaMaxima).toBeCloseTo(0.5, 5);
    expect(() => compararVertices(m, m.slice(0, m.length - 9))).toThrow(/diferente/);
  });
  it("GLB: um nó por dente com nome FDI-xx; nomes preservados e distância máxima zero", async () => {
    const objetos = a.dentes.map((d) => ({ nome: `FDI-${d.fdi}`, posicoes: d.posicoes }));
    const r = await provarIdaEVoltaGlb(objetos);
    console.log(`GLB: ${r.objetosEncontrados}/${r.objetosEsperados} objetos, ${r.vertices} vértices, distância máxima ${r.distanciaMaxima} mm, ${r.bytes} bytes`);
    expect(r.nomesPreservados).toBe(true);
    expect(r.objetosEncontrados).toBe(32);
    expect(r.distanciaMaxima).toBeLessThan(1e-6);
  });
});

describe("estado dos três painéis", () => {
  const add = (e: EstadoProto, painel: 0 | 1 | 2, ...fdis: number[]) => fdis.reduce((s, fdi) => reduzir(s, { tipo: "adicionar", painel, fdi }), e);

  it("clicar no dente adiciona o objeto com FDI, sem duplicar, e ignora FDI inexistente", () => {
    let e = add(estadoInicial(), 0, 11, 21, 11);
    expect(e.paineis[0].objetos).toEqual([11, 21]);
    e = reduzir(e, { tipo: "adicionar", painel: 0, fdi: 99 });
    expect(e.paineis[0].objetos).toEqual([11, 21]);
    expect(e.paineis[1].objetos).toEqual([]);
  });
  it("multi-seleção: clique simples substitui; com tecla modificadora soma e desmarca", () => {
    let e = add(estadoInicial(), 0, 11, 12, 13);
    e = reduzir(e, { tipo: "clicar", painel: 0, fdi: 11, multi: false });
    e = reduzir(e, { tipo: "clicar", painel: 0, fdi: 13, multi: true });
    expect(e.paineis[0].selecionados).toEqual([11, 13]);
    e = reduzir(e, { tipo: "clicar", painel: 0, fdi: 11, multi: true });
    expect(e.paineis[0].selecionados).toEqual([13]);
    e = reduzir(e, { tipo: "clicar", painel: 0, fdi: 41, multi: true }); // dente que não está no painel
    expect(e.paineis[0].selecionados).toEqual([13]);
  });
  it("transferir move a referência para o outro painel e não toca no que é do vizinho", () => {
    let e = add(add(estadoInicial(), 0, 11, 12, 13), 2, 31);
    e = reduzir(e, { tipo: "transferir", origem: 0, destino: 1, fdis: [11, 12], modo: "mover" });
    expect(e.paineis[0].objetos).toEqual([13]);
    expect(e.paineis[1].objetos).toEqual([11, 12]);
    expect(e.paineis[2].objetos).toEqual([31]);
    expect(e.paineis[1].selecionados).toEqual([11, 12]);
  });
  it("transferir em modo copiar mantém a origem; mesmo painel e dente ausente são ignorados", () => {
    let e = add(estadoInicial(), 0, 11);
    const antes = e;
    expect(reduzir(e, { tipo: "transferir", origem: 0, destino: 0, fdis: [11], modo: "mover" })).toBe(antes);
    expect(reduzir(e, { tipo: "transferir", origem: 0, destino: 1, fdis: [45], modo: "mover" })).toBe(antes);
    e = reduzir(e, { tipo: "transferir", origem: 0, destino: 1, fdis: [11], modo: "copiar" });
    expect(e.paineis[0].objetos).toEqual([11]);
    expect(e.paineis[1].objetos).toEqual([11]);
  });
  it("câmera e camadas são independentes por painel; vistas usam os presets", () => {
    let e = estadoInicial();
    e = reduzir(e, { tipo: "vista", painel: 0, vista: "oclusal" });
    e = reduzir(e, { tipo: "camada", painel: 1, camada: "gengiva", ligada: false });
    e = reduzir(e, { tipo: "gengivaOpacidade", painel: 2, valor: 5 });
    expect(e.paineis[0].camera).toEqual(VISTAS.oclusal);
    expect(e.paineis[1].camera).toEqual(VISTAS.frontal);
    expect(e.paineis[0].camadas.gengiva).toBe(true);
    expect(e.paineis[1].camadas.gengiva).toBe(false);
    expect(e.paineis[2].gengivaOpacidade).toBe(1);
  });
  it("sincronizar câmera só afeta painéis que também pediram sincronização", () => {
    let e = estadoInicial();
    e = reduzir(e, { tipo: "sincronizar", painel: 0, ligado: true });
    e = reduzir(e, { tipo: "sincronizar", painel: 1, ligado: true });
    e = reduzir(e, { tipo: "vista", painel: 0, vista: "lateral" });
    expect(e.paineis[1].camera).toEqual(VISTAS.lateral);
    expect(e.paineis[2].camera).toEqual(VISTAS.frontal);
    e = reduzir(e, { tipo: "camera", painel: 1, camera: { yaw: 33, pitch: 10, zoom: 9 } });
    expect(e.paineis[0].camera).toEqual({ yaw: 33, pitch: 10, zoom: 4 });
    expect(e.paineis[2].camera).toEqual(VISTAS.frontal);
  });
  it("o estado nunca guarda geometria: só números FDI", () => {
    const e = add(estadoInicial(), 0, 11, 12);
    expect(JSON.stringify(e)).not.toMatch(/Float32Array|posicoes/);
  });
  it("mexer no estado não altera a geometria fonte (SHA-256 igual antes e depois)", async () => {
    const antes = await sha256Hex(serializarStlBinario(malhaDaArcada(a, "superior")));
    let e = add(estadoInicial(), 0, 11, 12, 13, 21);
    e = reduzir(e, { tipo: "transferir", origem: 0, destino: 1, fdis: [11, 12], modo: "mover" });
    e = reduzir(e, { tipo: "remover", painel: 1, fdis: [11] });
    expect(e.paineis[1].objetos).toEqual([12]);
    expect(await sha256Hex(serializarStlBinario(malhaDaArcada(a, "superior")))).toBe(antes);
  });
});
