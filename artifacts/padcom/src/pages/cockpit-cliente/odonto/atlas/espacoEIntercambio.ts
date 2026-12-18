// Atlas 4D — (1) engenharia reversa por ESPAÇO DISPONÍVEL e (2) intercâmbio de validação STL (exocad) e DXF (AutoCAD).
// Tudo puro e determinístico. Nada aqui afirma integração externa: são arquivos de intercâmbio MANUAL, em milímetros.
// Espaço NUNCA é inventado: ponto sem medida do antagonista/vizinho ou sem registro de mordida sai como "incerto".
import { UNIDADE_MM } from "./implantes";
import { auditarMalha } from "./lenteGeometria";

export type StatusEspaco = "cabe" | "apertado" | "interferencia" | "incerto";
export interface PontoEspaco {
  /** espaço livre medido entre a superfície escaneada e o limite (antagonista ou vizinho) ao longo da normal, em mm; null = sem medida */
  espacoLivreMm: number | null; origem: "antagonista" | "vizinho" | "sem_medida";
  /** distância (mm) da superfície escaneada ao contorno final desejado ao longo da normal */
  ateContornoFinalMm: number;
}
export interface LimitesMaterial { id: string; rotulo: string; espMinMm: number; folgaMinMm: number }
export const MATERIAIS_LENTE: ReadonlyArray<LimitesMaterial> = [
  { id: "dissilicato", rotulo: "Dissilicato de lítio", espMinMm: 0.3, folgaMinMm: 0.1 },
  { id: "ceramica_feldspatica", rotulo: "Cerâmica feldspática", espMinMm: 0.3, folgaMinMm: 0.1 },
  { id: "resina_ceramica", rotulo: "Resina cerâmica", espMinMm: 0.5, folgaMinMm: 0.15 },
];
export interface ResultadoPonto {
  indice: number; status: StatusEspaco; espessuraProposta: number; espacoDisponivel: number | null; folgaMm: number | null; origem: PontoEspaco["origem"]; motivo: string;
}
export interface ResultadoEspaco {
  pontos: ResultadoPonto[]; contagem: Record<StatusEspaco, number>; cabeTudo: boolean; precisaRevisao: boolean; veredito: "cabe" | "nao_cabe" | "inconclusivo";
  /** mapas distintos: espessura (o que a lente terá) x espaço (o que existe) */
  mapaEspessuraMm: number[]; mapaEspacoMm: Array<number | null>; limites: LimitesMaterial;
}
export interface EntradaEspaco { pontos: PontoEspaco[]; registroMordida: boolean; material: LimitesMaterial; espessuraAjusteMm?: number }

/** Espessura proposta = distância ao contorno final (limitada por ajuste opcional); folga = espaço livre − espessura. */
export function calcularEspaco(e: EntradaEspaco): ResultadoEspaco {
  const L = e.material; const contagem: Record<StatusEspaco, number> = { cabe: 0, apertado: 0, interferencia: 0, incerto: 0 };
  const pontos: ResultadoPonto[] = e.pontos.map((p, i) => {
    const esp = e.espessuraAjusteMm !== undefined ? Math.min(p.ateContornoFinalMm, e.espessuraAjusteMm) : p.ateContornoFinalMm;
    let status: StatusEspaco, motivo: string, folga: number | null = null;
    if (!e.registroMordida && p.origem === "antagonista") { status = "incerto"; motivo = "Sem registro de mordida suficiente: o contato com o antagonista não é conhecido."; }
    else if (p.espacoLivreMm === null || p.origem === "sem_medida") { status = "incerto"; motivo = "Região sem medida de espaço (nada foi estimado)."; }
    else {
      folga = Math.round((p.espacoLivreMm - esp) * 1000) / 1000;
      if (esp < L.espMinMm - 1e-9) { status = "interferencia"; motivo = `Espessura ${esp.toFixed(2)} mm abaixo do mínimo do material (${L.espMinMm.toFixed(2)} mm).`; }
      else if (folga < 0) { status = "interferencia"; motivo = `Não cabe: faltam ${(-folga).toFixed(2)} mm (${p.origem}).`; }
      else if (folga < L.folgaMinMm) { status = "apertado"; motivo = `Cabe com folga de ${folga.toFixed(2)} mm, abaixo do limite de ${L.folgaMinMm.toFixed(2)} mm.`; }
      else { status = "cabe"; motivo = `Folga de ${folga.toFixed(2)} mm.`; }
    }
    contagem[status]++;
    return { indice: i, status, espessuraProposta: Math.round(esp * 1000) / 1000, espacoDisponivel: p.espacoLivreMm, folgaMm: folga, origem: p.origem, motivo };
  });
  const veredito = contagem.interferencia > 0 ? "nao_cabe" : contagem.incerto > 0 ? "inconclusivo" : "cabe";
  return { pontos, contagem, cabeTudo: veredito === "cabe" && contagem.apertado === 0, precisaRevisao: veredito !== "cabe" || contagem.apertado > 0, veredito, mapaEspessuraMm: pontos.map((x) => x.espessuraProposta), mapaEspacoMm: pontos.map((x) => x.espacoDisponivel), limites: L };
}
/** Alternativas ajustáveis: maior espessura uniforme compatível com o espaço mínimo medido; só existe se ≥ mínimo do material. Nunca inventa ponto sem medida. */
export function alternativasCompativeis(e: EntradaEspaco): Array<{ rotulo: string; espessuraMm: number; compativel: boolean; motivo: string }> {
  if (!e.registroMordida || e.pontos.some((p) => p.espacoLivreMm === null)) return [{ rotulo: "Sem alternativa", espessuraMm: 0, compativel: false, motivo: "Há região sem medida ou sem registro de mordida: solicitar revisão antes de propor." }];
  const minLivre = Math.min(...e.pontos.map((p) => p.espacoLivreMm!)); const teto = Math.round((minLivre - e.material.folgaMinMm) * 100) / 100;
  const cand = [teto, Math.round((teto - 0.1) * 100) / 100].filter((v) => v > 0);
  if (cand.length === 0) return [{ rotulo: "Não cabe", espessuraMm: 0, compativel: false, motivo: `Espaço mínimo medido ${minLivre.toFixed(2)} mm não comporta folga de ${e.material.folgaMinMm.toFixed(2)} mm.` }];
  return cand.map((v, k) => ({ rotulo: k === 0 ? "Máxima compatível" : "Mais conservadora", espessuraMm: v, compativel: v >= e.material.espMinMm, motivo: v >= e.material.espMinMm ? `Uniforme de ${v.toFixed(2)} mm, folga mínima mantida.` : `${v.toFixed(2)} mm fica abaixo do mínimo do material (${e.material.espMinMm.toFixed(2)} mm).` }));
}

// ---------- Intercâmbio ----------
export interface CabecalhoIntercambio { nome: string; versao: number; unidade: "mm" }
const emMm = (pos: ArrayLike<number>, i: number): [number, number, number] => [pos[i * 3]! / UNIDADE_MM, pos[i * 3 + 1]! / UNIDADE_MM, pos[i * 3 + 2]! / UNIDADE_MM];
const f6 = (x: number): string => x.toFixed(6);
const normalDe = (a: number[], b: number[], c: number[]): number[] => { const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!], v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!]; const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1; return n.map((x) => x / l); };
/** STL ASCII em milímetros, para conferência no exocad. Cabeçalho registra unidade e versão. */
export function exportarStl(h: CabecalhoIntercambio, pos: ArrayLike<number>, idx: ArrayLike<number>): string {
  const L = [`solid ${h.nome.replace(/\s+/g, "_")}_v${h.versao}_unidade_${h.unidade}`];
  for (let t = 0; t < idx.length / 3; t++) { const P = [0, 1, 2].map((k) => emMm(pos, idx[t * 3 + k]!)); const n = normalDe(P[0]!, P[1]!, P[2]!); L.push(`facet normal ${f6(n[0]!)} ${f6(n[1]!)} ${f6(n[2]!)}`, " outer loop", ...P.map((p) => `  vertex ${f6(p[0]!)} ${f6(p[1]!)} ${f6(p[2]!)}`), " endloop", "endfacet"); }
  L.push(`endsolid ${h.nome.replace(/\s+/g, "_")}_v${h.versao}_unidade_${h.unidade}`); return L.join("\n");
}
/** DXF (AutoCAD, R12 ASCII) com uma 3DFACE por triângulo, em milímetros ($INSUNITS = 4). */
export function exportarDxf(h: CabecalhoIntercambio, pos: ArrayLike<number>, idx: ArrayLike<number>): string {
  const L = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "999", `PAX ${h.nome} versao ${h.versao} unidade ${h.unidade}`, "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  for (let t = 0; t < idx.length / 3; t++) {
    const P = [0, 1, 2].map((k) => emMm(pos, idx[t * 3 + k]!)); P.push(P[2]!); L.push("0", "3DFACE", "8", "PAX_LENTE");
    P.forEach((p, k) => { L.push(String(10 + k), f6(p[0]!), String(20 + k), f6(p[1]!), String(30 + k), f6(p[2]!)); });
  }
  L.push("0", "ENDSEC", "0", "EOF"); return L.join("\n");
}
export interface MalhaMm { pos: number[]; idx: number[] }
const soldar = (tris: number[][][]): MalhaMm => { const mapa = new Map<string, number>(), pos: number[] = [], idx: number[] = []; for (const t of tris) for (const p of t) { const ch = p.map((x) => x.toFixed(5)).join(","); let i = mapa.get(ch); if (i === undefined) { i = pos.length / 3; mapa.set(ch, i); pos.push(...p); } idx.push(i); } return { pos, idx }; };
export function importarStl(txt: string): MalhaMm { const tris: number[][][] = []; let atual: number[][] = []; for (const l of txt.split("\n")) { const m = l.trim().match(/^vertex\s+(\S+)\s+(\S+)\s+(\S+)$/); if (m) { atual.push([Number(m[1]), Number(m[2]), Number(m[3])]); if (atual.length === 3) { tris.push(atual); atual = []; } } } return soldar(tris); }
export function importarDxf(txt: string): MalhaMm {
  const l = txt.split("\n").map((x) => x.trim()); const tris: number[][][] = [];
  for (let i = 0; i < l.length; i++) if (l[i] === "0" && l[i + 1] === "3DFACE") { const v: Record<string, number> = {}; let j = i + 2; while (j < l.length && !(l[j] === "0")) { v[l[j]!] = Number(l[j + 1]); j += 2; } tris.push([0, 1, 2].map((k) => [v[String(10 + k)]!, v[String(20 + k)]!, v[String(30 + k)]!])); }
  return soldar(tris);
}
/** Compara a malha reimportada (mm) com a exportada: integridade e deslocamento máximo em micrômetros. */
export function compararReimportacao(posAtlas: ArrayLike<number>, idxAtlas: ArrayLike<number>, m: MalhaMm): { triangulosIguais: boolean; desvioMaxUm: number; auditoria: ReturnType<typeof auditarMalha> } {
  const soldadaOrig = soldar(Array.from({ length: idxAtlas.length / 3 }, (_, t) => [0, 1, 2].map((k) => emMm(posAtlas, idxAtlas[t * 3 + k]!))));
  let dmax = 0; const n = Math.min(soldadaOrig.idx.length, m.idx.length);
  for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) dmax = Math.max(dmax, Math.abs(soldadaOrig.pos[soldadaOrig.idx[k]! * 3 + c]! - m.pos[m.idx[k]! * 3 + c]!));
  return { triangulosIguais: soldadaOrig.idx.length === m.idx.length, desvioMaxUm: dmax * 1000, auditoria: auditarMalha(m.pos.map((x) => x * UNIDADE_MM), m.idx) };
}
