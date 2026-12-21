// Cadastro da empresa > aba "Comunicação": tipos e regras de tela dos canais oficiais da EMPRESA.
// O servidor é a fonte da verdade (validação, unicidade e estado de conexão); aqui só se espelha o necessário para a tela.
export const CANAIS = ["whatsapp_meta", "whatsapp_api", "telegram", "instagram", "telefone_voz"] as const;
export type Canal = (typeof CANAIS)[number];
export type EstadoConexao = "conectado" | "configurado" | "pendente" | "em_preparacao";

export interface CanalDto {
  canal: Canal;
  nomeExibicao: string; nomeAutomatico: boolean;
  identificador: string; ativo: boolean; observacao: string; gravado: boolean; origem: string | null; atualizadoEm: string | null;
  conexao: { estado: EstadoConexao; detalhe: string };
}
export interface ComunicacaoDto { empresaId: number; empresaNome: string; canais: CanalDto[] }

export const ROTULO_ESTADO: Record<EstadoConexao, string> = {
  conectado: "Conectado", configurado: "Configurado", pendente: "Pendente", em_preparacao: "Em preparação",
};
/** Cor do LED: verde só com prova (conectado); âmbar = configurado ou em preparação; cinza = pendente. */
export const COR_ESTADO: Record<EstadoConexao, "verde" | "ambar" | "cinza"> = {
  conectado: "verde", configurado: "ambar", pendente: "cinza", em_preparacao: "ambar",
};

export function usaNumero(c: Canal): boolean { return c === "whatsapp_meta" || c === "whatsapp_api" || c === "telefone_voz"; }

/** Mostra 5511977154000 como +55 (11) 97715-4000. Valor fora do padrão aparece como veio. */
export function numeroBonito(d: string): string {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : d;
}

/** O que a pessoa vê no campo: número formatado ou @usuário. */
export function valorDoCampo(c: Canal, identificador: string): string {
  return usaNumero(c) ? numeroBonito(identificador) : identificador;
}
