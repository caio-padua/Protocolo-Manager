// Odontograma 3D: numeração FDI, anatomia por região e prioridades do plano.

export type ToothKind = "incisivo-central" | "incisivo-lateral" | "canino" | "pre-molar" | "molar";
export type Quadrant = 1 | 2 | 3 | 4;
export type Tooth = { id: number; quadrant: Quadrant; position: number; kind: ToothKind; upper: boolean; name: string };

const quadrantLabel: Record<Quadrant, string> = { 1: "superior direito", 2: "superior esquerdo", 3: "inferior esquerdo", 4: "inferior direito" };
const ordinal = ["", "", "", "", "primeiro", "segundo", "primeiro", "segundo", "terceiro"];

export function toothKind(position: number): ToothKind {
  if (position === 1) { return "incisivo-central"; }
  if (position === 2) { return "incisivo-lateral"; }
  if (position === 3) { return "canino"; }
  if (position <= 5) { return "pre-molar"; }
  return "molar";
}

function kindName(position: number): string {
  if (position === 1) { return "Incisivo central"; }
  if (position === 2) { return "Incisivo lateral"; }
  if (position === 3) { return "Canino"; }
  const word = ordinal[position] ?? "";
  const base = position <= 5 ? "pré-molar" : "molar";
  return position === 8 ? "Terceiro molar (siso)" : `${word.charAt(0).toUpperCase()}${word.slice(1)} ${base}`;
}

export function toothFromId(id: number): Tooth | null {
  const q = Math.floor(id / 10);
  const position = id % 10;
  if (q !== 1 && q !== 2 && q !== 3 && q !== 4) { return null; }
  if (position < 1 || position > 8) { return null; }
  return { id, quadrant: q, position, kind: toothKind(position), upper: q <= 2, name: `${kindName(position)} ${quadrantLabel[q]}` };
}

export const teeth: ReadonlyArray<Tooth> = [1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((p) => toothFromId(q * 10 + p))).filter((t): t is Tooth => t !== null);

export type Face = "vestibular" | "mesial" | "distal" | "palatina" | "lingual" | "incisal" | "oclusal" | "apical";
export type RegionView = { face: Face; label: string; details: ReadonlyArray<string> };

// Normaliza ângulo para 0–359.
export function normalizeAngle(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360;
}

// Região voltada ao observador. yaw 0 = vestibular de frente; yaw 90 traz o lado
// esquerdo da tela (−x). Com a coroa para cima, nos quadrantes 1 e 3 esse lado é o mesial; nos 2 e 4, o distal.
// pitch > 50 mostra a borda que morde; pitch < −50 mostra o ápice.
export function regionAt(tooth: Tooth, yawDeg: number, pitchDeg: number): RegionView {
  const anterior = tooth.position <= 3;
  if (pitchDeg > 50) {
    if (anterior) {
      return { face: "incisal", label: tooth.kind === "canino" ? "Ponta de cúspide" : "Borda incisal", details: tooth.kind === "canino" ? ["Cúspide do canino", "Guia canina"] : ["Borda incisal", "Mamelos (dente jovem)"] };
    }
    return { face: "oclusal", label: "Face oclusal", details: tooth.kind === "molar" ? ["Cúspides", "Fossa central", "Sulcos principais"] : ["Cúspide vestibular", "Cúspide palatina/lingual", "Sulco central"] };
  }
  if (pitchDeg < -50) {
    return { face: "apical", label: "Ápice radicular", details: tooth.kind === "molar" ? ["Raízes múltiplas", "Furca", "Forame apical"] : ["Raiz", "Forame apical"] };
  }
  const yaw = normalizeAngle(yawDeg);
  const leftOfScreen = tooth.quadrant === 1 || tooth.quadrant === 3 ? "mesial" : "distal";
  const rightOfScreen = leftOfScreen === "distal" ? "mesial" : "distal";
  const inner: Face = tooth.upper ? "palatina" : "lingual";
  if (yaw < 45 || yaw >= 315) { return { face: "vestibular", label: "Face vestibular", details: ["Esmalte", "Colo (junção cemento-esmalte)", "Terço cervical, médio e incisal"] }; }
  if (yaw < 135) { return side(leftOfScreen); }
  if (yaw < 225) { return { face: inner, label: inner === "palatina" ? "Face palatina" : "Face lingual", details: anterior ? ["Cíngulo", "Cristas marginais", "Fossa lingual"] : ["Cúspide palatina/lingual", "Cristas marginais"] }; }
  return side(rightOfScreen);
}

function side(face: "mesial" | "distal"): RegionView {
  return { face, label: face === "mesial" ? "Face mesial" : "Face distal", details: ["Ponto de contato", "Crista marginal", "Papila gengival"] };
}

export type Priority = 1 | 2 | 3 | 4 | 5 | 6;
export const priorities: ReadonlyArray<{ level: Priority; label: string; hint: string }> = [
  { level: 1, label: "Urgência", hint: "Dor, infecção, fratura" },
  { level: 2, label: "Controle de doença", hint: "Cárie, gengiva, tártaro" },
  { level: 3, label: "Reabilitação", hint: "Canal, coroa, restauração" },
  { level: 4, label: "Cirúrgico", hint: "Extração, implante, enxerto" },
  { level: 5, label: "Estético", hint: "Lentes, clareamento" },
  { level: 6, label: "Manutenção", hint: "Acompanhamento" },
];

export type FindingKind = { id: string; label: string; priority: Priority };
export const findingKinds: ReadonlyArray<FindingKind> = [
  { id: "dor", label: "Dor", priority: 1 },
  { id: "abscesso", label: "Abscesso", priority: 1 },
  { id: "fratura", label: "Fratura", priority: 1 },
  { id: "carie", label: "Cárie", priority: 2 },
  { id: "gengivite", label: "Gengiva inflamada", priority: 2 },
  { id: "tartaro", label: "Tártaro", priority: 2 },
  { id: "canal", label: "Canal", priority: 3 },
  { id: "coroa", label: "Coroa", priority: 3 },
  { id: "ponte", label: "Ponte", priority: 3 },
  { id: "restauracao", label: "Restauração", priority: 3 },
  { id: "extracao", label: "Extração", priority: 4 },
  { id: "implante", label: "Implante", priority: 4 },
  { id: "enxerto", label: "Enxerto", priority: 4 },
  { id: "gengivoplastia", label: "Gengivoplastia", priority: 4 },
  { id: "lente", label: "Lente de contato", priority: 5 },
  { id: "clareamento", label: "Clareamento", priority: 5 },
  { id: "desgaste", label: "Desgaste", priority: 5 },
  { id: "acompanhar", label: "Acompanhar", priority: 6 },
];

export type Finding = { tooth: number; face: Face; kind: string; note: string };

export function priorityOf(kind: string): Priority | null {
  return findingKinds.find((k) => k.id === kind)?.priority ?? null;
}

// Prioridade mais alta (menor número) entre as marcações do dente.
export function toothPriority(findings: ReadonlyArray<Finding>, tooth: number): Priority | null {
  let best: Priority | null = null;
  for (const f of findings) {
    if (f.tooth !== tooth) { continue; }
    const p = priorityOf(f.kind);
    if (p !== null && (best === null || p < best)) { best = p; }
  }
  return best;
}

// Fases do orçamento em ordem clínica, apenas as que têm marcações.
export function budgetPhases(findings: ReadonlyArray<Finding>): Array<{ level: Priority; label: string; items: Array<Finding> }> {
  return priorities.flatMap((p) => {
    const items = findings.filter((f) => priorityOf(f.kind) === p.level).toSorted((a, b) => a.tooth - b.tooth);
    return items.length === 0 ? [] : [{ level: p.level, label: p.label, items }];
  });
}
