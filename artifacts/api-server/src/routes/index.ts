import atendimentoControleRouter from "./atendimento-controle";
import { Router, type IRouter } from "express";
import clinicalDemonstrationsRouter from "./clinical-demonstrations";
import healthRouter from "./health";
import assinaturasFallbackRouter from "./assinaturas-fallback";
import zapsignDiagnosticoRouter from "./zapsign-diagnostico";
import clientsRouter from "./clients";
import avaliacoesCorporaisRouter from "./avaliacoes-corporais";
import antropometriaFigurasRouter from "./antropometria-figuras";
import fotosCorpoRouter from "./fotos-corpo";
import estudioFacialRouter from "./estudio-facial";
import clientRubricaRouter from "./client-rubrica";
import substancesRouter from "./substances";
import procedimentosRouter from "./procedimentos";
import protocoloProcedimentosRouter from "./protocolo-procedimentos";
import pitStopRouter from "./pit-stop";
import agendaProfissionaisPreferidosRouter from "./agenda-profissionais-preferidos";
import profissionalDocumentosRouter from "./profissional-documentos";
import agendaGoogleReconciliacaoRouter from "./agenda-google-reconciliacao";
import agendaGoogleConflitosRouter from "./agenda-google-conflitos";
import fornecedoresRouter from "./fornecedores";
import precificacaoRouter from "./precificacao";
import comprasRouter from "./compras";
import fornecedorCatalogosRouter from "./fornecedor-catalogos";
import matrizCategoriasRouter from "./matriz-categorias";
import insumosRouter from "./insumos";
import kitInsumosRouter from "./kit-insumos";
import professionalsRouter from "./professionals";
import acessoLoginRouter from "./acesso-login";
import professionalsEquipeClinicasRouter from "./professionals-equipe-clinicas";
import locationsRouter from "./locations";
import locationsAgendaGoogleRouter from "./locations-agenda-google";
import agendaGoogleCompromissosRouter from "./agenda-google-compromissos";
import agendaIntegrationRouter from "./agenda-integration";
import semanticCodesRouter from "./semantic-codes";
import protocolsRouter from "./protocols";
import protocolSchedulingRouter from "./protocol-scheduling";
import sessionsRouter from "./sessions";
import rasRouter from "./ras";
import stockRouter from "./stock";
import paymentsRouter from "./payments";
import dashboardRouter from "./dashboard";
import validationCodesRouter from "./validation-codes";
import emailRouter from "./email";
import googleCalendarRouter from "./google-calendar";
import googleDriveRouter from "./google-drive";
import clientPortalRouter from "./client-portal";
import clientPhotoRouter from "./client-photo";
import clientRegistrationRouter from "./client-registration";
import vitrineLeadsRouter from "./vitrine-leads";
import vitrineContatosRouter from "./vitrine-contatos";
import vitrineConvitesRouter from "./vitrine-convites";
import nursingAssessmentsRouter from "./nursing-assessments";
import taskCardsRouter from "./task-cards";
import pharmaciesRouter from "./pharmacies";
import prescriptionsRouter from "./prescriptions";
import prescriptionProtocolsRouter from "./prescription-protocols";
import systemErrorsRouter from "./system-errors";
import clinicalApprovalsRouter from "./clinical-approvals";
import sncrRouter from "./sncr";
import transmutacaoRouter from "./transmutacao";
import motorRouter from "./motor";
import megaAnamneseRouter from "./mega-anamnese";
import catalogsRouter from "./catalogs";
import dietaRouter from "./dieta";
import dietaPdfRouter from "./dieta-pdf";
import pesquisasRouter from "./pesquisas";
import treinoRouter from "./treino";
import cadastrosRouter from "./cadastros";
import cadastrosAtributosRouter from "./cadastros-atributos";
import cadastrosSinapsesRouter from "./cadastros-sinapses";
import examRequestsRouter from "./exam-requests";
import examesLabRouter from "./exames-lab";
import examesUnidadesPedidosRouter from "./exames-unidades-pedidos";
import anamnesePortalRouter from "./anamnese-portal";
import pulsoDiarioRouter from "./pulso-diario";
import pulsoTelegramPublicRouter from "./pulso-telegram-public";
import anamneseV2Router from "./anamnese-v2";
import areaPacienteRouter from "./area-paciente";
import areaPacienteCodigoRouter from "./area-paciente-codigo";
import areaPacientePedidosRouter from "./area-paciente-pedidos";
import areaPacienteMedicacoesRouter from "./area-paciente-medicacoes";
import areaPacienteSessaoRouter from "./area-paciente-sessao";
import areaPacienteConversaRouter from "./area-paciente-conversa";
import areaPacienteContaRouter from "./area-paciente-conta";
import areaPacienteCriarContaRouter from "./area-paciente-criar-conta";
import { bloqueioContaExcluida } from "../lib/area-paciente-conta.js";
import { pool as poolContas } from "@workspace/db";
import cockpitMedicacoesRouter from "./cockpit-medicacoes";
import paxcareRouter from "./paxcare";
import paxcarePlanosRouter from "./paxcare-planos";
import paxcareCreditsRouter from "./paxcare-credits";
import paxcareVitrineRouter from "./paxcare-vitrine";
import paxcareConviteMedicoRouter from "./paxcare-convite-medico";
import paxMemberRouter from "./pax-member";
import paxMemberCadastroRouter from "./pax-member-cadastro";
import empresaComunicacaoRouter from "./empresa-comunicacao";
import paxOrganogramaRouter from "./pax-organograma";
import paxMapaRouter from "./pax-mapa";
import transicaoComercialRouter from "./transicao-comercial";
import monetizacaoRouter from "./monetizacao";
import ecossistemaPaxRouter from "./ecossistema-pax";
import acolhimentoRouter from "./acolhimento";
import examesAvulsosRouter from "./exames-avulsos";
import odontoRouter from "./odonto";
import odontoEstudosReaisRouter from "./odonto-estudos-reais";
import odontoPinturasRouter from "./odonto-pinturas";
import odonto4dRouter from "./odonto4d";
import proteticoRouter from "./protetico";
import examesCofreRouter from "./exames-cofre";
import odontoLiberacaoLabRouter from "./odonto-liberacao-lab";
import examesPacienteRouter from "./exames-paciente";
import examLinksGestaoRouter from "./exam-links-gestao";
import evolucaoExamesEmissaoRouter from "./evolucao-exames-emissao";
import boloesRouter from "./boloes";
import boloesGestaoRouter from "./boloes-gestao";
import grupoVipPortalRouter from "./grupo-vip-portal";
import meusJogosPortalRouter from "./meus-jogos-portal";
import meusJogosGestaoRouter from "./meus-jogos-gestao";
import pedidosMedicosRouter from "./pedidos-medicos";
import memberBeneficiosRouter from "./member-beneficios";
import pedidosMedicosDocumentoRouter from "./pedidos-medicos-documento";
import catalogOptionsRouter from "./catalog-options";
import budgetCatalogRouter from "./budget-catalog";
import budgetSettingsRouter from "./budget-settings";
import budgetsRouter from "./budgets";
import cockpitRouter from "./cockpit";
import duvidasOrientacoesRouter from "./duvidas-orientacoes";
import agendaRouter from "./agenda";
import agendaEncaixeRouter from "./agenda-encaixe";
import agendaOcupacaoRouter from "./agenda-ocupacao";
import agendaLocaisExternosRouter from "./agenda-locais-externos";
import agendaCalendarsRouter from "./agenda-calendars";
import icalRouter from "./ical";
import siteContentRouter from "./site-content";
import schedulingRouter from "./scheduling";
import storageRouter from "./storage";
import collaboratorRouter, { collaboratorGuard } from "./collaborator";
import asaasRouter from "./asaas";
import asaasTesteRouter from "./asaas-teste";
import comunicacaoModelosRouter from "./comunicacao-modelos";
import centralAtendimentoRouter from "./central-atendimento";
import anamneseConsultaRouter from "./anamnese-consulta";
import anamneseRevisaoRouter from "./anamnese-revisao";
import asaasConciliacaoRouter from "./asaas-conciliacao";
import settingsRouter from "./settings";
import integrationsRouter from "./integrations";
import comunicacaoRouter from "./comunicacao";
import mensagensCatalogoRouter from "./mensagens-catalogo";
import lembretesRouter from "./lembretes";
import whatsappStatusRouter from "./whatsapp-status";
import comunicacaoUnificadaRouter from "./comunicacao-unificada";
import financeiroRouter from "./financeiro";
import paxFinanceRouter from "../pax-finance/routes";
import assinaturasRouter, { assinaturaWebhookRouter, telegramWebhookRouter } from "./assinaturas";
import brandRouter from "./brand";
import whatsappWebhookRouter from "./whatsapp-webhook";
import demoGaleriaRouter from "./demo-galeria";
import importarDriveRouter from "./importar-drive";
import atestadosRouter from "./atestados";
import cid10Router from "./cid10";
import encaminhamentosRouter from "./encaminhamentos";
import { pagamentoLinkPublicRouter } from "./pagamento-link";
import clinicalDocumentDeliveryRouter, { clinicalDocumentShareRouter } from "./clinical-document-delivery";
import clinicalDocumentFolderRouter from "./clinical-document-folder";
import visitConfirmationRouter, { visitConfirmationPublicRouter } from "./visit-confirmation";
import documentTemplatesRouter from "./document-templates";
import clientServiceAddressesRouter from "./client-service-addresses";
import empresasRouter from "./empresas";
import provisionamentoRouter from "./provisionamento";
import ceoRouter from "./ceo";
import ceoCabineRouter from "./ceo-cabine";
import conciergeAdminRouter from "./concierge-admin";
import aiUsageRouter from "./ai-usage";
import mensageriaCreditoRouter from "./mensageria-credito";
import cofreEstadoRouter from "./cofre-estado";
import catalogoComercialRouter from "./catalogo-comercial";
import dominiosRouter from "./dominios";
import dominiosComercialRouter from "./dominios-comercial";
import cadernosJuridicosRouter from "./cadernos-juridicos";
import receituarioRouter from "./receituario";
import receituarioModelosRouter from "./receituario-modelos";
import paxmed2bIdentidadeRouter from "./paxmed-2b-identidade";
import empresaMarcaRouter from "./empresa-marca";
import marcaCategoriaConfigRouter from "./marca-categoria-config";
import ceoIdentidadeRouter from "./ceo-identidade";
import empresaSociosRouter from "./empresa-socios";
import empresaCertificadosRouter from "./empresa-certificados";
import nfseSpPreviaRouter from "./nfse-sp-previa";
import nfseNacionalRouter from "./nfse-nacional";
import instagramRouter from "./instagram";
import paxmktRouter from "./paxmkt";
import paxmktV1Router from "./paxmkt-v1";
import nfseSpPdfRouter from "./nfse-sp-pdf";
import adminPreviewRouter from "./admin-preview";
import adminDriveRouter from "./admin-drive";
import adminSheetsRouter from "./admin-sheets";
import slackPadaxorRouter from "./slack-padaxor";
import adminPlanilhaTempRouter from "./admin-planilha-temp";
import padteamRouter from "./padteam";
import provaDeValorRouter from "./prova-de-valor";
import agentesRouter from "./agentes";
import agentesChatRouter from "./agentes-chat";
import agentesTrelloRouter from "./agentes-trello";
import agentesWppRouter from "./agentes-wpp";
import agentesIntegracoesRouter from "./agentes-integracoes";
import agentesQuickrepliesRouter from "./agentes-quickreplies";
import whatsappInboundRouter from "./whatsapp-inbound";
import evolutionRouter, { evolutionWebhookRouter } from "./evolution";
import evolutionAccountsRouter, { evolutionAccountsIdentityWebhookRouter } from "./evolution-accounts-identidade";
import evolutionAccountsLegacyRouter, { evolutionAccountsWebhookRouter } from "./evolution-accounts";
import prontuarioRouter from "./prontuario";
import driveWatcherRouter from "./drive-watcher";
import menuRouter from "./menu";
import avatarsRouter from "./avatares";
import radarClinicoRouter from "./radar-clinico";
import { onboardingRouter, onboardingPublicRouter } from "./onboarding.js";

const router: IRouter = Router();

// Banner de marca (imagem pública) — buscado por Twilio/Telegram sem sessão.
// Registrado ANTES do portão de colaborador.
router.use("/area-paciente", bloqueioContaExcluida(poolContas));
router.use(brandRouter);

// Pagamentos Asaas (cobranca + webhook): registrado ANTES do portao de
// colaborador para o webhook externo do Asaas nao ser bloqueado.
router.use(asaasRouter);
router.use(asaasTesteRouter);
router.use(comunicacaoModelosRouter);
router.use(centralAtendimentoRouter);
router.use(anamneseConsultaRouter);
router.use(anamneseRevisaoRouter);
router.use(asaasConciliacaoRouter);

// Webhook de Assinatura Remota (ZapSign): provedor externo sem sessao, tambem
// registrado ANTES do portao. Autenticidade via header secreto proprio.
router.use(assinaturaWebhookRouter);

// Webhook do Telegram: o bot chama esta rota; associa chat_id ao paciente.
// Registrado ANTES do portao (provedor externo sem sessao). Nao usa token aqui.
router.use(telegramWebhookRouter);

// Webhook de STATUS do Twilio (StatusCallback): atualiza a entrega da mensagem.
// Registrado ANTES do portao; autenticidade via assinatura X-Twilio-Signature.
router.use(whatsappWebhookRouter);

// Instagram Direct (Meta): webhook, OAuth e formulário públicos; painel protegido por requireCollaborator dentro do roteador.
router.use(instagramRouter);

// PAXMKT (módulo comercial separado, etapa 1): login + licença própria dentro do roteador; bloqueado por padrão.
router.use(paxmktRouter);
router.use(paxmktV1Router);

// Webhook de ENTRADA do Twilio (InboundRequestUrl): recebe mensagens dos usuários
// e responde via Aurora ADM com contexto clínico. Registrado ANTES do portão.
router.use(whatsappInboundRouter);

// Evolution API (QR Code): webhook público autenticado por token secreto da clínica.
router.use(evolutionWebhookRouter);
router.use(evolutionAccountsIdentityWebhookRouter);
router.use(evolutionAccountsWebhookRouter);

// Webhooks do Trello (HEAD+POST de validação e eventos de cards).
// Devem vir ANTES do portão — Trello não envia token de colaborador.
router.use(agentesTrelloRouter);

// Admin Drive: rota interna de admin, sem sessão de colaborador.
router.use(adminDriveRouter);
router.use(adminSheetsRouter);
router.use(slackPadaxorRouter);
router.use(adminPlanilhaTempRouter);

// Onboarding público — POST /evento chamado pelo browser do paciente sem auth.
// Deve ficar ANTES do collaboratorGuard para não ser bloqueado.
router.use("/onboarding", onboardingPublicRouter);

// QR impresso na receita: o paciente abre pelo celular, sem sessao. Token aleatorio
// de 43 caracteres + validade curta (a propria rota valida). ANTES do portao.
router.use(clinicalDocumentShareRouter);
// Pagina de pagamento PaxMed (celular do cliente, sem sessao); ANTES do portao.
router.use(pagamentoLinkPublicRouter);

// K8: link de um clique da confirmação do cliente por visita. O token HMAC é a credencial;
// abrir não confirma, só o POST. ANTES do portão.
router.use(visitConfirmationPublicRouter);

// Pulso Diário pelo Telegram (mini aplicativo): credencial = assinatura do Telegram. ANTES do portão.
router.use(pulsoTelegramPublicRouter);

// Portao do Colaborador (Onda 8.2): protege as ESCRITAS da Central de Cadastro
// (site-content + cadastros) e registra auditoria. Precisa vir ANTES das rotas
// protegidas. Leituras seguem livres.
router.use(collaboratorGuard);

router.use(healthRouter);
router.use(assinaturasFallbackRouter);
router.use(zapsignDiagnosticoRouter);
router.use(evolutionRouter);
router.use(evolutionAccountsRouter);
router.use(evolutionAccountsLegacyRouter);
router.use(atendimentoControleRouter);
router.use(clientsRouter);
router.use(avaliacoesCorporaisRouter);
router.use(antropometriaFigurasRouter);
router.use(fotosCorpoRouter);
router.use(estudioFacialRouter);
router.use(clientRubricaRouter);
router.use(substancesRouter);
router.use(procedimentosRouter);
router.use(protocoloProcedimentosRouter);
router.use(pitStopRouter);
router.use(agendaProfissionaisPreferidosRouter);
router.use(profissionalDocumentosRouter);
router.use(agendaGoogleReconciliacaoRouter);
router.use(agendaGoogleConflitosRouter);
router.use(fornecedorCatalogosRouter);
router.use(fornecedoresRouter);
router.use(precificacaoRouter);
router.use(comprasRouter);
router.use(matrizCategoriasRouter);
router.use(insumosRouter);
router.use(kitInsumosRouter);
router.use(professionalsEquipeClinicasRouter); // antes de /professionals/:id
router.use(acessoLoginRouter);
router.use(professionalsRouter);
router.use(locationsRouter);
router.use(locationsAgendaGoogleRouter);
router.use(semanticCodesRouter);
router.use(protocolsRouter);
router.use(protocolSchedulingRouter);
router.use(sessionsRouter);
// K8: confirmação do cliente por visita (chave, "Cliente confirma depois", desafio). Depois do sessionsRouter (módulo agenda).
router.use(visitConfirmationRouter);
router.use(rasRouter);
router.use(stockRouter);
router.use(paymentsRouter);
router.use(dashboardRouter);
router.use(validationCodesRouter);
router.use(emailRouter);
router.use(googleCalendarRouter);
router.use("/google-drive", googleDriveRouter);
router.use(clientPortalRouter);
router.use(clientPhotoRouter);
router.use(clientRegistrationRouter);
router.use(vitrineLeadsRouter);
router.use(vitrineContatosRouter);
router.use(vitrineConvitesRouter);
router.use(nursingAssessmentsRouter);
router.use(taskCardsRouter);
router.use(pharmaciesRouter);
router.use(prescriptionsRouter);
router.use(clinicalDemonstrationsRouter);
router.use(prescriptionProtocolsRouter);
router.use(systemErrorsRouter);
router.use(clinicalApprovalsRouter);
router.use(pedidosMedicosRouter);
router.use(pedidosMedicosDocumentoRouter);
router.use(memberBeneficiosRouter);
router.use(sncrRouter);
router.use(transmutacaoRouter);
router.use(motorRouter);
router.use(megaAnamneseRouter);
router.use(catalogsRouter);
router.use(dietaRouter);
router.use(dietaPdfRouter);
router.use(pesquisasRouter);
router.use(treinoRouter);
router.use(cockpitRouter);
router.use(duvidasOrientacoesRouter);
router.use(radarClinicoRouter);
router.use(cadastrosRouter);
router.use(cadastrosAtributosRouter);
router.use(cadastrosSinapsesRouter);
router.use(examRequestsRouter);
router.use(examesUnidadesPedidosRouter);
router.use(examesLabRouter);
router.use(anamnesePortalRouter);
router.use(pulsoDiarioRouter);
router.use(anamneseV2Router);
router.use(areaPacienteContaRouter);
router.use(areaPacienteCriarContaRouter);
router.use(areaPacienteCodigoRouter);
router.use(areaPacienteRouter);
router.use(areaPacientePedidosRouter);
router.use(areaPacienteMedicacoesRouter);
router.use(areaPacienteSessaoRouter);
router.use(areaPacienteConversaRouter);
router.use(cockpitMedicacoesRouter);
router.use(paxcareRouter);
router.use(paxcarePlanosRouter);
router.use(paxcareCreditsRouter);
router.use(paxcareVitrineRouter);
router.use(paxcareConviteMedicoRouter);
router.use(paxMemberRouter);
router.use(paxMemberCadastroRouter);
router.use(empresaComunicacaoRouter);
router.use(paxOrganogramaRouter);
router.use(paxMapaRouter);
router.use(transicaoComercialRouter);
router.use(monetizacaoRouter);
router.use(ecossistemaPaxRouter);
router.use(acolhimentoRouter);
router.use(examesAvulsosRouter);
router.use(odontoRouter);
router.use(odontoEstudosReaisRouter);
router.use(odontoPinturasRouter);
router.use(odonto4dRouter);
router.use(proteticoRouter);
router.use(examesCofreRouter);
router.use(odontoLiberacaoLabRouter);
router.use(examesPacienteRouter);
router.use(examLinksGestaoRouter);
router.use(evolucaoExamesEmissaoRouter);
router.use(boloesRouter);
router.use(boloesGestaoRouter);
router.use(grupoVipPortalRouter);
router.use(meusJogosPortalRouter);
router.use(meusJogosGestaoRouter);
router.use(catalogOptionsRouter);
router.use(budgetCatalogRouter);
router.use(budgetSettingsRouter);
router.use(budgetsRouter);
router.use(agendaRouter);
router.use(agendaEncaixeRouter);
router.use(agendaOcupacaoRouter);
router.use(agendaLocaisExternosRouter);
router.use(agendaGoogleCompromissosRouter);
router.use(agendaIntegrationRouter);
router.use(agendaCalendarsRouter);
router.use(icalRouter);
router.use(siteContentRouter);
router.use(schedulingRouter);
router.use(storageRouter);
router.use(collaboratorRouter);
router.use(settingsRouter);
router.use(integrationsRouter);
router.use(comunicacaoRouter);
router.use(mensagensCatalogoRouter);
router.use(lembretesRouter);
router.use(whatsappStatusRouter);
router.use(comunicacaoUnificadaRouter);
router.use(financeiroRouter);
router.use(paxFinanceRouter);
router.use(assinaturasRouter);
router.use(demoGaleriaRouter);
router.use(importarDriveRouter);
router.use(atestadosRouter);
router.use(clinicalDocumentDeliveryRouter);
router.use(clinicalDocumentFolderRouter);
router.use(cid10Router);
router.use(encaminhamentosRouter);
router.use(documentTemplatesRouter);
router.use(clientServiceAddressesRouter);
router.use(empresasRouter);
router.use(provisionamentoRouter);
router.use(ceoRouter);
router.use(ceoCabineRouter);
router.use(conciergeAdminRouter);
router.use(aiUsageRouter);
router.use(mensageriaCreditoRouter);
router.use(cofreEstadoRouter);
router.use(catalogoComercialRouter);
router.use(cadernosJuridicosRouter);
router.use(receituarioRouter);
router.use(receituarioModelosRouter);
router.use(paxmed2bIdentidadeRouter);
router.use(empresaMarcaRouter);
router.use(marcaCategoriaConfigRouter);
router.use(ceoIdentidadeRouter);
router.use(empresaCertificadosRouter);
router.use(nfseSpPreviaRouter);
router.use(nfseNacionalRouter);
router.use(nfseSpPdfRouter);
router.use(empresaSociosRouter);
router.use(adminPreviewRouter);
router.use(dominiosRouter);
router.use(dominiosComercialRouter);
router.use(padteamRouter);
router.use(provaDeValorRouter);
router.use(agentesRouter);
router.use(agentesChatRouter);
router.use(agentesWppRouter);
router.use(agentesIntegracoesRouter);
router.use(agentesQuickrepliesRouter);
router.use(prontuarioRouter);
router.use(radarClinicoRouter);
// Onboarding — POST /enviar-guia + GET /stats; o watcher exige sessão somente em /drive-watcher.
router.use("/onboarding", onboardingRouter);
router.use(driveWatcherRouter);
router.use(menuRouter);
router.use(avatarsRouter);

export default router;
