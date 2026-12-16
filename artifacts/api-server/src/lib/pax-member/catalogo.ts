/**
 * PAX MEMBER — catálogo informativo das marcas do grupo PADCOM.
 * O catálogo NÃO é permissão de acesso, NÃO cria tenant e NÃO identifica entidade jurídica contratante.
 * Marca sem CNPJ mostra o marcador 00.000.000.000 (identificação futura), nunca um CNPJ válido.
 */
export const MARCADOR_SEM_CNPJ = "00.000.000.000";

export type GrupoMarca = "nucleo" | "negocios" | "comercio_cotacao" | "bem_estar" | "financeiro" | "marketing" | "impacto";
export type Marca = {
  id: string; nome: string; grupo: GrupoMarca; situacao: "ativa" | "prevista" | "entrada";
  nota?: string; lovable: boolean; cnpj: string;
  beneficio?: string; onboardingProprio?: boolean; integraEm?: string; papel?: string;
};
export const GRUPOS: Array<{ id: GrupoMarca; rotulo: string }> = [
  { id: "nucleo", rotulo: "Núcleo" },
  { id: "negocios", rotulo: "Negócios" },
  { id: "comercio_cotacao", rotulo: "Comércio e cotação" },
  { id: "bem_estar", rotulo: "Bem-estar" },
  { id: "financeiro", rotulo: "Financeiro" },
  { id: "marketing", rotulo: "Marketing e comunicação" },
  { id: "impacto", rotulo: "Impacto" },
];

const m = (id: string, nome: string, grupo: GrupoMarca, situacao: Marca["situacao"], lovable: boolean, nota?: string, extra: Partial<Marca> = {}): Marca =>
  ({ id, nome, grupo, situacao, lovable, nota, cnpj: MARCADOR_SEM_CNPJ, ...extra });

export const MARCAS: Marca[] = [
  m("padcom", "PADCOM", "nucleo", "ativa", false, "Holding que administra o grupo."),
  m("paxmember", "PAX MEMBER", "negocios", "ativa", false, "Identidade cadastral, benefícios e relacionamentos. Nasce portátil."),
  m("paxcare", "PAXCARE", "negocios", "ativa", true, "Portal do paciente e cofre. A PAXSTORE é integrada a ele."),
  m("paxmed", "PAXMED", "negocios", "ativa", true, "Sistema clínico licenciado."),
  m("paxodonto", "PAXODONTO", "negocios", "ativa", false),
  m("paxprotetico", "PAXPROTÉTICO", "negocios", "ativa", false),
  m("paxhome", "PAXHOME", "negocios", "ativa", true, "Assistencial separado."),
  m("paxlab", "PAXLAB", "comercio_cotacao", "ativa", true),
  m("paxpharma", "PAXPHARMA", "comercio_cotacao", "ativa", true),
  m("paxstore", "PAXSTORE", "comercio_cotacao", "ativa", false, "Loja integrada ao PAXCARE.", { integraEm: "paxcare" }),
  m("paxfit", "PAXFIT", "bem_estar", "ativa", true),
  m("paxbeauty", "PAXBEAUTY", "bem_estar", "ativa", true),
  m("paxsense", "PAXSENSE", "bem_estar", "ativa", false, "Antigo PAXSCENT. Não duplicar."),
  m("paxprice", "PAXPRICE", "comercio_cotacao", "ativa", true, "Cotação e comparação de preços. Não é vendedor.", { papel: "cotacao" }),
  m("paxmkt", "PAXMKT", "marketing", "ativa", true),
  m("paxfinance", "PAXFINANCE", "financeiro", "ativa", false),
  m("paxinvest", "PAXINVEST", "financeiro", "ativa", true, "Onboarding próprio (serviço regulado).", { onboardingProprio: true }),
  m("paximpacto", "PAXIMPACTO / PAX ONG / PAX Impacto Social Foundation", "impacto", "prevista", true, "Iniciativa prevista. Onboarding próprio.", { onboardingProprio: true }),
  m("dresteves", "DRESTEVES", "marketing", "entrada", false, "Cliente do PAXMKT. Não é unidade PAX.", { papel: "cliente_paxmkt" }),
  m("doutorcaiopadua", "DOUTOR CAIO PADUA", "marketing", "entrada", false, "Cliente do PAXMKT. Não é unidade PAX.", { papel: "cliente_paxmkt" }),
];

/** Empresas participantes com CNPJ real: lidas do cadastro (tabela empresas), nunca digitadas aqui. */
export const INSTITUTOS_IDS = [5, 14] as const;

/** Unidades que podem reconhecer o membro (todas, exceto a holding e o próprio Member). Em produção exigem identificação jurídica. */
export const UNIDADES_RECONHECIMENTO = MARCAS.filter((x) => x.id !== "padcom" && x.id !== "paxmember" && x.papel !== "cliente_paxmkt");
export const unidadePorId = (id: string): Marca | undefined => UNIDADES_RECONHECIMENTO.find((x) => x.id === id);
/** Benefício de demonstração (fixture DEV). Nunca é preço nem condição comercial real. */
export const beneficioDemonstracao = (u: Marca): string =>
  u.id === "paxlab" ? "Condições de membro em exames laboratoriais (demonstração DEV, sem preço real)." : `Condições de membro próprias de ${u.nome} (demonstração DEV, sem preço real).`;
