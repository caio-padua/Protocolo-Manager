// Importado de caio-padua/DRESTEVES@17f0e42d (src/lib). Logica pura, sem navegador. Nao editar a regra aqui sem registrar a divergencia.
export const simulationOptions = [
  { shade: "BL1", description: "Branco de maior luminosidade" },
  { shade: "BL2", description: "Branco luminoso" },
  { shade: "BL3", description: "Luminosidade intermediária" },
  { shade: "BL4", description: "Transição para tons naturais" },
];

export type TreatmentPlanInput = {
  simulation: string;
  material: string;
  toothCount: string;
  clinicalNotes: string;
  patientMessage: string;
};

export type TreatmentPlanDraft = {
  caseReference: string;
  selectedSimulation: string;
  shade: string;
  material: string;
  toothCount: number;
  clinicalNotes: string;
  patientMessage: string;
  status: "draft";
};

// Integration boundary for PaxMed: preparing a plan never claims delivery.
// The external backend owns persistence, authentication and patient delivery.
export function createTreatmentPlanDraft(input: TreatmentPlanInput): TreatmentPlanDraft {
  return {
    caseReference: "demonstracao",
    selectedSimulation: input.simulation,
    shade: input.simulation,
    material: input.material,
    toothCount: Number(input.toothCount),
    clinicalNotes: input.clinicalNotes.trim(),
    patientMessage: input.patientMessage.trim(),
    status: "draft",
  };
}
