import { describe, expect, test } from "bun:test";
import { camadaHumana, resolver, revisaoId, somarVistas, type DepoG, type Evento, type Regra, type VotoC } from "./decisoes";

const REGRA: Regra = { versao: "r1", fracaoForte: 0.6, fracaoCervical: 0.75, votosMinCervical: 3, vistasMin: 2, pertoMm: 0.5 };
const STL = "a".repeat(64);
const gengiva: VotoC = { gengiva: 9, dente: 1, cervical: 0, vistasDeFrente: 3 };
const dente: VotoC = { gengiva: 0, dente: 9, cervical: 1, vistasDeFrente: 3 };
const g = (rotulo: number, dist = 3, confiante = true, fdiVizinho?: number): DepoG => ({ rotulo, confiante, distFronteiraMm: dist, fdiVizinho });
const ev = (id: number, tipo: Evento["tipo"], triangulos: number[], rotulo = 21, stl = STL): Evento => ({ id, papel: "dentista", tipo, triangulos, rotulo, stlSha256: stl });
const vazio = [undefined, undefined, undefined, undefined, undefined, undefined, undefined];

describe("resolver(H, C, G, L): as 7 linhas e a origem de cada decisao", () => {
  const h = camadaHumana([ev(1, "confirmar", [0])], STL, 7);
  const c = [gengiva, dente, gengiva, gengiva, undefined, undefined, undefined];
  const geo = [g(1), g(21), g(21, 0.3), g(21, 4), g(11), undefined, undefined];
  const legado = [undefined, undefined, undefined, undefined, undefined, 12, undefined];
  const d = resolver(h, c, geo, legado, REGRA);
  test("1 humano travado manda (e marca quando contraria as duas testemunhas)", () => { expect(d[0]).toEqual({ rotulo: 21, origem: "HUMANO", contraAsDuas: true }); });
  test("2 coloracao forte + geometria concordam = ACORDO, e o numero do dente vem da geometria", () => { expect(d[1]).toEqual({ rotulo: 21, origem: "ACORDO" }); });
  test("3 discordam PERTO da fronteira = tecido da coloracao", () => { expect(d[2]).toEqual({ rotulo: 1, origem: "COLORACAO" }); });
  test("4 discordam LONGE da fronteira = INCERTO", () => { expect(d[3]).toEqual({ rotulo: 0, origem: "INCERTO" }); });
  test("5 sem coloracao, geometria confiante = GEOMETRIA", () => { expect(d[4]).toEqual({ rotulo: 11, origem: "GEOMETRIA" }); });
  test("6 so o legado respondeu = LEGADO (nunca promovido a humano)", () => { expect(d[5]).toEqual({ rotulo: 12, origem: "LEGADO" }); });
  test("7 resto = INCERTO", () => { expect(d[6]).toEqual({ rotulo: 0, origem: "INCERTO" }); });
  test("toda decisao tem origem", () => { expect(d.every((x) => x.origem.length > 0)).toBe(true); });
  test("coloracao diz 'dente' onde a geometria via gengiva: o numero vem do vizinho; sem vizinho vira pergunta", () => {
    expect(resolver([null], [dente], [g(1, 0.2, true, 11)], [undefined], REGRA)[0]).toEqual({ rotulo: 11, origem: "COLORACAO" });
    expect(resolver([null], [dente], [g(1, 0.2, true)], [undefined], REGRA)[0]).toEqual({ rotulo: 0, origem: "INCERTO" });
  });
  test("coloracao forte SEM geometria nao vira INCERTO a toa: gengiva decide; dente precisa do numero do vizinho", () => {
    expect(resolver([null], [gengiva], [undefined], [undefined], REGRA)[0]).toEqual({ rotulo: 1, origem: "COLORACAO" });
    expect(resolver([null], [dente], [g(0, 9, false, 23)], [undefined], REGRA)[0]).toEqual({ rotulo: 23, origem: "COLORACAO" });
    expect(resolver([null], [dente], [undefined], [undefined], REGRA)[0]).toEqual({ rotulo: 0, origem: "INCERTO" });
  });
  test("uma vista so nao e coloracao forte (precisa de 2 de frente)", () => { expect(resolver([null], [{ ...gengiva, vistasDeFrente: 1 }], [g(21)], [undefined], REGRA)[0].origem).toBe("GEOMETRIA"); });
});

describe("garantias", () => {
  test("nova coloracao nunca altera triangulo travado", () => {
    const h = camadaHumana([ev(1, "confirmar", [0, 1, 2])], STL, 3);
    const antes = resolver(h, [dente, dente, dente], [g(21), g(21), g(21)], [], REGRA);
    const depois = resolver(h, [gengiva, gengiva, gengiva], [g(1), g(1), g(1)], [], REGRA);
    expect(depois.map((x) => [x.rotulo, x.origem])).toEqual(antes.map((x) => [x.rotulo, x.origem]));
  });
  test("recarregar nao perde marcacao: a camada H e relida do caderno", () => { const caderno = [ev(1, "confirmar", [4], 11)]; const copia = JSON.parse(JSON.stringify(caderno)) as Evento[]; expect(camadaHumana(copia, STL, 6)).toEqual(camadaHumana(caderno, STL, 6)); expect(camadaHumana(copia, STL, 6)[4]).toBe(11); });
  test("destravar devolve a decisao as testemunhas; o evento antigo continua no caderno", () => {
    const caderno = [ev(1, "confirmar", [0], 1), ev(2, "destravar", [0])]; const h = camadaHumana(caderno, STL, 1);
    expect(h[0]).toBeNull(); expect(resolver(h, [dente], [g(21)], [], REGRA)[0].origem).toBe("ACORDO"); expect(caderno.length).toBe(2);
  });
  test("STL diferente nao herda marcacao", () => { expect(camadaHumana([ev(1, "confirmar", [0])], "b".repeat(64), 1)[0]).toBeNull(); });
  test("ordem das vistas nao muda os votos", () => { const v1 = [gengiva, dente], v2 = [dente, dente], v3 = [gengiva, gengiva]; expect(somarVistas([v1, v2, v3], 2)).toEqual(somarVistas([v3, v1, v2], 2)); });
  test("mesma entrada -> mesma revisao; qualquer mudanca -> outra revisao", () => {
    const caderno = [ev(1, "confirmar", [0])]; const votos = [gengiva];
    const a = revisaoId(STL, caderno, votos, "geo-1", REGRA);
    expect(revisaoId(STL, [...caderno], [...votos], "geo-1", { ...REGRA })).toBe(a);
    expect(revisaoId(STL, [...caderno, ev(2, "destravar", [0])], votos, "geo-1", REGRA)).not.toBe(a);
    expect(revisaoId(STL, caderno, votos, "geo-2", REGRA)).not.toBe(a);
    expect(revisaoId(STL, caderno, votos, "geo-1", { ...REGRA, pertoMm: 0.4 })).not.toBe(a);
    expect(revisaoId("c".repeat(64), caderno, votos, "geo-1", REGRA)).not.toBe(a);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
  test("resposta humana encolhe a area incerta e nunca a aumenta (o laco converge)", () => {
    const c = [gengiva, gengiva, undefined]; const geo = [g(21, 4), g(21, 4), undefined];
    const incertos = (cad: Evento[]): number => resolver(camadaHumana(cad, STL, 3), c, geo, vazio, REGRA).filter((x) => x.origem === "INCERTO").length;
    expect(incertos([])).toBe(3); expect(incertos([ev(1, "confirmar", [0], 1)])).toBe(2); expect(incertos([ev(1, "confirmar", [0], 1), ev(2, "confirmar", [1, 2], 1)])).toBe(0);
  });
});
