export interface PrescricaoComProtocolo {
  status: string;
  protocoloId: number | null;
}

export interface ProtocoloResumo {
  id: number;
  nome: string;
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

export function resolverNomeProtocolo(
  protocolos: ProtocoloResumo[] | undefined,
  protocoloId: number | null,
): string | null {
  if (protocoloId == null || !protocolos?.length) return null;
  const encontrado = protocolos.find((protocolo) => protocolo.id === protocoloId);
  const nome = encontrado?.nome?.trim();
  return nome ? nome : null;
}

export function rotuloFiltroProtocolo(
  filtrarPorProtocolo: boolean,
  nomeProtocolo: string | null,
): string {
  if (!filtrarPorProtocolo) return "Todas as receitas";
  return nomeProtocolo ? `Filtrado: ${nomeProtocolo}` : "Filtrado pelo tipo de dieta";
}

export function tituloFiltroProtocolo(
  filtrarPorProtocolo: boolean,
  nomeProtocolo: string | null,
): string {
  if (filtrarPorProtocolo) {
    return nomeProtocolo
      ? `Filtrando por ${nomeProtocolo}. Clique para ver todas as receitas`
      : "Clique para ver todas as receitas";
  }
  return nomeProtocolo
    ? `Clique para filtrar por ${nomeProtocolo}`
    : "Clique para filtrar pelo tipo de dieta do paciente";
}
