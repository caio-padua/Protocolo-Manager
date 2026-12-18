// Métricas de produção: tempo por peça, devoluções e aprovação na primeira revisão. Sem dados = null, nunca zero inventado.
export interface EventoPeca { fdi: number; tipo: "inicio" | "fim" | "devolucao" | "aprovacao"; em: number; revisao?: number }
export function metricas(ev: EventoPeca[]) {
  const por = new Map<number, EventoPeca[]>(); for (const e of ev) (por.get(e.fdi) ?? por.set(e.fdi, []).get(e.fdi)!).push(e);
  return [...por.entries()].map(([fdi, es]) => {
    const ini = es.find((e) => e.tipo === "inicio"), fim = [...es].reverse().find((e) => e.tipo === "fim");
    const devolucoes = es.filter((e) => e.tipo === "devolucao").length;
    const aprov = es.find((e) => e.tipo === "aprovacao");
    return { fdi, minutos: ini && fim && fim.em >= ini.em ? Math.round((fim.em - ini.em) / 60000) : null, devolucoes,
      aprovadaNaPrimeiraRevisao: aprov ? devolucoes === 0 : null };
  });
}
