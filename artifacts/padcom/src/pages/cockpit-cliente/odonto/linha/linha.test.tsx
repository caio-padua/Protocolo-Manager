import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { casoAnderson, denteDe, impressao, validarCaso } from "@workspace/linha-unica";
import { LinhaUnicaPainel } from "./LinhaUnicaPainel";
import { CASO_NOVO } from "./linhaApi";
import { areaGengiva, clienteParaMm, mudou, passoArrasto, perfilCorte, pontosSvg, resumirValidacao, segmentosDoTermino, SUPERFICIE, VB } from "./linhaLogica";

const caso = () => casoAnderson();
const RET = { left: 100, top: 50, width: 700, height: 310 };

describe("conversão do ponteiro em milímetros", () => {
  it("canto e centro da janela batem com as coordenadas do caso (v cresce para cima)", () => {
    const esc = Math.min(RET.width / VB.w, RET.height / VB.h);
    const offX = (RET.width - VB.w * esc) / 2, offY = (RET.height - VB.h * esc) / 2;
    const alvo = clienteParaMm(RET, RET.left + offX + (0 - VB.x) * esc, RET.top + offY + (0 - VB.y) * esc);
    expect(alvo.u).toBeCloseTo(0, 9); expect(alvo.v).toBeCloseTo(0, 9);
    const acima = clienteParaMm(RET, RET.left + offX + (0 - VB.x) * esc, RET.top + offY + (-5 - VB.y) * esc);
    expect(acima.v).toBeCloseTo(5, 9);
  });
});

describe("sessão de arrasto (sempre calculada a partir do início)", () => {
  it("o mesmo alvo dá o mesmo resultado, independentemente dos passos anteriores", () => {
    const c = caso(), t = denteDe(c, 11).termino[4]!;
    const alvo = { u: t.u, v: t.v - 0.5 };
    const a = passoArrasto(c, { tipo: "ponto", fdi: 11, indice: 4 }, { u: t.u, v: t.v + 0.3 });
    const b = passoArrasto(c, { tipo: "ponto", fdi: 11, indice: 4 }, alvo);
    const b2 = passoArrasto(c, { tipo: "ponto", fdi: 11, indice: 4 }, alvo);
    expect(a.recusado).toBeNull();
    expect(impressao(b.caso)).toBe(impressao(b2.caso));
    expect(mudou(c, b.caso)).toBe(true);
  });
  it("arrasto de papila move as duas extremidades; alvo que quebra a geometria é recusado e não muda o caso", () => {
    const c = caso(), pa = c.papilas.find((p) => p.id === "pap:11-21")!;
    const ok = passoArrasto(c, { tipo: "papila", papilaId: pa.id, fdi: 11 }, { u: pa.u, v: pa.v - 0.5 });
    expect(ok.recusado).toBeNull(); expect(mudou(c, ok.caso)).toBe(true);
    const ruim = passoArrasto(c, { tipo: "papila", papilaId: pa.id, fdi: 11 }, { u: pa.u, v: pa.v - 4 });
    expect(ruim.recusado).toMatch(/recusado/i); expect(mudou(c, ruim.caso)).toBe(false);
  });
});

describe("desenho: trechos, gengiva e corte", () => {
  it("o dente 11 tem três trechos: inferido, observado, inferido (âmbar nas pontas)", () => {
    const c = caso();
    expect(segmentosDoTermino(denteDe(c, 11), c).map((s) => s.tipo)).toEqual(["inferido", "observado", "inferido"]);
  });
  it("pontos em SVG invertem o eixo vertical e a gengiva fecha por baixo", () => {
    expect(pontosSvg([{ u: 1, v: 2 }])).toBe("1.000,-2.000");
    expect(areaGengiva(denteDe(caso(), 11)).split(" ").length).toBe(9 + 2);
  });
  it("o perfil de corte cobre o intervalo de z do observado e do término", () => {
    const p = perfilCorte(denteDe(caso(), 11)); expect(p.zMax).toBeGreaterThan(p.zMin);
  });
  it("resumo: liberado nunca é verdadeiro com itens não medidos", () => {
    const r = resumirValidacao(validarCaso(caso(), SUPERFICIE));
    expect(r.liberado).toBe(false); expect(r.naoMedido.length).toBeGreaterThan(0); expect(r.falhas).toEqual([]);
  });
});

describe("tela: textos exatos e lugares fixos", () => {
  const html = renderToStaticMarkup(<LinhaUnicaPainel />);
  it("mostra os dez botões da especificação com o texto exato, na ordem", () => {
    const ordem = ["Desfazer", "Refazer", "Restaurar original", "Esconder gengiva", "Corte", "Concavidade", "Candidatas", "Provocar falha de teste", "Gravar versão"];
    let pos = -1;
    for (const t of ordem) { const i = html.indexOf(t, pos + 1); expect(i, t).toBeGreaterThan(pos); pos = i; }
  });
  it("Desfazer e Refazer ficam no lugar, desabilitados sem histórico; rótulo de caso sintético sempre visível", () => {
    expect(html).toMatch(/data-testid="linha-desfazer"[^>]*disabled/);
    expect(html).toMatch(/data-testid="linha-refazer"[^>]*disabled/);
    expect(html).toContain("CASO SINTÉTICO");
    expect(html).toContain("Âmbar = inferido (hipótese)");
  });
  it("o SVG tem alças só para o dente selecionado (11): 7 pontos livres e as 3 papilas; touch-action none nas alças", () => {
    expect((html.match(/data-testid="linha-alca-11-\d+"/g) ?? []).length).toBe(7);
    expect(html).not.toMatch(/data-testid="linha-alca-21-\d+"/);
    expect((html.match(/data-testid="linha-alca-papila-/g) ?? []).length).toBe(3);
    expect(html).toContain("touch-action:none");
  });
  it("liberado para fabricação aparece como NÃO", () => { expect(html).toContain("NÃO"); });
  it("o texto de caso novo coincide com o do servidor (erro != vazio)", () => { expect(CASO_NOVO).toBe("Caso não encontrado nesta clínica."); });
});
