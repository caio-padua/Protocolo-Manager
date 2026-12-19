// Adaptador compartilhado: scan (triângulos em mm) -> compileScan -> JawScan -> loadDesignedLens -> prepareReview.
// A montagem do JawScan reproduz LITERALMENTE CompiledJaw de ScanCanvas.tsx (DRESTEVES d3703da). Não reescreve o motor.
import { BufferAttribute, BufferGeometry } from "three";
import { compileScan, type ArchCompilation } from "@/motor-dresteves/lib/arch-compiler";
import { toBodies, type JawScan } from "@/motor-dresteves/components/odontogram/real-tooth";
import { loadDesignedLens, type DesignedLens } from "@/motor-dresteves/components/odontogram/reformed-lens";
import { prepareReview } from "@/motor-dresteves/lib/review-package";
import { BASE_REFORM, type VeneerReform } from "@/motor-dresteves/lib/veneer-reform";
import type { SimJaw } from "@/motor-dresteves/lib/scan-simulation";

export const GUM_LINE_PADRAO = 0.45; // mesmo padrão de JawContent (props.simulation?.gumLine ?? 0.45)
export interface ScanCompilado { compilacao: ArchCompilation; scan: JawScan; trianguloscFonte: number }

export function geometriaDoScan(positions: Float32Array): BufferGeometry {
  if (positions.length % 9 !== 0) throw new RangeError("Triângulos incompatíveis: use 9 números por triângulo.");
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(Float32Array.from(positions), 3)); g.computeVertexNormals(); return g;
}
/** Compila e monta o JawScan exatamente como CompiledJaw. Preserva a contagem de triângulos fonte (descartes ficam em compilacao). */
export function compilarScan(positions: Float32Array, jaw: SimJaw, gumLine = GUM_LINE_PADRAO, reviewed?: Uint8Array): ScanCompilado {
  const geometry = geometriaDoScan(positions);
  const normals = Float32Array.from(geometry.getAttribute("normal").array as ArrayLike<number>);
  const job = { positions: Float32Array.from(positions), normals, jaw, gumLine, ...(reviewed ? { reviewed } : {}) };
  const data = compileScan(job);
  return { compilacao: data, scan: montarJawScan(data, geometry, jaw), trianguloscFonte: positions.length / 9 };
}
/** Monta o JawScan a partir de uma compilação JÁ pronta (ex.: a do MATRIX), sem recompilar. */
export function montarJawScan(data: ArchCompilation, geometry: BufferGeometry, jaw: SimJaw): JawScan {
  const bodies = toBodies(data.solids);
  return { reviewed: data.reviewed === true, jaw, geometry, inspections: data.inspections, seg: data.seg, bodies, seats: data.seats, planningSites: data.sites, surfaces: new Map(data.parts.map((part): [number, Float32Array] => [part.label, part.positions])) };
}
export type ResultadoLente =
  | { ok: true; fdi: number; lente: DesignedLens; stl: Uint8Array; digest: string; bloqueio: string | null; coberturaCompleta: boolean | null }
  | { ok: false; fdi: number; motivo: string };

/** Lente de um dente -> prepareReview("review"). Se há bloqueio, o STL de estudo sai identificado e digest = null. */
export async function lenteDoDente(sc: ScanCompilado, fdi: number, espessuraMm: number, design: VeneerReform = BASE_REFORM, versao = "v1", cor = "#f4efe6"): Promise<ResultadoLente> {
  const lente = await loadDesignedLens(sc.scan, fdi, espessuraMm, design);
  if (lente === null) return { ok: false, fdi, motivo: "O motor não gerou lente para este dente (sem dente reconstruído ou sem fonte de lente)." };
  const r = await prepareReview({ input: { mesh: lente.mesh, toArch: lente.toArch.toArray(), tooth: fdi, coverage: lente.coverage, warning: lente.warning ?? null, design, thickness: espessuraMm, version: versao, color: cor }, action: { kind: "review" } });
  if ("error" in r) return { ok: false, fdi, motivo: r.error };
  if (r.bytes === null) return { ok: false, fdi, motivo: r.blocker ?? "sem bytes" };
  return { ok: true, fdi, lente, stl: r.bytes, digest: r.digest ?? "", bloqueio: r.blocker, coberturaCompleta: lente.coverage ? lente.coverage.complete : null };
}
