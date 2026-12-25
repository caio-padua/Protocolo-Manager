/** DIAGNÓSTICO (leitura): por que a lente do 21 tem espessura amostral de 0,02 mm na borda incisal e 3,0 mm no meio? Não grava nada. */
import { db, pool } from "@workspace/db"; import { sql } from "drizzle-orm";
import { armazenamentoPadrao } from "../../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../../lib/odonto/odonto-servico";
import { lerStlBinario } from "../../lib/odonto/segmentacao-arcada";
import { construirLente, separarDentes, validarReceita, type Dente } from "../../lib/odonto-ia/lente-real";
type V = [number, number, number]; type T = [V, V, V];
const sub = (a: V, b: V): V => [a[0]-b[0], a[1]-b[1], a[2]-b[2]], cr = (a: V, b: V): V => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]], dot = (a: V, b: V) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2], nrm = (a: V) => Math.hypot(...a);
function mt(o: V, d: V, t: T): number | null { const e1 = sub(t[1], t[0]), e2 = sub(t[2], t[0]), p = cr(d, e2), det = dot(e1, p); if (Math.abs(det) < 1e-12) return null; const s = sub(o, t[0]), u = dot(s, p) / det; if (u < 0 || u > 1) return null; const q = cr(s, e1), v = dot(d, q) / det; if (v < 0 || u + v > 1) return null; const tt = dot(e2, q) / det; return tt > 1e-4 ? tt : null; }
const exec = (q: any) => db.execute(q) as any;
try {
  const e = (await exec(sql`SELECT e.entradas, e.medidas FROM odonto_estudos_reais e WHERE e.id = 10`)).rows[0];
  const stl = await lerArquivoExame(exec, armazenamentoPadrao(), 5, e.entradas.stl.exameId);
  const mal = lerStlBinario(stl.bytes), reg = separarDentes(mal);
  const out: any = {};
  for (const d of [11, 21] as Dente[]) {
    const v = validarReceita(e.medidas.receitas[String(d)]); if (!v.ok) throw new Error("receita");
    const g = reg[d], L = construirLente(g, v.receita, `diag ${d}`);
    // 1) saúde da malha de origem (faces labiais)
    const areas = g.labiais.map((t) => nrm(cr(sub(t[1], t[0]), sub(t[2], t[0]))) / 2), maxLado = g.labiais.map((t) => Math.max(nrm(sub(t[0], t[1])), nrm(sub(t[1], t[2])), nrm(sub(t[2], t[0]))));
    const fino = g.labiais.filter((_, i) => areas[i]! < 1e-4).length, esguio = g.labiais.filter((t, i) => areas[i]! > 0 && (maxLado[i]! ** 2) / (2 * areas[i]!) > 40).length;
    // 2) interna -> externa por raio, com identificação do triângulo atingido
    const chv = (q: V) => q.map((x) => Math.round(x * 1e5)).join();
    const arestas = new Map<string, { a: V; b: V; twin: boolean }>();
    for (const t of L.interna) for (const [p, q] of [[0, 1], [1, 2], [2, 0]] as Array<[number, number]>) { const k = `${chv(t[p]!)}>${chv(t[q]!)}`, r = `${chv(t[q]!)}>${chv(t[p]!)}`; arestas.set(k, { a: t[p]!, b: t[q]!, twin: false }); const o = arestas.get(r); if (o) { o.twin = true; arestas.get(k)!.twin = true; } }
    const borda: V[] = [...arestas.values()].filter((x) => !x.twin).flatMap((x) => [x.a, x.b]);
    const dBorda = (c: V) => { let m = Infinity; for (const q of borda) { const dd = nrm(sub(c, q)); if (dd < m) m = dd; } return m; };
    const semD: number[] = [], intV: number[] = [];
    const n = L.interna.length, hist = { lt01: 0, lt05: 0, gt15: 0, ok: 0, semHit: 0 }; const ruins: any[] = [];
    const vizinha = (i: number, j: number) => { const a = new Set(L.externa[i]!.map((p) => p.join())); return L.externa[j]!.some((p) => a.has(p.join())); };
    for (let i = 0; i < n; i++) {
      const t = L.interna[i]!, nr = cr(sub(t[1], t[0]), sub(t[2], t[0])), l = nrm(nr); if (l < 1e-12) continue;
      const dir: V = [-nr[0]/l, -nr[1]/l, -nr[2]/l], c: V = [(t[0][0]+t[1][0]+t[2][0])/3, (t[0][1]+t[1][1]+t[2][1])/3, (t[0][2]+t[1][2]+t[2][2])/3];
      let best = Infinity, bj = -1; for (let j = 0; j < n; j++) { const h = mt(c, dir, L.externa[j]!); if (h !== null && h < best) { best = h; bj = j; } }
      if (bj < 0) { hist.semHit++; semD.push(dBorda(c)); continue; }
      if (dBorda(c) > 1) intV.push(best);
      if (best < 0.1) hist.lt01++; else if (best < 0.2) hist.lt05++; if (best > 1.5) hist.gt15++; if (best >= 0.2 && best <= 1.5) hist.ok++;
      if (best < 0.1 || best > 1.5) { ruins.push({ dBordaMm: +dBorda(c).toFixed(2), face: i, atingida: bj, mm: +best.toFixed(3), mesmaFace: bj === i, vizinha: bj !== i && vizinha(i, bj), z: +c[2].toFixed(2), x: +c[0].toFixed(2), anguloEntreNormaisGraus: +(Math.acos(Math.max(-1, Math.min(1, dot(dir, (() => { const q = L.externa[bj]!, m = cr(sub(q[1], q[0]), sub(q[2], q[0])), k = nrm(m) || 1; return [m[0]/k, m[1]/k, m[2]/k] as V; })())))) * 180 / Math.PI).toFixed(0) }); }
    }
    const dAll: number[] = []; for (let i = 0; i < n; i += 7) { const t = L.interna[i]!; dAll.push(dBorda([(t[0][0]+t[1][0]+t[2][0])/3, (t[0][1]+t[1][1]+t[2][1])/3, (t[0][2]+t[1][2]+t[2][2])/3])); } dAll.sort((a, b) => a - b); const dR = ruins.map((r) => r.dBordaMm).sort((a: number, b: number) => a - b);
    intV.sort((a, b) => a - b); out[d] = { semHitAte1mmDaBorda: semD.filter((x) => x <= 1).length, semHitTotal: semD.length, interior: { faces: intV.length, min: +intV[0]!.toFixed(3), p5: +intV[Math.floor(intV.length*0.05)]!.toFixed(3), mediana: +intV[Math.floor(intV.length/2)]!.toFixed(3), p95: +intV[Math.floor(intV.length*0.95)]!.toFixed(3), max: +intV[intV.length-1]!.toFixed(3) }, distanciaBordaMedianaTodasAsFaces: +dAll[Math.floor(dAll.length / 2)]!.toFixed(2), distanciaBordaMedianaDasRuins: dR.length ? dR[Math.floor(dR.length / 2)] : null, ruinsAte1mmDaBorda: dR.filter((x: number) => x <= 1).length, labiais: g.labiais.length, lenteFaces: n, triangulosMuitoPequenos: fino, triangulosEsguios: esguio, contorno: L.contornoArestas, descartados: L.triangulosDescartados, faixa: hist, ruinsAmostra: ruins.filter((r) => r.mm < 0.2).slice(0, 8), ruinsTotal: ruins.length, ruinsPorTipo: { mesmaFace: ruins.filter((r) => r.mesmaFace).length, vizinha: ruins.filter((r) => r.vizinha).length, distante: ruins.filter((r) => !r.mesmaFace && !r.vizinha).length } };
  }
  console.log(JSON.stringify(out, null, 1));
} finally { await pool.end(); }
