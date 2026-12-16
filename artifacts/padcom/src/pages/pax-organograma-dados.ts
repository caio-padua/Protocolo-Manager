// Dados iniciais do PAX Organograma (montador). Texto dos cards é RASCUNHO editável pelo Dr. Caio (DEV).
export type Setor = { id: string; nome: string; cor: string };
export type Bloco = {
  id: string; tipo: "card" | "faixa"; x: number; y: number; w: number;
  titulo: string; subtitulo: string; vantagens: [string, string, string]; setor: string; recolhido?: boolean;
};
export type Ligacao = { id: string; de: string; para: string; tipo: "governanca" | "integracao"; rotulo?: string; cor?: string; espessura?: number; forma?: "reta" | "l-h" | "l-v" | "degrau"; dobra?: number };
export type ItemLegenda = { id: string; tipo: "governanca" | "integracao"; texto: string };
export type Organograma = { titulo: string; setores: Setor[]; blocos: Bloco[]; ligacoes: Ligacao[]; legenda?: ItemLegenda[] };
export const LEGENDA_INICIAL: ItemLegenda[] = [
  { id: "g1", tipo: "governanca", texto: "Governança" },
  { id: "i1", tipo: "integracao", texto: "Integração" },
];

export const CHAVE = "pax-organograma-montador-v1";
export const GRADE = 10;
export const ALTURA_CARD = 150;
export const ALTURA_FAIXA = 80;

export const SETORES_INICIAIS: Setor[] = [
  { id: "nucleo", nome: "Núcleo", cor: "#5B3F8C" },
  { id: "negocios", nome: "Negócios", cor: "#1F4E79" },
  { id: "comercio", nome: "Comércio e cotação", cor: "#2E7D32" },
  { id: "bem-estar", nome: "Bem-estar", cor: "#B7791F" },
  { id: "financeiro", nome: "Financeiro", cor: "#B23A3A" },
  { id: "marketing", nome: "Marketing e comunicação", cor: "#C26A12" },
  { id: "impacto", nome: "Impacto", cor: "#7A4F9A" },
  { id: "clinicas", nome: "Clínicas independentes", cor: "#2A7F8E" },
  { id: "clientes", nome: "Clientes do PAXMKT", cor: "#6B7280" },
];

const b = (id: string, x: number, y: number, titulo: string, subtitulo: string, v: [string, string, string], setor: string, tipo: Bloco["tipo"] = "card", w = 230): Bloco =>
  ({ id, tipo, x, y, w, titulo, subtitulo, vantagens: v, setor });

export const ORGANOGRAMA_INICIAL: Organograma = {
  titulo: "PAX Organograma",
  setores: SETORES_INICIAIS,
  blocos: [
    b("padcom", 510, 10, "PADCOM", "Holding · governança do ecossistema", ["Governa todas as unidades", "Define regras comuns", "Dona das marcas PAX"], "nucleo"),
    b("paxmed", 130, 210, "PAXMED", "Sistema clínico licenciado", ["Clínicas e profissionais", "Reconhece o PAX Member", "Clínicas independentes conectadas"], "negocios"),
    b("paxmember", 510, 210, "PAX MEMBER", "Identidade e vínculos", ["Identidade única por CPF", "Adesão gratuita por clique", "Benefícios do ecossistema"], "negocios"),
    b("paxcare", 890, 210, "PAXCARE", "Portal do cliente · B2C", ["Cofre e autorizações", "Convida para o PAXONE", "Loja PAXSTORE integrada"], "negocios"),
    b("reconhecimento", 130, 400, "RECONHECIMENTO PAX MEMBER EM TODAS AS UNIDADES", "CPF informado, identidade verificada, status e benefícios, vínculo só se autorizado", ["Sem duplicar a pessoa", "CPF não libera prontuário", "Cada unidade reconhece o membro"], "nucleo", "faixa", 990),
    b("paxone", 10, 520, "PAXONE", "Círculo exclusivo de membros", ["Só por convite do PAXCARE", "Exige ZapSign assinada", "Ferramentas exclusivas (a definir)"], "negocios"),
    b("paxodonto", 270, 520, "PAXODONTO", "Odontologia", ["Atendimento odontológico", "Condições de membro", "Prontuário separado"], "negocios"),
    b("paxprotetico", 530, 520, "PAXPROTÉTICO", "Fluxo protético", ["Trabalho protético", "Ligado à odontologia", "Condições de membro"], "negocios"),
    b("paxhome", 790, 520, "PAXHOME", "Assistência domiciliar", ["Atendimento em casa", "Assistencial separado", "Condições de membro"], "negocios"),
    b("paxstore", 10, 700, "PAXSTORE", "Módulo comercial", ["Loja integrada ao PAXCARE", "Compra só por escolha", "Condições de membro"], "comercio"),
    b("paxlab", 270, 700, "PAXLAB", "Catálogo e serviços", ["Exames laboratoriais", "Condições de membro", "Resultado não vira publicidade"], "comercio"),
    b("paxpharma", 530, 700, "PAXPHARMA", "Farmácia", ["Produtos farmacêuticos", "Condições de membro", "Receita exigida quando cabe"], "comercio"),
    b("paxprice", 790, 700, "PAXPRICE", "Comparador de preços", ["Compara e cota", "Não vende", "Ajuda a escolher melhor"], "comercio"),
    b("paxfit", 10, 880, "PAXFIT", "Fitness", ["Treino e movimento", "Condições de membro", "Sem substituir avaliação"], "bem-estar"),
    b("paxbeauty", 270, 880, "PAXBEAUTY", "Beleza", ["Serviços de beleza", "Condições de membro", "Contratação independente"], "bem-estar"),
    b("paxsense", 530, 880, "PAXSENSE", "Perfumaria e sensorial", ["Linha sensorial", "Antigo PAXSCENT", "Condições de membro"], "bem-estar"),
    b("paxfinance", 790, 880, "PAXFINANCE", "Gestão financeira", ["Controle financeiro", "Trilhas separadas", "Sem uso de dado de saúde"], "financeiro"),
    b("paxinvest", 1050, 880, "PAXINVEST", "Onboarding próprio", ["Serviço regulado", "Cadastro próprio", "Fora do cadastro simples"], "financeiro"),
    b("paxmkt", 10, 1060, "PAXMKT", "Marketing e comunicação", ["Marketing para empresas", "Clientes: DRESTEVES e DOUTOR CAIO PADUA", "Ofertas só por escolha do membro"], "marketing"),
    b("dresteves", 270, 1060, "DRESTEVES", "Empresa cliente do PAXMKT", ["Contratou o PAXMKT", "Não é unidade PAX", "Sem vínculo automático"], "clientes"),
    b("doutorcaiopadua", 530, 1060, "DOUTOR CAIO PADUA", "Empresa cliente do PAXMKT", ["Contratou o PAXMKT", "Não é unidade PAX", "Sem vínculo automático"], "clientes"),
    b("paximpacto", 790, 1060, "PAXIMPACTO", "PAX ONG / Foundation", ["Iniciativa social", "Prevista, ainda sem CNPJ", "Onboarding próprio"], "impacto"),
    b("rede", 10, 1250, "REDE DE PRESTADORES INDEPENDENTES", "Instituto Pádua · Instituto Padumann · Dr. Esteves · outras clínicas", ["Conectadas ao PAXMED", "Vínculo só com autorização do paciente", "Cada clínica é independente"], "clinicas", "faixa", 1270),
  ],
  ligacoes: [
    { id: "l1", de: "padcom", para: "paxmed", tipo: "governanca" },
    { id: "l2", de: "padcom", para: "paxmember", tipo: "governanca" },
    { id: "l3", de: "padcom", para: "paxcare", tipo: "governanca" },
    { id: "l4", de: "paxmed", para: "paxmember", tipo: "integracao" },
    { id: "l5", de: "paxmember", para: "paxcare", tipo: "integracao" },
    { id: "l6", de: "paxmember", para: "reconhecimento", tipo: "integracao" },
    { id: "l7", de: "paxcare", para: "paxone", tipo: "governanca" },
    { id: "l8", de: "paxmkt", para: "dresteves", tipo: "integracao" },
    { id: "l9", de: "paxmkt", para: "doutorcaiopadua", tipo: "integracao" },
    { id: "l10", de: "paxmed", para: "rede", tipo: "integracao" },
  ],
};
