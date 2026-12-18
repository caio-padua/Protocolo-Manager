// Geometria 3D ILUSTRATIVA (não clínica) do Cara e Coroa. Funções puras, sem React, testáveis.
export interface ParamLente { larguraMm: number; comprimentoMm: number; espessuraIncisalMm: number; espessuraMeioMm: number; espessuraCervicalMm: number; margemDistalMm: number }
export const MIN_ESP = 0.05;
const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** Casca de lente: superfície vestibular curva + face interna recuada pela espessura local; bordas fechadas por faixas. */
export function geometriaLente(p: Partial<Record<keyof ParamLente, unknown>>, nu = 14, nv = 18) {
  const w = Math.max(1, num(p.larguraMm, 8.5)) + Math.max(0, num(p.margemDistalMm, 0));
  const h = Math.max(1, num(p.comprimentoMm, 10));
  const ti = Math.max(MIN_ESP, num(p.espessuraIncisalMm, 0.5)), tm = Math.max(MIN_ESP, num(p.espessuraMeioMm, 0.4)), tc = Math.max(MIN_ESP, num(p.espessuraCervicalMm, 0.3));
  const esp = (v: number) => (v < 0.5 ? tc + (tm - tc) * (v / 0.5) : tm + (ti - tm) * ((v - 0.5) / 0.5));
  const pos: number[] = [], idx: number[] = [];
  const bulge = 1.2;
  const ponto = (u: number, v: number, dentro: boolean) => {
    const x = (u - 0.5) * w, y = (v - 0.5) * h;
    const z = bulge * Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(Math.PI * v)) - (dentro ? esp(v) : 0);
    return [x, y, z] as const;
  };
  for (const dentro of [false, true]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...ponto(i / nu, j / nv, dentro));
  const n = (nu + 1) * (nv + 1), at = (b: number, i: number, j: number) => b * n + j * (nu + 1) + i;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    idx.push(at(0, i, j), at(0, i + 1, j), at(0, i + 1, j + 1), at(0, i, j), at(0, i + 1, j + 1), at(0, i, j + 1));
    idx.push(at(1, i, j), at(1, i + 1, j + 1), at(1, i + 1, j), at(1, i, j), at(1, i, j + 1), at(1, i + 1, j + 1));
  }
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  for (let i = 0; i < nu; i++) { quad(at(0, i, 0), at(1, i, 0), at(1, i + 1, 0), at(0, i + 1, 0)); quad(at(0, i + 1, nv), at(1, i + 1, nv), at(1, i, nv), at(0, i, nv)); }
  for (let j = 0; j < nv; j++) { quad(at(0, 0, j + 1), at(1, 0, j + 1), at(1, 0, j), at(0, 0, j)); quad(at(0, nu, j), at(1, nu, j), at(1, nu, j + 1), at(0, nu, j + 1)); }
  return { posicoes: pos, indices: idx, largura: w, altura: h };
}

/** Posição ilustrativa de cada dente do sorriso (FDI 16..26) sobre um arco. */
export const ARCO = [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26];
export function posicaoDente(fdi: number) {
  const i = ARCO.indexOf(fdi); if (i < 0) throw new Error(`Dente ${fdi} fora do arco ilustrativo`);
  const t = ((i - 5.5) / 5.5) * 1.05; // -1.05..1.05 rad
  const R = 34;
  const front = fdi % 10 <= 3;
  return { x: R * Math.sin(t), z: R * (1 - Math.cos(t)) * -1 + R * 0, rot: -t, larg: front ? 8.4 : 9.4, alt: front ? 10.4 : 8.2, prof: front ? 7 : 9 };
}
export const camera = (az: number, el: number, dist: number) => {
  const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
  return [dist * Math.sin(a) * Math.cos(e), dist * Math.sin(e), dist * Math.cos(a) * Math.cos(e)] as [number, number, number];
};
