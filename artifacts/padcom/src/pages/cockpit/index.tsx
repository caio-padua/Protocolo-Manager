import { useMemo, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { PaxterClientSelector } from "@/components/PaxterClientSelector";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { useToast } from "@/hooks/use-toast";
import PaxterLogo from "@/components/branding/PaxterLogo";
import {
  Stethoscope,
  History,
  Activity,
  FileCheck2,
  FlaskConical,
  ClipboardList,
  Syringe,
  Pill,
  Salad,
  Dumbbell,
  AlertTriangle,
  Send,
  ExternalLink,
  FileSignature,
  ShieldCheck,
  ShieldAlert,
  Plus,
  TrendingUp,
  Wrench,
  Calendar,
  BookOpen,
  RotateCcw,
} from "lucide-react";
import {
  listarTimeline,
  listarSolicitacoesEntrega,
  reenviarCaderno,
  obterConsentimento,
  type TimelineItem,
  type SolicitacaoEntrega,
  type ConsentimentoStatus,
} from "@/lib/cartorio-api";
import EvolucaoExamesPanel from "./panels/EvolucaoExamesPanel";
import PedidosExamesPanel from "./panels/PedidosExamesPanel";
import PrescricaoFormulasPanel from "./panels/PrescricaoFormulasPanel";
import Injetaveis from "./panels/Injetaveis";
import { ReceituarioAlertaPanel } from "./panels/ReceituarioAlertaPanel";

// ============================================================================
// ONDA E — COCKPIT DA CONSULTA do Master Loop Paxter.
// Consolida a consulta em 3 colunas: PASSADO (historico), PRESENTE (Cerebro:
// escore/doencas vivas) e FUTURO (prescricao sugerida em blocos expansiveis).
// Os accordions sao BURROS: so renderizam o DTO que o Cerebro monta. O botao
// "Finalizar e Emitir Tudo" aprova orçamentos e prepara conteúdo clínico.
// Envios e autorização da agenda são ações separadas e confirmadas.
// ============================================================================

const GOLD = "#c2a05a";
const GOLD_FORTE = "#d9bd7e";

interface ItemFuturo {
  id: number;
  nome: string;
  ref: string | null;
  peso: number;
}
interface Sugestao {
  objetivoSugerido: string;
  estiloSugerido?: string | null;
  divisaoSugerida?: string | null;
  justificativa: string;
}
interface CockpitDTO {
  cliente: {
    id: number;
    nome: string;
    telefone: string | null;
    email: string | null;
    telegramLinked: boolean;
    ultimoContatoAt: string | null;
    ultimoContatoWhatsappAt: string | null;
    ultimoContatoTelegramAt: string | null;
    ultimoTelegramBloqueadoAt: string | null;
    ultimoTelegramBloqueadoMotivo: string | null;
  };
  passado: {
    protocolos: { id: number; status: string; createdAt: string }[];
    orcamentos: { id: number; title: string; status: string; totalCents: number }[];
    respostasAnamnese: number;
  };
  presente: {
    escoreTotal: number;
    gradeGlobal: string;
    redFlag: boolean;
    blocos: { bloco: string; escore: number; grade: string }[];
    sintomas: string[];
    doencas: string[];
    alarmes: { perguntaId: string; pergunta: string }[];
  };
  futuro: {
    formulas: ItemFuturo[];
    exames: ItemFuturo[];
    injetaveis: ItemFuturo[];
    implantes: ItemFuturo[];
    dieta: Sugestao | null;
    treino: Sugestao | null;
  };
}
interface ClienteOpt {
  id: number;
  name: string;
  cpf?: string | null;
  phone?: string | null;
}
interface EmitirResp {
  ok: boolean;
  orcamentosAprovados: number;
  lembretes: { formulas: number; periodos: number; horarios: string[]; ativo: boolean };
  pdfUrl: string;
  messaging: { automaticSend: false; requiresRecipientConfirmation: true };
}

function moeda(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDataCurta(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

export default function Cockpit() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [clienteId, setClienteId] = useState<number | null>(null);

  // Onda 2 — atalho do Cartório dentro do Cockpit. Reusa o motor de assinatura
  // (timeline filtrada por paciente + selo de consentimento), sem remontá-lo.
  const { data: docs } = useQuery<TimelineItem[]>({
    queryKey: ["cockpit-cartorio", clienteId],
    enabled: clienteId != null,
    queryFn: () => listarTimeline(clienteId!),
  });
  const { data: consent } = useQuery<ConsentimentoStatus>({
    queryKey: ["cockpit-consentimento", clienteId],
    enabled: clienteId != null,
    queryFn: () => obterConsentimento(clienteId!),
  });

  const { data: cadernos, refetch: refetchCadernos } = useQuery<SolicitacaoEntrega[]>({
    queryKey: ["cockpit-cadernos-entrega", clienteId],
    enabled: clienteId != null,
    queryFn: () => listarSolicitacoesEntrega(clienteId!),
  });

  const reenviar = useMutation<unknown, Error, number>({
    mutationFn: (solicitacaoId: number) => reenviarCaderno(solicitacaoId),
    onSuccess: () => {
      toast({ title: "Caderno reenviado", description: "O caderno foi despachado novamente para assinatura." });
      void refetchCadernos();
    },
    onError: (err) => {
      const msg = err.message ?? "erro_desconhecido";
      const label =
        msg === "paciente_sem_canal" ? "O paciente não tem telefone nem e-mail cadastrado." :
        msg === "template_nao_encontrado" ? "Modelo do caderno não encontrado." :
        "Não foi possível reenviar o caderno.";
      toast({ title: "Erro ao reenviar", description: label, variant: "destructive" });
    },
  });

  const { data: clientes } = useQuery<ClienteOpt[]>({
    queryKey: ["cockpit-clientes"],
    queryFn: async () => {
      const r = await fetch("/api/clients", { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("falha ao listar clientes");
      const rows = await r.json();
      return (rows as { id: number; name: string; cpf?: string | null; phone?: string | null; photoUrl?: string | null }[]).map((c) => ({ id: c.id, name: c.name, cpf: c.cpf, phone: c.phone, photoUrl: c.photoUrl }));
    },
  });

  const { data: dto, isLoading } = useQuery<CockpitDTO>({
    queryKey: ["cockpit", clienteId],
    enabled: clienteId != null,
    queryFn: async () => {
      const r = await fetch(`/api/cockpit/${clienteId}`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("falha ao carregar cockpit");
      return r.json();
    },
  });
  const temCanalEntrega = dto?.cliente.id === clienteId &&
    Boolean(dto.cliente.telefone?.trim() || dto.cliente.email?.trim());

  const emitir = useMutation<EmitirResp>({
    mutationFn: async () => {
      const r = await fetch(`${import.meta.env.BASE_URL}api/cockpit/${clienteId}/emitir`, {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem("padcom_collab_token") ?? ""}` },
      });
      if (!r.ok) {
        const error = await r.json().catch(() => null);
        throw new Error(error?.error || "Falha ao finalizar a consulta.");
      }
      return r.json();
    },
    onSuccess: (res) => {
      toast({
        title: "Consulta finalizada e emitida",
        description: `${res.orcamentosAprovados} orçamento(s) aprovado(s). Conteúdo preparado em ${res.lembretes.periodos} período(s). Nenhuma mensagem enviada nesta finalização. ${res.lembretes.ativo ? "Agenda recorrente previamente autorizada mantida." : "Agenda inativa; revise e autorize na Central de Lembretes."}`,
      });
    },
    onError: (error) => toast({ title: "Erro ao finalizar", description: error.message, variant: "destructive" }),
  });

  const resumoDocs = useMemo(() => {
    const lista = docs ?? [];
    let assinados = 0;
    for (const d of lista) {
      const s = d.status.toUpperCase();
      if (s === "CONCLUIDO" || s === "ASSINADO") assinados += 1;
    }
    return { assinados, pendentes: lista.length - assinados };
  }, [docs]);

  const gradeCor = useMemo(() => {
    const g = dto?.presente.gradeGlobal ?? "";
    if (dto?.presente.redFlag || g.includes("AMPLIADA")) return "#ef4444";
    if (g.includes("SOFISTICADA")) return "#f59e0b";
    if (g.includes("INTERMEDIARIA")) return GOLD_FORTE;
    if (g.includes("BASICA")) return "#22c55e";
    return "#64748b";
  }, [dto]);

  return (
    <div className="dark min-h-full rounded-xl bg-[#16284a] p-5 text-slate-100">
      {/* Cabecalho com logo dourada no canto superior direito */}
      <header className="relative mb-5 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="bevel-3d flex h-11 w-11 items-center justify-center">
            <Stethoscope className="h-6 w-6" style={{ color: GOLD_FORTE }} />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight" style={{ color: GOLD_FORTE }}>
              Cockpit da Consulta
            </h1>
            <p className="text-sm text-slate-300">
              Passado &rarr; Presente &rarr; Futuro: a consulta inteira numa tela so
            </p>
          </div>
        </div>
        <PaxterLogo variant="compact" tone="dark" className="hidden shrink-0 sm:flex" />
      </header>

      {/* Barra: seletor de cliente + botao Finalizar e Emitir Tudo */}
      <div className="panel-3d mb-5 flex flex-wrap items-center gap-3 rounded-lg p-3">
        <span className="text-xs font-semibold uppercase tracking-widest text-slate-400">Cliente</span>
        <div className="min-w-[280px] flex-1">
          <PaxterClientSelector
            clientes={clientes ?? []}
            value={clienteId}
            onChange={setClienteId}
            placeholder="Selecionar cliente…"
          />
        </div>
        <Button
          className="btn-3d-soft gap-2 font-semibold"
          style={{ color: GOLD_FORTE }}
          disabled={!dto || emitir.isPending}
          onClick={() => emitir.mutate()}
        >
          <Send className="h-4 w-4" />
          {emitir.isPending ? "Emitindo..." : "Finalizar e Emitir Tudo"}
        </Button>
      </div>

      {clienteId == null ? (
        <div className="panel-3d flex min-h-[300px] items-center justify-center rounded-lg p-8 text-center text-slate-400">
          Selecione um cliente para consolidar a consulta nas tres colunas.
        </div>
      ) : isLoading || !dto ? (
        <div className="grid grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[420px] rounded-lg bg-white/5" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* COLUNA 1 — PASSADO */}
          <section className="panel-3d rounded-lg p-4">
            <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2">
              <History className="h-5 w-5" style={{ color: GOLD }} />
              <h2 className="text-sm font-bold uppercase tracking-widest" style={{ color: GOLD }}>
                Passado
              </h2>
            </div>
            <div className="mb-3 text-lg font-semibold">{dto.cliente.nome}</div>
            <div className="mb-1 text-xs text-slate-400">
              {dto.cliente.telefone ?? "sem telefone"} &middot; {dto.cliente.email ?? "sem e-mail"}
            </div>
            {/* Badge Telegram + último contato por canal */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {dto.cliente.telegramLinked ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900/60 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/40">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Telegram ativo
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-700/50 px-2.5 py-0.5 text-xs font-medium text-slate-400 ring-1 ring-slate-600/40">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                  Telegram inativo
                </span>
              )}
              {dto.cliente.ultimoContatoWhatsappAt && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <span className="font-medium text-slate-300">WhatsApp</span>
                  {new Intl.DateTimeFormat("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Sao_Paulo",
                  }).format(new Date(dto.cliente.ultimoContatoWhatsappAt))}
                </span>
              )}
              {dto.cliente.ultimoContatoTelegramAt && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                  <span className="font-medium text-sky-400">Telegram</span>
                  {new Intl.DateTimeFormat("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Sao_Paulo",
                  }).format(new Date(dto.cliente.ultimoContatoTelegramAt))}
                </span>
              )}
              {dto.cliente.ultimoTelegramBloqueadoAt && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-900/40 px-2.5 py-0.5 text-xs font-medium text-amber-300 ring-1 ring-amber-600/40"
                  title={`Registrado em ${new Intl.DateTimeFormat("pt-BR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Sao_Paulo",
                  }).format(new Date(dto.cliente.ultimoTelegramBloqueadoAt))}`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  Telegram bloqueado: WhatsApp falhou
                  {dto.cliente.ultimoTelegramBloqueadoMotivo
                    ? ` (${dto.cliente.ultimoTelegramBloqueadoMotivo})`
                    : ""}
                </span>
              )}
              {!dto.cliente.ultimoContatoWhatsappAt && !dto.cliente.ultimoContatoTelegramAt && !dto.cliente.ultimoTelegramBloqueadoAt && (
                <span className="text-xs text-slate-600">sem contato registrado</span>
              )}
            </div>
            <div className="space-y-3">
              <div className="screen-3d rounded-md p-3">
                <div className="text-xs uppercase tracking-wide text-slate-400">Respostas de anamnese</div>
                <div className="text-2xl font-bold" style={{ color: GOLD_FORTE }}>
                  {dto.passado.respostasAnamnese}
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs uppercase tracking-wide text-slate-400">Protocolos</div>
                {dto.passado.protocolos.length === 0 ? (
                  <div className="text-sm text-slate-500">Nenhum protocolo.</div>
                ) : (
                  dto.passado.protocolos.map((p) => (
                    <div key={p.id} className="panel-3d-sub mb-2 flex items-center justify-between rounded-md p-2 text-sm">
                      <span>Protocolo #{p.id}</span>
                      <span className="text-xs uppercase text-emerald-400">{p.status}</span>
                    </div>
                  ))
                )}
              </div>
              <div>
                <div className="mb-1 text-xs uppercase tracking-wide text-slate-400">Orcamentos</div>
                {dto.passado.orcamentos.length === 0 ? (
                  <div className="text-sm text-slate-500">Nenhum orcamento.</div>
                ) : (
                  dto.passado.orcamentos.map((o) => (
                    <div key={o.id} className="panel-3d-sub mb-2 flex items-center justify-between rounded-md p-2 text-sm">
                      <span className="truncate">{o.title}</span>
                      <span className="ml-2 shrink-0 text-xs uppercase text-slate-300">
                        {o.status} &middot; {moeda(o.totalCents)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* COLUNA 2 — PRESENTE (Cerebro) */}
          <section className="panel-3d rounded-lg p-4">
            <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2">
              <Activity className="h-5 w-5" style={{ color: GOLD }} />
              <h2 className="text-sm font-bold uppercase tracking-widest" style={{ color: GOLD }}>
                Presente
              </h2>
            </div>
            <div className="screen-3d mb-3 rounded-md p-4 text-center">
              <div className="text-xs uppercase tracking-widest text-slate-400">Grade Global</div>
              <div className="my-1 text-xl font-extrabold" style={{ color: gradeCor }}>
                {dto.presente.gradeGlobal}
              </div>
              <div className="text-sm text-slate-300">
                Escore total: <span className="font-bold">{dto.presente.escoreTotal}</span>
              </div>
              {dto.presente.redFlag && (
                <div className="mt-2 flex items-center justify-center gap-1 text-xs font-bold text-red-400">
                  <AlertTriangle className="h-4 w-4" /> SINAL DE ALARME
                </div>
              )}
            </div>
            {dto.presente.alarmes.length > 0 && (
              <div className="mb-3 rounded-md border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-200">
                {dto.presente.alarmes.map((a) => (
                  <div key={a.perguntaId}>{a.pergunta}</div>
                ))}
              </div>
            )}
            <div className="mb-3">
              <div className="mb-1 text-xs uppercase tracking-wide text-slate-400">Doencas vivas</div>
              <div className="flex flex-wrap gap-1">
                {dto.presente.doencas.length === 0 ? (
                  <span className="text-sm text-slate-500">Nenhuma acesa.</span>
                ) : (
                  dto.presente.doencas.map((d) => (
                    <span key={d} className="rounded bg-white/10 px-2 py-0.5 text-xs">
                      {d}
                    </span>
                  ))
                )}
              </div>
            </div>
            <div className="mb-3">
              <div className="mb-1 text-xs uppercase tracking-wide text-slate-400">Sintomas</div>
              <div className="flex flex-wrap gap-1">
                {dto.presente.sintomas.length === 0 ? (
                  <span className="text-sm text-slate-500">Nenhum.</span>
                ) : (
                  dto.presente.sintomas.map((s) => (
                    <span key={s} className="rounded bg-white/10 px-2 py-0.5 text-xs">
                      {s}
                    </span>
                  ))
                )}
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs uppercase tracking-wide text-slate-400">Blocos (escore)</div>
              {dto.presente.blocos
                .filter((b) => b.escore > 0)
                .map((b) => (
                  <div key={b.bloco} className="panel-3d-sub mb-1 flex items-center justify-between rounded-md p-2 text-xs">
                    <span className="truncate">{b.bloco}</span>
                    <span className="ml-2 shrink-0 font-bold" style={{ color: GOLD_FORTE }}>
                      {b.escore}
                    </span>
                  </div>
                ))}
            </div>
          </section>

          {/* COLUNA 3 — FUTURO (accordions burros do DTO) */}
          <section className="panel-3d rounded-lg p-4">
            <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2">
              <FileCheck2 className="h-5 w-5" style={{ color: GOLD }} />
              <h2 className="text-sm font-bold uppercase tracking-widest" style={{ color: GOLD }}>
                Futuro / Prescricao
              </h2>
            </div>
            <Accordion type="multiple" defaultValue={["exames", "injetaveis", "dieta"]} className="space-y-2">
              <BlocoFuturo id="formulas" titulo="Formulas" icon={<FlaskConical className="h-4 w-4" />} itens={dto.futuro.formulas} />
              <BlocoFuturo id="exames" titulo="Exames" icon={<ClipboardList className="h-4 w-4" />} itens={dto.futuro.exames} />
              <BlocoFuturo id="injetaveis" titulo="Injetaveis" icon={<Syringe className="h-4 w-4" />} itens={dto.futuro.injetaveis} />
              <BlocoFuturo id="implantes" titulo="Implantes" icon={<Pill className="h-4 w-4" />} itens={dto.futuro.implantes} />
              <BlocoSugestao id="dieta" titulo="Dieta" icon={<Salad className="h-4 w-4" />} sugestao={dto.futuro.dieta} campo="estiloSugerido" />
              <BlocoSugestao id="treino" titulo="Treino" icon={<Dumbbell className="h-4 w-4" />} sugestao={dto.futuro.treino} campo="divisaoSugerida" />
            </Accordion>
          </section>
        </div>
      )}

      {clienteId != null && dto && (
        <section className="panel-3d mt-4 rounded-lg p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div className="flex items-center gap-2">
              <FileSignature className="h-5 w-5" style={{ color: GOLD }} />
              <h2 className="text-sm font-bold uppercase tracking-widest" style={{ color: GOLD }}>
                Documentos &amp; Consentimento
              </h2>
            </div>
            <Button
              className="btn-3d-soft gap-2 font-semibold"
              style={{ color: GOLD_FORTE }}
              onClick={() => setLocation(`/cartorio?pacienteId=${clienteId}`)}
            >
              <Plus className="h-4 w-4" /> Novo documento
            </Button>
          </div>

          {/* Selo de consentimento + resumo pendentes/assinados */}
          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div
              className="screen-3d flex items-center gap-3 rounded-md p-3"
              style={{ color: consent?.ativo ? "#34d399" : consent?.travaLigada ? "#f87171" : "#94a3b8" }}
            >
              {consent?.ativo ? (
                <ShieldCheck className="h-7 w-7 shrink-0" />
              ) : (
                <ShieldAlert className="h-7 w-7 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-widest">
                  {consent?.ativo ? "Consentimento ativo" : "Sem consentimento"}
                </div>
                <div className="truncate text-xs text-slate-300">
                  {consent?.ativo
                    ? `Selado em ${fmtDataCurta(consent.concluidoEm ?? null)}`
                    : consent?.travaLigada
                      ? "Trava ligada — atos bloqueados até assinar."
                      : "Trava desligada — sem bloqueio."}
                </div>
              </div>
            </div>
            <div className="screen-3d rounded-md p-3 text-center">
              <div className="text-xs uppercase tracking-wide text-slate-400">Pendentes</div>
              <div className="text-2xl font-bold text-amber-300">{resumoDocs.pendentes}</div>
            </div>
            <div className="screen-3d rounded-md p-3 text-center">
              <div className="text-xs uppercase tracking-wide text-slate-400">Assinados</div>
              <div className="text-2xl font-bold text-emerald-300">{resumoDocs.assinados}</div>
            </div>
          </div>

          {/* Lista dos documentos do paciente */}
          {!docs || docs.length === 0 ? (
            <div className="text-sm text-slate-500">Nenhum documento para este cliente ainda.</div>
          ) : (
            <ul className="space-y-2">
              {docs.slice(0, 8).map((d) => {
                const concluido = d.status.toUpperCase() === "CONCLUIDO" || d.status.toUpperCase() === "ASSINADO";
                return (
                  <li
                    key={d.id}
                    className="panel-3d-sub flex items-center justify-between gap-3 rounded-md p-2 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="truncate font-medium">{d.titulo || d.tipoDoc}</span>
                      <span className="ml-2 text-xs text-slate-400">{fmtDataCurta(d.enviadoEm || d.criadoEm)}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                          concluido ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {d.status}
                      </span>
                      {concluido && d.envelopeId && (
                        <a
                          href={`/api/assinaturas/${d.id}/pdf-assinado`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs underline"
                          style={{ color: GOLD }}
                        >
                          <ExternalLink className="h-3 w-3" /> PDF
                        </a>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* ── Cadernos da Entrega do Protocolo ── */}
      {clienteId != null && (
        <section className="panel-3d mt-4 rounded-lg p-4">
          <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2">
            <BookOpen className="h-5 w-5" style={{ color: GOLD }} />
            <h2 className="text-sm font-bold uppercase tracking-widest" style={{ color: GOLD }}>
              Cadernos da Entrega
            </h2>
            <span className="ml-auto text-xs text-slate-400">
              Consentimentos enviados via RASP FAP neste paciente
            </span>
          </div>

          {!cadernos || cadernos.length === 0 ? (
            <div className="text-sm text-slate-500">
              Nenhum caderno de entrega encontrado para este paciente.
            </div>
          ) : (
            <ul className="space-y-2">
              {cadernos.map((c) => {
                const st = c.status.toUpperCase();
                const concluido = st === "CONCLUIDO" || st === "ASSINADO";
                const reenviavel = st === "REJEITADO" || st === "EXPIRADO";
                const enviado = st === "ENVIADO" || st === "PARCIAL";
                const badgeCls = concluido
                  ? "bg-emerald-500/15 text-emerald-300"
                  : reenviavel
                    ? "bg-red-500/15 text-red-300"
                    : enviado
                      ? "bg-amber-500/15 text-amber-300"
                      : "bg-slate-500/15 text-slate-400";

                // Código legível do caderno: prefere o título, depois o escopo sem o prefixo.
                const label =
                  c.titulo ||
                  (c.escopo
                    ? c.escopo.replace(/^RAS_FAP_ENTREGA[:_]?/i, "Caderno ")
                    : `Solicitação #${c.id}`);

                return (
                  <li
                    key={c.id}
                    className="panel-3d-sub flex items-center justify-between gap-3 rounded-md p-2 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="truncate font-medium">{label}</span>
                      <span className="ml-2 text-xs text-slate-400">
                        {c.enviadoEm
                          ? `Enviado ${fmtDataCurta(c.enviadoEm)}`
                          : `Criado ${fmtDataCurta(c.criadoEm)}`}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${badgeCls}`}>
                        {c.status}
                      </span>
                      {reenviavel && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span
                              className="inline-flex"
                              tabIndex={!temCanalEntrega ? 0 : undefined}
                              aria-label={!temCanalEntrega ? "Paciente sem canal de entrega" : undefined}
                            >
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 gap-1 px-2 text-xs"
                                style={{ color: GOLD_FORTE }}
                                disabled={!temCanalEntrega || reenviar.isPending}
                                onClick={() => reenviar.mutate(c.id)}
                              >
                                <RotateCcw className="h-3 w-3" />
                                Reenviar
                              </Button>
                            </span>
                          </TooltipTrigger>
                          {!temCanalEntrega && (
                            <TooltipContent>Paciente sem canal de entrega</TooltipContent>
                          )}
                        </Tooltip>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {clienteId != null && (
        <section className="panel-3d mt-4 rounded-lg p-4">
          <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2">
            <Wrench className="h-5 w-5" style={{ color: GOLD }} />
            <h2 className="text-sm font-bold uppercase tracking-widest" style={{ color: GOLD }}>
              Ferramentas da Consulta
            </h2>
            <span className="ml-auto text-xs text-slate-400">
              Tudo amarrado ao cliente selecionado no topo
            </span>
          </div>
          <Accordion type="multiple" defaultValue={["evolucao"]} className="space-y-2">
            <AccordionItem value="evolucao" className="panel-3d-sub rounded-md border-0 px-3">
              <AccordionTrigger className="hover:no-underline" style={{ color: GOLD_FORTE }}>
                <span className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" /> Evolução de Exames
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <EvolucaoExamesPanel clientId={clienteId} />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="pedidos" className="panel-3d-sub rounded-md border-0 px-3">
              <AccordionTrigger className="hover:no-underline" style={{ color: GOLD_FORTE }}>
                <span className="flex items-center gap-2">
                  <ClipboardList className="h-4 w-4" /> Pedidos de Exames
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <PedidosExamesPanel clientId={clienteId} />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="formulas" className="panel-3d-sub rounded-md border-0 px-3">
              <AccordionTrigger className="hover:no-underline" style={{ color: GOLD_FORTE }}>
                <span className="flex items-center gap-2">
                  <FlaskConical className="h-4 w-4" /> Prescrição de Fórmulas
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <PrescricaoFormulasPanel clientId={clienteId} />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="injetaveis" className="panel-3d-sub rounded-md border-0 px-3">
              <AccordionTrigger className="hover:no-underline" style={{ color: GOLD_FORTE }}>
                <span className="flex items-center gap-2">
                  <Syringe className="h-4 w-4" /> Injetáveis
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <Injetaveis clientId={clienteId} />
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="receituario" className="panel-3d-sub rounded-md border-0 px-3">
              <AccordionTrigger className="hover:no-underline" style={{ color: GOLD_FORTE }}>
                <span className="flex items-center gap-2">
                  <Calendar className="h-4 w-4" /> Receituário Automático
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <ReceituarioAlertaPanel clientId={clienteId} />
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </section>
      )}

      {emitir.data && (
        <div className="panel-3d mt-4 flex flex-wrap items-center gap-4 rounded-lg p-3 text-sm">
          <span className="font-semibold" style={{ color: GOLD_FORTE }}>
            Ultima emissao:
          </span>
          <span>{emitir.data.orcamentosAprovados} orcamento(s) aprovado(s)</span>
          <span>Conteúdo preparado em {emitir.data.lembretes.periodos} período(s).</span>
          <span>{emitir.data.lembretes.ativo ? "Agenda previamente autorizada mantida." : "Agenda inativa; exige autorização."}</span>
          <span>Nenhuma mensagem enviada nesta finalização.</span>
          <a href={emitir.data.pdfUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline" style={{ color: GOLD }}>
            <ExternalLink className="h-3 w-3" /> Abrir PDF da consulta
          </a>
        </div>
      )}
    </div>
  );
}

function BlocoFuturo({
  id,
  titulo,
  icon,
  itens,
}: {
  id: string;
  titulo: string;
  icon: React.ReactNode;
  itens: ItemFuturo[];
}) {
  return (
    <AccordionItem value={id} className="panel-3d-sub rounded-md border-0 px-3">
      <AccordionTrigger className="hover:no-underline" style={{ color: GOLD_FORTE }}>
        <span className="flex items-center gap-2">
          {icon}
          {titulo}
          <span className="rounded bg-white/10 px-1.5 text-xs text-slate-300">{itens.length}</span>
        </span>
      </AccordionTrigger>
      <AccordionContent>
        {itens.length === 0 ? (
          <div className="text-sm text-slate-500">Nada sugerido pelo Cerebro.</div>
        ) : (
          <ul className="space-y-1">
            {itens.map((it) => (
              <li key={it.id} className="flex items-center justify-between rounded bg-white/5 px-2 py-1 text-sm">
                <span>{it.nome}</span>
                {it.ref && <span className="text-xs text-slate-400">{it.ref}</span>}
              </li>
            ))}
          </ul>
        )}
      </AccordionContent>
    </AccordionItem>
  );
}

function BlocoSugestao({
  id,
  titulo,
  icon,
  sugestao,
  campo,
}: {
  id: string;
  titulo: string;
  icon: React.ReactNode;
  sugestao: Sugestao | null;
  campo: "estiloSugerido" | "divisaoSugerida";
}) {
  const detalhe = sugestao ? (sugestao[campo] ?? null) : null;
  return (
    <AccordionItem value={id} className="panel-3d-sub rounded-md border-0 px-3">
      <AccordionTrigger className="hover:no-underline" style={{ color: GOLD_FORTE }}>
        <span className="flex items-center gap-2">
          {icon}
          {titulo}
          {sugestao && <span className="rounded bg-white/10 px-1.5 text-xs text-slate-300">1</span>}
        </span>
      </AccordionTrigger>
      <AccordionContent>
        {!sugestao ? (
          <div className="text-sm text-slate-500">Nada sugerido pelo Cerebro.</div>
        ) : (
          <div className="space-y-1 text-sm">
            <div>
              <span className="text-slate-400">Objetivo: </span>
              <span className="font-semibold">{sugestao.objetivoSugerido}</span>
            </div>
            {detalhe && (
              <div>
                <span className="text-slate-400">Estilo: </span>
                <span>{detalhe}</span>
              </div>
            )}
            <div className="text-xs text-slate-400">{sugestao.justificativa}</div>
          </div>
        )}
      </AccordionContent>
    </AccordionItem>
  );
}
