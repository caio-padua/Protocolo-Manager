// Testes do identificador anatômico. Dados SINTÉTICOS só aqui, como teste de unidade isolado (regra do Dr. Caio): a prova com o STL real do cliente 1924 está em etapa3-arcada-real/identificar-arcadas-reais.ts.
import { describe, expect, it } from "vitest";
import { LARGURA_MEDIA_MM, identificarDentes, type GrupoEntrada } from "../lib/odonto-ia/identificador-anatomico";

type Slot = { lado: "baixo" | "alto"; p: number };
const TODAS: Slot[] = [...[8, 7, 6, 5, 4, 3, 2, 1].map((p) => ({ lado: "baixo" as const, p })), ...[1, 2, 3, 4, 5, 6, 7, 8].map((p) => ({ lado: "alto" as const, p }))];
const chave = (s: Slot) => `${s.lado}${s.p}`;
interface Cfg { arcada?: "superior" | "inferior"; tirar?: string[]; largura?: Record<string, number>; espacoMantido?: boolean; fundir?: string[][]; cortar?: Record<string, number[]>; extra?: { depois: string; largura: number }[] }
/** Monta grupos em arco (raio 25 mm). O índice 1.. segue a ordem do arco, como o separador faz. */
function arco(c: Cfg = {}): { grupos: GrupoEntrada[]; rotulo: Map<number, string[]> } {
  const arcada = c.arcada ?? "superior", W = (s: Slot) => c.largura?.[chave(s)] ?? LARGURA_MEDIA_MM[arcada][s.p - 1]!;
  type It = { w: number; rot: string[]; gapAntes: number };
  const itens: It[] = []; let pendente = 0.3; const fundidos = new Set((c.fundir ?? []).flat());
  const pulaFundido = new Set<string>();
  for (const s of TODAS) {
    const k = chave(s);
    if (c.tirar?.includes(k)) { if (c.espacoMantido) pendente += W(s); continue; }
    if (fundidos.has(k)) {
      const grupo = c.fundir!.find((g) => g.includes(k))!; if (pulaFundido.has(grupo[0]!)) continue; pulaFundido.add(grupo[0]!);
      const slots = grupo.map((g) => TODAS.find((x) => chave(x) === g)!); itens.push({ w: slots.reduce((a, x) => a + W(x), 0), rot: grupo, gapAntes: pendente }); pendente = 0.3; continue;
    }
    if (c.cortar?.[k]) { c.cortar[k]!.forEach((w, i) => { itens.push({ w, rot: [k], gapAntes: i === 0 ? pendente : 0.4 }); }); pendente = 0.3; }
    else { itens.push({ w: W(s), rot: [k], gapAntes: pendente }); pendente = 0.3; }
    for (const e of c.extra ?? []) if (e.depois === k) { itens.push({ w: e.largura, rot: ["extra"], gapAntes: 0.2 }); }
  }
  const R = 25; let sPos = 0; const grupos: GrupoEntrada[] = []; const rotulo = new Map<number, string[]>();
  itens.forEach((it, i) => {
    sPos += it.gapAntes + it.w / 2; const ang = sPos / R;
    grupos.push({ indice: i + 1, larguraMm: it.w, centro: [R * Math.cos(ang), R * Math.sin(ang), 0] }); rotulo.set(i + 1, it.rot); sPos += it.w / 2;
  });
  return { grupos, rotulo };
}
const lerPos = (r: ReturnType<typeof identificarDentes>, indice: number) => r.atribuicoes.find((a) => a.grupos.includes(indice))!;
const nome = (a: { posicoes: { lado: string; posicao: number }[] }) => a.posicoes.map((p) => `${p.lado}${p.posicao}`);

describe("identificador anatômico — arco completo", () => {
  it("DETERMINÍSTICO: arco superior completo de 16 dentes: cada grupo recebe a própria posição, todas decididas", () => {
    const { grupos, rotulo } = arco(); const r = identificarDentes("superior", grupos);
    expect(r.valido).toBe(true); expect(r.atribuicoes).toHaveLength(16); expect(r.ausentes).toHaveLength(0);
    for (const g of grupos) { const a = lerPos(r, g.indice); expect(nome(a)).toEqual(rotulo.get(g.indice)); expect(a.numeroDecidido).toBe(true); expect(a.papel).toBe("dente"); }
  });
  it("DETERMINÍSTICO: arco inferior completo também alinha (larguras do inferior)", () => {
    const { grupos, rotulo } = arco({ arcada: "inferior" }); const r = identificarDentes("inferior", grupos);
    for (const g of grupos) expect(nome(lerPos(r, g.indice))).toEqual(rotulo.get(g.indice));
  });
  it("DETERMINÍSTICO: linha média estimada fica entre os dois incisivos centrais (x observado dos centrais com sinais opostos)", () => {
    const { grupos } = arco(); const r = identificarDentes("superior", grupos);
    const b1 = r.atribuicoes.flatMap((a) => a.posicoes).find((p) => p.lado === "baixo" && p.posicao === 1)!, a1 = r.atribuicoes.flatMap((a) => a.posicoes).find((p) => p.lado === "alto" && p.posicao === 1)!;
    expect(b1.xObservadoMm!).toBeLessThan(0); expect(a1.xObservadoMm!).toBeGreaterThan(0);
  });
});

describe("identificador anatômico — contagem por POSIÇÃO, não linear", () => {
  it("DETERMINÍSTICO: 1º pré-molar ausente com espaço mantido: o grupo seguinte é o canino, não o 1º pré-molar (a contagem linear erraria)", () => {
    const { grupos, rotulo } = arco({ tirar: ["baixo4"], espacoMantido: true }); const r = identificarDentes("superior", grupos);
    for (const g of grupos) expect(nome(lerPos(r, g.indice))).toEqual(rotulo.get(g.indice));
    expect(r.ausentes.find((x) => x.lado === "baixo" && x.posicao === 4)?.local).toBe("interno");
  });
  it("DETERMINÍSTICO: 2º pré-molar inferior ausente (a falta mais comum na literatura) com espaço fechado: nunca sai número ERRADO com confiança", () => {
    const { grupos, rotulo } = arco({ arcada: "inferior", tirar: ["alto5"] }); const r = identificarDentes("inferior", grupos);
    for (const g of grupos) { const a = lerPos(r, g.indice); if (a.numeroDecidido) expect(nome(a)).toEqual(rotulo.get(g.indice)); }
  });
  it("DETERMINÍSTICO: incisivo lateral superior ausente com espaço mantido: ausência interna na posição 2 e vizinhos mantêm o número", () => {
    const { grupos, rotulo } = arco({ tirar: ["alto2"], espacoMantido: true }); const r = identificarDentes("superior", grupos);
    for (const g of grupos) expect(nome(lerPos(r, g.indice))).toEqual(rotulo.get(g.indice));
    expect(r.ausentes.some((x) => x.lado === "alto" && x.posicao === 2 && x.local === "interno")).toBe(true);
  });
  it("DETERMINÍSTICO: terceiros e segundos molares fora do escaneamento: pontas ausentes, dentes da frente mantêm a posição", () => {
    const { grupos, rotulo } = arco({ tirar: ["baixo8", "baixo7", "alto7", "alto8"] }); const r = identificarDentes("superior", grupos);
    for (const g of grupos) expect(nome(lerPos(r, g.indice))).toEqual(rotulo.get(g.indice));
    expect(r.ausentes.filter((x) => x.local === "extremo").length).toBeGreaterThanOrEqual(4);
  });
  it("DETERMINÍSTICO: só os 6 dentes da frente (canino a canino): posições 3-2-1 | 1-2-3", () => {
    const { grupos, rotulo } = arco({ tirar: ["baixo8", "baixo7", "baixo6", "baixo5", "baixo4", "alto4", "alto5", "alto6", "alto7", "alto8"] }); const r = identificarDentes("superior", grupos);
    for (const g of grupos) { const a = lerPos(r, g.indice); if (a.numeroDecidido) expect(nome(a)).toEqual(rotulo.get(g.indice)); }
    expect(r.atribuicoes.filter((a) => a.numeroDecidido).length).toBeGreaterThanOrEqual(4);
  });
});

describe("identificador anatômico — variações anatômicas e do separador", () => {
  it("DETERMINÍSTICO: dente QUEBRADO (11 com 4,8 mm no lugar de 8,5 mm) continua sendo o incisivo central pela posição, com aviso de estreito", () => {
    const { grupos } = arco({ largura: { alto1: 4.8 } }); const r = identificarDentes("superior", grupos);
    const a = lerPos(r, grupos.find((_, i) => i === 8)!.indice); expect(nome(a)).toEqual(["alto1"]); expect(a.observacao).toMatch(/mais estreito/); expect(a.razaoLargura).toBeLessThan(0.7);
  });
  it("DETERMINÍSTICO: dois incisivos unidos pelo separador viram UM grupo que cobre 2 posições (papel unido, nunca confiança alta)", () => {
    const { grupos } = arco({ fundir: [["baixo1", "alto1"]] }); const r = identificarDentes("superior", grupos);
    const a = r.atribuicoes.find((x) => x.papel === "unido")!; expect(a).toBeDefined(); expect(nome(a).sort()).toEqual(["alto1", "baixo1"]); expect(a.confianca).not.toBe("alta"); expect(a.observacao).toMatch(/não dividiu/);
  });
  it("DETERMINÍSTICO: 3 incisivos unidos (lateral, central, central) cobrem 3 posições", () => {
    const { grupos } = arco({ fundir: [["baixo2", "baixo1", "alto1"]] }); const r = identificarDentes("superior", grupos);
    const a = r.atribuicoes.find((x) => x.papel === "unido")!; expect(a.posicoes).toHaveLength(3);
  });
  it("DETERMINÍSTICO: canino cortado em dois pedaços (3,6 + 3,9 mm) volta a ser UM dente (fragmento)", () => {
    const { grupos } = arco({ cortar: { alto3: [3.6, 3.9] } }); const r = identificarDentes("superior", grupos);
    const a = r.atribuicoes.find((x) => x.papel === "fragmento")!; expect(a).toBeDefined(); expect(nome(a)).toEqual(["alto3"]); expect(a.grupos).toHaveLength(2);
  });
  it("DETERMINÍSTICO: dente a mais (mesiodente de 3,2 mm entre os centrais) sobra sem número e NÃO desloca os demais", () => {
    const { grupos, rotulo } = arco({ extra: [{ depois: "baixo1", largura: 3.2 }] }); const r = identificarDentes("superior", grupos);
    const sobra = r.atribuicoes.filter((a) => a.papel === "sobrando"); expect(sobra).toHaveLength(1); expect(sobra[0]!.numeroDecidido).toBe(false);
    for (const g of grupos) { if (rotulo.get(g.indice)![0] === "extra") continue; expect(nome(lerPos(r, g.indice))).toEqual(rotulo.get(g.indice)); }
  });
  it("DETERMINÍSTICO: paciente com coroas 8 % menores que o manual: a escala própria absorve e todas as posições seguem corretas", () => {
    const L = LARGURA_MEDIA_MM.superior; const largura: Record<string, number> = {}; for (const s of TODAS) largura[chave(s)] = L[s.p - 1]! * 0.92;
    const { grupos, rotulo } = arco({ largura }); const r = identificarDentes("superior", grupos);
    for (const g of grupos) expect(nome(lerPos(r, g.indice))).toEqual(rotulo.get(g.indice)); expect(r.escala).toBeLessThan(1);
  });
  it("DETERMINÍSTICO: diastema (espaço de 2,5 mm entre os centrais, sem dente faltando) não inventa dente ausente", () => {
    const { grupos } = arco(); const g2 = grupos.map((g) => ({ ...g })); // empurra o lado alto 2,5 mm ao longo do arco
    const R = 25; for (const g of g2.slice(8)) { const ang = Math.atan2(g.centro[1], g.centro[0]) + 2.5 / R; g.centro = [R * Math.cos(ang), R * Math.sin(ang), 0]; }
    const r = identificarDentes("superior", g2); expect(r.ausentes).toHaveLength(0);
  });
});

describe("identificador anatômico — lateralidade e honestidade", () => {
  it("DETERMINÍSTICO: sem informação humana de lado, fdi = null e as duas hipóteses de FDI aparecem (superior: 11/21 ou 21/11)", () => {
    const { grupos } = arco(); const r = identificarDentes("superior", grupos);
    const p = r.atribuicoes.flatMap((a) => a.posicoes).find((x) => x.lado === "baixo" && x.posicao === 1)!;
    expect(p.fdi).toBeNull(); expect([p.fdiSeBaixoEhDireito, p.fdiSeBaixoEhEsquerdo].sort()).toEqual([11, 21]);
  });
  it("DETERMINÍSTICO: com o lado informado por humano o FDI sai preenchido; inferior usa quadrantes 4 e 3", () => {
    const sup = identificarDentes("superior", arco().grupos, { ladoBaixoEhDireito: true }).atribuicoes.flatMap((a) => a.posicoes).find((x) => x.lado === "baixo" && x.posicao === 3)!;
    expect(sup.fdi).toBe(13);
    const inf = identificarDentes("inferior", arco({ arcada: "inferior" }).grupos, { ladoBaixoEhDireito: true }).atribuicoes.flatMap((a) => a.posicoes).find((x) => x.lado === "baixo" && x.posicao === 1)!;
    expect(inf.fdi).toBe(41);
  });
  it("DETERMINÍSTICO: ambiguidade vira 'ambigua' e zera o FDI: nenhuma posição ambígua carrega número", () => {
    const { grupos } = arco({ arcada: "inferior", tirar: ["alto5", "baixo5"] }); const r = identificarDentes("inferior", grupos, { ladoBaixoEhDireito: true });
    for (const a of r.atribuicoes) if (!a.numeroDecidido) for (const p of a.posicoes) expect(p.fdi).toBeNull();
  });
  it("DETERMINÍSTICO: menos de 3 grupos ou largura inválida = válido:false com motivo (nunca chuta)", () => {
    expect(identificarDentes("superior", [{ indice: 1, larguraMm: 8, centro: [0, 0, 0] }]).valido).toBe(false);
    const g = arco().grupos; g[3] = { ...g[3]!, larguraMm: 0 }; const r = identificarDentes("superior", g); expect(r.valido).toBe(false); expect(r.avisos.join(" ")).toMatch(/largura inválida/);
  });
  it("DETERMINÍSTICO: resultado é puro e repetível (mesma entrada, mesma saída)", () => {
    const e = arco({ tirar: ["baixo4"] }).grupos; expect(identificarDentes("superior", e)).toEqual(identificarDentes("superior", e));
  });
  it("SEMÂNTICO: o texto de cada ausência e de cada alerta fala em dente ausente, posição e lateralidade, sem afirmar diagnóstico", () => {
    const { grupos } = arco({ tirar: ["baixo4"], espacoMantido: true }); const r = identificarDentes("superior", grupos);
    const t = [...r.ausentes.map((x) => x.leitura), ...r.avisos].join(" ");
    expect(t).toMatch(/dente ausente/); expect(t).toMatch(/Lateralidade/); expect(t).not.toMatch(/diagnóstico de|paciente tem|doença/i);
  });
});
