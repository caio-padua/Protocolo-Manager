import { describe, expect, it } from "vitest";
import { STL_MAX_BYTES, inspecionarStl, validarStlParaGravacao, MENSAGEM_STL_COM_COR } from "../lib/odonto/stl-sem-cor";
import { cubo, stlAscii, stlBinario } from "./helpers/stl-sintetico";

// PX-ODONTO-08 (E1), item 1: porta única do STL. Determinístico: arquivos sintéticos de medida conhecida (cubo de 10 mm = 1000 mm³).
const ASCII_OK = (corpo = "") => Buffer.from(`solid x\n  facet normal 0 0 1\n    outer loop\n      vertex 0 0 0\n      vertex 1 0 0\n      vertex 0 1 0\n    endloop\n  endfacet\n${corpo}endsolid x\n`);
const faceTexto = (v: string[]) => `facet normal 0 0 1\nouter loop\n${v.map((x) => `vertex ${x}`).join("\n")}\nendloop\nendfacet\n`;

describe("STL: variantes legítimas são aceitas e medidas com exatidão", () => {
  it("binário e ASCII do mesmo cubo dão a mesma medida (caixa, dimensões e volume em mm)", () => {
    for (const bytes of [stlBinario(cubo()), stlAscii(cubo())]) {
      const r = inspecionarStl(bytes);
      expect(r).toMatchObject({ triangulos: 12, temCor: false, motivo: null });
      expect(r.geometria!.caixaMm).toEqual({ min: [0, 0, 0], max: [10, 10, 10] });
      expect(r.geometria!.dimensoesMm).toEqual([10, 10, 10]);
      expect(r.geometria!.volumeMm3).toBeCloseTo(1000, 6);
    }
    expect(inspecionarStl(stlBinario(cubo())).formato).toBe("binario");
    expect(inspecionarStl(stlAscii(cubo())).formato).toBe("ascii");
  });
  it("normais invertidas dão volume negativo (a orientação é medida, não presumida)", () => {
    expect(inspecionarStl(stlBinario(cubo([0, 0, 0], 10, true))).geometria!.volumeMm3).toBeCloseTo(-1000, 6);
  });
  it.each([
    ["CRLF", { eol: "\r\n" }], ["CR antigo", { eol: "\r" }], ["maiúsculas", { maiusculas: true }], ["notação científica", { cientifica: true }],
    ["BOM no início", { bom: true }], ["solid sem nome", { nome: "" }], ["nome com palavras de comando", { nome: "facet normal vertex" }],
  ])("ASCII %s", (_n, o) => { const r = inspecionarStl(stlAscii(cubo(), o)); expect(r).toMatchObject({ formato: "ascii", triangulos: 12 }); expect(r.geometria!.volumeMm3).toBeCloseTo(1000, 3); });
  it("ASCII com tabulação, normal zerada, vários solid e NUL de enchimento no fim", () => {
    const segundo = Buffer.from(ASCII_OK().toString().replace("facet normal 0 0 1", "facet normal 0 0 0").replace(/ {2,}/g, "\t"));
    expect(inspecionarStl(Buffer.concat([ASCII_OK(), segundo, Buffer.alloc(16)]))).toMatchObject({ formato: "ascii", triangulos: 2 });
  });
  it("binário cujo cabeçalho começa com a palavra solid continua binário (o tamanho exato decide)", () => {
    expect(inspecionarStl(stlBinario(cubo(), "solid exportado por programa antigo"))).toMatchObject({ formato: "binario", triangulos: 12, temCor: false });
  });
});

describe("STL: o que é recusado (nada disso pode ser gravado)", () => {
  const casos: Array<[string, Buffer, string]> = [
    ["ASCII só com solid e endsolid (zero faces)", Buffer.from("solid x\nendsolid x\n"), "sem_faces"],
    ["ASCII com 2 vértices", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1 0 0"])}endsolid x`), "estrutura"],
    ["ASCII com 4 vértices", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1 0 0", "0 1 0", "1 1 0"])}endsolid x`), "estrutura"],
    ["ASCII com coordenada faltando", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1 0", "0 1 0"])}endsolid x`), "valor_nao_finito"],
    ["ASCII com NaN", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1 nan 0", "0 1 0"])}endsolid x`), "valor_nao_finito"],
    ["ASCII com inf", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1 inf 0", "0 1 0"])}endsolid x`), "valor_nao_finito"],
    ["ASCII com número que estoura (1e999)", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1e999 0 0", "0 1 0"])}endsolid x`), "valor_nao_finito"],
    ["ASCII sem endfacet", Buffer.from("solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendsolid x"), "estrutura"],
    ["ASCII sem endsolid", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1 0 0", "0 1 0"])}`), "estrutura"],
    ["ASCII com texto solto depois do endsolid", Buffer.from(`solid x\n${faceTexto(["0 0 0", "1 0 0", "0 1 0"])}endsolid x\nlixo`), "estrutura"],
    ["texto qualquer", Buffer.from("isto nao e um stl, mesmo tendo endsolid"), "estrutura"],
    ["arquivo vazio", Buffer.alloc(0), "estrutura"],
    ["binário com zero triângulos", Buffer.concat([Buffer.alloc(80), Buffer.from([0, 0, 0, 0])]), "sem_faces"],
    ["binário que anuncia mais triângulos do que tem", (() => { const b = stlBinario(cubo()); b.writeUInt32LE(13, 80); return b; })(), "contagem_invalida"],
    ["binário que anuncia menos triângulos do que tem", (() => { const b = stlBinario(cubo()); b.writeUInt32LE(11, 80); return b; })(), "contagem_invalida"],
    ["binário com bytes sobrando no fim", Buffer.concat([stlBinario(cubo()), Buffer.from([1, 2, 3])]), "contagem_invalida"],
    ["binário truncado", stlBinario(cubo()).subarray(0, 100), "contagem_invalida"],
    ["binário com cabeçalho solid e contagem errada", (() => { const b = stlBinario(cubo(), "solid x"); b.writeUInt32LE(99, 80); return b; })(), "contagem_invalida"],
    ["binário com contagem absurda (4 bilhões)", (() => { const b = stlBinario(cubo()); b.writeUInt32LE(0xffffffff, 80); return b; })(), "contagem_invalida"],
    ["binário com NaN em um vértice", (() => { const b = stlBinario(cubo()); b.writeFloatLE(NaN, 84 + 50 * 3 + 12); return b; })(), "valor_nao_finito"],
    ["binário com infinito na normal", (() => { const b = stlBinario(cubo()); b.writeFloatLE(Infinity, 84); return b; })(), "valor_nao_finito"],
  ];
  it.each(casos)("%s", (_n, bytes, codigo) => {
    const r = inspecionarStl(bytes);
    expect(r.formato).toBe("invalido"); expect(r.codigo).toBe(codigo); expect(r.motivo).toBeTruthy();
    const v = validarStlParaGravacao(bytes); expect(v.ok).toBe(false);
    if (!v.ok) expect([400, 413]).toContain(v.status);
  });
  it("tamanho abusivo é recusado antes de qualquer leitura (413)", () => {
    const v = validarStlParaGravacao(Buffer.alloc(STL_MAX_BYTES + 1));
    expect(v).toMatchObject({ ok: false, status: 413 });
  });
  it("zero triângulos usa a mensagem 'STL sem geometria válida'", () => {
    const v = validarStlParaGravacao(Buffer.from("solid x\nendsolid x\n"));
    expect(v.ok).toBe(false); if (!v.ok) expect(v.mensagem).toMatch(/^STL sem geometria válida/);
  });
});

describe("STL: política de cor é separada da geometria e nada é alterado", () => {
  it("cor no cabeçalho e atributo diferente de zero: geometria válida, cor recusada com 422", () => {
    for (const bytes of [stlBinario(cubo(), "COLOR=255 0 0 255"), stlBinario(cubo(), "x", 0x8421)]) {
      const r = inspecionarStl(bytes);
      expect(r).toMatchObject({ formato: "binario", temCor: true }); expect(r.geometria!.volumeMm3).toBeCloseTo(1000, 6);
      expect(validarStlParaGravacao(bytes)).toMatchObject({ ok: false, status: 422, mensagem: MENSAGEM_STL_COM_COR });
    }
  });
  it("geometria inválida vem antes da cor (mensagem de geometria, não de cor)", () => {
    const b = stlBinario(cubo(), "COLOR=1"); b.writeUInt32LE(99, 80);
    expect(validarStlParaGravacao(b)).toMatchObject({ ok: false, status: 400 });
  });
  it("o original não é alterado pela leitura (mesmos bytes, mesmo hash)", () => {
    const bytes = stlBinario(cubo()); const copia = Buffer.from(bytes);
    inspecionarStl(bytes); validarStlParaGravacao(bytes);
    expect(bytes.equals(copia)).toBe(true);
  });
});
