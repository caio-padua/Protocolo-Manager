import { describe, expect, it } from "vitest";
import { classificarNo, criarModeloPax, espelharFdi, FDI_VALIDOS, lerModeloPax, PARAMETROS_PADRAO, visivelNaParte } from "./atlasModelo";

const NOS = ["maxillary-sinus-left", "maxillary-sinus-right", "maxillary-alveolar-process-left", "maxilla-left", "maxillary-alveolar-process-right", "maxilla-right", "mandibular-condyle-left", "mandibular-condyle-right", "mandibular-alveolar-process", "mandible-body", "gingiva-lower", "gingiva-upper"];
describe("atlas 4D — modelo", () => {
  it("32 dentes FDI, 8 por quadrante, arcada certa", () => {
    expect(FDI_VALIDOS).toHaveLength(32);
    for (const f of FDI_VALIDOS) { const n = classificarNo(`tooth-${f}`)!; expect(n.tecido).toBe("dente"); expect(n.arcada).toBe(f < 30 ? "superior" : "inferior"); expect(n.fdi).toBe(f); }
  });
  it("não classifica FDI inexistente nem nome desconhecido", () => { for (const n of ["tooth-19", "tooth-09", "tooth-51", "tooth-1", "raiz"]) expect(classificarNo(n)).toBeNull(); });
  it("todos os 12 nós de tecido do atlas original são classificados", () => { for (const n of NOS) expect(classificarNo(n), n).not.toBeNull(); expect(classificarNo("gingiva-lower")!.arcada).toBe("inferior"); expect(classificarNo("mandible-body")!.tecido).toBe("osso"); expect(classificarNo("maxillary-sinus-left")!.tecido).toBe("seio"); });
  it("inversão direita/esquerda é involução e mantém posição e arcada", () => {
    for (const f of FDI_VALIDOS) { const e = espelharFdi(f)!; expect(espelharFdi(e)).toBe(f); expect(e % 10).toBe(f % 10); expect(e < 30).toBe(f < 30); expect(e).not.toBe(f); }
    expect(espelharFdi(11)).toBe(21); expect(espelharFdi(36)).toBe(46); expect(espelharFdi(99)).toBeNull();
  });
  it("filtra por arcada", () => { const s = classificarNo("tooth-11")!; expect(visivelNaParte(s, "superior")).toBe(true); expect(visivelNaParte(s, "inferior")).toBe(false); expect(visivelNaParte(s, "ambas")).toBe(true); });
  it("salvar e reabrir devolve exatamente os mesmos parâmetros", () => {
    const p = { ...PARAMETROS_PADRAO, parte: "inferior" as const, dente: 36, isolar: true, calor: 0.8, corte: { eixo: "coronal" as const, posicao: 0.25 }, opacidade: { dente: 0.7, gengiva: 0.5, osso: 0.1, seio: 1 } };
    const m = criarModeloPax(p, "teste", "x1", "2026-12-18T00:00:00Z");
    expect(lerModeloPax(JSON.stringify(m)).parametros).toEqual(p);
    expect(m.transformacoes.geometria).toBe("inalterada");
  });
  it("recusa formato, versão e JSON inválidos; saneia valores fora da faixa", () => {
    expect(() => lerModeloPax("{")).toThrow(/ilegível/); expect(() => lerModeloPax("{}")).toThrow(/não é um modelo PAX/);
    expect(() => lerModeloPax(JSON.stringify({ formato: "pax-atlas-4d", versao: 9 }))).toThrow(/não é suportada/);
    const m = criarModeloPax(PARAMETROS_PADRAO, "n", "i", "q"); (m.parametros as any).calor = 7; (m.parametros as any).dente = 19; (m.parametros as any).modo = "xyz"; (m.parametros as any).isolar = true;
    const r = lerModeloPax(JSON.stringify(m)).parametros; expect(r.calor).toBe(1); expect(r.dente).toBeNull(); expect(r.modo).toBe("pax"); expect(r.isolar).toBe(false);
  });
});
