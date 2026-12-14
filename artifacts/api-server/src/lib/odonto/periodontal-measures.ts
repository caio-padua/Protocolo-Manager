// Importado de caio-padua/DRESTEVES@17f0e42d (src/lib). Logica pura, sem navegador. Nao editar a regra aqui sem registrar a divergencia.
// Clinical rules for probe-based planning. Values come from the dentist's probe, never from photos.
export const biologicalWidthMm = 3;

export type ToothMeasure = {
  tooth: string;
  probingMm: number;
  boneSoundingMm: number;
  crownLengthMm: number;
  crownWidthMm: number;
  targetLengthMm: number;
};

export type ToothPlan = {
  tooth: string;
  gumCutMm: number;
  boneRemovalMm: number;
  procedure: "Sem recorte" | "Gengivoplastia" | "Aumento de coroa com osteotomia";
  veneerLengthMm: number;
  veneerWidthMm: number;
  widthRatioPercent: number;
  sulcusAlert: boolean;
};

const round = (value: number): number => Math.round(value * 10) / 10;

export function planTooth(m: ToothMeasure): ToothPlan {
  const desired = Math.max(0, m.targetLengthMm - m.crownLengthMm);
  // Keep at least the biological width between the new margin and the bone crest.
  const softLimit = Math.max(0, m.boneSoundingMm - biologicalWidthMm);
  const gumCutMm = round(Math.min(desired, softLimit));
  const boneRemovalMm = round(desired - gumCutMm);
  let procedure: ToothPlan["procedure"] = "Sem recorte";
  if (boneRemovalMm > 0) {
    procedure = "Aumento de coroa com osteotomia";
  } else if (gumCutMm > 0) {
    procedure = "Gengivoplastia";
  }
  return {
    tooth: m.tooth,
    gumCutMm,
    boneRemovalMm,
    procedure,
    veneerLengthMm: round(m.targetLengthMm),
    veneerWidthMm: round(m.crownWidthMm),
    widthRatioPercent: m.targetLengthMm > 0 ? Math.round((m.crownWidthMm / m.targetLengthMm) * 100) : 0,
    sulcusAlert: gumCutMm > m.probingMm,
  };
}
