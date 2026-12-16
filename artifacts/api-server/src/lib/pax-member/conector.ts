/**
 * PAX MEMBER — conector. PAXMED e PAXCARE falam com o Member só por esta interface,
 * para que o Member possa virar serviço separado. Indisponível = degrada sem derrubar o atendimento.
 */
import { statusMember, type StatusMember } from "./servico";

export interface ConectorMember {
  status(clientId: number, empresaId: number | null): Promise<StatusMember>;
}
/** Implementação local (mesmo banco). Implementação remota: PENDENTE, documentada em docs/arquitetura/PAX-MEMBER.md. */
export const conectorLocal: ConectorMember = { status: statusMember };

export type StatusOuIndisponivel = { disponivel: true; status: StatusMember } | { disponivel: false; motivo: string };
export async function statusTolerante(clientId: number, empresaId: number | null, c: ConectorMember = conectorLocal): Promise<StatusOuIndisponivel> {
  try { return { disponivel: true, status: await c.status(clientId, empresaId) }; }
  catch { return { disponivel: false, motivo: "PAX Member indisponível no momento. O atendimento segue normal." }; }
}
