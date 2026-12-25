/** One fixed clinical photograph of the patient scan. */
export type ClinicalView = { id: string; label: string; prompt: string; yaw: number; pitch: number; jaw: "both" | "upper" | "lower" };

/** The standard intraoral series plus the two 45° obliques, in display order. */
export const CLINICAL_VIEWS: ReadonlyArray<ClinicalView> = [
  { id: "frente", label: "Frente", prompt: "frontal, teeth in occlusion", yaw: 0, pitch: 0, jaw: "both" },
  { id: "dir45", label: "Direita 45°", prompt: "right 45 degree oblique, teeth in occlusion", yaw: -45, pitch: 0, jaw: "both" },
  { id: "dir90b", label: "Direita 90°", prompt: "right buccal lateral (pure side profile), teeth in occlusion", yaw: -90, pitch: 0, jaw: "both" },
  { id: "esq45", label: "Esquerda 45°", prompt: "left 45 degree oblique, teeth in occlusion", yaw: 45, pitch: 0, jaw: "both" },
  { id: "esq90b", label: "Esquerda 90°", prompt: "left buccal lateral (pure side profile), teeth in occlusion", yaw: 90, pitch: 0, jaw: "both" },
  { id: "sup", label: "Superior oclusal", prompt: "maxillary occlusal, upper arch seen from below", yaw: 0, pitch: 85, jaw: "upper" },
  { id: "inf", label: "Inferior oclusal", prompt: "mandibular occlusal, lower arch seen from above", yaw: 0, pitch: -85, jaw: "lower" },
];

/**
 * Storage key for one painted set: exam, colours and missing teeth.
 * @param exam - Exam token prefix.
 * @param gum - Gum label.
 * @param tooth - Tooth shade label.
 * @param missing - FDI numbers taken out.
 * @returns Stable key; tooth order does not matter.
 */
export function paintKey(exam: string, gum: string, tooth: string, missing: ReadonlyArray<number>): string {
  return [exam, gum, tooth, missing.toSorted((a, b) => a - b).join(",")].join("|");
}
