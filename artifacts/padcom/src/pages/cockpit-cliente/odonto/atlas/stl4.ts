// STL-4 — restauração individual: STL BINÁRIO verdadeiro (mm), leitura independente e pacote ZIP versionado com integridade.
// Não declara imprimível nem aprovado clinicamente: só verifica geometria. Validação de material, equipamento e prova física é do laboratório.
import JSZip from "jszip";
import { UNIDADE_MM } from "./implantes";
import { auditarMalha, type AuditoriaMalha } from "./lenteGeometria";

export interface CabecalhoStl4 { nome: string; fdi: number; versao: number }
export type Tri = [[number, number, number], [number, number, number], [number, number, number]];

/** STL binário: 80 bytes de cabeçalho, uint32 de triângulos, 50 bytes por triângulo. Coordenadas em mm. */
export function exportarStlBinario(h: CabecalhoStl4, pos: ArrayLike<number>, idx: ArrayLike<number>): Uint8Array {
  const n = idx.length / 3; const buf = new ArrayBuffer(84 + 50 * n); const dv = new DataView(buf);
  const txt = `PAX STL-4 ${h.nome} FDI ${h.fdi} v${h.versao} unidade=mm`.slice(0, 79);
  for (let i = 0; i < txt.length; i++) dv.setUint8(i, txt.charCodeAt(i) & 0x7f);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    const P = [0, 1, 2].map((k) => [0, 1, 2].map((c) => pos[idx[t * 3 + k]! * 3 + c]! / UNIDADE_MM)) as Tri;
    const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
    const nn = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; const l = Math.hypot(nn[0]!, nn[1]!, nn[2]!) || 1;
    const o = 84 + 50 * t; [nn[0]! / l, nn[1]! / l, nn[2]! / l, ...P.flat()].forEach((x, k) => dv.setFloat32(o + k * 4, x, true));
    dv.setUint16(o + 48, 0, true);
  }
  return new Uint8Array(buf);
}

export interface LeituraStl { cabecalho: string; triangulos: Tri[]; pos: number[]; idx: number[] }
/** Leitor independente (não reusa o exportador): valida tamanho exato e valores finitos. */
export function lerStlBinario(b: Uint8Array): LeituraStl {
  if (b.length < 84) throw new Error("STL curto demais.");
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); const n = dv.getUint32(80, true);
  if (b.length !== 84 + 50 * n) throw new Error(`STL inconsistente: ${b.length} bytes para ${n} triângulos (esperado ${84 + 50 * n}).`);
  const mapa = new Map<string, number>(), pos: number[] = [], idx: number[] = [], triangulos: Tri[] = [];
  for (let t = 0; t < n; t++) {
    const tri: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const p = [0, 1, 2].map((c) => dv.getFloat32(84 + 50 * t + 12 + k * 12 + c * 4, true));
      if (p.some((x) => !Number.isFinite(x))) throw new Error(`Vértice não numérico no triângulo ${t}.`);
      tri.push(p); const ch = p.map((x) => x.toFixed(4)).join(","); let i = mapa.get(ch); if (i === undefined) { i = pos.length / 3; mapa.set(ch, i); pos.push(...p); } idx.push(i);
    }
    triangulos.push(tri as Tri);
  }
  return { cabecalho: new TextDecoder().decode(b.slice(0, 80)).replace(/\0.*$/, ""), triangulos, pos, idx };
}

const sub = (a: number[], b: number[]): number[] => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cruz = (a: number[], b: number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const pto = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** Möller–Trumbore: segmento p→q atravessa o interior do triângulo? */
function segTri(p: number[], q: number[], t: Tri): boolean {
  const d = sub(q, p), e1 = sub(t[1], t[0]), e2 = sub(t[2], t[0]), h = cruz(d, e2), a = pto(e1, h); if (Math.abs(a) < 1e-12) return false;
  const f = 1 / a, s = sub(p, t[0]), u = f * pto(s, h); if (u < 1e-6 || u > 1 - 1e-6) return false;
  const qq = cruz(s, e1), v = f * pto(d, qq); if (v < 1e-6 || u + v > 1 - 1e-6) return false;
  const tt = f * pto(e2, qq); return tt > 1e-6 && tt < 1 - 1e-6;
}
/** Auto-interseções (mesmo critério da busca exaustiva): arestas contra triângulos que não compartilham vértice.
 *  Aceleração por grade uniforme: cada aresta só testa os triângulos das células que sua caixa toca. Resultado idêntico ao exaustivo (testado). */
export function contarAutoInterseccoes(l: LeituraStl, exaustivo = false): number {
  const n = l.idx.length / 3; let c = 0; const P = (i: number): number[] => [l.pos[i * 3]!, l.pos[i * 3 + 1]!, l.pos[i * 3 + 2]!];
  const tv = (b: number): number[] => [l.idx[b * 3]!, l.idx[b * 3 + 1]!, l.idx[b * 3 + 2]!];
  if (exaustivo || n < 64) {
    for (let a = 0; a < n; a++) for (let k = 0; k < 3; k++) {
      const i = l.idx[a * 3 + k]!, j = l.idx[a * 3 + (k + 1) % 3]!; if (i > j) continue;
      for (let b = 0; b < n; b++) { if (b === a) continue; const vs = tv(b); if (vs.includes(i) || vs.includes(j)) continue; if (segTri(P(i), P(j), l.triangulos[b]!)) c++; }
    }
    return c;
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < l.pos.length / 3; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k]!, l.pos[i * 3 + k]!); mx[k] = Math.max(mx[k]!, l.pos[i * 3 + k]!); }
  const dim = Math.max(2, Math.min(48, Math.round(Math.cbrt(n / 2)))); const ext = [0, 1, 2].map((k) => Math.max(1e-9, mx[k]! - mn[k]!));
  const cel = (v: number, k: number): number => Math.min(dim - 1, Math.max(0, Math.floor(((v - mn[k]!) / ext[k]!) * dim)));
  const grade = new Map<number, number[]>(); const chave = (x: number, y: number, z: number): number => (x * dim + y) * dim + z;
  for (let t = 0; t < n; t++) {
    const T = l.triangulos[t]!; const lo = [0, 1, 2].map((k) => cel(Math.min(T[0][k]!, T[1][k]!, T[2][k]!), k)), hi = [0, 1, 2].map((k) => cel(Math.max(T[0][k]!, T[1][k]!, T[2][k]!), k));
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) { const ch = chave(x, y, z); const g = grade.get(ch); if (g) g.push(t); else grade.set(ch, [t]); }
  }
  for (let a = 0; a < n; a++) for (let k = 0; k < 3; k++) {
    const i = l.idx[a * 3 + k]!, j = l.idx[a * 3 + (k + 1) % 3]!; if (i > j) continue;
    const pi = P(i), pj = P(j); const lo = [0, 1, 2].map((q) => cel(Math.min(pi[q]!, pj[q]!), q)), hi = [0, 1, 2].map((q) => cel(Math.max(pi[q]!, pj[q]!), q)); const vistos = new Set<number>();
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) for (const b of grade.get(chave(x, y, z)) ?? []) {
      if (b === a || vistos.has(b)) continue; vistos.add(b); const vs = tv(b); if (vs.includes(i) || vs.includes(j)) continue; if (segTri(pi, pj, l.triangulos[b]!)) c++;
    }
  }
  return c;
}
export interface RelatorioReleitura {
  triangulos: number; auditoria: AuditoriaMalha; autoInterseccoes: number | "nao_verificado"; caixaMm: [number, number, number]; cabecalho: string;
  aprovadoGeometria: boolean; motivos: string[];
}
/** Releitura da peça efetivamente baixada. Aprovação aqui = geometria íntegra, nunca "imprimível" nem "aprovado clinicamente". */
export function relerPeca(b: Uint8Array, limiteInterseccao = 400000): RelatorioReleitura {
  const l = lerStlBinario(b); const a = auditarMalha(l.pos.map((x) => x * UNIDADE_MM), l.idx); const motivos: string[] = [];
  const ai = l.idx.length / 3 <= limiteInterseccao ? contarAutoInterseccoes(l) : "nao_verificado";
  if (a.arestasInconsistentes) motivos.push(`${a.arestasInconsistentes} arestas com orientação inconsistente`);
  if (a.arestasAbertas) motivos.push(`${a.arestasAbertas} arestas abertas (buracos)`);
  if (a.arestasNaoManifold) motivos.push(`${a.arestasNaoManifold} arestas não-manifold`);
  if (a.triangulosDegenerados) motivos.push(`${a.triangulosDegenerados} triângulos degenerados`);
  if (!a.orientacaoExterna) motivos.push("normais voltadas para dentro (volume negativo)");
  if (ai === "nao_verificado") motivos.push("auto-interseção não verificada (malha grande)"); else if (ai > 0) motivos.push(`${ai} auto-interseções`);
  return { triangulos: a.triangulos, auditoria: a, autoInterseccoes: ai, caixaMm: a.caixaMm, cabecalho: l.cabecalho, aprovadoGeometria: motivos.length === 0, motivos };
}

export async function sha256Hex(b: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", b.slice().buffer as ArrayBuffer); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export interface ParametrosStl4 { material: string; espCervicalMm: number; espMediaMm: number; espIncisalMm: number; margemMm: number; curvaMargem: number; [k: string]: unknown }
export interface ManifestoStl4 {
  tipo: "STL-4"; fdi: number; versao: number; unidade: "mm"; orientacao: string; origem: string; arquivo: string; sha256: string; triangulos: number;
  caixaMm: [number, number, number]; volumeMm3: number; parametros: ParametrosStl4; espaco: unknown; avisoClinico: string; geradoEm: string;
}
export const AVISO_STL4 = "Arquivo sintético para conferência. Não declarado imprimível nem aprovado clinicamente: exige validação de material, equipamento, processo e prova física pelo laboratório.";
/** ZIP versionado: STL binário + manifesto (medidas, mm, orientação, origem, parâmetros, SHA-256). */
export async function empacotarStl4(h: CabecalhoStl4, stl: Uint8Array, parametros: ParametrosStl4, espaco: unknown, geradoEm: string): Promise<{ zip: Uint8Array; manifesto: ManifestoStl4 }> {
  const rel = relerPeca(stl); const arquivo = `STL-4_FDI${h.fdi}_v${h.versao}.stl`;
  const manifesto: ManifestoStl4 = { tipo: "STL-4", fdi: h.fdi, versao: h.versao, unidade: "mm", orientacao: "Y para cima (incisal), +Z vestibular, +X mesial do lado esquerdo do paciente; normais para fora", origem: "gerada a partir da malha do dente do atlas (referência); original preservado", arquivo, sha256: await sha256Hex(stl), triangulos: rel.triangulos, caixaMm: rel.caixaMm, volumeMm3: rel.auditoria.volumeMm3, parametros, espaco, avisoClinico: AVISO_STL4, geradoEm };
  const z = new JSZip(); z.file(arquivo, stl); z.file("manifesto.json", JSON.stringify(manifesto, null, 1));
  return { zip: await z.generateAsync({ type: "uint8array", compression: "DEFLATE" }), manifesto };
}
/** Reabre o ZIP e confere a integridade (SHA-256 do STL contra o manifesto). */
export async function verificarPacoteStl4(zip: Uint8Array): Promise<{ ok: boolean; manifesto: ManifestoStl4; relatorio: RelatorioReleitura; motivo?: string }> {
  const z = await JSZip.loadAsync(zip); const mf = JSON.parse(await z.file("manifesto.json")!.async("string")) as ManifestoStl4;
  const stl = await z.file(mf.arquivo)!.async("uint8array"); const relatorio = relerPeca(stl);
  if ((await sha256Hex(stl)) !== mf.sha256) return { ok: false, manifesto: mf, relatorio, motivo: "SHA-256 não confere: arquivo alterado." };
  return { ok: relatorio.aprovadoGeometria, manifesto: mf, relatorio, motivo: relatorio.aprovadoGeometria ? undefined : relatorio.motivos.join("; ") };
}
