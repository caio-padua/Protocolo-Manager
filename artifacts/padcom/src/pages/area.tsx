import { useState, useCallback, useEffect, useMemo, useRef, lazy, Suspense, type ReactNode } from "react";
import { PreCadastroObrigatorio, usePreCadastro } from "@/components/area/PreCadastroObrigatorio";
import { ComunicacaoPaineis } from "@/components/area/ComunicacaoPaineis";
import { tituloProprio } from "@/lib/utils";
import { encerrarSessaoPersistente, iniciarSessaoPersistente, renovarSessaoPersistente, temSessaoGuardada } from "@/lib/sessaoArea";
import {
  User, Loader2, AlertCircle, ChevronRight, LogOut, Home, Syringe,
  CalendarDays, FileText, Upload, CheckCircle, Download, Clock,
  FileUp, Wallet, FlaskConical, ClipboardList, KeyRound, ChevronDown, ChevronUp,
  MessageCircle, TrendingUp, Sun, Moon, Crown, Award, Camera, ShieldCheck, Activity, Lock, UserCog, ShoppingBag,
} from "lucide-react";
import { PaxterSymbolGlass } from "@/components/layout/paxter-fx/PaxterSymbolGlass";
import { PaxterWordmarkArt } from "@/components/layout/paxter-fx/PaxterWordmarkArt";
import { PadconSymbol } from "@/components/layout/paxter-fx/PadconSymbol";
import { PadconWordmark } from "@/components/layout/paxter-fx/PadconWordmark";
import { ParxisWordmark } from "@/components/layout/paxter-fx/ParxisWordmark";
import { PAXCARE_SITE_URL } from "@/lib/brand";
import paxcareWordmarkGold from "@/assets/brand/paxcare-wordmark-gold.png";
import { useScreenTheme } from "@/components/theme/useScreenTheme";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE } from "@workspace/password-policy";
const EvolucaoExamesPanel = lazy(() => import("@/pages/cockpit/panels/EvolucaoExamesPanel"));

import PedidosMedicosCliente from "@/components/PedidosMedicosCliente";
import { abrirPdfExame } from "@/lib/abrir-pdf-exame";
import ExamesAvulsosCliente from "@/components/ExamesAvulsosCliente";
import UploadOdontologico from "@/components/area/UploadOdontologico";
import PaxStore, { SiteEmbutido } from "@/pages/paxstore";
const GrupoVipBoloes = lazy(() => import("@/components/GrupoVipConexao").then((m) => ({ default: m.GrupoVipBoloes })));
const MeusBoloesCliente = lazy(() => import("@/components/MeusBoloesCliente"));
const ClubVipCliente = lazy(() => import("@/components/ClubVipCliente"));
const MeusJogosCliente = lazy(() => import("@/components/meus-jogos/MeusJogosCliente"));
const MinhaCategoriaCliente = lazy(() => import("@/components/MinhaCategoriaCliente"));
const FotosCorpoCliente = lazy(() => import("@/components/FotosCorpoCliente"));
const PaxCareCofre = lazy(() => import("@/components/PaxCareCofre"));
const MeuPulsoCliente = lazy(() => import("@/components/MeuPulsoCliente"));
const MeusMedicamentos = lazy(() => import("@/components/MeusMedicamentos"));
const RecursosPremiumCliente = lazy(() => import("@/components/RecursosPremiumCliente"));
const PaxCarePlanosPaciente = lazy(() => import("@/components/PaxCarePlanosPaciente"));
const PaxCareCreditsCliente = lazy(() => import("@/components/PaxCareCreditsCliente"));
const ExcluirContaPaxCare = lazy(() => import("@/components/ExcluirContaPaxCare"));

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
// Entrada por senha aceita CPF (11 dígitos) ou e-mail; devolve "" se não for nenhum dos dois.
function identificadorSenha(valor: string): string {
  const v = valor.trim();
  if (v.includes("@")) return v;
  const d = v.replace(/\D/g, "");
  return d.length === 11 ? d : "";
}

function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return digits.slice(0, 3) + "." + digits.slice(3);
  if (digits.length <= 9) return digits.slice(0, 3) + "." + digits.slice(3, 6) + "." + digits.slice(6);
  return digits.slice(0, 3) + "." + digits.slice(3, 6) + "." + digits.slice(6, 9) + "-" + digits.slice(9);
}
function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + "/" + digits.slice(2);
  return digits.slice(0, 2) + "/" + digits.slice(2, 4) + "/" + digits.slice(4);
}
function brDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return iso;
}
function brMoney(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function firstName(name: string): string {
  return name.split(" ")[0] ?? name;
}
function toTitleCase(str: string): string {
  return str.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

const METHOD_LABELS: Record<string, string> = {
  pix: "PIX", credit: "CARTÃO DE CRÉDITO", debit: "CARTÃO DE DÉBITO",
  boleto: "BOLETO", cash: "DINHEIRO",
};
const STATUS_LABELS: Record<string, string> = {
  scheduled: "AGENDADA", confirmed: "CONFIRMADA", completed: "REALIZADA",
  applied: "APLICADA", missed: "FALTOU", cancelled: "CANCELADA",
  pending: "PENDENTE", paid: "PAGO", active: "ATIVO", suggested: "SUGERIDO",
};
const PROC_LABELS: Record<string, string> = {
  iv: "ENDOVENOSO", im: "INTRAMUSCULAR", implant: "IMPLANTE", sc: "SUBCUTÂNEO",
};
const FILE_TYPES = [
  { value: "exame_sangue", label: "EXAME DE SANGUE / BIOQUÍMICA" },
  { value: "ultrassom", label: "ULTRASSOM" },
  { value: "tomografia", label: "TOMOGRAFIA" },
  { value: "ressonancia", label: "RESSONÂNCIA" },
  { value: "densitometria", label: "DENSITOMETRIA" },
  { value: "laudo", label: "LAUDO" },
  { value: "comprovante_pagamento", label: "COMPROVANTE DE PAGAMENTO" },
  { value: "foto", label: "FOTO / IMAGEM" },
  { value: "receita", label: "RECEITA MÉDICA" },
  { value: "atestado", label: "ATESTADO" },
  { value: "outro", label: "OUTRO" },
];
const BODY_REGIONS = [
  "ABDOME", "CABECA", "COLUNA", "FACE", "FIGADO", "JOELHO", "MAMAS", "MAO",
  "OMBRO", "PELVE", "PESCOCO", "RINS", "TIREOIDE", "TORAX", "QUADRIL",
];
const TYPES_WITH_BODY = ["ultrassom", "tomografia", "ressonancia", "densitometria"];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Retorna só primeiro + último nome (sem abreviar; remove nomes do meio) */
function formatClientName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 2) return fullName;
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

// ---------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------
type ClientInfo = { id: number; name: string; cpf: string | null; token: string };
type TabKey = "inicio" | "protocolos" | "agenda" | "documentos" | "enviar"
           | "duvidas" | "suporte" | "evolucao" | "fotos" | "minhacategoria" | "clubvip" | "comunicacao" | "boloes" | "meusjogos" | "paxcare" | "credits" | "vitrine" | "paxhome" | "paxprice" | "pulso" | "premium" | "conta";

const TABS: { key: TabKey; label: string; icon: typeof Home }[] = [
  { key: "inicio",     label: "INÍCIO",      icon: Home },
  { key: "protocolos", label: "PROTOCOLOS",  icon: Syringe },
  { key: "agenda",     label: "AGENDA",      icon: CalendarDays },
  { key: "documentos", label: "DOCUMENTOS",  icon: FileText },
  { key: "enviar",     label: "UPLOAD EXAMES", icon: Upload },
  { key: "evolucao",   label: "EVOLUÇÃO",    icon: TrendingUp },
  { key: "pulso",      label: "MEU PULSO",   icon: Activity },
  { key: "fotos",      label: "MINHAS FOTOS", icon: Camera },
  { key: "minhacategoria", label: "MINHA CATEGORIA", icon: Award },
  { key: "clubvip",    label: "GRUPO VIP",    icon: Crown },
  { key: "comunicacao", label: "COMUNICAÇÃO", icon: MessageCircle },
  { key: "paxcare",    label: "PAXCARE",     icon: ShieldCheck },
  { key: "credits",    label: "PAXCARE CREDITS", icon: Wallet },
  { key: "vitrine",    label: "PAXSTORE",    icon: ShoppingBag },
  { key: "paxhome",    label: "PAXHOME",     icon: UserCog },
  { key: "paxprice",   label: "PAXPRICE",    icon: TrendingUp },
  { key: "premium",    label: "PREMIUM",     icon: Lock },
  { key: "conta",      label: "MEU PLANO / CONTA", icon: UserCog },
];

// ---------------------------------------------------------------------------
// Root
// ---------------------------------------------------------------------------
// Publica a altura REAL da faixa superior fixa em --paxter-topbar-h, para que a planilha
// de exames congele o cabeçalho (datas e laboratórios) logo abaixo dela, sem número mágico.
function publicarAlturaTopbar(el: HTMLElement | null) {
  if (!el) {
    document.documentElement.style.removeProperty("--paxter-topbar-h");
    return;
  }
  const medir = () => document.documentElement.style.setProperty("--paxter-topbar-h", `${el.offsetHeight}px`);
  medir();
  // O observador vive enquanto o elemento existir (some junto com ele ao sair da tela).
  new ResizeObserver(medir).observe(el);
}

export default function Area() {
  const [client, setClient] = useState<ClientInfo | null>(null);
  const [tab, setTab] = useState<TabKey>("inicio");
  // De onde o cliente abriu "Meus Bolões" (Início ou Grupo VIP): define para onde o "Voltar" leva.
  const [boloesOrigem, setBoloesOrigem] = useState<"inicio" | "clubvip">("inicio");
  useEffect(() => { if (tab !== "boloes") setBoloesOrigem("inicio"); }, [tab]);
  const [adminMode, setAdminMode] = useState(false);
  const [showScrollHint, setShowScrollHint] = useState(true);
  const { theme, toggle } = useScreenTheme();

  useEffect(() => {
    const t = setTimeout(() => setShowScrollHint(false), 2800);
    return () => clearTimeout(t);
  }, []);

  // Modo de prévia do administrador (/area?previa=1): o token NÃO vem na URL. A aba pede os dados
  // à janela que a abriu (mesma origem) e os guarda só na memória.
  const ehPrevia = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("previa");
  useEffect(() => {
    if (!ehPrevia || !window.opener) return;
    const origem = window.location.origin;
    const aoMensagem = (ev: MessageEvent) => {
      const d = ev.data as { tipo?: string; id?: number; name?: string; token?: string } | null;
      if (ev.origin !== origem || ev.source !== window.opener || d?.tipo !== "paxter-previa-dados") return;
      if (typeof d.id !== "number" || typeof d.name !== "string" || typeof d.token !== "string") return;
      setAdminMode(true);
      setClient({ id: d.id, name: d.name, cpf: null, token: d.token });
      window.history.replaceState({}, "", window.location.pathname);
    };
    window.addEventListener("message", aoMensagem);
    (window.opener as Window).postMessage({ tipo: "paxter-previa-pronta" }, origem);
    return () => window.removeEventListener("message", aoMensagem);
  }, [ehPrevia]);

  // Sessão persistente: ao abrir, tenta renovar o que ficou guardado no aparelho (sem digitar CPF).
  const [restaurando, setRestaurando] = useState(() => !ehPrevia && temSessaoGuardada());
  useEffect(() => {
    if (!restaurando) return;
    let vivo = true;
    void renovarSessaoPersistente().then((r) => {
      if (!vivo) return;
      if (r && r !== "indisponivel") setClient(r);
      setRestaurando(false);
    });
    return () => { vivo = false; };
  }, [restaurando]);

  // Renovação deslizante: o token de acesso dura 30 min; renova a cada 20 min e ao voltar para a aba.
  const logado = !!client && !adminMode;
  useEffect(() => {
    if (!logado) return;
    let ultima = Date.now();
    const renovar = async () => {
      const r = await renovarSessaoPersistente();
      if (r && r !== "indisponivel") { ultima = Date.now(); setClient(r); }
    };
    const timer = setInterval(() => { void renovar(); }, 20 * 60 * 1000);
    const aoVoltar = () => { if (document.visibilityState === "visible" && Date.now() - ultima > 10 * 60 * 1000) void renovar(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", aoVoltar); };
  }, [logado]);

  const entrar = useCallback((c: ClientInfo) => {
    setClient(c);
    void iniciarSessaoPersistente(c.token);
  }, []);

  const handleLogout = useCallback(() => {
    void encerrarSessaoPersistente();
    setClient(null);
    setTab("inicio");
    setAdminMode(false);
  }, []);

  // Ao trocar de aba, volta ao topo para a acao principal ficar visivel (sem rolar)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [tab]);

  // O token renova sozinho a cada 20 min; a conferência do pré-cadastro só roda ao entrar (não pisca a tela).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tokenPreCadastro = useMemo(() => client?.token ?? null, [client?.id]);
  const preCadastro = usePreCadastro(tokenPreCadastro, !!client && !adminMode);

  if (restaurando) return <div className="min-h-screen flex items-center justify-center text-sm font-semibold">Carregando…</div>;
  if (!client) return <LoginScreen onSuccess={entrar} />;

  if (preCadastro.situacao === "carregando") {
    return <div className="min-h-screen flex items-center justify-center text-sm font-semibold">Carregando…</div>;
  }
  if (preCadastro.situacao === "erro") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-semibold">Não foi possível conferir seu cadastro.</p>
        <button type="button" onClick={preCadastro.refazer} className="bevel-3d h-11 px-6 font-black uppercase tracking-widest text-xs">TENTAR DE NOVO</button>
      </div>
    );
  }
  if (preCadastro.situacao === "pendente" && preCadastro.estado) {
    return <PreCadastroObrigatorio token={client.token} estado={preCadastro.estado} onConcluido={preCadastro.concluir} />;
  }

  const themeClass = theme === "dark" ? "dark" : "";

  return (
    <div
      className={`${themeClass} area-elite relative`}
      style={{ minHeight: "100vh", background: theme === "dark" ? "linear-gradient(160deg, #0b1e3a 0%, #0e2244 55%, #122a50 100%)" : "#f3ecdd" }}
    >
      <div className="leva-fabric leva-fabric-fixo" aria-hidden="true" />
      <div className="relative z-10 flex flex-col min-h-screen">
      {/* Faixa de aviso quando o admin está no modo preview */}
      {adminMode && (
        <div className="bg-amber-500 text-white text-center text-[11px] font-black uppercase tracking-widest py-1.5 px-4">
          ⚙ MODO VISUALIZAÇÃO ADMIN — você está vendo como o cliente enxerga esta tela
        </div>
      )}
      {/* Header logado — símbolo glass + wordmark PAX CARE + subtítulo */}
      <header ref={publicarAlturaTopbar} className="panel-3d sticky top-0 z-20 flex items-center justify-between px-4 py-3 border-b border-border/60">

        {/* Esquerda: símbolo glass + wordmark PAX CARE */}
        <a
          href={PAXCARE_SITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="PaxMed — site institucional"
          className="flex items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c2a05a]/70"
        >
          <PaxterSymbolGlass size={40} tone={theme === "dark" ? "dark" : "light"} sharp={true} />
          <div className="flex flex-col items-start gap-0.5">
            <img src={paxcareWordmarkGold} alt="PAXCARE" draggable={false} style={{ height: 18, width: "auto", display: "block", filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.25))" }} />
            <p
              className="text-accent"
              style={{
                fontFamily: "'EB Garamond', serif",
                fontWeight: 600, fontSize: 10, fontStyle: "italic",
                letterSpacing: "0.10em",
              }}
            >
              Sua saúde com você
            </p>
          </div>
        </a>

        {/* Direita: nome do cliente — pill com fonte serifada de grife, sem ícone */}
        <div
          className="concave-3d flex items-center px-3 py-2 flex-shrink-0"
          style={{ borderRadius: 8 }}
        >
          <span
            className="text-accent"
            style={{
              fontFamily: "'EB Garamond', serif",
              fontWeight: 600,
              fontSize: "1.05rem",
              letterSpacing: "0.04em",
              lineHeight: 1.1,
            }}
          >
            {formatClientName(client.name)}
          </span>
        </div>
      </header>

      {/* Conteúdo principal — pb-24 libera espaço para bottom nav fixa */}
      <main className={`relative isolate z-0 flex-1 px-4 py-5 w-full mx-auto pb-36 ${tab === "evolucao" ? "max-w-lg lg:max-w-6xl" : (tab === "vitrine" || tab === "paxhome" || tab === "paxprice") ? "max-w-lg md:max-w-3xl lg:max-w-5xl 2xl:max-w-[110rem]" : "max-w-lg"}`}>
        <Suspense fallback={<p role="status" className="text-center text-xs py-10 opacity-70">Carregando…</p>}>
        {tab === "inicio"     && <InicioTab     client={client} onGo={setTab} />}
        {tab === "protocolos" && <ProtocolosTab client={client} />}
        {tab === "agenda"     && <AgendaTab     client={client} />}
        {tab === "documentos" && <DocumentosTab client={client} />}
        {tab === "enviar"     && <EnviarTab     client={client} />}
        {tab === "pulso" && <MeuPulsoCliente token={client.token} escuro={theme === "dark"} />}
        {tab === "fotos" && <FotosCorpoCliente token={client.token} />}
        {tab === "minhacategoria" && <MinhaCategoriaCliente token={client.token} />}
        {tab === "clubvip" && (
          <ClubVipCliente token={client.token} onAbrirBoloes={() => { setBoloesOrigem("clubvip"); setTab("boloes"); }} onAbrirMeusJogos={() => setTab("meusjogos")} />
        )}
        {tab === "comunicacao" && <ComunicacaoTab client={client} onGo={setTab} />}
        {tab === "paxcare" && (
          <div className="space-y-6">
            <MeusMedicamentos token={client.token} somenteLeitura={adminMode} />
            <PaxCareCofre token={client.token} />
          </div>
        )}
        {tab === "credits" && (
          <PaxCareCreditsCliente token={client.token} somenteLeitura={adminMode} />
        )}
        {tab === "vitrine" && <PaxStore token={client.token} onSair={() => setTab("inicio")} />}
        {tab === "paxhome" && <SiteEmbutido titulo="PAXHOME" url="https://paxhome.lovable.app" />}
        {tab === "paxprice" && <SiteEmbutido titulo="PAXPRICE" url="https://paxprice.lovable.app" />}
        {tab === "premium" && <RecursosPremiumCliente onAbrirPlano={() => setTab("conta")} />}
        {tab === "conta" && (
          <div className="space-y-6">
            <PaxCarePlanosPaciente token={client.token} />
            <ExcluirContaPaxCare token={client.token} somenteLeitura={adminMode} aoExcluir={handleLogout} />
          </div>
        )}
        {tab === "boloes" && (
          <div className="space-y-3">
            <button onClick={() => setTab(boloesOrigem)}
              className="text-accent text-[10px] font-black uppercase tracking-widest underline-offset-4 hover:underline">
              {boloesOrigem === "clubvip" ? "← Voltar ao Grupo VIP" : "← Voltar ao início"}
            </button>
            <GrupoVipBoloes token={client.token} />
            <MeusBoloesCliente token={client.token} />
          </div>
        )}
        {tab === "meusjogos" && (
          <div className="space-y-3">
            <button onClick={() => setTab("clubvip")}
              className="text-accent text-[10px] font-black uppercase tracking-widest underline-offset-4 hover:underline min-h-[44px]">
              ← Voltar ao Grupo VIP
            </button>
            <MeusJogosCliente token={client.token} />
          </div>
        )}
        {tab === "evolucao"   && (
          <div className="space-y-6">
            <EvolucaoExamesPanel clientId={client.id} portalToken={client.token} />
            <PlanilhaComparativaPortal token={client.token} />
          </div>
        )}
        </Suspense>
      </main>

      {/* Mini-painel VERTICAL — largura 58px, altura automática igual à nav */}
      <div
        className="panel-3d fixed bottom-0 right-0 z-30 border-t border-l border-border/60 flex flex-col items-center justify-center gap-2 py-2"
        style={{ borderTopLeftRadius: 8, width: 58, touchAction: "none", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 14px)" }}
      >
        <button
          type="button"
          onClick={toggle}
          title={theme === "dark" ? "Tema claro" : "Tema escuro"}
          aria-label={theme === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro"}
          className="btn-3d-soft flex items-center justify-center rounded text-accent"
          style={{ width: 44, height: 44 }}
        >
          {theme === "dark" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleLogout}
          title="Sair"
          className="btn-3d-soft flex items-center justify-center rounded text-muted-foreground hover:text-accent transition-colors"
          style={{ width: 44, height: 44 }}
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Scroll affordance — FIXED, fora do overflow, aparece 2.8s e some */}
      {showScrollHint && (
        <div
          className="scroll-hint-arrow pointer-events-none fixed z-25 flex items-center justify-center"
          style={{ bottom: 0, right: 60, width: 24, height: 60 }}
        >
          <ChevronRight className="w-4 h-4 text-accent opacity-70" />
        </div>
      )}

      {/* Bottom navigation — NÃO tem height fixo para não clippar ícones;
          overflowY hidden impede deslocamento vertical; só desliza horizontalmente */}
      <nav
        className="panel-3d fixed bottom-0 left-0 right-0 z-20 border-t border-border/60"
        style={{
          overflowX: "auto",
          overflowY: "hidden",
          scrollbarWidth: "none",
          WebkitOverflowScrolling: "touch",  /* iOS smooth scroll */
          transform: "translateZ(0)",          /* fixa o elemento no iOS */
          touchAction: "pan-x",                /* arrastar a barra nunca move a tela */
          overscrollBehavior: "contain",
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 14px)", /* sobe a barra: margem sobre a base do iPhone */
        } as React.CSSProperties}
      >
        <div
          className="flex"
          style={{ minWidth: "max-content", paddingRight: 60 /* reserva espaço do mini-painel (58px) */ }}
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            const isDark = theme === "dark";
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                style={{ width: 90 }}
                className={`flex flex-col items-center py-2 px-1.5 transition-colors ${
                  active ? "text-accent" : "text-muted-foreground hover:text-accent"
                }`}
              >
                {/* Inner pill: CONCAVE (pressionado) se ativo, RAISED se inativo */}
                <div
                  className={active ? "concave-3d" : ""}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "flex-start",
                    gap: 3,
                    padding: "7px 2px 4px",
                    borderRadius: 7,
                    width: 78,
                    height: 56,
                    boxSizing: "border-box",
                    transition: "all 0.15s ease",
                    /* Up-bevel nas tabs inativas: placa que sai da superfície */
                    ...(active ? {} : {
                      background: isDark
                        ? "linear-gradient(180deg,rgba(55,85,135,0.72)0%,rgba(28,52,90,0.80)100%)"
                        : "linear-gradient(180deg,rgba(255,255,255,0.88)0%,rgba(232,220,196,0.78)100%)",
                      boxShadow: isDark
                        ? "0 3px 6px rgba(0,0,0,0.55),inset 0 1.5px 0 rgba(255,255,255,0.18),inset 0 -1px 0 rgba(0,0,0,0.35)"
                        : "0 3px 6px rgba(15,28,53,0.20),inset 0 1.5px 0 rgba(255,255,255,0.95),inset 0 -1px 0 rgba(138,109,47,0.18)",
                    }),
                  }}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="w-full text-center text-[8.5px] font-bold uppercase leading-[1.15] tracking-[.02em]" style={{ height: 20, overflow: "hidden" }}>{t.label}</span>
                </div>
              </button>
            );
          })}
        </div>
      </nav>

      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// LOGIN
// ---------------------------------------------------------------------------
// Modos de entrada da tela de acesso:
//   nascimento -> CPF + data de nascimento (metodo original)
//   senha      -> CPF + senha (Bloco D)
//   trocar     -> troca obrigatoria no 1o acesso (senha provisoria)
//   definir    -> definir/recuperar senha pelo link do e-mail (?definir=token)
type LoginMode = "nascimento" | "senha" | "trocar" | "definir" | "recuperar";

// ---------------------------------------------------------------------------
// CARIMBO DISCRETO — PADCON · Advanced Systems Architecture
// Fixo no canto inferior direito em TODAS as telas da /area.
// ---------------------------------------------------------------------------
function PadconWatermark({ bottom = "76px" }: { bottom?: string }) {
  return (
    <div
      className="fixed right-3 z-50 pointer-events-none select-none"
      style={{ bottom }}
      aria-hidden="true"
    >
      <div className="flex flex-col items-end gap-0.5 opacity-70">
        {/* Arte oficial PADCON — PNG recortado, ouro polido */}
        <PadconWordmark height={20} outlined />
        <p
          className="text-muted-foreground text-right"
          style={{ fontSize: 7, letterSpacing: "0.07em", lineHeight: 1.2 }}
        >
          Advanced Systems Architecture
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// RODAPÉ DE ASSINATURA TERNO — PAXTER (esq) + PADCON (dir)
// Aparece tanto na tela de login quanto na área logada.
// ---------------------------------------------------------------------------
function TernoFooter({ theme = "light" }: { theme?: "light" | "dark" }) {
  const isDark = theme === "dark";
  return (
    <footer
      style={{
        position: "relative",
        overflow: "hidden",
        background: isDark ? "#0d1f3a" : "#f0e8d4",
        borderTop:    `1px solid ${isDark ? "rgba(194,160,90,0.30)" : "rgba(138,109,47,0.35)"}`,
        borderBottom: `2px solid ${isDark ? "rgba(194,160,90,0.65)" : "rgba(138,109,47,0.55)"}`,
        padding: "9px 16px 10px",
      }}
    >
      {/* Tecido de terno — risca de giz sobre o rodapé */}
      <div className="leva-fabric" aria-hidden="true" style={{ opacity: isDark ? 0.70 : 0.55 }} />

      {/* Conteúdo — PAX CARE à esquerda, PAXTER à direita */}
      <div
        className="relative z-10 flex items-center justify-between max-w-lg mx-auto"
        style={{ gap: 12 }}
      >
        {/* Wordmark PAX CARE (texto) */}
        <span aria-label="PAX CARE" style={{ fontFamily: "'EB Garamond', serif", fontWeight: 800, fontSize: 15, lineHeight: 1, letterSpacing: "0.22em", color: "#b8924d", whiteSpace: "nowrap", opacity: isDark ? 0.92 : 0.85 }}>PAX CARE</span>

        {/* Linha divisória */}
        <div
          style={{
            flex: 1,
            height: 1,
            background: isDark
              ? "linear-gradient(90deg,rgba(194,160,90,0.10),rgba(194,160,90,0.30),rgba(194,160,90,0.10))"
              : "linear-gradient(90deg,rgba(138,109,47,0.10),rgba(138,109,47,0.25),rgba(138,109,47,0.10))",
          }}
        />

        {/* Wordmark PAXTER — com efeito glint */}
        <PaxterWordmarkArt width={72} tone={isDark ? "dark" : "light"} />
      </div>
    </footer>
  );
}

// Casca visual compartilhada por todas as telas de acesso (cabecalho PAXTER +
// rodape). Lê o tema atual do localStorage para manter coerência com a sessão
// anterior do cliente (claro ou escuro).
function LoginShell({ subtitle, children }: { subtitle: string; children: ReactNode }) {
  const { theme, toggle } = useScreenTheme();
  const isDark = theme === "dark";
  const themeClass = isDark ? "dark" : "";
  return (
    <div
      className={`${themeClass} area-elite relative`}
      style={{ minHeight: "100vh", background: isDark ? "linear-gradient(160deg, #0b1e3a 0%, #0e2244 55%, #122a50 100%)" : "#f3ecdd" }}
    >
      <div className="leva-fabric leva-fabric-fixo" aria-hidden="true" />
      <div className="relative z-10 flex flex-col min-h-screen">
        <header className="panel-3d px-4 py-5 flex items-center justify-between border-b border-border/60">
          <div className="flex items-center gap-3">
            <a
              href={PAXCARE_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PaxMed — site institucional"
              className="flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c2a05a]/70"
            >
              <PaxterSymbolGlass size={52} tone={isDark ? "dark" : "light"} sharp={true} />
            </a>
            <div className="flex flex-col items-start gap-1">
              <img src={paxcareWordmarkGold} alt="PAXCARE" draggable={false} style={{ height: 24, width: "auto", display: "block", filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.25))" }} />
              <p
                className="text-accent"
                style={{
                  fontFamily: "'EB Garamond', serif",
                  fontWeight: 600, fontSize: 10,
                  letterSpacing: "0.10em",
                }}
              >
                {subtitle}
              </p>
            </div>
          </div>
          <ThemeToggle theme={theme} onToggle={toggle} />
        </header>
        <main className="flex-1 flex items-start justify-center px-4 py-10">
          <div className="w-full max-w-sm space-y-6">
            {children}
            <div className="text-center">
              <a href={`${API_BASE}/anamnese/v2`}
                className="inline-flex items-center gap-1.5 text-accent text-xs uppercase tracking-wider hover:text-primary">
                <ClipboardList className="w-4 h-4" /> Preencher ficha de saúde
              </a>
            </div>
          </div>
        </main>
        <TernoFooter theme={theme} />
        {/* Carimbo discreto PADCON — fixo no canto inferior direito */}
        <PadconWatermark bottom="20px" />
      </div>
    </div>
  );
}

function LoginError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
      <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />
      <p className="text-red-600 text-sm">{message}</p>
    </div>
  );
}

const INPUT_CLS =
  "concave-3d w-full h-12 px-4 text-primary text-lg font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg";
const LABEL_CLS =
  "block text-primary text-xs font-black uppercase tracking-widest mb-1.5";

function LoginScreen({ onSuccess }: { onSuccess: (c: ClientInfo) => void }) {
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [defineToken, setDefineToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<LoginMode>("nascimento");
  const [codigoEnviado, setCodigoEnviado] = useState(false);
  const [codigo, setCodigo] = useState("");

  // Recuperar senha por código: pede o código (resposta sempre igual) e depois confere.
  const pedirCodigo = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/codigo/solicitar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf: cpf.replace(/\D/g, "") }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Não foi possível enviar agora."); return; }
      setCodigoEnviado(true);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setLoading(false); }
  }, [cpf]);
  const confirmarCodigo = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/codigo/confirmar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cpf: cpf.replace(/\D/g, ""), codigo: codigo.replace(/\D/g, "") }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Código inválido ou expirado."); return; }
      setDefineToken(data.token); setMode("definir"); setCodigo(""); setCodigoEnviado(false);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setLoading(false); }
  }, [cpf, codigo]);

  // Se o link do e-mail trouxe ?definir=<token>, abre direto a tela de definir
  // senha e limpa o token da URL (nao fica no historico).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("definir");
    if (t) {
      setDefineToken(t);
      setMode("definir");
      params.delete("definir");
      const qs = params.toString();
      window.history.replaceState(
        {},
        "",
        window.location.pathname + (qs ? `?${qs}` : ""),
      );
    }
  }, []);

  const switchMode = useCallback((m: LoginMode) => {
    setMode(m);
    setError("");
    setPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }, []);

  // CPF + data de nascimento (metodo original).
  const handleIdentify = useCallback(async () => {
    const cleanCpf = cpf.replace(/\D/g, "");
    if (cleanCpf.length !== 11) { setError("Digite os 11 dígitos do CPF"); return; }
    const cleanDate = birthDate.replace(/\D/g, "");
    if (cleanDate.length !== 8) { setError("Digite a data completa (DD/MM/AAAA)"); return; }
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/client-portal/identify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf: cleanCpf, birthDate: cleanDate }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Erro ao identificar"); return; }
      onSuccess(data);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setLoading(false); }
  }, [cpf, birthDate, onSuccess]);

  // CPF + senha (Bloco D). Se a senha for provisoria, o backend responde
  // { mustChangePassword: true } SEM token e caimos na tela de troca.
  const handlePasswordLogin = useCallback(async () => {
    const cleanCpf = identificadorSenha(cpf);
    if (!cleanCpf) { setError("Digite os 11 dígitos do CPF ou o e-mail"); return; }
    if (!password) { setError("Digite sua senha"); return; }
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf: cleanCpf, password }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "CPF ou senha incorretos."); return; }
      if (data.mustChangePassword) {
        setNewPassword(""); setConfirmPassword("");
        setMode("trocar");
        return;
      }
      onSuccess(data);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setLoading(false); }
  }, [cpf, password, onSuccess]);

  // Troca obrigatoria no 1o acesso: mantem o CPF + a senha provisoria (password)
  // ja digitados e envia a nova.
  const handleChangePassword = useCallback(async () => {
    if (!isAppPasswordValid(newPassword)) { setError(PASSWORD_POLICY_MESSAGE); return; }
    if (newPassword !== confirmPassword) { setError("As senhas não conferem"); return; }
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/trocar-senha`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cpf: identificadorSenha(cpf),
          currentPassword: password,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Não foi possível trocar a senha."); return; }
      onSuccess(data);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setLoading(false); }
  }, [cpf, password, newPassword, confirmPassword, onSuccess]);

  // Definir/recuperar senha pelo token do e-mail.
  const handleDefinePassword = useCallback(async () => {
    if (!isAppPasswordValid(newPassword)) { setError(PASSWORD_POLICY_MESSAGE); return; }
    if (newPassword !== confirmPassword) { setError("As senhas não conferem"); return; }
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/definir-senha`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: defineToken, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Link inválido ou expirado."); return; }
      onSuccess(data);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setLoading(false); }
  }, [defineToken, newPassword, confirmPassword, onSuccess]);

  // MODO TESTE (apenas ambiente de desenvolvimento): entra com 1 clique como um
  // cliente real de teste, sem digitar CPF nem data. Some no app publicado.
  const modoTeste = import.meta.env.DEV;
  const quickEnter = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const res = await fetch(`${API_BASE}/api/client-portal/identify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf: "12345678901", birthDate: "15051982" }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Cliente de teste indisponível"); return; }
      onSuccess(data);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setLoading(false); }
  }, [onSuccess]);

  // --- Tela de troca no 1o acesso ---
  if (mode === "trocar") {
    return (
      <LoginShell subtitle="PRIMEIRO ACESSO">
        <div className="panel-3d rounded-xl overflow-hidden">
          <div className="login-card-topbar px-5 py-4">
            <div className="flex items-center gap-3">
              <KeyRound className="w-5 h-5 text-accent" />
              <h2 className="text-primary font-black text-sm uppercase tracking-widest">CRIAR SUA SENHA</h2>
            </div>
            <p className="text-muted-foreground text-xs mt-1">
              Você entrou com uma senha provisória. Defina uma senha só sua para continuar.
            </p>
          </div>
          <div className="login-card-body p-5 space-y-4">
            <div>
              <label className={LABEL_CLS}>NOVA SENHA</label>
              <input
                type="password" placeholder="10 a 128 caracteres; maiúscula, número e símbolo" value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); setError(""); }}
                minLength={10} maxLength={128}
                className={INPUT_CLS}
              />
              <p className="text-muted-foreground text-xs mt-1">{PASSWORD_POLICY_MESSAGE}</p>
            </div>
            <div>
              <label className={LABEL_CLS}>REPITA A NOVA SENHA</label>
              <input
                type="password" placeholder="repita a senha" value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") handleChangePassword(); }}
                className={INPUT_CLS}
              />
            </div>
            <LoginError message={error} />
            <button
              onClick={handleChangePassword}
              disabled={loading || !isAppPasswordValid(newPassword) || confirmPassword !== newPassword}
              className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-white"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>SALVAR E ENTRAR <ChevronRight className="w-4 h-4" /></>}
            </button>
          </div>
        </div>
      </LoginShell>
    );
  }

  // --- Tela de recuperar senha por código ---
  if (mode === "recuperar") {
    return (
      <LoginShell subtitle="RECUPERAR ACESSO">
        <div className="panel-3d rounded-xl overflow-hidden" data-testid="recuperar-senha">
          <div className="login-card-topbar px-5 py-4">
            <div className="flex items-center gap-3">
              <KeyRound className="w-5 h-5 text-accent" />
              <h2 className="text-primary font-black text-sm uppercase tracking-widest">RECUPERAR SENHA</h2>
            </div>
            <p className="text-muted-foreground text-xs mt-1">Enviamos um código por WhatsApp, Telegram e e-mail do seu cadastro.</p>
          </div>
          <div className="login-card-body p-5 space-y-4">
            <div>
              <label className={LABEL_CLS}>CPF</label>
              <input type="tel" inputMode="numeric" placeholder="000.000.000-00" value={cpf} disabled={codigoEnviado}
                onChange={(e) => { setCpf(formatCpf(e.target.value)); setError(""); }} className={INPUT_CLS} />
            </div>
            <div>
              <label className={LABEL_CLS}>CÓDIGO RECEBIDO</label>
              <input type="tel" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" maxLength={6} value={codigo} disabled={!codigoEnviado}
                data-testid="campo-codigo"
                onChange={(e) => { setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter" && codigo.length === 6) void confirmarCodigo(); }} className={INPUT_CLS} />
            </div>
            <div className="h-12 text-xs text-muted-foreground overflow-hidden" role="status" aria-live="polite">
              {codigoEnviado ? "Se o CPF estiver cadastrado, o código foi enviado pelos canais do cadastro. Vale 10 minutos." : ""}
            </div>
            <LoginError message={error} />
            <button onClick={codigoEnviado ? confirmarCodigo : pedirCodigo}
              disabled={loading || (codigoEnviado ? codigo.length !== 6 : cpf.replace(/\D/g, "").length !== 11)}
              data-testid="botao-recuperar"
              className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-white">
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : codigoEnviado ? "CONFIRMAR CÓDIGO" : "ENVIAR CÓDIGO"}
            </button>
            <button onClick={() => { setCodigoEnviado(false); setCodigo(""); switchMode("senha"); }}
              className="w-full text-center text-accent text-xs uppercase tracking-wider hover:text-primary">Voltar</button>
          </div>
        </div>
      </LoginShell>
    );
  }

  // --- Tela de definir/recuperar senha pelo link do e-mail ---
  if (mode === "definir") {
    return (
      <LoginShell subtitle="DEFINIR SENHA">
        <div className="panel-3d rounded-xl overflow-hidden">
          <div className="login-card-topbar px-5 py-4">
            <div className="flex items-center gap-3">
              <KeyRound className="w-5 h-5 text-accent" />
              <h2 className="text-primary font-black text-sm uppercase tracking-widest">DEFINIR SENHA</h2>
            </div>
            <p className="text-muted-foreground text-xs mt-1">
              Crie a senha de acesso à sua área.
            </p>
          </div>
          <div className="login-card-body p-5 space-y-4">
            <div>
              <label className={LABEL_CLS}>NOVA SENHA</label>
              <input
                type="password" placeholder="10 a 128 caracteres; maiúscula, número e símbolo" value={newPassword}
                onChange={(e) => { setNewPassword(e.target.value); setError(""); }}
                minLength={10} maxLength={128}
                className={INPUT_CLS}
              />
              <p className="text-muted-foreground text-xs mt-1">{PASSWORD_POLICY_MESSAGE}</p>
            </div>
            <div>
              <label className={LABEL_CLS}>REPITA A NOVA SENHA</label>
              <input
                type="password" placeholder="repita a senha" value={confirmPassword}
                onChange={(e) => { setConfirmPassword(e.target.value); setError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") handleDefinePassword(); }}
                className={INPUT_CLS}
              />
            </div>
            <LoginError message={error} />
            <button
              onClick={handleDefinePassword}
              disabled={loading || !isAppPasswordValid(newPassword) || confirmPassword !== newPassword}
              className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-white"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>SALVAR E ENTRAR <ChevronRight className="w-4 h-4" /></>}
            </button>
            <button
              onClick={() => switchMode("nascimento")}
              className="w-full text-center text-accent text-xs uppercase tracking-wider hover:text-primary"
            >
              Voltar para a identificação
            </button>
          </div>
        </div>
      </LoginShell>
    );
  }

  // --- Telas de entrada normal (nascimento OU senha) ---
  const porSenha = mode === "senha";
  return (
    <LoginShell subtitle="APP DO CLIENTE">
      <div className="panel-3d rounded-xl overflow-hidden">
        {/* Zona 1 — TOP BAR */}
        <div className="login-card-topbar px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="bevel-3d flex h-10 w-10 flex-shrink-0 items-center justify-center">
              {porSenha ? <KeyRound className="w-5 h-5 text-primary" /> : <User className="w-5 h-5 text-primary" />}
            </div>
            <div>
              <h2 className="text-base font-semibold uppercase tracking-[0.08em] text-primary leading-tight">
                {porSenha ? "ENTRAR COM SENHA" : "IDENTIFICAÇÃO"}
              </h2>
              <p className="text-muted-foreground text-xs mt-0.5">
                {porSenha ? "CPF ou e-mail + senha para entrar" : "CPF + data de nascimento para entrar"}
              </p>
            </div>
          </div>
        </div>

        <div className="login-card-body p-5 space-y-4">
          <div>
            <label className={LABEL_CLS}>{porSenha ? "CPF OU E-MAIL" : "CPF"}</label>
            <input
              type={porSenha ? "text" : "tel"} inputMode={porSenha ? "email" : "numeric"}
              placeholder={porSenha ? "CPF ou e-mail" : "000.000.000-00"} value={cpf}
              onChange={(e) => { setCpf(porSenha && /[A-Za-z@]/.test(e.target.value) ? e.target.value : formatCpf(e.target.value)); setError(""); }}
              className={INPUT_CLS}
            />
          </div>

          {porSenha ? (
            <div>
              <label className={LABEL_CLS}>SENHA</label>
              <input
                type="password" placeholder="sua senha" value={password}
                onChange={(e) => { setPassword(e.target.value); setError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") handlePasswordLogin(); }}
                className={INPUT_CLS}
              />
            </div>
          ) : (
            <div>
              <label className={LABEL_CLS}>DATA DE NASCIMENTO</label>
              <input
                type="tel" inputMode="numeric" placeholder="DD/MM/AAAA" value={birthDate}
                onChange={(e) => { setBirthDate(formatDateInput(e.target.value)); setError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") handleIdentify(); }}
                className={INPUT_CLS}
              />
            </div>
          )}

          <LoginError message={error} />

          <button
            onClick={porSenha ? handlePasswordLogin : handleIdentify}
            disabled={
              loading ||
              cpf.replace(/\D/g, "").length !== 11 ||
              (porSenha ? password.length === 0 : birthDate.replace(/\D/g, "").length !== 8)
            }
            className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-widest text-white"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <>ENTRAR <ChevronRight className="w-4 h-4" /></>}
          </button>

          {/* Alternar metodo de entrada */}
          <button
            onClick={() => switchMode(porSenha ? "nascimento" : "senha")}
            className="w-full text-center text-accent text-xs uppercase tracking-wider hover:text-primary"
          >
            {porSenha ? "Entrar com data de nascimento" : "Entrar com senha"}
          </button>
          {porSenha && (
            <button onClick={() => switchMode("recuperar")} data-testid="esqueci-senha"
              className="w-full text-center text-accent text-xs uppercase tracking-wider hover:text-primary">
              Esqueci minha senha
            </button>
          )}

          {modoTeste && (
            <div className="border-t border-dashed border-amber-400/60 pt-3">
              <span className="inline-block rounded bg-amber-100 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-amber-700 mb-2">Modo Teste</span>
              <button
                onClick={quickEnter}
                disabled={loading}
                className="w-full h-11 flex items-center justify-center gap-2 text-xs font-black uppercase tracking-widest border border-amber-500 text-amber-700 rounded-lg hover:bg-amber-50 disabled:opacity-40"
              >
                ENTRAR SEM CÓDIGO (1 clique)
              </button>
            </div>
          )}
        </div>
      </div>
    </LoginShell>
  );
}

// ---------------------------------------------------------------------------
// Hook genérico de fetch com token
// ---------------------------------------------------------------------------
function useApi<T>(client: ClientInfo, path: string, refreshKey: number = 0) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const chaveAnterior = useRef("");
  useEffect(() => {
    let alive = true;
    // Só o token mudou (renovação automática): atualiza em silêncio, sem piscar a tela.
    if (chaveAnterior.current !== `${path}|${refreshKey}`) { setLoading(true); setError(""); }
    chaveAnterior.current = `${path}|${refreshKey}`;
    fetch(`${API_BASE}/api/area-paciente/${path}`, {
      headers: { Authorization: `Bearer ${client.token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          if (res.status === 401) throw new Error("Sessão expirada. Entre novamente.");
          throw new Error("Erro ao carregar dados");
        }
        return res.json();
      })
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [client.token, path, refreshKey]);
  return { data, loading, error };
}

// ---------------------------------------------------------------------------
// Componentes base Paxter
// ---------------------------------------------------------------------------
function Loading() {
  return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="w-7 h-7 text-accent animate-spin" />
    </div>
  );
}
function ErrorBox({ msg }: { msg: string }) {
  return (
    <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
      <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
      <p className="text-red-600 text-sm">{msg}</p>
    </div>
  );
}
function Empty({ msg }: { msg: string }) {
  return (
    <div className="panel-3d-sub rounded-xl p-8 text-center">
      <p className="text-muted-foreground text-sm">{msg}</p>
    </div>
  );
}

// MetaField canônico — slot fixo, vazio = "—", nunca some
function MetaField({ label, value, quebrar = false }: { label: string; value: React.ReactNode; quebrar?: boolean }) {
  return (
    <div className="concave-3d rounded-lg px-3 py-2">
      <p className="text-accent text-[9px] font-black uppercase tracking-widest leading-none mb-1">{label}</p>
      <p className={`text-primary text-xs font-semibold ${quebrar ? "break-all" : "truncate"}`}>{value || "—"}</p>
    </div>
  );
}

// Separador de seção
function SecLabel({ label, count }: { label: string; count?: number }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <span className="text-primary text-[10px] font-black uppercase tracking-widest">{label}</span>
      {count !== undefined && (
        <span className="concave-3d text-[9px] font-black text-accent px-2 py-0.5 rounded">{count}</span>
      )}
      <div className="flex-1 h-px bg-border/60" />
    </div>
  );
}

// Badge de status
/** Barra segmentada — cada segmento = 1 sessão/atendimento */
function SegmentedBar({ completed, total, height = 14 }: { completed: number; total: number; height?: number }) {
  const n = Math.max(total, 1);
  return (
    <div className="flex gap-[3px]" style={{ height }}>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="paxter-bar-track flex-1" style={{ borderRadius: 4 }}>
          {i < completed && (
            <span className="paxter-bar-fill block h-full" style={{ width: "100%", borderRadius: 4 }} />
          )}
        </div>
      ))}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active:    "bg-cyan-100 text-cyan-700 border-cyan-200",
    completed: "bg-green-100 text-green-700 border-green-200",
    cancelled: "bg-slate-100 text-slate-500 border-slate-200",
    scheduled: "bg-primary/10 text-primary border-primary/20",
    confirmed: "bg-cyan-100 text-cyan-700 border-cyan-200",
    missed:    "bg-red-100 text-red-600 border-red-200",
    paid:      "bg-primary/8 text-primary border-primary/15",
    pending:   "bg-red-100 text-red-600 border-red-200",
  };
  const cls = map[status] ?? "bg-slate-100 text-slate-500 border-slate-200";
  return (
    <span className={`inline-block border text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded ${cls}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

// ---------------------------------------------------------------------------
// INÍCIO
// ---------------------------------------------------------------------------
type Resumo = {
  client: { name: string };
  protocolsCount: number;
  activeProtocolsCount: number;
  totalSessions: number;
  completedSessions: number;
  nextSession: { id: number; scheduledDate: string; scheduledTime: string; unit: string | null; status: string } | null;
};

function ValidarCodigo({ client }: { client: ClientInfo }) {
  const [codigo, setCodigo] = useState("");
  const [loading, setLoading] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; mensagem: string } | null>(null);

  const handleValidar = async () => {
    if (codigo.trim().length < 4) return;
    setLoading(true); setResultado(null);
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/validar-codigo`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${client.token}`,
        },
        body: JSON.stringify({ codigo: codigo.trim().toUpperCase() }),
      });
      const data = await res.json();
      setResultado({ ok: res.ok, mensagem: data.mensagem || data.error || "Erro desconhecido" });
    } catch {
      setResultado({ ok: false, mensagem: "Erro de conexão" });
    } finally { setLoading(false); }
  };

  return (
    <div className="panel-3d rounded-xl overflow-hidden">
      {/* TOP BAR */}
      <div className="login-card-topbar flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-accent" />
          <span className="text-primary text-xs font-black uppercase tracking-widest">VALIDAR PRESENÇA</span>
        </div>
        <span className="concave-3d text-[9px] font-black text-accent px-2 py-0.5 rounded uppercase tracking-wider">
          CÓDIGO DO DIA
        </span>
      </div>
      <div className="p-4 space-y-3">
        {resultado ? (
          <div className={`rounded-lg px-4 py-3 flex items-center gap-2 ${resultado.ok ? "bg-green-50 border border-green-200" : "bg-red-50 border border-red-200"}`}>
            {resultado.ok
              ? <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0" />
              : <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />}
            <p className={`text-sm font-semibold ${resultado.ok ? "text-green-700" : "text-red-600"}`}>{resultado.mensagem}</p>
          </div>
        ) : (
          <>
            <p className="text-accent text-xs">Digite o código enviado pelo WhatsApp ou sua senha permanente do protocolo.</p>
            <div className="flex gap-2">
              <input
                type="text" inputMode="text" placeholder="Ex: A7K3M2"
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.toUpperCase().slice(0, 12))}
                onKeyDown={(e) => { if (e.key === "Enter") handleValidar(); }}
                className="concave-3d flex-1 h-11 px-3 text-primary text-base font-mono tracking-widest placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg"
              />
              <button
                onClick={handleValidar}
                disabled={loading || codigo.trim().length < 4}
                className="btn-3d px-5 h-11 text-sm font-black uppercase tracking-wider disabled:opacity-40"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "OK"}
              </button>
            </div>
          </>
        )}
        {resultado && (
          <button onClick={() => { setCodigo(""); setResultado(null); }}
            className="text-accent text-xs underline">
            Tentar outro código
          </button>
        )}
      </div>
    </div>
  );
}

function ComunicacaoTab({ client, onGo }: { client: ClientInfo; onGo: (t: TabKey) => void }) {
  const { data, loading, error } = useApi<{ vinculado: boolean; botUsername: string; botLink: string; clinicaSlug?: string | null }>(client, "comunicacao");
  const [link, setLink] = useState<string | null>(null);
  const [erroLink, setErroLink] = useState("");
  const [gerando, setGerando] = useState(false);

  async function gerarLink() {
    setGerando(true); setErroLink("");
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/comunicacao/link`, {
        method: "POST", headers: { Authorization: `Bearer ${client.token}` },
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Não foi possível gerar o link.");
      setLink(j.url);
    } catch (e) { setErroLink((e as Error).message); }
    finally { setGerando(false); }
  }

  if (loading) return <p className="text-sm text-muted-foreground">Carregando...</p>;
  if (error || !data) return <p className="text-sm text-destructive">{error || "Erro ao carregar."}</p>;
  return (
    <ComunicacaoPaineis
      data={data} link={link} gerando={gerando} erroLink={erroLink} onGerar={gerarLink} token={client.token} onAbrirDocumentos={() => onGo("documentos")}
      guiaHref={`${import.meta.env.BASE_URL}guia-digital${data.clinicaSlug ? `?tenant=${encodeURIComponent(data.clinicaSlug)}` : ""}`} />
  );
}

function InicioTab({ client, onGo }: { client: ClientInfo; onGo: (t: TabKey) => void }) {
  const { data, loading, error } = useApi<Resumo>(client, "resumo");
  if (loading) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;

  const pct = data.totalSessions > 0 ? Math.round((data.completedSessions / data.totalSessions) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Saudação */}
      <div className="panel-3d rounded-xl overflow-hidden">
        <div className="login-card-topbar px-5 py-4">
          <p className="text-muted-foreground text-xs uppercase tracking-widest">BEM-VINDO(A)</p>
          <h2 className="text-primary font-black text-2xl mt-0.5">{firstName(tituloProprio(data.client.name))}</h2>
        </div>
        {/* Meta grid 2×2 */}
        <div className="grid grid-cols-2 gap-2 p-3">
          <MetaField label="PROTOCOLOS ATIVOS" value={data.activeProtocolsCount} />
          <MetaField label="ATENDIMENTOS REALIZADOS" value={`${data.completedSessions} / ${data.totalSessions}`} />
        </div>
        {/* Barra de progresso */}
        <div className="px-3 pb-3">
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-accent text-[9px] font-black uppercase tracking-widest">PROGRESSO DO TRATAMENTO</p>
            <p className="text-accent font-black text-sm">{pct}%</p>
          </div>
          <SegmentedBar completed={data.completedSessions} total={data.totalSessions} height={10} />
        </div>
      </div>

      {/* Próximo atendimento */}
      {data.nextSession ? (
        <div className="panel-3d rounded-xl overflow-hidden">
          {/* TOP BAR */}
          <div className="login-card-topbar flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-accent" />
              <span className="text-primary text-xs font-black uppercase tracking-widest">PRÓXIMO ATENDIMENTO</span>
            </div>
            <StatusBadge status={data.nextSession.status} />
          </div>
          <div className="p-4 grid grid-cols-2 gap-2">
            <MetaField label="DATA" value={brDate(data.nextSession.scheduledDate)} />
            <MetaField label="HORA" value={data.nextSession.scheduledTime} />
            <MetaField label="LOCAL" value={data.nextSession.unit} />
            <MetaField label="CÓDIGO DE ACESSO" value="Ver WhatsApp" />
          </div>
        </div>
      ) : (
        <div className="panel-3d-sub rounded-xl p-4 flex items-center gap-3">
          <Clock className="w-5 h-5 text-muted-foreground flex-shrink-0" />
          <p className="text-accent text-sm">Nenhum atendimento futuro agendado.</p>
        </div>
      )}

      {/* Validação de código */}
      <ValidarCodigo client={client} />

      {/* Atalhos */}
      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => onGo("protocolos")}
          className="btn-3d-soft flex items-center justify-center gap-2 h-12 text-xs font-black uppercase tracking-wider">
          <Syringe className="w-4 h-4" /> Protocolos
        </button>
        <button onClick={() => onGo("documentos")}
          className="btn-3d-soft flex items-center justify-center gap-2 h-12 text-xs font-black uppercase tracking-wider">
          <FileText className="w-4 h-4" /> Documentos
        </button>
      </div>
      {/* Acesso discreto: Meus Bolões (somente leitura) */}
      <button onClick={() => onGo("boloes")}
        className="w-full text-center text-accent text-[10px] font-black uppercase tracking-widest py-2 underline-offset-4 hover:underline">
        Meus Bolões
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PROTOCOLOS — Grade Imaginária aplicada
// ---------------------------------------------------------------------------
type ProtoItem = {
  id: number; substanceName: string; color: string; procedureType: string; dose: string;
  totalSessions: number; completedSessions: number; intervalDays: number; startDate: string;
  frequency: string; mainFunction: string | null;
};
type Proto = {
  id: number; title: string; status: string; startDate: string; endDate: string | null;
  unit: string | null; serviceType: string; totalSessions: number; completedSessions: number;
  totalValue: number; items: ProtoItem[];
};

function ProtocolCard({ p }: { p: Proto }) {
  const [expanded, setExpanded] = useState(p.status === "active");
  const pct = p.totalSessions > 0 ? Math.round((p.completedSessions / p.totalSessions) * 100) : 0;

  const stMap: Record<string, { text: string; cls: string }> = {
    active:    { text: "Ativo",     cls: "text-cyan-400" },
    completed: { text: "Concluído", cls: "text-green-400" },
    cancelled: { text: "Cancelado", cls: "text-slate-400" },
  };
  const st = stMap[p.status] ?? { text: p.status, cls: "text-primary" };

  return (
    <div className="panel-3d rounded-xl overflow-hidden">
      {/* TÍTULO */}
      <div className="login-card-topbar px-4 pt-4 pb-3">
        <h3 className="text-primary font-black text-base leading-snug">{toTitleCase(p.title)}</h3>
      </div>

      {/* GRADE UNIFORME 3×2 — todos concave, mesma altura */}
      <div className="grid grid-cols-2 gap-2 p-4 pb-3">
        <MetaField label="STATUS" value={<span className={`font-black text-xs ${st.cls}`}>{st.text}</span>} />
        <MetaField label="INÍCIO" value={brDate(p.startDate)} />
        <MetaField label="LOCAL" value={p.unit} />
        <MetaField label="TIPO" value={PROC_LABELS[p.serviceType] ?? p.serviceType} />
        <MetaField label="SESSÕES" value={`${p.completedSessions} / ${p.totalSessions}`} />
        <MetaField label="CONCLUSÃO" value={brDate(p.endDate)} />
      </div>

      {/* BARRA DE PROGRESSO */}
      <div className="px-4 pb-4">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-accent text-[9px] font-black uppercase tracking-widest">PROGRESSO</span>
          <span className="text-accent text-xs font-black">{pct}%</span>
        </div>
        <SegmentedBar completed={p.completedSessions} total={p.totalSessions} height={10} />
      </div>

      {/* Substâncias — colapsável */}
      <div className="border-t border-border/40">
        <button
          onClick={() => setExpanded((x) => !x)}
          className="w-full flex items-center justify-between px-4 py-2.5 text-accent hover:text-primary transition-colors"
        >
          <span className="text-[10px] font-black uppercase tracking-widest">
            {p.items.length} {p.items.length === 1 ? "substância" : "substâncias"}
          </span>
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {expanded && (
          <div className="concave-3d mx-4 mb-4 rounded-xl p-3 space-y-2">
            {p.items.map((it) => (
              <div key={it.id} className="panel-3d-sub rounded-lg p-3 border-l-4 flex flex-col gap-1.5"
                style={{ borderLeftColor: it.color }}>
                {/* Grade interna da substância */}
                <div className="flex items-start justify-between gap-2">
                  <p className="text-primary font-black text-sm leading-tight min-w-0 truncate">{it.substanceName}</p>
                  <span className="text-[9px] font-black uppercase tracking-wider text-accent shrink-0">
                    {PROC_LABELS[it.procedureType] ?? it.procedureType}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <div className="concave-3d rounded px-2 py-1">
                    <p className="text-[8px] font-black text-accent uppercase tracking-wider">DOSE</p>
                    <p className="text-primary text-xs font-semibold">{it.dose || "—"}</p>
                  </div>
                  <div className="concave-3d rounded px-2 py-1">
                    <p className="text-[8px] font-black text-accent uppercase tracking-wider">SESSÕES</p>
                    <p className="text-primary text-xs font-semibold">{it.completedSessions}/{it.totalSessions}</p>
                  </div>
                  <div className="concave-3d rounded px-2 py-1">
                    <p className="text-[8px] font-black text-accent uppercase tracking-wider">INTERVALO</p>
                    <p className="text-primary text-xs font-semibold">A cada {it.intervalDays}d</p>
                  </div>
                </div>
                {it.mainFunction && (
                  <p className="text-accent text-xs leading-snug">{it.mainFunction}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ProtocolosTab({ client }: { client: ClientInfo }) {
  const { data, loading, error } = useApi<Proto[]>(client, "protocolos");
  if (loading) return <Loading />;
  if (error) return <ErrorBox msg={error} />;
  if (!data || data.length === 0) return <Empty msg="Você ainda não possui protocolos." />;

  const ativos    = data.filter((p) => p.status === "active");
  const outros    = data.filter((p) => p.status !== "active");

  return (
    <div className="space-y-5">
      {ativos.length > 0 && (
        <div className="space-y-3">
          <SecLabel label="PROTOCOLOS ATIVOS" count={ativos.length} />
          {ativos.map((p) => <ProtocolCard key={p.id} p={p} />)}
        </div>
      )}
      {outros.length > 0 && (
        <div className="space-y-3">
          <SecLabel label="HISTÓRICO" count={outros.length} />
          {outros.map((p) => <ProtocolCard key={p.id} p={p} />)}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AGENDA
// ---------------------------------------------------------------------------
type SessSubstance = { substanceName: string; color: string; dose: string; status: string; availability: string };
type Sess = {
  id: number; scheduledDate: string; scheduledTime: string; status: string;
  unit: string | null; serviceType: string; weekNumber: number; substances: SessSubstance[];
  protocolTitle?: string | null;
};

const SESS_ACCENT: Record<string, string> = {
  completed: "border-green-400", confirmed: "border-cyan-400",
  scheduled: "border-primary", missed: "border-red-400", cancelled: "border-slate-300",
};

function AgendaTab({ client }: { client: ClientInfo }) {
  const [tick, setTick] = useState(0);
  const [reagendarAlvo, setReagendarAlvo] = useState<Sess | null>(null);
  const { data, loading, error } = useApi<Sess[]>(client, "sessoes", tick);

  const today = new Date().toISOString().slice(0, 10);
  const tmrw = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const upcoming = (data ?? []).filter((s) => s.scheduledDate >= today);
  const past     = (data ?? []).filter((s) => s.scheduledDate < today).reverse();

  const renderSession = (s: Sess) => (
    <div key={s.id} className={`panel-3d rounded-xl overflow-hidden border-l-4 ${SESS_ACCENT[s.status] ?? "border-border"}`}>
      {/* TOP BAR */}
      <div className="login-card-topbar flex items-center justify-between px-4 py-2.5">
        <span className="text-primary text-xs font-black">{brDate(s.scheduledDate)} · {s.scheduledTime}</span>
        <StatusBadge status={s.status} />
      </div>
      {s.protocolTitle && (
        <div className="px-4 pt-2 text-[10px] font-black uppercase tracking-wider text-slate-500">
          {s.protocolTitle}
        </div>
      )}
      {/* Meta grid */}
      <div className="grid grid-cols-2 gap-2 p-3">
        <MetaField label="LOCAL" value={s.unit} />
        <MetaField label="PROCEDIMENTO" value={PROC_LABELS[s.serviceType] ?? s.serviceType} />
      </div>
      {/* Substâncias */}
      {s.substances.length > 0 && (
        <div className="concave-3d mx-3 mb-3 rounded-xl p-2.5 flex flex-wrap gap-1.5">
          {s.substances.map((sub, i) => (
            <span key={i}
              className="inline-flex items-center gap-1 text-[11px] text-primary bg-white/60 px-2 py-1 rounded border-l-2"
              style={{ borderLeftColor: sub.color }}>
              {sub.status === "applied" && <CheckCircle className="w-3 h-3 text-green-500" />}
              {sub.substanceName}
              {sub.dose && <span className="text-muted-foreground">{sub.dose}</span>}
            </span>
          ))}
        </div>
      )}
      {/* Reagendar (Onda 2) — so para sessoes agendadas a partir de amanha */}
      {s.status === "scheduled" && s.scheduledDate >= tmrw && (
        <div className="px-3 pb-3">
          <button
            onClick={() => setReagendarAlvo(s)}
            className="w-full h-10 text-xs font-black uppercase tracking-widest text-primary rounded-lg border border-border hover:bg-muted"
          >
            REAGENDAR
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      <SelfScheduler client={client} onBooked={() => setTick((t) => t + 1)} />
      {reagendarAlvo && (
        <SelfScheduler
          client={client}
          reagendar={{ id: reagendarAlvo.id, scheduledDate: reagendarAlvo.scheduledDate }}
          onBooked={() => setTick((t) => t + 1)}
          onClose={() => setReagendarAlvo(null)}
        />
      )}

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox msg={error} />
      ) : (
        <>
          {upcoming.length > 0 && (
            <div className="space-y-3">
              <SecLabel label="PRÓXIMOS ATENDIMENTOS" count={upcoming.length} />
              {upcoming.map(renderSession)}
            </div>
          )}
          {upcoming.length === 0 && <Empty msg="Sem atendimentos futuros agendados." />}
          {past.length > 0 && (
            <div className="space-y-3">
              <SecLabel label="HISTÓRICO" count={past.length} />
              {past.map(renderSession)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// AUTOAGENDAMENTO DO PACIENTE (F4)
// ---------------------------------------------------------------------------
type AgendaRecurso = { id: number; name: string; kind: string; modality: string; color: string };
const MODALITY_PT: Record<string, string> = { domiciliar: "Domiciliar", local: "Na clínica", online: "Online" };

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function tomorrowISO(): string {
  return new Date(Date.now() + 864e5).toISOString().slice(0, 10);
}

function SelfScheduler({ client, onBooked, reagendar, onClose }: { client: ClientInfo; onBooked: () => void; reagendar?: { id: number; scheduledDate: string } | null; onClose?: () => void }) {
  const isReagendar = !!reagendar;
  const [open, setOpen] = useState(isReagendar);
  const [recursos, setRecursos] = useState<AgendaRecurso[]>([]);
  const [resourceId, setResourceId] = useState<number | null>(null);
  const [date, setDate] = useState<string>(isReagendar ? tomorrowISO() : todayISO());
  const [slots, setSlots] = useState<string[]>([]);
  const [time, setTime] = useState<string>("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [done, setDone] = useState<{ date: string; time: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch(`${API_BASE}/api/area-paciente/agenda-recursos`, {
      headers: { Authorization: `Bearer ${client.token}` },
    })
      .then((r) => r.json())
      .then((d: AgendaRecurso[]) => {
        setRecursos(d);
        if (d.length > 0) setResourceId((prev) => prev ?? d[0].id);
      })
      .catch(() => setError("Não foi possível carregar os locais de atendimento."));
  }, [open, client.token]);

  useEffect(() => {
    if (!open || !resourceId || !date) { setSlots([]); return; }
    setLoadingSlots(true); setError(""); setTime("");
    fetch(`${API_BASE}/api/area-paciente/agenda-slots?resourceId=${resourceId}&date=${date}`, {
      headers: { Authorization: `Bearer ${client.token}` },
    })
      .then((r) => r.json())
      .then((d: { slots: { time: string }[] }) => setSlots((d.slots ?? []).map((s) => s.time)))
      .catch(() => setError("Não foi possível carregar os horários."))
      .finally(() => setLoadingSlots(false));
  }, [open, resourceId, date, client.token, reloadKey]);

  const confirmar = useCallback(async () => {
    if (!resourceId || !date || !time) return;
    setSaving(true); setError(""); setWarning("");
    try {
      const res = await fetch(`${API_BASE}/api/area-paciente/${isReagendar ? "reagendar" : "agendar"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${client.token}` },
        body: JSON.stringify(isReagendar ? { sessionId: reagendar!.id, resourceId, date, time } : { resourceId, date, time }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || (isReagendar ? "Não foi possível remarcar." : "Não foi possível agendar."));
        setTime("");
        setReloadKey((k) => k + 1); // régua pode ter mudado (slot encheu/cadeia)
        return;
      }
      if (data.googleSyncWarning) setWarning(data.googleSyncWarning);
      setDone({ date, time });
      setTime("");
      onBooked();
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setSaving(false); }
  }, [resourceId, date, time, client.token, onBooked, isReagendar, reagendar]);

  if (done) {
    return (
      <div className="panel-3d rounded-xl p-6 flex flex-col items-center text-center space-y-3">
        <div className="w-14 h-14 bg-green-50 border-2 border-green-200 rounded-full flex items-center justify-center">
          <CheckCircle className="w-7 h-7 text-green-500" />
        </div>
        <h2 className="text-primary font-black text-base uppercase">{isReagendar ? "REMARCAÇÃO CONFIRMADA" : "AGENDAMENTO CONFIRMADO"}</h2>
        <p className="text-accent text-sm">{brDate(done.date)} às {done.time}. Até lá!</p>
        {warning && (
          <p className="text-amber-700 text-xs bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{warning}</p>
        )}
        <button
          onClick={() => { if (isReagendar) { onClose?.(); } else { setDone(null); setOpen(true); } }}
          className="btn-3d w-full h-11 text-sm font-black uppercase tracking-wider"
        >
          {isReagendar ? "FECHAR" : "AGENDAR OUTRO"}
        </button>
      </div>
    );
  }

  if (!open && !isReagendar) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="btn-3d w-full px-4 py-4 flex items-center gap-3 text-left"
      >
        <div className="w-11 h-11 bg-accent/15 rounded-lg flex items-center justify-center flex-shrink-0">
          <CalendarDays className="w-6 h-6 text-accent" />
        </div>
        <div className="min-w-0 flex-1">
          <span className="block text-sm font-black uppercase tracking-widest leading-tight">GERENCIAR AGENDA</span>
          <span className="block text-[11px] font-semibold tracking-wide opacity-80 leading-tight mt-0.5">Marcar ou remarcar seu atendimento</span>
        </div>
        <ChevronRight className="w-5 h-5 flex-shrink-0 opacity-80" />
      </button>
    );
  }

  return (
    <div className="panel-3d rounded-xl overflow-hidden">
      <div className="login-card-topbar px-5 py-4 flex items-center gap-3">
        <CalendarDays className="w-5 h-5 text-accent" />
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">{isReagendar ? "REMARCAR ATENDIMENTO" : "GERENCIAR AGENDA"}</h2>
      </div>
      <div className="p-5 space-y-4">
        {isReagendar && (
          <p className="text-accent text-xs bg-muted border border-border rounded-lg px-3 py-2">
            Atendimento atual: <strong>{brDate(reagendar!.scheduledDate)}</strong>. Escolha o novo local, data e horário.
          </p>
        )}
        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">LOCAL / TIPO</label>
          <select
            value={resourceId ?? ""}
            onChange={(e) => setResourceId(Number(e.target.value))}
            className="concave-3d w-full h-12 px-4 text-primary text-sm focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg appearance-none"
          >
            {recursos.map((r) => (
              <option key={r.id} value={r.id}>{r.name} · {MODALITY_PT[r.modality] ?? r.modality}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">DATA</label>
          <input
            type="date" min={isReagendar ? tomorrowISO() : todayISO()} value={date}
            onChange={(e) => setDate(e.target.value)}
            className="concave-3d w-full h-12 px-4 text-primary text-sm focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg"
          />
        </div>

        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">HORÁRIO DISPONÍVEL</label>
          {loadingSlots ? (
            <p className="text-muted-foreground text-sm py-2">Carregando horários…</p>
          ) : slots.length === 0 ? (
            <p className="text-muted-foreground text-sm py-2">Nenhum horário disponível neste dia. Tente outra data.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {slots.map((t) => (
                <button
                  key={t} type="button" onClick={() => setTime(t)}
                  className={`px-3 py-2 text-sm font-bold tabular-nums rounded-lg transition ${
                    time === t ? "bg-cyan-500 text-white ring-2 ring-cyan-300" : "concave-3d text-primary hover:text-primary"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <p className="text-red-500 text-xs font-semibold">{error}</p>}

        <div className="flex gap-2">
          <button
            onClick={() => { if (isReagendar) onClose?.(); else setOpen(false); }}
            className="flex-1 h-12 text-sm font-black uppercase tracking-wider text-accent rounded-lg border border-border"
          >
            CANCELAR
          </button>
          <button
            onClick={confirmar}
            disabled={saving || !time}
            className="btn-3d flex-1 h-12 text-sm font-black uppercase tracking-wider disabled:opacity-50"
          >
            {saving ? (isReagendar ? "REMARCANDO…" : "AGENDANDO…") : (isReagendar ? "REMARCAR" : "CONFIRMAR")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DOCUMENTOS — categorias colapsáveis + Financeiro + Exames
// ---------------------------------------------------------------------------
type RasDoc    = { id: number; serviceDate: string; unit: string; serviceType: string; professionalName: string };
type ProtoDoc  = { id: number; title: string; startDate: string; status: string };
type Documentos = { ras: RasDoc[]; protocols: ProtoDoc[] };
type Pay = { id: number; amount: number; method: string; status: string; dueDate: string | null; paidAt: string | null; description: string | null; installments: number | null; cardLabel: string | null };
type Financeiro = { totalPago: number; totalPendente: number; payments: Pay[] };
type Exam = { id: number; token: string; tipo: string; fileName: string; examCount: number; observacao: string | null; createdAt: string };

function CategorySection({ label, count, defaultOpen, children }: {
  label: string; count: number; defaultOpen?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen ?? true);
  return (
    <div className="panel-3d rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen((x) => !x)}
        className="login-card-topbar w-full flex items-center justify-between px-4 py-3"
      >
        <div className="flex items-center gap-2">
          <span className="text-primary text-xs font-black uppercase tracking-widest">{label}</span>
          <span className="concave-3d text-[9px] font-black text-accent px-2 py-0.5 rounded">{count}</span>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && <div className="p-3 space-y-2">{children}</div>}
    </div>
  );
}

function DocumentosTab({ client }: { client: ClientInfo }) {
  const docs = useApi<Documentos>(client, "documentos");
  const fin  = useApi<Financeiro>(client,  "financeiro");
  const exams = useApi<Exam[]>(client,     "exames");

  if (docs.loading || fin.loading || exams.loading) return <Loading />;
  if (docs.error) return <ErrorBox msg={docs.error} />;

  const d = docs.data;
  const f = fin.data;
  const e = exams.data ?? [];

  return (
    <div className="space-y-4">
      <PedidosMedicosCliente token={client.token} />
      <ExamesAvulsosCliente token={client.token} />
      {/* RAS */}
      {d && d.ras.length > 0 && (
        <CategorySection label="REGISTROS DE APLICAÇÃO (RASP)" count={d.ras.length} defaultOpen>
          {d.ras.map((r) => (
            <div key={r.id}
              className="flex items-center gap-3 panel-3d-sub rounded-lg p-3"
            >
              <FileText className="w-5 h-5 text-accent flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-primary font-semibold text-sm">RASP — {brDate(r.serviceDate)}</p>
                <p className="text-muted-foreground text-xs truncate">{r.professionalName} · {r.unit}</p>
                <p className="text-muted-foreground text-xs">Peça a segunda via à clínica.</p>
              </div>
            </div>
          ))}
        </CategorySection>
      )}

      {/* Protocolos PDF */}
      {d && d.protocols.length > 0 && (
        <CategorySection label="PROTOCOLOS COMPLETOS (PDF)" count={d.protocols.length} defaultOpen>
          {d.protocols.map((p) => (
            <div key={p.id}
              className="flex items-center gap-3 panel-3d-sub rounded-lg p-3"
            >
              <FileText className="w-5 h-5 text-accent flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-primary font-semibold text-sm truncate">{p.title}</p>
                <p className="text-muted-foreground text-xs">Documento completo · {brDate(p.startDate)}</p>
                <p className="text-muted-foreground text-xs">Peça a segunda via à clínica.</p>
              </div>
            </div>
          ))}
        </CategorySection>
      )}

      {/* Exames solicitados */}
      {e.length > 0 && (
        <CategorySection label="SOLICITAÇÕES DE EXAMES" count={e.length} defaultOpen={false}>
          {e.map((ex) => (
            <button key={ex.id} type="button"
              onClick={() => { abrirPdfExame(ex.token).catch((err: Error) => window.alert(err.message)); }}
              className="flex w-full text-left items-center gap-3 panel-3d-sub rounded-lg p-3 hover:bg-muted transition-colors"
            >
              <FlaskConical className="w-5 h-5 text-muted-foreground flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-primary font-semibold text-sm truncate">{ex.tipo}</p>
                <p className="text-muted-foreground text-xs">{ex.examCount} exame(s) · {brDate(ex.createdAt)}</p>
              </div>
              <Download className="w-4 h-4 text-muted-foreground flex-shrink-0" />
            </button>
          ))}
        </CategorySection>
      )}

      {/* Contratos — slot permanente */}
      <CategorySection label="CONTRATOS E PAGAMENTOS" count={f?.payments.length ?? 0} defaultOpen={false}>
        {f ? (
          <>
            {/* Resumo financeiro */}
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div className="concave-3d rounded-lg px-3 py-2">
                <p className="text-[9px] font-black text-accent uppercase tracking-widest">TOTAL PAGO</p>
                <p className="text-primary font-extrabold text-xl" style={{ fontFamily: "'EB Garamond', serif", fontVariantNumeric: "lining-nums tabular-nums", letterSpacing: "0.01em" }}>{brMoney(f.totalPago)}</p>
              </div>
              <div className="concave-3d rounded-lg px-3 py-2">
                <p className="text-[9px] font-black text-accent uppercase tracking-widest">PENDENTE</p>
                <p className="text-red-500 font-extrabold text-xl" style={{ fontFamily: "'EB Garamond', serif", fontVariantNumeric: "lining-nums tabular-nums", letterSpacing: "0.01em" }}>{brMoney(f.totalPendente)}</p>
              </div>
            </div>
            {f.payments.length === 0 && <p className="text-muted-foreground text-xs text-center py-2">Nenhum pagamento registrado.</p>}
            {f.payments.map((p) => (
              <div key={p.id} className="panel-3d-sub rounded-lg p-3 border-l-4 border-l-border/40">
                <div className="flex items-center justify-between gap-2">
                  <p
                    className="text-primary font-black text-lg"
                    style={{ fontFamily: "'EB Garamond', serif", fontVariantNumeric: "lining-nums tabular-nums", letterSpacing: "0.01em" }}
                  >
                    {brMoney(p.amount)}
                  </p>
                  {/* Badge largura fixa igual para todos os status — texto centralizado */}
                  <span
                    className={`inline-block border text-[9px] font-black uppercase tracking-wider py-0.5 rounded text-center flex-shrink-0 ${
                      p.status === "paid"
                        ? "bg-green-100 text-green-700 border-green-200"
                        : "bg-red-100 text-red-600 border-red-200"
                    }`}
                    style={{ width: 68, lineHeight: 1.6 }}
                  >
                    {STATUS_LABELS[p.status] ?? p.status}
                  </span>
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                  <span>{METHOD_LABELS[p.method] ?? p.method.toUpperCase()}</span>
                  {p.installments && p.installments > 1 && <span>{p.installments}x</span>}
                  {p.cardLabel && <span>{p.cardLabel}</span>}
                </div>
                {p.description && <p className="text-muted-foreground text-xs mt-1">{p.description}</p>}
                <p className="text-muted-foreground text-[11px] mt-1">
                  {p.status === "paid" ? `Pago em ${brDate(p.paidAt)}` : `Vence em ${brDate(p.dueDate)}`}
                </p>
              </div>
            ))}
          </>
        ) : fin.error ? (
          <p className="text-red-400 text-xs">{fin.error}</p>
        ) : (
          <p className="text-muted-foreground text-xs text-center py-2">—</p>
        )}
      </CategorySection>

      {(!d || (d.ras.length === 0 && d.protocols.length === 0)) && e.length === 0 && !f?.payments.length && (
        <Empty msg="Nenhum documento disponível ainda." />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PLANILHA COMPARATIVA — usa EXATAMENTE o mesmo payload { columns, analytes }
// da rota GET /api/exames-lab/evolucao/:clientId que alimenta o EvolucaoExamesPanel
// interno. Classificação por zone.color (5 faixas oficiais) — PADRÃO ÚNICO.
// ---------------------------------------------------------------------------

// Tipos espelhando EvolucaoExamesPanel (evita importar o painel admin aqui)
interface PZone { key: string; name: string; color: string; }
interface PCell {
  value: string | null;
  valueNum: number | null;
  unit: string | null;
  status: string | null;
  documentId: number;
  zone: PZone | null;
}
interface PAnalyte {
  key: string;
  name: string;
  unit: string | null;
  zones: { key: string; name: string; color: string }[] | null;
  cells: Record<string, PCell>;
}
interface PColumn {
  key: string;
  date: string | null;
  lab: string | null;
  confLevel: "ia" | "c1" | "c2" | null;
}
interface PEvolucaoData { columns: PColumn[]; analytes: PAnalyte[]; }

function fmtDatePlanilha(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : iso;
}

// Legenda dinâmica: recolhe as zonas únicas de todos os analitos carregados
function legendaZonas(analytes: PAnalyte[]): { name: string; color: string }[] {
  const seen = new Map<string, string>();
  for (const a of analytes) {
    if (!a.zones) continue;
    for (const z of a.zones) {
      if (!seen.has(z.name)) seen.set(z.name, z.color);
    }
  }
  return Array.from(seen.entries()).map(([name, color]) => ({ name, color }));
}

function PlanilhaComparativaPortal({ token }: { token: string }) {
  const [data, setData]         = useState<PEvolucaoData | null>(null);
  const [filtro, setFiltro]     = useState("");
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    // Identificação só pelo token do portal: o número do cliente não é enviado.
    fetch(`${API_BASE}/api/area-paciente/exames/evolucao`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: PEvolucaoData | null) => { if (ativo) setData(json); })
      .catch(() => {})
      .finally(() => { if (ativo) setCarregando(false); });
    return () => { ativo = false; };
  }, [token]);

  if (carregando) {
    return (
      <div className="py-10 text-center text-muted-foreground text-sm">
        <Clock className="mx-auto w-5 h-5 mb-2 animate-pulse" />
        Carregando planilha…
      </div>
    );
  }
  if (!data || !Array.isArray(data.analytes) || data.analytes.length === 0) {
    return (
      <div className="panel-3d rounded-xl p-8 text-center text-muted-foreground text-sm">
        Nenhum resultado está visível na evolução neste momento. Acompanhe o estado de cada envio na aba Upload Exames.
      </div>
    );
  }

  const { columns, analytes } = data;
  const temPreliminares = columns.some((col) => col.confLevel === "ia" || col.confLevel === "c1");

  const analitosFiltrados = filtro.trim()
    ? analytes.filter((a) => a.name.toLowerCase().includes(filtro.toLowerCase()))
    : analytes;

  const legenda = legendaZonas(analytes);

  return (
    <div className="panel-3d relative isolate z-0 rounded-xl overflow-hidden">
      {temPreliminares && (
        <div
          role="alert"
          aria-live="polite"
          className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-[11px] font-bold leading-relaxed text-amber-950"
        >
          PRELIMINAR — NÃO CONFERIDO PELO MÉDICO. IA significa extração automática; C1 significa primeira etapa de conferência.
          As faixas e cores nesses valores são indicativas até a conferência.
        </div>
      )}
      {/* Cabeçalho */}
      <div className="login-card-topbar px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FlaskConical className="w-4 h-4 text-accent" />
          <span className="text-primary font-black text-xs uppercase tracking-widest">
            Planilha Comparativa — {analitosFiltrados.length} analito{analitosFiltrados.length !== 1 ? "s" : ""}
          </span>
        </div>
        <input
          type="search"
          placeholder="Filtrar analito…"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          className="concave-3d text-xs px-3 py-1 w-44 focus:outline-none rounded-lg"
        />
      </div>

      {/* Tabela-pivô */}
      <div className="overflow-x-auto">
        <table className="min-w-full text-xs border-collapse">
          <thead>
            <tr className="bg-primary/90 text-white">
              <th className="text-left px-3 py-2 font-black uppercase tracking-wider sticky left-0 bg-primary/90 z-10 min-w-[180px]">
                Analito
              </th>
              {columns.map((col) => (
                <th key={col.key} className="text-center px-3 py-2 font-black whitespace-nowrap min-w-[80px]">
                  {fmtDatePlanilha(col.date)}
                  {(col.confLevel === "ia" || col.confLevel === "c1") && (
                    <div
                      className="mt-1 rounded bg-amber-200 px-1 py-0.5 text-[8px] font-black text-amber-950"
                      title="PRELIMINAR — NÃO CONFERIDO PELO MÉDICO"
                    >
                      PRELIMINAR · {col.confLevel === "ia" ? "IA" : "C1"}
                    </div>
                  )}
                  {col.lab && (
                    <div className="text-[9px] font-normal opacity-75 truncate max-w-[76px]">{col.lab}</div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {analitosFiltrados.map((analyte, i) => (
              <tr key={analyte.key} className={i % 2 === 0 ? "bg-white" : "bg-gray-50"}>
                {/* Coluna do nome — fixa à esquerda */}
                <td className="px-3 py-1.5 font-semibold text-primary sticky left-0 z-10 bg-inherit border-r border-border/30">
                  <div className="truncate max-w-[176px]" title={analyte.name}>{analyte.name}</div>
                  {analyte.unit && (
                    <div className="text-[10px] text-muted-foreground">{analyte.unit}</div>
                  )}
                </td>
                {/* Uma célula por coluna de data — coloring via zone.color (5 faixas) */}
                {columns.map((col) => {
                  const cell: PCell | undefined = analyte.cells[col.key];
                  if (!cell || cell.value == null) {
                    return (
                      <td key={col.key} className="px-3 py-1.5 text-center text-muted-foreground text-[11px]">
                        —
                      </td>
                    );
                  }
                  const cor = cell.zone?.color ?? null;
                  const faixaNome = cell.zone?.name ?? null;
                  return (
                    <td key={col.key} className="px-2 py-1.5 text-center">
                      {/* Célula com borda esquerda colorida na cor da faixa (padrão idêntico ao EvolucaoExamesPanel) */}
                      <span
                        className="inline-block px-2 py-0.5 rounded text-[11px] font-bold text-primary"
                        style={
                          cor
                            ? {
                                borderLeft: `3px solid ${cor}`,
                                background: `${cor}18`,
                              }
                            : { borderLeft: "3px solid #c8d3e0", background: "#f4f6fa" }
                        }
                        title={faixaNome ?? undefined}
                      >
                        {cell.value}
                        {cell.unit && ` ${cell.unit}`}
                      </span>
                      {faixaNome && (
                        <div className="text-[9px] text-muted-foreground mt-0.5 uppercase tracking-wide">
                          {faixaNome}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Legenda dinâmica — cores reais das 5 faixas configuradas */}
      {legenda.length > 0 && (
        <div className="flex flex-wrap gap-3 px-4 py-2 text-[10px] text-muted-foreground border-t border-border/30">
          <span className="font-black uppercase tracking-wider text-primary/60 self-center">FAIXAS DOS RESULTADOS CONFERIDOS:</span>
          {legenda.map((z) => (
            <span key={z.name} className="flex items-center gap-1">
              <span
                className="w-3 h-3 rounded inline-block border"
                style={{ background: `${z.color}30`, borderColor: z.color }}
              />
              {z.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// STATUS AO VIVO APÓS UPLOAD (polling do status do exame enviado)
// ---------------------------------------------------------------------------
function UploadStatusPoller({
  fileName,
  documentoId,
  processamento,
  token,
  onReset,
}: {
  fileName: string;
  documentoId: number | null;
  processamento?: "iniciado" | "nao_iniciado" | "nao_aplicavel";
  token: string;
  onReset: () => void;
}) {
  // Estado REAL vindo do servidor (nenhum progresso inventado, nenhum "tempo esgotado" prometido):
  // a leitura pode demorar e o exame pode aguardar conferência da equipe.
  const [envio, setEnvio] = useState<{
    etapa: string;
    situacao: string;
    finalizado: boolean;
    analitos: number;
    inconsistenciaIdentidade?: PortalIdentityIssue | null;
  } | null>(null);
  const [semConexao, setSemConexao] = useState(false);

  useEffect(() => {
    if (documentoId === null) return;
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function consultar() {
      try {
        const r = await fetch(`${API_BASE}/api/area-paciente/exames/envios`, { headers: { Authorization: `Bearer ${token}` } });
        if (!r.ok) throw new Error(String(r.status));
        const lista = (await r.json()) as Array<{
          id: number;
          etapa: string;
          situacao: string;
          finalizado: boolean;
          analitos: number;
          inconsistenciaIdentidade?: PortalIdentityIssue | null;
        }>;
        const meu = lista.find((i) => i.id === documentoId) ?? null;
        if (!ativo) return;
        setSemConexao(false);
        setEnvio(meu);
        if (meu?.finalizado) return;
      } catch {
        if (!ativo) return;
        setSemConexao(true);
      }
      timer = setTimeout(() => { void consultar(); }, 5000);
    }
    void consultar();
    return () => { ativo = false; if (timer) clearTimeout(timer); };
  }, [documentoId, token]);

  const concluido = envio?.etapa === "concluido";
  const naoIncorporado = envio?.etapa === "identidade" && envio.finalizado;
  const comErro = envio?.etapa === "erro";
  const emAndamento = documentoId !== null && !envio?.finalizado;

  const titulo = documentoId === null ? "ARQUIVO RECEBIDO"
    : concluido ? "EXAME CONCLUÍDO"
    : naoIncorporado ? "EXAME NÃO INCORPORADO"
    : comErro ? "NÃO FOI POSSÍVEL LER"
    : "EXAME RECEBIDO";
  const texto = documentoId === null
    ? processamento === "nao_iniciado"
      ? "O arquivo foi guardado no seu cadastro, mas a leitura automática não foi iniciada. A equipe fará a conferência."
      : "O arquivo foi guardado no seu cadastro e será conferido pela equipe."
    : semConexao && !envio ? "Não foi possível consultar a situação agora. O exame continua sendo processado; tentando novamente."
    : comErro ? "Não foi possível ler este arquivo. Ele continua guardado no seu cadastro. Envie uma versão mais nítida em PDF ou fale com a clínica."
    : envio ? `Situação: ${envio.situacao}.${concluido ? ` ${envio.analitos} resultado${envio.analitos !== 1 ? "s" : ""} na aba EVOLUÇÃO.` : ""}`
    : "Consultando a situação do exame…";

  return (
    <div className="panel-3d rounded-xl p-8 flex flex-col items-center text-center space-y-4" role="status" aria-live="polite">
      <div className={`w-16 h-16 rounded-full flex items-center justify-center border-2 ${
        concluido ? "bg-green-50 border-green-200" : "bg-blue-50 border-blue-200"
      }`}>
        {concluido
          ? <CheckCircle className="w-8 h-8 text-green-500" />
          : <Clock className={`w-8 h-8 text-blue-400 ${emAndamento ? "animate-pulse" : ""}`} />}
      </div>

      <h2 className="text-primary font-black text-lg uppercase">{titulo}</h2>
      <p className="text-accent text-sm">{texto}</p>

      {envio?.inconsistenciaIdentidade && (
        <IdentidadeDivergentePanel
          issue={envio.inconsistenciaIdentidade}
          testId="upload-identity-issue"
          onEnviarOutro={onReset}
        />
      )}

      <div className="concave-3d rounded-lg px-4 py-3 w-full text-left">
        <p className="text-muted-foreground text-xs uppercase font-black tracking-wider mb-1">ARQUIVO</p>
        <p className="text-primary text-sm font-mono truncate">{fileName}</p>
      </div>

      {!envio?.inconsistenciaIdentidade && (
        <button onClick={onReset} className="btn-3d-soft w-full h-12 text-sm font-black uppercase tracking-wider">
          ENVIAR OUTRO ARQUIVO
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ENVIAR DOCUMENTO
// ---------------------------------------------------------------------------
// Tipos de arquivo que são exames clínicos — exigem campo "Data do Exame"
const TYPES_NEED_DATE = ["exame_sangue", "ultrassom", "tomografia", "ressonancia", "densitometria", "laudo", "outro"];

function EnviarTabForm({ client }: { client: ClientInfo }) {
  const [perfil, setPerfil]           = useState<"medico" | "odontologico">("medico");
  const [fileType, setFileType]       = useState("");
  const [bodyRegion, setBodyRegion]   = useState("");
  const [description, setDescription] = useState("");
  const [examDate, setExamDate]       = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading]     = useState(false);
  const [error, setError]             = useState("");
  const [done, setDone]               = useState<{ fileName: string; exameDocumentoId?: number | null; processamento?: "iniciado" | "nao_iniciado" | "nao_aplicavel" } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showBodyRegion = TYPES_WITH_BODY.includes(fileType);
  const needsDate      = TYPES_NEED_DATE.includes(fileType);

  const handleUpload = useCallback(async () => {
    if (!selectedFile || !fileType) return;
    setUploading(true); setError("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("token", client.token);
      formData.append("fileType", fileType);
      if (bodyRegion) formData.append("bodyRegion", bodyRegion);
      if (description) formData.append("description", description);
      if (examDate) formData.append("examDate", examDate);
      const res = await fetch(`${API_BASE}/api/client-portal/upload`, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Erro ao enviar"); return; }
      setDone(data);
    } catch { setError("Erro de conexão. Tente novamente."); }
    finally { setUploading(false); }
  }, [selectedFile, fileType, bodyRegion, description, examDate, client.token]);

  const reset = () => {
    setFileType(""); setBodyRegion(""); setDescription(""); setExamDate(""); setSelectedFile(null); setDone(null); setError("");
  };

  if (done) {
    return (
      <div id="formulario-upload-exame">
        <UploadStatusPoller
          fileName={done.fileName}
          documentoId={done.exameDocumentoId ?? null}
          processamento={done.processamento}
          token={client.token}
          onReset={reset}
        />
      </div>
    );
  }

  return (
    <div id="formulario-upload-exame" className="panel-3d rounded-xl overflow-hidden">
      {/* TOP BAR */}
      <div className="login-card-topbar px-5 py-4 flex items-center gap-3">
        <FileUp className="w-5 h-5 text-accent" />
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">UPLOAD DE EXAMES</h2>
      </div>
      <div className="p-5 space-y-4">
        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">PERFIL DO EXAME</label>
          <div className="grid grid-cols-2 gap-3">
            {([["medico", "EXAMES MÉDICOS"], ["odontologico", "EXAMES ODONTOLÓGICOS"]] as const).map(([v, r]) => (
              <button key={v} type="button" onClick={() => { setPerfil(v); setError(""); }} aria-pressed={perfil === v}
                className={`${perfil === v ? "btn-3d" : "btn-3d-soft"} h-12 text-xs font-black uppercase tracking-wider`}>{r}</button>
            ))}
          </div>
        </div>

        {perfil === "odontologico" && <UploadOdontologico token={client.token} clienteNome={client.name} />}

        {perfil === "medico" && <>
        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">TIPO DO ARQUIVO</label>
          <select
            value={fileType}
            onChange={(e) => { setFileType(e.target.value); setBodyRegion(""); setError(""); }}
            className="concave-3d w-full h-12 px-4 text-primary text-sm focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg appearance-none"
          >
            <option value="" disabled>Selecione o tipo...</option>
            {FILE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>

        {needsDate && (
          <div>
            <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">
              DATA DO EXAME <span className="text-accent">(DD/MM/AAAA)</span>
            </label>
            <input
              type="tel"
              inputMode="numeric"
              placeholder="Ex: 26/06/2026"
              value={examDate}
              onChange={(e) => setExamDate(formatDateInput(e.target.value))}
              className="concave-3d w-full h-12 px-4 text-primary text-lg font-mono placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg"
            />
            <p className="text-muted-foreground text-[10px] mt-1">
              Se o sistema encontrar uma data diferente no arquivo, usará a data extraída.
            </p>
          </div>
        )}

        {showBodyRegion && (
          <div>
            <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">REGIÃO DO CORPO <span className="text-muted-foreground">(OPCIONAL)</span></label>
            <select
              value={bodyRegion}
              onChange={(e) => setBodyRegion(e.target.value)}
              className="concave-3d w-full h-12 px-4 text-primary text-sm focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg appearance-none"
            >
              <option value="">Selecione a região...</option>
              {BODY_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
        )}

        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">DESCRIÇÃO <span className="text-muted-foreground">(OPCIONAL)</span></label>
          <input
            type="text" placeholder="Ex: hemograma completo, raio-x do joelho..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="concave-3d w-full h-12 px-4 text-primary text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#c2a05a] rounded-lg"
          />
        </div>

        <div>
          <label className="block text-primary text-xs font-black uppercase tracking-widest mb-1.5">ARQUIVO</label>
          <input
            ref={fileInputRef} type="file"
            accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.doc,.docx"
            onChange={(e) => { setSelectedFile(e.target.files?.[0] || null); setError(""); }}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="concave-3d w-full h-24 rounded-xl flex flex-col items-center justify-center gap-2 border-2 border-dashed border-border hover:border-accent transition-colors"
          >
            {selectedFile ? (
              <>
                <CheckCircle className="w-6 h-6 text-green-500" />
                <span className="text-primary text-sm font-semibold truncate max-w-[90%]">{selectedFile.name}</span>
                <span className="text-muted-foreground text-xs">{(selectedFile.size / 1024 / 1024).toFixed(1)} MB — toque para trocar</span>
              </>
            ) : (
              <>
                <Upload className="w-6 h-6 text-muted-foreground" />
                <span className="text-accent text-sm">Toque para selecionar arquivo</span>
              </>
            )}
          </button>
        </div>

        {error && <ErrorBox msg={error} />}

        <button
          onClick={handleUpload}
          disabled={uploading || !selectedFile || !fileType}
          className="btn-3d w-full h-12 flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {uploading ? <><Loader2 className="w-5 h-5 animate-spin" /> ENVIANDO...</> : <><Upload className="w-5 h-5" /> ENVIAR ARQUIVO</>}
        </button>
        </>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// TERCEIRO PAINEL: ENVIOS RECENTES (SPEC 3, adendo de 16/11/2026)
// Mesma gramática do ProtocolCard do paciente: panel-3d + topbar + grade MetaField + "PROGRESSO" + SegmentedBar.
// Etapas e percentual vêm do servidor, uma etapa só é "concluída" com evidência gravada (nada inferido aqui).
// Atualização PERIÓDICA (consulta a cada 4 s ao servidor), não é transmissão em tempo real.
// ---------------------------------------------------------------------------
type EtapaEnvioUi = { chave: string; rotulo: string; estado: "pendente" | "executando" | "concluido" | "falhou"; em: string | null; metodo: string | null };
type EnvioItem = {
  id: number; arquivo: string; nomeOriginal?: string; nomeRenomeado?: string | null; enviadoEm: string; etapa: string; situacao: string; finalizado: boolean; analitos: number;
  percentual: number; etapas: EtapaEnvioUi[]; etapaAvancada: { rotulo: string; estado: "pendente" };
  /** Contagem REAL gravada/derivada pelos serviços existentes (null = sem leitura confiável, ex.: quarentena). */
  resultados: ResumoResultadosUi | null;
  inconsistenciaIdentidade: PortalIdentityIssue | null;
};
type PortalIdentityIssue = {
  nome: { valor: string | null; status: "igual" | "variante" | "parcial" | "diferente" | "ausente" | "invalido" | "nao_avaliado" };
  cpf: { valor: string | null; status: "igual" | "variante" | "parcial" | "diferente" | "ausente" | "invalido" | "nao_avaliado" };
  dataNascimento: { valor: string | null; status: "igual" | "variante" | "parcial" | "diferente" | "ausente" | "invalido" | "nao_avaliado" };
};
type ResumoResultadosUi = {
  total: number; elegiveis: number; convertidos: number; cincoZonas: number; simples: number; divergentes: number;
  semClassificacao: number; faixaIncompleta: number; faltaSexo: number; pendentes: number;
  excluidos: { naoMapeados: number; semUnidadeHomologada: number; semValorNumerico: number };
  leituras: { leituras: string[]; reconciliacao: "nao_aplicavel" | "concluida" | "com_conflitos" | "indisponivel"; analitosRetiradosPorConflito: number };
};
const ESTADO_ETAPA_TXT: Record<EtapaEnvioUi["estado"], { t: string; cls: string }> = {
  pendente: { t: "Pendente", cls: "text-muted-foreground" },
  executando: { t: "Executando", cls: "text-cyan-500" },
  concluido: { t: "Concluído", cls: "text-green-500" },
  falhou: { t: "Falhou", cls: "text-red-600" },
};
function fmtEm(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// Textos para o cliente, por etapa. O estado vem do servidor (registro real); aqui só se escolhe a frase.
const FRASES_ETAPA: Record<string, { titulo: string; explica: string; agora: string }> = {
  arquivo_recebido:    { titulo: "Exame recebido",            explica: "Seu exame chegou com segurança e já está guardado no seu cadastro.", agora: "Seu exame chegou com segurança e já está guardado no seu cadastro." },
  leitura_preliminar:  { titulo: "Leitura do documento",      explica: "O documento é lido com atenção, página por página.", agora: "Estamos lendo o seu documento com atenção, página por página." },
  dados_extraidos:     { titulo: "Resultados identificados",  explica: "Cada resultado é separado e organizado com a sua unidade de medida.", agora: "Estamos separando cada resultado e organizando-o com a sua unidade de medida." },
  identidade_validada: { titulo: "Identidade confirmada",     explica: "Conferimos que o exame é seu: nome, CPF e data de nascimento.", agora: "Estamos confirmando que este exame pertence a você: nome, CPF e data de nascimento." },
  revisao_c1:          { titulo: "Conferência dos dados",     explica: "Nossa equipe confere cada valor lido com o documento original.", agora: "Nossa equipe está conferindo cada valor com o documento original." },
  revisao_c2:          { titulo: "Classificação e análise clínica", explica: "O motor clínico do sistema distribui cada resultado na sua faixa de referência da medicina de alta precisão, e o médico analisa o que já está catalogado, para explicar a você com clareza.", agora: "O motor clínico está distribuindo os seus resultados nas faixas de referência da medicina de alta precisão, e o médico fará a análise do que já está catalogado." },
};
const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** Frase exata sobre a classificação, só com o que foi contado; nunca afirma "todos" sem prova. */
function fraseClassificacao(r: ResumoResultadosUi | null): string {
  if (!r) return "A contagem dos resultados não está disponível para este envio.";
  if (r.total === 0) return "Nenhum resultado foi registrado neste envio.";
  const exc = r.excluidos.naoMapeados + r.excluidos.semUnidadeHomologada + r.excluidos.semValorNumerico;
  if (r.elegiveis === 0) return `Nenhum dos ${r.total} resultados pôde entrar na classificação ainda; ${exc === 1 ? "ele aguarda" : "eles aguardam"} a curadoria da equipe.`;
  const partes = [`${r.cincoZonas} de ${pl(r.elegiveis, "resultado elegível foi classificado", "resultados elegíveis foram classificados")} nas faixas de referência`];
  partes.push(r.pendentes === 0 ? "sem pendências" : `${pl(r.pendentes, "pendente", "pendentes")} de revisão ou curadoria`);
  let t = `${partes.join("; ")}.`;
  if (exc > 0) t += ` ${pl(exc, "resultado ficou", "resultados ficaram")} fora da classificação até a curadoria (sem cadastro no catálogo, sem unidade homologada ou sem valor numérico).`;
  return t;
}
function legendaEnvio(e: EnvioItem): string {
  if (e.percentual === 100) {
    const base = "Verificações concluídas: o seu exame foi recebido e conferido com o seu nome.";
    const fim = " Tudo fica à disposição de você e do seu médico, que analisará o que já está catalogado na consulta. Trabalho realizado pela nossa equipe técnica e pelo Cérebro Clínico do sistema.";
    return base + " " + fraseClassificacao(e.resultados) + fim;
  }
  const falha = e.etapas.find((x) => x.estado === "falhou");
  if (falha) return "Não conseguimos concluir esta etapa. Seu arquivo continua guardado; nossa equipe pode ajudar.";
  const atual = e.etapas.find((x) => x.estado !== "concluido");
  return atual ? (FRASES_ETAPA[atual.chave]?.agora ?? atual.rotulo) : "";
}

function BlocoResultados({ id, r }: { id: number; r: ResumoResultadosUi }) {
  const linhas: Array<[string, string]> = [
    ["Resultados lidos", String(r.total)],
    ["Elegíveis para classificação", String(r.elegiveis)],
    ["Unidades convertidas", String(r.convertidos)],
    ["Classificados nas 5 faixas", `${r.cincoZonas} de ${r.elegiveis}`],
  ];
  if (r.simples > 0) linhas.push(["Só abaixo/dentro/acima do laudo", String(r.simples)]);
  if (r.pendentes > 0) linhas.push(["Aguardam revisão ou curadoria", String(r.pendentes)]);
  const exc = r.excluidos;
  if (exc.naoMapeados > 0) linhas.push(["Fora: sem cadastro no catálogo", String(exc.naoMapeados)]);
  if (exc.semUnidadeHomologada > 0) linhas.push(["Fora: unidade não homologada", String(exc.semUnidadeHomologada)]);
  if (exc.semValorNumerico > 0) linhas.push(["Fora: sem valor numérico", String(exc.semValorNumerico)]);
  if (r.faltaSexo > 0) linhas.push(["Falta o sexo no cadastro", String(r.faltaSexo)]);
  const l = r.leituras;
  const rec = l.reconciliacao === "concluida" ? "reconciliadas sem conflito" : l.reconciliacao === "com_conflitos" ? `reconciliadas; ${pl(l.analitosRetiradosPorConflito, "item retirado por divergência", "itens retirados por divergência")}` : l.reconciliacao === "nao_aplicavel" ? "leitura única" : "sem registro";
  return (
    <div className="px-4 pb-3" data-testid={`resultados-${id}`}>
      <p className="text-accent text-[9px] font-black uppercase tracking-widest mb-1.5">RESULTADOS DO EXAME</p>
      <div className="concave-3d rounded-xl p-3 space-y-1">
        {linhas.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-2">
            <span className="text-muted-foreground text-[10px] leading-snug">{k}</span>
            <span className="text-primary text-xs font-black shrink-0">{v}</span>
          </div>
        ))}
        {l.leituras.length > 0 && <p className="text-muted-foreground text-[10px] pt-1">Leituras de IA registradas: {l.leituras.length} ({rec}).</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// JORNADA DO EXAME (SPEC 3, adendo 16/11/2026): frases para o cliente por situação REAL.
// Só lê o que o servidor já registrou (etapas, etapa, finalizado); nunca promete prazo de conferência.
// ---------------------------------------------------------------------------
type TomJornada = "andamento" | "espera" | "ok" | "atencao";
type SituacaoJornada = { tom: TomJornada; selo: string; titulo: string; agora: string; proximo: string; voce: string };

function situacaoJornada(e: EnvioItem): SituacaoJornada {
  const etapas = e.etapas ?? [];
  const feita = (k: string) => etapas.find((x) => x.chave === k)?.estado === "concluido";
  if (e.etapa === "erro") {
    return { tom: "atencao", selo: "PRECISA DE UMA AÇÃO", titulo: "Não conseguimos ler este arquivo",
      agora: "O arquivo está guardado com segurança no seu cadastro, mas a leitura não foi possível.",
      proximo: "Nada avança até recebermos uma versão legível.",
      voce: "Envie novamente em PDF mais nítido, ou fale com a clínica." };
  }
  if (e.etapa === "identidade" && e.finalizado) {
    return { tom: "atencao", selo: "NÃO INCORPORADO", titulo: "Este exame não foi incorporado ao seu histórico",
      agora: "Não foi possível confirmar que o documento pertence a você (nome, CPF e data de nascimento).",
      proximo: "Por segurança, ele não entra na sua evolução.",
      voce: "Fale com a clínica para conferir o documento. Seu arquivo continua guardado." };
  }
  if (e.percentual === 100) {
    return { tom: "ok", selo: "CONCLUÍDO", titulo: "Seu exame está na sua evolução",
      agora: "Todas as verificações foram concluídas e os resultados já estão na planilha da evolução.",
      proximo: "Seu médico analisa o que já está catalogado na consulta.",
      voce: "Nada a fazer. Você pode comparar este exame com os anteriores na aba Evolução." };
  }
  if (e.etapa === "identidade") {
    return { tom: "espera", selo: "CONFERÊNCIA DE IDENTIDADE", titulo: "Estamos confirmando que o exame é seu",
      agora: "Nossa equipe compara nome, CPF e data de nascimento do documento com o seu cadastro.",
      proximo: "Depois disso, os resultados seguem para conferência valor a valor.",
      voce: "Nada a fazer agora. Cuidamos disso para proteger o seu histórico." };
  }
  if (feita("revisao_c1")) {
    return { tom: "espera", selo: "ANÁLISE CLÍNICA", titulo: "Seu exame aguarda a análise clínica do médico",
      agora: "Os valores já foram conferidos com o documento original pela nossa equipe.",
      proximo: "Quando o médico concluir, os resultados entram na sua evolução automaticamente.",
      voce: "Nada a fazer. Esta tela se atualiza sozinha." };
  }
  if (feita("dados_extraidos")) {
    return { tom: "espera", selo: "CONFERÊNCIA DA EQUIPE", titulo: "Seu exame foi lido e aguarda a conferência da equipe",
      agora: "Os resultados foram identificados no documento. Nossa equipe confere cada valor com o original.",
      proximo: "Em seguida o médico faz a análise clínica, e então a evolução é liberada.",
      voce: "Nada a fazer. A evolução aparece aqui assim que a conferência terminar." };
  }
  return { tom: "andamento", selo: "LENDO O DOCUMENTO", titulo: "Estamos lendo o seu exame",
    agora: "O documento é lido página por página e cada resultado é separado com a sua unidade de medida.",
    proximo: "Em seguida, a equipe confere os valores com o documento original.",
    voce: "Nada a fazer. A leitura costuma levar cerca de dois minutos." };
}

const COR_TOM: Record<TomJornada, string> = { andamento: "text-cyan-600", espera: "text-amber-600", ok: "text-green-600", atencao: "text-red-600" };
const LED_TOM: Record<TomJornada, string> = { andamento: "", espera: "paxter-led-amber", ok: "paxter-led-green", atencao: "paxter-led-red" };

const ROTULO_CURTO: Record<string, string> = {
  arquivo_recebido: "Recebido", leitura_preliminar: "Leitura", dados_extraidos: "Resultados",
  identidade_validada: "Identidade", revisao_c1: "Conferência", revisao_c2: "Análise",
};

/** Régua de 6 marcos: concluído = navy com ✓; etapa atual = ouro com luz; pendente = côncavo; falha = vermelho. */
function JornadaRegua({ e }: { e: EnvioItem }) {
  const etapas = e.etapas ?? [];
  const idxAtual = etapas.findIndex((x) => x.estado !== "concluido");
  return (
    <ol className="flex items-start" aria-label="Etapas do exame" data-testid={`jornada-regua-${e.id}`}>
      {etapas.map((x, i) => {
        const feito = x.estado === "concluido";
        const falhou = x.estado === "falhou";
        const atual = i === idxAtual && !falhou;
        return (
          <li key={x.chave} className="flex-1 min-w-0 flex flex-col items-center relative" aria-current={atual ? "step" : undefined}>
            {i > 0 && (
              <span aria-hidden className="absolute top-[13px] right-1/2 w-full h-[3px] -z-0"
                style={{ background: feito || (etapas[i - 1]?.estado === "concluido" && atual) ? "#16284a" : "rgba(22,40,74,0.15)" }} />
            )}
            <span
              className={`relative z-10 flex items-center justify-center w-[28px] h-[28px] rounded-[6px] text-[11px] font-black ${
                falhou ? "bg-red-600 text-white" : feito ? "bg-primary text-white bevel-3d" : atual ? "panel-3d text-primary" : "concave-3d text-muted-foreground"
              }`}
              style={atual ? { boxShadow: "0 0 0 2px #c9a24b" } : undefined}
            >
              {falhou ? "!" : feito ? <CheckCircle className="w-4 h-4" /> : atual ? <span className="paxter-led paxter-led-amber paxter-led-breathe" aria-hidden /> : i + 1}
            </span>
            <span className={`mt-1.5 text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-center leading-tight px-0.5 ${
              falhou ? "text-red-600" : atual ? "text-primary" : feito ? "text-primary/80" : "text-muted-foreground"
            }`}>{ROTULO_CURTO[x.chave] ?? x.rotulo}</span>
          </li>
        );
      })}
    </ol>
  );
}

function JornadaDoExame({ e }: { e: EnvioItem }) {
  const s = situacaoJornada(e);
  return (
    <div className="px-4 pb-3 space-y-3" data-testid={`jornada-${e.id}`}>
      <JornadaRegua e={e} />
      <div className="concave-3d rounded-xl p-3 space-y-2" role="status" aria-live="polite">
        <div className="flex items-center gap-2">
          <span className={`paxter-led ${LED_TOM[s.tom]} ${s.tom === "ok" ? "" : "paxter-led-breathe"}`} aria-hidden />
          <span className={`text-[9px] font-black uppercase tracking-widest ${COR_TOM[s.tom]}`} data-testid={`jornada-selo-${e.id}`}>{s.selo}</span>
        </div>
        <p className="text-primary text-sm font-black leading-snug">{s.titulo}</p>
        <p className="text-primary/90 text-[11px] leading-snug">{s.agora}</p>
        <div className="grid gap-2 pt-1 sm:grid-cols-2">
          <div>
            <p className="text-accent text-[9px] font-black uppercase tracking-widest leading-none mb-1">PRÓXIMO PASSO</p>
            <p className="text-muted-foreground text-[11px] leading-snug">{s.proximo}</p>
          </div>
          <div>
            <p className="text-accent text-[9px] font-black uppercase tracking-widest leading-none mb-1">O QUE VOCÊ PRECISA FAZER</p>
            <p className={`text-[11px] leading-snug ${s.tom === "atencao" ? "text-red-600 font-semibold" : "text-muted-foreground"}`}>{s.voce}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

const IDENTITY_STATUS: Record<PortalIdentityIssue["nome"]["status"], { label: string; color: string }> = {
  igual: { label: "Compatível", color: "text-green-600" },
  variante: { label: "Variação identificada", color: "text-green-600" },
  parcial: { label: "Correspondência parcial", color: "text-amber-600" },
  diferente: { label: "Diferente do cadastro", color: "text-red-600" },
  ausente: { label: "Dado ausente", color: "text-amber-600" },
  invalido: { label: "Formato inválido", color: "text-red-600" },
  nao_avaliado: { label: "Aguardando conferência", color: "text-muted-foreground" },
};

function IdentidadeDivergentePanel({
  issue,
  testId,
  onEnviarOutro,
}: {
  issue: PortalIdentityIssue;
  testId: string;
  onEnviarOutro: () => void;
}) {
  const campos = [
    ["Nome no documento", issue.nome],
    ["CPF no documento", issue.cpf],
    ["Data de nascimento no documento", issue.dataNascimento],
  ] as const;
  const grave = campos.some(([, campo]) => campo.status === "diferente" || campo.status === "invalido");

  return (
    <section
      className={`panel-3d-sub mx-4 mb-4 rounded-xl p-4 space-y-3 border ${
        grave ? "border-red-300/70" : "border-amber-300/70"
      }`}
      role="alert"
      data-testid={testId}
    >
      <div>
        <p className={`text-[10px] font-black uppercase tracking-widest ${grave ? "text-red-600" : "text-amber-700"}`}>
          {grave ? "DIVERGÊNCIA DE IDENTIDADE" : "IDENTIDADE AGUARDANDO CONFERÊNCIA"}
        </p>
        <p className="text-primary text-sm font-black mt-1">
          Não foi possível confirmar automaticamente que este documento pertence a este cadastro.
        </p>
        <p className="text-muted-foreground text-[11px] leading-snug mt-1">
          Os dados abaixo foram lidos automaticamente e podem conter erros. Por segurança, o documento não foi incluído na evolução.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {campos.map(([label, campo]) => (
          <div key={label} className="concave-3d rounded-lg p-3 min-w-0">
            <p className="text-muted-foreground text-[9px] font-black uppercase tracking-wider">{label}</p>
            <p className="text-primary text-sm font-semibold break-words mt-1" data-testid={`identidade-valor-${label}`}>
              {campo.valor ?? "Não identificado no documento"}
            </p>
            <p className={`text-[10px] font-black mt-1 ${IDENTITY_STATUS[campo.status].color}`}>
              {IDENTITY_STATUS[campo.status].label}
            </p>
          </div>
        ))}
      </div>

      <p className="text-muted-foreground text-[10px] leading-snug">
        O arquivo continua guardado e aguarda a conferência da equipe. Se este exame é de outra pessoa, envie o documento correto; se o cadastro estiver errado, fale com a clínica.
      </p>
      <button
        type="button"
        onClick={onEnviarOutro}
        className="btn-3d-soft w-full min-h-11 px-3 text-xs font-black uppercase tracking-wider"
      >
        ENVIAR O EXAME CORRETO
      </button>
    </section>
  );
}

function EnvioCard({ e, onEnviarOutro }: { e: EnvioItem; onEnviarOutro: () => void }) {
  const [aberto, setAberto] = useState(e.percentual !== 100);
  // Cartão inteiro recolhível (sanfona): nasce aberto; a pessoa minimiza os que já conferiu.
  const [cartaoAberto, setCartaoAberto] = useState(true);
  const pronto = e.percentual === 100;
  const etapasEnvio = e.etapas ?? [];
  const falhou = etapasEnvio.some((x) => x.estado === "falhou") || e.etapa === "erro" || (e.etapa === "identidade" && e.finalizado);
  const concluidas = etapasEnvio.filter((x) => x.estado === "concluido").length;
  const estadoTxt = e.etapa === "erro" ? "Falha na leitura" : e.etapa === "identidade" && e.finalizado ? "Não incorporado" : pronto ? (e.resultados && e.resultados.pendentes > 0 ? "Verificado, com pendências" : "Validado") : e.situacao;
  return (
    <div className="panel-3d rounded-xl overflow-hidden group" tabIndex={0} data-testid={`envio-${e.id}`}>
      <button
        type="button"
        onClick={() => setCartaoAberto((x) => !x)}
        aria-expanded={cartaoAberto}
        aria-label={cartaoAberto ? "Recolher este envio" : "Abrir este envio"}
        data-testid={`alternar-envio-${e.id}`}
        className="login-card-topbar flex w-full items-center gap-3 px-4 pt-4 pb-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-primary font-black text-sm leading-snug break-words">{e.nomeOriginal ?? e.arquivo}</span>
          {!cartaoAberto && (
            <span className="mt-0.5 block text-[10px] font-black uppercase tracking-wider">
              <span className={falhou ? "text-red-600" : pronto ? "text-green-600" : "text-cyan-600"}>{estadoTxt}</span>
              <span className="text-muted-foreground"> · {fmtEm(e.enviadoEm)} · {e.percentual}%</span>
            </span>
          )}
        </span>
        <span className="concave-3d flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-accent" aria-hidden>
          {cartaoAberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>
      {cartaoAberto && (<>
      <div className="px-4 pt-3 space-y-2" data-testid={`nomes-envio-${e.id}`}>
        <MetaField label="NOME ORIGINAL DO ARQUIVO" quebrar value={e.nomeOriginal ?? e.arquivo} />
        <MetaField
          label="RENOMEADO PARA"
          quebrar
          value={e.nomeRenomeado ?? <span className="font-normal text-muted-foreground">Sem renomeação até agora</span>}
        />
      </div>
      <div className="grid grid-cols-2 gap-2 p-4 pb-3">
        <MetaField label="ENVIADO EM" value={fmtEm(e.enviadoEm)} />
        <MetaField label="SITUAÇÃO" value={<span className={`font-black text-xs ${falhou ? "text-red-600" : pronto ? "text-green-500" : "text-cyan-500"}`}>{estadoTxt}</span>} />
      </div>
      <JornadaDoExame e={e} />
      {e.inconsistenciaIdentidade && (
        <IdentidadeDivergentePanel
          issue={e.inconsistenciaIdentidade}
          testId={`identity-issue-${e.id}`}
          onEnviarOutro={onEnviarOutro}
        />
      )}
      <div className="px-4 pb-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-accent text-[9px] font-black uppercase tracking-widest">PROGRESSO</span>
          <span className={`text-xs font-black ${falhou ? "text-red-600" : "text-accent"}`}>{e.percentual}%</span>
        </div>
        <SegmentedBar completed={concluidas} total={e.etapas.length} height={10} />
        <p className={`text-[11px] leading-snug mt-2 ${falhou ? "text-red-600" : "text-primary"}`} data-testid={`legenda-${e.id}`} aria-live="polite">{legendaEnvio(e)}</p>
      </div>
      {e.resultados && e.resultados.total > 0 && <BlocoResultados id={e.id} r={e.resultados} />}
      <div className="border-t border-border/40">
        <button onClick={() => setAberto((x) => !x)} aria-expanded={aberto}
          className="w-full flex items-center justify-between px-4 py-2.5 text-accent hover:text-primary transition-colors">
          <span className="text-[10px] font-black uppercase tracking-widest">{concluidas} de {e.etapas.length} etapas</span>
          {aberto ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
        {aberto && (
          <div className="concave-3d mx-4 mb-4 rounded-xl p-3 space-y-2">
            {e.etapas.map((x) => (
              <div key={x.chave} className="flex items-start justify-between gap-2" data-testid={`etapa-${e.id}-${x.chave}`}>
                <div className="min-w-0">
                  <p className="text-primary text-xs font-black leading-tight">{FRASES_ETAPA[x.chave]?.titulo ?? x.rotulo}</p>
                  {FRASES_ETAPA[x.chave] && <p className="text-muted-foreground text-[10px] leading-snug">{FRASES_ETAPA[x.chave].explica}</p>}
                  {x.metodo && <p className="text-muted-foreground text-[10px] leading-snug">{x.metodo}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-[10px] font-black uppercase tracking-wider ${ESTADO_ETAPA_TXT[x.estado].cls}`}>{ESTADO_ETAPA_TXT[x.estado].t}</p>
                  {x.em && <p className="text-muted-foreground text-[9px]">{fmtEm(x.em)}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
        {falhou && e.etapa === "erro" && (
          <p className="text-red-600 text-[10px] px-4 pb-3" role="alert">Não foi possível ler este arquivo. Ele continua guardado no seu cadastro. Envie uma versão mais nítida em PDF ou fale com a clínica.</p>
        )}
      </div>
      </>)}
    </div>
  );
}

function EnviosRecentesPanel({ token, onEnviarOutro }: { token: string; onEnviarOutro: () => void }) {
  const [lista, setLista] = useState<EnvioItem[] | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let ativo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function consultar() {
      try {
        const r = await fetch(`${API_BASE}/api/area-paciente/exames/envios`, { headers: { Authorization: `Bearer ${token}` } });
        if (!r.ok) throw new Error(String(r.status));
        const dados = (await r.json()) as EnvioItem[];
        if (!ativo) return;
        setLista(Array.isArray(dados) ? dados.map((d) => ({ ...d, etapas: d.etapas ?? [] })) : []); setFalhou(false);
      } catch { if (ativo) setFalhou(true); }
      if (ativo) timer = setTimeout(() => { void consultar(); }, 4000);
    }
    void consultar();
    return () => { ativo = false; if (timer) clearTimeout(timer); };
  }, [token]);

  return (
    <div className="space-y-3" data-testid="painel-envios-recentes">
      <div className="flex items-center justify-between">
        <SecLabel label="ENVIOS RECENTES" count={lista?.length ?? 0} />
      </div>
      <p className="text-muted-foreground text-[10px]">Atualização automática a cada 4 segundos, a partir do estado registrado no servidor.</p>
      {lista === null && !falhou && <Loading />}
      {falhou && <ErrorBox msg="Não foi possível atualizar agora. Tentando novamente." />}
      {lista !== null && lista.length === 0 && <Empty msg="Nenhum arquivo enviado ainda." />}
      {(lista ?? []).map((e) => <EnvioCard key={e.id} e={e} onEnviarOutro={onEnviarOutro} />)}
    </div>
  );
}

function EnviarTab({ client }: { client: ClientInfo }) {
  const irParaFormulario = () => {
    document.getElementById("formulario-upload-exame")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="space-y-4">
      <EnviarTabForm client={client} />
      <EnviosRecentesPanel token={client.token} onEnviarOutro={irParaFormulario} />
    </div>
  );
}
