// ETAPA 3 — QUAIS DENTES EXISTEM NA ARCADA REAL. Fonte única da lista de dentes separados do STL real do cliente.
// Dois tipos de dente, nunca misturados:
//   "manual"      = 11 e 21, separados pelos cortes em x lidos pelo Dr. Caio na vista labial (marcação humana, MARCACAO_1924);
//   "automatica"  = grupos do separador geométrico (segmentarArcada) que são ESTIMADOS e de largura compatível com UM dente (id "A<índice>").
// O número FDI (sistema de numeração dentária internacional) do separador automático é só PROVISÓRIO: o STL não informa lateralidade e o grupo central
// do STL real junta vários incisivos, o que desloca a contagem. Por isso o identificador do dente é "11", "21" ou "A<n>", nunca um FDI presumido.
// Grupo "incerto" ou largo demais NÃO é dente separado: vai para naoSeparados com o motivo. Nada aqui chama IA, banco ou rede.
import { segmentarArcada, type Arcada, type MalhaLida, type ResultadoSeg } from "../odonto/segmentacao-arcada";
import { separarDentes, type Regiao } from "./lente-real";

type V3 = [number, number, number]; type Tri = [V3, V3, V3];
/** Maior largura (mm) aceita para um grupo ser tratado como UM dente (molar superior ~ 11 a 12 mm). Acima disso há dentes unidos. */
export const LARGURA_MAX_UM_DENTE_MM = 13;
/** Menor largura (mm) aceita para um grupo ser tratado como UM dente (incisivo inferior ~ 5 mm). Abaixo disso é pedaço de dente cortado em dois pelo separador. */
export const LARGURA_MIN_UM_DENTE_MM = 4.5;
/** Ids aceitos pelas rotas da pintura (STL superior): 11 e 21 (corte manual) ou A<n> (automático superior). */
export const ID_DENTE = /^(11|21|A\d{1,2})$/;
/** Ids de qualquer arcada: B<n> = automático da arcada INFERIOR (lower.stl). */
export const ID_DENTE_QUALQUER_ARCADA = /^(11|21|[AB]\d{1,2})$/;

export interface DenteReal {
  id: string; origem: "manual" | "automatica"; fdiProvisorio: number | null; fdiConfirmado: false; indiceAuto: number | null;
  triangulos: number; larguraMm: number; confianca: "humana" | "alta" | "media" | "baixa"; regiao: Regiao; /** posição no arquivo STL de cada triângulo do dente (só na separação automática) */ indicesTriangulos: number[] | null;
}
export interface DenteNaoSeparado { id: string; fdiProvisorio: number | null; indiceAuto: number; triangulos: number; larguraMm: number; estado: string; motivo: string }
export interface ArcadaReal { dentes: DenteReal[]; naoSeparados: DenteNaoSeparado[]; seg: ResultadoSeg; avisos: string[] }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tri = (m: MalhaLida, i: number): Tri => { const p = m.pos, o = i * 9; return [[p[o]!, p[o + 1]!, p[o + 2]!], [p[o + 3]!, p[o + 4]!, p[o + 5]!], [p[o + 6]!, p[o + 7]!, p[o + 8]!]]; };

/** Região de um dente da separação automática. Face "labial" = a que olha para FORA do centro da arcada (vale para incisivo, canino e pré-molar; não depende de a frente ser -y). */
export function montarRegiaoAuto(m: MalhaLida, idx: number[], centroArcada: [number, number], fdi: number): Regiao {
  const tris: Tri[] = [], labiais: Tri[] = []; let zMin = Infinity, zMax = -Infinity, cx = 0, cy = 0;
  for (const i of idx) { const t = tri(m, i); tris.push(t); cx += (t[0][0] + t[1][0] + t[2][0]) / 3; cy += (t[0][1] + t[1][1] + t[2][1]) / 3; for (const v of t) { zMin = Math.min(zMin, v[2]); zMax = Math.max(zMax, v[2]); } }
  cx /= idx.length; cy /= idx.length;
  const ox = cx - centroArcada[0], oy = cy - centroArcada[1], lo = Math.hypot(ox, oy) || 1;
  for (const t of tris) { const n = cruz(sub(t[1], t[0]), sub(t[2], t[0])), l = Math.hypot(n[0], n[1], n[2]); if (l > 1e-12 && (n[0] * ox + n[1] * oy) / (l * lo) > 0.25) labiais.push(t); }
  return { fdi, tris, labiais, zMin, zMax, yFrente: Math.min(...tris.flatMap((t) => t.map((v) => v[1]))) };
}

/** Parâmetros do separador por arcada, medidos no escaneamento real do cliente 1924 (mesmo sistema de eixos nas duas arcadas): coroas do STL superior apontam para -z e as do inferior para +z.
 *  Superior = padrão do separador (sem alteração). Inferior = vale mínimo relaxado para 0,1 mm: com 0,5 mm (padrão) o separador achou só 5 grupos e rejeitou a arcada. */
export const SEG_PADRAO_POR_ARCADA: Record<Arcada, { coroaParaZ?: 1 | -1; profMinValeMm?: number }> = { superior: {}, inferior: { coroaParaZ: 1, profMinValeMm: 0.1 } };

export function lerArcadaReal(m: MalhaLida, arcada: Arcada = "superior", seg: ResultadoSeg = segmentarArcada(m, arcada, SEG_PADRAO_POR_ARCADA[arcada])): ArcadaReal {
  const pref = arcada === "superior" ? "A" : "B";
  const avisos: string[] = [...seg.avisos], dentes: DenteReal[] = [], naoSeparados: DenteNaoSeparado[] = [];
  if (!seg.valida) return { dentes, naoSeparados, seg, avisos: [...avisos, `separação automática inválida: ${seg.motivoInvalida ?? "sem motivo"}`] };
  // 1) 11 e 21: corte manual do Dr. Caio (só entram se o corte realmente pegou triângulos com face labial)
  // o corte manual do Dr. Caio existe só para a arcada superior (11 e 21); a inferior não tem corte manual
  const man = arcada === "superior" ? separarDentes(m) : null;
  for (const f of (man ? ([11, 21] as const) : ([] as const))) {
    if (!man) break;
    const r = man[f]; if (!r.tris.length || !r.labiais.length) { avisos.push(`dente ${f}: o corte manual não encontrou triângulos neste STL`); continue; }
    const xs = r.labiais.flatMap((t) => t.map((v) => v[0]));
    dentes.push({ id: String(f), origem: "manual", fdiProvisorio: f, fdiConfirmado: false, indiceAuto: null, triangulos: r.tris.length, larguraMm: Math.round((Math.max(...xs) - Math.min(...xs)) * 100) / 100, confianca: "humana", regiao: r, indicesTriangulos: null });
  }
  // 2) separação automática: só grupo estimado e de largura de um dente; grupo largo (dentes unidos) ou incerto fica declarado
  let sx = 0, sy = 0, sn = 0;
  for (let i = 0; i < m.n; i++) if (seg.dente[i]! > 0) { const t = tri(m, i); sx += (t[0][0] + t[1][0] + t[2][0]) / 3; sy += (t[0][1] + t[1][1] + t[2][1]) / 3; sn++; }
  const centro: [number, number] = sn ? [sx / sn, sy / sn] : [0, 0];
  const porIndice = new Map<number, number[]>(); for (let i = 0; i < m.n; i++) { const d = seg.dente[i]!; if (d > 0) { const l = porIndice.get(d); if (l) l.push(i); else porIndice.set(d, [i]); } }
  for (const d of seg.dentes) {
    const id = `${pref}${d.indice}`;
    if (d.estado !== "estimado") { naoSeparados.push({ id, fdiProvisorio: d.fdi, indiceAuto: d.indice, triangulos: d.triangulos, larguraMm: d.larguraMm, estado: d.estado, motivo: d.larguraMm > LARGURA_MAX_UM_DENTE_MM ? `separador marcou como incerto e a largura de ${d.larguraMm} mm é de vários dentes unidos` : "separador marcou como incerto" }); continue; }
    if (d.larguraMm < LARGURA_MIN_UM_DENTE_MM) { naoSeparados.push({ id, fdiProvisorio: d.fdi, indiceAuto: d.indice, triangulos: d.triangulos, larguraMm: d.larguraMm, estado: d.estado, motivo: `largura de ${d.larguraMm} mm menor que ${LARGURA_MIN_UM_DENTE_MM} mm: provável pedaço de dente cortado em dois` }); continue; }
    if (d.larguraMm > LARGURA_MAX_UM_DENTE_MM) { naoSeparados.push({ id, fdiProvisorio: d.fdi, indiceAuto: d.indice, triangulos: d.triangulos, larguraMm: d.larguraMm, estado: d.estado, motivo: `largura de ${d.larguraMm} mm maior que ${LARGURA_MAX_UM_DENTE_MM} mm: dentes unidos` }); continue; }
    const idx = porIndice.get(d.indice) ?? []; if (!idx.length) { naoSeparados.push({ id, fdiProvisorio: d.fdi, indiceAuto: d.indice, triangulos: 0, larguraMm: d.larguraMm, estado: d.estado, motivo: "grupo sem triângulos" }); continue; }
    dentes.push({ id, origem: "automatica", fdiProvisorio: d.fdi, fdiConfirmado: false, indiceAuto: d.indice, triangulos: idx.length, larguraMm: d.larguraMm, confianca: d.confianca, regiao: montarRegiaoAuto(m, idx, centro, d.fdi ?? 0), indicesTriangulos: idx });
  }
  if (arcada === "inferior") avisos.push("Arcada inferior: separador com vale mínimo relaxado (0,1 mm) e coroas para +z; dentes pequenos ou rasos podem ter sido cortados em dois ou unidos, confira antes de aceitar.");
  avisos.push(`Arcada ${arcada}: lateralidade não determinada pelo STL; o número FDI dos dentes automáticos é provisório e não confirmado.`);
  return { dentes, naoSeparados, seg, avisos };
}
