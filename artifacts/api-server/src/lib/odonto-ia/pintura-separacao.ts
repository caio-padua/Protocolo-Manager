// PAX PINTURA DA ARCADA — passo 4: nova separação dente x gengiva usando o TECIDO pintado, sem tocar em separarDentes (o corte manual continua existindo e é a linha de comparação).
// Regra: o triângulo é do dente 11/21 se está na faixa em x do dente (mesmos cortes gravados) E o tecido pintado é esmalte/cervical.
// Triângulo sem voto ou sem maioria (nenhuma vista o enxergou com clareza) NÃO entra por palpite: cai na regra antiga (parábola) e é CONTADO à parte.
import type { MalhaLida } from "../odonto/segmentacao-arcada";
import { MARCACAO_1924, PROFUNDIDADE_CORONA_MAX_MM, PROFUNDIDADE_LABIAL_MAX_MM, type Dente, type Marcacao, type Regiao } from "./lente-real";
import { TECIDO } from "./pintura-classificar";

type V3 = [number, number, number]; type Tri = [V3, V3, V3];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export interface FonteTriangulos { pintados: number; regraAntigaPorFaltaDeVoto: number; excluidosPorGengivaPintada: number }
export function separarDentesPintados(m: MalhaLida, tecido: Uint8Array, mk: Marcacao = MARCACAO_1924): { regioes: Record<Dente, Regiao>; fonte: Record<Dente, FonteTriangulos> } {
  const r: Record<Dente, Regiao> = { 11: { fdi: 11, tris: [], labiais: [], zMin: Infinity, zMax: -Infinity }, 21: { fdi: 21, tris: [], labiais: [], zMin: Infinity, zMax: -Infinity } };
  const fonte: Record<Dente, FonteTriangulos> = { 11: { pintados: 0, regraAntigaPorFaltaDeVoto: 0, excluidosPorGengivaPintada: 0 }, 21: { pintados: 0, regraAntigaPorFaltaDeVoto: 0, excluidosPorGengivaPintada: 0 } };
  for (let i = 0; i < m.n; i++) {
    const o = i * 9, p = m.pos;
    const t: Tri = [[p[o]!, p[o + 1]!, p[o + 2]!], [p[o + 3]!, p[o + 4]!, p[o + 5]!], [p[o + 6]!, p[o + 7]!, p[o + 8]!]];
    const x = (t[0][0] + t[1][0] + t[2][0]) / 3, z = (t[0][2] + t[1][2] + t[2][2]) / 3;
    const fdi: Dente | 0 = x >= mk.esq && x < mk.meio ? 11 : x >= mk.meio && x < mk.dir ? 21 : 0; if (!fdi) continue;
    const tc = tecido[i]!;
    if (tc === TECIDO.gengiva) { fonte[fdi].excluidosPorGengivaPintada++; continue; }
    if (tc === TECIDO.esmalte || tc === TECIDO.cervical) fonte[fdi].pintados++;
    else { // sem voto/maioria: regra antiga, contada
      const xc = fdi === 11 ? (mk.esq + mk.meio) / 2 : (mk.meio + mk.dir) / 2, hw = fdi === 11 ? (mk.meio - mk.esq) / 2 : (mk.dir - mk.meio) / 2;
      if (z > mk.zMargemBorda + (mk.zMargemCentro - mk.zMargemBorda) * (1 - ((x - xc) / hw) ** 2)) continue;
      fonte[fdi].regraAntigaPorFaltaDeVoto++;
    }
    const g = r[fdi]; g.tris.push(t); g.zMin = Math.min(g.zMin, t[0][2], t[1][2], t[2][2]); g.zMax = Math.max(g.zMax, t[0][2], t[1][2], t[2][2]);
    const n = cruz(sub(t[1], t[0]), sub(t[2], t[0])), l = Math.hypot(n[0], n[1], n[2]);
    if (l > 1e-12 && n[1] / l < -0.25) g.labiais.push(t);
  }
  for (const g of [r[11], r[21]]) { // mesmo recorte de coroa do separarDentes: descarta palato e dentes de trás que aparecem na mesma fatia em x
    const ys = g.labiais.flatMap((t) => t.map((v) => v[1])).sort((a, b) => a - b); if (!ys.length) continue;
    const yFrente = ys[Math.floor(ys.length * 0.005)]!;
    g.labiais = g.labiais.filter((t) => (t[0][1] + t[1][1] + t[2][1]) / 3 <= yFrente + PROFUNDIDADE_LABIAL_MAX_MM);
    g.tris = g.tris.filter((t) => (t[0][1] + t[1][1] + t[2][1]) / 3 <= yFrente + PROFUNDIDADE_CORONA_MAX_MM);
    g.yFrente = yFrente; g.zMin = Math.min(...g.tris.flatMap((t) => t.map((v) => v[2]))); g.zMax = Math.max(...g.tris.flatMap((t) => t.map((v) => v[2])));
  }
  return { regioes: r, fonte };
}
