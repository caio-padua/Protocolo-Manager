// PAXODONTO · ETAPA 2B · GEOMETRIA DE MALHA (isolada; nao importa nada do restante do sistema)
// Distancia ponto-triangulo EXATA (ponto mais proximo na face, na aresta ou no vertice) e sinal por pseudo-normal
// (angulo ponderado no vertice, soma das normais das duas faces na aresta). Nada aqui usa "distancia entre vertices".
// Tudo em milimetros. Nenhuma funcao altera os vetores recebidos.
import { createHash } from "node:crypto";

export type V3 = [number, number, number];
export type Mat16 = readonly number[]; // 4x4, linha por linha (a ultima linha deve ser 0 0 0 1)

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dotv = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossv = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lenv = (a: V3): number => Math.hypot(a[0], a[1], a[2]);

/** Ponto mais proximo no triangulo (Ericson). regiao: 0 face, 1/2/3 vertice a/b/c, 4 aresta ab, 5 aresta bc, 6 aresta ac. */
export function pontoMaisProximoNoTriangulo(p: V3, a: V3, b: V3, c: V3): { q: V3; regiao: number } {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
  const d1 = dotv(ab, ap), d2 = dotv(ac, ap);
  if (d1 <= 0 && d2 <= 0) return { q: a, regiao: 1 };
  const bp = sub(p, b); const d3 = dotv(ab, bp), d4 = dotv(ac, bp);
  if (d3 >= 0 && d4 <= d3) return { q: b, regiao: 2 };
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return { q: [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]], regiao: 4 }; }
  const cp = sub(p, c); const d5 = dotv(ab, cp), d6 = dotv(ac, cp);
  if (d6 >= 0 && d5 <= d6) return { q: c, regiao: 3 };
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return { q: [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]], regiao: 6 }; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return { q: [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])], regiao: 5 }; }
  const den = 1 / (va + vb + vc); const v = vb * den, w = vc * den;
  return { q: [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w], regiao: 0 };
}

export const AREA_MINIMA_MM2 = 1e-12;

export interface EstatisticaMalha {
  triangulos: number; vertices: number; arestasAbertas: number; arestasNaoVariedade: number;
  volumeAssinadoMm3: number; triangulosDegenerados: number; areaTotalMm2: number;
  caixa: { min: V3; max: V3 }; maiorExtensaoMm: number;
}

/** Superficie triangulada indexada: copia os dados de entrada (nunca altera o original). */
export class Superficie {
  readonly v: Float64Array; readonly t: Uint32Array;
  readonly nV: number; readonly nT: number;
  readonly normalFace: Float64Array; readonly area: Float64Array;
  private readonly normalVertice: Float64Array;
  private readonly normalAresta = new Map<number, V3>();
  private readonly validos: Uint32Array;
  readonly estatistica: EstatisticaMalha;

  constructor(vertices: ArrayLike<number>, triangulos: ArrayLike<number>, copiar = true) {
    this.v = copiar ? Float64Array.from(vertices as ArrayLike<number>) : (vertices as Float64Array);
    this.t = copiar ? Uint32Array.from(triangulos as ArrayLike<number>) : (triangulos as Uint32Array);
    this.nV = this.v.length / 3; this.nT = this.t.length / 3;
    this.normalFace = new Float64Array(this.nT * 3); this.area = new Float64Array(this.nT);
    this.normalVertice = new Float64Array(this.nV * 3);
    const validos: number[] = []; let degenerados = 0, areaTotal = 0, volume = 0;
    const contagemAresta = new Map<number, number>();
    const chave = (i: number, j: number): number => (i < j ? i * this.nV + j : j * this.nV + i);
    for (let f = 0; f < this.nT; f++) {
      const [ia, ib, ic] = [this.t[3 * f], this.t[3 * f + 1], this.t[3 * f + 2]];
      const A = this.ponto(ia), B = this.ponto(ib), C = this.ponto(ic);
      const n = crossv(sub(B, A), sub(C, A)); const dobro = lenv(n); const ar = dobro / 2;
      this.area[f] = ar; areaTotal += ar;
      volume += dotv(A, crossv(B, C)) / 6;
      for (const [i, j] of [[ia, ib], [ib, ic], [ic, ia]] as const) contagemAresta.set(chave(i, j), (contagemAresta.get(chave(i, j)) ?? 0) + 1);
      if (ar <= AREA_MINIMA_MM2) { degenerados++; continue; }
      validos.push(f);
      const u: V3 = [n[0] / dobro, n[1] / dobro, n[2] / dobro];
      this.normalFace[3 * f] = u[0]; this.normalFace[3 * f + 1] = u[1]; this.normalFace[3 * f + 2] = u[2];
      const cantos: [number, V3, V3][] = [[ia, B, C], [ib, C, A], [ic, A, B]];
      const P: Record<number, V3> = { [ia]: A, [ib]: B, [ic]: C };
      for (const [i, p1, p2] of cantos) {
        const e1 = sub(p1, P[i]), e2 = sub(p2, P[i]); const l1 = lenv(e1), l2 = lenv(e2);
        const ang = Math.acos(Math.max(-1, Math.min(1, dotv(e1, e2) / (l1 * l2 || 1))));
        this.normalVertice[3 * i] += u[0] * ang; this.normalVertice[3 * i + 1] += u[1] * ang; this.normalVertice[3 * i + 2] += u[2] * ang;
      }
      for (const [i, j] of [[ia, ib], [ib, ic], [ic, ia]] as const) {
        const k = chave(i, j); const s = this.normalAresta.get(k) ?? [0, 0, 0];
        this.normalAresta.set(k, [s[0] + u[0], s[1] + u[1], s[2] + u[2]]);
      }
    }
    this.validos = Uint32Array.from(validos);
    let abertas = 0, naoVariedade = 0; for (const c of contagemAresta.values()) { if (c === 1) abertas++; else if (c > 2) naoVariedade++; }
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.nV; i++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], this.v[3 * i + k]); max[k] = Math.max(max[k], this.v[3 * i + k]); }
    this.estatistica = { triangulos: this.nT, vertices: this.nV, arestasAbertas: abertas, arestasNaoVariedade: naoVariedade, volumeAssinadoMm3: volume,
      triangulosDegenerados: degenerados, areaTotalMm2: areaTotal, caixa: { min, max }, maiorExtensaoMm: Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) };
  }
  ponto(i: number): V3 { return [this.v[3 * i], this.v[3 * i + 1], this.v[3 * i + 2]]; }
  triangulo(f: number): [V3, V3, V3] { return [this.ponto(this.t[3 * f]), this.ponto(this.t[3 * f + 1]), this.ponto(this.t[3 * f + 2])]; }
  centroide(f: number): V3 { const [A, B, C] = this.triangulo(f); return [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3]; }
  normal(f: number): V3 { return [this.normalFace[3 * f], this.normalFace[3 * f + 1], this.normalFace[3 * f + 2]]; }
  /** Troca a orientacao de TODOS os triangulos desta COPIA (malha invertida). */
  invertida(): Superficie { const t = Uint32Array.from(this.t); for (let f = 0; f < this.nT; f++) { const x = t[3 * f + 1]; t[3 * f + 1] = t[3 * f + 2]; t[3 * f + 2] = x; } return new Superficie(this.v, t, true); }
  /** Subconjunto de triangulos (mesmos vertices). */
  subconjunto(indices: ArrayLike<number>): Superficie { const t = new Uint32Array(indices.length * 3); for (let k = 0; k < indices.length; k++) { const f = indices[k]; t[3 * k] = this.t[3 * f]; t[3 * k + 1] = this.t[3 * f + 1]; t[3 * k + 2] = this.t[3 * f + 2]; } return new Superficie(this.v, t, true); }

  private pseudoNormal(f: number, regiao: number): V3 {
    const ia = this.t[3 * f], ib = this.t[3 * f + 1], ic = this.t[3 * f + 2]; const chave = (i: number, j: number): number => (i < j ? i * this.nV + j : j * this.nV + i);
    if (regiao === 0) return this.normal(f);
    if (regiao >= 1 && regiao <= 3) { const i = regiao === 1 ? ia : regiao === 2 ? ib : ic; return [this.normalVertice[3 * i], this.normalVertice[3 * i + 1], this.normalVertice[3 * i + 2]]; }
    const par = regiao === 4 ? chave(ia, ib) : regiao === 5 ? chave(ib, ic) : chave(ia, ic); return this.normalAresta.get(par) ?? this.normal(f);
  }
  /** Distancia ASSINADA do ponto a esta superficie: positiva fora (lado da normal), negativa dentro. Vale para malha fechada orientada para fora. */
  distanciaAssinada(p: V3): number {
    let melhor = Infinity, fMelhor = -1, rMelhor = 0, qMelhor: V3 = [0, 0, 0];
    for (let k = 0; k < this.validos.length; k++) {
      const f = this.validos[k]; const [A, B, C] = this.triangulo(f); const { q, regiao } = pontoMaisProximoNoTriangulo(p, A, B, C);
      const d2 = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
      if (d2 < melhor) { melhor = d2; fMelhor = f; rMelhor = regiao; qMelhor = q; }
    }
    if (fMelhor < 0) return NaN;
    const n = this.pseudoNormal(fMelhor, rMelhor); const lado = dotv(sub(p, qMelhor), n);
    return lado < 0 ? -Math.sqrt(melhor) : Math.sqrt(melhor);
  }
  /** Distancia sem sinal ao conjunto de triangulos validos. */
  distanciaSemSinal(p: V3): number {
    let melhor = Infinity;
    for (let k = 0; k < this.validos.length; k++) {
      const f = this.validos[k]; const [A, B, C] = this.triangulo(f); const { q } = pontoMaisProximoNoTriangulo(p, A, B, C);
      const d2 = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; if (d2 < melhor) melhor = d2;
    }
    return Math.sqrt(melhor);
  }
  get triangulosValidos(): number { return this.validos.length; }
}

/** Amostras deterministicas: k*k subtriangulos por triangulo, cada um com area/k^2, no seu baricentro. Tudo em plano exato do triangulo. */
export function amostrarSuperficie(s: Superficie, subdivisoes: number): { pontos: V3[]; normais: V3[]; areas: number[]; triangulo: number[] } {
  const pontos: V3[] = [], normais: V3[] = [], areas: number[] = [], triangulo: number[] = []; const k = subdivisoes;
  for (let f = 0; f < s.nT; f++) {
    if (s.area[f] <= AREA_MINIMA_MM2) continue;
    const [A, B, C] = s.triangulo(f); const n = s.normal(f); const a = s.area[f] / (k * k);
    const emite = (u: number, w: number): void => { const l = 1 - u - w; pontos.push([l * A[0] + u * B[0] + w * C[0], l * A[1] + u * B[1] + w * C[1], l * A[2] + u * B[2] + w * C[2]]); normais.push(n); areas.push(a); triangulo.push(f); };
    for (let i = 0; i < k; i++) for (let j = 0; j < k - i; j++) {
      emite((i + 1 / 3) / k, (j + 1 / 3) / k);
      if (i + j < k - 1) emite((i + 2 / 3) / k, (j + 2 / 3) / k);
    }
  }
  return { pontos, normais, areas, triangulo };
}

/** Distancia do ponto a um segmento. */
export function distanciaPontoSegmento(p: V3, a: V3, b: V3): { d: number; t: number } {
  const ab = sub(b, a); const l2 = dotv(ab, ab); const t = l2 > 0 ? Math.max(0, Math.min(1, dotv(sub(p, a), ab) / l2)) : 0;
  return { d: Math.hypot(p[0] - (a[0] + t * ab[0]), p[1] - (a[1] + t * ab[1]), p[2] - (a[2] + t * ab[2])), t };
}

export function validarRigida(m: Mat16 | undefined, tol: number): { ok: true } | { ok: false; motivo: string } {
  if (m === undefined) return { ok: true };
  if (!Array.isArray(m) && !(m instanceof Float64Array)) return { ok: false, motivo: "transformacao_formato" };
  if (m.length !== 16 || !Array.from(m).every((x) => typeof x === "number" && Number.isFinite(x))) return { ok: false, motivo: "transformacao_formato" };
  if (Math.abs(m[12]) > tol || Math.abs(m[13]) > tol || Math.abs(m[14]) > tol || Math.abs(m[15] - 1) > tol) return { ok: false, motivo: "transformacao_nao_afim" };
  const R = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const s = R[0][i] * R[0][j] + R[1][i] * R[1][j] + R[2][i] * R[2][j]; if (Math.abs(s - (i === j ? 1 : 0)) > tol) return { ok: false, motivo: "transformacao_nao_rigida" }; }
  const det = R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
  if (Math.abs(det - 1) > tol) return { ok: false, motivo: "transformacao_nao_rigida" };
  return { ok: true };
}
export function aplicarMatriz(m: Mat16 | undefined, v: ArrayLike<number>): Float64Array {
  const out = Float64Array.from(v as ArrayLike<number>); if (!m) return out;
  for (let i = 0; i < out.length; i += 3) { const x = out[i], y = out[i + 1], z = out[i + 2]; out[i] = m[0] * x + m[1] * y + m[2] * z + m[3]; out[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; out[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11]; }
  return out;
}
export function aplicarMatrizPonto(m: Mat16 | undefined, p: V3): V3 { const o = aplicarMatriz(m, p); return [o[0], o[1], o[2]]; }

/** Impressao digital canonica da malha: vertices como Float64 little-endian + indices como Uint32 little-endian. */
export function sha256Malha(v: ArrayLike<number>, t: ArrayLike<number>): string {
  const a = Float64Array.from(v as ArrayLike<number>), b = Uint32Array.from(t as ArrayLike<number>);
  return createHash("sha256").update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).update(Buffer.from(b.buffer, b.byteOffset, b.byteLength)).digest("hex");
}

/** Quantil ponderado por area (q = 0 devolve o minimo). Exige listas validas e de mesmo tamanho. */
export function quantilPonderado(valores: number[], pesos: number[], q: number): number | null {
  if (valores.length === 0 || valores.length !== pesos.length) return null;
  const ordem = valores.map((_, i) => i).sort((x, y) => valores[x] - valores[y]); const total = pesos.reduce((s, p) => s + p, 0); let acc = 0;
  for (const i of ordem) { acc += pesos[i]; if (acc >= q * total && acc > 0) return valores[i]; }
  return valores[ordem[ordem.length - 1]];
}
