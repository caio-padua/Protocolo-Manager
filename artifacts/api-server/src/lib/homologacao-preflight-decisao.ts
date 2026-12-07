export interface VerificacaoPreflight {
  item: string;
  estado: "ok" | "falha" | "nao_verificado";
  detalhe: string;
  acaoHumana: string | null;
}

/** Ausência de evidência não autoriza homologação nem equivale a sucesso. */
export function decidirPreflight(verificacoes: readonly VerificacaoPreflight[]): "GO" | "NO-GO" {
  return verificacoes.length > 0 && verificacoes.every(v => v.estado === "ok") ? "GO" : "NO-GO";
}

/** Valida a URL completa internamente, inclusive segredo, sem devolvê-la à interface. */
export function webhookEvolutionConfere(config:{enabled?:boolean;url?:string;events?:string[]},esperado:string|null):boolean {
  if(!esperado)return false;
  try {
    return new URL(esperado).protocol==="https:" && config.enabled===true && config.url===esperado
      && Array.isArray(config.events) && config.events.includes("MESSAGES_UPSERT");
  } catch {return false;}
}
