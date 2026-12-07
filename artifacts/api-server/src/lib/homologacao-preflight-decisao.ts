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
