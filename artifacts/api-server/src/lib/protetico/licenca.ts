// PAX DentalWorks: licença por módulo (assinatura da empresa) e permissão por perfil. Regras puras, sem banco.
// Dois motivos de bloqueio, sempre distintos: "não contratado" (a empresa não assinou) e "sem permissão" (o perfil não pode).

export const MODULOS_CONHECIDOS = ["base", "visualizador_3d", "maquinas", "estoque", "financeiro", "rede", "inteligencia", "odontograma_3d"] as const;
export type ModuloChave = (typeof MODULOS_CONHECIDOS)[number];
export type MotivoBloqueio = "nao_contratado" | "sem_permissao";
export interface Acesso { liberado: boolean; motivo: MotivoBloqueio | null }
export type MapaAcesso = Record<string, Acesso>;
export interface ModuloLinha { chave: string; nome: string; descricao: string; estado: "ativo" | "disponivel"; perfis: string[] }

/** Dono da plataforma passa pela permissão de perfil, nunca pela assinatura: a licença vale para a empresa consultada. */
export const PERFIL_DONO = "platform_owner";

export function acessoDoModulo(m: ModuloLinha | undefined, perfil: string): Acesso {
  if (!m || m.estado !== "ativo") return { liberado: false, motivo: "nao_contratado" };
  if (m.perfis.length > 0 && perfil !== PERFIL_DONO && !m.perfis.includes(perfil)) return { liberado: false, motivo: "sem_permissao" };
  return { liberado: true, motivo: null };
}

/** Todo módulo conhecido aparece no mapa; sem linha para a empresa = não contratado. */
export function mapaDeAcessos(linhas: readonly ModuloLinha[], perfil: string): MapaAcesso {
  const mapa: MapaAcesso = {};
  for (const chave of MODULOS_CONHECIDOS) mapa[chave] = acessoDoModulo(linhas.find((l) => l.chave === chave), perfil);
  for (const l of linhas) if (!(l.chave in mapa)) mapa[l.chave] = acessoDoModulo(l, perfil);
  return mapa;
}

export const liberado = (mapa: MapaAcesso, chave: string): boolean => mapa[chave]?.liberado === true;

/** Módulo que cada área do espaço de trabalho exige. Fresadora e forno compartilham o módulo de máquinas. */
export const MODULO_DA_SECAO: Record<string, ModuloChave> = {
  "visao-geral": "base", ordens: "base", caso: "base", clinicas: "base", modulos: "base",
  fresadora: "maquinas", forno: "maquinas", estoque: "estoque", financeiro: "financeiro",
};

/** Atalhos do cockpit: cada um abre uma área do DentalWorks (a área vem do banco pela chave do atalho). */
export const ATALHOS_DENTALWORKS = {
  producao_3d: { secao: "caso", modulo: "base" },
  fresadora: { secao: "fresadora", modulo: "maquinas" },
  forno: { secao: "forno", modulo: "maquinas" },
  estoque: { secao: "estoque", modulo: "estoque" },
  ordens: { secao: "ordens", modulo: "base" },
  clinicas: { secao: "clinicas", modulo: "base" },
  financeiro: { secao: "financeiro", modulo: "financeiro" },
  visao_geral: { secao: "visao-geral", modulo: "base" },
  modulos: { secao: "modulos", modulo: "base" },
} as const satisfies Record<string, { secao: string; modulo: ModuloChave }>;
export type AtalhoChave = keyof typeof ATALHOS_DENTALWORKS;
/** Botões do cartão do cliente que um atalho pode substituir: as seis avaliações e o Pulso Diário (que leva junto o botão Diretriz). */
export const BOTOES_SUBSTITUIVEIS = ["bioimpedancia", "antropometria", "dinamometria", "calorimetria", "ultrassom", "outras", "pulso_diario"] as const;
export const ehBotaoSubstituivel = (v: unknown): boolean => typeof v === "string" && (BOTOES_SUBSTITUIVEIS as readonly string[]).includes(v);
/** Posições de atalho: uma por botão substituível. */
export const POSICOES_ATALHO = BOTOES_SUBSTITUIVEIS.length;

export const ehAtalhoValido = (v: unknown): v is AtalhoChave => typeof v === "string" && Object.prototype.hasOwnProperty.call(ATALHOS_DENTALWORKS, v);

export function mensagemBloqueio(nomeModulo: string, motivo: MotivoBloqueio): string {
  return motivo === "nao_contratado"
    ? `O módulo "${nomeModulo}" não está contratado por esta empresa.`
    : `Seu perfil não tem permissão para o módulo "${nomeModulo}".`;
}
