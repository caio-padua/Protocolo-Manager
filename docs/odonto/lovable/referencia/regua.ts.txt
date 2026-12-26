// PAXODONTO · REFERENCIA DA REGUA (Prova de Encaixe)
// Autor: Lovable (DRESTEVES), 25/12/2026. Codigo de REFERENCIA: provado so em formas matematicas.
// Nenhum limite aqui e tolerancia clinica: todo numero de aprovacao entra por parametro (Configuracao, por empresa).
export type Vec3 = readonly [number, number, number];
export type Status = "ENCAIXA" | "AJUSTA" | "NAO_ENCAIXA" | "NAO_MEDIDO";

export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec3): Vec3 => { const n = norm(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const graus = (rad: number): number => (rad * 180) / Math.PI;

/** Quantil ponderado por area (q = 0 devolve o minimo). */
function quantil(valores: number[], pesos: number[], q: number): number {
  const ordem = valores.map((v, i) => i).sort((a, b) => valores[a] - valores[b]);
  const total = pesos.reduce((s, p) => s + p, 0);
  let acumulado = 0;
  for (const i of ordem) { acumulado += pesos[i]; if (acumulado >= q * total && acumulado > 0) return valores[i]; }
  return valores[ordem[ordem.length - 1]];
}

// ───────────────────────── FOLGA ─────────────────────────
export interface FaixaFolga { minMm: number; maxMm: number; areaForaToleradaPct: number }
export interface LaudoFolga {
  status: Status; motivo: string; incertezaMm: number;
  minMm: number; p5Mm: number; p50Mm: number; p95Mm: number; maxMm: number;
  areaInterferenciaMm2: number; areaSemCimentoMm2: number; areaApertadaMm2: number; areaSobrandoMm2: number; areaNaFaixaPct: number;
}
/**
 * distanciasMm: distancia ASSINADA de cada amostra da face interna ate o dente, na direcao mais curta
 * (positiva = ha espaco; negativa = a peca entra no dente). areasMm2: area que cada amostra representa.
 * incertezaMm: miopia da regua (aresta local da malha e passo da grade). Conta AREA, nao amostras.
 */
export function medirFolga(distanciasMm: number[], areasMm2: number[], faixa: FaixaFolga, incertezaMm: number): LaudoFolga {
  const total = areasMm2.reduce((s, a) => s + a, 0);
  const base = {
    incertezaMm, minMm: quantil(distanciasMm, areasMm2, 0), p5Mm: quantil(distanciasMm, areasMm2, 0.05),
    p50Mm: quantil(distanciasMm, areasMm2, 0.5), p95Mm: quantil(distanciasMm, areasMm2, 0.95), maxMm: Math.max(...distanciasMm),
  };
  let interferencia = 0, semCimento = 0, apertada = 0, sobrando = 0;
  distanciasMm.forEach((d, i) => {
    const a = areasMm2[i];
    if (d < -incertezaMm) interferencia += a;            // certamente dentro do dente
    else if (d <= incertezaMm) semCimento += a;          // indistinguivel de encostado: nao ha cimento
    else if (d < faixa.minMm) apertada += a;
    else if (d > faixa.maxMm) sobrando += a;
  });
  const areas = { areaInterferenciaMm2: interferencia, areaSemCimentoMm2: semCimento, areaApertadaMm2: apertada, areaSobrandoMm2: sobrando,
    areaNaFaixaPct: total > 0 ? (100 * (total - interferencia - semCimento - apertada - sobrando)) / total : 0 };
  if (total <= 0 || distanciasMm.length === 0) return { status: "NAO_MEDIDO", motivo: "sem_amostras", ...base, ...areas };
  if (incertezaMm >= (faixa.maxMm - faixa.minMm) / 2) return { status: "NAO_MEDIDO", motivo: "regua_mais_grossa_que_a_faixa", ...base, ...areas };
  const tolerada = (faixa.areaForaToleradaPct / 100) * total;
  if (interferencia > tolerada) return { status: "NAO_ENCAIXA", motivo: "interferencia", ...base, ...areas };
  if (semCimento > tolerada) return { status: "NAO_ENCAIXA", motivo: "sem_espaco_de_cimento", ...base, ...areas };
  if (apertada > tolerada) return { status: "AJUSTA", motivo: "folga_apertada", ...base, ...areas };
  if (sobrando > tolerada) return { status: "AJUSTA", motivo: "folga_sobrando", ...base, ...areas };
  return { status: "ENCAIXA", motivo: "folga_na_faixa", ...base, ...areas };
}

// ───────────────────────── ENTRADA (o ceu de entrada) ─────────────────────────
export interface LaudoEntrada {
  status: Status; motivo: string; eixo: Vec3; folgaAngularGraus: number; aberturaConeGraus: number;
  areaRetentivaMm2: number; areaRetentivaPct: number;
}
export interface ParamEntrada { coneMinGraus: number; areaRetentivaToleradaPct: number; amostras?: number }
function fibonacci(n: number): Vec3[] {
  const out: Vec3[] = []; const phi = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) { const z = 1 - (2 * (i + 0.5)) / n; const r = Math.sqrt(1 - z * z); out.push([r * Math.cos(phi * i), r * Math.sin(phi * i), z]); }
  return out;
}
/**
 * normais: normal externa do DENTE em cada triangulo coberto pela peca. Uma direcao de SAIDA d serve se d·n >= 0.
 * Cada triangulo proibe meio ceu. O eixo e o ponto do ceu mais longe de qualquer proibicao (maximin), nao a primeira
 * direcao que passa. A folga angular ate a proibicao mais proxima e asin(min d·n); a abertura do cone e o dobro.
 * areaRetentivaToleradaPct absorve o ruido de normais do escaneamento (o que sobra vira alivio, medido a parte).
 * LIMITE: trata so translacao reta. Insercao com giro nao e medida aqui.
 */
export function ceuDeEntrada(normais: Vec3[], areasMm2: number[], p: ParamEntrada): LaudoEntrada {
  const total = areasMm2.reduce((s, a) => s + a, 0);
  const q = p.areaRetentivaToleradaPct / 100;
  const margem = (d: Vec3): number => quantil(normais.map((n) => dot(d, n)), areasMm2, q);
  let melhor: Vec3 = [0, 0, 1]; let valor = -Infinity;
  for (const d of fibonacci(p.amostras ?? 1500)) { const m = margem(d); if (m > valor) { valor = m; melhor = d; } }
  for (let passo = 0.08; passo > 1e-4; passo /= 2) {            // refino local do maximin
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI; const ref: Vec3 = Math.abs(melhor[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      const u = unit(cross(melhor, ref)); const v = cross(melhor, u);
      const cand = unit([melhor[0] + passo * (Math.cos(a) * u[0] + Math.sin(a) * v[0]), melhor[1] + passo * (Math.cos(a) * u[1] + Math.sin(a) * v[1]), melhor[2] + passo * (Math.cos(a) * u[2] + Math.sin(a) * v[2])]);
      const m = margem(cand); if (m > valor) { valor = m; melhor = cand; }
    }
  }
  let retentiva = 0; normais.forEach((n, i) => { if (dot(melhor, n) < 0) retentiva += areasMm2[i]; });
  const folga = graus(Math.asin(Math.max(-1, Math.min(1, valor))));
  const comum = { eixo: melhor, folgaAngularGraus: folga, aberturaConeGraus: 2 * folga, areaRetentivaMm2: retentiva, areaRetentivaPct: total > 0 ? (100 * retentiva) / total : 0 };
  if (normais.length === 0 || total <= 0) return { status: "NAO_MEDIDO", motivo: "sem_amostras", ...comum };
  if (valor < 0) return { status: "NAO_ENCAIXA", motivo: "nenhuma_direcao_livre_sem_alivio", ...comum };
  if (2 * folga < p.coneMinGraus) return { status: "AJUSTA", motivo: "cone_estreito", ...comum };
  return { status: "ENCAIXA", motivo: "ceu_aberto", ...comum };
}

// ───────────────────────── BERCO (tabela 6x6) ─────────────────────────
function autovalores(m: number[][]): number[] {                 // Jacobi, matriz simetrica
  const n = m.length; const a = m.map((l) => l.slice());
  for (let volta = 0; volta < 100; volta++) {
    let fora = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) fora += a[i][j] * a[i][j];
    if (fora < 1e-22) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-300) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]); const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1); const s = t * c;
      for (let k = 0; k < n; k++) { const kp = a[k][p], kq = a[k][q]; a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq; }
      for (let k = 0; k < n; k++) { const pk = a[p][k], qk = a[q][k]; a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk; }
    }
  }
  return a.map((l, i) => l[i]).sort((x, y) => x - y);
}
export interface LaudoBerco { status: Status; motivo: string; direcoesLivres: number; autovaloresRelativos: number[] }
/**
 * Soma [n ; (p-c)×n / L] [..]^T ponderada por area sobre a superficie de contato. Autovalor baixo = movimento que
 * nenhuma parte do contato impede (a peca escorrega ou gira sem travar). Tecnica conhecida da analise de estabilidade
 * de alinhamento de superficies. limiteRelativo e parametro. Mede a FORMA do contato, nao o atrito nem o cimento.
 */
export function medirBerco(pontos: Vec3[], normais: Vec3[], areasMm2: number[], limiteRelativo: number, livresTolerados: number): LaudoBerco {
  const total = areasMm2.reduce((s, a) => s + a, 0);
  if (pontos.length < 6 || total <= 0) return { status: "NAO_MEDIDO", motivo: "sem_amostras", direcoesLivres: 6, autovaloresRelativos: [] };
  const c: [number, number, number] = [0, 0, 0];
  pontos.forEach((p, i) => { c[0] += p[0] * areasMm2[i]; c[1] += p[1] * areasMm2[i]; c[2] += p[2] * areasMm2[i]; });
  c[0] /= total; c[1] /= total; c[2] /= total;
  let L2 = 0; pontos.forEach((p, i) => { L2 += areasMm2[i] * ((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2); });
  const L = Math.sqrt(L2 / total) || 1;
  const M = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
  pontos.forEach((p, i) => {
    const n = normais[i]; const r: Vec3 = [(p[0] - c[0]) / L, (p[1] - c[1]) / L, (p[2] - c[2]) / L]; const t = cross(r, n);
    const v = [n[0], n[1], n[2], t[0], t[1], t[2]];
    for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) M[a][b] += (areasMm2[i] / total) * v[a] * v[b];
  });
  const av = autovalores(M); const maior = av[5] || 1; const rel = av.map((x) => x / maior);
  const livres = rel.filter((x) => x < limiteRelativo).length;
  if (livres > livresTolerados) return { status: livres >= 3 ? "NAO_ENCAIXA" : "AJUSTA", motivo: `escorrega_em_${livres}_de_6`, direcoesLivres: livres, autovaloresRelativos: rel };
  return { status: "ENCAIXA", motivo: "berco_definido", direcoesLivres: livres, autovaloresRelativos: rel };
}

// ───────────────────────── BORDA (herda a confianca da origem) ─────────────────────────
export type Origem = "HUMANO" | "ACORDO" | "COLORACAO" | "GEOMETRIA" | "LEGADO" | "INCERTO";
export interface TrechoBorda { comprimentoMm: number; desvioMm: number; origem: Origem }
export interface LaudoBorda { status: Status; motivo: string; p95Mm: number; piorMm: number; pctPorOrigem: Record<Origem, number> }
export function medirBorda(trechos: TrechoBorda[], desvioMaxMm: number, incertezaMm: number): LaudoBorda {
  const total = trechos.reduce((s, t) => s + t.comprimentoMm, 0);
  const pct: Record<Origem, number> = { HUMANO: 0, ACORDO: 0, COLORACAO: 0, GEOMETRIA: 0, LEGADO: 0, INCERTO: 0 };
  trechos.forEach((t) => { pct[t.origem] += total > 0 ? (100 * t.comprimentoMm) / total : 0; });
  const desvios = trechos.map((t) => Math.abs(t.desvioMm)); const pesos = trechos.map((t) => t.comprimentoMm);
  const base = { p95Mm: trechos.length ? quantil(desvios, pesos, 0.95) : 0, piorMm: trechos.length ? Math.max(...desvios) : 0, pctPorOrigem: pct };
  if (total <= 0) return { status: "NAO_MEDIDO", motivo: "sem_borda", ...base };
  if (incertezaMm >= desvioMaxMm) return { status: "NAO_MEDIDO", motivo: "regua_mais_grossa_que_o_limite", ...base };
  if (pct.INCERTO + pct.LEGADO > 0) return { status: "NAO_MEDIDO", motivo: "borda_sobre_fronteira_nao_confirmada", ...base };
  if (base.p95Mm > desvioMaxMm + incertezaMm) return { status: "NAO_ENCAIXA", motivo: "margem_fora_da_linha", ...base };
  if (pct.COLORACAO + pct.GEOMETRIA > 0) return { status: "AJUSTA", motivo: "borda_sobre_testemunha_unica", ...base };
  return { status: "ENCAIXA", motivo: "borda_sobre_fronteira_confirmada", ...base };
}

/** Resultado da peca: o pior dos quatro. NAO_MEDIDO nunca vira verde. */
export function resultadoDaPeca(s: Status[]): Status {
  if (s.includes("NAO_ENCAIXA")) return "NAO_ENCAIXA";
  if (s.includes("NAO_MEDIDO")) return "NAO_MEDIDO";
  if (s.includes("AJUSTA")) return "AJUSTA";
  return s.length === 4 ? "ENCAIXA" : "NAO_MEDIDO";
}
