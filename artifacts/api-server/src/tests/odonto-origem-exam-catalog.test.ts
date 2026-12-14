import { describe, expect, it } from "vitest";
import { classifyExam, scanPair, validBinaryStl, validateExamFile } from "../lib/odonto/exam-catalog";
import type { ClinicalExam } from "../lib/odonto/exam-catalog";

const exam = (name: string, category = "scan"): ClinicalExam => ({ id: name, category, title: name, file_name: name, storage_path: name, byte_size: 134, status: "received", notes: "", created_at: "2026-12-11T12:00:00Z" });

describe("triagem de exames", () => {
  it("classifica STL como escaneamento, nunca tomografia", () => { expect(classifyExam("upper.stl")).toEqual({ category: "scan", certain: true }); });
  it("não infere tomografia ou subtipo radiográfico de DICOM", () => { expect(classifyExam("exame.dcm")).toEqual({ category: "unclassified", certain: false }); });
  it("separa radiografias identificadas no nome", () => { expect(classifyExam("Panorâmica.pdf").category).toBe("panoramic"); expect(classifyExam("Periapical.jpg").category).toBe("periapical"); expect(classifyExam("interproximal.png").category).toBe("bitewing"); });
  it("não considera uma foto genérica diagnóstico confirmado", () => { expect(classifyExam("IMG_1234.jpg").certain).toBe(false); });
});
describe("arquivos seguros e originais", () => {
  it("recusa executáveis e arquivos vazios ou acima de 50 MB", () => { expect(validateExamFile("teste.exe", 100)).not.toBeNull(); expect(validateExamFile("scan.stl", 0)).not.toBeNull(); expect(validateExamFile("scan.stl", 50 * 1024 * 1024 + 1)).not.toBeNull(); expect(validateExamFile("scan.stl", 134)).toBeNull(); });
  it("valida o comprimento exato de um STL binário", () => { const b = new ArrayBuffer(134); new DataView(b).setUint32(80, 1, true); expect(validBinaryStl(b)).toBe(true); new DataView(b).setUint32(80, 2, true); expect(validBinaryStl(b)).toBe(false); });
  it("vincula superior e inferior sem trocar arcadas ou usar mordida como arcada", () => { const upper = exam("upper.stl"); const lower = exam("lower.stl"); expect(scanPair([exam("bite1.stl"), lower, upper])).toEqual({ upper, lower }); });
  it("não fabrica a arcada ausente nem carrega arquivo de outra categoria", () => { expect(scanPair([exam("lower.stl"), exam("upper.stl", "report")]).upper).toBeNull(); });
});
