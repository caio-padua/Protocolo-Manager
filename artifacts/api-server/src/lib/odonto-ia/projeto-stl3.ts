// STL3 / GLB3 = MAPA DE REVISÃO DO PROTÉTICO (25/12/2026), feito só com o escaneamento real.
//   STL3: superfície vestibular real (face labial) dos incisivos 11 e 21, em malha ABERTA. Não é peça, não tem margem de preparo nem contatos inventados.
//   GLB3: a mesma superfície dividida em terços da coroa (cervical, meio, incisal) com cor por dente e terço, mais marcadores nos pontos de extremo medidos por raio.
// Nada aqui é aprovação clínica. Os números 11/21 são nominais (lateralidade não confirmada).
import { stlBinario, type Dente, type Regiao } from "./lente-real";
import type { Tri } from "../odonto-4d/malha";
import { glbEmCamadas, type CamadaCor } from "./glb-camadas";
import type { MedicaoRealLenteV2, PontoExtremo, RegiaoLente } from "./medicao-lente-reaberta";

export const ZONAS: readonly RegiaoLente[] = ["cervical", "meio", "incisal"];
const COR: Record<Dente, Record<RegiaoLente, [number, number, number, number]>> = {
  11: { cervical: [0.55, 0.75, 0.95, 1], meio: [0.25, 0.55, 0.9, 1], incisal: [0.05, 0.3, 0.7, 1] },
  21: { cervical: [0.99, 0.82, 0.55, 1], meio: [0.97, 0.6, 0.2, 1], incisal: [0.8, 0.4, 0.05, 1] },
};
export function zonaDoTriangulo(t: Tri, g: Pick<Regiao, "zMin" | "zMax">): RegiaoLente {
  const alt = g.zMax - g.zMin; if (!(alt > 1e-9)) return "meio";
  const u = (g.zMax - (t[0][2] + t[1][2] + t[2][2]) / 3) / alt;
  return u < 0.33 ? "cervical" : u < 0.67 ? "meio" : "incisal";
}
/** Octaedro pequeno (8 faces) centrado no ponto: marcador visível em qualquer visualizador. */
export function marcador(x: number, y: number, z: number, r: number): Tri[] {
  const p = { px: [x + r, y, z], nx: [x - r, y, z], py: [x, y + r, z], ny: [x, y - r, z], pz: [x, y, z + r], nz: [x, y, z - r] } as Record<string, [number, number, number]>;
  const f: Array<[string, string, string]> = [["px", "py", "pz"], ["py", "nx", "pz"], ["nx", "ny", "pz"], ["ny", "px", "pz"], ["py", "px", "nz"], ["nx", "py", "nz"], ["ny", "nx", "nz"], ["px", "ny", "nz"]];
  return f.map(([a, b, c]) => [p[a!]!, p[b!]!, p[c!]!] as Tri);
}
export interface ResumoStl3 { definicao: string; triangulosPorDente: Record<string, number>; triangulosPorZona: Record<string, Record<RegiaoLente, number>>; marcadores: Array<{ fdi: Dente; tipo: "menor" | "maior" | "menor_interior" | "maior_interior"; regiao: RegiaoLente; mm: number; x: number; y: number; z: number; distanciaContornoMm?: number }>; aviso: string }
export function montarProjetoStl3(regioes: Record<Dente, Regiao>, medicoes: Partial<Record<Dente, MedicaoRealLenteV2 | null>>): { stl: Buffer; glb: Buffer; resumo: ResumoStl3 } {
  const tris: Tri[] = [], camadas: CamadaCor[] = [], porDente: Record<string, number> = {}, porZona: Record<string, Record<RegiaoLente, number>> = {}, marcadores: ResumoStl3["marcadores"] = [];
  for (const d of [11, 21] as const) {
    const g = regioes[d], zonas: Record<RegiaoLente, Tri[]> = { cervical: [], meio: [], incisal: [] };
    for (const t of g.labiais) zonas[zonaDoTriangulo(t, g)].push(t);
    tris.push(...g.labiais); porDente[String(d)] = g.labiais.length; porZona[String(d)] = { cervical: zonas.cervical.length, meio: zonas.meio.length, incisal: zonas.incisal.length };
    for (const z of ZONAS) camadas.push({ nome: `dente-${d}-${z}`, cor: COR[d][z], tris: zonas[z] });
  }
  const mk = (d: Dente, tipo: ResumoStl3["marcadores"][number]["tipo"], pts: readonly PontoExtremo[], cor: [number, number, number, number]) => {
    const t: Tri[] = []; for (const q of pts) { t.push(...marcador(q.x, q.y, q.z, 0.3)); marcadores.push({ fdi: d, tipo, regiao: q.regiao, mm: Math.round(q.mm * 1000) / 1000, x: q.x, y: q.y, z: q.z, ...(q.distanciaContornoMm !== undefined ? { distanciaContornoMm: q.distanciaContornoMm } : {}) }); }
    if (t.length) camadas.push({ nome: `extremo-${tipo}-${d}`, cor, tris: t });
  };
  for (const d of [11, 21] as const) { const e = medicoes[d]?.extremos; if (e) { mk(d, "menor", e.menores.slice(0, 3), [1, 0, 0, 1]); mk(d, "maior", e.maiores.slice(0, 3), [0.6, 0, 0.8, 1]); const i = medicoes[d]?.interior?.extremos; if (i) { mk(d, "menor_interior", i.menores.slice(0, 3), [0, 0.6, 0.2, 1]); mk(d, "maior_interior", i.maiores.slice(0, 3), [0, 0.7, 0.7, 1]); } } }
  return {
    stl: stlBinario(tris, "PAX STL3 mapa de revisao do protetico: superficie vestibular 11 e 21"), glb: glbEmCamadas(camadas, "mapa-revisao-protetico"),
    resumo: { definicao: "Superfície vestibular real dos incisivos 11 e 21 (malha aberta), dividida em terços da coroa; marcadores nos extremos medidos por raio (vermelho = menores e roxo = maiores de TODA a superfície; verde = menores e azul-turquesa = maiores só LONGE do contorno; até 3 por dente e por tipo).", triangulosPorDente: porDente, triangulosPorZona: porZona, marcadores,
      aviso: "Mapa de REVISÃO, não é peça nem projeto aprovado: sem margem de preparo e sem contatos (só há a arcada superior e 2 dentes segmentados). Extremos são amostrais; numeração 11/21 nominal." },
  };
}
