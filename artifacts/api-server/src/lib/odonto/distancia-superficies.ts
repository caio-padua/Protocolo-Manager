// PX-ODONTO-08-R3: DISTÂNCIA BIDIRECIONAL entre duas superfícies de triângulos (GLB x STL, peça x referência aprovada).
// Por que existe: duas peças podem ter a MESMA caixa (cantos iguais) e superfícies diferentes (vértice interior deslocado, peça espelhada, forma trocada).
// A caixa não prova superfície igual. Aqui cada amostra de A é medida contra a superfície de B e cada amostra de B contra a de A (distância de Hausdorff amostrada).
// Triangulação diferente da MESMA superfície dá distância zero (vértice movido dentro do próprio plano não muda a forma).
// Honestidade do método: a distância é medida em amostras (vértices + pontos no interior de cada triângulo); entre amostras ela é aproximada. Os limites vêm do banco.
// Só mede; nunca altera arquivo. Puro e determinístico (mesma entrada, mesmo resultado, sem sorteio).
type V3 = [number, number, number];
export interface OpcoesSuperficie {
  /** Máximo de amostras por sentido (A->B e B->A). Com menos que 3 por triângulo não há como cobrir os vértices: "não medido". */
  amostrasMax: number;
  /** Máximo de triângulos de cada lado. Acima disso: "não medido" (nunca aprovado). */
  triangulosMax: number;
  /** Células por eixo do mapa de desvios. */
  celulasMapa: number;
  /** PX-E1-24F: teto de tempo da medição (milissegundos). Estourou: "não medido", nunca aprovado. */
  tempoMaxMs: number;
  /** PX-E1-24F: teto estimado de memória (bytes) para índice + amostras. Estimativa acima do teto: "não medido". */
  memoriaMaxBytes: number;
  /** PX-E1-24G: cache exato por sentido (só amostras de borda, 1 MiB). Resultado idêntico com e sem cache; desligável para o teste de igualdade integral. */
  cacheDistancia: boolean;
  /** PX-E1-24G: se verdadeiro, a cota de amostras é ELEVADA ao mínimo necessário para medir também o INTERIOR (nível 3), desde que caiba na memória e no teto de triângulos; senão "não medido" com o motivo. */
  planejarInterior: boolean;
}
export const OPCOES_SUPERFICIE_PADRAO: Readonly<OpcoesSuperficie> = { amostrasMax: 400_000, triangulosMax: 300_000, celulasMapa: 8, tempoMaxMs: 120_000, memoriaMaxBytes: 768 * 1024 * 1024, cacheDistancia: true, planejarInterior: false };

/** PX-E1-24G: plano de cotas para medir o INTERIOR (nível de subdivisão 3: 15 amostras por triângulo e sentido). Puro: só calcula; quem mede decide. */
export interface PlanoCotas { viavel: boolean; amostrasMax: number; amostrasNecessarias: number; memoriaEstimadaBytes: number; memoriaMaxBytes: number; motivo: string | null }
const AMOSTRAS_POR_TRIANGULO_INTERIOR = 15; // (k+2)(k+3)/2 com k = 3, mesma conta de nivel()
const memoriaDe = (amostrasMax: number, nA: number, nB: number) => 2 * amostrasMax * 8 + (nA + nB) * 9 * 8;
export function planejarCotasInterior(nTriA: number, nTriB: number, base: Pick<OpcoesSuperficie, "amostrasMax" | "triangulosMax" | "memoriaMaxBytes">): PlanoCotas {
  const necessarias = Math.max(nTriA, nTriB) * AMOSTRAS_POR_TRIANGULO_INTERIOR;
  const amostrasMax = Math.max(base.amostrasMax, necessarias), memoria = memoriaDe(amostrasMax, nTriA, nTriB);
  if (Math.max(nTriA, nTriB) > base.triangulosMax) return { viavel: false, amostrasMax, amostrasNecessarias: necessarias, memoriaEstimadaBytes: memoria, memoriaMaxBytes: base.memoriaMaxBytes, motivo: `superfície com mais de ${base.triangulosMax} triângulos: o teto de triângulos precisa ser parametrizado antes (não medido)` };
  if (memoria > base.memoriaMaxBytes) return { viavel: false, amostrasMax, amostrasNecessarias: necessarias, memoriaEstimadaBytes: memoria, memoriaMaxBytes: base.memoriaMaxBytes, motivo: `interior exige ${necessarias} amostras por sentido e cerca de ${Math.ceil(memoria / 1048576)} MB; o teto de memória é ${Math.floor(base.memoriaMaxBytes / 1048576)} MB (não medido)` };
  return { viavel: true, amostrasMax, amostrasNecessarias: necessarias, memoriaEstimadaBytes: memoria, memoriaMaxBytes: base.memoriaMaxBytes, motivo: null };
}
export interface CelulaDesvio { centroMm: V3; maximoMm: number; amostras: number }
export interface DesvioMedido {
  medido: true;
  /** Maior distância entre as duas superfícies, nos dois sentidos (Hausdorff amostrado). */
  maximoMm: number; p95Mm: number; mediaMm: number;
  maximoABMm: number; maximoBAMm: number; amostrasAB: number; amostrasBA: number;
  /** PX-E1-24F: nível de subdivisão usado em cada sentido (1 = só vértices). */
  nivelAmostragemAB: number; nivelAmostragemBA: number;
  /** PX-E1-24F: BORDA = vértices e pontos sobre as arestas; INTERIOR = pontos dentro da face. Interior só existe a partir do nível 3: com cota menor o interior fica "não medido", dito de forma explícita. */
  bordaMedida: boolean; interiorMedido: boolean; maximoBordaMm: number; maximoInteriorMm: number | null;
  /** Mapa de desvios: células com amostras, piores primeiro (no máximo 64). */
  mapa: CelulaDesvio[];
}
export type ResultadoSuperficie = DesvioMedido | { medido: false; motivo: string };

const MAX_CELULAS_POR_EIXO = 64, MAX_ENTRADAS_INDICE = 24_000_000, MAX_MAPA = 64;

interface Indice {
  lo: V3; h: number; n: [number, number, number];
  inicio: Uint32Array; itens: Uint32Array; tri: ArrayLike<number>;
}
function bbox(t: ArrayLike<number>): { lo: V3; hi: V3 } {
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { const x = t[i + k]!; if (x < lo[k]!) lo[k] = x; if (x > hi[k]!) hi[k] = x; }
  return { lo, hi };
}
function montarIndice(tri: ArrayLike<number>): Indice | string {
  const nT = tri.length / 9, { lo, hi } = bbox(tri);
  const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const maior = Math.max(...ext);
  if (!(maior > 0)) return "superfície sem extensão";
  const vol = ext.map((e) => Math.max(e, maior / 1000)).reduce((a, b) => a * b, 1);
  const h = Math.max(maior / MAX_CELULAS_POR_EIXO, Math.cbrt(vol / nT));
  const n: [number, number, number] = [Math.max(1, Math.ceil(ext[0]! / h)), Math.max(1, Math.ceil(ext[1]! / h)), Math.max(1, Math.ceil(ext[2]! / h))];
  const celulas = n[0] * n[1] * n[2];
  const idx = (x: number, k: number) => Math.min(n[k]! - 1, Math.max(0, Math.floor((x - lo[k]!) / h)));
  const contagem = new Uint32Array(celulas + 1);
  let total = 0;
  const faixa = (t: number) => {
    const o = t * 9, r: number[] = [];
    for (let k = 0; k < 3; k++) { const a = tri[o + k]!, b = tri[o + 3 + k]!, c = tri[o + 6 + k]!; r.push(idx(Math.min(a, b, c), k), idx(Math.max(a, b, c), k)); }
    return r as [number, number, number, number, number, number];
  };
  for (let t = 0; t < nT; t++) {
    const f = faixa(t); total += (f[1] - f[0] + 1) * (f[3] - f[2] + 1) * (f[5] - f[4] + 1);
    if (total > MAX_ENTRADAS_INDICE) return "superfície grande demais para indexar com segurança";
  }
  for (let t = 0; t < nT; t++) {
    const f = faixa(t);
    for (let x = f[0]; x <= f[1]; x++) for (let y = f[2]; y <= f[3]; y++) for (let z = f[4]; z <= f[5]; z++) contagem[(x * n[1] + y) * n[2] + z + 1]!++;
  }
  for (let c = 0; c < celulas; c++) contagem[c + 1]! += contagem[c]!;
  const inicio = Uint32Array.from(contagem), cursor = Uint32Array.from(contagem), itens = new Uint32Array(total);
  for (let t = 0; t < nT; t++) {
    const f = faixa(t);
    for (let x = f[0]; x <= f[1]; x++) for (let y = f[2]; y <= f[3]; y++) for (let z = f[4]; z <= f[5]; z++) itens[cursor[(x * n[1] + y) * n[2] + z]!++] = t;
  }
  return { lo, h, n, inicio, itens, tri };
}

/** Distância ao quadrado do ponto p ao triângulo (a, b, c): ponto mais próximo por regiões de Voronoi do triângulo. */
function d2PontoTriangulo(px: number, py: number, pz: number, t: ArrayLike<number>, o: number): number {
  const ax = t[o]!, ay = t[o + 1]!, az = t[o + 2]!, bx = t[o + 3]!, by = t[o + 4]!, bz = t[o + 5]!, cx = t[o + 6]!, cy = t[o + 7]!, cz = t[o + 8]!;
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  const dist = (qx: number, qy: number, qz: number) => (px - qx) ** 2 + (py - qy) ** 2 + (pz - qz) ** 2;
  if (d1 <= 0 && d2 <= 0) return dist(ax, ay, az);
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return dist(bx, by, bz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return dist(ax + v * abx, ay + v * aby, az + v * abz); }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return dist(cx, cy, cz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return dist(ax + w * acx, ay + w * acy, az + w * acz); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return dist(bx + w * (cx - bx), by + w * (cy - by), bz + w * (cz - bz)); }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return dist(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
}

function distanciaMinima(ix: Indice, px: number, py: number, pz: number, vistos: Uint32Array, carimbo: number): number {
  const ci = [px, py, pz].map((x, k) => Math.min(ix.n[k]! - 1, Math.max(0, Math.floor((x - ix.lo[k]!) / ix.h)))) as [number, number, number];
  const maxRaio = Math.max(ix.n[0], ix.n[1], ix.n[2]);
  let melhor = Infinity;
  for (let r = 0; r <= maxRaio; r++) {
    for (let x = Math.max(0, ci[0] - r); x <= Math.min(ix.n[0] - 1, ci[0] + r); x++) for (let y = Math.max(0, ci[1] - r); y <= Math.min(ix.n[1] - 1, ci[1] + r); y++) {
      const borda = x === ci[0] - r || x === ci[0] + r || y === ci[1] - r || y === ci[1] + r;
      const zs = borda ? null : [ci[2] - r, ci[2] + r]; // fora da face do anel só existem as duas tampas em z
      const z0 = Math.max(0, ci[2] - r), z1 = Math.min(ix.n[2] - 1, ci[2] + r);
      for (let zi = 0, nz = zs ? (r === 0 ? 1 : 2) : z1 - z0 + 1; zi < nz; zi++) {
        const z = zs ? zs[zi]! : z0 + zi;
        if (z < 0 || z >= ix.n[2]) continue;
        const c = (x * ix.n[1] + y) * ix.n[2] + z;
        for (let q = ix.inicio[c]!; q < ix.inicio[c + 1]!; q++) {
          const t = ix.itens[q]!;
          if (vistos[t] === carimbo) continue;
          vistos[t] = carimbo;
          const d = d2PontoTriangulo(px, py, pz, ix.tri, t * 9);
          if (d < melhor) melhor = d;
        }
      }
    }
    if (melhor <= (r * ix.h) ** 2) break; // qualquer triângulo ainda não visto está a pelo menos r*h de distância
  }
  return Math.sqrt(melhor);
}

/** Nível de subdivisão (1 = só vértices) que cabe no orçamento de amostras. */
function nivel(nT: number, orcamento: number): number {
  let k = 1;
  while (k < 8 && nT * ((k + 2) * (k + 3)) / 2 <= orcamento) k++;
  return k;
}

class TempoEsgotado extends Error {}
function amostrar(tri: ArrayLike<number>, k: number, visita: (x: number, y: number, z: number, borda: boolean) => void, prazo: number): number {
  let n = 0;
  for (let o = 0; o < tri.length; o += 9) {
    if ((o / 9) % 512 === 0 && Date.now() > prazo) throw new TempoEsgotado();
    for (let i = 0; i <= k; i++) for (let j = 0; i + j <= k; j++) {
      const u = i / k, v = j / k, w = 1 - u - v, borda = i === 0 || j === 0 || i + j === k;
      visita(w * tri[o]! + u * tri[o + 3]! + v * tri[o + 6]!, w * tri[o + 1]! + u * tri[o + 4]! + v * tri[o + 7]!, w * tri[o + 2]! + u * tri[o + 5]! + v * tri[o + 8]!, borda);
      n++;
    }
  }
  return n;
}

export function compararSuperficies(a: ArrayLike<number>, b: ArrayLike<number>, opcoes: Partial<OpcoesSuperficie> = {}): ResultadoSuperficie {
  const op = { ...OPCOES_SUPERFICIE_PADRAO, ...opcoes };
  const nA = a.length / 9, nB = b.length / 9;
  if (op.planejarInterior && Number.isInteger(nA) && Number.isInteger(nB) && nA > 0 && nB > 0) {
    const plano = planejarCotasInterior(nA, nB, op);
    if (!plano.viavel) return { medido: false, motivo: plano.motivo! };
    op.amostrasMax = plano.amostrasMax;
  }
  if (!Number.isInteger(nA) || !Number.isInteger(nB) || nA === 0 || nB === 0) return { medido: false, motivo: "superfície vazia ou com triângulos incompletos" };
  if (nA > op.triangulosMax || nB > op.triangulosMax) return { medido: false, motivo: `superfície com mais de ${op.triangulosMax} triângulos: acima do limite para comparar` };
  if (!Number.isInteger(op.celulasMapa) || op.celulasMapa < 1 || op.celulasMapa > 32) return { medido: false, motivo: "resolução do mapa de desvios fora de 1 a 32" };
  if (!(op.amostrasMax >= Math.max(nA, nB) * 3)) return { medido: false, motivo: "limite de amostras menor que os vértices das superfícies: nem todo vértice seria conferido" };
  for (const t of [a, b]) for (let i = 0; i < t.length; i++) if (!Number.isFinite(t[i]!)) return { medido: false, motivo: "superfície com coordenada não finita" };
  if (!(op.tempoMaxMs > 0) || !(op.memoriaMaxBytes > 0)) return { medido: false, motivo: "limites de tempo e de memória precisam ser positivos" };
  // memória estimada ANTES de montar qualquer coisa: amostras (8 bytes cada, dois sentidos) + índice (até 4 bytes por entrada + células)
  const memoriaEstimada = 2 * op.amostrasMax * 8 + (nA + nB) * 9 * 8; // o índice é limitado por MAX_ENTRADAS_INDICE e checado na montagem
  if (memoriaEstimada > op.memoriaMaxBytes) return { medido: false, motivo: `memória estimada de ${Math.round(memoriaEstimada / 1048576)} MB acima do limite de ${Math.round(op.memoriaMaxBytes / 1048576)} MB: não medido` };
  const prazo = Date.now() + op.tempoMaxMs;
  const iA = montarIndice(a), iB = montarIndice(b);
  if (typeof iA === "string" || typeof iB === "string") return { medido: false, motivo: String(typeof iA === "string" ? iA : iB) };

  const ba = bbox(a), bb = bbox(b);
  const lo: V3 = [0, 1, 2].map((k) => Math.min(ba.lo[k]!, bb.lo[k]!)) as V3, hi: V3 = [0, 1, 2].map((k) => Math.max(ba.hi[k]!, bb.hi[k]!)) as V3;
  const ext = [0, 1, 2].map((k) => Math.max(hi[k]! - lo[k]!, 1e-9)), G = op.celulasMapa;
  const mapaMax = new Float64Array(G * G * G), mapaN = new Uint32Array(G * G * G);
  const medir = (origem: ArrayLike<number>, alvo: Indice) => {
    const k = nivel(origem.length / 9, op.amostrasMax), vistos = new Uint32Array(alvo.tri.length / 9);
    let carimbo = 0, maximo = 0, soma = 0, maxBorda = 0, maxInterior = -1, q = 0;
    const dist = new Float64Array((origem.length / 9) * ((k + 1) * (k + 2) / 2));
    // PX-E1-24G: cache só nesta direção e nesta comparação (bancada do Dr. Caio). 32 bytes por entrada, limite de 1 MiB, só amostras de BORDA.
    // Colisão substitui a entrada. A chave compara x, y e z EXATOS (sem arredondar); a distância continua gravada por amostra, então estatística e mapa não mudam.
    const slots = op.cacheDistancia && origem.length >= 9 * 4096 && op.memoriaMaxBytes - memoriaEstimada >= 1048600 ? 32768 : 0;
    const memo = new Float64Array(4 * slots);
    memo.fill(NaN);
    const ponto = new Float64Array(3), bits = new Uint32Array(ponto.buffer);
    const n = amostrar(origem, k, (x, y, z, borda) => {
      let d: number;
      if (!slots || !borda) d = distanciaMinima(alvo, x, y, z, vistos, ++carimbo);
      else {
        ponto[0] = x; ponto[1] = y; ponto[2] = z;
        let h = 0;
        for (let i = 0; i < 6; i++) h = Math.imul(h ^ bits[i]!, 0x9e3779b1);
        const s = ((h ^ (h >>> 16)) & (slots - 1)) * 4;
        if (memo[s] === x && memo[s + 1] === y && memo[s + 2] === z) d = memo[s + 3]!;
        else {
          d = distanciaMinima(alvo, x, y, z, vistos, ++carimbo);
          memo[s] = x; memo[s + 1] = y; memo[s + 2] = z; memo[s + 3] = d;
        }
      }
      dist[q++] = d; soma += d; if (d > maximo) maximo = d;
      if (borda) { if (d > maxBorda) maxBorda = d; } else if (d > maxInterior) maxInterior = d;
      const c = ([x, y, z] as const).map((v, e) => Math.min(G - 1, Math.max(0, Math.floor(((v - lo[e]!) / ext[e]!) * G))));
      const m = (c[0]! * G + c[1]!) * G + c[2]!;
      if (d > mapaMax[m]!) mapaMax[m] = d; mapaN[m]!++;
    }, prazo);
    return { n, k, maximo, soma, dist, maxBorda, maxInterior };
  };
  let ab: ReturnType<typeof medir>, ba2: ReturnType<typeof medir>;
  try { ab = medir(a, iB); ba2 = medir(b, iA); } catch (e) {
    if (e instanceof TempoEsgotado) return { medido: false, motivo: `tempo de medição acima de ${op.tempoMaxMs} ms: não medido` };
    throw e;
  }
  const todas = new Float64Array(ab.dist.length + ba2.dist.length); todas.set(ab.dist, 0); todas.set(ba2.dist, ab.dist.length); todas.sort();
  const maxInt = Math.max(ab.maxInterior, ba2.maxInterior), interiorMedido = ab.k >= 3 && ba2.k >= 3;
  const p95 = todas[Math.max(0, Math.ceil(0.95 * todas.length) - 1)]!;
  const mapa: CelulaDesvio[] = [];
  for (let x = 0; x < G; x++) for (let y = 0; y < G; y++) for (let z = 0; z < G; z++) {
    const m = (x * G + y) * G + z;
    if (mapaN[m]) mapa.push({ centroMm: [lo[0] + ((x + 0.5) / G) * ext[0]!, lo[1] + ((y + 0.5) / G) * ext[1]!, lo[2] + ((z + 0.5) / G) * ext[2]!], maximoMm: mapaMax[m]!, amostras: mapaN[m]! });
  }
  mapa.sort((p, q) => q.maximoMm - p.maximoMm || p.centroMm[0] - q.centroMm[0] || p.centroMm[1] - q.centroMm[1] || p.centroMm[2] - q.centroMm[2]);
  return {
    medido: true, maximoMm: Math.max(ab.maximo, ba2.maximo), p95Mm: p95, mediaMm: (ab.soma + ba2.soma) / (ab.n + ba2.n),
    maximoABMm: ab.maximo, maximoBAMm: ba2.maximo, amostrasAB: ab.n, amostrasBA: ba2.n, mapa: mapa.slice(0, MAX_MAPA),
    nivelAmostragemAB: ab.k, nivelAmostragemBA: ba2.k, bordaMedida: true, interiorMedido,
    maximoBordaMm: Math.max(ab.maxBorda, ba2.maxBorda), maximoInteriorMm: interiorMedido && maxInt >= 0 ? maxInt : null,
  };
}

/** PX-E1-24F: distância de cada PONTO (x,y,z em sequência) até a superfície de `alvo`. Usado para cobertura por dente e perda de pontos reservados. Pontos não finitos viram Infinity. */
export function distanciaPontosAoAlvo(pontos: ArrayLike<number>, alvo: ArrayLike<number>): Float64Array | string {
  if (!alvo.length || alvo.length % 9) return "superfície-alvo vazia ou incompleta";
  const ix = montarIndice(alvo);
  if (typeof ix === "string") return ix;
  const vistos = new Uint32Array(alvo.length / 9), n = Math.floor(pontos.length / 3), saida = new Float64Array(n);
  let carimbo = 0;
  for (let i = 0; i < n; i++) {
    const x = pontos[i * 3]!, y = pontos[i * 3 + 1]!, z = pontos[i * 3 + 2]!;
    saida[i] = Number.isFinite(x + y + z) ? distanciaMinima(ix, x, y, z, vistos, ++carimbo) : Infinity;
  }
  return saida;
}
