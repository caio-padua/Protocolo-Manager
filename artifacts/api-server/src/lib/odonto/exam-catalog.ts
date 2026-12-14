// Importado de caio-padua/DRESTEVES@17f0e42d (src/lib). Logica pura, sem navegador. Nao editar a regra aqui sem registrar a divergencia.
import { z } from "zod/v4";

export const examCategories = [
  { id: "photo", label: "Fotografia clínica", group: "Fotos" },
  { id: "scan", label: "Escaneamento intraoral 3D", group: "Escaneamentos" },
  { id: "periapical", label: "Radiografia periapical", group: "Radiografias intraorais" },
  { id: "bitewing", label: "Radiografia interproximal (bitewing)", group: "Radiografias intraorais" },
  { id: "occlusal", label: "Radiografia oclusal", group: "Radiografias intraorais" },
  { id: "panoramic", label: "Radiografia panorâmica", group: "Radiografias extraorais" },
  { id: "cephalometric", label: "Telerradiografia / cefalometria", group: "Radiografias extraorais" },
  { id: "tmj", label: "Radiografia da ATM", group: "Radiografias extraorais" },
  { id: "cbct", label: "Tomografia de feixe cônico (TCFC)", group: "Tomografias" },
  { id: "ct", label: "Tomografia computadorizada médica", group: "Tomografias" },
  { id: "mri", label: "Ressonância magnética da ATM", group: "Outros exames" },
  { id: "ultrasound", label: "Ultrassonografia", group: "Outros exames" },
  { id: "laboratory", label: "Exame laboratorial / anatomopatológico", group: "Outros exames" },
  { id: "request", label: "Pedido de exame", group: "Documentos" },
  { id: "report", label: "Laudo / documentação", group: "Documentos" },
  { id: "unclassified", label: "Confirmar categoria", group: "A classificar" },
] satisfies Array<{ id: string; label: string; group: string }>;

export const categorySchema = z.string().refine((v) => examCategories.some((c) => c.id === v), "Categoria inválida");
export const accessSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/u) });
export const maxExamBytes = 50 * 1024 * 1024;
export const examSchema = z.object({
  id: z.string(), category: z.string(), title: z.string(), file_name: z.string().nullable(), storage_path: z.string().nullable(),
  byte_size: z.number().nullable(), status: z.string(), notes: z.string(), created_at: z.string(),
});
export type ClinicalExam = z.infer<typeof examSchema>;
export type ExamSuggestion = { category: string; certain: boolean };
export type ExamPair = { upper: ClinicalExam | null; lower: ClinicalExam | null };
export type ScanFiles = { upper: string | null; lower: string | null };

/** Suggests an exam category without diagnosing or guessing a radiograph subtype from its extension.
 * @param name File name to inspect.
 * @returns Suggested category and confidence.
 */
export function classifyExam(name: string): ExamSuggestion {
  const n = name.toLowerCase().normalize("NFD").replaceAll(/[\u0300-\u036F]/gu, "");
  if (/\.(stl|ply|obj)$/u.test(n)) { return { category: "scan", certain: true }; }
  if (/periapical/u.test(n)) { return { category: "periapical", certain: true }; }
  if (/bitewing|interproximal/u.test(n)) { return { category: "bitewing", certain: true }; }
  if (/panoram/u.test(n)) { return { category: "panoramic", certain: true }; }
  if (/telerrad|cefalometr/u.test(n)) { return { category: "cephalometric", certain: true }; }
  if (/oclusal/u.test(n)) { return { category: "occlusal", certain: true }; }
  if (/escaneamento/u.test(n) && n.endsWith(".zip")) { return { category: "scan", certain: true }; }
  if (n.endsWith(".dcm")) { return { category: "unclassified", certain: false }; }
  if (/solicit|pedido|ordersheet/u.test(n)) { return { category: "request", certain: true }; }
  return { category: "unclassified", certain: false };
}

/** Bounds supported inputs before upload; executable and active document formats are refused.
 * @param name File name.
 * @param size Byte size.
 * @returns Validation error or null.
 */
export function validateExamFile(name: string, size: number): string | null {
  if (size <= 0 || size > maxExamBytes) { return "Envie um arquivo de até 50 MB, não vazio."; }
  if (!/\.(pdf|zip|stl|ply|obj|dcm|jpg|jpeg|png|webp)$/iu.test(name)) { return "Formato aceito: PDF, ZIP, STL, PLY, OBJ, DICOM, JPG, PNG ou WebP."; }
  return null;
}

/** Verifies the exact triangle payload length of binary STL files.
 * @param buffer Raw STL data.
 * @returns Whether the triangle payload is complete.
 */
export function validBinaryStl(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 84) { return false; }
  const count = new DataView(buffer).getUint32(80, true);
  return count > 0 && buffer.byteLength === 84 + count * 50;
}

/** Locates paired STL jaws without fabricating missing geometry or relying on row order.
 * @param exams Received exams.
 * @returns Original upper and lower files.
 */
export function scanPair(exams: ReadonlyArray<ClinicalExam>): ExamPair {
  const scans = exams.filter((e) => e.category === "scan" && e.status === "received" && /\.stl$/iu.test(e.file_name ?? ""));
  return {
    upper: scans.find((e) => /upper|superior|maxilar/iu.test(e.file_name ?? "")) ?? null,
    lower: scans.find((e) => /lower|inferior|mandib/iu.test(e.file_name ?? "")) ?? null,
  };
}
