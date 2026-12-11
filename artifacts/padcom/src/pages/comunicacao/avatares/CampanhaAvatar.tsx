/**
 * CampanhaAvatar.tsx — Painel de Campanha em Massa de Avatares.
 *
 * Permite selecionar múltiplos clientes, escrever um script e disparar
 * para todos via campanha persistida no banco (retomada após restart).
 * Mostra barra de progresso em tempo real por polling no GET de campanha.
 * Inclui seção de Histórico de Campanhas com rastreio original → reenvio.
 */
import { useState, useEffect, useRef } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { tituloProprio } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { ToggleWell } from "@/pages/comunicacao/_shared";
import {
  Users, Search, Send, Loader2, CheckCircle2, XCircle,
  Mic, Video, BarChart3, RefreshCw, User, X, RotateCcw, Gauge,
  History, ChevronDown, ChevronUp, Link2,
} from "lucide-react";

interface Avatar { id: number; nomeExibido: string; status: string; nivel?: string; }
interface Cliente { id: number; name: string; phone: string | null; }

interface CampanhaProgresso {
  id:          string;
  canal:       string;
  total:       number;
  enviados:    number;
  erros:       number;
  pendentes:   number;
  status:      string;
  criadoAt:    string;
  concluidoAt: string | null;
  lote_por_tick?: number;
}

const ROTULO_VELOCIDADE: Record<number, string> = {
  5: "Lenta 5/min", 10: "Normal 10/min", 25: "Rápida 25/min",
};

interface CampanhaHistorico {
  id:            string;
  canal:         string;
  total:         number;
  enviados:      number;
  erros:         number;
  pendentes:     number;
  status:        string;
  campanhaPaiId: string | null;
  criadoAt:      string;
  concluidoAt:   string | null;
}

type FiltroHistorico = "todos" | "voz" | "video" | "com_erros" | "em_andamento";

const FILTROS_HISTORICO: { value: FiltroHistorico; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "voz", label: "Voz" },
  { value: "video", label: "Vídeo" },
  { value: "com_erros", label: "Com erros" },
  { value: "em_andamento", label: "Em andamento" },
];

interface Props {
  avatares: Avatar[];
  apiBase:  string;
}

export function CampanhaAvatar({ avatares, apiBase }: Props) {
  const queryClient = useQueryClient();
  const [avatarId,    setAvatarId]    = useState<number | null>(null);
  const [canal,       setCanal]       = useState<"VOICE" | "VIDEO">("VOICE");
  const [velocidade,  setVelocidade]  = useState<"lenta" | "normal" | "rapida">("normal");
  const [texto,       setTexto]       = useState("");
  const [busca,       setBusca]       = useState("");
  const [resultsBusca, setResultsBusca] = useState<Cliente[]>([]);
  const [selecionados, setSelecionados] = useState<Cliente[]>([]);
  const [enviando,        setEnviando]        = useState(false);
  const [campaignId,      setCampaignId]      = useState<string | null>(null);
  const [erro,            setErro]            = useState<string | null>(null);
  const [erroReenvio,     setErroReenvio]     = useState<string | null>(null);
  const [reenviando,      setReenviando]      = useState(false);
  const [historicoAberto, setHistoricoAberto] = useState(false);
  const [filtroHistorico, setFiltroHistorico] = useState<FiltroHistorico>("todos");
  const [configErro, setConfigErro] = useState<string | null>(null);
  const [configSalva, setConfigSalva] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    data: configAlerta,
    isLoading: carregandoConfig,
    isError: erroCarregarConfig,
    refetch: recarregarConfig,
  } = useQuery<{ alertaSucesso: boolean }>({
    queryKey: ["campanha-alerta-sucesso-config"],
    queryFn: async () => {
      const response = await fetch(`${apiBase}/api/avatares/campanhas/configuracao`, {
        credentials: "include",
        headers: collabAuthHeaders(),
      });
      const payload = await response.json();
      if (!response.ok || typeof payload.alertaSucesso !== "boolean") {
        throw new Error(payload.error ?? "Não foi possível carregar a configuração.");
      }
      return payload;
    },
    retry: false,
  });

  const salvarConfigAlerta = useMutation({
    mutationFn: async (alertaSucesso: boolean) => {
      const response = await fetch(`${apiBase}/api/avatares/campanhas/configuracao`, {
        method: "PUT",
        credentials: "include",
        headers: collabAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ alertaSucesso }),
      });
      const payload = await response.json();
      if (!response.ok || typeof payload.alertaSucesso !== "boolean") {
        throw new Error(payload.error ?? "Não foi possível salvar a configuração.");
      }
      return payload as { alertaSucesso: boolean };
    },
    onSuccess: (payload) => {
      queryClient.setQueryData(["campanha-alerta-sucesso-config"], payload);
      setConfigErro(null);
      setConfigSalva(true);
    },
    onError: (error: Error) => {
      setConfigErro(error.message);
      setConfigSalva(false);
    },
  });

  // Busca de clientes com debounce
  useEffect(() => {
    if (busca.length < 2) { setResultsBusca([]); return; }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      try {
        const r = await fetch(
          `${apiBase}/api/clients?search=${encodeURIComponent(busca)}&limit=20`,
          { credentials: "include", headers: collabAuthHeaders() },
        );
        const d = await r.json();
        setResultsBusca(Array.isArray(d) ? d : (d.clients ?? d.data ?? []));
      } catch { setResultsBusca([]); }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [busca]);

  function adicionarCliente(c: Cliente) {
    if (!selecionados.find(s => s.id === c.id)) {
      setSelecionados(prev => [...prev, c]);
    }
    setBusca(""); setResultsBusca([]);
  }

  function removerCliente(id: number) {
    setSelecionados(prev => prev.filter(c => c.id !== id));
  }

  // Histórico de campanhas (recarrega quando abre o painel ou após novo disparo)
  const { data: historicoDados, refetch: refetchHistorico } = useQuery<{
    campanhas: CampanhaHistorico[];
    total: number;
  }>({
    queryKey:  ["campanhas-historico", filtroHistorico],
    queryFn:   () => {
      const params = new URLSearchParams({ limite: "20" });
      if (filtroHistorico === "voz") params.set("canal", "VOICE");
      if (filtroHistorico === "video") params.set("canal", "VIDEO");
      if (filtroHistorico === "com_erros") params.set("status", "com_erros");
      if (filtroHistorico === "em_andamento") params.set("status", "em_andamento");
      return fetch(`${apiBase}/api/avatares/campanhas?${params}`, {
        credentials: "include",
        headers: collabAuthHeaders(),
      })
        .then(r => r.json());
    },
    enabled:   historicoAberto,
    staleTime: 30_000,
  });

  // Polling do progresso (a cada 5s quando campanha ativa)
  const { data: progresso, refetch: refetchProgresso } = useQuery<CampanhaProgresso>({
    queryKey:       ["campanha-progresso", campaignId],
    queryFn:        () =>
      fetch(`${apiBase}/api/avatares/campanha/${campaignId}`, {
        credentials: "include",
        headers: collabAuthHeaders(),
      })
        .then(r => r.json()),
    enabled:        !!campaignId,
    refetchInterval: (query) => {
      // Para de fazer polling quando a campanha termina
      // react-query v5: refetchInterval recebe o Query object (não os dados diretamente)
      const progresso = (query as any)?.state?.data as { status?: string } | undefined;
      if (!progresso) return 5_000;
      return progresso.status === "concluida" ? false : 5_000;
    },
    staleTime: 0,
  });

  async function dispararCampanha() {
    if (!avatarId || selecionados.length === 0 || !texto.trim()) return;
    setEnviando(true);
    setErro(null);
    setCampaignId(null);
    try {
      const r = await fetch(`${apiBase}/api/avatares/campanha`, {
        method:      "POST",
        credentials: "include",
        headers:     collabAuthHeaders({ "Content-Type": "application/json" }),
        body:        JSON.stringify({
          avatarId,
          canal,
          texto,
          velocidade,
          clienteIds: selecionados.map(c => c.id),
        }),
      });
      const d = await r.json();
      if (!r.ok) { setErro(d.error ?? "Erro ao criar campanha"); return; }
      setCampaignId(d.campaignId);
      // Limpa seleção após disparo
      setSelecionados([]);
      setTexto("");
      // Atualiza histórico se estiver aberto
      void refetchHistorico();
    } catch (e: any) {
      setErro(e?.message ?? "Erro de rede");
    } finally {
      setEnviando(false);
    }
  }

  async function reenviarFalhos(srcCampaignId: string) {
    if (progresso?.status !== "concluida" || reenviando) return;
    setReenviando(true);
    setErro(null);
    setErroReenvio(null);
    try {
      const r = await fetch(`${apiBase}/api/avatares/campanha/${srcCampaignId}/reenviar-erros`, {
        method:      "POST",
        credentials: "include",
        headers:     collabAuthHeaders(),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErroReenvio(d.error ?? "Erro ao reenviar falhas"); return; }
      // Aponta o painel de progresso para a nova campanha
      setCampaignId(d.campaignId);
    } catch (e: any) {
      setErroReenvio(e?.message ?? "Erro de rede");
    } finally {
      setReenviando(false);
    }
  }

  const podeCriar = !!avatarId && selecionados.length > 0 && texto.trim().length > 0 && !enviando;

  // Percentual de conclusão
  const pct = progresso && progresso.total > 0
    ? Math.round(((progresso.enviados + progresso.erros) / progresso.total) * 100)
    : 0;

  return (
    <div className="panel-3d-sub rounded-xl p-5 space-y-5">
      <section className="panel-3d p-4 space-y-3" aria-labelledby="campanha-alerta-config-title">
        <h2 id="campanha-alerta-config-title" className="bevel-3d inline-flex px-3 py-1.5 text-xs font-semibold uppercase tracking-wide">
          Configurações de campanha
        </h2>
        {erroCarregarConfig ? (
          <div className="concave-3d flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
            <p role="alert" className="text-xs text-red-600 dark:text-red-300">
              Não foi possível carregar a configuração do alerta.
            </p>
            <button
              type="button"
              data-testid="button-retry-campaign-alert-config"
              className="btn-3d-soft min-h-10 px-3 text-xs"
              onClick={() => {
                setConfigErro(null);
                void recarregarConfig();
              }}
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <ToggleWell
            label="Alerta Slack ao concluir campanha com sucesso"
            hint={carregandoConfig
              ? "Carregando configuração…"
              : "Envia uma mensagem ao Slack quando todos os envios da campanha têm sucesso."}
          >
            <Switch
              data-testid="switch-campaign-success-slack-alert"
              aria-label="Alerta Slack ao concluir campanha com sucesso"
              checked={configAlerta?.alertaSucesso ?? false}
              disabled={carregandoConfig || salvarConfigAlerta.isPending || !configAlerta}
              onCheckedChange={(checked) => {
                setConfigSalva(false);
                setConfigErro(null);
                salvarConfigAlerta.mutate(checked);
              }}
            />
          </ToggleWell>
        )}
        {salvarConfigAlerta.isPending && (
          <p role="status" data-testid="status-campaign-alert-saving" className="text-xs text-muted-foreground">
            Salvando configuração…
          </p>
        )}
        {configSalva && (
          <p role="status" data-testid="status-campaign-alert-saved" className="text-xs text-emerald-700 dark:text-emerald-300">
            Configuração salva.
          </p>
        )}
        {configErro && (
          <p role="alert" data-testid="status-campaign-alert-error" className="text-xs text-red-600 dark:text-red-300">
            {configErro}
          </p>
        )}
      </section>

      <h3 className="text-sm font-semibold text-gold uppercase tracking-widest flex items-center gap-2">
        <Users className="w-4 h-4" />
        Campanha em Massa
      </h3>

      <p className="text-xs text-white/40 leading-relaxed">
        Selecione múltiplos clientes, escreva o script e dispare para todos de uma vez.
        Os envios são persistidos no banco — o worker retoma automaticamente mesmo após restart do servidor.
      </p>

      {/* 1. Selecionar Avatar */}
      <div>
        <label className="block text-xs text-sky-300/70 mb-2">1. Avatar</label>
        <div className="grid grid-cols-1 gap-2">
          {avatares.filter(a => a.status === "ativo").map(a => (
            <button
              key={a.id}
              onClick={() => setAvatarId(a.id)}
              className={`text-left px-3 py-2 rounded-lg border transition-all text-sm ${
                avatarId === a.id
                  ? "border-gold/60 bg-gold/10 text-gold"
                  : "border-white/10 text-white/70 hover:border-white/30"
              }`}
            >
              <span className="font-medium">{a.nomeExibido}</span>
              <span className="ml-2 text-xs opacity-60">{a.nivel ?? "texto"}</span>
            </button>
          ))}
          {avatares.filter(a => a.status === "ativo").length === 0 && (
            <p className="text-xs text-white/40">Nenhum avatar ativo.</p>
          )}
        </div>
      </div>

      {/* 2. Canal */}
      <div>
        <label className="block text-xs text-sky-300/70 mb-2">2. Canal</label>
        <div className="flex gap-2">
          {(["VOICE", "VIDEO"] as const).map(c => {
            const Icon = c === "VOICE" ? Mic : Video;
            return (
              <button
                key={c}
                onClick={() => setCanal(c)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all ${
                  canal === c
                    ? "border-gold/60 bg-gold/10 text-gold"
                    : "border-white/10 text-white/50 hover:border-white/20"
                }`}
              >
                <Icon className="w-3 h-3" />
                {c === "VOICE" ? "Voz (áudio)" : "Vídeo (HeyGen)"}
              </button>
            );
          })}
        </div>
        {canal === "VIDEO" && (
          <p className="text-xs text-amber-300/60 mt-1">
            Vídeo é assíncrono — o worker HeyGen entrega o link quando pronto (≈2–5 min por cliente).
          </p>
        )}
      </div>

      {/* 3. Selecionar Clientes */}
      <div>
        <label className="block text-xs text-sky-300/70 mb-2">
          3. Clientes ({selecionados.length} selecionado{selecionados.length !== 1 ? "s" : ""})
        </label>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-white/30" />
          <input
            type="text"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            placeholder="Buscar cliente por nome..."
            className="w-full bg-white/5 border border-white/10 rounded-lg pl-8 pr-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-gold/40"
          />
        </div>
        {resultsBusca.length > 0 && (
          <ul className="mt-1 border border-white/10 rounded-lg bg-[#0a1628] divide-y divide-white/5 max-h-40 overflow-y-auto">
            {resultsBusca
              .filter(c => !selecionados.find(s => s.id === c.id))
              .map(c => (
                <li key={c.id}>
                  <button
                    onClick={() => adicionarCliente(c)}
                    className="w-full text-left px-3 py-2 text-sm text-white/80 hover:bg-white/5"
                  >
                    <User className="inline w-3 h-3 mr-1.5 opacity-50" />
                    {tituloProprio(c.name)}
                    {c.phone && (
                      <span className="ml-2 text-xs text-white/40">
                        {c.phone.replace(/\d(?=\d{4})/g, "*")}
                      </span>
                    )}
                  </button>
                </li>
              ))}
          </ul>
        )}

        {/* Lista de selecionados */}
        {selecionados.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
            {selecionados.map(c => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs
                           bg-sky-900/40 border border-sky-700/40 text-sky-300"
              >
                {c.name.split(" ").slice(0, 2).join(" ")}
                <button onClick={() => removerCliente(c.id)} className="ml-0.5 hover:text-red-300">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 4. Texto / Script */}
      <div>
        <label className="block text-xs text-sky-300/70 mb-2">4. Texto / Script</label>
        <textarea
          value={texto}
          onChange={e => setTexto(e.target.value)}
          rows={4}
          maxLength={3000}
          placeholder="Digite o texto que o avatar vai falar para todos os clientes..."
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white
                     placeholder-white/30 focus:outline-none focus:border-gold/40 resize-none"
        />
        <p className="text-right text-xs text-white/30 mt-0.5">{texto.length}/3000</p>
      </div>

      {/* 5. Velocidade da campanha */}
      <div>
        <label className="block text-xs text-sky-300/70 mb-2 flex items-center gap-1.5">
          <Gauge className="w-3.5 h-3.5" />
          5. Velocidade da campanha
        </label>
        <div className="flex gap-2">
          {([
            { value: "lenta",  label: "Lenta",  desc: "5/min",  hint: "Menor pressão na API" },
            { value: "normal", label: "Normal", desc: "10/min", hint: "Padrão recomendado"   },
            { value: "rapida", label: "Rápida", desc: "25/min", hint: "Campanhas urgentes"   },
          ] as const).map(v => (
            <button
              key={v.value}
              onClick={() => setVelocidade(v.value)}
              className={`flex-1 flex flex-col items-center py-2 px-1 rounded-lg border text-xs transition-all ${
                velocidade === v.value
                  ? "border-gold/60 bg-gold/10 text-gold"
                  : "border-white/10 text-white/50 hover:border-white/20"
              }`}
            >
              <span className="font-semibold">{v.label}</span>
              <span className={`text-[10px] mt-0.5 ${velocidade === v.value ? "text-gold/70" : "text-white/30"}`}>
                {v.desc}
              </span>
              <span className={`text-[9px] mt-0.5 ${velocidade === v.value ? "text-gold/50" : "text-white/20"}`}>
                {v.hint}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Erro */}
      {erro && (
        <div className="flex items-start gap-2 p-3 rounded-lg text-xs bg-red-500/10 border border-red-500/20 text-red-300">
          <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
          {erro}
        </div>
      )}

      {/* Botão Disparar */}
      <button
        onClick={dispararCampanha}
        disabled={!podeCriar}
        className="bevel-3d w-full py-2.5 text-sm font-semibold text-gold flex items-center
                   justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {enviando
          ? <><Loader2 className="w-4 h-4 animate-spin" /> Criando campanha…</>
          : <><Send className="w-4 h-4" /> Disparar para {selecionados.length} cliente{selecionados.length !== 1 ? "s" : ""}</>
        }
      </button>

      {/* ── Painel de Progresso da Campanha ───────────────────────────────── */}
      {campaignId && (
        <div className="panel-3d rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-white/60 font-medium">
              <BarChart3 className="w-4 h-4 text-sky-400" />
              Progresso da Campanha
              <span className="text-white/30 font-mono">{campaignId}</span>
              {progresso?.lote_por_tick != null && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] border border-gold/40 text-gold/80">
                  {ROTULO_VELOCIDADE[progresso.lote_por_tick] ?? `${progresso.lote_por_tick}/min`}
                </span>
              )}
            </div>
            <button
              onClick={() => refetchProgresso()}
              className="text-white/30 hover:text-white/60 transition-colors"
              title="Atualizar"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {!progresso ? (
            <div className="flex items-center gap-2 text-xs text-white/40">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Carregando progresso…
            </div>
          ) : (
            <>
              {/* Barra de progresso */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-white/50">
                  <span>{progresso.enviados + progresso.erros} de {progresso.total} processados</span>
                  <span>{pct}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ${
                      progresso.status === "concluida"
                        ? (progresso.erros === 0 ? "bg-emerald-500" : "bg-amber-500")
                        : "bg-sky-500"
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              {/* Contadores */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: "Enviados",  valor: progresso.enviados,  cor: "text-emerald-400" },
                  { label: "Erros",     valor: progresso.erros,     cor: "text-red-400"     },
                  { label: "Pendentes", valor: progresso.pendentes,  cor: "text-sky-400"    },
                ].map(s => (
                  <div key={s.label} className="bevel-3d p-2 rounded text-center">
                    <div className={`text-lg font-bold leading-tight ${s.cor}`}>{s.valor}</div>
                    <div className="text-white/40 text-xs">{s.label}</div>
                  </div>
                ))}
              </div>

              {/* Status final */}
              {progresso.status === "concluida" && (
                <div className="space-y-2">
                  <div className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg ${
                    progresso.erros === 0
                      ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
                      : "bg-amber-500/10 border border-amber-500/20 text-amber-300"
                  }`}>
                    {progresso.erros === 0
                      ? <CheckCircle2 className="w-4 h-4 shrink-0" />
                      : <XCircle className="w-4 h-4 shrink-0" />
                    }
                    {progresso.erros === 0
                      ? `Campanha concluída — ${progresso.enviados} envio${progresso.enviados !== 1 ? "s" : ""} realizados com sucesso.`
                      : `Campanha concluída — ${progresso.enviados} enviados, ${progresso.erros} com erro.`
                    }
                  </div>

                </div>
              )}

              {/* Reenvio só pode começar depois que o worker concluir a campanha original. */}
              {progresso.erros > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-testid="button-reenviar-falhos"
                    onClick={() => reenviarFalhos(progresso.id)}
                    disabled={reenviando || progresso.status !== "concluida"}
                    className="bevel-3d w-full py-2 text-xs font-semibold text-amber-300 flex
                               items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {reenviando
                      ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Criando reenvio…</>
                      : <><RotateCcw className="w-3.5 h-3.5" /> Reenviar falhos ({progresso.erros})</>
                    }
                  </button>
                  {erroReenvio && (
                    <div role="alert" data-testid="alert-reenvio-erro"
                         className="flex items-start gap-2 p-3 rounded-lg text-xs bg-red-500/10 border border-red-500/20 text-red-300">
                      <XCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      {erroReenvio}
                    </div>
                  )}
                </div>
              )}

              {/* Pulsando enquanto em andamento */}
              {progresso.status === "em_andamento" && (
                <div className="flex items-center gap-2 text-xs text-sky-400/70">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Worker processando… atualiza a cada 5 segundos automaticamente.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── Histórico de Campanhas ──────────────────────────────────────────── */}
      <div className="panel-3d rounded-lg overflow-hidden">
        {/* Cabeçalho clicável */}
        <button
          onClick={() => {
            setHistoricoAberto(v => !v);
            if (!historicoAberto) void refetchHistorico();
          }}
          className="w-full flex items-center justify-between px-4 py-3 text-xs font-semibold
                     text-white/70 hover:text-white/90 transition-colors"
        >
          <span className="flex items-center gap-2">
            <History className="w-4 h-4 text-sky-400" />
            Histórico de Campanhas
            {historicoDados?.total ? (
              <span className="px-1.5 py-0.5 rounded-full bg-sky-900/40 border border-sky-700/30
                               text-sky-300 text-[10px]">
                {historicoDados.total}
              </span>
            ) : null}
          </span>
          {historicoAberto
            ? <ChevronUp   className="w-3.5 h-3.5 opacity-50" />
            : <ChevronDown className="w-3.5 h-3.5 opacity-50" />
          }
        </button>

        {historicoAberto && (
          <div className="px-4 pb-4 space-y-2">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] text-white/30">
                Clique em uma campanha para ver ou continuar o acompanhamento.
              </p>
              <button
                onClick={() => void refetchHistorico()}
                className="text-white/30 hover:text-white/60 transition-colors"
                title="Recarregar histórico"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar histórico de campanhas">
              {FILTROS_HISTORICO.map((filtro) => {
                const ativo = filtroHistorico === filtro.value;
                return (
                  <button
                    key={filtro.value}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() => setFiltroHistorico(filtro.value)}
                    className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      ativo
                        ? "border-gold/70 bg-gold/10 text-gold"
                        : "border-white/10 text-white/60 hover:border-white/30 hover:text-white/90"
                    }`}
                  >
                    {filtro.label}
                  </button>
                );
              })}
            </div>

            {!historicoDados ? (
              <div className="flex items-center gap-2 text-xs text-white/40 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Carregando histórico…
              </div>
            ) : historicoDados.campanhas.length === 0 ? (
              <p className="text-xs text-white/30 py-2">Nenhuma campanha encontrada.</p>
            ) : (
              <ul className="space-y-1.5">
                {historicoDados.campanhas.map(c => {
                  const isAtiva    = campaignId === c.id;
                  const dataStr    = new Date(c.criadoAt).toLocaleString("pt-BR", {
                    day: "2-digit", month: "2-digit", year: "2-digit",
                    hour: "2-digit", minute: "2-digit",
                  });
                  const pctC       = c.total > 0
                    ? Math.round(((c.enviados + c.erros) / c.total) * 100)
                    : 0;
                  const barColor   =
                    c.status === "concluida" && c.erros === 0 ? "bg-emerald-500" :
                    c.status === "concluida" && c.erros > 0  ? "bg-amber-500"   :
                    "bg-sky-500";

                  return (
                    <li key={c.id}>
                      <button
                        onClick={() => setCampaignId(c.id)}
                        className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all
                          ${isAtiva
                            ? "border-gold/50 bg-gold/5"
                            : "border-white/8 hover:border-white/20 bg-white/3 hover:bg-white/5"
                          }`}
                      >
                        {/* Linha 1: id curto + canal + data */}
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono text-[10px] text-white/40 shrink-0">
                              {c.id.slice(-8)}
                            </span>
                            <span className={`shrink-0 flex items-center gap-0.5 text-[10px] px-1.5 py-0.5
                              rounded-full border ${
                                c.canal === "VOICE"
                                  ? "border-sky-700/40 text-sky-300 bg-sky-900/30"
                                  : "border-purple-700/40 text-purple-300 bg-purple-900/30"
                              }`}
                            >
                              {c.canal === "VOICE"
                                ? <Mic   className="w-2.5 h-2.5" />
                                : <Video className="w-2.5 h-2.5" />
                              }
                              {c.canal === "VOICE" ? "Voz" : "Vídeo"}
                            </span>
                            {/* Badge de reenvio */}
                            {c.campanhaPaiId && (
                              <span className="shrink-0 flex items-center gap-0.5 text-[10px]
                                px-1.5 py-0.5 rounded-full border border-amber-700/40
                                text-amber-300 bg-amber-900/20"
                              >
                                <Link2 className="w-2.5 h-2.5" />
                                Reenvio de {c.campanhaPaiId.slice(-8)}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-white/30 shrink-0">{dataStr}</span>
                        </div>

                        {/* Linha 2: barra + contadores */}
                        <div className="space-y-1">
                          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${pctC}%` }}
                            />
                          </div>
                          <div className="flex items-center gap-3 text-[10px]">
                            <span className="text-white/40">{c.total} total</span>
                            <span className="text-emerald-400">{c.enviados} ✓</span>
                            {c.erros > 0 && (
                              <span className="text-red-400">{c.erros} ✗</span>
                            )}
                            {c.pendentes > 0 && (
                              <span className="text-sky-400">{c.pendentes} pend.</span>
                            )}
                            <span className={`ml-auto font-medium ${
                              c.status === "concluida" && c.erros === 0 ? "text-emerald-400" :
                              c.status === "concluida"                  ? "text-amber-400"   :
                              "text-sky-400"
                            }`}>
                              {c.status === "concluida" ? "Concluída" :
                               c.status === "em_andamento" ? "Em andamento" :
                               c.status}
                            </span>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
