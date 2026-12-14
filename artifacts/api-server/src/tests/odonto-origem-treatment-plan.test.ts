import { describe, expect, it } from "vitest";
import { createTreatmentPlanDraft } from "../lib/odonto/treatment-plan";

const input = {
  simulation: "BL3",
  material: "Dissilicato de lítio",
  toothCount: "8",
  clinicalNotes: "  Avaliar mordida.  ",
  patientMessage: "  Proposta para conversarmos.  ",
};

describe("Plano de tratamento da avaliação clínica", () => {
  it("leva a simulação escolhida pelo doutor para a cor do plano", () => {
    const plan = createTreatmentPlanDraft(input);
    expect(plan.selectedSimulation).toBe("BL3");
    expect(plan.shade).toBe("BL3");
    expect(plan.toothCount).toBe(8);
  });

  it("prepara um rascunho sem afirmar que o paciente recebeu", () => {
    const plan = createTreatmentPlanDraft(input);
    expect(plan.status).toBe("draft");
    expect(plan).not.toHaveProperty("sentAt");
    expect(plan.clinicalNotes).toBe("Avaliar mordida.");
    expect(plan.patientMessage).toBe("Proposta para conversarmos.");
  });
});
