// PAXODONTO · ETAPA 2B · MALHAS SINTETICAS DE TESTE (formas de revolucao com resposta conhecida; nao sao anatomia)
// Dente = solido de revolucao fechado. Lente = casca fina cuja face interna e o OFFSET do dente por "folgaMm" (miter no plano do perfil).
import type { Mat16, V3 } from "./geometria";

export type Perfil = [number, number][]; // [raio, z], de baixo para cima
export interface DenteSintetico { vertices: Float64Array; triangulos: Uint32Array; aneis: number[][]; nAng: number; perfil: Perfil }
export interface LenteSintetica { vertices: Float64Array; triangulos: Uint32Array; faceInterna: number[]; aneisInternos: number[][]; margemAnel: number[] }
const rad = (g: number): number => (g * Math.PI) / 180;

/** Tronco de cone com conicidade conhecida: r(z) = r0 - z*tan(graus). Aneis em z = zs. */
export function perfilTronco(conicidadeGraus: number, zs: number[], r0 = 4.5): Perfil { return zs.map((z) => [r0 - z * Math.tan(rad(conicidadeGraus)), z]); }
/** Barril: raio cresce ate o meio e volta (retencao em toda a volta). */
export function perfilBarril(zs: number[], rBase = 4, rMax = 5.2): Perfil { const z0 = zs[0], z1 = zs[zs.length - 1]; return zs.map((z) => [rBase + (rMax - rBase) * Math.sin((Math.PI * (z - z0)) / (z1 - z0)), z]); }

export function denteDeRevolucao(perfil: Perfil, nAng: number): DenteSintetico {
  const v: number[] = [], t: number[] = [], aneis: number[][] = [];
  for (const [r, z] of perfil) { const a: number[] = []; for (let j = 0; j < nAng; j++) { const f = (2 * Math.PI * j) / nAng; a.push(v.length / 3); v.push(r * Math.cos(f), r * Math.sin(f), z); } aneis.push(a); }
  const base = v.length / 3; v.push(0, 0, perfil[0][1]); const topo = v.length / 3; v.push(0, 0, perfil[perfil.length - 1][1]);
  for (let i = 0; i + 1 < aneis.length; i++) for (let j = 0; j < nAng; j++) { const A = aneis[i][j], B = aneis[i][(j + 1) % nAng], C = aneis[i + 1][(j + 1) % nAng], D = aneis[i + 1][j]; t.push(A, B, C, A, C, D); }
  const u = aneis[aneis.length - 1]; for (let j = 0; j < nAng; j++) t.push(u[j], u[(j + 1) % nAng], topo);
  const b = aneis[0]; for (let j = 0; j < nAng; j++) t.push(b[(j + 1) % nAng], b[j], base);
  return { vertices: Float64Array.from(v), triangulos: Uint32Array.from(t), aneis, nAng, perfil };
}

/** Deslocamento (miter) do ponto i do perfil por "g" ao longo da normal externa do perfil. Primeiro ponto usa so o segmento de cima; o ultimo, a tampa. */
function offsetPerfil(perfil: Perfil, i: number, g: number): [number, number] {
  const normal = (a: [number, number], b: [number, number]): [number, number] => { const dr = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dr, dz); return [dz / l, -dr / l]; };
  const ult = perfil.length - 1; const topo: [number, number] = [0, perfil[ult][1]];
  const n2 = normal(perfil[i], i < ult ? perfil[i + 1] : topo);
  const n1 = i > 0 ? normal(perfil[i - 1], perfil[i]) : n2; const k = g / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
  return [perfil[i][0] + k * (n1[0] + n2[0]), perfil[i][1] + k * (n1[1] + n2[1])];
}

/** Lente que cobre do anel "anelInicial" ate o topo. Face interna = offset por folgaMm; casca externa = offset por folgaMm + espessuraMm. */
export function lenteDeOffset(d: DenteSintetico, anelInicial: number, folgaMm: number, espessuraMm = 0.5): LenteSintetica {
  const v: number[] = [], t: number[] = []; const nAng = d.nAng, ult = d.perfil.length - 1;
  const camada = (g: number): { aneis: number[][]; centro: number } => {
    const aneis: number[][] = [];
    for (let i = anelInicial; i <= ult; i++) { const [r, z] = offsetPerfil(d.perfil, i, g); const a: number[] = []; for (let j = 0; j < nAng; j++) { const f = (2 * Math.PI * j) / nAng; a.push(v.length / 3); v.push(r * Math.cos(f), r * Math.sin(f), z); } aneis.push(a); }
    const centro = v.length / 3; v.push(0, 0, d.perfil[ult][1] + g); return { aneis, centro };
  };
  const inter = camada(folgaMm), exter = camada(folgaMm + espessuraMm);
  const faceInterna: number[] = [];
  const quad = (c: { aneis: number[][]; centro: number }, invertido: boolean, marca: boolean): void => {
    const emite = (a: number, b: number, c3: number): void => { if (marca) faceInterna.push(t.length / 3); if (invertido) t.push(a, c3, b); else t.push(a, b, c3); };
    for (let i = 0; i + 1 < c.aneis.length; i++) for (let j = 0; j < nAng; j++) { const A = c.aneis[i][j], B = c.aneis[i][(j + 1) % nAng], C = c.aneis[i + 1][(j + 1) % nAng], D = c.aneis[i + 1][j]; emite(A, B, C); emite(A, C, D); }
    const u = c.aneis[c.aneis.length - 1]; for (let j = 0; j < nAng; j++) emite(u[j], u[(j + 1) % nAng], c.centro);
  };
  quad(inter, true, true); quad(exter, false, false);
  const a = inter.aneis[0], b = exter.aneis[0]; for (let j = 0; j < nAng; j++) { const j2 = (j + 1) % nAng; t.push(a[j], a[j2], b[j2], a[j], b[j2], b[j]); } // parede da margem
  return { vertices: Float64Array.from(v), triangulos: Uint32Array.from(t), faceInterna, aneisInternos: inter.aneis, margemAnel: inter.aneis[0] };
}

/** Linha de fronteira = anel do dente (fechada). */
export function fronteiraDoAnel(d: DenteSintetico, anel: number): V3[] { return d.aneis[anel].map((i) => [d.vertices[3 * i], d.vertices[3 * i + 1], d.vertices[3 * i + 2]] as V3); }

/** Calombo: empurra para o eixo (radial) os vertices da face interna numa faixa de aneis e de angulo. Devolve COPIA. */
export function comCalombo(l: LenteSintetica, nAng: number, aneis: [number, number], anguloGraus: [number, number], mm: number): Float64Array {
  const v = Float64Array.from(l.vertices);
  for (let a = aneis[0]; a <= aneis[1]; a++) for (let j = 0; j < nAng; j++) { const ang = (360 * j) / nAng; if (ang < anguloGraus[0] || ang > anguloGraus[1]) continue; const i = l.aneisInternos[a][j]; const r = Math.hypot(v[3 * i], v[3 * i + 1]); const k = (r - mm) / r; v[3 * i] *= k; v[3 * i + 1] *= k; }
  return v;
}

// ── movimentos rigidos para os testes ──
export function rotacao(eixo: V3, graus: number): number[] {
  const n = Math.hypot(...eixo); const [x, y, z] = [eixo[0] / n, eixo[1] / n, eixo[2] / n]; const c = Math.cos(rad(graus)), s = Math.sin(rad(graus)), k = 1 - c;
  return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, 0, y * x * k + z * s, c + y * y * k, y * z * k - x * s, 0, z * x * k - y * s, z * y * k + x * s, c + z * z * k, 0, 0, 0, 0, 1];
}
export function comTranslacao(m: number[], t: V3): Mat16 { const o = m.slice(); o[3] = t[0]; o[7] = t[1]; o[11] = t[2]; return o; }
export function aplicar(m: Mat16, v: ArrayLike<number>): Float64Array { const o = Float64Array.from(v as ArrayLike<number>); for (let i = 0; i < o.length; i += 3) { const x = o[i], y = o[i + 1], z = o[i + 2]; o[i] = m[0] * x + m[1] * y + m[2] * z + m[3]; o[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; o[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11]; } return o; }
