// Catálogo do terceiro botão de cada painel da vitrine ("Projeto"): implantes, coroas, pontes e lentes.
// Fonte única dos rótulos e do que ainda falta portar. Nenhuma geometria é calculada aqui.
// Contrato de arquitetura: specs/odonto-estudio-projeto.md.

export type FerramentaProjeto = "implante" | "coroa" | "ponte" | "lente";
export type SaidaProjeto = "apresentar-cliente" | "enviar-protetico";

export interface FerramentaProjetoDef {
  id: FerramentaProjeto;
  rotulo: string;
  /** O que o dentista faz com ela. */
  finalidade: string;
  /** O que ainda falta portar ou ligar. Texto exibido como estado explícito de indisponibilidade. */
  pendente: string;
}

export interface SaidaProjetoDef {
  id: SaidaProjeto;
  rotulo: string;
  pendente: string;
}

const MOTOR = "Falta portar o motor de segmentação dos dentes (um dente por número FDI) do repositório do Dr. Esteves.";

export const FERRAMENTAS_PROJETO: ReadonlyArray<FerramentaProjetoDef> = [
  { id: "implante", rotulo: "Implante",
    finalidade: "Escolher o implante, posicionar no osso e ajustar eixo, profundidade e rotação em passos de 0,1 mm e 1 grau.",
    pendente: `${MOTOR} Falta também o catálogo de implantes e o encaixe (posição, eixo e perfil de emergência).` },
  { id: "coroa", rotulo: "Coroa",
    finalidade: "Projetar a coroa sobre o implante ou sobre o preparo, com contorno anatômico, contato com vizinhos e margem.",
    pendente: `${MOTOR} Falta a coroa anatômica e a operação de encaixe sobre o implante.` },
  { id: "ponte", rotulo: "Ponte",
    finalidade: "Ligar dois ou mais dentes ou implantes pilares com os elementos intermediários, dente a dente.",
    pendente: "Não existe no repositório de origem. Precisa ser desenhada aqui, depois que coroa e implante estiverem prontos." },
  { id: "lente", rotulo: "Lente",
    finalidade: "Criar a lente de cada dente com espessura própria (0,2, 0,4 ou 0,6 mm) e desenhar a margem de cada uma.",
    pendente: `${MOTOR} Falta a casca da lente, o desenho da margem por dente e a verificação de que a lente é um sólido fechado.` },
];

export const SAIDAS_PROJETO: ReadonlyArray<SaidaProjetoDef> = [
  { id: "apresentar-cliente", rotulo: "Apresentar ao cliente",
    pendente: "Falta a versão de apresentação (antes e depois lado a lado, sem dados técnicos)." },
  { id: "enviar-protetico", rotulo: "Enviar ao protético",
    pendente: "Falta o pacote de fabricação (um STL por peça, medidas, conferência da malha e registro de quem enviou e quando) e a revisão do dentista antes da liberação." },
];

export const ferramentaProjeto = (id: FerramentaProjeto | null | undefined): FerramentaProjetoDef | null =>
  FERRAMENTAS_PROJETO.find((f) => f.id === id) ?? null;
