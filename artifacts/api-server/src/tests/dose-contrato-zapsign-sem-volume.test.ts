import { describe, it, expect } from "vitest";
import { dosePrescritaParaDocumento } from "../lib/protocol-dose-presentation";

// Mesma função usada na coluna "Dose" de protocolo.substancias (contrato ZapSign).
const celulaDose = (dose: string) =>
  `<td style="padding:5px 10px;border-bottom:1px solid #e8ede9">${dosePrescritaParaDocumento(dose)}</td>`;

describe("contrato ZapSign — dose sem volume", () => {
  it.each([
    ["100 MG", "100 mg"],
    ["200 UI", "200 UI"],
    ["1 G", "1 g"],
  ])("mantém %s sem cortar nem duplicar espaços", (entrada, esperado) => {
    const saida = dosePrescritaParaDocumento(entrada);
    expect(saida).toBe(esperado);
    expect(saida).toBe(saida.trim());
    expect(saida).not.toMatch(/\s{2,}/);
    expect(saida.replace(/\s/g, "").toLowerCase()).toBe(entrada.replace(/\s/g, "").toLowerCase());
    expect(celulaDose(entrada)).toContain(`>${esperado}</td>`);
  });

  it("remove só o volume de '100 MG / 2 ML'", () => {
    expect(dosePrescritaParaDocumento("100 MG / 2 ML")).toBe("100 mg");
    expect(celulaDose("100 MG / 2 ML")).toContain(">100 mg</td>");
  });
});
