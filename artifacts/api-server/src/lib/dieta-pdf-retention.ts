/** A expiração descreve um arquivo antigo já removido, não apenas sua idade. */
export const DIETA_PDF_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

export function isDietaPdfExpired(
  plano: { pdfStorageKey: string | null; emitidoEm: Date },
  now = Date.now(),
): boolean {
  return !plano.pdfStorageKey &&
    plano.emitidoEm.getTime() < now - DIETA_PDF_RETENTION_MS;
}
