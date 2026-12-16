/**
 * PAX MEMBER — catálogo informativo das marcas do grupo PADCOM.
 * O catálogo NÃO é permissão de acesso, NÃO cria tenant e NÃO identifica entidade jurídica contratante.
 * Marca sem CNPJ mostra o marcador 00.000.000.000 (identificação futura), nunca um CNPJ válido.
 */
export const MARCADOR_SEM_CNPJ = "00.000.000.000";

export type GrupoMarca = "nucleo" | "assistencial" | "bem_estar_comercio" | "negocio_suporte" | "impacto" | "parceiro_entrada";
export type Marca = {
  id: string; nome: string; grupo: GrupoMarca; situacao: "ativa" | "prevista" | "entrada";
  nota?: string; lovable: boolean; cnpj: string;
  beneficio?: string; onboardingProprio?: boolean; integraEm?: string; papel?: string;
};
export const GRUPOS: Array<{ id: GrupoMarca; rotulo: string }> = [
  { id: "nucleo", rotulo: "Núcleo (mesmo andar)" },
  { id: "assistencial", rotulo: "Assistencial" },
  { id: "bem_estar_comercio", rotulo: "Bem-estar e comércio" },
  { id: "negocio_suporte", rotulo: "Negócio e suporte" },
  { id: "impacto", rotulo: "Impacto" },
  { id: "parceiro_entrada", rotulo: "Projetos de entrada e parceiros" },
];

const m = (id: string, nome: string, grupo: GrupoMarca, situacao: Marca["situacao"], lovable: boolean, nota?: string, extra: Partial<Marca> = {}): Marca =>
  ({ id, nome, grupo, situacao, lovable, nota, cnpj: MARCADOR_SEM_CNPJ, ...extra });

export const MARCAS: Marca[] = [
  m("padcom", "PADCOM", "nucleo", "ativa", false, "Holding que administra o grupo."),
  m("paxmember", "PAX MEMBER", "nucleo", "ativa", false, "Identidade cadastral, benefícios e relacionamentos. Nasce portátil."),
  m("paxcare", "PAXCARE", "nucleo", "ativa", true, "Portal do paciente e cofre. A PAXSTORE é integrada a ele."),
  m("paxmed", "PAXMED", "nucleo", "ativa", true, "Sistema clínico licenciado."),
  m("paxodonto", "PAXODONTO", "assistencial", "ativa", false),
  m("paxprotetico", "PAXPROTÉTICO", "assistencial", "ativa", false),
  m("paxhome", "PAXHOME", "assistencial", "ativa", true, "Assistencial separado."),
  m("paxlab", "PAXLAB", "assistencial", "ativa", true),
  m("paxpharma", "PAXPHARMA", "assistencial", "ativa", true),
  m("paxstore", "PAXSTORE", "bem_estar_comercio", "ativa", false, "Loja integrada ao PAXCARE.", { integraEm: "paxcare" }),
  m("paxfit", "PAXFIT", "bem_estar_comercio", "ativa", true),
  m("paxbeauty", "PAXBEAUTY", "bem_estar_comercio", "ativa", true),
  m("paxsense", "PAXSENSE", "bem_estar_comercio", "ativa", false, "Antigo PAXSCENT. Não duplicar."),
  m("paxprice", "PAXPRICE", "bem_estar_comercio", "ativa", true, "Cotação e comparação de preços. Não é vendedor.", { papel: "cotacao" }),
  m("paxmkt", "PAXMKT", "negocio_suporte", "ativa", true),
  m("paxfinance", "PAXFINANCE", "negocio_suporte", "ativa", false),
  m("paxinvest", "PAXINVEST", "negocio_suporte", "ativa", true, "Onboarding próprio (serviço regulado).", { onboardingProprio: true }),
  m("paximpacto", "PAXIMPACTO / PAX ONG / PAX Impacto Social Foundation", "impacto", "prevista", true, "Iniciativa prevista. Onboarding próprio.", { onboardingProprio: true }),
  m("dresteves", "DRESTEVES", "parceiro_entrada", "entrada", false, "Projeto de entrada/parceiro. Não é filial presumida."),
  m("doutorcaiopadua", "DOUTOR CAIO PADUA", "parceiro_entrada", "entrada", false, "Projeto de entrada/parceiro. Não é filial presumida."),
];

/** Empresas participantes com CNPJ real: lidas do cadastro (tabela empresas), nunca digitadas aqui. */
export const INSTITUTOS_IDS = [5, 14] as const;

/** Unidades que podem reconhecer o membro (todas, exceto a holding e o próprio Member). Em produção exigem identificação jurídica. */
export const UNIDADES_RECONHECIMENTO = MARCAS.filter((x) => x.id !== "padcom" && x.id !== "paxmember");
export const unidadePorId = (id: string): Marca | undefined => UNIDADES_RECONHECIMENTO.find((x) => x.id === id);
/** Benefício de demonstração (fixture DEV). Nunca é preço nem condição comercial real. */
export const beneficioDemonstracao = (u: Marca): string =>
  u.id === "paxlab" ? "Condições de membro em exames laboratoriais (demonstração DEV, sem preço real)." : `Condições de membro próprias de ${u.nome} (demonstração DEV, sem preço real).`;
