// Mapa do segundo andar odontológico do Cockpit da Consulta.
// Somente navegação e rótulos: nenhum dado clínico é lido ou gravado nesta etapa.

export type OdontoGrupoId = "avaliacao" | "odontograma" | "plano";
/** Botão exclusivo de HOF: ocupa o lugar do terceiro botão, nunca soma um quarto. */
export type OdontoGrupoAbertoId = OdontoGrupoId | "hof" | "bucomaxilo" | "pax-protetico" | "recepcao";
/** Botões exclusivos do laboratório protético (categoria Protético). */
/** Nome padrão do produto do laboratório; o nome real vem do banco (rótulo `produto_nome`). Decisão do Dr. Caio em 20/12/2026: DentalWorks. */
export const PAX_PROTETICO_ROTULO = "PAX DentalWorks";
export const RECEPCAO_ROTULO_PADRAO = "Chegada do Caso";
export const HOF_ROTULO = "HOF — Antes e Depois";
export const BUCOMAXILO_ROTULO = "Bucomaxilo — Face e Implantes";

export type OdontoSubId =
  | "anamnese-odonto" | "exame-clinico" | "periodontia-sondagem" | "medidas-coroa"
  | "paineis" | "arquivos" | "estudio-lentes" | "marcacao-dentes" | "estudos-ia" | "pintura-arcada"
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

  { id: "paineis", grupo: "odontograma", rotulo: "Painéis",
    finalidade: "Vitrine com até três telas (Painel 1, 2 e 3); cada uma escolhe o conteúdo e as opções.",
    pendente: "Ainda não integrado." },
  { id: "arquivos", grupo: "odontograma", rotulo: "Arquivos",
    finalidade: "Importar ZIP ou STL, abrir arquivos, baixar, gravar no prontuário e ver as provas.",
    pendente: "Ainda não integrado." },
  { id: "estudio-lentes", grupo: "odontograma", rotulo: "Estúdio de Lentes",
    finalidade: "Planejamento de lentes de contato dentais.",
    pendente: "Ainda não integrado: não há motor 3D, envio de arquivos nem laboratório ligado." },
  { id: "marcacao-dentes", grupo: "odontograma", rotulo: "Marcação dos Dentes",
    finalidade: "Marcação de achados e procedimentos por dente.", pendente: SEM_INTEGRACAO },
  { id: "estudos-ia", grupo: "odontograma", rotulo: "Estudos com 3 IAs (por data)",
    finalidade: "Estudos reais da arcada com três inteligências artificiais, gravados por data e comparáveis entre si.",
    pendente: "Ainda não há estudo gravado para este cliente." },
  { id: "pintura-arcada", grupo: "odontograma", rotulo: "Pintura da Arcada (IA de imagem)",
    finalidade: "A IA de imagem pinta gengiva e esmalte sobre o STL real; a cor vira a separação dente x gengiva, comparada com o corte manual. Só na categoria PAXODONTO.",
    pendente: "Ainda não há pintura gravada para este cliente." },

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

/** Subtelas exclusivas da categoria PAXODONTO (nunca aparecem em Protético/DentalWorks). */
export const SUBS_SOMENTE_PAXODONTO: readonly OdontoSubId[] = ["pintura-arcada"];
export const subsDoGrupo = (grupo: OdontoGrupoId, paxOdonto = true): OdontoSub[] => ODONTO_SUBS.filter((s) => s.grupo === grupo && (paxOdonto || !SUBS_SOMENTE_PAXODONTO.includes(s.id)));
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

/** O terceiro botão (último à direita) vira o da especialidade facial; os dois primeiros nunca mudam e nunca há quarto botão. */
export function gruposDaRegua(facial: "hof" | "bucomaxilo" | null | boolean, protetico = false, rotuloRecepcao: string = RECEPCAO_ROTULO_PADRAO, rotuloProduto: string = PAX_PROTETICO_ROTULO): ReadonlyArray<{ id: OdontoGrupoAbertoId; rotulo: string }> {
  // Laboratório: produto do laboratório (a Coroa; nome vem do banco) + Odontograma ao lado + botão de recebimento do caso (nome vem do banco).
  if (protetico) return [
    { id: "pax-protetico", rotulo: rotuloProduto },
    { id: "odontograma", rotulo: "Odontograma 3D" },
    { id: "recepcao", rotulo: rotuloRecepcao },
  ];
  const f = facial === true ? "hof" : facial || null;
  if (!f) return ODONTO_GRUPOS;
  return [...ODONTO_GRUPOS.slice(0, 2), f === "hof" ? { id: "hof", rotulo: HOF_ROTULO } : { id: "bucomaxilo", rotulo: BUCOMAXILO_ROTULO }];
}
