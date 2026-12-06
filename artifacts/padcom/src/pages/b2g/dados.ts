/** Conteúdo fixo da tela B2G. Fonte: docs/estrategia/B2G-PRE-ANALISE-JURIDICA.md (pré-análise, não é parecer jurídico). */
export type Confianca = "ALTA" | "MÉDIA" | "VERIFICAR";

export const ETAPAS = [
  { n: "1", t: "Produto sólido em clínicas privadas", s: "Em curso", p: "Sem prova de uso real não há o que mostrar a um município." },
  { n: "2", t: "Piloto municipal com programa criado por lei e orçamento", s: "Não iniciada", p: "Evita o risco eleitoral e gera números reais." },
  { n: "3", t: "Laboratório injetável (licença sanitária e Anvisa)", s: "Não iniciada", p: "Projeto próprio, longo e caro; separado do sistema." },
  { n: "4", t: "Licitação aberta com especificação neutra", s: "Não iniciada", p: "Só depois de 2 e 3, com sistema e laboratório em empresas separadas." },
];

export const RISCOS: { n: number; tema: string; norma: string; conf: Confianca; pergunta: string }[] = [
  { n: 1, tema: "Oferta a candidato e conduta eleitoral", norma: "Lei 9.504/1997, art. 73 (condutas vedadas), em especial o §10 sobre distribuição gratuita de bens e serviços em ano eleitoral", conf: "ALTA", pergunta: "Apresentar proposta a pré-candidato, antes de ele ser eleito, é lícito? Que forma e conteúdo tornam a conversa segura?" },
  { n: 2, tema: "Conflito de interesse sistema x laboratório", norma: "Lei 14.133/2021 (licitações): vedações a quem elaborou projeto ou especificação; princípios de impessoalidade e competitividade", conf: "MÉDIA", pergunta: "Se ajudo a desenhar o programa e depois vendo sistema e insumo ao mesmo ente, há impedimento? Duas empresas separadas resolvem?" },
  { n: 3, tema: "Improbidade e anticorrupção", norma: "Lei 8.429/1992 (alterada pela Lei 14.230/2021) e Lei 12.846/2013", conf: "MÉDIA", pergunta: "Que práticas com agentes públicos e políticos caracterizam vantagem indevida mesmo sem dinheiro, por exemplo o serviço usado como popularidade?" },
  { n: 4, tema: "Forma de contratação", norma: "Lei 14.133/2021: licitação, dispensa e inexigibilidade", conf: "MÉDIA", pergunta: "Existe hipótese legítima de contratação direta para piloto? A regra é licitar; confirmar." },
  { n: 5, tema: "Dados de saúde da população", norma: "LGPD, Lei 13.709/2018: dado sensível (art. 11) e tratamento pelo poder público (arts. 23 a 30)", conf: "ALTA", pergunta: "O PaxMed seria operador ou controlador? Que contrato, relatório de impacto e base legal são exigidos?" },
  { n: 6, tema: "Atividade médica e publicidade", norma: "Lei 12.842/2013 (ato médico) e normas do Conselho Federal de Medicina sobre publicidade médica", conf: "VERIFICAR", pergunta: "Um médico dono do sistema pode oferecer o serviço a políticos ou ao público sem infringir o código de ética?" },
  { n: 7, tema: "Vitaminas injetáveis e prática integrativa", norma: "Política Nacional de Práticas Integrativas e Complementares (Portaria 971/2006); posicionamentos do Conselho Federal de Medicina sobre terapias injetáveis e ortomolecular", conf: "VERIFICAR", pergunta: "O serviço em escala pública é permitido? Quais protocolos e indicações?" },
  { n: 8, tema: "Laboratório injetável", norma: "Lei 6.360/1976 (vigilância sanitária) e normas de boas práticas de fabricação da Anvisa", conf: "VERIFICAR", pergunta: "Que licenças, registro ou notificação, e que prazo, antes de vender insumo próprio?" },
  { n: 9, tema: "Serviço de saúde contratado por município", norma: "Lei 8.080/1990 (SUS) e regras de contratação complementar", conf: "MÉDIA", pergunta: "Como um serviço privado entra na rede pública sem desrespeitar o SUS e os protocolos da Conitec?" },
];

export const CENARIOS = [
  ["A", "Procurar candidato e prometer o serviço para depois da eleição", "Risco alto", "Mistura promessa de benefício e interesse comercial."],
  ["B", "Procurar gestor já eleito, com programa criado por lei e previsão orçamentária", "Risco menor", "Caminho mais defensável; ainda exige licitação."],
  ["C", "Piloto gratuito oferecido a um município", "Risco médio a alto", "Doação a ente público tem regras próprias e pode ser vista como vantagem futura."],
  ["D", "Licitação aberta, com sistema e laboratório em empresas separadas", "Risco menor", "Exige especificação neutra e ausência de vínculo na elaboração."],
  ["E", "Convênio ou parceria com instituição sem fins lucrativos", "Não analisado", "Perguntar ao advogado se é alternativa."],
];

export const PERGUNTAS: { n: number; q: string; esp: string }[] = [
  { n: 1, q: "Em que momento e de que forma posso apresentar o serviço a político sem violar a lei eleitoral?", esp: "Eleitoral" },
  { n: 2, q: "Doação ou piloto gratuito a município: quais regras e riscos?", esp: "Administrativo" },
  { n: 3, q: "Sistema e laboratório em empresas separadas bastam para afastar conflito de interesse?", esp: "Licitações" },
  { n: 4, q: "Que cláusulas contratuais protegem contra acusação de direcionamento?", esp: "Licitações" },
  { n: 5, q: "O PaxMed seria operador ou controlador de dados? Que contrato usar?", esp: "Proteção de dados" },
  { n: 6, q: "Que dados podem ser anonimizados para o gestor sem violar a LGPD?", esp: "Proteção de dados" },
  { n: 7, q: "O que o código de ética e as normas do conselho de medicina permitem em publicidade e em prática integrativa pública?", esp: "Ético-profissional" },
  { n: 8, q: "Quais licenças e prazos para o laboratório injetável?", esp: "Sanitário" },
  { n: 9, q: "Há risco pessoal ao Dr. Caio como médico e sócio?", esp: "Geral" },
];

export const BOAS_PRATICAS = [
  "Duas empresas distintas, com sócios e contabilidade separados, para sistema e laboratório.",
  "Nenhuma conversa sobre o serviço com candidato em período eleitoral sem orientação escrita do advogado eleitoral.",
  "Todo contato com agente público registrado por escrito (data, participantes, assunto).",
  "Nenhum brinde, favor ou benefício a agente público ou a campanha.",
  "Protocolo clínico escrito e assinado por médico responsável, com critério de indicação e exame.",
  "Contrato de operador de dados antes de qualquer dado real; no piloto, usar dados sintéticos.",
  "Política interna anticorrupção simples, assinada por sócios e equipe.",
];

export const CAPACIDADES: [string, boolean][] = [
  ["Várias clínicas isoladas", true],
  ["Estoque com reserva e mínimo", true],
  ["Compras com aprovação e histórico", true],
  ["Prontuário e prescrição", true],
  ["Perfil de gestor público somente leitura", false],
  ["Relatório de estoque e consumo por unidade", false],
  ["Relatório de produção sem identificar cliente", false],
  ["Dado anonimizado para gestão", false],
  ["Contrato de operador e termo de uso público", false],
  ["Indicadores de resultado clínico", false],
];
