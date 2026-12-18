// Acesso do laboratório: só a ordem concedida, com expiração, revogação imediata e histórico.
export interface Concessao { ordemId: number; empresaClinicaId: number; laboratorioId: number; expiraEm: number; revogadaEm: number | null; historico: { evento: string; em: number }[]; }
export function conceder(ordemId: number, empresaClinicaId: number, laboratorioId: number, agora: number, validadeMs: number): Concessao {
  if (validadeMs <= 0) throw new Error("Validade obrigatória.");
  return { ordemId, empresaClinicaId, laboratorioId, expiraEm: agora + validadeMs, revogadaEm: null, historico: [{ evento: "concedida", em: agora }] };
}
export function revogar(c: Concessao, agora: number) { if (c.revogadaEm === null) { c.revogadaEm = agora; c.historico.push({ evento: "revogada", em: agora }); } }
export function pode(c: Concessao, q: { ordemId: number; laboratorioId: number }, agora: number): boolean {
  const ok = c.ordemId === q.ordemId && c.laboratorioId === q.laboratorioId && c.revogadaEm === null && agora < c.expiraEm;
  c.historico.push({ evento: ok ? "acesso" : "negado", em: agora });
  return ok;
}
