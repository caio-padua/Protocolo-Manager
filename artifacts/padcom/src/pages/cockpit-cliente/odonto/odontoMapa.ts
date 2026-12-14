// Mapa do segundo andar odontológico do Cockpit da Consulta.
// Somente navegação e rótulos: nenhum dado clínico é lido ou gravado nesta etapa.

export type OdontoGrupoId = "avaliacao" | "odontograma" | "plano";

export type OdontoSubId =
  | "anamnese-odonto" | "exame-clinico" | "periodontia-sondagem" | "medidas-coroa"
  | "minha-arcada" | "dente-selecionado" | "implantes-dentarios" | "estudio-lentes" | "marcacao-dentes"
  | "procedimentos-prioridades" | "simulacao-sorriso-gengiva" | "evolucao-dente" | "orcamento";

export interface OdontoSub {
  id: OdontoSubId;
  grupo: OdontoGrupoId;
  rotulo: string;
  /** Para que serve a subtela (texto fixo, sem dado do cliente). */
  finalidade: string;
  /** O que ainda falta ligar; exibido como estado explícito de indisponibilidade. */
  pendente: string;
}

export interface OdontoGrupo {
  id: OdontoGrupoId;
  rotulo: string;
}

export const ODONTO_GRUPOS: readonly OdontoGrupo[] = [
  { id: "avaliacao", rotulo: "Avaliação Odontológica" },
  { id: "odontograma", rotulo: "Odontograma 3D" },
  { id: "plano", rotulo: "Plano de Tratamento" },
];

const SEM_INTEGRACAO = "Ainda não integrado: não há leitura nem gravação de dados clínicos nesta etapa.";

export const ODONTO_SUBS: readonly OdontoSub[] = [
  { id: "anamnese-odonto", grupo: "avaliacao", rotulo: "Anamnese Odontológica",
    finalidade: "Histórico e queixa odontológica do cliente.", pendente: SEM_INTEGRACAO },
  { id: "exame-clinico", grupo: "avaliacao", rotulo: "Exame Clínico",
    finalidade: "Registro do exame clínico da boca e das estruturas vizinhas.", pendente: SEM_INTEGRACAO },
  { id: "periodontia-sondagem", grupo: "avaliacao", rotulo: "Periodontia e Sondagem",
    finalidade: "Sondagem periodontal e avaliação das gengivas.", pendente: SEM_INTEGRACAO },
  { id: "medidas-coroa", grupo: "avaliacao", rotulo: "Medidas da Coroa",
    finalidade: "Medidas das coroas dentárias.", pendente: SEM_INTEGRACAO },

  { id: "minha-arcada", grupo: "odontograma", rotulo: "Minha Arcada",
    finalidade: "Visão geral da arcada dentária do cliente.",
    pendente: "Ainda não integrado: o motor de odontograma 3D não está ligado e nenhum dado do cliente é lido." },
  { id: "dente-selecionado", grupo: "odontograma", rotulo: "Dente Selecionado",
    finalidade: "Detalhe de um dente escolhido na arcada.",
    pendente: "Ainda não integrado: depende do odontograma 3D e de dados clínicos do cliente." },
  { id: "implantes-dentarios", grupo: "odontograma", rotulo: "Implantes Dentários",
    finalidade: "Implantes dentários na arcada (diferente da ferramenta Implantes da primeira régua).",
    pendente: SEM_INTEGRACAO },
  { id: "estudio-lentes", grupo: "odontograma", rotulo: "Estúdio de Lentes",
    finalidade: "Planejamento de lentes de contato dentais.",
    pendente: "Ainda não integrado: não há motor 3D, envio de arquivos nem laboratório ligado." },
  { id: "marcacao-dentes", grupo: "odontograma", rotulo: "Marcação dos Dentes",
    finalidade: "Marcação de achados e procedimentos por dente.", pendente: SEM_INTEGRACAO },

  { id: "procedimentos-prioridades", grupo: "plano", rotulo: "Procedimentos e Prioridades",
    finalidade: "Lista de procedimentos propostos e sua ordem de prioridade.", pendente: SEM_INTEGRACAO },
  { id: "simulacao-sorriso-gengiva", grupo: "plano", rotulo: "Simulação de Sorriso e Gengiva",
    finalidade: "Simulação visual do resultado do sorriso e da gengiva.",
    pendente: "Ainda não integrado: não há motor de simulação nem imagens do cliente ligados." },
  { id: "evolucao-dente", grupo: "plano", rotulo: "Evolução por Dente",
    finalidade: "Acompanhamento da evolução de cada dente.", pendente: SEM_INTEGRACAO },
  { id: "orcamento", grupo: "plano", rotulo: "Orçamento",
    finalidade: "Orçamento do plano de tratamento.",
    pendente: "Ainda não integrado: não há tabela de preços, cobrança nem valores nesta etapa." },
];

export const subsDoGrupo = (grupo: OdontoGrupoId): OdontoSub[] => ODONTO_SUBS.filter((s) => s.grupo === grupo);
export const subPorId = (id: string | null | undefined): OdontoSub | null =>
  ODONTO_SUBS.find((s) => s.id === id) ?? null;
export const grupoDoSub = (sub: OdontoSubId): OdontoGrupo =>
  ODONTO_GRUPOS.find((g) => g.id === subPorId(sub)!.grupo)!;

/** Entradas de navegação acrescentadas à aba Imagens (somente Odontologia). Sem upload nem leitura. */
export interface OdontoImagemEntrada { id: string; rotulo: string; pendente: string }
export const ODONTO_IMAGENS: readonly OdontoImagemEntrada[] = [
  { id: "fotos-clinicas", rotulo: "Fotos Clínicas", pendente: "Sem envio nem leitura de fotos clínicas nesta etapa." },
  { id: "radiografias", rotulo: "Radiografias", pendente: "Sem envio nem leitura de radiografias nesta etapa." },
  { id: "tomografia-dicom", rotulo: "Tomografia DICOM", pendente: "Sem envio nem leitura de tomografias DICOM nesta etapa." },
  { id: "escaneamentos-stl", rotulo: "Escaneamentos STL", pendente: "Sem envio nem leitura de escaneamentos STL nesta etapa." },
];

/** Regra única: só Odontologia mostra o segundo andar; qualquer outra categoria limpa a seleção. */
export function selecaoValidaParaCategoria<T>(ehOdontologia: boolean, selecao: T | null): T | null {
  return ehOdontologia ? selecao : null;
}
