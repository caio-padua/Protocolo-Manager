import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Wallet, RefreshCw, Download, Copy, Check, QrCode, ShieldCheck,
  BarChart3, Layers, ArrowUpRight, AlertTriangle, ChevronLeft, ChevronRight,
} from "lucide-react";
import { Numeral, Valor } from "@/components/numeral/Numeral";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type ResumoResp = {
  identidade: { contaId: number; ambiente: "teste" | "real"; avisoHomologacao: string };
  sandboxConfigurado: boolean;
  carteira: {
    id: string;
    contaId: number;
    entidadeId: number;
    entidadeCredoraNome: string;
    contaProvedorRef: string;
    ambiente: "teste" | "real";
    disponivelCentavos: number;
    reservadoCentavos: number;
  };
  resumoPeriodo: {
    dias: number;
    consumoMensalCentavos: number;
    recargasAntecipadasCentavos: number;
    economiaRealCentavos: number;
    consumoBrutoCentavos: number;
    garantiaAssistencial: string;
  };
  assinaturaAtual: {
    id: number;
    planoId: number;
    nome: string;
    descontoPct: number | string | null;
    cobrancaStatus: string;
    ambiente: string;
    aceiteEm: string;
  } | null;
  serieDiaria: {
    todosDias: { data: string; consumoCentavos: number; recargaCentavos: number; operacoes: number }[];
    diasAtivos: { data: string; consumoCentavos: number; recargaCentavos: number; operacoes: number }[];
  };
  porServico: { categoria: string; unidades: number; valorCentavos: number; descontoCentavos: number }[];
  comparador: {
    baseConsumoBrutoCentavos: number;
    observacaoMatematica: string;
    planos: {
      id: number;
      nome: string;
      status: string;
      mensalidadeCentavos: number;
      descontoPct: number;
      franquiaQtd: number | null;
      franquiaUnidade: string | null;
      consumoBrutoCentavos: number;
      descontoEstimadoCentavos: number;
      consumoLiquidoCentavos: number;
      custoTotalEstimadoCentavos: number;
      economiaVsSemPlanoCentavos: number;
      atual: boolean;
    }[];
    sugestao: {
      tipo: "upgrade" | "downgrade" | "manter" | "sem_consumo";
      planoSugeridoNome: string | null;
      economiaMensalEstimadaCentavos: number;
      exigeAceite: true;
    };
  };
  recargasPendentes: {
    id: string;
    valor_centavos: string | number;
    status: string;
    pix_qr_code_base64: string | null;
    pix_copia_cola: string | null;
    invoice_url: string | null;
    expira_em: string | null;
    criada_em: string;
  }[];
};

type ExtratoItem = {
  id: string;
  natureza: string;
  categoriaServico: string;
  canal: string;
  unidades: number;
  precoTabelaCentavos: number | null;
  franquiaAbatida: number;
  descontoCentavos: number;
  valorCentavos: number;
  disponivelAposCentavos: number;
  reservadoAposCentavos: number;
  estado: string;
  comprovanteRef: string | null;
  entidadeCredoraNome: string | null;
  criadoEm: string;
};

type ExtratoResp = {
  pagina: number;
  limite: number;
  total: number;
  temProxima: boolean;
  itens: ExtratoItem[];
};

const SERVICO_ROTULO: Record<string, string> = {
  cam_texto: "CAM Texto",
  cam_voice: "CAM Voice",
  cam_voice_plus: "CAM Voice Plus",
  solicitacao: "Solicitações opcionais",
  documento_opcional: "Documentos opcionais",
  recarga: "Recarga Pix",
  ajuste_conciliacao: "Ajuste / Conciliação",
};

const NATUREZA_ROTULO: Record<string, string> = {
  credito_recarga: "Recarga confirmada",
  reserva: "Reserva",
  liquidacao: "Consumo liquidado",
  liberacao: "Reserva liberada",
  estorno: "Estorno",
};

const VALORES_RECARGA = [
  { centavos: 2500, label: "R$ 25,00" },
  { centavos: 5000, label: "R$ 50,00" },
  { centavos: 10000, label: "R$ 100,00" },
  { centavos: 20000, label: "R$ 200,00" },
];

const fmtDataBr = (iso: string) => {
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}` : iso;
};

const fmtDataHoraBr = (iso: string) => {
  try {
    return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  } catch {
    return iso;
  }
};

export default function PaxCareCreditsCliente({
  token,
  somenteLeitura = false,
}: {
  token: string;
  somenteLeitura?: boolean;
}) {
  const [dias, setDias] = useState<7 | 30 | 90>(30);
  const [modoGrafico, setModoGrafico] = useState<"todos" | "ativos">("todos");
  const [resumo, setResumo] = useState<ResumoResp | null>(null);
  const [extrato, setExtrato] = useState<ExtratoResp | null>(null);
  const [pagina, setPagina] = useState(1);
  const [filtroCanal, setFiltroCanal] = useState<string>("");
  const [filtroCategoria, setFiltroCategoria] = useState<string>("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // Recarga Pix sandbox
  const [valorSel, setValorSel] = useState<number>(5000);
  const [valorCustom, setValorCustom] = useState<string>("");
  const [usandoCustom, setUsandoCustom] = useState(false);
  const [gerandoPix, setGerandoPix] = useState(false);
  const [recargaAtiva, setRecargaAtiva] = useState<{
    id: string;
    status: string;
    valorCentavos: number;
    pixQrCodeBase64: string | null;
    pixCopiaCola: string | null;
    invoiceUrl: string | null;
    expiraEm: string | null;
  } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [conciliandoId, setConciliandoId] = useState<string | null>(null);

  // Troca de plano
  const [planoSelecionadoId, setPlanoSelecionadoId] = useState<number | null>(null);

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token}` }),
    [token],
  );

  const carregarResumo = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const r = await fetch(`${BASE}/api/area-paciente/paxcare/credits/resumo?dias=${dias}`, {
        headers: authHeaders,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Não foi possível carregar PAXCARE Credits.");
      setResumo(j as ResumoResp);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }, [authHeaders, dias]);

  const carregarExtrato = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        pagina: String(pagina),
        limite: "15",
        dias: String(dias),
      });
      if (filtroCanal) qs.set("canal", filtroCanal);
      if (filtroCategoria) qs.set("categoria", filtroCategoria);
      const r = await fetch(`${BASE}/api/area-paciente/paxcare/credits/extrato?${qs.toString()}`, {
        headers: authHeaders,
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) setExtrato(j as ExtratoResp);
    } catch {
      // mantém estado anterior em caso de falha transitória
    }
  }, [authHeaders, pagina, dias, filtroCanal, filtroCategoria]);

  useEffect(() => { void carregarResumo(); }, [carregarResumo]);
  useEffect(() => { void carregarExtrato(); }, [carregarExtrato]);

  async function solicitarRecarga() {
    if (somenteLeitura || gerandoPix) return;
    let centavos = valorSel;
    if (usandoCustom) {
      const n = Number(valorCustom.trim().replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(n) || n < 5 || n > 5000) {
        setAviso("Informe um valor entre R$ 5,00 e R$ 5.000,00.");
        return;
      }
      centavos = Math.round(n * 100);
    }
    setGerandoPix(true);
    setAviso(null);
    try {
      const chaveIdempotencia = `pix-sandbox-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const r = await fetch(`${BASE}/api/area-paciente/paxcare/credits/recargas`, {
        method: "POST",
        headers: { ...authHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ valorCentavos: centavos, chaveIdempotencia }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setAviso(j.error ?? "Não foi possível gerar a recarga Pix no sandbox.");
        return;
      }
      setRecargaAtiva(j.recarga);
      setAviso("Cobrança Pix criada no sandbox Asaas. O saldo será creditado somente após confirmação autenticada ou conciliação.");
      void carregarResumo();
    } finally {
      setGerandoPix(false);
    }
  }

  async function conciliarRecarga(id: string) {
    if (somenteLeitura || conciliandoId) return;
    setConciliandoId(id);
    setAviso(null);
    try {
      const r = await fetch(`${BASE}/api/area-paciente/paxcare/credits/recargas/${id}/conciliar`, {
        method: "POST",
        headers: authHeaders,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setAviso(j.error ?? "Não foi possível conciliar esta recarga.");
        return;
      }
      setAviso(j.creditado ? "Recarga confirmada e creditada no saldo disponível." : `Status atual no sandbox: ${j.statusExterno ?? j.status}.`);
      await Promise.all([carregarResumo(), carregarExtrato()]);
    } finally {
      setConciliandoId(null);
    }
  }

  async function exportarCsv() {
    const qs = new URLSearchParams({ dias: String(dias) });
    if (filtroCanal) qs.set("canal", filtroCanal);
    if (filtroCategoria) qs.set("categoria", filtroCategoria);
    const r = await fetch(`${BASE}/api/area-paciente/paxcare/credits/extrato/exportar?${qs.toString()}`, {
      headers: authHeaders,
    });
    if (!r.ok) {
      setAviso("Não foi possível exportar o extrato agora.");
      return;
    }
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `paxcare-credits-extrato-${dias}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function copiarCodigo(codigo: string) {
    void navigator.clipboard?.writeText(codigo);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  const opcaoCls = (ativa: boolean) =>
    `min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-black uppercase tracking-wider transition-all ${
      ativa
        ? "bevel-3d ring-2 ring-accent border-2 border-accent text-primary"
        : "concave-3d border border-border/60 text-muted-foreground hover:text-primary"
    }`;

  if (carregando && !resumo) {
    return (
      <div className="panel-3d rounded-xl p-6 space-y-3" aria-busy="true" data-testid="paxcare-credits-loading">
        <div className="concave-3d h-8 w-56 animate-pulse rounded-lg" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => <div key={i} className="concave-3d h-24 animate-pulse rounded-lg" />)}
        </div>
      </div>
    );
  }

  if (erro && !resumo) {
    return (
      <div className="paxter-alert paxter-alert-amber rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3" role="alert">
        <span className="text-sm">{erro}</span>
        <button type="button" onClick={() => void carregarResumo()} className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!resumo) return null;

  const serieExibida = modoGrafico === "todos" ? resumo.serieDiaria.todosDias : resumo.serieDiaria.diasAtivos;
  const maxDia = Math.max(1, ...serieExibida.map((d) => Math.max(d.consumoCentavos, d.recargaCentavos)));
  const maxServico = Math.max(1, ...resumo.porServico.map((s) => s.valorCentavos));

  return (
    <div className="space-y-5" data-testid="paxcare-credits-root">
      {/* Cabeçalho clássico 3D */}
      <header className="panel-3d rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="bevel-3d inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-primary">
                <Wallet className="w-3.5 h-3.5 text-accent" /> PAXCARE CREDITS
              </span>
              <span className="concave-3d px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                HOMOLOGAÇÃO · CONTA #{resumo.identidade.contaId}
              </span>
            </div>
            <h1 className="mt-2 text-2xl font-black text-primary" style={{ fontFamily: "'EB Garamond', serif" }}>
              Carteira individual de créditos e planos
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Entidade credora em homologação: <strong className="text-primary">{resumo.carteira.entidadeCredoraNome}</strong> · Carteira separada das clínicas (B2C).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => { void carregarResumo(); void carregarExtrato(); }}
              className="btn-3d-soft min-h-[44px] px-3.5 text-xs font-black uppercase tracking-widest inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Atualizar
            </button>
          </div>
        </div>

        <div className="concave-3d rounded-lg px-3.5 py-2.5 flex items-center gap-2 text-xs text-primary">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{resumo.resumoPeriodo.garantiaAssistencial}</span>
        </div>
      </header>

      {aviso && (
        <div role="status" className="panel-3d-sub rounded-xl px-4 py-3 text-xs font-medium text-primary border border-accent/50">
          {aviso}
        </div>
      )}

      {/* Grade fixa de 4 KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Resumo financeiro PAXCARE Credits">
        <div className="panel-3d rounded-xl p-4 flex flex-col justify-between min-h-[108px]">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">SALDO DISPONÍVEL</span>
          <div className="mt-2 text-2xl font-black text-primary" data-testid="credits-saldo-disponivel">
            <Valor valor={resumo.carteira.disponivelCentavos / 100} />
          </div>
          <span className="mt-1 text-[11px] text-muted-foreground">Pronto para serviços opcionais</span>
        </div>

        <div className="panel-3d rounded-xl p-4 flex flex-col justify-between min-h-[108px]">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">SALDO RESERVADO</span>
          <div className="mt-2 text-2xl font-black text-primary" data-testid="credits-saldo-reservado">
            <Valor valor={resumo.carteira.reservadoCentavos / 100} />
          </div>
          <span className="mt-1 text-[11px] text-muted-foreground">Em processamento / liquidação</span>
        </div>

        <div className="panel-3d rounded-xl p-4 flex flex-col justify-between min-h-[108px]">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">CONSUMO ({dias} DIAS)</span>
          <div className="mt-2 text-2xl font-black text-primary">
            <Valor valor={resumo.resumoPeriodo.consumoMensalCentavos / 100} />
          </div>
          <span className="mt-1 text-[11px] text-muted-foreground">
            Recargas no período: <Valor valor={resumo.resumoPeriodo.recargasAntecipadasCentavos / 100} />
          </span>
        </div>

        <div className="panel-3d rounded-xl p-4 flex flex-col justify-between min-h-[108px]">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">ECONOMIA REAL</span>
          <div className="mt-2 text-2xl font-black text-emerald-700 dark:text-emerald-400">
            <Valor valor={resumo.resumoPeriodo.economiaRealCentavos / 100} />
          </div>
          <span className="mt-1 text-[11px] text-muted-foreground">
            Plano atual: <strong className="text-primary">{resumo.assinaturaAtual?.nome ?? "Sem plano ativo"}</strong>
          </span>
        </div>
      </section>

      {/* Recarga Pix real no sandbox Asaas */}
      <section className="panel-3d rounded-xl p-5 space-y-4" aria-label="Recarga Pix no sandbox">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="bevel-3d inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
            <QrCode className="w-3.5 h-3.5 text-accent" /> Recarga Pix (Sandbox Asaas)
          </h2>
          <span className="text-[11px] font-bold text-muted-foreground">
            {resumo.sandboxConfigurado
              ? "Sandbox Asaas conectado — crédito somente após confirmação"
              : "Sandbox Asaas aguardando chave própria no cofre (asaas.sandbox.apiKey)"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {VALORES_RECARGA.map((v) => (
            <button
              key={v.centavos}
              type="button"
              onClick={() => { setValorSel(v.centavos); setUsandoCustom(false); }}
              className={opcaoCls(!usandoCustom && valorSel === v.centavos)}
            >
              {v.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setUsandoCustom(true)}
            className={opcaoCls(usandoCustom)}
          >
            Outro valor
          </button>
        </div>

        {usandoCustom && (
          <div className="max-w-xs">
            <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">
              Valor personalizado (R$)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={valorCustom}
              onChange={(e) => setValorCustom(e.target.value)}
              placeholder="Ex.: 75,00"
              className="w-full min-h-[44px] rounded-lg border bg-background px-3 text-sm"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={somenteLeitura || gerandoPix}
            onClick={() => void solicitarRecarga()}
            className="btn-3d min-h-[44px] px-5 text-xs font-black uppercase tracking-widest disabled:opacity-40"
          >
            {gerandoPix ? "Gerando Pix no sandbox…" : "Gerar Pix no sandbox"}
          </button>
          <span className="text-[11px] text-muted-foreground">
            Recarga antecipada não é receita consumida; nenhuma recarga automática sem sua adesão explícita.
          </span>
        </div>

        {recargaAtiva && (
          <div className="concave-3d rounded-xl p-4 grid grid-cols-1 md:grid-cols-[180px_1fr] gap-4 items-center">
            <div className="flex flex-col items-center justify-center">
              {recargaAtiva.pixQrCodeBase64 ? (
                <img
                  src={`data:image/png;base64,${recargaAtiva.pixQrCodeBase64}`}
                  alt="QR Code Pix sandbox"
                  className="w-40 h-40 rounded-lg border bg-white p-1"
                />
              ) : (
                <div className="w-40 h-40 rounded-lg border border-dashed flex items-center justify-center text-xs text-muted-foreground text-center p-2">
                  QR Code disponível na fatura sandbox
                </div>
              )}
            </div>
            <div className="space-y-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-black uppercase text-primary">
                  Recarga #{recargaAtiva.id} · <Valor valor={recargaAtiva.valorCentavos / 100} />
                </span>
                <span className="bevel-3d px-2 py-0.5 text-[10px] font-black uppercase text-amber-700">
                  {recargaAtiva.status}
                </span>
              </div>
              {recargaAtiva.pixCopiaCola && (
                <div className="space-y-1">
                  <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    Pix Copia-e-Cola
                  </label>
                  <div className="flex gap-2">
                    <input
                      readOnly
                      value={recargaAtiva.pixCopiaCola}
                      className="flex-1 min-w-0 min-h-[40px] rounded-md border bg-background px-2.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => copiarCodigo(recargaAtiva.pixCopiaCola!)}
                      className="btn-3d-soft min-h-[40px] px-3 text-xs font-black uppercase inline-flex items-center gap-1"
                    >
                      {copiado ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiado ? "Copiado" : "Copiar"}
                    </button>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={conciliandoId === recargaAtiva.id}
                  onClick={() => void conciliarRecarga(recargaAtiva.id)}
                  className="btn-3d-soft min-h-[40px] px-3.5 text-xs font-black uppercase tracking-wider"
                >
                  {conciliandoId === recargaAtiva.id ? "Consultando sandbox…" : "Confirmar / conciliar pagamento"}
                </button>
                {recargaAtiva.invoiceUrl && (
                  <a
                    href={recargaAtiva.invoiceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-3d-soft min-h-[40px] px-3.5 text-xs font-black uppercase tracking-wider inline-flex items-center gap-1"
                  >
                    Abrir fatura sandbox <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {resumo.recargasPendentes.length > 0 && (
          <div className="space-y-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Recargas pendentes de conciliação</p>
            <div className="space-y-1.5">
              {resumo.recargasPendentes.map((rec) => (
                <div key={rec.id} className="concave-3d rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    <strong>#{rec.id}</strong> · <Valor valor={Number(rec.valor_centavos) / 100} /> · {rec.status} · {fmtDataHoraBr(rec.criada_em)}
                  </span>
                  <button
                    type="button"
                    disabled={conciliandoId === String(rec.id)}
                    onClick={() => void conciliarRecarga(String(rec.id))}
                    className="btn-3d-soft min-h-[36px] px-3 text-[11px] font-black uppercase"
                  >
                    {conciliandoId === String(rec.id) ? "Consultando…" : "Conciliar"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Gráfico diário vertical + Barras horizontais por serviço */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4" aria-label="Gráficos de consumo PAXCARE Credits">
        <div className="panel-3d rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="bevel-3d inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
              <BarChart3 className="w-3.5 h-3.5 text-accent" /> Consumo diário
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {([7, 30, 90] as const).map((d) => (
                <button key={d} type="button" onClick={() => { setDias(d); setPagina(1); }} className={opcaoCls(dias === d)}>
                  {d}d
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={() => setModoGrafico("todos")} className={opcaoCls(modoGrafico === "todos")}>
              Todos os dias
            </button>
            <button type="button" onClick={() => setModoGrafico("ativos")} className={opcaoCls(modoGrafico === "ativos")}>
              Somente dias ativos
            </button>
          </div>

          {serieExibida.length === 0 ? (
            <div className="concave-3d rounded-lg p-6 text-center text-xs text-muted-foreground">
              Nenhum dia com consumo no período selecionado.
            </div>
          ) : (
            <div className="concave-3d rounded-lg p-3 overflow-x-auto">
              <div className="flex items-end gap-1.5 h-40 min-w-[320px]">
                {serieExibida.map((item) => {
                  const pct = Math.max(item.consumoCentavos > 0 ? 6 : 2, Math.round((item.consumoCentavos / maxDia) * 100));
                  return (
                    <div key={item.data} className="flex-1 min-w-[14px] flex flex-col items-center justify-end h-full gap-1" title={`${fmtDataBr(item.data)}: R$ ${(item.consumoCentavos / 100).toFixed(2).replace(".", ",")}`}>
                      <div
                        className={`w-full rounded-t transition-all ${item.consumoCentavos > 0 ? "bg-accent" : "bg-muted-foreground/20"}`}
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[9px] text-muted-foreground font-mono truncate max-w-full">
                        {serieExibida.length <= 14 ? fmtDataBr(item.data) : item.data.slice(8, 10)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="panel-3d rounded-xl p-5 space-y-4">
          <h2 className="bevel-3d inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
            <Layers className="w-3.5 h-3.5 text-accent" /> Consumo por serviço
          </h2>
          <div className="space-y-3">
            {resumo.porServico.map((s) => {
              const pct = Math.round((s.valorCentavos / maxServico) * 100);
              return (
                <div key={s.categoria} className="space-y-1">
                  <div className="grid grid-cols-[1fr_auto_auto] gap-3 items-baseline text-xs">
                    <span className="font-bold text-primary truncate">{SERVICO_ROTULO[s.categoria] ?? s.categoria}</span>
                    <span className="text-muted-foreground"><Numeral>{s.unidades}</Numeral> un.</span>
                    <span className="font-black text-primary"><Valor valor={s.valorCentavos / 100} /></span>
                  </div>
                  <div className="concave-3d h-3 rounded-full overflow-hidden">
                    <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${s.valorCentavos > 0 ? Math.max(4, pct) : 0}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Comparador de planos B2C (Silver / Gold / Platinum / Diamond) */}
      <section className="panel-3d rounded-xl p-5 space-y-4" aria-label="Comparador de planos Membership B2C">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="bevel-3d inline-flex px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
            Comparador de planos PAXCARE Membership
          </h2>
          {resumo.comparador.sugestao.planoSugeridoNome && (
            <span className="concave-3d px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              Sugestão ({resumo.comparador.sugestao.tipo}): {resumo.comparador.sugestao.planoSugeridoNome} · economia estimada{" "}
              <Valor valor={resumo.comparador.sugestao.economiaMensalEstimadaCentavos / 100} /> (mediante aceite)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {resumo.comparador.planos.map((p) => {
            const selecionado = planoSelecionadoId === p.id || (planoSelecionadoId === null && p.atual);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPlanoSelecionadoId(p.id)}
                className={`text-left rounded-xl p-4 flex flex-col justify-between gap-2 transition-all ${
                  selecionado
                    ? "panel-3d ring-2 ring-accent border-2 border-accent"
                    : "concave-3d border border-border/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-black text-primary" style={{ fontFamily: "'EB Garamond', serif" }}>
                    {p.nome}
                  </span>
                  <span className="bevel-3d px-2 py-0.5 text-[10px] font-black uppercase text-primary">
                    {p.atual ? "Atual" : p.status}
                  </span>
                </div>
                <div className="text-xl font-black text-primary">
                  <Valor valor={p.mensalidadeCentavos / 100} />
                  <span className="text-[11px] font-normal text-muted-foreground"> / mês</span>
                </div>
                <div className="text-xs text-muted-foreground space-y-0.5">
                  <div>Desconto elegível: <strong className="text-primary"><Numeral>{p.descontoPct}</Numeral>%</strong></div>
                  <div>Franquia: <strong className="text-primary">{p.franquiaQtd === null ? "A definir" : `${p.franquiaQtd} ${p.franquiaUnidade ?? ""}`}</strong></div>
                  <div>Total estimado: <strong className="text-primary"><Valor valor={p.custoTotalEstimadoCentavos / 100} /></strong></div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="concave-3d rounded-lg p-3 text-[11px] text-muted-foreground flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{resumo.comparador.observacaoMatematica} Nenhuma mudança de plano ocorre sem seu aceite explícito do termo vigente.</span>
        </div>
      </section>

      {/* Extrato paginado + Filtros + Exportação CSV (sem conteúdo clínico) */}
      <section className="panel-3d rounded-xl p-5 space-y-4" aria-label="Extrato de movimentações">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="bevel-3d inline-flex px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">
              Extrato PAXCARE Credits
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Sem conteúdo clínico exibido. Todos os lançamentos são imutáveis e auditáveis.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void exportarCsv()}
            className="btn-3d-soft min-h-[40px] px-3.5 text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Exportar CSV
          </button>
        </div>

        {/* Filtros sempre visíveis com moldura no selecionado */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mr-1">Canal:</span>
            {[
              { k: "", l: "Todos" },
              { k: "app", l: "App" },
              { k: "telegram", l: "Telegram" },
              { k: "whatsapp", l: "WhatsApp" },
              { k: "pix", l: "Pix" },
            ].map((c) => (
              <button key={c.k || "all"} type="button" onClick={() => { setFiltroCanal(c.k); setPagina(1); }} className={opcaoCls(filtroCanal === c.k)}>
                {c.l}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mr-1">Serviço:</span>
            {[
              { k: "", l: "Todos" },
              { k: "cam_texto", l: "CAM Texto" },
              { k: "cam_voice", l: "CAM Voice" },
              { k: "cam_voice_plus", l: "CAM Voice Plus" },
              { k: "solicitacao", l: "Solicitações" },
              { k: "documento_opcional", l: "Documentos" },
              { k: "recarga", l: "Recargas" },
            ].map((s) => (
              <button key={s.k || "all"} type="button" onClick={() => { setFiltroCategoria(s.k); setPagina(1); }} className={opcaoCls(filtroCategoria === s.k)}>
                {s.l}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-xs border-separate border-spacing-y-1">
            <thead>
              <tr className="text-left text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                <th className="concave-3d px-2.5 py-2">Data / Hora</th>
                <th className="concave-3d px-2.5 py-2">Operação</th>
                <th className="concave-3d px-2.5 py-2">Serviço / Canal</th>
                <th className="concave-3d px-2.5 py-2 text-right">Unid.</th>
                <th className="concave-3d px-2.5 py-2 text-right">Desconto</th>
                <th className="concave-3d px-2.5 py-2 text-right">Valor</th>
                <th className="concave-3d px-2.5 py-2 text-right">Saldo após</th>
                <th className="concave-3d px-2.5 py-2">Comprovante</th>
              </tr>
            </thead>
            <tbody>
              {!extrato || extrato.itens.length === 0 ? (
                <tr>
                  <td colSpan={8} className="concave-3d px-4 py-6 text-center text-muted-foreground">
                    Nenhuma movimentação encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                extrato.itens.map((it) => (
                  <tr key={it.id} className="concave-3d">
                    <td className="px-2.5 py-2 whitespace-nowrap font-mono text-[11px]">{fmtDataHoraBr(it.criadoEm)}</td>
                    <td className="px-2.5 py-2 font-bold text-primary">{NATUREZA_ROTULO[it.natureza] ?? it.natureza}</td>
                    <td className="px-2.5 py-2">
                      {SERVICO_ROTULO[it.categoriaServico] ?? it.categoriaServico} · <span className="uppercase text-[10px] text-muted-foreground">{it.canal}</span>
                    </td>
                    <td className="px-2.5 py-2 text-right"><Numeral>{it.unidades}</Numeral></td>
                    <td className="px-2.5 py-2 text-right"><Valor valor={it.descontoCentavos / 100} /></td>
                    <td className="px-2.5 py-2 text-right font-black text-primary"><Valor valor={it.valorCentavos / 100} /></td>
                    <td className="px-2.5 py-2 text-right"><Valor valor={it.disponivelAposCentavos / 100} /></td>
                    <td className="px-2.5 py-2 font-mono text-[10px] text-muted-foreground">{it.comprovanteRef ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {extrato && extrato.total > 0 && (
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">
              Página <Numeral>{extrato.pagina}</Numeral> · Total de <Numeral>{extrato.total}</Numeral> lançamentos
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pagina <= 1}
                onClick={() => setPagina((p) => Math.max(1, p - 1))}
                className="btn-3d-soft min-h-[36px] px-3 inline-flex items-center gap-1 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Anterior
              </button>
              <button
                type="button"
                disabled={!extrato.temProxima}
                onClick={() => setPagina((p) => p + 1)}
                className="btn-3d-soft min-h-[36px] px-3 inline-flex items-center gap-1 disabled:opacity-40"
              >
                Próxima <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
