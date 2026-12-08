export interface PrescricaoComProtocolo {
  status: string;
  protocoloId: number | null;
}

/**
 * The API returns prescriptions newest-first, so the first active prescription
 * with a protocol is the patient's most recent diet type.
 */
export function protocoloIdAtivoMaisRecente(
  prescricoes: PrescricaoComProtocolo[],
): number | null {
  const ativa = prescricoes.find(
    (prescricao) =>
      prescricao.status === "ativa" && prescricao.protocoloId !== null,
  );
  return ativa?.protocoloId ?? null;
}
