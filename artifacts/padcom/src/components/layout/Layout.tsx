import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, Redirect } from "wouter";
import { usePermissoes } from "@/lib/permissoes";
import { HOMOLOGACAO_PERMISSOES, PERFIS_SIMULADOS, usePerfilSimuladoId, simulaPodeVer, type PerfilMapaFront } from "@/lib/transmutacao";
import { SeletorTransmutacao, ItemTravado } from "./SeletorTransmutacao";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { useClerkActions } from "@/lib/clerk-app";
import { clearCollabSession, getCollabToken } from "@/lib/collab-auth";
import {
  formatProfessionalCpf,
  formatProfessionalInitials,
  formatProfessionalName,
  formatProfessionalRole,
} from "@/lib/format-professional-identity";
import {
  LayoutDashboard,
  Flag,
  LayoutTemplate,
  Users,
  FlaskConical,
  ExternalLink,
  Calendar,
  FileText,
  Box,
  ShoppingCart,
  CreditCard,
  Stethoscope,
  Menu,
  X,
  Beaker,
  ClipboardList,
  Building2,
  Hash,
  Brain,
  BrainCircuit,
  Library,
  Salad,
  Dumbbell,
  Search,
  FolderTree,
  ChevronLeft,
  ChevronRight,
  TestTube,
  Calculator,
  CalendarCog,
  CalendarDays,
  MessageSquareText,
  ClipboardList as ClipboardListIcon,
  Sparkles,
  BellRing,
  Settings,
  Scale,
  Target,
  ShieldCheck,
  ShieldOff,
  PenTool,
  Stamp,
  Mail,
  ClipboardCheck,
  MessagesSquare,
  Smartphone,
  Cloud,
  Network,
  Landmark,
  ArrowLeftRight,
  Zap,
  Receipt,
  DownloadCloud,
  FileSignature,
  Send,
  Files,
  Compass,
  Crown,
  Globe,
  Bot,
  Radar,
  MapPin,
  Activity,
  Microscope,
  TrendingUp,
  BookOpen,
  UserRound,
  LogIn,
  Link2,
  Eye,
  EyeOff,
  ChevronDown,
  MessageCircle,
  Ticket,
  Table2,
  Award,
  Pill,
  Lock,
  UserPlus,
  Megaphone,
  Smile,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { PaxterLogo } from "./PaxterLogo";
import { MenuBusca, type ItemBusca } from "./MenuBusca";
import { AbaTitulo } from "./AbaTitulo";
import { CategoriaContextoProvider } from "@/lib/categoria-contexto";
import { RESUMO_ABA } from "./resumosAba";
import { ClinicalCertificateStatus } from "@/components/ClinicalCertificateStatus";

interface LayoutProps {
  children: React.ReactNode;
}

type NavLeaf = { name: string; href: string; icon: typeof LayoutDashboard; external?: boolean; /** Motivo exibido quando o item está visível, porém desabilitado. */ desabilitado?: string };
type NavGroup = { name: string; icon: typeof LayoutDashboard; children: NavLeaf[]; moduloBloqueado?: string };
type NavEntry = NavLeaf | NavGroup;

function isGroup(e: NavEntry): e is NavGroup {
  return (e as NavGroup).children !== undefined;
}

const navigation: NavEntry[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "B2G: Governo (lembrete)", href: "/b2g", icon: Landmark },
  { name: "Mapa PAX (PAX Organograma)", href: "/pax-organograma", icon: Network },
  { name: "PAX Organograma (montar)", href: "/pax-organograma-montador", icon: Network },
  {
    name: "Ecossistema PAX",
    icon: Network,
    children: [
      { name: "Visão Corporate", href: "/ecossistema/corporate", icon: Landmark },
      { name: "PAX Member (Corporate)", href: "/pax-member/corporate", icon: Landmark },
      { name: "PAXMED", href: "/ecossistema/paxmed", icon: Users },
      { name: "PAXCARE", href: "/ecossistema/paxcare", icon: Award },
      { name: "PAXHOME", href: "/ecossistema/paxhome", icon: Users },
      { name: "PAXPRICE", href: "/ecossistema/paxprice", icon: Globe },
      { name: "PAXPHARMA", href: "/ecossistema/paxpharma", icon: Globe },
      { name: "PAXLAB", href: "/ecossistema/paxlab", icon: Globe },
      { name: "PAXINVEST", href: "/ecossistema/paxinvest", icon: Landmark },
      { name: "PAXONG / PAX IMPACTO", href: "/ecossistema/paxong", icon: Award },
      { name: "B2G e Indústria", href: "/ecossistema/b2g", icon: Landmark },
      { name: "Sites e projetos", href: "/ecossistema/sites", icon: Globe },
    ],
  },
  { name: "Protético Pax", href: "/protetico-pax", icon: Smile },
  {
    name: "Agenda & Recepção",
    icon: Calendar,
    children: [
      { name: "Marcação de Consulta", href: "/agendar", icon: CalendarDays },
      { name: "Marcação (Modelo Antigo)", href: "/agendar-antigo", icon: CalendarDays },
      { name: "Agenda Diária", href: "/agenda", icon: Calendar },
      { name: "Central Telegram", href: "/central-telegram", icon: MessageCircle },
      { name: "Pit Stop", href: "/pit-stop", icon: Flag },
      { name: "Agenda Configuração", href: "/agenda/motor", icon: CalendarCog },
      { name: "Clientes", href: "/clients", icon: Users },
    ],
  },
  {
    name: "O Ato Médico",
    icon: Stethoscope,
    children: [
      { name: "Radar Clínico",       href: "/radar-clinico",   icon: Radar       },
      { name: "Cockpit da Consulta", href: "/cockpit", icon: Stethoscope },
      { name: "Pit Stop", href: "/pit-stop", icon: Flag },
      { name: "Curadoria Clínica", href: "/pedidos-medicos", icon: FileText },
      { name: "Medicações & Adesão", href: "/medicacoes-adesao", icon: Pill },
      { name: "Cockpit da Anamnese", href: "/cockpit-anamnese", icon: Brain },
      { name: "Cartório", href: "/cartorio", icon: Stamp },
      { name: "Craniotomia", href: "/craniotomia", icon: BrainCircuit },
      { name: "Mega Anamnese", href: "/mega-anamnese", icon: Brain },
      { name: "Revisão de Anamneses", href: "/anamnese/revisao", icon: ClipboardListIcon },
    ],
  },
  {
    name: "Exames",
    icon: Microscope,
    children: [
      { name: "Hub de Exames", href: "/exames-hub", icon: Microscope },
      { name: "Exames do Cliente", href: "/exames-cliente", icon: TestTube },
      { name: "Procedência de Exames", href: "/procedencia-exames", icon: MapPin },
      { name: "Prescritor de Exames", href: "/exames", icon: ClipboardListIcon },
      { name: "Monitor do Motor", href: "/exames/monitor", icon: Activity },
      { name: "Cadastro de Exames", href: "/cadastros/cadastro-exames", icon: FolderTree },
      { name: "Sinapse Clínica", href: "/sinapses-clinicas", icon: Network },
      // "Exames & Blocos" (/cadastros/exames) e "Console de Exames" (/cadastros/console-exames): rotas preservadas, ocultas do menu (unificadas em "Cadastro de Exames").
      { name: "Configuração de Exames", href: "/cadastros/config-exames", icon: FlaskConical },
      { name: "Importar Exames do Drive", href: "/importar-drive", icon: DownloadCloud },
    ],
  },
  {
    name: "PaxCare (App do Paciente)",
    icon: Smartphone,
    children: [
      { name: "Experiência do Cliente (Admin Preview)", href: "/experiencia-cliente", icon: Sparkles },
      { name: "PaxCare (Direto)", href: "/area", icon: Users },
      { name: "Planos PaxCare", href: "/paxcare-planos", icon: Award },
      { name: "Monetização e Retorno", href: "/monetizacao", icon: Award },
      { name: "Planejamento de Metas", href: "/monetizacao/planejamento", icon: Award },
      { name: "Aportes das Empresas", href: "/monetizacao/aportes", icon: Award },
      { name: "Transição Comercial", href: "/transicao-comercial", icon: Award },
      { name: "Governança Comercial", href: "/transicao-comercial/governanca", icon: Award },
      { name: "PAXPHARMA (Teste)", href: "/paxcare-vitrine", icon: Sparkles },
      { name: "Convites PAXMED", href: "/convites-paxmed", icon: UserPlus },
      { name: "Convites a Médicos", href: "/paxcare-convites-medico", icon: Users },
      { name: "PAX Member (Recepção)", href: "/pax-member/recepcao", icon: UserPlus },
      { name: "Acolhimento", href: "/acolhimento", icon: Users },
      { name: "Convites de Pacientes (Médico)", href: "/paxcare-convite", icon: Stethoscope },
    ],
  },
  // GRUPO VIP (gestão): programa por convite, independente da categoria Prata/Ouro/Platinum/Diamond.
  // CONEXÃO MILIONÁRIA reaproveita a tela e o backend de Bolões (/boloes); não existe convite/aceite persistido.
  {
    name: "GRUPO VIP",
    icon: Crown,
    children: [
      { name: "Conexão Milionária", href: "/boloes", icon: Ticket },
    ],
  },
  {
    name: "Órgãos de Prescrição",
    icon: ClipboardList,
    children: [
      { name: "Prescrição", href: "/prescricao", icon: ClipboardList },
      { name: "Dieta", href: "/dieta", icon: Salad },
      { name: "Central de Pesquisa", href: "/central-pesquisa", icon: Search },
      { name: "Treino", href: "/treino", icon: Dumbbell },
      { name: "Orçamentos", href: "/orcamentos", icon: Calculator },
      { name: "Farmácias", href: "/pharmacies", icon: Building2 },
      { name: "SNCR", href: "/sncr", icon: Hash },
    ],
  },
  {
    name: "Arsenal Clínico",
    icon: Stamp,
    children: [
      { name: "Atestados", href: "/arsenal/atestados", icon: FileSignature },
      { name: "Encaminhamentos", href: "/arsenal/encaminhamentos", icon: Send },
      { name: "Modelos de Documento", href: "/arsenal/modelos", icon: Files },
      { name: "Receituário Automático", href: "/receituario-automatico", icon: Calendar },
      { name: "Validação de Receituário", href: "/arsenal/preview-validacao", icon: ShieldCheck },
      { name: "Drive Watcher — Vigilância de Exames", href: "/arsenal/drive-watcher", icon: DownloadCloud },
    ],
  },
  {
    name: "Cadastros Clínicos",
    icon: FolderTree,
    children: [
      { name: "Portfólio Clínico", href: "/portfolio-clinico", icon: FlaskConical },
      { name: "Protocolos", href: "/protocols", icon: FlaskConical },
      { name: "Procedimentos", href: "/procedimentos", icon: ClipboardList },
      { name: "Fornecedores e Fabricantes", href: "/fornecedores", icon: Building2 },
      { name: "Substâncias, Insumos e Fornecedores — Cadastro", href: "/substances", icon: Beaker },
      { name: "Substâncias, Insumos e Fornecedores — Matriz", href: "/matriz-fornecedores", icon: Table2 },
      { name: "RASP", href: "/ras", icon: FileText },
      { name: "Catálogos", href: "/catalogos", icon: Library },
      { name: "Estoque", href: "/stock", icon: Box },
      { name: "Compras", href: "/compras", icon: ShoppingCart },
    ],
  },
  {
    name: "Financeiro",
    icon: CreditCard,
    children: [
      { name: "Lançador de Cobrança", href: "/financeiro/cobranca", icon: Zap },
      { name: "Lançador de NFS-e", href: "/financeiro/nfse", icon: Receipt },
      { name: "Cadastro de Bancos", href: "/financeiro/bancos", icon: Landmark },
      { name: "Transferências", href: "/financeiro/transferencias", icon: ArrowLeftRight },
      { name: "Pagamentos", href: "/payments", icon: CreditCard },
      { name: "Conciliação", href: "/financeiro/conciliacao", icon: Scale },
    ],
  },
  {
    name: "PAX FINANCE",
    icon: Scale,
    children: [
      { name: "Metas & Crédito", href: "/financeiro/pax-goals", icon: Target },
      { name: "Impostos & CNPJs", href: "/financeiro/pax-tax", icon: Landmark },
    ],
  },
  {
    name: "Comunicação: Canais da clínica",
    icon: MessagesSquare,
    children: [
      { name: "Canais da clínica", href: "/comunicacao/canais", icon: MessagesSquare },
      { name: "Plataforma Gateway de Comunicação", href: "/comunicacao/gateways", icon: Network },
      { name: "WhatsApp por QR Code", href: "/comunicacao/whatsapp-qr", icon: MessageSquareText },
      { name: "Status WhatsApp", href: "/comunicacao/whatsapp-status", icon: MessageSquareText },
      { name: "E-mails", href: "/comunicacao/emails", icon: Mail },
      { name: "Painel de Domínios & Aliases", href: "/comunicacao/dominios", icon: Globe },
    ],
  },
  {
    name: "Comunicação: Atendimento",
    icon: MessageSquareText,
    children: [
      { name: "Central de Atendimento de Mensagens", href: "/comunicacao/central-atendimento", icon: Library },
      { name: "Mensageria", href: "/comunicacao/mensageria", icon: MessageSquareText },
      { name: "Comunicação Digital", href: "/comunicacao/digital", icon: Smartphone },
      { name: "Guia Digital — Enviar ao Paciente", href: "/comunicacao/guia-paciente", icon: BookOpen },
    ],
  },
  {
    name: "Comunicação: Automações",
    icon: BellRing,
    children: [
      { name: "Central de Lembretes", href: "/comunicacao/central-lembretes", icon: BellRing },
      { name: "Carta de Encantamento", href: "/comunicacao/carta-encantamento", icon: Sparkles },
      { name: "Avatares — Motor de Voz", href: "/comunicacao/avatares", icon: Bot },
    ],
  },
  {
    name: "Comunicação: Governança",
    icon: ShieldCheck,
    children: [
      { name: "Central de Auditoria", href: "/comunicacao/central-auditoria", icon: ShieldCheck },
      { name: "Plataformas Digitais", href: "/comunicacao/plataformas", icon: Cloud },
    ],
  },
  {
    name: "Configurações & Administração",
    icon: Settings,
    children: [
      { name: "Cadastro de Empresas", href: "/cadastros/empresas", icon: Building2 },
      { name: "Cadastro legado de empresas — desativado", href: "/cadastros/empresas-licenciadas", icon: Building2 },
      { name: "Empresa & Clínicas", href: "/configuracoes/empresa", icon: Building2 },
      { name: "Locais de Atendimento", href: "/cadastros/clinicas", icon: Building2 },
      { name: "Colaboradores × Clínicas", href: "/professionals", icon: Stethoscope },
      { name: "Equipe (Cadastro Interno)", href: "/cadastros/equipe", icon: Users },
      { name: "Agendas Google", href: "/cadastros/agendas-google", icon: CalendarDays },
      { name: "Listas (Categorias/Tipos)", href: "/cadastros/listas", icon: Library },
      { name: "Fonte Pax (Gerador de Letras)", href: "/font-packs", icon: Library },
      { name: "Textos & Vídeos", href: "/cadastros/textos", icon: MessageSquareText },
      { name: "Auditoria", href: "/cadastros/auditoria", icon: ClipboardListIcon },
      { name: "Central de Erros", href: "/cadastros/central-erros", icon: ShieldCheck },
      { name: "Cadernos Jurídicos", href: "/juridico/contratos", icon: Scale },
      { name: "Certificados Digitais", href: "/configuracoes/certificados", icon: ShieldCheck },
      { name: "Certificados por Empresa", href: "/configuracoes/certificados-por-empresa", icon: ShieldCheck },
      { name: "Assinatura Eletrônica (ZapSign)", href: "/configuracoes/assinatura", icon: PenTool },
      { name: "Portas de Pagamento", href: "/configuracoes/pagamentos", icon: CreditCard },
      { name: "CEO da Pax Med", href: "/configuracoes/medico", icon: Stethoscope },
      { name: "Perfil do Administrador", href: "/professionals?selfAccess=1", icon: UserRound },
      { name: "Parâmetros de Saúde", href: "/configuracoes/parametros-saude", icon: Stethoscope },
      { name: "Faixas do Receituário", href: "/configuracoes/receituario", icon: LayoutTemplate },
      { name: "Modelo de Receituários", href: "/modelo-receituario", icon: LayoutTemplate },
      { name: "Vitrine (Pública)", href: "/vitrine", icon: Sparkles },
    ],
  },
  // PAXMKT: produto comercial com braço permanente no PAXMED. A entrada é só navegação; a licença é decidida no servidor.
  {
    name: "PAXMKT",
    icon: Megaphone,
    children: [
      { name: "Central PAXMKT", href: "/paxmkt", icon: Megaphone },
    ],
  },
  {
    name: "Interessados PAXMED",
    icon: UserPlus,
    children: [
      { name: "Candidaturas", href: "/interessados/candidaturas", icon: Mail },
      { name: "Convites", href: "/interessados/convites", icon: UserPlus },
      { name: "Demonstrações", href: "/interessados/demonstracoes", icon: Sparkles },
      { name: "Pré-cadastro do cliente", href: "/interessados/pre-cadastros", icon: ClipboardCheck },
    ],
  },
  {
    name: "Estrutura & Governança",
    icon: Network,
    children: [
      { name: "CEO Command Center", href: "/ceo/command-center", icon: Crown },
      { name: "Cabine de Comando", href: "/ceo/cabine", icon: Compass },
      { name: "Penalidades Concierge", href: "/ceo/concierge-penalidades", icon: ShieldOff },
      { name: "Prova de Valor", href: "/prova-de-valor", icon: TrendingUp },
      { name: "Leads da Vitrine", href: "/vitrine-leads", icon: Sparkles },
      { name: "Contatos da Vitrine", href: "/vitrine-contatos", icon: UserPlus },
      { name: "PADTEAM — Equipe & Demandas", href: "/padteam", icon: Users },
      { name: "Agentes Virtuais", href: "/agentes", icon: Bot },
      { name: "Visão de Empresas Independentes", href: "/hierarquia", icon: Network },
      { name: "Governança", href: "/cadastros/governanca", icon: Landmark },
    ],
  },
];

const COLLAPSE_KEY = "paxter.sidebar.collapsed";

// Href do Cockpit da Consulta — item que recebe o badge Telegram
const COCKPIT_HREF = "/cockpit";

// Intervalo de polling do badge Telegram (em milissegundos)
const BADGE_POLL_MS = 30_000;

// ─── Filtro de menu por módulos ativos ────────────────────────────────────────
// Mapeia cada grupo do menu para o módulo que o habilita (null = universal).
const GRUPO_MODULO: Record<string, string | null> = {
  "Agenda & Recepção":             "agenda",
  "O Ato Médico":                  null,     // cockpit e anamnese têm acesso universal
  "Exames":                        "exames_lab",
  "PaxCare (App do Paciente)":     null,
  "PAXMKT":                        null,     // licença própria checada no servidor pela tela (não usa modulos_ativos)
  "GRUPO VIP":                     null,     // acesso à tela vem do CollaboratorGate da rota /boloes
  "Órgãos de Prescrição":         "protocolos",
  "Arsenal Clínico":               "protocolos",
  "Cadastros Clínicos":            null,
  "Financeiro":                    "financeiro",
  "PAX FINANCE":                   "financeiro",
  "Comunicação: Canais da clínica": "comunicacao",
  "Comunicação: Atendimento":      "comunicacao",
  "Comunicação: Automações":       "comunicacao",
  "Comunicação: Governança":       "comunicacao",
  "Configurações & Administração": null,
  "Estrutura & Governança":        null,
};

function filtrarNavegacao(
  nav: NavEntry[],
  modulosAtivos: Set<string> | null
): NavEntry[] {
  // Null = módulos ainda não confirmados pelo servidor → NÃO mostrar grupos que dependem de módulo (fail-closed).
  // O cadeado é só indicação visual; a autorização real é do servidor.
  if (modulosAtivos === null) return nav.filter((item) => !isGroup(item) || (GRUPO_MODULO[item.name] ?? null) === null);

  return nav.reduce<NavEntry[]>((acc, item) => {
    if (isGroup(item)) {
      const modulo = GRUPO_MODULO[item.name] ?? null;
      // Grupo sem módulo = universal; com módulo = mostrar só se ativo
      // Módulo não contratado: o grupo continua visível, com cadeado dourado que abre a tela de ativação.
      if (modulo !== null && !modulosAtivos.has(modulo)) { acc.push({ ...item, moduloBloqueado: modulo }); return acc; }
      acc.push(item);
    } else {
      acc.push(item); // Folhas (Dashboard, etc.) sempre visíveis
    }
    return acc;
  }, []);
}

// Mapa href de menu -> ferramentaId da matriz de Governanca. So os itens aqui
// sao gateados por papel; os demais aparecem sempre (fluxo aberto). Um href sem
// entrada aqui nunca some por permissao.
// Governanca NAO entra aqui de proposito: a spec (Parte 4) manda o nao-CEO ver a
// tela em modo leitura, entao o item de menu nunca some por papel (a edicao e que
// e bloqueada, dentro da tela). Exames_config entra: e reservada ao CEO e some
// para os demais.
const HREF_FERRAMENTA: Record<string, string> = {
  // Exames
  "/importar-drive": "exames_importar",
  "/exames-cliente": "exames_mesa",
  "/cadastros/console-exames": "exames_faixas",
  "/cadastros/cadastro-exames": "exames_faixas",
  "/sinapses-clinicas": "exames_faixas",
  "/sinapses-clinicas/v4": "exames_faixas",
  "/cadastros/config-exames": "exames_config",
  // Documentos (Arsenal Clinico)
  "/arsenal/atestados": "atestado",
  "/arsenal/encaminhamentos": "encaminhamento",
  // Clinico
  "/protocols": "protocolo",
  "/ras": "ras",
  "/anamnese/revisao": "anamnese",
  "/mega-anamnese": "anamnese",
  "/cockpit-anamnese": "anamnese",
  "/agenda": "agenda",
  "/agenda/motor": "agenda",
  // Gestao
  "/stock": "estoque",
  "/cadastros/equipe": "corpo_clinico",
  // Financeiro: todas as telas do grupo respondem a ferramenta "financeiro"
  "/financeiro/cobranca": "financeiro",
  "/financeiro/nfse": "financeiro",
  "/financeiro/bancos": "financeiro",
  "/financeiro/transferencias": "financeiro",
  "/payments": "financeiro",
  "/financeiro/conciliacao": "financeiro",
  "/financeiro/metas": "financeiro",
  "/financeiro/pax-goals": "financeiro",
  "/financeiro/pax-tax": "financeiro",
};

export function Layout({ children }: LayoutProps) {
  const [location, navigate] = useLocation();
  const isCockpit = location === "/cockpit" || location.startsWith("/cockpit/");
  const { available: clerkAvailable, signOut: signOutGoogle } = useClerkActions();
  const { pode, me, loading: identityLoading } = usePermissoes();

  // Seletor de Transmutação (simulação visual, só CEO). O servidor continua decidindo o acesso real.
  const perfilSimId = usePerfilSimuladoId();
  const ehCeo = !!me?.isPlatformOwner;
  const simulando = ehCeo && perfilSimId !== "ceo";
  const [mapaPerfis, setMapaPerfis] = useState<PerfilMapaFront[] | null>(null);
  useEffect(() => {
    setMapaPerfis(null);
    if (!ehCeo) return;
    let vivo = true;
    fetch("/api/ceo/permissoes/mapa", { headers: collabAuthHeaders(), cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { perfis?: PerfilMapaFront[] } | null) => { if (vivo) setMapaPerfis(d?.perfis ?? null); })
      .catch(() => { if (vivo) setMapaPerfis(null); });
    return () => { vivo = false; };
  }, [ehCeo, me?.id]);
  const perfilAtual = PERFIS_SIMULADOS.find((p) => p.id === perfilSimId) ?? PERFIS_SIMULADOS[0];
  const perfilMapa = mapaPerfis?.find((m) => m.id === perfilAtual.mapaId) ?? null;
  const bloqueadoSim = (href: string): boolean => simulando && !simulaPodeVer(perfilMapa, href);
  const itemVisivel = (href: string): boolean => podeVer(href) && (HOMOLOGACAO_PERMISSOES || !bloqueadoSim(href));
  const [profileOpen, setProfileOpen] = useState(false);
  const [cpfVisible, setCpfVisible] = useState(false);
  const [profileActionBusy, setProfileActionBusy] = useState(false);
  const [profileActionError, setProfileActionError] = useState<string | null>(null);
  const hasCollaboratorSession = Boolean(getCollabToken());

  // Governanca por camada de tela: sessao de LICENCIADO nunca opera as telas
  // administrativas — toda rota sob o Layout redireciona para /licenciado.
  if (me?.category === "licenciado") {
    return <Redirect to="/licenciado" replace />;
  }

  // Esconde do menu o que o papel nao pode usar (menu obedece a matriz).
  const podeVer = (href: string): boolean => {
    const ferramentaId = HREF_FERRAMENTA[href];
    return ferramentaId ? pode(ferramentaId) : true;
  };

  // ─── Menu dinâmico: busca /api/menu para filtrar por módulos ativos ────────
  // null = carregando (módulos pagos ocultos até confirmar); Set = módulos confirmados pelo servidor.
  const [modulosAtivos, setModulosAtivos] = useState<Set<string> | null>(null);
  const menuFetched = useRef(false);

  useEffect(() => {
    if (menuFetched.current) return;
    menuFetched.current = true;

    const token =
      typeof window !== "undefined"
        ? localStorage.getItem("padcom_collab_token")
        : null;

    fetch("/api/menu", {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: { moduloRequerido?: string | null }[] } | null) => {
        // Resposta inválida ou recusada: módulos pagos ficam trancados (nunca liberados por erro).
        if (!data?.items) { setModulosAtivos(new Set()); return; }
        // Extrai os módulos com acesso permitido
        const ativos = new Set<string>();
        for (const item of data.items) {
          if (item.moduloRequerido) ativos.add(item.moduloRequerido);
        }
        setModulosAtivos(ativos);
      })
      .catch(() => {
        // Fail-closed: se a API falhar, os módulos pagos ficam trancados
        setModulosAtivos(new Set());
      });
  }, []);

  // ─── Badge Telegram: conta mensagens não lidas de todos os pacientes ─────────
  // Usa a mesma queryKey do cockpit (["telegram-inbox-badge"]) para que quando
  // o CEO marcar as mensagens como lidas o badge suma imediatamente no menu,
  // sem esperar o próximo ciclo de 30 s.
  const { data: _badgeData } = useQuery<{ naoLidas: number }>({
    queryKey: ["telegram-inbox-badge"],
    queryFn: async () => {
      const token =
        typeof window !== "undefined"
          ? localStorage.getItem("padcom_collab_token")
          : null;
      const res = await fetch("/api/telegram-inbox/badge", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return { naoLidas: 0 };
      return res.json() as Promise<{ naoLidas: number }>;
    },
    refetchInterval: BADGE_POLL_MS,
    initialData: { naoLidas: 0 },
  });
  const telegramBadge = _badgeData?.naoLidas ?? 0;

  // Navegação filtrada pelos módulos que o servidor autorizou
  // Mapa PAX é do titular: some do menu para os demais perfis (a rota e a API também recusam).
  const navFiltrada = filtrarNavegacao(navigation, modulosAtivos).filter((e) => isGroup(e) || ehCeo || !["/pax-organograma", "/pax-organograma-montador"].includes((e as NavLeaf).href));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [giros, setGiros] = useState(0);
  const [categoriaReferencia, setCategoriaReferenciaBruta] = useState<string | null>(null);
  const [especialidadesReferencia, setEspecialidadesReferencia] = useState<string[]>([]);
  const [empresaReferenciaId, setEmpresaReferenciaId] = useState<number | null>(null);
  const setCategoriaReferencia = useCallback((slug: string | null, especialidades: string[], empresaId: number | null = null) => {
    setCategoriaReferenciaBruta(slug);
    setEmpresaReferenciaId(empresaId);
    setEspecialidadesReferencia((atual) => (atual.join("|") === especialidades.join("|") ? atual : especialidades));
  }, []);
  const categoriaMarca = categoriaReferencia ?? me?.categoriaEmpresa?.slug;
  // Com clínica de referência escolhida vale a especialidade dela; sem referência, a da própria empresa da sessão.
  const especialidadesMarca = categoriaReferencia ? especialidadesReferencia : (me?.categoriaEmpresa?.especialidades ?? undefined);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  // O recolhimento persistido vale para o computador. Ao abrir a gaveta no
  // celular, ela sempre mostra os nomes, mesmo que o menu do computador esteja
  // recolhido.
  const compactMenu = collapsed && !sidebarOpen;

  // Ao trocar de tela pelo menu, volta ao topo (janela e area interna)
  const conteudoRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
    conteudoRef.current?.scrollTo({ top: 0, left: 0 });
  }, [location]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* localStorage indisponivel — segue sem persistir */
    }
  }, [collapsed]);

  async function beginGoogleLink() {
    if (!clerkAvailable) {
      setProfileActionError("O acesso Google ainda não está configurado neste ambiente.");
      return;
    }
    if (!getCollabToken()) {
      navigate("/login?google=link-session-expired");
      return;
    }
    setProfileActionBusy(true);
    setProfileActionError(null);
    try {
      await signOutGoogle();
      const returnTo = `${location}${window.location.search}`;
      setSidebarOpen(false);
      setProfileOpen(false);
      navigate(`/sign-in?intent=link&returnTo=${encodeURIComponent(returnTo)}`);
    } catch {
      setProfileActionError(
        "Não foi possível encerrar a conta Google atual. Tente novamente antes de vincular.",
      );
    } finally {
      setProfileActionBusy(false);
    }
  }

  async function switchCollaboratorUser() {
    setProfileActionBusy(true);
    setProfileActionError(null);
    clearCollabSession();
    try {
      if (clerkAvailable) await signOutGoogle();
      const returnTo = `?returnTo=${encodeURIComponent(`${location}${window.location.search}`)}`;
      setSidebarOpen(false);
      setProfileOpen(false);
      navigate(`/login${returnTo}`, { replace: true });
    } catch {
      setProfileActionError(
        "A conta Google não foi encerrada. A sessão do profissional foi removida; recarregue e tente novamente.",
      );
    } finally {
      setProfileActionBusy(false);
    }
  }

  // Itens que o seletor de menus pode abrir: os mesmos que o papel enxerga na barra.
  const itensBuscaveis: ItemBusca[] = [];
  for (const e of navFiltrada) {
    for (const l of isGroup(e) ? e.children : [e]) {
      if (isGroup(e) && e.moduloBloqueado) continue;
      if (itemVisivel(l.href) && !bloqueadoSim(l.href) && !l.desabilitado) itensBuscaveis.push({ name: l.name, href: l.href, group: isGroup(e) ? e.name : "Menu", icon: l.icon, external: l.external });
    }
  }

  // Nome do menu ativo (maior href que casa com a rota) para a aba do topo
  const tituloAba = (() => {
    let melhor: { name: string; len: number; href: string } | null = null;
    for (const e of navFiltrada) {
      for (const l of isGroup(e) ? e.children : [e]) {
        if (l.external) continue;
        const casa = location === l.href || (l.href === "/dashboard" && location === "/") || (l.href !== "/" && location.startsWith(`${l.href}/`));
        if (casa && (!melhor || l.href.length > melhor.len)) melhor = { name: l.name, len: l.href.length, href: l.href };
      }
    }
    if (!melhor) return { titulo: null as string | null, resumo: null as string | null };
    // "Nome — complemento": o nome vai na 1a linha e o complemento vira o resumo
    const [nome, ...resto] = melhor.name.split(" — ");
    return { titulo: nome, resumo: RESUMO_ABA[melhor.href] ?? (resto.join(" — ") || null) };
  })();

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row">
      {/* Barra superior — mobile */}
      <div className="md:hidden flex items-center justify-between p-4 border-b border-sidebar-border bg-sidebar text-sidebar-foreground">
        <PaxterLogo size="sm" categoria={categoriaMarca} />
        {!sidebarOpen && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Abrir menu"
            onClick={() => setSidebarOpen(true)}
            className="h-11 w-11 text-sidebar-foreground"
          >
            <Menu className="w-5 h-5" />
          </Button>
        )}
      </div>

      {/* Sidebar */}
      <div
        className={`
          fixed inset-y-0 left-0 z-50 w-64 max-md:bottom-auto max-md:h-[100dvh] bg-sidebar text-sidebar-foreground
          transition-all duration-300 ease-in-out md:translate-x-0
          md:sticky md:top-0 md:h-screen md:self-start
          ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}
          ${collapsed ? "md:w-[78px]" : "md:w-64"}
        `}
      >
        {/* Botao recolher/expandir (desktop) */}
        {/* Faixa de altura total: o botao e sticky e acompanha a janela ao rolar */}
        <div className="h-full flex flex-col overflow-y-clip">
          <div className="md:hidden flex items-center justify-between p-4 border-b border-[#c2a05a]/25 shadow-[0_1px_0_rgba(0,0,0,.35)]">
            <PaxterLogo size="sm" categoria={categoriaMarca} />
          </div>

          {/* Logo */}
          <div
            className={`hidden md:flex items-center justify-center ${
              collapsed ? "py-5 px-2" : "py-6 px-4"
            }`}
          >
            <PaxterLogo collapsed={collapsed} categoria={categoriaMarca} />
          </div>

          {/* Esfera: na transição entre o logotipo e o seletor de menus, sobre a borda do menu com a tela principal */}
          <div className={`relative h-0 shrink-0 z-50 ${sidebarOpen ? "" : "max-md:invisible"}`}>
            <button
              type="button"
              onClick={() => {
                setGiros((g) => g + 1);
                if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) setSidebarOpen(false);
                else setCollapsed((c) => !c);
              }}
              aria-label={sidebarOpen ? "Fechar menu" : collapsed ? "Expandir menu" : "Recolher menu"}
              title={collapsed ? "Expandir menu" : "Recolher menu"}
              data-testid="menu-esfera"
              className="menu-esfera absolute -right-[14px] top-0 -translate-y-1/2 flex h-[29px] w-[29px] items-center justify-center rounded-full"
            >
              <span key={giros} className={`menu-esfera-seta flex items-center justify-center ${giros > 0 ? "menu-esfera-gira" : ""}`}>
                {collapsed ? <ChevronRight className="w-3.5 h-3.5" strokeWidth={3} /> : <ChevronLeft className="w-3.5 h-3.5" strokeWidth={3} />}
              </span>
            </button>
          </div>

          {/* Seletor de menus: fixo sob o logo, fora da rolagem do menu */}
          <div className="shrink-0">
            <MenuBusca
              itens={itensBuscaveis}
              compacto={compactMenu}
              onExpandir={() => setCollapsed(false)}
              onAbrir={(i) => { setSidebarOpen(false); if (i.external) window.open(i.href, "_blank", "noopener,noreferrer"); else navigate(i.href); }}
            />
          </div>

          {ehCeo && (
            <div className="shrink-0">
              <SeletorTransmutacao key={me!.id} perfilId={perfilSimId} compacto={compactMenu} sessaoKey={me!.id} onCategoriaReferencia={setCategoriaReferencia} />
            </div>
          )}

          {/* Navegacao */}
          <nav className={`flex-1 px-2.5 py-4 space-y-0.5 overflow-y-auto overflow-x-hidden [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${isCockpit ? "min-h-0" : ""}`}>
            {navFiltrada.map((item) => {
              const Icon = item.icon;

              if (isGroup(item) && item.moduloBloqueado) {
                const alvo = `/ativar-modulo/${item.moduloBloqueado}`;
                return (
                  <Link key={item.name} href={alvo} onClick={() => setSidebarOpen(false)}>
                    <div title={`${item.name} — módulo não ativo. Toque para ver como ativar.`} data-testid={`modulo-bloqueado-${item.moduloBloqueado}`}
                      className="mt-1 flex items-center gap-2 px-3 py-2 rounded-[5px] border border-sidebar-border/60 text-sidebar-foreground/60 hover:bg-sidebar-accent/50 cursor-pointer">
                      <Lock className="w-4 h-4 shrink-0" style={{ color: "#C9A227" }} />
                      {!compactMenu && <span className="text-[10px] font-semibold uppercase tracking-[0.14em]">{item.name}</span>}
                    </div>
                  </Link>
                );
              }

              if (isGroup(item)) {
                const SectionIcon = item.icon;

                // Recolhida: separador fino + so os icones dos itens (todos a mostra).
                if (compactMenu) {
                  return (
                    <div key={item.name} className="pt-1">
                      <div
                        className="my-1 mx-2 border-t border-sidebar-border/60"
                        title={item.name}
                      />
                      <div className="space-y-0.5">
                        {item.children.filter((c) => itemVisivel(c.href)).map((child) => {
                          const ChildIcon = child.icon;
                          const isActive =
                            location === child.href || location.startsWith(`${child.href}/`);
                          const showBadgeCollapsed =
                            child.href === COCKPIT_HREF && telegramBadge > 0;
                          const innerCollapsed = (
                            <div
                              title={
                                showBadgeCollapsed
                                  ? `${child.name} (${telegramBadge} não lida${telegramBadge > 1 ? "s" : ""})`
                                  : child.name
                              }
                              className={`relative flex items-center justify-center px-3 py-2 rounded-[5px] border transition-all cursor-pointer ${
                                isActive
                                  ? "bg-sidebar-accent text-sidebar-primary border-sidebar-primary/40"
                                  : "text-sidebar-foreground/55 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground border-transparent"
                              }`}
                            >
                              <ChildIcon className="w-[19px] h-[19px] shrink-0" />
                              {showBadgeCollapsed && (
                                <span className="absolute top-1 right-1 min-w-[14px] h-[14px] flex items-center justify-center rounded-full bg-red-500 text-white text-[9px] font-bold leading-none px-[3px]">
                                  {telegramBadge > 99 ? "99+" : telegramBadge}
                                </span>
                              )}
                            </div>
                          );
                          if (child.desabilitado) {
                            return <ItemTravado key={child.name} nome={child.name} Icon={ChildIcon} compacto motivo={child.desabilitado} />;
                          }
                          if (bloqueadoSim(child.href)) {
                            return <ItemTravado key={child.name} nome={child.name} Icon={ChildIcon} compacto />;
                          }
                          if (child.external) {
                            return (
                              <a
                                key={child.name}
                                href={child.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setSidebarOpen(false)}
                              >
                                {innerCollapsed}
                              </a>
                            );
                          }
                          return (
                            <Link
                              key={child.name}
                              href={child.href}
                              onClick={() => setSidebarOpen(false)}
                            >
                              {innerCollapsed}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  );
                }

                // Expandida: rotulo da secao + TODOS os itens SEMPRE visiveis (sem recolher).
                return (
                  <div key={item.name} className="pt-2 first:pt-0">
                    <div className="flex items-center gap-2 px-3 pt-1 pb-1">
                      <SectionIcon className="w-3.5 h-3.5 shrink-0 text-sidebar-primary/70" />
                      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/45">
                        {item.name}
                      </span>
                      <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-[#c2a05a]/35 to-transparent" />
                    </div>
                    <div className="space-y-0.5">
                      {item.children.filter((c) => itemVisivel(c.href)).map((child) => {
                        const ChildIcon = child.icon;
                        const isActive =
                          location === child.href || location.startsWith(`${child.href}/`);
                        const showBadgeExpanded =
                          child.href === COCKPIT_HREF && telegramBadge > 0;
                        const innerExpanded = (
                          <div
                            className={`relative flex items-center gap-3 px-3 py-2 rounded-[5px] border transition-all cursor-pointer ${
                              isActive
                                ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium border-sidebar-primary/40 shadow-sm"
                                : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground border-transparent"
                            }`}
                          >
                            {isActive && (
                              <span className="absolute -left-2.5 top-2 bottom-2 w-[3px] rounded-r-full bg-sidebar-primary" />
                            )}
                            <ChildIcon
                              className={`w-[18px] h-[18px] shrink-0 ${
                                isActive ? "text-sidebar-primary" : "text-sidebar-foreground/45"
                              }`}
                            />
                            <span className="text-[13px] tracking-wide flex-1">{child.name}</span>
                            {showBadgeExpanded && (
                              <span className="ml-auto min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-red-500 text-white text-[10px] font-bold leading-none px-[5px]">
                                {telegramBadge > 99 ? "99+" : telegramBadge}
                              </span>
                            )}
                          </div>
                        );
                        if (child.desabilitado) {
                          return <ItemTravado key={child.name} nome={child.name} Icon={ChildIcon} compacto={false} motivo={child.desabilitado} />;
                        }
                        if (bloqueadoSim(child.href)) {
                          return <ItemTravado key={child.name} nome={child.name} Icon={ChildIcon} compacto={false} />;
                        }
                        if (child.external) {
                          return (
                            <a
                              key={child.name}
                              href={child.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setSidebarOpen(false)}
                            >
                              {innerExpanded}
                            </a>
                          );
                        }
                        return (
                          <Link
                            key={child.name}
                            href={child.href}
                            onClick={() => setSidebarOpen(false)}
                          >
                            {innerExpanded}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              const isActive =
                location === item.href || (item.href === "/dashboard" && location === "/") || (item.href !== "/" && location.startsWith(item.href));

              return (
                <Link key={item.name} href={item.href} onClick={() => setSidebarOpen(false)}>
                  <div
                    title={compactMenu ? item.name : undefined}
                    className={`relative flex items-center ${
                      compactMenu ? "justify-center" : "gap-3"
                    } px-3 py-2.5 rounded-[5px] border transition-all cursor-pointer ${
                      isActive
                        ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium border-sidebar-primary/40 shadow-sm"
                        : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground border-transparent"
                    }`}
                  >
                    {isActive && !compactMenu && (
                      <span className="absolute -left-2.5 top-2 bottom-2 w-[3px] rounded-r-full bg-sidebar-primary" />
                    )}
                    <Icon
                      className={`w-[19px] h-[19px] shrink-0 ${
                        isActive ? "text-sidebar-primary" : "text-sidebar-foreground/50"
                      }`}
                    />
                    {!compactMenu && <span className="text-sm tracking-wide">{item.name}</span>}
                  </div>
                </Link>
              );
            })}
          </nav>

          {/* Rodape — identidade profissional, acesso e troca de usuario */}
          {/* Lingueta: so uma faixa fina do perfil fica visivel; ao passar o mouse (ou focar, ou com o menu aberto) ela sobe. */}
          <div className="group/perfil relative h-[18px] shrink-0 max-md:h-auto">
          <div
            className={`absolute max-md:relative inset-x-0 bottom-0 z-[60] max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] rounded-t-md border-t border-sidebar-border bg-sidebar px-2 pb-2 pt-1.5 shadow-[0_-6px_12px_-6px_rgba(0,0,0,.45)] transition-transform duration-200 ease-out group-hover/perfil:translate-y-0 focus-within:translate-y-0 ${
              profileOpen && hasCollaboratorSession ? "translate-y-0" : "md:translate-y-[calc(100%-18px)]"
            }`}
          >
            {profileOpen && hasCollaboratorSession ? (
              <section
                id="collaborator-profile-actions"
                aria-label="Identidade e ações do colaborador"
                className={`panel-3d-sub absolute bottom-full z-[70] mb-2 w-[calc(100%-1rem)] p-2 ${
                  compactMenu ? "md:left-full md:right-auto md:ml-2 md:bottom-2 md:w-64" : "left-2 right-2 md:left-2 md:right-2 md:w-auto"
                }`}
              >
                <div className="border-b border-sidebar-border/70 pb-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#16284a]">
                    Minha conta
                  </p>
                  <p className="truncate text-xs font-medium text-slate-900">
                    {me ? formatProfessionalName(me.name) : identityLoading ? "Validando sessão…" : "Sessão não validada"}
                  </p>
                </div>

                <div className="mt-1.5 grid grid-cols-[48px_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 text-[10px]">
                  <span className="text-slate-600">Cargo</span>
                  <span className="truncate text-slate-900">
                    {me ? formatProfessionalRole(me.role, me.category) : "—"}
                  </span>
                  <span
                    className="text-slate-600"
                    title="Cadastro de Pessoas Físicas"
                  >
                    CPF
                  </span>
                  <span className="flex min-w-0 items-center justify-between gap-2 text-slate-900">
                    <span className="truncate font-mono">
                      {formatProfessionalCpf(me?.cpf, cpfVisible)}
                    </span>
                    {me?.cpf ? (
                      <button
                        type="button"
                        onClick={() => setCpfVisible((visible) => !visible)}
                        aria-label={cpfVisible ? "Ocultar CPF" : "Mostrar CPF"}
                        title={cpfVisible ? "Ocultar CPF" : "Mostrar CPF"}
                        className="bevel-3d flex h-5 w-5 shrink-0 items-center justify-center text-[#16284a]"
                      >
                        {cpfVisible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                    ) : null}
                  </span>
                  <span className="text-slate-600">Validação</span>
                  <span className="truncate text-slate-900">
                    {me?.googleLinked ? "Google validado" : "Vínculo Google pendente"}
                  </span>
                </div>

                {profileActionError ? (
                  <p role="alert" className="mt-2 rounded-md bg-red-950/40 px-2 py-1.5 text-[11px] text-red-200">
                    {profileActionError}
                  </p>
                ) : null}

                <div className="mt-2 grid gap-1.5">
                  {me && !me.googleLinked ? (
                    <button
                      type="button"
                      disabled={profileActionBusy}
                      onClick={() => void beginGoogleLink()}
                      className="btn-3d flex min-h-7 w-full items-center justify-center gap-2 px-2 text-[10px] font-semibold disabled:opacity-60"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      Vincular conta Google
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={profileActionBusy || !me}
                    onClick={() => {
                      setProfileOpen(false);
                      navigate("/professionals?selfAccess=1");
                    }}
                    className="btn-3d-soft flex min-h-7 w-full items-center justify-center gap-2 px-2 text-[10px] disabled:opacity-60"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    Abrir meu cadastro
                  </button>
                  <button
                    type="button"
                    disabled={profileActionBusy}
                    onClick={() => void switchCollaboratorUser()}
                    className="btn-3d-soft flex min-h-7 w-full items-center justify-center gap-2 px-2 text-[10px] disabled:opacity-60"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    Trocar usuário
                  </button>
                </div>
              </section>
            ) : null}

            <button
              type="button"
              aria-expanded={profileOpen}
              aria-controls={
                profileOpen && hasCollaboratorSession
                  ? "collaborator-profile-actions"
                  : undefined
              }
              aria-label={
                hasCollaboratorSession
                  ? profileOpen
                    ? "Fechar menu do colaborador"
                    : "Abrir menu do colaborador"
                  : "Entrar no sistema"
              }
              title={compactMenu
                ? me
                  ? formatProfessionalName(me.name)
                  : hasCollaboratorSession
                    ? "Validando sessão"
                    : "Entrar no sistema"
                : undefined}
              data-testid="button-sidebar-account"
              onClick={() => {
                setProfileActionError(null);
                if (!hasCollaboratorSession) {
                  navigate("/login");
                  return;
                }
                setProfileOpen((open) => !open);
              }}
              className={`bevel-3d flex min-h-[44px] w-full items-center ${
                compactMenu ? "justify-center px-2" : "gap-3 px-2.5"
              } py-1.5 text-left`}
            >
              <Avatar
                data-testid="img-sidebar-account-avatar"
                className="h-9 w-9 border border-[#c6a35a]/80 bg-[#16284a] shadow-sm"
              >
                {me?.photoUrl ? (
                  <AvatarImage
                    src={me.photoUrl}
                    alt={`Foto de ${me.name}`}
                    className="object-cover"
                  />
                ) : null}
                <AvatarFallback className="bg-[#16284a] text-xs font-bold text-[#f0d488]">
                  {me ? (
                    formatProfessionalInitials(me.name)
                  ) : hasCollaboratorSession ? (
                    <UserRound className="h-4 w-4" />
                  ) : (
                    <LogIn className="h-4 w-4" />
                  )}
                </AvatarFallback>
              </Avatar>
              {!compactMenu ? (
                <>
                  <span className="grid min-w-0 flex-1 grid-rows-2 leading-tight">
                    <span
                      data-testid="text-sidebar-account-name"
                      className="truncate text-xs font-semibold text-[#16284a]"
                    >
                      {me
                        ? formatProfessionalName(me.name)
                        : hasCollaboratorSession
                          ? identityLoading
                            ? "Validando sessão…"
                            : "Sessão não validada"
                          : "Entrar no sistema"}
                    </span>
                    <span
                      data-testid="text-sidebar-account-role"
                      className="truncate text-[10px] font-medium text-slate-700"
                    >
                      {me ? formatProfessionalRole(me.role, me.category) : hasCollaboratorSession ? "Perfil em conferência" : "Acesso profissional"}
                    </span>
                  </span>
                  {hasCollaboratorSession ? (
                    <ClinicalCertificateStatus badge responsibleProfessionalId={me?.id ?? null} />
                  ) : null}
                  {hasCollaboratorSession ? (
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-sidebar-foreground/50 transition-transform ${
                        profileOpen ? "rotate-180" : ""
                      }`}
                    />
                  ) : null}
                </>
              ) : null}
            </button>
          </div>
          </div>
        </div>
      </div>

      <main className={`flex-1 flex flex-col min-w-0 ${isCockpit ? "overflow-x-clip" : "overflow-hidden"}`}>
        {/* A marca PAXTER vive no canto superior ESQUERDO (topo do menu lateral)
            dentro do sistema. O canto superior DIREITO e reservado so para os
            PDFs emitidos (decisao do CEO em 26/06/2026, sobre a spec do Manus). */}
        <AbaTitulo titulo={tituloAba.titulo} resumo={tituloAba.resumo} />
        <div key={perfilSimId} ref={conteudoRef} className={isCockpit ? "flex-1" : "flex-1 overflow-y-auto p-4 md:px-8 md:pb-8 md:pt-6"}>
          {bloqueadoSim(location) ? (
            <div role="alert" data-testid="aviso-acesso-restrito" className="panel-3d-sub p-6 max-w-xl mx-auto text-center space-y-2">
              <h2 className="font-semibold uppercase">Acesso restrito neste perfil</h2>
              <p className="text-sm text-muted-foreground">Simulação visual de &quot;{perfilAtual.rotulo}&quot;. Esta tela fica bloqueada para esse perfil. Volte ao Dashboard Geral para sair da simulação.</p>
            </div>
          ) : <CategoriaContextoProvider slug={categoriaMarca} especialidades={especialidadesMarca} empresaReferenciaId={empresaReferenciaId}>{children}</CategoriaContextoProvider>}
        </div>
      </main>

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
    </div>
  );
}
