// IDENTIFICADOR ANATÔMICO DE DENTES — decide QUAL dente é cada grupo do separador pela POSIÇÃO ao longo do arco, nunca por contagem linear a partir da linha média.
// Problema da contagem linear: se um dente falta (quebrou, foi extraído, nunca nasceu) ou dois dentes vieram unidos pelo separador, "o terceiro grupo" deixa de ser o dente 3 e todos os números depois dele se deslocam.
// Método: o arco é um gabarito de 16 posições (8 de cada lado: incisivo central, incisivo lateral, canino, 1º pré-molar, 2º pré-molar, 1º, 2º e 3º molar) com larguras médias de manual (Wheeler, tabela 1-1).
// Os grupos observados são ALINHADOS ao gabarito por programação dinâmica (cada alinhamento tem um custo; menor custo vence). O alinhamento aceita, cada um com um preço (prior = probabilidade a priori):
//   dente ausente (buraco), grupo UNIDO (cobre 2 a 4 posições), FRAGMENTO (2 ou 3 grupos formam 1 dente), grupo sobrando (supranumerário ou lixo), dente MENOR que o médio (fraturado, desgastado, conóide),
//   dente MAIOR que o médio (rotação, fusão), diastema (espaço sem dente faltando) e escala própria do paciente (coroas 12 % menores ou maiores que o manual).
// Cada decisão recebe uma MARGEM: o custo do melhor alinhamento que contradiz aquele grupo menos o custo do melhor. Margem pequena = "ambígua": o número NÃO é dado, só as candidatas.
// Lateralidade (direita/esquerda) o STL não informa: o resultado traz o FDI nas duas hipóteses de lado; nenhum FDI sai confirmado. Nada aqui chama IA, banco ou rede. Função pura.
import type { Arcada } from "../odonto/segmentacao-arcada";

export type Tipo = "incisivo central" | "incisivo lateral" | "canino" | "primeiro pré-molar" | "segundo pré-molar" | "primeiro molar" | "segundo molar" | "terceiro molar";
const TIPOS: readonly Tipo[] = ["incisivo central", "incisivo lateral", "canino", "primeiro pré-molar", "segundo pré-molar", "primeiro molar", "segundo molar", "terceiro molar"];
/** Largura mésio-distal média da coroa (mm), posições 1..8. Fonte: Wheeler's Dental Anatomy, Physiology and Occlusion, tabela 1-1 (conferida no texto do livro em 26/12/2026). */
export const LARGURA_MEDIA_MM: Record<Arcada, readonly number[]> = {
  superior: [8.5, 6.5, 7.5, 7.0, 7.0, 10.0, 9.0, 8.5],
  inferior: [5.0, 5.5, 7.0, 7.0, 7.0, 11.0, 10.5, 10.0],
};
/** Probabilidade a priori de a posição estar ausente (nunca nasceu, extraída ou perdida). PESOS DE TRABALHO: a ORDEM vem da literatura consultada (agenesia: 2º pré-molar inferior > 2º pré-molar superior > incisivo lateral superior; terceiro molar ausente é comum); os números exatos NÃO são medidas clínicas e podem ser ajustados. */
export const PROB_AUSENTE: Record<Arcada, readonly number[]> = {
  superior: [0.005, 0.025, 0.01, 0.01, 0.03, 0.05, 0.05, 0.25],
  inferior: [0.015, 0.015, 0.005, 0.01, 0.04, 0.06, 0.05, 0.25],
};

export interface GrupoEntrada { indice: number; larguraMm: number; centro: [number, number, number]; incerto?: boolean }
export interface OpcoesIdentificacao {
  /** Incluir os terceiros molares (posição 8) no gabarito. Padrão: sim (com prior alto de ausência). */
  terceirosMolares?: boolean;
  /** Informação humana: o lado de índices BAIXOS do arco é o lado direito do paciente? null/ausente = desconhecido (o STL não diz). */
  ladoBaixoEhDireito?: boolean | null;
  /** Escalas de coroa testadas (patrimônio do paciente). Padrão: 0,88 a 1,12. */
  escalas?: number[];
}

export interface PosicaoAtribuida { lado: "baixo" | "alto"; posicao: number; tipo: Tipo; fdiSeBaixoEhDireito: number; fdiSeBaixoEhEsquerdo: number; fdi: number | null; larguraEsperadaMm: number; xObservadoMm: number | null; xEsperadoMm: number | null }
export type Papel = "dente" | "unido" | "fragmento" | "sobrando";
export type Confianca = "alta" | "media" | "ambigua";
export interface Alternativa { descricao: string; custoExtra: number }
export interface Atribuicao {
  grupos: number[]; papel: Papel; larguraMm: number; larguraEsperadaMm: number; razaoLargura: number; posicoes: PosicaoAtribuida[];
  confianca: Confianca; margem: number; /** true = o número FDI foi dado; false = ambíguo, só as alternativas */ numeroDecidido: boolean; alternativas: Alternativa[]; observacao: string | null;
}
export interface Ausente { lado: "baixo" | "alto"; posicao: number; tipo: Tipo; local: "interno" | "extremo"; leitura: string }
export interface ResultadoIdentificacao {
  arcada: Arcada; escala: number; custoTotal: number; atribuicoes: Atribuicao[]; ausentes: Ausente[]; linhaMediaMm: number | null; avisos: string[]; valido: boolean;
}

interface Casa { idx: number; lado: "baixo" | "alto"; posicao: number; tipo: Tipo }
const montarGabarito = (terceiros: boolean): Casa[] => {
  const c: Casa[] = [];
  for (let p = 8; p >= 1; p--) c.push({ idx: 8 - p, lado: "baixo", posicao: p, tipo: TIPOS[p - 1]! });
  for (let p = 1; p <= 8; p++) c.push({ idx: 7 + p, lado: "alto", posicao: p, tipo: TIPOS[p - 1]! });
  return terceiros ? c : c.filter((x) => x.posicao !== 8);
};

const SIG_MENOR = 0.25, SIG_MAIOR = 0.14;
/** Custo de uma largura observada frente à esperada. Menor que o esperado é barato (fratura, desgaste, dente conóide); maior é caro (só rotação ou fusão). */
export function custoLargura(obs: number, esp: number): number {
  if (obs <= 0 || esp <= 0) return 99;
  const l = Math.log(obs / esp), s = l < 0 ? SIG_MENOR : SIG_MAIOR; return (l * l) / (2 * s * s);
}
const custoAusente = (prob: number): number => -Math.log(prob);
/** Custo de a posição ficar sem dente quando ela está nas PONTAS do arco (a parte de trás pode não ter sido escaneada). */
const custoPonta = (posicao: number, prob: number): number => (posicao >= 7 ? 0.3 : posicao === 6 ? 0.5 : posicao >= 4 ? 1.2 : custoAusente(prob) + 1.5);
const CUSTO_UNIDO_POR_DENTE_A_MAIS = 0.3, CUSTO_FRAGMENTO_POR_PEDACO_A_MAIS = 0.8, CUSTO_GRUPO_SOBRANDO = 4, CUSTO_GRUPO_MINUSCULO = 2, DIASTEMA_LIVRE_MM = 1.5, PESO_ESPACO_MM = 0.5, CUSTO_GRUPO_INCERTO = 0.5;

interface Op { g0: number; g1: number; j0: number; j1: number; tipo: "casa" | "sobra"; custo: number }
const chaveOp = (o: Op): string => `${o.tipo}:${o.g0}-${o.g1}:${o.j0}-${o.j1}`;
interface Plano { custo: number; ops: Op[]; escala: number }

function alinhar(gr: GrupoEntrada[], gap: number[], casas: Casa[], larg: readonly number[], prob: readonly number[], escala: number, proibidas: Set<string>): Plano | null {
  const n = gr.length, S = casas.length, W = casas.map((c) => larg[c.posicao - 1]! * escala), INF = 1e9;
  const pen = casas.map((c) => custoAusente(prob[c.posicao - 1]!)), ponta = casas.map((c) => custoPonta(c.posicao, prob[c.posicao - 1]!));
  const soma = (a: number, b: number, v: number[]): number => { let s = 0; for (let i = a; i < b; i++) s += v[i]!; return s; };
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(S + 1).fill(INF));
  const volta: ({ g: number; j: number; op: Op } | null)[][] = Array.from({ length: n + 1 }, () => new Array(S + 1).fill(null));
  dp[0]![0] = 0;
  const relaxa = (g: number, j: number, g2: number, j2: number, op: Op, add: number): void => {
    if (proibidas.has(chaveOp(op))) return;
    const c = dp[g]![j]! + add; if (c < dp[g2]![j2]!) { dp[g2]![j2] = c; volta[g2]![j2] = { g, j, op: { ...op, custo: add } }; }
  };
  /** custo de pular as casas j..j2-1 antes do grupo g (g = 0 = pontas: custo de ponta; senão: ausência interna + espaço medido entre os grupos vizinhos) */
  const pulo = (g: number, j: number, j2: number): number => {
    if (j2 === j) { const d = g === 0 ? 0 : gap[g - 1]!; return g === 0 ? 0 : Math.max(0, d - DIASTEMA_LIVRE_MM) * PESO_ESPACO_MM; }
    if (g === 0) return soma(j, j2, ponta);
    const d = gap[g - 1]!, esperado = soma(j, j2, W);
    return soma(j, j2, pen) + Math.max(0, d - DIASTEMA_LIVRE_MM - esperado) * PESO_ESPACO_MM;
  };
  for (let g = 0; g <= n; g++) for (let j = 0; j <= S; j++) {
    if (dp[g]![j]! >= INF) continue;
    if (g === n) continue;
    const inc = gr[g]!.incerto ? CUSTO_GRUPO_INCERTO : 0;
    // A) grupo g cobre k casas seguidas (k = 1 normal; k >= 2 grupo unido)
    for (let j2 = j; j2 < S; j2++) for (let k = 1; k <= 4 && j2 + k <= S; k++) {
      const esp = soma(j2, j2 + k, W), base = pulo(g, j, j2) + custoLargura(gr[g]!.larguraMm, esp) + (k - 1) * CUSTO_UNIDO_POR_DENTE_A_MAIS + inc;
      relaxa(g, j, g + 1, j2 + k, { g0: g, g1: g, j0: j2, j1: j2 + k - 1, tipo: "casa", custo: 0 }, base);
    }
    // B) 2 ou 3 grupos seguidos formam UM dente (separador cortou o dente em pedaços)
    for (let m = 2; m <= 3 && g + m <= n; m++) {
      let ok = true; for (let q = g; q < g + m - 1; q++) if (gap[q]! > 2.5) ok = false;
      if (!ok) continue;
      let lw = 0; for (let q = g; q < g + m; q++) lw += gr[q]!.larguraMm;
      // pedaços somados não podem passar de 120 % da largura do dente: senão um dente a mais colado ao vizinho seria "absorvido" como pedaço dele
      for (let j2 = j; j2 < S; j2++) if (lw <= 1.2 * W[j2]!) relaxa(g, j, g + m, j2 + 1, { g0: g, g1: g + m - 1, j0: j2, j1: j2, tipo: "casa", custo: 0 }, pulo(g, j, j2) + custoLargura(lw, W[j2]!) + (m - 1) * CUSTO_FRAGMENTO_POR_PEDACO_A_MAIS + inc);
    }
    // C) grupo sobrando: supranumerário (ex.: mesiodente) ou resto de separação; muito pequeno custa menos (provável lixo)
    relaxa(g, j, g + 1, j, { g0: g, g1: g, j0: -1, j1: -1, tipo: "sobra", custo: 0 }, gr[g]!.larguraMm < 3 ? CUSTO_GRUPO_MINUSCULO : CUSTO_GRUPO_SOBRANDO);
  }
  // fim: casas depois do último grupo = pontas
  let melhor = INF, jf = -1; for (let j = 0; j <= S; j++) { const c = dp[n]![j]!; if (c >= INF) continue; const t = c + soma(j, S, ponta); if (t < melhor) { melhor = t; jf = j; } }
  if (jf < 0) return null;
  const ops: Op[] = []; let g = n, j = jf;
  while (g > 0 || j > 0) { const v = volta[g]![j]; if (!v) break; ops.unshift(v.op); g = v.g; j = v.j; }
  return { custo: melhor, ops, escala };
}

const rotuloCasa = (c: Casa): string => `${c.tipo} (posição ${c.posicao} do lado ${c.lado === "baixo" ? "de índices baixos" : "de índices altos"})`;
const mediana = (v: number[]): number => { const a = [...v].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2; };

export function identificarDentes(arcada: Arcada, grupos: GrupoEntrada[], opcoes: OpcoesIdentificacao = {}): ResultadoIdentificacao {
  const ordenados = [...grupos].sort((a, b) => a.indice - b.indice), avisos: string[] = [];
  const vazio = (motivo: string): ResultadoIdentificacao => ({ arcada, escala: 1, custoTotal: 0, atribuicoes: [], ausentes: [], linhaMediaMm: null, avisos: [...avisos, motivo], valido: false });
  if (ordenados.length < 3) return vazio("Poucos grupos (menos de 3): não há sequência para alinhar ao arco.");
  if (ordenados.some((g) => !Number.isFinite(g.larguraMm) || g.larguraMm <= 0)) return vazio("Algum grupo tem largura inválida (zero, negativa ou não numérica).");
  const casas = montarGabarito(opcoes.terceirosMolares !== false), larg = LARGURA_MEDIA_MM[arcada], prob = PROB_AUSENTE[arcada];
  const escalas = opcoes.escalas ?? [0.88, 0.92, 0.96, 1, 1.04, 1.08, 1.12];
  // espaço entre grupos vizinhos (bordas): distância entre centros no plano do arco (x, y) menos as meias larguras
  const gap = ordenados.slice(1).map((g, i) => { const a = ordenados[i]!; return Math.hypot(g.centro[0] - a.centro[0], g.centro[1] - a.centro[1]) - (a.larguraMm + g.larguraMm) / 2; });
  const tentar = (proibidas: Set<string>): Plano | null => { let b: Plano | null = null; for (const e of escalas) { const p = alinhar(ordenados, gap, casas, larg, prob, e, proibidas); if (p && (!b || p.custo + 4 * Math.log(p.escala) ** 2 < b.custo + 4 * Math.log(b.escala) ** 2)) b = p; } return b; };
  const melhor = tentar(new Set());
  if (!melhor) return vazio("Nenhum alinhamento possível com o gabarito do arco.");
  const W = (c: Casa): number => larg[c.posicao - 1]! * melhor.escala;

  // posição de cada casa ao longo do arco (comprimento de arco acumulado entre centros dos grupos)
  const s: number[] = [0]; for (let i = 1; i < ordenados.length; i++) s.push(s[i - 1]! + Math.hypot(ordenados[i]!.centro[0] - ordenados[i - 1]!.centro[0], ordenados[i]!.centro[1] - ordenados[i - 1]!.centro[1]));
  const centroCasa = new Map<number, number>(); // idx da casa -> posição s do centro
  for (const o of melhor.ops) {
    if (o.tipo !== "casa") continue;
    const cs = casas.filter((c) => c.idx >= (casas[o.j0]!.idx) && c.idx <= (casas[o.j1]!.idx));
    let sc = 0, lw = 0; for (let q = o.g0; q <= o.g1; q++) { sc += s[q]! * ordenados[q]!.larguraMm; lw += ordenados[q]!.larguraMm; } sc /= lw;
    const tot = cs.reduce((a, c) => a + W(c), 0); let ini = sc - tot / 2;
    for (const c of cs) { centroCasa.set(c.idx, ini + W(c) / 2); ini += W(c); }
  }
  // linha média: entre as casas idx 7 e 8; cada casa colocada dá uma estimativa; vale a mediana
  const dist = (c: Casa): number => { const lado = casas.filter((x) => x.lado === c.lado && (c.lado === "alto" ? x.posicao < c.posicao : x.posicao < c.posicao)); return lado.reduce((a, x) => a + W(x), 0) + W(c) / 2; };
  const est: number[] = [];
  for (const [idx, pos] of centroCasa) { const c = casas.find((x) => x.idx === idx)!; est.push(c.lado === "alto" ? pos - dist(c) : pos + dist(c)); }
  const linhaMedia = est.length ? mediana(est) : null;
  const espalhamento = est.length ? mediana(est.map((e) => Math.abs(e - linhaMedia!))) : 0;
  if (espalhamento > 3) avisos.push(`A linha média estimada varia ${espalhamento.toFixed(1).replace(".", ",")} mm entre as posições: existem espaços ou dentes fora do padrão; leia os números como hipótese.`);

  const trocaLado = opcoes.ladoBaixoEhDireito;
  const quadrante = (lado: "baixo" | "alto", baixoEhDireito: boolean): number => (arcada === "superior" ? ((lado === "baixo") === baixoEhDireito ? 1 : 2) : ((lado === "baixo") === baixoEhDireito ? 4 : 3));
  const posAtrib = (c: Casa): PosicaoAtribuida => {
    const dir = quadrante(c.lado, true) * 10 + c.posicao, esq = quadrante(c.lado, false) * 10 + c.posicao;
    const pos = centroCasa.get(c.idx), xe = (c.lado === "alto" ? 1 : -1) * dist(c);
    return { lado: c.lado, posicao: c.posicao, tipo: c.tipo, fdiSeBaixoEhDireito: dir, fdiSeBaixoEhEsquerdo: esq, fdi: trocaLado === undefined || trocaLado === null ? null : trocaLado ? dir : esq, larguraEsperadaMm: Math.round(W(c) * 10) / 10, xObservadoMm: pos !== undefined && linhaMedia !== null ? Math.round((pos - linhaMedia) * 10) / 10 : null, xEsperadoMm: Math.round(xe * 10) / 10 };
  };

  // margem de cada decisão: melhor alinhamento que PROÍBE aquela decisão
  const atribuicoes: Atribuicao[] = [];
  for (const o of melhor.ops) {
    const grs = Array.from({ length: o.g1 - o.g0 + 1 }, (_, i) => ordenados[o.g0 + i]!.indice), lw = ordenados.slice(o.g0, o.g1 + 1).reduce((a, g) => a + g.larguraMm, 0);
    const alt = tentar(new Set([chaveOp(o)]));
    const margem = alt ? Math.round((alt.custo - melhor.custo) * 100) / 100 : 99;
    const alternativas: Alternativa[] = [];
    if (alt) {
      const outro = alt.ops.find((x) => x.g0 <= o.g0 && x.g1 >= o.g1) ?? alt.ops.find((x) => x.g0 <= o.g1 && x.g1 >= o.g0);
      if (outro) alternativas.push({ descricao: outro.tipo === "sobra" ? "seria um grupo sobrando (sem dente do gabarito)" : (() => { const a = casas[outro.j0]!, b = casas[outro.j1]!; return a === b ? rotuloCasa(a) : `${rotuloCasa(a)} até ${rotuloCasa(b)}`; })(), custoExtra: margem });
    }
    if (o.tipo === "sobra") {
      atribuicoes.push({ grupos: grs, papel: "sobrando", larguraMm: Math.round(lw * 10) / 10, larguraEsperadaMm: 0, razaoLargura: 0, posicoes: [], confianca: margem >= 3 ? "alta" : margem >= 1.2 ? "media" : "ambigua", margem, numeroDecidido: false, alternativas, observacao: "Grupo sem posição no gabarito: pode ser dente a mais (supranumerário), pedaço solto ou resto da separação. Não recebe número." });
      continue;
    }
    const cs = casas.slice(o.j0, o.j1 + 1), esp = cs.reduce((a, c) => a + W(c), 0), papel: Papel = o.g1 > o.g0 ? "fragmento" : cs.length > 1 ? "unido" : "dente";
    let conf: Confianca = margem >= 3 ? "alta" : margem >= 1.2 ? "media" : "ambigua";
    if (papel !== "dente" && conf === "alta") conf = "media"; // unido ou fragmento nunca chega a "alta": a ordem interna ou o corte não foram vistos
    const razao = Math.round((lw / esp) * 100) / 100;
    let obs: string | null = null;
    if (papel === "unido") obs = `Grupo largo de ${Math.round(lw * 10) / 10} mm cobre ${cs.length} posições vizinhas: contém ${cs.length} dentes que o separador não dividiu; a ordem interna segue o gabarito, não foi medida.`;
    else if (papel === "fragmento") obs = `${grs.length} grupos pequenos juntos formam um só dente (o separador cortou o dente em pedaços).`;
    else if (razao < 0.8) obs = `Dente ${Math.round((1 - razao) * 100)} % mais estreito que o esperado: pode ser fratura, desgaste, restauração, dente conóide ou posição vizinha ocupada (apinhamento).`;
    else if (razao > 1.2) obs = `Dente ${Math.round((razao - 1) * 100)} % mais largo que o esperado: pode ser rotação, fusão de dois dentes ou separação incompleta.`;
    atribuicoes.push({ grupos: grs, papel, larguraMm: Math.round(lw * 10) / 10, larguraEsperadaMm: Math.round(esp * 10) / 10, razaoLargura: razao, posicoes: cs.map(posAtrib), confianca: conf, margem, numeroDecidido: conf !== "ambigua", alternativas, observacao: obs });
  }
  for (const a of atribuicoes) if (!a.numeroDecidido) for (const p of a.posicoes) p.fdi = null;
  // ausentes: casas não cobertas
  const cobertas = new Set<number>(); for (const o of melhor.ops) if (o.tipo === "casa") for (let j = o.j0; j <= o.j1; j++) cobertas.add(j);
  const colocadas = [...cobertas]; const primeiro = Math.min(...colocadas), ultimo = Math.max(...colocadas);
  const ausentes: Ausente[] = [];
  casas.forEach((c, j) => { if (cobertas.has(j)) return; const interno = j > primeiro && j < ultimo; ausentes.push({ lado: c.lado, posicao: c.posicao, tipo: c.tipo, local: interno ? "interno" : "extremo", leitura: interno ? "Posição sem dente entre dentes presentes: dente ausente (nunca nasceu, extraído ou perdido). Os dentes seguintes mantêm o número da POSIÇÃO deles." : "Fora do trecho escaneado ou ausente: o escaneamento não mostra esta posição." }); });
  if (melhor.custo > 14) avisos.push(`Custo total do alinhamento alto (${melhor.custo.toFixed(1).replace(".", ",")}): a sequência de grupos se parece pouco com um arco típico; confira dentes decíduos retidos, transposição, implantes ou separação ruim.`);
  const amb = atribuicoes.filter((a) => !a.numeroDecidido).length; if (amb) avisos.push(`${amb} decisão(ões) ambígua(s): sem número, só as alternativas.`);
  avisos.push("Lateralidade (direita ou esquerda) não vem do STL: o FDI sai nas duas hipóteses e só é gravado quando um humano informar o lado. Nenhum FDI é confirmado.");
  return { arcada, escala: melhor.escala, custoTotal: Math.round(melhor.custo * 100) / 100, atribuicoes, ausentes, linhaMediaMm: linhaMedia === null ? null : Math.round(linhaMedia * 10) / 10, avisos, valido: true };
}
