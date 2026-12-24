import PaxMemberHomologacaoPage from "@/pages/pax-member-homologacao";
import { lazy, Suspense } from "react";
import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { Layout } from "@/components/layout/Layout";
import { ClerkAppProvider } from "@/lib/clerk-app";
const ClerkSignInPage = lazy(() => import("@/pages/auth/clerk-pages").then((m) => ({ default: m.ClerkSignInPage })));
const ClerkSignUpPage = lazy(() => import("@/pages/auth/clerk-pages").then((m) => ({ default: m.ClerkSignUpPage })));
const GoogleLinkReturnPage = lazy(() => import("@/pages/auth/clerk-pages").then((m) => ({ default: m.GoogleLinkReturnPage })));
const GoogleLoginReturnPage = lazy(() => import("@/pages/auth/clerk-pages").then((m) => ({ default: m.GoogleLoginReturnPage })));

const Dashboard = lazy(() => import("@/pages/dashboard"));
const Clients = lazy(() => import("@/pages/clients"));
const ClientDetail = lazy(() => import("@/pages/clients/detail"));
const EditClient = lazy(() => import("@/pages/clients/edit"));
const NewClient = lazy(() => import("@/pages/clients/new"));
const Substances = lazy(() => import("@/pages/substances"));
const Procedimentos = lazy(() => import("@/pages/procedimentos"));
const Fornecedores = lazy(() => import("@/pages/fornecedores"));
const MatrizFornecedores = lazy(() => import("@/pages/matriz-fornecedores"));
const Compras = lazy(() => import("@/pages/compras"));
const B2G = lazy(() => import("@/pages/b2g"));
const Protocols = lazy(() => import("@/pages/protocols"));
const ProtocolDetail = lazy(() => import("@/pages/protocols/detail"));
const NewProtocol = lazy(() => import("@/pages/protocols/new"));
const Agenda = lazy(() => import("@/pages/agenda"));
const AgendaMotor = lazy(() => import("@/pages/agenda/motor"));
const PitStopPage = lazy(() => import("@/pages/pit-stop"));
const RAS = lazy(() => import("@/pages/ras"));
const RASDetail = lazy(() => import("@/pages/ras/detail"));
const Stock = lazy(() => import("@/pages/stock"));
const Payments = lazy(() => import("@/pages/payments"));
const Professionals = lazy(() => import("@/pages/professionals"));
const Prescricao = lazy(() => import("@/pages/prescricao"));
const Pharmacies = lazy(() => import("@/pages/pharmacies"));
const Sncr = lazy(() => import("@/pages/sncr"));
const MegaAnamnese = lazy(() => import("@/pages/mega-anamnese"));
const Catalogos = lazy(() => import("@/pages/catalogos"));
const Dieta = lazy(() => import("@/pages/dieta"));
const CentralPesquisa = lazy(() => import("@/pages/central-pesquisa"));
const Treino = lazy(() => import("@/pages/treino"));
const Craniotomia = lazy(() => import("@/pages/craniotomia"));
const SinapsesClinicas = lazy(() => import("@/pages/sinapses"));
const SinapsesV4 = lazy(() => import("@/pages/sinapses-v4"));
const SinapsesFaixa = lazy(() => import("@/pages/sinapses-faixa"));
const Cockpit = lazy(() => import("@/pages/cockpit"));
const CentralTelegram = lazy(() => import("@/pages/central-telegram"));
const RadarClinico = lazy(() => import("@/pages/radar-clinico"));
const FontPacks = lazy(() => import("@/pages/font-packs"));
const PaxmktCentral = lazy(() => import("@/pages/paxmkt"));
const CockpitShell = lazy(() => import("@/pages/cockpit-cliente/CockpitShell"));
import type { AbaId } from "@/pages/cockpit-cliente/CockpitTabs";
const CockpitCliente = CockpitShell; // alias para rotas legadas
const CockpitAnamnese = lazy(() => import("@/pages/cockpit-anamnese"));
const Cartorio = lazy(() => import("@/pages/cartorio"));
const Exames = lazy(() => import("@/pages/exames"));
const ExamesHub = lazy(() => import("@/pages/exames-hub"));
const ExamesMonitor = lazy(() => import("@/pages/exames/monitor"));
const CadastroExames = lazy(() => import("@/pages/cadastros/exames"));
const CadastroConfigExames = lazy(() => import("@/pages/cadastros/config-exames"));
const CadastroConsoleExames = lazy(() => import("@/pages/cadastros/console-exames"));
const CadastroExamesUnificado = lazy(() => import("@/pages/cadastros/cadastro-exames"));
const CadastroListas = lazy(() => import("@/pages/cadastros/listas"));
const CadastroClinicas = lazy(() => import("@/pages/cadastros/clinicas"));
const CadastroEmpresas = lazy(() => import("@/pages/cadastros/empresas"));
const CadastroAgendasGoogle = lazy(() => import("@/pages/cadastros/agendas-google"));
const CadastroEquipe = lazy(() => import("@/pages/cadastros/equipe"));
const CadastroTextos = lazy(() => import("@/pages/cadastros/textos"));
const CadastroAuditoria = lazy(() => import("@/pages/cadastros/auditoria"));
const CentralErros = lazy(() => import("@/pages/cadastros/central-erros"));
const PedidosMedicosPage = lazy(() => import("@/pages/pedidos-medicos"));
const MedicacoesFilaPage = lazy(() => import("@/pages/medicacoes-fila"));
const ConvitesPaxmedPage = lazy(() => import("@/pages/convites-paxmed"));
const PaxcareConvitesMedicoPage = lazy(() => import("@/pages/paxcare-convites-medico"));
const AcolhimentoPage = lazy(() => import("@/pages/acolhimento"));
const PaxcareConviteRecebidoPage = lazy(() => import("@/pages/paxcare-convite-recebido"));
const AtivarModuloPage = lazy(() => import("@/pages/ativar-modulo"));
const PaxCareVitrinePage = lazy(() => import("@/pages/paxcare-vitrine"));
const PaxCarePlanosPage = lazy(() => import("@/pages/paxcare-planos"));
const TransicaoComercialPage = lazy(() => import("@/pages/transicao-comercial"));
const TransicaoGovernancaPage = lazy(() => import("@/pages/transicao-governanca"));
const MonetizacaoPage = lazy(() => import("@/pages/monetizacao"));
const MonetizacaoPlanejamentoPage = lazy(() => import("@/pages/monetizacao-planejamento"));
const MonetizacaoAportesPage = lazy(() => import("@/pages/monetizacao-aportes"));
const EcossistemaPaxPage = lazy(() => import("@/pages/ecossistema-pax"));
const ProteticoPaxPage = lazy(() => import("@/pages/protetico-pax"));
const CentralBoloesPage = lazy(() => import("@/pages/boloes"));
const ConfigEmpresa = lazy(() => import("@/pages/configuracoes/empresa"));
const ConfigCertificados = lazy(() => import("@/pages/configuracoes/certificados"));
const CertificadosEspelho = lazy(() => import("@/pages/configuracoes/certificados-espelho"));
const ConfigAssinatura = lazy(() => import("@/pages/configuracoes/assinatura"));
const ConfigPagamentos = lazy(() => import("@/pages/configuracoes/pagamentos"));
const ConfigReceituario = lazy(() => import("@/pages/configuracoes/receituario"));
const ConfigMedico = lazy(() => import("@/pages/configuracoes/medico"));
const ConfigParametrosSaude = lazy(() => import("@/pages/configuracoes/parametros-saude"));
const ModeloReceituario = lazy(() => import("@/pages/modelo-receituario"));
const FinanceiroConciliacao = lazy(() => import("@/pages/financeiro/conciliacao"));
const PaxGoals = lazy(() => import("@/pages/financeiro/pax-goals"));
const FinanceiroCobranca = lazy(() => import("@/pages/financeiro/cobranca"));
const FinanceiroNfse = lazy(() => import("@/pages/financeiro/nfse"));
const FinanceiroBancos = lazy(() => import("@/pages/financeiro/bancos"));
const PaxTax = lazy(() => import("@/pages/financeiro/pax-tax"));
const FinanceiroTransferencias = lazy(() => import("@/pages/financeiro/transferencias"));
import { CollaboratorGate } from "@/components/CollaboratorGate";
import { SomenteTitular } from "@/components/SomenteTitular";
const ReceitaProtegida = lazy(() => import("@/pages/documento-clinico-protegido/ReceitaProtegida"));
import { registerCollabTokenGetter } from "@/lib/collab-auth";
const LoginPage = lazy(() => import("@/pages/login"));
const Portal = lazy(() => import("@/pages/portal"));
const ConsultaReceituario = lazy(() => import("@/pages/consulta-receituario"));
const PagarPage = lazy(() => import("@/pages/pagar"));
const PaxMemberAceitePage = lazy(() => import("@/pages/pax-member/aceite"));
const PaxMemberRecepcaoPage = lazy(() => import("@/pages/pax-member/recepcao"));
const PaxOrganogramaPage = lazy(() => import("@/pages/pax-organograma"));
const PaxOrganogramaMontadorPage = lazy(() => import("@/pages/pax-organograma-montador"));
const PaxMemberCorporatePage = lazy(() => import("@/pages/pax-member/corporate"));
const Foto = lazy(() => import("@/pages/foto"));
const Cadastro = lazy(() => import("@/pages/cadastro"));
const Agendar = lazy(() => import("@/pages/agendar"));
const AgendarAntigo = lazy(() => import("@/pages/agendar").then((m) => ({ default: m.AgendarAntigo })));
const AgendarStatus = lazy(() => import("@/pages/agendar-status"));
const Anamnese = lazy(() => import("@/pages/anamnese"));
const AnamneseV2 = lazy(() => import("@/pages/anamnese-v2"));
const AnamneseRevisao = lazy(() => import("@/pages/anamnese-v2/revisao"));
const Area = lazy(() => import("@/pages/area"));
const Entrada = lazy(() => import("@/pages/entrada"));
const Licenciado = lazy(() => import("@/pages/licenciado"));
const VitrinePublica = lazy(() => import("@/pages/vitrine"));
const PulsoTelegram = lazy(() => import("@/pages/pulso-telegram"));
const Abertura = lazy(() => import("@/pages/abertura"));
const MarcaMolde = lazy(() => import("@/pages/marca-molde"));
const PawardsDemo = lazy(() => import("@/pages/pawards-demo"));
const TipografiaDemo = lazy(() => import("@/pages/tipografia"));
const LeiDoNumeral = lazy(() => import("@/pages/lei-do-numeral"));
const Atlas4D = lazy(() => import("@/pages/cockpit-cliente/odonto/atlas/AtlasPagina"));
const OrcamentosList = lazy(() => import("@/pages/orcamentos"));
const MontagemOrcamento = lazy(() => import("@/pages/orcamentos/novo"));
const Parametrizacao = lazy(() => import("@/pages/orcamentos/parametrizacao"));
const Vitrine = lazy(() => import("@/pages/orcamentos/vitrine"));
const ApresentacaoOrcamento = lazy(() => import("@/pages/orcamentos/apresentacao"));
const CanaisClinica = lazy(() => import("@/pages/comunicacao/canais-clinica"));
const ComunicacaoGateways = lazy(() => import("@/pages/comunicacao/gateways"));
const ComunicacaoMensageria = lazy(() => import("@/pages/comunicacao/mensageria"));
const CentralAtendimento = lazy(() => import("@/pages/comunicacao/central-atendimento"));
const CentralCuradoria = lazy(() => import("@/pages/comunicacao/central-curadoria"));
const DuvidasOrientacoes = lazy(() => import("@/pages/comunicacao/duvidas-orientacoes"));
const ComunicacaoCartaEncantamento = lazy(() => import("@/pages/comunicacao/carta-encantamento"));
const ExamesCliente = lazy(() => import("@/pages/exames-cliente"));
const ComunicacaoCentralLembretes = lazy(() => import("@/pages/comunicacao/central-lembretes"));
const ComunicacaoDigital = lazy(() => import("@/pages/comunicacao/digital"));
const ComunicacaoEmails = lazy(() => import("@/pages/comunicacao/emails"));
const ComunicacaoPlataformas = lazy(() => import("@/pages/comunicacao/plataformas"));
const ComunicacaoWhatsappStatus = lazy(() => import("@/pages/comunicacao/whatsapp-status"));
const ComunicacaoWhatsappQr = lazy(() => import("@/pages/comunicacao/whatsapp-qr"));
const FrasesAssistentePage = lazy(() => import("@/pages/comunicacao/frases-assistente-page"));
const ComunicacaoCentralAuditoria = lazy(() => import("@/pages/comunicacao/central-auditoria"));
const AvatarManager = lazy(() => import("@/pages/comunicacao/avatares"));
const PainelDominios = lazy(() => import("@/pages/comunicacao/dominios"));
const DominioEditPage = lazy(() => import("@/pages/comunicacao/dominio-edit"));
const PropostaNova = lazy(() => import("@/pages/comunicacao/proposta-nova"));
const Hierarquia = lazy(() => import("@/pages/hierarquia"));
const CommandCenter = lazy(() => import("@/pages/CommandCenter"));
const CabineComando = lazy(() => import("@/pages/CabineComando"));
const ConciergePenalidades = lazy(() => import("@/pages/ConciergePenalidades"));
const Governanca = lazy(() => import("@/pages/governanca"));
const NotasFiscaisNacional = lazy(() => import("@/pages/cadastros/notas-fiscais-nacional"));
const EmpresasLicenciadas = lazy(() => import("@/pages/cadastros/empresas-licenciadas"));
const ImportarDrive = lazy(() => import("@/pages/importar-drive"));
const Atestados = lazy(() => import("@/pages/arsenal/atestados"));
const Encaminhamentos = lazy(() => import("@/pages/arsenal/encaminhamentos"));
const ModelosDocumento = lazy(() => import("@/pages/arsenal/modelos"));
const DriveWatcher = lazy(() => import("@/pages/arsenal/drive-watcher"));
const PreviewValidacao = lazy(() => import("@/pages/arsenal/preview-validacao"));
const Prontuario = lazy(() => import("@/pages/prontuario"));
const ContratosJuridicos = lazy(() => import("@/pages/contratos-juridicos"));
const ReceituarioAutomatico = lazy(() => import("@/pages/receituario-automatico"));
const PortfolioClinico = lazy(() => import("@/pages/portfolio-clinico"));
const ExperienciaCliente = lazy(() => import("@/pages/experiencia-cliente"));
const GuiaDigital = lazy(() => import("@/pages/guia-digital"));
const GuiaPaciente = lazy(() => import("@/pages/comunicacao/guia-paciente"));
const PadteamHub = lazy(() => import("@/pages/padteam/index"));
const NovaDemanda = lazy(() => import("@/pages/padteam/nova-demanda"));
const ProvaDeValor = lazy(() => import("@/pages/prova-de-valor"));
const InteressadosPage = lazy(() => import("@/pages/interessados"));
const VitrineLeads = lazy(() => import("@/pages/vitrine-leads"));
const VitrineContatosPage = lazy(() => import("@/pages/vitrine-contatos"));
const AgentesHub = lazy(() => import("@/pages/agentes/index"));
const ProcedenciaExames = lazy(() => import("@/pages/procedencia-exames"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

// Portao do Colaborador (Onda 8.2): injeta o token HMAC do colaborador em toda
// chamada da API gerada (rotas protegidas exigem; demais ignoram).
registerCollabTokenGetter();

function TelaCarregando() {
  return (
    <div role="status" aria-live="polite" style={{ minHeight: "40vh", display: "grid", placeItems: "center", opacity: 0.7 }}>
      Carregando…
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<TelaCarregando />}>
    <Switch>
      {/* Rota pública de login — fora do Layout, sem CollaboratorGate */}
      <Route path="/login" component={LoginPage} />
      <Route path="/sign-in/*?" component={ClerkSignInPage} />
      <Route path="/sign-up/*?" component={ClerkSignUpPage} />
      <Route path="/login/google-return" component={GoogleLoginReturnPage} />
      <Route path="/login/google-link-return" component={GoogleLinkReturnPage} />
      <Route path="/portal"><Redirect to="/area" replace /></Route>
      <Route path="/consulta-receituario" component={ConsultaReceituario} />
      <Route path="/pagar/:token" component={PagarPage} />
      <Route path="/pax-member/aceite/:token" component={PaxMemberAceitePage} />
      <Route path="/documento-clinico-receita/:token">
        <CollaboratorGate><ReceitaProtegida /></CollaboratorGate>
      </Route>
      {import.meta.env.DEV && <Route path="/pax-member-homologacao" component={PaxMemberHomologacaoPage} />}
      <Route path="/foto" component={Foto} />
      <Route path="/cadastro" component={Cadastro} />
      <Route path="/agendar/status/:id" component={AgendarStatus} />
      <Route path="/agendar-antigo"><AgendarAntigo /></Route>
      <Route path="/agendar"><Agendar /></Route>
      <Route path="/anamnese"><Redirect to="/anamnese/v2" /></Route>
      <Route path="/anamnese/v2" component={AnamneseV2} />
      <Route path="/area" component={Area} />
      <Route path="/guia-digital" component={GuiaDigital} />
      <Route path="/entrada" component={Entrada} />
      <Route path="/licenciado" component={Licenciado} />
      <Route path="/vitrine" component={VitrinePublica} />
      <Route path="/pulso-telegram" component={PulsoTelegram} />
      <Route path="/abertura" component={Abertura} />
      <Route path="/marca-molde" component={MarcaMolde} />
      <Route path="/pawards" component={PawardsDemo} />
      <Route path="/tipografia" component={TipografiaDemo} />
      <Route path="/lei-do-numeral" component={LeiDoNumeral} />
      <Route path="/atlas-4d" component={Atlas4D} />
      <Route>
        <Layout>
          <Suspense fallback={<TelaCarregando />}>
          <Switch>
            {/* Painel interno: /dashboard é o endereço oficial (em paxmed.com.br a raiz / é a vitrine). "/" segue valendo nos demais endereços. */}
            <Route path="/dashboard" component={Dashboard} />
            <Route path="/" component={Dashboard} />
            
            <Route path="/clients" component={Clients} />
            <Route path="/clients/new" component={NewClient} />
            <Route path="/clients/:id/prontuario" component={Prontuario} />
            <Route path="/clients/:id/edit" component={EditClient} />
            <Route path="/clients/:id" component={({ params }: { params?: { id?: string } }) => {
              const id = params?.id;
              if (id && /^\d+$/.test(id)) {
                return <Redirect to={`/cockpit/${id}`} replace />;
              }
              return null;
            }} />
            {/* Cockpit v2: picker vazio */}
            <Route path="/cockpit" component={() => <CockpitShell />} />
            <Route path="/central-telegram" component={CentralTelegram} />
            {/* Cockpit v2: cliente + aba (deep-link) */}
            <Route path="/cockpit/:clientId/:aba" component={({ params }: { params?: { clientId?: string; aba?: string } }) => {
              const id = params?.clientId && /^\d+$/.test(params.clientId) ? Number(params.clientId) : null;
              const aba = (params?.aba as AbaId) ?? "prescricao";
              return <CockpitShell key={params?.clientId ?? "sem-cliente"} initialClientId={id} initialAba={aba} />;
            }} />
            {/* Cockpit v2: cliente sem aba → redireciona para aba padrão */}
            <Route path="/cockpit/:clientId" component={({ params }: { params?: { clientId?: string } }) => {
              const id = params?.clientId;
              if (id && /^\d+$/.test(id)) {
                return <Redirect to={`/cockpit/${id}/prescricao`} replace />;
              }
              return <CockpitShell />;
            }} />
            {/* Redirect legado: /cockpit-cliente → /cockpit */}
            <Route path="/cockpit-cliente"><Redirect to="/cockpit" replace /></Route>
            <Route path="/cockpit-cliente/:rest*"><Redirect to="/cockpit" replace /></Route>
            
            <Route path="/substances" component={Substances} />
            <Route path="/procedimentos"><CollaboratorGate><Procedimentos /></CollaboratorGate></Route>
            <Route path="/fornecedores"><CollaboratorGate><Fornecedores /></CollaboratorGate></Route>
            <Route path="/matriz-fornecedores"><CollaboratorGate><MatrizFornecedores /></CollaboratorGate></Route>
            <Route path="/compras"><CollaboratorGate><Compras /></CollaboratorGate></Route>
            <Route path="/b2g"><CollaboratorGate><B2G /></CollaboratorGate></Route>

            <Route path="/prescricao" component={() => {
              const id = new URLSearchParams(window.location.search).get("clientId");
              return id && /^[1-9]\d*$/.test(id)
                ? <Redirect to={`/cockpit/${id}/prescricao`} replace />
                : <Prescricao />;
            }} />
            
            <Route path="/protocols" component={Protocols} />
            <Route path="/protocols/new" component={() => <NewProtocol />} />
            <Route path="/protocols/:id" component={ProtocolDetail} />

            <Route path="/orcamentos/parametrizacao" component={Parametrizacao} />
            <Route path="/orcamentos/vitrine" component={Vitrine} />
            <Route path="/orcamentos/novo" component={MontagemOrcamento} />
            <Route path="/orcamentos/:id/apresentacao" component={ApresentacaoOrcamento} />
            <Route path="/orcamentos" component={OrcamentosList} />
            
            <Route path="/pit-stop/:id" component={PitStopPage} />
            <Route path="/pit-stop" component={PitStopPage} />
            <Route path="/agenda/motor" component={AgendaMotor} />
            <Route path="/agenda" component={Agenda} />
            
            <Route path="/ras" component={RAS} />
            <Route path="/ras/:id" component={RASDetail} />
            
            <Route path="/stock" component={Stock} />
            <Route path="/payments" component={Payments} />
            <Route path="/professionals" component={Professionals} />
            <Route path="/pharmacies" component={Pharmacies} />
            <Route path="/sncr" component={Sncr} />
            <Route path="/mega-anamnese" component={MegaAnamnese} />
            <Route path="/anamnese/revisao">
              <CollaboratorGate>
                <AnamneseRevisao />
              </CollaboratorGate>
            </Route>
            <Route path="/catalogos" component={Catalogos} />
            <Route path="/dieta" component={Dieta} />
            <Route path="/central-pesquisa" component={CentralPesquisa} />
            <Route path="/treino" component={Treino} />
            <Route path="/craniotomia" component={Craniotomia} />
            <Route path="/sinapses-clinicas/v4" component={SinapsesV4} />
            <Route path="/sinapses-clinicas/classico" component={SinapsesClinicas} />
            <Route path="/sinapses-clinicas" component={SinapsesFaixa} />
            <Route path="/cockpit-anamnese" component={CockpitAnamnese} />
            <Route path="/radar-clinico" component={RadarClinico} />
            <Route path="/font-packs" component={FontPacks} />
            <Route path="/kit-marca"><Redirect to="/font-packs#kit-marca" /></Route>
            <Route path="/paxmkt"><CollaboratorGate><PaxmktCentral /></CollaboratorGate></Route>
            <Route path="/paxcare-vitrine"><CollaboratorGate><PaxCareVitrinePage /></CollaboratorGate></Route>
            <Route path="/paxcare-planos"><CollaboratorGate><PaxCarePlanosPage /></CollaboratorGate></Route>
            <Route path="/transicao-comercial"><CollaboratorGate><TransicaoComercialPage /></CollaboratorGate></Route>
            <Route path="/transicao-comercial/governanca"><CollaboratorGate><TransicaoGovernancaPage /></CollaboratorGate></Route>
            <Route path="/monetizacao"><CollaboratorGate><MonetizacaoPage /></CollaboratorGate></Route>
            <Route path="/monetizacao/aportes"><CollaboratorGate><MonetizacaoAportesPage /></CollaboratorGate></Route>
            <Route path="/monetizacao/planejamento"><CollaboratorGate><MonetizacaoPlanejamentoPage /></CollaboratorGate></Route>
            <Route path="/pax-member/recepcao"><CollaboratorGate><PaxMemberRecepcaoPage /></CollaboratorGate></Route>
            <Route path="/pax-organograma"><CollaboratorGate><SomenteTitular><PaxOrganogramaPage /></SomenteTitular></CollaboratorGate></Route>
            <Route path="/pax-organograma-montador"><CollaboratorGate><PaxOrganogramaMontadorPage /></CollaboratorGate></Route>
            <Route path="/pax-member/corporate"><CollaboratorGate><PaxMemberCorporatePage /></CollaboratorGate></Route>
            <Route path="/ecossistema/:modulo"><CollaboratorGate><EcossistemaPaxPage /></CollaboratorGate></Route>
            <Route path="/protetico-pax"><CollaboratorGate><ProteticoPaxPage /></CollaboratorGate></Route>
            <Route path="/ativar-modulo/:modulo"><CollaboratorGate><AtivarModuloPage /></CollaboratorGate></Route>
            <Route path="/convites-paxmed"><CollaboratorGate><ConvitesPaxmedPage /></CollaboratorGate></Route>
            <Route path="/paxcare-convite/:token"><CollaboratorGate><PaxcareConviteRecebidoPage /></CollaboratorGate></Route>
            <Route path="/paxcare-convite"><CollaboratorGate><PaxcareConviteRecebidoPage /></CollaboratorGate></Route>
            <Route path="/acolhimento"><CollaboratorGate><AcolhimentoPage /></CollaboratorGate></Route>
            <Route path="/paxcare-convites-medico"><CollaboratorGate><PaxcareConvitesMedicoPage /></CollaboratorGate></Route>
            <Route path="/medicacoes-adesao"><CollaboratorGate><MedicacoesFilaPage /></CollaboratorGate></Route>
            <Route path="/pedidos-medicos"><CollaboratorGate><PedidosMedicosPage /></CollaboratorGate></Route>
            <Route path="/boloes"><CollaboratorGate><CentralBoloesPage /></CollaboratorGate></Route>
            <Route path="/cartorio" component={Cartorio} />
            <Route path="/receituario-automatico" component={ReceituarioAutomatico} />
            <Route path="/modelo-receituario" component={ModeloReceituario} />
            <Route path="/portfolio-clinico" component={PortfolioClinico} />
            <Route path="/consulta"><Redirect to="/cockpit" /></Route>
            <Route path="/exames-hub" component={ExamesHub} />
            <Route path="/exames/monitor" component={ExamesMonitor} />
            <Route path="/exames" component={() => <Exames />} />
            <Route path="/exames-cliente" component={ExamesCliente} />
            <Route path="/procedencia-exames" component={ProcedenciaExames} />
            <Route path="/importar-drive">
              <CollaboratorGate>
                <ImportarDrive />
              </CollaboratorGate>
            </Route>
            <Route path="/cadastros/:rest*">
              <CollaboratorGate>
                <Switch>
                  <Route path="/cadastros/config-exames" component={CadastroConfigExames} />
                  <Route path="/cadastros/governanca" component={Governanca} />
                  <Route path="/cadastros/cadastro-exames" component={CadastroExamesUnificado} />
                  <Route path="/cadastros/exames"><CadastroExames /></Route>
                  <Route path="/cadastros/console-exames" component={CadastroConsoleExames} />
                  <Route path="/cadastros/direcao-exames" component={CadastroConsoleExames} />
                  <Route path="/cadastros/planilha-faixas" component={CadastroConsoleExames} />
                  <Route path="/cadastros/listas" component={CadastroListas} />
                  <Route path="/cadastros/clinicas" component={CadastroClinicas} />
                  <Route path="/cadastros/empresas" component={CadastroEmpresas} />
                  <Route path="/cadastros/notas-fiscais-nacional" component={NotasFiscaisNacional} />
                  <Route path="/cadastros/empresas-licenciadas" component={EmpresasLicenciadas} />
                  <Route path="/cadastros/agendas-google" component={CadastroAgendasGoogle} />
                  <Route path="/cadastros/equipe" component={CadastroEquipe} />
                  <Route path="/cadastros/textos" component={CadastroTextos} />
                  <Route path="/cadastros/auditoria" component={CadastroAuditoria} />
                  <Route path="/cadastros/central-erros" component={CentralErros} />
                  <Route component={NotFound} />
                </Switch>
              </CollaboratorGate>
            </Route>
            <Route path="/configuracoes/:rest*">
              <CollaboratorGate>
                <Switch>
                  <Route path="/configuracoes/empresa" component={ConfigEmpresa} />
                  <Route path="/configuracoes/certificados" component={ConfigCertificados} />
                  <Route path="/configuracoes/certificados-por-empresa" component={CertificadosEspelho} />
                  <Route path="/configuracoes/assinatura" component={ConfigAssinatura} />
                  <Route path="/configuracoes/pagamentos" component={ConfigPagamentos} />
                  <Route path="/configuracoes/receituario" component={ConfigReceituario} />
                  <Route path="/configuracoes/medico" component={ConfigMedico} />
                  <Route path="/configuracoes/parametros-saude" component={ConfigParametrosSaude} />
                  <Route path="/configuracoes/meu-acesso">
                    <Redirect to="/professionals?selfAccess=1" />
                  </Route>
                  <Route component={NotFound} />
                </Switch>
              </CollaboratorGate>
            </Route>
            <Route path="/financeiro/:rest*">
              <CollaboratorGate>
                <Switch>
                  <Route path="/financeiro/cobranca" component={FinanceiroCobranca} />
                  <Route path="/financeiro/nfse" component={FinanceiroNfse} />
                  <Route path="/financeiro/bancos" component={FinanceiroBancos} />
                  <Route path="/financeiro/transferencias" component={FinanceiroTransferencias} />
                  <Route path="/financeiro/conciliacao" component={FinanceiroConciliacao} />
                  <Route path="/financeiro/metas"><Redirect to="/financeiro/pax-goals" replace /></Route>
                  <Route path="/financeiro/pax-goals" component={PaxGoals} />
                  <Route path="/financeiro/pax-tax" component={PaxTax} />
                  <Route component={NotFound} />
                </Switch>
              </CollaboratorGate>
            </Route>
            
            <Route path="/comunicacao/canais">
              <CollaboratorGate>
                <CanaisClinica />
              </CollaboratorGate>
            </Route>
            <Route path="/comunicacao/gateways" component={ComunicacaoGateways} />
            <Route path="/comunicacao/mensageria" component={ComunicacaoMensageria} />
            <Route path="/comunicacao/central-atendimento">
              <CollaboratorGate>
                <CentralAtendimento />
              </CollaboratorGate>
            </Route>
            <Route path="/comunicacao/central-curadoria">
              <CollaboratorGate>
                <CentralCuradoria />
              </CollaboratorGate>
            </Route>
            <Route path="/comunicacao/duvidas-orientacoes">
              <CollaboratorGate>
                <DuvidasOrientacoes />
              </CollaboratorGate>
            </Route>
            <Route path="/comunicacao/carta-encantamento" component={ComunicacaoCartaEncantamento} />
            <Route path="/comunicacao/central-lembretes" component={ComunicacaoCentralLembretes} />
            <Route path="/comunicacao/digital" component={ComunicacaoDigital} />
            <Route path="/comunicacao/emails" component={ComunicacaoEmails} />
            <Route path="/comunicacao/plataformas" component={ComunicacaoPlataformas} />
            <Route path="/comunicacao/whatsapp-status" component={ComunicacaoWhatsappStatus} />
            <Route path="/comunicacao/whatsapp-qr" component={ComunicacaoWhatsappQr} />
            <Route path="/comunicacao/central-auditoria" component={ComunicacaoCentralAuditoria} />
            <Route path="/comunicacao/frases-assistente" component={FrasesAssistentePage} />
            <Route path="/comunicacao/avatares" component={AvatarManager} />
            <Route path="/comunicacao/dominios/nova-proposta" component={PropostaNova} />
            <Route path="/comunicacao/dominios/new" component={DominioEditPage} />
            <Route path="/comunicacao/dominios/:id/edit" component={DominioEditPage} />
            <Route path="/comunicacao/guia-paciente" component={GuiaPaciente} />
            <Route path="/comunicacao/dominios" component={PainelDominios} />
            <Route path="/hierarquia" component={Hierarquia} />
            <Route path="/ceo/command-center" component={CommandCenter} />
            <Route path="/ceo/cabine" component={CabineComando} />
            <Route path="/ceo/concierge-penalidades" component={ConciergePenalidades} />
            <Route path="/prova-de-valor" component={ProvaDeValor} />
            <Route path="/interessados"><CollaboratorGate><InteressadosPage /></CollaboratorGate></Route>
            <Route path="/interessados/:aba"><CollaboratorGate><InteressadosPage /></CollaboratorGate></Route>
            <Route path="/vitrine-leads" component={VitrineLeads} />
            <Route path="/vitrine-contatos"><CollaboratorGate><VitrineContatosPage /></CollaboratorGate></Route>
            <Route path="/padteam/nova" component={NovaDemanda} />
            <Route path="/padteam" component={PadteamHub} />
            <Route path="/agentes" component={AgentesHub} />

            <Route path="/arsenal/atestados" component={Atestados} />
            <Route path="/arsenal/encaminhamentos" component={Encaminhamentos} />
            <Route path="/arsenal/modelos" component={ModelosDocumento} />
            <Route path="/arsenal/drive-watcher" component={DriveWatcher} />
            <Route path="/arsenal/preview-validacao" component={PreviewValidacao} />
            <Route path="/juridico/contratos" component={ContratosJuridicos} />
            <Route path="/experiencia-cliente" component={ExperienciaCliente} />

            <Route component={NotFound} />
          </Switch>
          </Suspense>
        </Layout>
      </Route>
    </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <ClerkAppProvider>
            <Router />
          </ClerkAppProvider>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
