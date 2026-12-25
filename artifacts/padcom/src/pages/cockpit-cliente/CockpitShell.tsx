// CockpitShell — componente raiz do Cockpit da Consulta v2.
// Lê initialClientId + initialAba via props (passadas pelo Route em App.tsx).
// Navega por useLocation do wouter — zero window.location, zero full reload.
// Regras de arquitetura (specs/cockpit-v2.md):
//   R-ARCH-7: URL é a única fonte de verdade (sem localStorage para clientId/aba)
//   R-ARCH-6: key={clientId} no Route garante remontagem ao trocar de cliente
//   R-PICKER-4: useListClients() REMOVIDO deste componente

import { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useGetClient, useListProtocols, useListPayments,
  getGetClientQueryKey, getListPaymentsQueryKey,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { COLLAB_EVENT } from "@/lib/collab-auth";
import { UserRound } from "lucide-react";
import { useScreenTheme } from "@/components/theme/useScreenTheme";

import CockpitHeader from "./CockpitHeader";
import CockpitTabs, { type AbaId } from "./CockpitTabs";
import CockpitViews, { type ModoCockpit } from "./CockpitViews";
import { useProtocoloNavigationGuard } from "./useProtocoloNavigationGuard";
import OdontoReguaSegundoAndar from "./odonto/OdontoReguaSegundoAndar";
import { OdontoModal } from "./odonto/OdontoModal";
import { EstudioFacial } from "./odonto/estudio-facial/EstudioFacial";
import { selecaoValidaParaCategoria, type OdontoGrupoAbertoId, type OdontoSubId } from "./odonto/odontoMapa";
import { useContextoOdontologico, useContextoProtetico, useEmpresaReferenciaContexto, useEspecialidadeFacial } from "@/lib/categoria-contexto";
import { PaxProteticoModal } from "./odonto/protetico/PaxProteticoModal";
import { RecepcaoModal } from "./odonto/protetico/RecepcaoModal";
import { usePanoramaProtetico, type AtalhoProtetico } from "./odonto/protetico/proteticoApi";
import { ProvedorAtalhosProtetico, type AtalhosProtetico } from "./odonto/protetico/atalhosContexto";
import type { SecaoId } from "./odonto/protetico/proteticoUi";
import { RECEPCAO_ROTULO_PADRAO } from "./odonto/odontoMapa";
import "./cockpit-identidade.css";

const API = import.meta.env.VITE_API_URL || "/api";
let proximaInstancia = 0;

const ABAS_VALIDAS: AbaId[] = [
  "prescricao","medicacoes","injetaveis","implantes","exames","evolucao",
  "anamnese","documentos","protocolos","dieta-treino","financeiro","cadastro",
  "telegram",
];

interface CockpitShellProps {
  initialClientId?: number | null;
  initialAba?: AbaId;
}

export default function CockpitShell({
  initialClientId = null,
  initialAba = "prescricao",
}: CockpitShellProps) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const { theme, toggle: toggleTheme } = useScreenTheme("light", "paxter.cockpit.theme");
  const queryClient = useQueryClient();
  const mutationsInFlight = useIsMutating();
  const [novoProtocoloAberto, setNovoProtocoloAberto] = useState(false);
  const [protocoloEmAndamento, setProtocoloEmAndamento] = useState(false);
  const [modo, setModo] = useState<ModoCockpit>("abas");
  const odontologia = useContextoOdontologico();
  const facial = useEspecialidadeFacial();
  const protetico = useContextoProtetico();
  const empresaRef = useEmpresaReferenciaContexto();
  const panoramaProt = usePanoramaProtetico(empresaRef, protetico);
  // Vaga do andar extra: nasce dentro do bloco de ferramentas do cartão (ClientIdentity).
  const [vagaOdonto, setVagaOdonto] = useState<HTMLElement | null>(null);
  const [odontoGrupoBruto, setOdontoGrupo] = useState<OdontoGrupoAbertoId | null>(null);
  const [odontoSubBruto, setOdontoSub] = useState<OdontoSubId | null>(null);
  // Fora da Odontologia a seleção odontológica é descartada (Medicina e demais categorias).
  // O botão HOF só existe no contexto HOF; fora dele a seleção "hof" é descartada.
  const exclusivoProtetico = odontoGrupoBruto === "pax-protetico" || odontoGrupoBruto === "recepcao";
  const odontoGrupo = selecaoValidaParaCategoria(odontologia, ((odontoGrupoBruto === "hof" || odontoGrupoBruto === "bucomaxilo") && odontoGrupoBruto !== facial) || (exclusivoProtetico && !protetico) ? null : odontoGrupoBruto);
  const odontoSub = selecaoValidaParaCategoria(odontologia, odontoSubBruto);
  // Atalhos do laboratório: o botão do cartão pede uma área do PAX DentalWorks; o modal consome o pedido ao abrir.
  const [secaoPedida, setSecaoPedida] = useState<SecaoId | null>(null);
  const consumirSecaoPedida = useCallback(() => setSecaoPedida(null), []);
  const abrirAtalho = useCallback((a: AtalhoProtetico) => {
    if (a.secao) setSecaoPedida(a.secao as SecaoId);
    setOdontoGrupo("pax-protetico");
  }, []);
  const atalhosProtetico = useMemo<AtalhosProtetico | null>(
    () => (protetico && panoramaProt.data ? { atalhos: panoramaProt.data.atalhos.filter((a) => a.ativo), abrir: abrirAtalho } : null),
    [protetico, panoramaProt.data, abrirAtalho],
  );
  useEffect(() => {
    if (!odontologia) { setOdontoGrupo(null); setOdontoSub(null); }
  }, [odontologia]);
  const [abaVisivel, setAbaVisivel] = useState<AbaId>(initialAba);
  const [focoSolicitado, setFocoSolicitado] = useState<{ id: AbaId; sequencia: number } | null>(null);
  const [versaoSessao, setVersaoSessao] = useState(0);
  const [instancia] = useState(() => ++proximaInstancia);
  const escopoSessao = `${instancia}-${versaoSessao}`;
  const escopoAtual = useRef(escopoSessao);
  escopoAtual.current = escopoSessao;
  const escopoProtocolo = useRef<string | null>(null);
  const protocoloOcupado = useRef(false);
  const limparConsultasDepois = useRef(false);

  // Nunca reaproveitar os dados consultados por outro acesso profissional.
  // Se houver criação de protocolo em trânsito, mantê-la oculta até concluir.
  useEffect(() => {
    const mudouAcesso = () => {
      if (protocoloOcupado.current) limparConsultasDepois.current = true;
      else queryClient.removeQueries();
      setVersaoSessao((anterior) => anterior + 1);
    };
    const mudouStorage = (evento: StorageEvent) => {
      if (!evento.key || evento.key === "padcom_collab_token" || evento.key === "padcom_collab_prof") mudouAcesso();
    };
    window.addEventListener(COLLAB_EVENT, mudouAcesso);
    window.addEventListener("storage", mudouStorage);
    return () => {
      window.removeEventListener(COLLAB_EVENT, mudouAcesso);
      window.removeEventListener("storage", mudouStorage);
    };
  }, [queryClient]);

  const atualizarProtocoloEmAndamento = useCallback((ocupado: boolean) => {
    if (ocupado && !protocoloOcupado.current) escopoProtocolo.current = escopoAtual.current;
    protocoloOcupado.current = ocupado;
    if (!ocupado) {
      if (escopoProtocolo.current && escopoProtocolo.current !== escopoAtual.current) {
        setNovoProtocoloAberto(false);
      }
      escopoProtocolo.current = null;
      if (limparConsultasDepois.current) {
        limparConsultasDepois.current = false;
        queryClient.removeQueries();
      }
    }
    setProtocoloEmAndamento(ocupado);
  }, [queryClient]);
  const avisoOperacaoPendente = useCallback(() => {
    toast({ title: "Aguarde a conclusão do protocolo antes de sair desta tela." });
  }, [toast]);
  useProtocoloNavigationGuard(protocoloEmAndamento, avisoOperacaoPendente);

  // ── Estado local: somente o que não está na URL ──────────────────────────
  // clientId e aba vêm como props (derivadas da URL pelo Route no App.tsx).
  const clientId = initialClientId;
  const aba: AbaId = ABAS_VALIDAS.includes(initialAba) ? initialAba : "prescricao";

  // ── Dados ─────────────────────────────────────────────────────────────────
  const clientQueryKey = ["cockpit-cliente", escopoSessao, clientId ?? 0];
  const { data: client, isLoading: clientLoading, isError: clientError, error: clientQueryError, refetch: retryClient } = useGetClient(clientId ?? 0, {
    query: { enabled: !!clientId, queryKey: clientQueryKey, retry: false, gcTime: 0 },
  });
  const aguardandoSessaoAnterior = protocoloEmAndamento && escopoProtocolo.current !== escopoSessao;
  const clientReady = !!clientId && !clientError && client?.id === clientId && !aguardandoSessaoAnterior;
  const clientConfirmado = useRef<{ client: NonNullable<typeof client>; escopo: string } | null>(null);
  if (clientReady && client) clientConfirmado.current = { client, escopo: escopoSessao };
  const statusErro = clientQueryError && typeof clientQueryError === "object" && "status" in clientQueryError
    ? clientQueryError.status : undefined;
  const acessoNegado = statusErro === 401 || statusErro === 403 || statusErro === 404;
  useEffect(() => {
    if (acessoNegado && !protocoloEmAndamento) {
      clientConfirmado.current = null;
      setNovoProtocoloAberto(false);
    }
  }, [acessoNegado, protocoloEmAndamento]);
  const mesmoClienteConfirmado = clientConfirmado.current?.client.id === clientId;
  const manterConteudo = mesmoClienteConfirmado &&
    (clientConfirmado.current?.escopo === escopoSessao || protocoloEmAndamento) &&
    (!acessoNegado || protocoloEmAndamento);
  const clientParaConteudo = clientReady ? client : manterConteudo ? clientConfirmado.current?.client : undefined;
  const escopoDoConteudo = aguardandoSessaoAnterior
    ? clientConfirmado.current?.escopo ?? escopoSessao
    : escopoSessao;

  // Contagens para badges nas abas
  const { data: protocols } = useListProtocols(
    { clientId: clientId ?? 0 },
    { query: { enabled: clientReady, queryKey: ["protocols", clientId] } },
  );
  const { data: payments } = useListPayments(
    { clientId: clientId ?? 0 },
    { query: { enabled: clientReady, queryKey: getListPaymentsQueryKey({ clientId: clientId ?? 0 }) } },
  );

  const protocolCount = useMemo(() => protocols?.length ?? 0, [protocols]);
  const paymentCount  = useMemo(
    () => (payments ?? []).filter(p => p.status === "pending" || p.status === "overdue").length,
    [payments],
  );

  // ── Navegação (SPA — zero window.location) ────────────────────────────────
  function onSelectClient(id: number | null) {
    if (id === clientId) return;
    if (protocoloEmAndamento) {
      toast({ title: "Aguarde a conclusão do protocolo antes de trocar de cliente." });
      return;
    }
    if (mutationsInFlight > 0) {
      toast({ title: "Aguarde a conclusão da operação antes de trocar de cliente." });
      return;
    }
    if (novoProtocoloAberto && !window.confirm("Ao trocar de cliente, o preenchimento do protocolo será perdido. Continuar?")) return;
    setNovoProtocoloAberto(false);
    if (id == null) navigate("/cockpit");
    else navigate(`/cockpit/${id}/prescricao`);
  }

  function onAba(novaAba: AbaId) {
    if (!clientId) return;
    if (protocoloEmAndamento && novaAba !== "protocolos") {
      toast({ title: "Aguarde a conclusão do protocolo antes de trocar de aba." });
      return;
    }
    if (modo === "abas" && novoProtocoloAberto && novaAba !== "protocolos") {
      if (!window.confirm("Ao trocar de aba, o preenchimento do protocolo será perdido. Continuar?")) return;
      setNovoProtocoloAberto(false);
    }
    setAbaVisivel(novaAba);
    setOdontoSub(null);
    if (modo !== "abas") {
      setFocoSolicitado((anterior) => ({ id: novaAba, sequencia: (anterior?.sequencia ?? 0) + 1 }));
    }
    navigate(`/cockpit/${clientId}/${novaAba}`, { replace: true } as any);
  }

  function escolherSubOdonto(sub: OdontoSubId) {
    if (protocoloEmAndamento) {
      toast({ title: "Aguarde a conclusão do protocolo antes de trocar de tela." });
      return;
    }
    if (modo === "abas" && novoProtocoloAberto) {
      if (!window.confirm("Ao trocar de tela, o preenchimento do protocolo será perdido. Continuar?")) return;
      setNovoProtocoloAberto(false);
    }
    setOdontoSub(sub);
    if (modo !== "abas") {
      requestAnimationFrame(() =>
        document.getElementById(`cc-odonto-${sub}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  function abrirNovoProtocolo() {
    if (!clientReady || !clientId) return;
    setNovoProtocoloAberto(true);
    setOdontoSub(null);
    setAbaVisivel("protocolos");
    if (modo !== "abas") {
      setFocoSolicitado((anterior) => ({ id: "protocolos", sequencia: (anterior?.sequencia ?? 0) + 1 }));
    }
    if (aba !== "protocolos") navigate(`/cockpit/${clientId}/protocolos`);
  }

  function mudarModo(proximo: ModoCockpit) {
    if (proximo === "abas" && novoProtocoloAberto && aba !== "protocolos" && clientId) {
      setAbaVisivel("protocolos");
      navigate(`/cockpit/${clientId}/protocolos`, { replace: true } as any);
    } else if (proximo === "abas") {
      setAbaVisivel(aba);
    }
    setModo(proximo);
  }

  function podeSairParaEdicao() {
    if (protocoloEmAndamento || mutationsInFlight > 0) {
      toast({ title: "Aguarde a conclusão da operação antes de sair." });
      return false;
    }
    return !novoProtocoloAberto || window.confirm("Ao sair, o preenchimento do protocolo será perdido. Continuar?");
  }

  function fecharNovoProtocolo() {
    if (protocoloEmAndamento) {
      toast({ title: "Aguarde a conclusão do protocolo antes de fechar." });
      return;
    }
    if (window.confirm("Ao fechar, o preenchimento do protocolo será perdido. Continuar?")) {
      setNovoProtocoloAberto(false);
    }
  }

  // ── Mutation: configurar Drive ────────────────────────────────────────────
  const driveSetup = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${API}/google-drive/setup-client/${clientId}`, { method: "POST" });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Drive configurado!" });
      queryClient.invalidateQueries({ queryKey: clientQueryKey });
      queryClient.invalidateQueries({ queryKey: getGetClientQueryKey(clientId ?? 0) });
    },
    onError: (err: Error) =>
      toast({ title: "Erro ao configurar Drive", description: err.message, variant: "destructive" }),
  });

  useEffect(() => {
    const achar = () => setVagaOdonto(odontologia ? document.getElementById("cc-odonto-slot") : null);
    achar();
    const t = window.setTimeout(achar, 400); // o cartão pode montar depois (cliente carregando)
    return () => window.clearTimeout(t);
  }, [odontologia, clientReady, clientId]);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <ProvedorAtalhosProtetico value={atalhosProtetico}>
    <div className={`cc-shell min-h-screen w-full font-sans ${theme === "dark" ? "dark" : ""}`}>
      <CockpitHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        client={clientReady ? client : null}
        clientId={clientId}
        sessionScope={escopoSessao}
        onSelectClient={onSelectClient}
        driveSetupPending={driveSetup.isPending}
        onDriveSetup={() => driveSetup.mutate()}
        onEvolucao={() => onAba("evolucao")}
        onMensagens={() => onAba("telegram")}
        onBeforeEdit={podeSairParaEdicao}
      />
      {clientReady && (
        <div className="cc-rail-wrap">
          <CockpitTabs
            aba={modo === "abas" ? aba : abaVisivel}
            onAba={onAba}
            protocolCount={protocolCount}
            paymentCount={paymentCount}
            modo={modo}
            semDestaque={odontologia && modo === "abas" && odontoSub !== null}
          />

        </div>
      )}
      {odontologia && vagaOdonto && createPortal(
        <OdontoReguaSegundoAndar grupoAberto={odontoGrupo} onGrupo={setOdontoGrupo} hof={facial} protetico={protetico} rotuloRecepcao={panoramaProt.data?.rotulos.botao_recepcao} rotuloProduto={panoramaProt.data?.rotulos.produto_nome} odontogramaBloqueio={protetico && panoramaProt.data ? (panoramaProt.data.acessos.odontograma_3d ?? { liberado: false, motivo: "nao_contratado" }) : undefined} />, vagaOdonto)}
      {odontologia && clientReady && client && (
        <OdontoModal grupo={odontoGrupo === "hof" || odontoGrupo === "bucomaxilo" || odontoGrupo === "pax-protetico" || odontoGrupo === "recepcao" ? null : odontoGrupo} clienteNome={client.name} clienteId={client.id} clienteCpf={(client as { cpf?: string | null }).cpf ?? null} clienteNascimento={client.birthDate ?? null} escuro={theme === "dark"} paxOdonto={!protetico} onClose={() => setOdontoGrupo(null)} />
      )}
      {protetico && clientReady && (
        <>
          <PaxProteticoModal aberto={odontoGrupo === "pax-protetico"} escuro={theme === "dark"} onClose={() => setOdontoGrupo(null)}
            panorama={panoramaProt.data} carregando={panoramaProt.isLoading} erro={panoramaProt.isError ? (panoramaProt.error as Error) : null}
            onTentar={() => void panoramaProt.refetch()} somenteLeitura={empresaRef !== null} empresaRef={empresaRef} onReceber={() => setOdontoGrupo("recepcao")}
            onOdontograma={() => setOdontoGrupo("odontograma")} secaoPedida={secaoPedida} onSecaoConsumida={consumirSecaoPedida} />
          <RecepcaoModal aberto={odontoGrupo === "recepcao"} escuro={theme === "dark"} rotulo={panoramaProt.data?.rotulos.botao_recepcao ?? RECEPCAO_ROTULO_PADRAO}
            onClose={() => setOdontoGrupo(null)} somenteLeitura={empresaRef !== null} empresaRef={empresaRef} />
        </>
      )}
      {odontologia && facial && clientReady && client && (
        <EstudioFacial key={`${client.id}-${facial}`} especialidade={facial} aberto={odontoGrupo === facial} clienteId={client.id} clienteNome={client.name} escuro={theme === "dark"} onClose={() => setOdontoGrupo(null)} />
      )}

      {/* ── Conteúdo principal ───────────────────────────────────────────── */}
      <div className="cc-workspace-background">
      <main className="cc-main">
        {!clientId ? (
          // Estado vazio — guia o usuário
          // Mesmo perfil do card "Médicos assistentes" da marcação de consulta (alto-relevo, ícone em quadrado gravado)
          <div className="panel-3d-hero mx-auto mt-10 max-w-xl rounded-xl px-5 py-5 flex items-start gap-3.5">
            <div className="field-engraved flex items-center justify-center shrink-0 rounded-md" style={{ width: 48, height: 48 }}>
              <UserRound className="h-5 w-5 text-accent" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-black uppercase tracking-[0.06em] text-primary leading-snug">
                Busque o Cliente
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground leading-relaxed">
                Use o campo de busca acima para encontrar o cliente pelo nome ou CPF.
                Todas as ferramentas da consulta — prescrição, injetáveis, implantes,
                exames, evolução, anamnese, protocolos, financeiro e cadastro — ficam
                nesta tela sem trocar de página.
              </p>
            </div>
          </div>
        ) : (
          <>
          {!clientReady && <div className="panel-3d mx-auto mt-10 max-w-xl p-8 text-center" role="status">
            {aguardandoSessaoAnterior ? (
              <p>Aguardando a conclusão da operação iniciada no acesso anterior. As ferramentas permanecem ocultas.</p>
            ) : clientLoading && !clientError ? (
              <p>Carregando os dados do cliente…</p>
            ) : (
              <>
                <p>Não foi possível confirmar o cliente ou seu acesso. As ferramentas estão temporariamente indisponíveis.</p>
                <button type="button" className="btn-3d-soft mt-4 px-4 py-2" onClick={() => void retryClient()}>
                  Tentar novamente
                </button>
              </>
            )}
          </div>}
          {clientParaConteudo && <div key={escopoDoConteudo} className="space-y-4" hidden={!clientReady}>
            {/* O Pulso Diário agora mora na faixa de identidade (PulsoDiarioCompacto). */}
            {/* Conteúdo da aba ativa — lazy loaded */}
            <CockpitViews
              paxOdonto={!protetico}
              clientId={clientId}
              client={clientParaConteudo}
              aba={aba}
              modo={modo}
              onModo={mudarModo}
              onFerramentaVisivel={setAbaVisivel}
              focoSolicitado={focoSolicitado}
              clienteVisivel={clientReady}
              odontologia={odontologia}
              odontoSub={odontoSub}
              novoProtocoloAberto={novoProtocoloAberto}
              protocoloEmAndamento={protocoloEmAndamento}
              onProtocoloEmAndamento={atualizarProtocoloEmAndamento}
              onNovoProtocolo={abrirNovoProtocolo}
              onFecharProtocolo={fecharNovoProtocolo}
              onProtocoloCriado={() => setNovoProtocoloAberto(false)}
            />
          </div>}
          </>
        )}
      </main>
      </div>
    </div>
    </ProvedorAtalhosProtetico>
  );
}
