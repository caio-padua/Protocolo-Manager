// Geometria pura da Linha Única: comprimento, tangente/normal, curvatura, auto-interseção e impressão estável.
export interface P2 { u: number; v: number }
export interface P3 extends P2 { z: number }

export const arred = (x: number, casas = 6): number => { const f = 10 ** casas; const r = Math.round(x * f) / f; return Object.is(r, -0) ? 0 : r; };

/** JSON canônico: chaves ordenadas e números arredondados (mesmo estado = mesma impressão). */
export function canonico(v: unknown): string {
  if (v === null || typeof v !== "object") return typeof v === "number" ? String(arred(v, 6)) : JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonico).join(",") + "]";
  const o = v as Record<string, unknown>;
  return "{" + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ":" + canonico(o[k])).join(",") + "}";
}

/** Impressão de 14 caracteres hexadecimais (cyrb53). Serve para comparar estados; o servidor usa SHA-256 para o que grava. */
export function impressao(v: unknown): string {
  const s = canonico(v);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

export const dist3 = (a: P3, b: P3): number => Math.hypot(a.u - b.u, a.v - b.v, a.z - b.z);
export function comprimento3D(p: P3[]): number { let s = 0; for (let i = 1; i < p.length; i++) s += dist3(p[i - 1]!, p[i]!); return s; }

/** Tangente unitária no plano (u, v) no índice i (diferença central; nas pontas, a diferença lateral). */
export function tangente2D(p: P2[], i: number): [number, number] {
  const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!;
  const du = b.u - a.u, dv = b.v - a.v, n = Math.hypot(du, dv);
  return n === 0 ? [1, 0] : [du / n, dv / n];
}
/** Normal unitária (perpendicular à curva no plano u,v) orientada para o lado INCISAL (v positivo). */
export function normal2D(p: P2[], i: number): [number, number] {
  const [tu, tv] = tangente2D(p, i);
  let nu = -tv, nv = tu;
  if (nv < 0) { nu = -nu; nv = -nv; }
  if (nv === 0 && nu < 0) { nu = -nu; }
  return [nu, nv];
}

/** Curvatura de Menger (1/mm) de três pontos no plano (u, v). */
export function curvaturaMenger(a: P2, b: P2, c: P2): number {
  const ab = Math.hypot(b.u - a.u, b.v - a.v), bc = Math.hypot(c.u - b.u, c.v - b.v), ca = Math.hypot(a.u - c.u, a.v - c.v);
  const area2 = Math.abs((b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v));
  const den = ab * bc * ca;
  return den === 0 ? 0 : (2 * area2) / den;
}
export function curvaturas(p: P2[]): number[] { const r: number[] = []; for (let i = 1; i < p.length - 1; i++) r.push(curvaturaMenger(p[i - 1]!, p[i]!, p[i + 1]!)); return r; }
/** Virada (graus) em cada ponto interior: ângulo entre o trecho que chega e o que sai, no plano (u, v). */
export function viradas(p: P2[]): number[] {
  const r: number[] = [];
  for (let i = 1; i < p.length - 1; i++) {
    const a1 = Math.atan2(p[i]!.v - p[i - 1]!.v, p[i]!.u - p[i - 1]!.u), a2 = Math.atan2(p[i + 1]!.v - p[i]!.v, p[i + 1]!.u - p[i]!.u);
    let d = Math.abs(a2 - a1); if (d > Math.PI) d = 2 * Math.PI - d;
    r.push((d * 180) / Math.PI);
  }
  return r;
}
export const viradaMaxima = (p: P2[]): number => viradas(p).reduce((m, x) => Math.max(m, x), 0);
export function curvaturaMaxima(p: P2[]): number { return curvaturas(p).reduce((m, x) => Math.max(m, x), 0); }

function cruza(a: P2, b: P2, c: P2, d: P2): boolean {
  const o = (p: P2, q: P2, r: P2) => (q.u - p.u) * (r.v - p.v) - (q.v - p.v) * (r.u - p.u);
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
/** Primeiro par de segmentos NÃO adjacentes que se cruzam, ou null. */
export function autoInterseccao(p: P2[]): [number, number] | null {
  for (let i = 0; i < p.length - 1; i++) for (let j = i + 2; j < p.length - 1; j++) if (cruza(p[i]!, p[i + 1]!, p[j]!, p[j + 1]!)) return [i, j];
  return null;
}
export const finito = (...xs: number[]): boolean => xs.every((x) => Number.isFinite(x));
export const limitar = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
