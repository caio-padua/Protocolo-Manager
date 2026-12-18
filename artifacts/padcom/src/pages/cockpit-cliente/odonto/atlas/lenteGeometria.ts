// Atlas 4D — geometria INDIVIDUAL da lente (faceta vestibular), derivada da malha do próprio dente selecionado.
// Não é caixa, foto, troca de cor nem cópia genérica: a face externa é a superfície vestibular do dente deslocada
// ao longo da normal pela espessura (cervical, média e incisal); a face interna é a própria superfície do dente.
// Unidades do atlas (10 mm). O dente original nunca é alterado.
import type { LenteParams, V3 } from "./implantes";
import { UNIDADE_MM } from "./implantes";

export interface QuadroLente { origem: V3; eixo: V3; mesial: V3; vestibular: V3 }
export interface LenteMalha {
  posicoes: Float32Array; indices: Uint32Array; cores: Float32Array; contorno: Float32Array;
  estatistica: { triangulos: number; vertices: number; espMinMm: number; espMaxMm: number; alturaMm: number; larguraMm: number; fechada: boolean };
}
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Espessura (mm) em s de 0 (margem cervical) a 1 (borda incisal): interpolação linear cervical → média → incisal. */
export function espessuraEm(s: number, p: Pick<LenteParams, "espCervicalMm" | "espMediaMm" | "espIncisalMm">): number {
  const t = Math.min(1, Math.max(0, s));
  return t < 0.5 ? p.espCervicalMm + (p.espMediaMm - p.espCervicalMm) * (t / 0.5) : p.espMediaMm + (p.espIncisalMm - p.espMediaMm) * ((t - 0.5) / 0.5);
}
/** Perfil de espessura amostrado (para o gráfico de perfil). */
export function perfilDeEspessura(p: LenteParams, n = 11): Array<{ s: number; mm: number }> { return Array.from({ length: n }, (_, k) => ({ s: k / (n - 1), mm: espessuraEm(k / (n - 1), p) })); }

function corMapa(mm: number): [number, number, number] { // azul fino → verde → vermelho espesso (0,2 a 1,2 mm)
  const t = Math.min(1, Math.max(0, (mm - 0.2) / 1.0));
  return t < 0.5 ? [0.1, 0.35 + t * 1.2, 0.9 - t * 1.4] : [0.2 + (t - 0.5) * 1.6, 0.95 - (t - 0.5) * 1.5, 0.15];
}

/**
 * @param pos posições do dente em coordenadas do atlas (x,y,z por vértice)
 * @param idx índices dos triângulos
 * @returns malha da lente fechada, ou null se não houver face vestibular suficiente
 */
export function gerarLente(pos: ArrayLike<number>, idx: ArrayLike<number>, q: QuadroLente, p: LenteParams): LenteMalha | null {
  const nv = pos.length / 3, nt = idx.length / 3; if (nv < 3 || nt < 1) return null;
  // normais suaves por acúmulo de normais de face (ponderadas pela área)
  const nrm = new Float32Array(nv * 3);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3]!, b = idx[t * 3 + 1]!, c = idx[t * 3 + 2]!;
    const ux = pos[b * 3]! - pos[a * 3]!, uy = pos[b * 3 + 1]! - pos[a * 3 + 1]!, uz = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
    const vx = pos[c * 3]! - pos[a * 3]!, vy = pos[c * 3 + 1]! - pos[a * 3 + 1]!, vz = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { nrm[k * 3] += nx; nrm[k * 3 + 1] += ny; nrm[k * 3 + 2] += nz; }
  }
  const h = new Float32Array(nv), m = new Float32Array(nv); let hMax = -Infinity, mMin = Infinity, mMax = -Infinity;
  for (let v = 0; v < nv; v++) {
    const l = Math.hypot(nrm[v * 3]!, nrm[v * 3 + 1]!, nrm[v * 3 + 2]!) || 1; nrm[v * 3] /= l; nrm[v * 3 + 1] /= l; nrm[v * 3 + 2] /= l;
    const d: V3 = [pos[v * 3]! - q.origem[0], pos[v * 3 + 1]! - q.origem[1], pos[v * 3 + 2]! - q.origem[2]];
    h[v] = dot(d, q.eixo); m[v] = dot(d, q.mesial); if (h[v]! > hMax) hMax = h[v]!;
    if (h[v]! > 0) { mMin = Math.min(mMin, m[v]!); mMax = Math.max(mMax, m[v]!); }
  }
  const meia = Math.max(1e-6, (mMax - mMin) / 2), centro = (mMax + mMin) / 2;
  const margemBase = p.margemMm * UNIDADE_MM;
  const margemEm = (mm: number): number => { const u = Math.min(1, Math.abs((mm - centro) / meia)); return margemBase + p.curvaMargem * 0.12 * u * u; };
  // triângulos da face vestibular acima da margem
  const manter: number[] = [];
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3]!, b = idx[t * 3 + 1]!, c = idx[t * 3 + 2]!;
    const nx = (nrm[a * 3]! + nrm[b * 3]! + nrm[c * 3]!) / 3, ny = (nrm[a * 3 + 1]! + nrm[b * 3 + 1]! + nrm[c * 3 + 1]!) / 3, nz = (nrm[a * 3 + 2]! + nrm[b * 3 + 2]! + nrm[c * 3 + 2]!) / 3;
    if (dot([nx, ny, nz], q.vestibular) < 0.2) continue;
    const hc = (h[a]! + h[b]! + h[c]!) / 3, mc = (m[a]! + m[b]! + m[c]!) / 3;
    if (hc < margemEm(mc)) continue;
    manter.push(t);
  }
  if (manter.length < 20) return null;
  const mapa = new Map<number, number>(); const usados: number[] = [];
  for (const t of manter) for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]!; if (!mapa.has(v)) { mapa.set(v, usados.length); usados.push(v); } }
  const n = usados.length; const hMin = Math.min(...usados.map((v) => h[v]!)); const faixa = Math.max(1e-6, hMax - hMin);
  const posicoes = new Float32Array(n * 6), cores = new Float32Array(n * 6); let espMin = Infinity, espMax = -Infinity;
  usados.forEach((v, i) => {
    const s = (h[v]! - hMin) / faixa; const mm = espessuraEm(s, p); espMin = Math.min(espMin, mm); espMax = Math.max(espMax, mm);
    for (let k = 0; k < 3; k++) { posicoes[i * 3 + k] = pos[v * 3 + k]! + nrm[v * 3 + k]! * mm * UNIDADE_MM; posicoes[(n + i) * 3 + k] = pos[v * 3 + k]!; }
    const c = p.mapa ? corMapa(mm) : [0.97, 0.95, 0.9]; for (let k = 0; k < 3; k++) { cores[i * 3 + k] = c[k]!; cores[(n + i) * 3 + k] = 0.85; }
  });
  const indices: number[] = []; const arestas = new Map<string, [number, number, number]>();
  for (const t of manter) {
    const f = [0, 1, 2].map((k) => mapa.get(idx[t * 3 + k]!)!) as [number, number, number];
    indices.push(f[0], f[1], f[2]); indices.push(n + f[0], n + f[2], n + f[1]); // frente e verso (verso invertido)
    for (let k = 0; k < 3; k++) { const a = f[k]!, b = f[(k + 1) % 3]!; const ch = a < b ? `${a}_${b}` : `${b}_${a}`; const e = arestas.get(ch); if (e) e[2]++; else arestas.set(ch, [a, b, 1]); }
  }
  const borda: number[] = [];
  for (const [a, b, cont] of arestas.values()) if (cont === 1) { // fecha a lateral entre a face externa e a interna
    indices.push(b, a, n + a, b, n + a, n + b); // parede com sentido OPOSTO ao da aresta da face externa (orientação consistente)
    for (const v of [a, b]) borda.push(posicoes[v * 3]!, posicoes[v * 3 + 1]!, posicoes[v * 3 + 2]!);
  }
  const fechada = [...arestas.values()].every((e) => e[2] <= 2);
  return { posicoes, indices: Uint32Array.from(indices), cores, contorno: Float32Array.from(borda), estatistica: { triangulos: indices.length / 3, vertices: n * 2, espMinMm: espMin, espMaxMm: espMax, alturaMm: (hMax - hMin) / UNIDADE_MM, larguraMm: (mMax - mMin) / UNIDADE_MM, fechada } };
}

export interface AuditoriaMalha {
  triangulos: number; arestas: number; arestasInconsistentes: number; arestasAbertas: number; arestasNaoManifold: number;
  volumeMm3: number; orientacaoExterna: boolean; triangulosDegenerados: number; caixaMm: [number, number, number];
}
/** Auditoria da malha final (1 mm = 0,1 unidade do atlas): cada aresta deve aparecer 1 vez em cada sentido; volume com sinal positivo = normais para fora. */
export function auditarMalha(pos: ArrayLike<number>, idx: ArrayLike<number>): AuditoriaMalha {
  const nt = idx.length / 3; const dir = new Map<string, number>(); let degenerados = 0, vol6 = 0;
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length / 3; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k]!, pos[i * 3 + k]!); mx[k] = Math.max(mx[k]!, pos[i * 3 + k]!); }
  for (let t = 0; t < nt; t++) {
    const f = [idx[t * 3]!, idx[t * 3 + 1]!, idx[t * 3 + 2]!];
    const P = f.map((v) => [pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!]) as [number, number, number][];
    const cx = (P[1]![1] - P[0]![1]) * (P[2]![2] - P[0]![2]) - (P[1]![2] - P[0]![2]) * (P[2]![1] - P[0]![1]);
    const cy = (P[1]![2] - P[0]![2]) * (P[2]![0] - P[0]![0]) - (P[1]![0] - P[0]![0]) * (P[2]![2] - P[0]![2]);
    const cz = (P[1]![0] - P[0]![0]) * (P[2]![1] - P[0]![1]) - (P[1]![1] - P[0]![1]) * (P[2]![0] - P[0]![0]);
    if (Math.hypot(cx, cy, cz) < 1e-12) degenerados++;
    vol6 += P[0]![0] * cx + P[0]![1] * cy + P[0]![2] * cz;
    for (let k = 0; k < 3; k++) { const ch = `${f[k]}_${f[(k + 1) % 3]}`; dir.set(ch, (dir.get(ch) ?? 0) + 1); }
  }
  let inconsistentes = 0, abertas = 0, naoManifold = 0; const vistas = new Set<string>(); let total = 0;
  for (const [ch, c] of dir) {
    const [a, b] = ch.split("_"); const par = [a, b].sort().join("_"); if (vistas.has(par)) continue; vistas.add(par); total++;
    const r = dir.get(`${b}_${a}`) ?? 0;
    if (c === 1 && r === 1) continue; if (c + r === 1) abertas++; else if (c + r === 2) inconsistentes++; else naoManifold++;
  }
  const u3 = 1 / UNIDADE_MM ** 3;
  return { triangulos: nt, arestas: total, arestasInconsistentes: inconsistentes, arestasAbertas: abertas, arestasNaoManifold: naoManifold, volumeMm3: (vol6 / 6) * u3, orientacaoExterna: vol6 > 0, triangulosDegenerados: degenerados, caixaMm: [(mx[0]! - mn[0]!) / UNIDADE_MM, (mx[1]! - mn[1]!) / UNIDADE_MM, (mx[2]! - mn[2]!) / UNIDADE_MM] };
}
