// Seções da central PAXMKT. Cada seção declara de qual módulo licenciado depende (null = sempre visível
// quando a licença do produto está ativa) e o que o servidor ainda NÃO entrega. Nada aqui inventa dado.
export type SecaoPaxmkt = {
  id: string;
  nome: string;
  modulo: "paxtraffic" | "paxlead" | "paxcrm" | "paxbrand" | null;
  funcao: string;
  dependencia: string;
};

export const SECOES_PAXMKT: readonly SecaoPaxmkt[] = [
  { id: "cockpit", nome: "Cockpit de crescimento", modulo: null, funcao: "Visão única de funil, tráfego e relacionamento.", dependencia: "Métricas reais só existem após conectar fontes; sem fonte, a tela mostra travessão." },
  { id: "campanhas", nome: "Campanhas", modulo: "paxtraffic", funcao: "Campanhas simplificadas por objetivo.", dependencia: "Publicação de anúncios e gasto ficam desligados nesta etapa." },
  { id: "paxtraffic", nome: "PAXTRAFFIC", modulo: "paxtraffic", funcao: "Tráfego e anúncios.", dependencia: "Exige conexão delegada Meta ou Google, ainda não configurada." },
  { id: "paxlead", nome: "PAXLEAD", modulo: "paxlead", funcao: "Captação de interessados.", dependencia: "Páginas de captação e interessados ainda não têm fonte conectada." },
  { id: "paxcrm", nome: "PAXCRM", modulo: "paxcrm", funcao: "Relacionamento comercial.", dependencia: "Negociações e estágios ainda não têm fonte conectada." },
  { id: "paxbrand", nome: "PAXBRAND", modulo: "paxbrand", funcao: "Marca e identidade.", dependencia: "Peças criativas e aprovação ainda não têm fonte conectada." },
  { id: "kaizen", nome: "Melhoria contínua", modulo: null, funcao: "Propostas de melhoria com decisão humana.", dependencia: "Propostas nascem de dados reais dos módulos ativos; aprovar só autoriza, nada é publicado." },
  { id: "presenca", nome: "Presença digital", modulo: null, funcao: "Perfis e canais da empresa.", dependencia: "Preço e escopo ainda não definidos pelo titular." },
  { id: "agenda", nome: "CAM e agenda", modulo: null, funcao: "Integração com a agenda e o CAM existentes.", dependencia: "Leitura agregada da agenda do PAXMED, sem identidade e sem atribuição a campanhas." },
  { id: "credits", nome: "PAXMKT Credits", modulo: null, funcao: "Extrato, consumo e centros de resultado.", dependencia: "Livro de consumo sem saldo; visível só ao administrador." },
  { id: "licenca", nome: "Licenciamento", modulo: null, funcao: "Módulos contratados por empresa.", dependencia: "Concedido pelo responsável da plataforma; esta tela não contrata nem cobra." },
  { id: "conectores", nome: "Fontes e conectores", modulo: null, funcao: "Origem dos dados de cada módulo.", dependencia: "Todas as fontes constam como desconectadas." },
] as const;
