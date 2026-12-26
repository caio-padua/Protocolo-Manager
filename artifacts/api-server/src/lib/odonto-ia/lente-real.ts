// ESTUDO REAL (24/12/2026): geometria da lente a partir do STL REAL da arcada. Nada aqui chama IA, banco ou rede.
//   1) separa os triângulos dos dentes marcados (11 e 21) pelos cortes lidos na vista labial (marcação humana, não segmentação automática);
//   2) mede o que o STL mostra (largura, altura da coroa, profundidade e área da face labial);
//   3) constrói a lente como CASCA FECHADA sobre a face labial real: superfície interna = a do dente; externa = deslocada pela normal com espessura que varia
//      da região cervical ao meio e à borda incisal (3 valores da receita);
//   4) grava o STL, REABRE pelo leitor do servidor e mede de novo (volume, fechamento, espessura amostrada);
//   5) gera as imagens de evidência (mapa de visibilidade frontal, cor = espessura SOLICITADA e não medida, e corte vertical no meio do dente) para o auditor.
// A lente NÃO é peça de fabricação: é estudo. A decisão final é humana.
import { PNG } from "pngjs";
import { combinarVisibilidade, rasterizarTriangulo, VISIBILIDADE } from "./raster-labial";
import { createHash } from "node:crypto";
import type { MalhaLida } from "../odonto/segmentacao-arcada";
import { analisarIntegridade } from "../odonto/integridade-malha";
import { inspecionarStl } from "../odonto/stl-sem-cor";
import { triangulosDoStl } from "../odonto/espessura-stl";
import { paraGlb } from "../odonto-4d/glb";

type V3 = [number, number, number];
type Tri = [V3, V3, V3];

/** Cortes em x (mm do arquivo) lidos NA VISTA LABIAL da arcada superior da ficha 1924 e curva aproximada da margem gengival. Lateralidade (11 à esquerda da imagem) deduzida da orientação do arquivo. */
export interface Marcacao { esq: number; meio: number; dir: number; zMargemBorda: number; zMargemCentro: number }
export const MARCACAO_1924: Readonly<Marcacao> = { esq: -8.2, meio: 0.3, dir: 8.5, zMargemBorda: 9.3, zMargemCentro: 12.7 };
export type Dente = 11 | 21;
export interface Receita { espessuraCervicalMm: number; espessuraMeioMm: number; espessuraIncisalMm: number }
export const LIMITES_RECEITA = { min: 0.2, max: 1.2 } as const;

export interface MedidasDente {
  fdi: number; triangulosDente: number; triangulosLabiais: number; larguraMm: number; alturaCoroaVisivelMm: number; profundidadeLabialMm: number; areaLabialMm2: number;
  zIncisalMm: number; zMargemMm: number; xCentroMm: number; razaoLarguraAltura: number;
}
export interface Regiao { /** 11 ou 21 (corte manual) ou o número provisório de um dente da separação automática */ fdi: number; tris: Tri[]; labiais: Tri[]; zMin: number; zMax: number; yFrente?: number }

const arred = (n: number, c = 3) => Math.round(n * 10 ** c) / 10 ** c;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norma = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Triângulos que pertencem ao dente (corte em x, margem gengival aproximada por parábola em z). */
export function separarDentes(m: MalhaLida, mk: Marcacao = MARCACAO_1924): Record<Dente, Regiao> {
  const r: Record<Dente, Regiao> = { 11: { fdi: 11, tris: [], labiais: [], zMin: Infinity, zMax: -Infinity }, 21: { fdi: 21, tris: [], labiais: [], zMin: Infinity, zMax: -Infinity } };
  for (let i = 0; i < m.n; i++) {
    const o = i * 9, p = m.pos;
    const t: Tri = [[p[o]!, p[o + 1]!, p[o + 2]!], [p[o + 3]!, p[o + 4]!, p[o + 5]!], [p[o + 6]!, p[o + 7]!, p[o + 8]!]];
    const x = (t[0][0] + t[1][0] + t[2][0]) / 3, z = (t[0][2] + t[1][2] + t[2][2]) / 3;
    const fdi: Dente | 0 = x >= mk.esq && x < mk.meio ? 11 : x >= mk.meio && x < mk.dir ? 21 : 0; if (!fdi) continue;
    const xc = fdi === 11 ? (mk.esq + mk.meio) / 2 : (mk.meio + mk.dir) / 2, hw = fdi === 11 ? (mk.meio - mk.esq) / 2 : (mk.dir - mk.meio) / 2;
    const cap = mk.zMargemBorda + (mk.zMargemCentro - mk.zMargemBorda) * (1 - ((x - xc) / hw) ** 2);
    if (z > cap) continue;
    const g = r[fdi]; g.tris.push(t); g.zMin = Math.min(g.zMin, t[0][2], t[1][2], t[2][2]); g.zMax = Math.max(g.zMax, t[0][2], t[1][2], t[2][2]);
    const n = cruz(sub(t[1], t[0]), sub(t[2], t[0])), l = norma(n);
    if (l > 1e-12 && n[1] / l < -0.25) g.labiais.push(t); // face voltada para a frente (frente = -y)
  }
  for (const g of [r[11], r[21]]) { // só a coroa: descarta o que está muito atrás da face mais à frente (palato e dentes de trás aparecem na mesma fatia em x)
    const ys = g.labiais.flatMap((t) => t.map((v) => v[1])).sort((a, b) => a - b); if (!ys.length) continue;
    const yFrente = ys[Math.floor(ys.length * 0.005)]!;
    g.labiais = g.labiais.filter((t) => (t[0][1] + t[1][1] + t[2][1]) / 3 <= yFrente + PROFUNDIDADE_LABIAL_MAX_MM);
    g.tris = g.tris.filter((t) => (t[0][1] + t[1][1] + t[2][1]) / 3 <= yFrente + PROFUNDIDADE_CORONA_MAX_MM);
    g.yFrente = yFrente; g.zMin = Math.min(...g.tris.flatMap((t) => t.map((v) => v[2]))); g.zMax = Math.max(...g.tris.flatMap((t) => t.map((v) => v[2])));
  }
  return r;
}
/** Profundidade (labio-lingual) máxima considerada coroa: incisivo ~ 7 mm; a lente cobre a face labial até 6,5 mm atrás do ponto mais à frente. */
export const PROFUNDIDADE_LABIAL_MAX_MM = 6.5, PROFUNDIDADE_CORONA_MAX_MM = 9;

const areaTri = (t: Tri) => norma(cruz(sub(t[1], t[0]), sub(t[2], t[0]))) / 2;
export function medirDente(g: Regiao): MedidasDente {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, area = 0;
  for (const t of g.labiais) { area += areaTri(t); for (const v of t) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); } }
  if (!g.labiais.length) throw new Error(`dente ${g.fdi}: nenhuma face labial encontrada na marcação`);
  const altura = g.zMax - g.zMin, largura = x1 - x0;
  return { fdi: g.fdi, triangulosDente: g.tris.length, triangulosLabiais: g.labiais.length, larguraMm: arred(largura, 2), alturaCoroaVisivelMm: arred(altura, 2), profundidadeLabialMm: arred(y1 - y0, 2), areaLabialMm2: arred(area, 1), zIncisalMm: arred(g.zMin, 2), zMargemMm: arred(g.zMax, 2), xCentroMm: arred((x0 + x1) / 2, 2), razaoLarguraAltura: arred(largura / altura, 3) };
}

export function validarReceita(r: unknown): { ok: true; receita: Receita } | { ok: false; motivo: string } {
  const o = r as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return { ok: false, motivo: "receita ausente" };
  const campos: Array<keyof Receita> = ["espessuraCervicalMm", "espessuraMeioMm", "espessuraIncisalMm"];
  for (const c of campos) { const v = o[c]; if (typeof v !== "number" || !Number.isFinite(v) || v < LIMITES_RECEITA.min || v > LIMITES_RECEITA.max) return { ok: false, motivo: `${c} = ${String(v)} fora de ${LIMITES_RECEITA.min} a ${LIMITES_RECEITA.max} mm` }; }
  return { ok: true, receita: { espessuraCervicalMm: o.espessuraCervicalMm as number, espessuraMeioMm: o.espessuraMeioMm as number, espessuraIncisalMm: o.espessuraIncisalMm as number } };
}
/** u = 0 na margem cervical, 1 na borda incisal. */
export const espessuraEm = (u: number, r: Receita): number => { const c = Math.max(0, Math.min(1, u)); return c <= 0.5 ? r.espessuraCervicalMm + (r.espessuraMeioMm - r.espessuraCervicalMm) * (c / 0.5) : r.espessuraMeioMm + (r.espessuraIncisalMm - r.espessuraMeioMm) * ((c - 0.5) / 0.5); };

// ---------- construção da casca ----------
const CH = 1e5; const chave = (v: V3) => `${Math.round(v[0] * CH)},${Math.round(v[1] * CH)},${Math.round(v[2] * CH)}`;
export interface Lente { fdi: number; interna: Tri[]; externa: Tri[]; casca: Tri[]; stl: Buffer; glb: Buffer; receita: Receita; contornoArestas: number; triangulosDescartados: number }

export function construirLente(g: Regiao, receita: Receita, nome: string): Lente {
  const idx = new Map<string, number>(), pts: V3[] = [], tri: Array<[number, number, number]> = [];
  const id = (v: V3) => { const k = chave(v); let i = idx.get(k); if (i === undefined) { i = pts.length; idx.set(k, i); pts.push(v); } return i; };
  for (const t of g.labiais) { const a = id(t[0]), b = id(t[1]), c = id(t[2]); if (a !== b && b !== c && a !== c) tri.push([a, b, c]); }
  // limpeza: o scanner deixa arestas compartilhadas por 3+ faces; mantém as duas primeiras de cada aresta e descarta as demais (declarado no resultado)
  let descartados = 0;
  for (let rodada = 0; rodada < 6; rodada++) {
    const por = new Map<number, number[]>();
    tri.forEach(([a, b, c], i) => { for (const [p, q] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) { const k = Math.min(p, q) * 67_108_864 + Math.max(p, q); const l = por.get(k); if (l) l.push(i); else por.set(k, [i]); } });
    const fora = new Set<number>(); for (const l of por.values()) if (l.length > 2) for (const i of l.slice(2)) fora.add(i);
    if (!fora.size) break; descartados += fora.size;
    for (const i of [...fora].sort((x, y) => y - x)) tri.splice(i, 1);
  }
  // vértices "gargalo" (mais de um contorno passando pelo mesmo ponto) quebrariam a parede: remove as faces que tocam o gargalo e repete
  let gargalos = 0;
  for (let rodada = 0; rodada < 12; rodada++) {
    const d = new Set<string>(); for (const [a, b, c] of tri) for (const [p, q] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) d.add(`${p}>${q}`);
    const saindo = new Map<number, number>(); for (const k of d) { const [p, q] = k.split(">").map(Number) as [number, number]; if (!d.has(`${q}>${p}`)) saindo.set(p, (saindo.get(p) ?? 0) + 1); }
    const ruins = new Set<number>(); for (const [v, n] of saindo) if (n > 1) ruins.add(v);
    if (!ruins.size) break; gargalos += ruins.size;
    for (let i = tri.length - 1; i >= 0; i--) if (tri[i]!.some((v) => ruins.has(v))) { tri.splice(i, 1); descartados++; }
  }
  void gargalos;
  const nrm: V3[] = pts.map(() => [0, 0, 0]);
  for (const [a, b, c] of tri) { const n = cruz(sub(pts[b]!, pts[a]!), sub(pts[c]!, pts[a]!)); for (const k of [a, b, c]) { nrm[k]![0] += n[0]; nrm[k]![1] += n[1]; nrm[k]![2] += n[2]; } } // ponderado pela área
  for (const n of nrm) { const l = norma(n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; }
  const alt = g.zMax - g.zMin || 1;
  const ext: V3[] = pts.map((p, i) => { const u = (g.zMax - p[2]) / alt, e = espessuraEm(u, receita); return [p[0] + nrm[i]![0] * e, p[1] + nrm[i]![1] * e, p[2] + nrm[i]![2] * e] as V3; });
  const interna: Tri[] = tri.map(([a, b, c]) => [pts[a]!, pts[c]!, pts[b]!] as Tri); // invertida: normal para dentro do dente
  const externa: Tri[] = tri.map(([a, b, c]) => [ext[a]!, ext[b]!, ext[c]!] as Tri);
  // contorno: aresta dirigida a->b sem a oposta b->a
  const dir = new Map<string, [number, number]>();
  for (const [a, b, c] of tri) for (const [p, q] of [[a, b], [b, c], [c, a]] as Array<[number, number]>) dir.set(`${p}>${q}`, [p, q]);
  const paredes: Tri[] = []; let contorno = 0;
  for (const [k, [a, b]] of dir) { void k; if (dir.has(`${b}>${a}`)) continue; contorno++; paredes.push([ext[b]!, ext[a]!, pts[a]!], [pts[a]!, pts[b]!, ext[b]!]); }
  const casca = [...externa, ...interna, ...paredes];
  return { fdi: g.fdi, interna, externa, casca, stl: stlBinario(casca, `PAX estudo real lente ${nome}`), glb: paraGlb(casca, `lente-${g.fdi}`), receita, contornoArestas: contorno, triangulosDescartados: descartados };
}
export function stlBinario(tris: Tri[], cab: string): Buffer {
  const b = Buffer.alloc(84 + tris.length * 50); b.write(cab.slice(0, 79), 0, "latin1"); b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => { const o = 84 + i * 50; const n = cruz(sub(t[1], t[0]), sub(t[2], t[0])), l = norma(n) || 1; [n[0] / l, n[1] / l, n[2] / l].forEach((c, k) => b.writeFloatLE(c, o + k * 4)); t.forEach((v, j) => v.forEach((c, k) => b.writeFloatLE(c, o + 12 + j * 12 + k * 4))); });
  return b;
}

// ---------- conferência pelo leitor do servidor (REABRE o STL gravado) ----------
export interface ConferenciaLente { stlSha256: string; glbSha256: string; triangulos: number; fechada: boolean; arestasAbertas: number; arestasNaoVariedade: number; degenerados: number; volumeMm3: number; areaExternaMm2: number; espessuraMediaProjetadaMm: number; espessuraMinMm: number; espessuraMaxMm: number; coerenteComReceita: boolean; detalhe: string }
export function conferirLente(l: Lente): ConferenciaLente {
  const ins = inspecionarStl(l.stl); if (ins.formato === "invalido") throw new Error(`STL da lente ${l.fdi} não reabre: ${ins.motivo}`);
  const t = triangulosDoStl(l.stl); if (!t) throw new Error(`triângulos da lente ${l.fdi} ilegíveis`);
  const ig = analisarIntegridade(t);
  let vol = 0; for (let i = 0; i + 8 < t.length; i += 9) { const ax = t[i]!, ay = t[i + 1]!, az = t[i + 2]!, bx = t[i + 3]!, by = t[i + 4]!, bz = t[i + 5]!, cx = t[i + 6]!, cy = t[i + 7]!, cz = t[i + 8]!; vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6; }
  const areaExt = l.externa.reduce((s, x) => s + areaTri(x), 0), areaInt = l.interna.reduce((s, x) => s + areaTri(x), 0), mediaProj = Math.abs(vol) / ((areaExt + areaInt) / 2);
  const us = l.externa.length ? l.receita : l.receita; const vals = [us.espessuraCervicalMm, us.espessuraMeioMm, us.espessuraIncisalMm];
  const mn = Math.min(...vals), mx = Math.max(...vals);
  const coerente = mediaProj >= mn * 0.6 && mediaProj <= mx * 1.4; // volume ÷ área tem de cair na faixa das espessuras pedidas (folga para curvatura)
  return { stlSha256: sha(l.stl), glbSha256: sha(l.glb), triangulos: t.length / 9, fechada: ig.fechada, arestasAbertas: ig.arestasAbertas, arestasNaoVariedade: ig.arestasNaoVariedade, degenerados: ig.degenerados, volumeMm3: arred(Math.abs(vol), 2), areaExternaMm2: arred(areaExt, 1), espessuraMediaProjetadaMm: arred(mediaProj, 3), espessuraMinMm: mn, espessuraMaxMm: mx, coerenteComReceita: coerente,
    detalhe: `${l.triangulosDescartados} triângulos do scanner descartados por aresta compartilhada por 3+ faces; ${l.contornoArestas} arestas de contorno fechadas por parede; STL reaberto: ${ig.fechada ? "malha fechada" : `NÃO fechada (${ig.arestasAbertas} arestas abertas, ${ig.arestasNaoVariedade} compartilhadas por 3+ faces, ${ig.degenerados} triângulos degenerados)`}; volume ÷ área = ${arred(mediaProj, 3)} mm (receita de ${mn} a ${mx} mm).` };
}

// ---------- imagens de evidência ----------
const COR = (t: number): [number, number, number] => { const k = Math.max(0, Math.min(1, (t - LIMITES_RECEITA.min) / (LIMITES_RECEITA.max - LIMITES_RECEITA.min))); return [Math.round(40 + 215 * k), Math.round(90 + 90 * (1 - Math.abs(k - 0.5) * 2)), Math.round(255 - 215 * k)]; };
/** Vista labial: cor por espessura SOLICITADA na receita (não é medição). Profundidade interpolada por pixel e empates explícitos (amarelo = abster). */
export const LEGENDA_MAPA_RECEITA = "VISIBILIDADE ORTOGRAFICA (NAO E MEDICAO REAL DE ESPESSURA); cor por RECEITA solicitada (0,2-1,2 mm); amarelo = empate/abster; cinza = arcada";
export function mapaEspessuraFrontal(m: MalhaLida, lentes: Lente[], regioes: Record<number, Regiao>, epsVisibilidadeMm = 0.05): { png: Buffer; legenda: string } {
  const PX = 22, X0 = -24, X1 = 24, Z0 = -2, Z1 = 14, Y0 = -30, Y1 = -8, W = (X1 - X0) * PX, H = (Z1 - Z0) * PX;
  const grid = { x0: X0, z0: Z0, pxPorMm: PX, width: W, height: H };
  const depthArcada = new Float64Array(W * H).fill(Number.POSITIVE_INFINITY);
  const camadasLente = new Map<number, { depth: Float64Array; shade: Float32Array; rgb: Uint8Array }>();
  const shadeArcada = new Float32Array(W * H);
  for (let i = 0; i < m.n; i++) {
    const o = i * 9, p = m.pos, a: V3 = [p[o]!, p[o + 1]!, p[o + 2]!], b: V3 = [p[o + 3]!, p[o + 4]!, p[o + 5]!], c: V3 = [p[o + 6]!, p[o + 7]!, p[o + 8]!];
    const n = cruz(sub(b, a), sub(c, a)), l = norma(n) || 1, sombra = 0.35 + 0.65 * Math.abs(n[1] / l);
    rasterizarTriangulo([a, b, c], grid, (pt) => {
      if (pt.y < Y0 || pt.y > Y1) return;
      const q = pt.index;
      if (pt.y < depthArcada[q]!) { depthArcada[q] = pt.y; shadeArcada[q] = sombra; }
      else if (pt.y === depthArcada[q]!) shadeArcada[q] = Math.max(shadeArcada[q]!, sombra);
    });
  }
  for (const L of lentes) {
    const g = regioes[L.fdi], alt = g.zMax - g.zMin || 1;
    if (camadasLente.has(L.fdi)) throw new Error("Apenas uma lente por dente/revisão");
    const depthL = new Float64Array(W * H).fill(Infinity), shadeL = new Float32Array(W * H), rgbL = new Uint8Array(W * H * 3);
    camadasLente.set(L.fdi, { depth: depthL, shade: shadeL, rgb: rgbL });
    for (const t of L.externa) {
      const n = cruz(sub(t[1], t[0]), sub(t[2], t[0])), l = norma(n) || 1, sombra = 0.55 + 0.45 * Math.abs(n[1] / l);
      rasterizarTriangulo(t, grid, (pt) => {
        if (pt.y < Y0 || pt.y > Y1) return;
        if (pt.y < depthL[pt.index]!) {
          depthL[pt.index] = pt.y; shadeL[pt.index] = sombra;
          const c3 = COR(espessuraEm((g.zMax - pt.z) / alt, L.receita));
          rgbL[pt.index * 3] = c3[0]; rgbL[pt.index * 3 + 1] = c3[1]; rgbL[pt.index * 3 + 2] = c3[2];
        } else if (pt.y === depthL[pt.index]!) shadeL[pt.index] = Math.max(shadeL[pt.index]!, sombra);
      });
    }
  }
  const depthLente = new Float64Array(W * H).fill(Infinity), rgbLente = new Uint8Array(W * H * 3), shadeLente = new Float32Array(W * H), empateLente = new Uint8Array(W * H);
  // Reduz pelo mínimo e marca empate em segunda passagem, sem depender da ordem das lentes.
  for (const camada of camadasLente.values()) for (let q = 0; q < W * H; q++) if (camada.depth[q]! < depthLente[q]!) { depthLente[q] = camada.depth[q]!; shadeLente[q] = camada.shade[q]!; rgbLente.set(camada.rgb.subarray(3 * q, 3 * q + 3), 3 * q); }
  for (const camada of camadasLente.values()) for (let q = 0; q < W * H; q++) if (Number.isFinite(camada.depth[q]!) && camada.depth[q]! - depthLente[q]! <= epsVisibilidadeMm) empateLente[q]++;
  const vis = combinarVisibilidade(depthLente, depthArcada, epsVisibilidadeMm);
  const png = new PNG({ width: W, height: H });
  for (let q = 0; q < W * H; q++) {
    const off = q * 4, v = vis[q] === VISIBILIDADE.A_NA_FRENTE && empateLente[q]! > 1 ? VISIBILIDADE.EMPATE_ABSTER : vis[q]!;
    if (v === VISIBILIDADE.NENHUM) { png.data[off] = png.data[off + 1] = png.data[off + 2] = 255; }
    else if (v === VISIBILIDADE.A_NA_FRENTE) { const sh = shadeLente[q]!; png.data[off] = Math.round(rgbLente[q * 3]! * sh); png.data[off + 1] = Math.round(rgbLente[q * 3 + 1]! * sh); png.data[off + 2] = Math.round(rgbLente[q * 3 + 2]! * sh); }
    else if (v === VISIBILIDADE.B_NA_FRENTE) { const gr = Math.round(215 * shadeArcada[q]!); png.data[off] = png.data[off + 1] = png.data[off + 2] = gr; }
    else { png.data[off] = 255; png.data[off + 1] = 220; png.data[off + 2] = 0; } // empate/abster (não é medição de espessura)
    png.data[off + 3] = 255;
  }
  return { png: PNG.sync.write(png), legenda: LEGENDA_MAPA_RECEITA };
}
/** Corte vertical (plano x = centro do dente): linha azul = superfície do dente, linha vermelha = superfície externa da lente. Esquerda = interior da boca, direita = face labial; topo = margem gengival. */
export function corteVertical(g: Regiao, l: Lente): { png: Buffer; legenda: string } {
  const PX = 40, W = 20 * PX, alt = g.zMax - g.zMin, H = Math.ceil((alt + 3) * PX), xc = medirDente(g).xCentroMm;
  const png = new PNG({ width: W, height: H }); png.data.fill(255);
  const put = (x: number, y: number, c: [number, number, number]) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const q = (y * W + x) * 4; png.data[q] = c[0]; png.data[q + 1] = c[1]; png.data[q + 2] = c[2]; png.data[q + 3] = 255; };
  const yF = g.yFrente ?? Math.min(...g.tris.flatMap((t) => t.map((v) => v[1])));
  const mapa = (y: number, z: number): [number, number] => [Math.round(W - 3 * PX - (y - yF) * PX), Math.round((g.zMax + 1 - z) * PX)]; // face labial à direita (3 mm de margem), interior da boca à esquerda
  const reta = (a: [number, number], b: [number, number], c: [number, number, number]) => { const n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1); for (let i = 0; i <= n; i++) { const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n), y = Math.round(a[1] + ((b[1] - a[1]) * i) / n); put(x, y, c); put(x + 1, y, c); } };
  const corta = (tris: Tri[], c: [number, number, number]) => { for (const t of tris) { const s: V3[] = []; for (const [p, q] of [[0, 1], [1, 2], [2, 0]] as Array<[number, number]>) { const A = t[p]!, B = t[q]!; if ((A[0] - xc) * (B[0] - xc) < 0) { const k = (xc - A[0]) / (B[0] - A[0]); s.push([xc, A[1] + k * (B[1] - A[1]), A[2] + k * (B[2] - A[2])]); } } if (s.length === 2) reta(mapa(s[0]![1], s[0]![2]), mapa(s[1]![1], s[1]![2]), c); } };
  corta(g.tris, [150, 150, 150]); corta(l.interna, [30, 90, 220]); corta(l.externa, [220, 40, 40]);
  return { png: PNG.sync.write(png), legenda: "corte vertical no meio do dente; cinza = dente inteiro; azul = face labial do dente; vermelho = superfície externa da lente; esquerda = interior da boca, direita = face labial; topo = margem gengival, base = borda incisal" };
}
