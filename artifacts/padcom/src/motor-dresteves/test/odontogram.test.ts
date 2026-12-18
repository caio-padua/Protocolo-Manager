import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { budgetPhases, regionAt, teeth, toothFromId, toothPriority } from "@/motor-dresteves/lib/odontogram";
import type { Finding } from "@/motor-dresteves/lib/odontogram";

function tooth(id: number): NonNullable<ReturnType<typeof toothFromId>> {
  const t = toothFromId(id);
  if (t === null) { throw new Error(`dente ${id}`); }
  return t;
}

describe("numeração FDI", () => {
  it("tem 32 dentes de 11 a 48", () => {
    expect(teeth).toHaveLength(32);
    expect(tooth(11).name).toBe("Incisivo central superior direito");
    expect(tooth(36).name).toBe("Primeiro molar inferior esquerdo");
    expect(toothFromId(19)).toBeNull();
    expect(toothFromId(51)).toBeNull();
  });
});

describe("região voltada ao observador", () => {
  it("frente é vestibular e atrás é palatina em cima, lingual embaixo", () => {
    expect(regionAt(tooth(11), 0, 0).face).toBe("vestibular");
    expect(regionAt(tooth(11), 180, 0).face).toBe("palatina");
    expect(regionAt(tooth(41), 180, 0).face).toBe("lingual");
  });
  it("lado mesial depende do quadrante", () => {
    expect(regionAt(tooth(11), 90, 0).face).toBe("mesial");
    expect(regionAt(tooth(21), 90, 0).face).toBe("distal");
    expect(regionAt(tooth(21), -90, 0).face).toBe("mesial");
    expect(regionAt(tooth(36), 90, 0).face).toBe("mesial");
    expect(regionAt(tooth(46), 90, 0).face).toBe("distal");
  });
  it("inclinando mostra incisal, oclusal ou ápice", () => {
    expect(regionAt(tooth(11), 0, 60).face).toBe("incisal");
    expect(regionAt(tooth(16), 0, 60).face).toBe("oclusal");
    expect(regionAt(tooth(16), 0, -60).face).toBe("apical");
  });
});

describe("prioridades", () => {
  const findings: Array<Finding> = [
    { tooth: 21, face: "vestibular", kind: "lente", note: "" },
    { tooth: 21, face: "mesial", kind: "carie", note: "" },
    { tooth: 16, face: "oclusal", kind: "abscesso", note: "" },
  ];
  it("dente assume a prioridade mais urgente", () => {
    expect(toothPriority(findings, 21)).toBe(2);
    expect(toothPriority(findings, 11)).toBeNull();
  });
  it("orçamento segue urgência antes de estética", () => {
    expect(budgetPhases(findings).map((p) => p.label)).toEqual(["Urgência", "Controle de doença", "Estético"]);
  });
  it("inclui a ponte na fase de reabilitação", () => {
    expect(budgetPhases([{ tooth: 21, face: "vestibular", kind: "ponte", note: "" }]).map((phase) => phase.label)).toEqual(["Reabilitação"]);
  });
});
