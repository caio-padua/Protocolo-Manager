import { useEffect, useMemo, useRef, useState } from "react";
import PainelEncaminhamento from "@/components/encaminhamento/PainelEncaminhamento";
import DestinosEmissao, { NOME_DESTINO, type DestinoEmissao, type CanalEnvio } from "@/components/encaminhamento/DestinosEmissao";
import { tituloProprio } from "@/lib/utils";
import {
  Search,
  Plus,
  X,
  Trash2,
  FileText,
  Layers,
  Clock,
  Building2,
  ShieldAlert,
  ShieldCheck,
  Send,
  ExternalLink,
  MessageSquare,
  AlertTriangle,
  Eye,
  FileSignature,
  Loader2,
  CheckCircle2,
  FolderPlus,
  Columns3,
} from "lucide-react";
import {
  CATEGORIES,
  FORMULAS,
  VIAS,
  PERIODOS,
  ORIENTACOES,
  parseBody,
  tomadaToText,
  getPrecoMedio,
  formatBRL,
  type Tomada,
  type FormulaSeed,
  PROTOCOLOS_SEED,
  type Protocolo,
  type SelectedFormula,
} from "../../prescricao/data";
import { useQuery } from "@tanstack/react-query";
import { useListPharmacies, usePreviewPrescription, useEmitPrescription, useCreateClinicalApproval, getListClinicalApprovalsQueryKey, getCountClinicalApprovalsQueryKey } from "@workspace/api-client-react";
import type { PrescriptionItemInput, RecipePlan, EmitResult } from "@workspace/api-client-react";
import { ANVISA_CONTROLLED_CLASSES, recipeTypeForControlledClass } from "@/lib/anvisa";
import { useToast } from "@/hooks/use-toast";
import { BASE } from "../../comunicacao/_shared";
import { useProtocolosSalvos } from "../../prescricao/useProtocolosSalvos";
import { PrescricoesEmitidas, PrescriptionPdfLink } from "../../prescricao/PrescricoesEmitidas";
import PainelRecolhivel from "@/components/PainelRecolhivel";
import AtivosLinhas from "./AtivosLinhas";
import { chaveTexto } from "@/lib/comparar-receitas";
import { HistoricoReceitasExpandido, type FormulaParaEdicao } from "../../prescricao/HistoricoReceitasExpandido";
import { useClinicalIdentity } from "@/hooks/use-clinical-identity";
import { ClinicalIdentityPanel } from "@/components/ClinicalIdentityPanel";
import { ClinicalDraftGate, ClinicalDraftNotice, type IdentityQuery } from "@/components/ClinicalDraft";
import { useClinicalDraft } from "@/hooks/use-clinical-draft";
import { emptyPrescriptionDraft, prescriptionDraftSchema } from "./clinical-draft-schemas";
import { getCollabToken } from "@/lib/collab-auth";
import { useQueryClient } from "@tanstack/react-query";

// ===========================================================================
// PAINEL: PRESCRICAO DE FORMULAS (client-scoped) — extraido de prescricao/index.tsx.
// Reaproveita os MESMOS hooks/motores da tela original:
//   GET  /api/clients/:id                (prefil do paciente)
//   GET  /api/prescription-formulas      (catalogo do banco)
//   useListPharmacies                    (farmacias)
//   usePreviewPrescription               (previa do desmembramento)
//   useEmitPrescription                  (emissao -> PDFs + sncrAlerts)
// NAO altera o motor de desmembramento nem os contratos de API.
// ===========================================================================

const GOLD = "#c2a05a";
const MOSTRAR_EMISSOES_SUSPENSAS = false;
const SAFE_CLINICAL_ERROR =
  "Falha interna ao salvar. O rascunho foi preservado; confira o histórico antes de tentar novamente.";

function safeClinicalErrorMessage(error: unknown): string {
  const raw = error instanceof Error
    ? error.message
    : typeof error === "string"
      ? error
      : error && typeof error === "object" && "message" in error
        ? String((error as { message: unknown }).message)
        : "";
  const jsonStart = raw.indexOf("{");
  const jsonEnd = raw.lastIndexOf("}");
  if (jsonStart >= 0 && jsonEnd > jsonStart) {
    try {
      const payload = JSON.parse(raw.slice(jsonStart, jsonEnd + 1)) as { error?: unknown };
      if (typeof payload.error === "string" && payload.error.trim()) {
        const message = payload.error.trim();
        if (!/<!doctype|<html|failed query|insert into|select\s.+\sfrom|stack trace/i.test(message)) {
          return message.slice(0, 300);
        }
      }
    } catch {
      // A resposta não é JSON confiável; abaixo mostramos somente uma mensagem genérica.
    }
  }
  if (/HTTP\s+5\d\d\b|<!doctype|<html|failed query|insert into|select\s.+\sfrom|stack trace/i.test(raw)) {
    return SAFE_CLINICAL_ERROR;
  }
  return raw.trim().slice(0, 300) || SAFE_CLINICAL_ERROR;
}

const INTERNAL_COLORS: { value: string; label: string; hex: string }[] = [
  { value: "", label: "— sem cor —", hex: "" },
  { value: "Azul", label: "Azul", hex: "#2563eb" },
  { value: "Verde", label: "Verde", hex: "#16a34a" },
  { value: "Amarelo", label: "Amarelo", hex: "#ca8a04" },
  { value: "Vermelho", label: "Vermelho", hex: "#dc2626" },
  { value: "Laranja", label: "Laranja", hex: "#ea580c" },
  { value: "Roxo", label: "Roxo", hex: "#7c3aed" },
];

type RouteState = { pharmacyId: number | null; isControlled: boolean; anvisaType: string; internalColor: string };
const EMPTY_ROUTE: RouteState = { pharmacyId: null, isControlled: false, anvisaType: "", internalColor: "" };

interface ClientData {
  name: string;
  cpf: string | null;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
}

export default function PrescricaoFormulasPanel({ clientId }: { clientId: number }) {
  const identity = useClinicalIdentity(clientId);
  return <ClinicalDraftGate identity={identity} clientId={clientId} kind="prescription">
    {scope => <PrescriptionEditor key={scope} scope={scope} clientId={clientId} identity={identity} />}
  </ClinicalDraftGate>;
}

function PrescriptionEditor({ clientId, identity, scope }: { clientId: number; identity: IdentityQuery; scope: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const draft = useClinicalDraft(scope, prescriptionDraftSchema, emptyPrescriptionDraft);
  const { duracao, cid, selected, defaultPharmacyId, routing } = draft.value;
  const setDuracao = draft.field("duracao");
  const setCid = draft.field("cid");
  const setSelected = draft.field("selected");
  const setDefaultPharmacyId = draft.field("defaultPharmacyId");
  const setRouting = draft.field("routing");

  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [leftTab, setLeftTab] = useState<"cat" | "proto">("cat");
  const [catalogoAberto, setCatalogoAberto] = useState(false);
  /** Depois de adicionar, devolve a tela à receita: fecha a gaveta e limpa a busca. */
  const recolherCatalogo = () => { setCatalogoAberto(false); setSearch(""); };

  const [previewPlans, setPreviewPlans] = useState<RecipePlan[] | null>(null);
  const [emitResult, setEmitResult] = useState<EmitResult | null>(null);
  // Destinos escolhidos ANTES de emitir. Escolher não envia; só "Emitir e enviar" envia, com a confirmação marcada.
  const [destinos, setDestinos] = useState<DestinoEmissao[]>([]);
  const [previaLoading, setPreviaLoading] = useState(false);
  const [focoPedido, setFocoPedido] = useState<{ id: string; ativo: string | null } | null>(null);
  const [farmaciaAberta, setFarmaciaAberta] = useState<Array<string | number>>([]);
  const [abaHistorico, setAbaHistorico] = useState<"emitidas" | "comparar">("emitidas");
  const [contatos, setContatos] = useState<Partial<Record<CanalEnvio, string>>>({});
  const [envioAuto, setEnvioAuto] = useState<{ enviando: boolean; itens: Array<{ titulo: string; linhas: Array<{ ok: boolean; texto: string }> }> } | null>(null);
  // ── Motor Único (emite PDF com o modelo ativo do banco) ───────────────────
  const [emitirMotorUnicoLoading, setEmitirMotorUnicoLoading] = useState(false);
  // ── PDF Visual (Puppeteer server-side — fiel ao template HTML) ────────────
  const [gerarPdfVisualLoading, setGerarPdfVisualLoading] = useState(false);
  const [approvalQueued, setApprovalQueued] = useState(false);
  const requestKeyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const createApproval = useCreateClinicalApproval({ request: { headers: { Authorization: `Bearer ${getCollabToken() ?? ""}` } } });

  const { data: pharmacies } = useListPharmacies();

  // Prefil do paciente pelo cliente do topo.
  const {
    data: client,
    isLoading: clientLoading,
    isError: clientError,
    refetch: refetchClient,
  } = { data: identity.data?.client, isLoading: identity.isPending,
    isError: identity.isError, refetch: identity.refetch };

  const {
    data: dbFormulas,
    isLoading: formulasLoading,
    isError: formulasError,
    refetch: refetchFormulas,
  } = useQuery<FormulaSeed[]>({
    queryKey: ["prescription-formulas"],
    queryFn: async () => {
      const r = await fetch(`${BASE}/api/prescription-formulas`, { headers: { Authorization: `Bearer ${getCollabToken() ?? ""}` } });
      if (!r.ok) throw new Error("Falha ao carregar formulas do banco");
      return r.json();
    },
  });

  const previewMutation = usePreviewPrescription({
    mutation: {
      onSuccess: (res) => { if (draft.isCurrent()) setPreviewPlans(res); },
      onError: () => { if (draft.isCurrent()) toast({ title: "Erro ao gerar prévia do desmembramento", variant: "destructive" }); },
    },
  });
  const emitMutation = useEmitPrescription({
    request: { headers: { Authorization: `Bearer ${getCollabToken() ?? ""}` } },
    mutation: {
      onSuccess: (res) => {
        if (!draft.isCurrent()) return;
        if (!Array.isArray(res.recipes) || !res.recipes.length) {
          toast({ title: "Emissão sem documentos confirmados — rascunho preservado", variant: "destructive" });
          return;
        }
        setEmitResult(res);
        toast({
          title: res.signatureStatus === "unsigned_expired"
            ? `Prescrição gerada sem assinatura (${res.recipes.length})`
            : `Receitas assinadas (${res.recipes.length})`,
          description: res.signatureStatus === "unsigned_expired"
            ? "O documento não foi enviado e exige assinatura manual antes de uso clínico."
            : "Confira os documentos no histórico.",
        });
      },
      onError: (error) => { if (draft.isCurrent()) toast({ title: "Erro ao emitir receitas — rascunho preservado", description: safeClinicalErrorMessage(error), variant: "destructive" }); },
    },
  });

  const getRoute = (id: string): RouteState => routing[id] || EMPTY_ROUTE;
  const setRoute = (id: string, patch: Partial<RouteState>) => {
    setRouting((prev) => ({ ...prev, [id]: { ...(prev[id] || EMPTY_ROUTE), ...patch } }));
    setPreviewPlans(null);
    setEmitResult(null);
  };
  const changeDefaultPharmacy = (id: number | null) => {
    setDefaultPharmacyId(id);
    setPreviewPlans(null);
    setEmitResult(null);
  };

  const pharmaciesForType = (anvisaType: string) =>
    (pharmacies ?? []).filter((p) => !anvisaType || (p.controlledTypes ?? []).includes(anvisaType));

  const sncrFlags = useMemo(() => {
    const m = new Map<string, string>();
    (emitResult?.sncrAlerts ?? []).forEach((a) => m.set(a.controlledType, a.status));
    return m;
  }, [emitResult]);

  const allFormulas = useMemo(() => {
    const ids = new Set(FORMULAS.map((f) => f.id));
    const extras = (dbFormulas ?? []).filter((f) => !ids.has(f.id));
    return [...FORMULAS, ...extras];
  }, [dbFormulas]);

  const stats = useMemo(() => {
    const s: Record<string, number> = { all: allFormulas.length };
    allFormulas.forEach((f) => {
      s[f.cat] = (s[f.cat] || 0) + 1;
    });
    return s;
  }, [allFormulas]);

  const filtered = useMemo(
    () =>
      allFormulas.filter((f) => {
        const mc = activeCategory === "all" || f.cat === activeCategory;
        const ms =
          !search ||
          f.name.toLowerCase().includes(search.toLowerCase()) ||
          f.body.toLowerCase().includes(search.toLowerCase());
        return mc && ms;
      }),
    [activeCategory, search, allFormulas],
  );

  const addFormula = (f: FormulaSeed) => {
    setSelected((prev) => {
      if (prev.find((s) => s.id === f.id)) return prev;
      const { ativos, tomadas } = parseBody(f.body);
      return [...prev, { id: f.id, cat: f.cat, name: f.name, ativos, tomadas, preco: getPrecoMedio(f) }];
    });
    recolherCatalogo();
    setPreviewPlans(null);
    setEmitResult(null);
  };
  // Protocolos: conjunto de fórmulas adicionado de uma vez (mesmo comportamento da tela Prescrição).
  const { salvos: protocolosSalvos, salvar: salvarProtocolo, remover: removerProtocolo } = useProtocolosSalvos();
  const allProtocolos: Protocolo[] = [...PROTOCOLOS_SEED, ...protocolosSalvos];
  const addProtocolo = (p: Protocolo) => {
    setSelected((prev) => {
      const next = [...prev];
      for (const id of p.formulaIds) {
        const f = allFormulas.find((x) => x.id === id);
        if (!f || next.find((s) => s.id === f.id)) continue;
        const { ativos, tomadas } = parseBody(f.body);
        next.push({ id: f.id, cat: f.cat, name: f.name, ativos, tomadas, preco: getPrecoMedio(f) });
      }
      return next;
    });
    recolherCatalogo();
    setPreviewPlans(null);
    setEmitResult(null);
  };
  // Prescrição Modelo: só preenche o rascunho com fórmulas JÁ existentes no catálogo
  // (posologia do próprio catálogo). Não emite, não assina, não envia.
  const PRESCRICAO_MODELO_IDS = [
    "lugol-5", "t3-10mcg", "t4-30mcg", "blend-tireoide-cafe", "ki-gotas", "ki-selenio-caps",
    "mio-inositol-500", "cabergolina-blend", "tamoxifeno-15", "raloxifeno-60", "silimarina-leve",
  ];
  const addPrescricaoModelo = () => {
    setSelected((prev) => {
      const next = [...prev];
      for (const id of PRESCRICAO_MODELO_IDS) {
        const f = allFormulas.find((x) => x.id === id);
        if (!f || next.find((s) => s.id === f.id)) continue;
        const { ativos, tomadas } = parseBody(f.body);
        next.push({ id: f.id, cat: f.cat, name: f.name, ativos, tomadas, preco: getPrecoMedio(f) });
      }
      return next;
    });
    setPreviewPlans(null);
    setEmitResult(null);
  };
  /** Ponte da comparação: leva ao editor DESTA tela os ativos mantidos, sem criar editor novo. Não emite nem envia. */
  const levarDaComparacao = (itens: FormulaParaEdicao[]) => {
    if (!itens.length) return;
    const novos: SelectedFormula[] = itens.map((it) => {
      const cat = allFormulas.find((f) => chaveTexto(f.name) === chaveTexto(it.name));
      const tomadas = parseBody((it.posologia ?? "").split(";").join("\n")).tomadas;
      return {
        id: cat?.id ?? `hist-${chaveTexto(it.name).replace(/[^a-z0-9]+/g, "-")}`,
        cat: cat?.cat ?? "historico", name: cat?.name ?? it.name, ativos: it.ativos, tomadas,
        preco: cat ? getPrecoMedio(cat) : 0,
      };
    });
    setSelected((prev) => {
      const next = [...prev];
      for (const n of novos) {
        const i = next.findIndex((x) => x.id === n.id);
        if (i >= 0) next[i] = n; else next.push(n);
      }
      return next;
    });
    setPreviewPlans(null);
    setEmitResult(null);
    const alvo = itens.findIndex((i) => i.foco);
    const idx = alvo >= 0 ? alvo : 0;
    setFocoPedido({ id: novos[idx].id, ativo: itens[idx].foco });
  };
  useEffect(() => {
    if (!focoPedido) return;
    const campos = Array.from(document.querySelectorAll<HTMLInputElement>(`input[data-ativos-id="${CSS.escape(focoPedido.id)}"]`));
    if (!campos.length) return;
    const alvo = (focoPedido.ativo && campos.find((c) => chaveTexto(c.value).includes(chaveTexto(focoPedido.ativo!)))) || campos[0];
    alvo.scrollIntoView({ behavior: "smooth", block: "center" });
    alvo.focus({ preventScroll: true });
    alvo.select();
    setFocoPedido(null);
  }, [focoPedido, selected]);

  const removeFormula = (id: string) => {
    setSelected((prev) => prev.filter((s) => s.id !== id));
    setPreviewPlans(null);
    setEmitResult(null);
  };
  const updateAtivos = (id: string, val: string) =>
    setSelected((prev) => prev.map((s) => (s.id === id ? { ...s, ativos: val } : s)));
  const updateTomada = (id: string, ti: number, field: keyof Tomada, val: string) =>
    setSelected((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const tomadas = s.tomadas.map((t, i) =>
          i === ti ? { ...t, [field]: field === "doses" ? Number(val) : val, raw: undefined } : t,
        );
        return { ...s, tomadas };
      }),
    );
  const addTomada = (id: string) =>
    setSelected((prev) =>
      prev.map((s) => (s.id === id ? { ...s, tomadas: [...s.tomadas, { doses: 1, via: "VO", periodo: "", hora: "" }] } : s)),
    );
  const removeTomada = (id: string, ti: number) =>
    setSelected((prev) => prev.map((s) => (s.id === id ? { ...s, tomadas: s.tomadas.filter((_, i) => i !== ti) } : s)));

  const buildItems = (): PrescriptionItemInput[] =>
    selected.map((f) => {
      const r = getRoute(f.id);
      const vias = [...new Set(f.tomadas.map((t) => t.via).filter(Boolean))].join(", ");
      const periodos = f.tomadas.map((t) => t.periodo).filter(Boolean).join("; ");
      const doses = f.tomadas
        .map((t) => `${t.doses}${t.hora ? ` (${t.hora})` : ""}`)
        .filter(Boolean)
        .join("; ");
      return {
        name: f.name,
        ativos: f.ativos,
        posologia: f.tomadas.map(tomadaToText).join("; "),
        dose: doses || null,
        via: vias || null,
        periodo: periodos || null,
        category: f.cat,
        internalColor: r.internalColor || null,
        isControlled: r.isControlled,
        anvisaType: r.isControlled ? r.anvisaType || null : null,
        pharmacyId: r.pharmacyId ?? defaultPharmacyId ?? null,
      };
    });

  const buildLegacyFormulaPayload = () =>
    selected.map((formula) => ({
      nome: formula.name,
      ativos: formula.ativos,
      posologia: formula.tomadas.map(tomadaToText).join("; ") || undefined,
      via: [...new Set(formula.tomadas.map((tomada) => tomada.via).filter(Boolean))].join(", ") || "VO",
    }));

  const validateRouting = (requirePharmacy: boolean): string | null => {
    for (const f of selected) {
      const r = getRoute(f.id);
      if (r.isControlled && !r.anvisaType) return `Selecione o tipo Anvisa do controlado em "${f.name}".`;
      const pid = r.pharmacyId ?? defaultPharmacyId ?? null;
      if (requirePharmacy && !pid)
        return "Selecione a farmácia de cada fórmula (ou defina a farmácia padrão).";
      if (r.isControlled && r.anvisaType && pid) {
        const ph = (pharmacies ?? []).find((p) => p.id === pid);
        if (ph && !(ph.controlledTypes ?? []).includes(r.anvisaType))
          return `A farmácia "${ph.name}" não atende o controlado ${r.anvisaType} (fórmula "${f.name}").`;
      }
    }
    return null;
  };

  const handleEmitirMotorUnico = async () => {
    setEmitirMotorUnicoLoading(true);
    try {
      const r = await fetch(`${BASE}/api/receituario/emitir-prescricao`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("collab_token") ?? ""}` },
        body: JSON.stringify({
          clientId,
          formulas: buildLegacyFormulaPayload(),
          tipoReceita: "especial",
        }),
      });
      const d = await r.json() as { ok?: boolean; driveUrl?: string };
      if (d.ok) {
        alert(`Receituário emitido com sucesso!${d.driveUrl ? " Salvo no Drive." : ""}`);
      } else {
        alert("Erro ao emitir receituário. Verifique os logs.");
      }
    } catch (e) {
      alert(`Erro de conexão: ${String(e)}`);
    } finally {
      setEmitirMotorUnicoLoading(false);
    }
  };

  const handleGerarPdfVisual = async () => {
    setGerarPdfVisualLoading(true);
    try {
      const r = await fetch(`${BASE}/api/receituario/emitir-cliente`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("collab_token") ?? ""}` },
        body: JSON.stringify({
          clientId,
          formulas: buildLegacyFormulaPayload(),
          tipoReceita: "especial",
        }),
      });
      const d = await r.json() as { ok?: boolean; driveUrl?: string };
      if (d.ok) {
        alert(`PDF Visual gerado!${d.driveUrl ? " Salvo no Drive." : ""}`);
      } else {
        alert("Erro ao gerar PDF Visual. Verifique os logs.");
      }
    } catch (e) {
      alert(`Erro de conexão: ${String(e)}`);
    } finally {
      setGerarPdfVisualLoading(false);
    }
  };

  const handlePreview = () => {
    setEmitResult(null);
    const err = validateRouting(false);
    if (err) {
      toast({ title: err, variant: "destructive" });
      return;
    }
    previewMutation.mutate({ data: { items: buildItems() } });
  };

  /** Prévia: gera um PDF de teste (sem validade, não emite, não envia) e abre numa nova aba. */
  const handlePreviewPdf = async () => {
    if (previaLoading) return;
    const err = validateRouting(false);
    if (err) { toast({ title: err, variant: "destructive" }); return; }
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    setPreviaLoading(true);
    try {
      const headers = { Authorization: `Bearer ${getCollabToken() ?? ""}` };
      const r = await fetch(`${BASE}/api/clinical-demonstrations/${clientId}`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "prescricao", prescriptionItems: buildItems() }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.id) throw new Error(d?.error || "Não foi possível gerar a prévia.");
      const pdf = await fetch(`${BASE}/api/clinical-demonstrations/${clientId}/${d.id}`, { headers });
      if (!pdf.ok) throw new Error("A prévia foi gerada, mas não pôde ser aberta.");
      const url = URL.createObjectURL(await pdf.blob());
      if (!tab) { URL.revokeObjectURL(url); throw new Error("Permita abrir uma nova aba para ver a prévia."); }
      tab.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      tab?.close();
      toast({ title: "Prévia indisponível", description: safeClinicalErrorMessage(e), variant: "destructive" });
    } finally {
      setPreviaLoading(false);
    }
  };

  /** Depois de emitir: envia o PDF já emitido aos destinos marcados. Falha ou incerteza nunca repete sozinha. */
  const encaminharAposEmitir = async (res: EmitResult, alvos: DestinoEmissao[]) => {
    const token = getCollabToken();
    const itens: Array<{ titulo: string; linhas: Array<{ ok: boolean; texto: string }> }> = [];
    setEnvioAuto({ enviando: true, itens });
    if (res.signatureStatus === "unsigned_expired") {
      setEnvioAuto({ enviando: false, itens: [{ titulo: "Envio não realizado", linhas: [{ ok: false, texto: "A prescrição foi gerada sem assinatura digital. Nada foi enviado; exige assinatura manual." }] }] });
      return;
    }
    const canais = alvos.filter((d) => d !== "DRIVE");
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` };
    for (const rec of res.recipes) {
      const linhas: Array<{ ok: boolean; texto: string }> = [];
      if (canais.length) {
        try {
          const r = await fetch(`${BASE}/api/clinical-documents/resend`, {
            method: "POST", headers,
            body: JSON.stringify({ clientId, documentType: "prescricao", documentId: rec.id, channels: canais, confirmed: true, operationKey: crypto.randomUUID() }),
          });
          const d = await r.json().catch(() => null);
          if (!r.ok) throw new Error(d?.error || "O servidor não confirmou o envio.");
          for (const x of (d?.results ?? []) as Array<{ channel: DestinoEmissao; state: string; error?: string }>) {
            const dest = contatos[x.channel as CanalEnvio];
            const aceito = x.state === "provider_accepted";
            const quem = x.channel === "EMAIL" ? `ao e-mail ${dest ?? ""}` : x.channel === "TELEGRAM" ? `ao Telegram ${dest ?? ""}` : `ao número ${dest ?? ""}`;
            linhas.push({
              ok: aceito,
              texto: aceito
                ? `PDF, documento encaminhado ${quem}`.trim()
                : `${NOME_DESTINO[x.channel] ?? x.channel}: não encaminhado. ${x.error || (x.state === "unknown" ? "Resultado incerto; confira o histórico antes de repetir." : x.state)}`,
            });
          }
        } catch (e) {
          linhas.push({ ok: false, texto: `Envio: ${e instanceof Error ? e.message : "falha"}. Confira o histórico antes de repetir.` });
        }
      }
      if (alvos.includes("DRIVE")) {
        try {
          const r = await fetch(`${BASE}/api/clinical-documents/archive-folder`, {
            method: "POST", headers, body: JSON.stringify({ clientId, documentType: "prescricao", documentId: rec.id, confirmed: true }),
          });
          const d = await r.json().catch(() => null);
          if (!r.ok) throw new Error(d?.error || "O servidor não confirmou o arquivamento.");
          linhas.push({ ok: true, texto: `PDF, documento ${d.estado === "ja_estava" ? "já estava" : "guardado"} na pasta ${d.pasta ?? "do cliente"}`.trim() });
        } catch (e) {
          linhas.push({ ok: false, texto: `Drive: ${e instanceof Error ? e.message : "falha"}` });
        }
      }
      itens.push({ titulo: rec.title, linhas });
      setEnvioAuto({ enviando: true, itens: [...itens] });
    }
    setEnvioAuto({ enviando: false, itens: [...itens] });
  };

  const handleEmit = (signatureMode: "signed" | "unsigned_expired" = "signed", enviarPara: DestinoEmissao[] = []) => {
    if (draft.pending || emitMutation.isPending) return;
    if (!identity.data?.canPrescribe || identity.isFetching || identity.isError) {
      toast({ title: "Identidade clínica pendente", description: identity.data?.issue ?? identity.error?.message, variant: "destructive" });
      return;
    }
    if (!client?.name?.trim()) {
      toast({ title: "Cliente sem nome — não é possível emitir", variant: "destructive" });
      return;
    }
    const err = validateRouting(true);
    if (err) {
      toast({ title: err, variant: "destructive" });
      return;
    }
    const snapshot = draft.value;
    emitMutation.mutate({
      data: {
        signatureMode,
        clientId,
        clientName: client.name.trim(),
        clientCpf: client.cpf || null,
        clientPhone: client.phone || null,
        clientEmail: client.email || null,
        professionalId: identity.data.professional.id,
        durationDays: duracao || null,
        cid: cid || null,
        items: buildItems(),
      },
    }, { onSuccess: res => {
      if (Array.isArray(res.recipes) && res.recipes.length) {
        draft.complete(snapshot);
        if (enviarPara.length) { void encaminharAposEmitir(res as EmitResult, enviarPara); }
        else setEnvioAuto(null);
      }
    } });
  };

  const handleSubmitForReview = () => {
    if (draft.pending || createApproval.isPending || !identity.data?.canPreparePrescription || !draft.isCurrent()) return;
    const payload = { durationDays: duracao || null, cid: cid || null, items: buildItems() };
    if (!payload.items.length) {
      toast({ title: "Inclua ao menos uma fórmula antes de enviar para revisão.", variant: "destructive" });
      return;
    }
    const fingerprint = JSON.stringify(payload);
    if (!requestKeyRef.current || requestKeyRef.current.fingerprint !== fingerprint) {
      requestKeyRef.current = { fingerprint, key: `rx:${crypto.randomUUID()}` };
    }
    const snapshot = draft.value;
    createApproval.mutate({ data: {
      requestKey: requestKeyRef.current.key,
      kind: "prescricao",
      clientId,
      payload,
    } }, {
      onSuccess: () => {
        if (!draft.isCurrent()) return;
        requestKeyRef.current = null;
        setApprovalQueued(true);
        draft.complete(snapshot);
        void queryClient.invalidateQueries({ queryKey: getListClinicalApprovalsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getCountClinicalApprovalsQueryKey() });
        toast({ title: "Prescrição enviada para conferência", description: "O médico responsável revisará e emitirá sob a própria identidade." });
      },
      onError: error => toast({ title: "Não foi possível enviar para conferência", description: `${safeClinicalErrorMessage(error)} — o rascunho foi preservado.`, variant: "destructive" }),
    });
  };

  const idade = client?.birthDate
    ? Math.floor((Date.now() - new Date(client.birthDate).getTime()) / 31557600000)
    : 0;
  const totalInterno = useMemo(() => selected.reduce((sum, s) => sum + (s.preco || 0), 0), [selected]);

  const inputCls =
    "concave-3d rounded-md bg-transparent px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-[#c2a05a]/40";

  // ---- Estados de carregamento / erro do cliente + catálogo ----
  if (clientLoading || formulasLoading) {
    return (
      <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando prescrição…
      </div>
    );
  }
  if (clientError) {
    return (
      <div className="bevel-3d flex items-center justify-between gap-2 px-3 py-3 text-sm text-destructive">
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" /> {identity.error?.message ?? "Não foi possível validar a identidade clínica."}
        </span>
        <button
          type="button"
          onClick={() => void refetchClient()}
          className="btn-3d-soft rounded px-2 py-1 text-xs font-semibold uppercase"
        >
          Tentar novamente
        </button>
      </div>
    );
  }
  if (formulasError) {
    return (
      <div className="bevel-3d flex items-center justify-between gap-2 px-3 py-3 text-sm text-destructive">
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 flex-shrink-0" /> Falha ao carregar o catálogo de fórmulas.
        </span>
        <button
          type="button"
          onClick={() => void refetchFormulas()}
          className="btn-3d-soft rounded px-2 py-1 text-xs font-semibold uppercase"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  return (
    <div className="cockpit-prescricao-visual space-y-4">
      <fieldset disabled={emitMutation.isPending || previewMutation.isPending || createApproval.isPending} className="min-w-0">
        <ClinicalDraftNotice draft={draft} identity={identity} />
      </fieldset>
      {approvalQueued && <p role="status" className="bevel-3d px-3 py-2 text-sm text-emerald-800">Solicitação registrada para revisão do médico responsável. Nenhuma mensagem foi enviada.</p>}
      {emitMutation.isError && <p role="alert" className="text-sm text-destructive">Falha ao emitir: {safeClinicalErrorMessage(emitMutation.error)}</p>}
      {!draft.pending && <fieldset disabled={emitMutation.isPending || previewMutation.isPending || createApproval.isPending} className="min-w-0 space-y-4">
      <ClinicalIdentityPanel
        identity={identity}
        allowUnsignedPrescription
        ocultarQuandoNormal
        canGenerateUnsigned={buildItems().length > 0 && !draft.pending}
        unsignedGenerationPending={emitMutation.isPending}
        onGenerateUnsigned={() => handleEmit("unsigned_expired")}
      />
      {/* Cabeçalho do paciente (prefil) + duração/CID */}
      <div className="screen-3d rounded-md p-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Paciente</p>
        <div className="mt-1 text-lg font-semibold text-foreground">{client?.name ? tituloProprio(client.name) : ""}</div>
        <div className="text-xs text-muted-foreground">
          {[client?.cpf ? `CPF ${client.cpf}` : null, idade ? `${idade} anos` : null, client?.phone, client?.email]
            .filter(Boolean)
            .join(" · ") || "sem dados de contato"}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="concave-3d flex items-center gap-2 rounded-md px-3 py-1.5">
            <label className="whitespace-nowrap text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              Duração:
            </label>
            <input
              type="number"
              className={`w-20 ${inputCls}`}
              value={duracao}
              onChange={(e) => setDuracao(e.target.value)}
            />
            <span className="text-xs text-muted-foreground">dias</span>
          </div>
          <input
            className={`min-w-[220px] flex-1 ${inputCls}`}
            placeholder="CID (ex: N484 + E291 + F90)"
            value={cid}
            onChange={(e) => setCid(e.target.value)}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={addPrescricaoModelo}
            data-testid="button-prescricao-modelo"
            className="btn-3d-soft flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold"
            style={{ color: GOLD }}
          >
            <FileText className="h-4 w-4" />
            Prescrição Modelo
          </button>
        </div>
      </div>

      <div className="space-y-4" data-testid="bloco-prescricao">
      <div className="grid gap-4">
        {/* Catálogo e Protocolos — mesmo visual da tela Prescrição (menu) */}
        <section className="panel-3d min-w-0 space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="bevel-3d inline-flex items-center gap-2 px-3 py-1.5 text-sm font-bold uppercase tracking-widest text-primary">
              <FileText className="h-4 w-4" /> Catálogo e Protocolos
            </h3>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {leftTab === "cat" ? `${filtered.length} disponíveis` : `${allProtocolos.length} protocolos`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Search className="absolute left-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                className={`w-full pl-9 ${inputCls}`}
                placeholder="Buscar fórmula, ativo ou protocolo…"
                value={search}
                data-testid="busca-catalogo"
                onChange={(e) => { setSearch(e.target.value); setLeftTab("cat"); }}
              />
            </div>
            <button
              type="button" aria-expanded={catalogoAberto} data-testid="explorar-categorias"
              onClick={() => setCatalogoAberto((v) => !v)}
              className={`${catalogoAberto ? "btn-3d-apertado" : "btn-3d-soft"} flex items-center gap-2 !rounded-[3px] px-4 py-2 text-xs font-bold uppercase tracking-wide`}
            >
              <Layers className="h-4 w-4" /> Explorar categorias
            </button>
          </div>
          {(catalogoAberto || search.trim() !== "") && (
          <div className="space-y-3">
          <div className="concave-3d grid max-w-md grid-cols-2 gap-1 p-1">
            <button
              onClick={() => setLeftTab("cat")}
              className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-sm font-semibold transition ${leftTab === "cat" ? "btn-3d-soft" : "text-muted-foreground"}`}
            >
              <FileText className="h-4 w-4" /> Categorias
            </button>
            <button
              onClick={() => setLeftTab("proto")}
              className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-sm font-semibold transition ${leftTab === "proto" ? "btn-3d-soft" : "text-muted-foreground"}`}
            >
              <Layers className="h-4 w-4" /> Protocolos
            </button>
          </div>
          {leftTab === "cat" ? (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setActiveCategory("all")}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${activeCategory === "all" ? "btn-3d" : "btn-3d-soft"}`}
                >
                  <FileText className="h-3.5 w-3.5" /> Todas <span className="font-mono opacity-70">{stats.all}</span>
                </button>
                {CATEGORIES.map((c) => {
                  const Icon = c.icon;
                  const n = stats[c.id] || 0;
                  if (!n) return null;
                  const active = activeCategory === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => setActiveCategory(c.id)}
                      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${active ? "btn-3d" : "btn-3d-soft"}`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[150px] truncate">{c.label}</span>
                      <span className="font-mono opacity-70">{n}</span>
                    </button>
                  );
                })}
              </div>
              <div className="grid max-h-[420px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
                {filtered.map((f) => {
                  const cat = CATEGORIES.find((c) => c.id === f.cat);
                  const isSel = !!selected.find((s) => s.id === f.id);
                  return (
                    <div key={f.id} className={`panel-3d-sub flex flex-col p-3 ${isSel ? "panel-3d-active" : ""}`}>
                      <div className="min-w-0 flex-1">
                        {cat && (
                          <span className="rounded-sm bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                            {cat.label}
                          </span>
                        )}
                        <h4 className="mt-1 text-sm font-semibold text-foreground">{f.name}</h4>
                        <p className="mt-1 line-clamp-2 font-mono text-[11px] text-muted-foreground">
                          {f.body.split("\n").slice(0, 2).join(" • ")}
                        </p>
                        <span
                          className="mt-1.5 inline-flex items-center gap-1 rounded-sm border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-700"
                          title="Valor médio de mercado — uso interno, não aparece para o cliente"
                        >
                          ≈ {formatBRL(getPrecoMedio(f))} <span className="font-sans tracking-wide">INTERNO</span>
                        </span>
                      </div>
                      <button
                        onClick={() => (isSel ? removeFormula(f.id) : addFormula(f))}
                        className={`mt-2.5 flex w-full items-center justify-center gap-1 rounded-md px-3 py-2 text-xs font-semibold ${isSel ? "btn-3d-soft" : "btn-3d"}`}
                      >
                        {isSel ? (
                          <>
                            <CheckCircle2 className="h-4 w-4" /> Incluída
                          </>
                        ) : (
                          <>
                            <Plus className="h-4 w-4" /> Adicionar
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
                {filtered.length === 0 && (
                  <p className="col-span-full py-8 text-center text-sm text-muted-foreground">Nenhuma fórmula encontrada.</p>
                )}
              </div>
            </>
          ) : (
            <div className="grid max-h-[560px] grid-cols-1 gap-3 overflow-y-auto pr-1">
              <p className="px-1 text-xs text-muted-foreground">Clique para adicionar o conjunto inteiro à receita.</p>
              {allProtocolos.map((p) => (
                <div key={p.id} className="panel-3d-sub p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Layers className="h-4 w-4 text-primary" /> {p.nome}
                    </h4>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {p.id.startsWith("db-") && (
                        <button
                          onClick={() => void removerProtocolo(p.id)}
                          title="Remover da minha lista"
                          className="p-1 text-destructive hover:opacity-80"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => addProtocolo(p)}
                        className="btn-3d flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold"
                      >
                        <Plus className="h-3.5 w-3.5" /> Adicionar
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    {p.formulaIds
                      .map((id) => allFormulas.find((f) => f.id === id)?.name)
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                </div>
              ))}
            </div>
          )}
          </div>
          )}
        </section>

        {/* Receita selecionada + roteamento + emissão */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h3 className="mr-auto flex items-center gap-2 text-sm font-bold uppercase tracking-widest" style={{ color: GOLD }}>
              <FileSignature className="h-4 w-4" /> Receita ({selected.length})
            </h3>
            {selected.length > 0 && (
              <button
                onClick={() => void salvarProtocolo(selected.map((s) => s.id))}
                className="flex items-center gap-1 text-xs font-semibold text-primary hover:opacity-80"
              >
                <FolderPlus className="h-4 w-4" /> Salvar protocolo
              </button>
            )}
            {selected.length > 0 && (
              <button
                onClick={() => {
                  if (draft.discard()) {
                    setPreviewPlans(null);
                    setEmitResult(null);
                  }
                }}
                className="flex items-center gap-1 text-xs font-semibold text-destructive hover:opacity-80"
              >
                <Trash2 className="h-3.5 w-3.5" /> Descartar rascunho
              </button>
            )}
          </div>

          {selected.length === 0 ? (
            <div className="concave-3d flex items-center justify-center rounded-md py-10 text-center text-sm text-muted-foreground">
              Busque uma fórmula acima ou abra "Explorar categorias".
            </div>
          ) : (
            <div className="space-y-3">
              {selected.map((f, idx) => (
                <div key={f.id} className="panel-3d-sub overflow-hidden rounded-md">
                  <div className="concave-3d flex items-center justify-between gap-2 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-xs font-bold text-muted-foreground">#{idx + 1}</span>
                      <span className="truncate text-sm font-semibold text-foreground">{f.name}</span>
                    </div>
                    <button onClick={() => removeFormula(f.id)} className="text-destructive hover:opacity-80">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="space-y-3 p-3">
                    <div>
                      <label className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                        Ativos
                      </label>
                      <AtivosLinhas formulaId={f.id} valor={f.ativos} onChange={(v) => updateAtivos(f.id, v)} />
                    </div>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                          <Clock className="h-3.5 w-3.5" />
                          Tomadas
                        </label>
                        <button
                          onClick={() => addTomada(f.id)}
                          className="flex items-center gap-1 text-xs font-semibold"
                          style={{ color: GOLD }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Tomada
                        </button>
                      </div>
                      <div className="overflow-x-auto">
                       <div className="min-w-[780px] space-y-2">
                        <div className="grid grid-cols-12 items-center gap-1.5 px-2 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                          <span className="col-span-1 text-center">Qtd</span>
                          <span className="col-span-1">Via</span>
                          <span className="col-span-3">Período</span>
                          <span className="col-span-4">Orientação</span>
                          <span className="col-span-2 text-center">Sugestão de horário</span>
                          <span className="col-span-1" />
                        </div>
                        {f.tomadas.map((t, ti) => (
                          <div key={ti} className="concave-3d grid grid-cols-12 items-center gap-1.5 rounded-md p-2">
                            <select
                              aria-label="Quantidade de doses"
                              value={t.doses}
                              onChange={(e) => updateTomada(f.id, ti, "doses", e.target.value)}
                              className={`col-span-1 text-center font-mono !px-1 !py-2 ${inputCls}`}
                            >
                              {[1, 2, 3, 4, 5, 6].map((n) => (
                                <option key={n} value={n} className="bg-background text-foreground">
                                  {n}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Via"
                              value={t.via || "VO"}
                              onChange={(e) => updateTomada(f.id, ti, "via", e.target.value)}
                              className={`col-span-1 !px-1 !py-2 ${inputCls}`}
                            >
                              {VIAS.map((v) => (
                                <option key={v} value={v} className="bg-background text-foreground">
                                  {v}
                                </option>
                              ))}
                            </select>
                            <input
                              aria-label="Período"
                              list="cockpit-periodos-list"
                              value={t.periodo}
                              onChange={(e) => updateTomada(f.id, ti, "periodo", e.target.value)}
                              placeholder="Período…"
                              className={`col-span-3 !px-2 !py-2 ${inputCls}`}
                            />
                            <input
                              aria-label="Orientação"
                              list="cockpit-orientacoes-list"
                              value={t.orientacao ?? ""}
                              onChange={(e) => updateTomada(f.id, ti, "orientacao", e.target.value)}
                              placeholder="Ex.: 10 minutos antes do almoço"
                              className={`col-span-4 !px-2 !py-2 ${inputCls}`}
                            />
                            <input
                              aria-label="Sugestão de horário"
                              value={t.hora}
                              onChange={(e) => updateTomada(f.id, ti, "hora", e.target.value)}
                              placeholder="14h"
                              className={`col-span-2 text-center font-mono !px-1 !py-2 ${inputCls}`}
                            />
                            <button
                              type="button"
                              aria-label="Remover tomada"
                              onClick={() => removeTomada(f.id, ti)}
                              className="col-span-1 flex justify-center text-destructive hover:opacity-80"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                       </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <datalist id="cockpit-orientacoes-list">
            {ORIENTACOES.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
          <datalist id="cockpit-periodos-list">
            {PERIODOS.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>

          {selected.length > 0 && (
            <div className="concave-3d flex items-center justify-between gap-2 rounded-md px-3 py-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Total estimado — uso interno
              </span>
              <span className="font-mono text-base font-bold" style={{ color: GOLD }}>
                {formatBRL(totalInterno)}
              </span>
            </div>
          )}

          {/* O documento de teste foi substituído pelo botão "Prévia em PDF" do painel de emissão. */}
          {/* Camadas horizontais abaixo das fórmulas: nada fica ao lado nem cruza outro painel. */}
        </div>
      </div>
      <PainelRecolhivel titulo="Prescrição e Envio" testId="painel-emissao">
        {selected.length === 0 && !emitResult && !envioAuto && (
          <p className="concave-3d !rounded-[3px] px-3 py-3 text-sm text-muted-foreground" role="status">Adicione fórmulas acima.</p>
        )}
          {/* Roteamento para farmácias + emissão */}
          {selected.length > 0 && (
            <div className="space-y-3" data-testid="roteamento-farmacias">

              {!pharmacies?.length ? (
                <div className="bevel-3d flex items-center gap-2 rounded-md px-3 py-2 text-xs text-amber-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Nenhuma farmácia cadastrada. Cadastre em Farmácias antes de emitir.
                </div>
              ) : (
                <>

                  <div className="space-y-2">
                    {selected.map((f, idx) => {
                      const r = getRoute(f.id);
                      const recipe = r.isControlled ? recipeTypeForControlledClass(r.anvisaType) : null;
                      const sncrFlag = r.isControlled && r.anvisaType ? sncrFlags.get(r.anvisaType) : undefined;
                      const trocando = farmaciaAberta.includes(f.id) || r.pharmacyId != null;
                      return (
                        <div key={f.id} className="panel-3d-sub !rounded-[3px] px-3 py-2" data-testid={`rota-${f.id}`}>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <span className="flex min-w-0 basis-full items-center gap-2 sm:basis-auto sm:flex-1">
                              <span className="font-mono text-xs font-bold text-muted-foreground">#{idx + 1}</span>
                              <span className="truncate text-sm font-semibold text-foreground">{f.name}</span>
                            </span>
                            {trocando ? (
                              <select
                                aria-label="Farmácia desta fórmula"
                                className="concave-3d max-w-[200px] !rounded-[2px] bg-transparent px-2 py-1.5 text-xs text-foreground"
                                value={r.pharmacyId ?? ""}
                                onChange={(e) => setRoute(f.id, { pharmacyId: e.target.value ? Number(e.target.value) : null })}
                              >
                                <option value="" className="bg-background text-foreground">Farmácia padrão</option>
                                {(r.isControlled && r.anvisaType ? pharmaciesForType(r.anvisaType) : pharmacies).map((p) => (
                                  <option key={p.id} value={p.id} className="bg-background text-foreground">{p.name}</option>
                                ))}
                              </select>
                            ) : (
                              <button type="button" className="text-xs font-semibold underline underline-offset-2" style={{ color: GOLD }}
                                onClick={() => setFarmaciaAberta((v) => [...v, f.id])}>Alterar farmácia</button>
                            )}
                            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-foreground">
                              <input type="checkbox" checked={r.isControlled} onChange={(e) => setRoute(f.id, { isControlled: e.target.checked })} className="h-4 w-4 accent-amber-500" />
                              <ShieldAlert className="h-3.5 w-3.5 text-amber-700" />
                              Controlado
                            </label>
                            <span className="flex items-center gap-1.5">
                              <Layers className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                              <select
                                aria-label="Cor interna"
                                className="concave-3d !rounded-[2px] bg-transparent px-2 py-1.5 text-xs text-foreground"
                                value={r.internalColor}
                                onChange={(e) => setRoute(f.id, { internalColor: e.target.value })}
                              >
                                {INTERNAL_COLORS.map((c) => (
                                  <option key={c.value} value={c.value} className="bg-background text-foreground">{c.value ? c.label : "Cor interna"}</option>
                                ))}
                              </select>
                              {r.internalColor && (
                                <span className="h-3.5 w-3.5 shrink-0 rounded-[2px] border border-input" style={{ background: INTERNAL_COLORS.find((c) => c.value === r.internalColor)?.hex }} />
                              )}
                            </span>
                          </div>
                          {r.isControlled && (
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <select
                                aria-label="Tipo Anvisa"
                                className="field-engraved min-w-[180px] !rounded-[2px] border border-amber-400/40 bg-transparent px-2 py-1.5 text-xs text-foreground"
                                value={r.anvisaType}
                                onChange={(e) => setRoute(f.id, { anvisaType: e.target.value })}
                              >
                                <option value="" className="bg-background text-foreground">Tipo Anvisa…</option>
                                {ANVISA_CONTROLLED_CLASSES.map((c) => (
                                  <option key={c.value} value={c.value} className="bg-background text-foreground">{c.label}</option>
                                ))}
                              </select>
                              {recipe && (
                                <span className="shrink-0 rounded-sm border px-1.5 py-1 text-[10px] font-bold" style={{ background: recipe.color, color: "#0f172a", borderColor: "#cbd5e1" }}>{recipe.colorName}</span>
                              )}
                              {sncrFlag && (
                                <span className="flex shrink-0 items-center gap-1 rounded-sm border border-amber-400/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                                  <AlertTriangle className="h-3 w-3" />
                                  {sncrFlag === "low" ? "SNCR ACABANDO" : sncrFlag === "exhausted" ? "SNCR ESGOTADO" : "SEM INTERVALO SNCR"}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                </>
              )}
            </div>
          )}

                  {/* Prévia */}
                  {previewPlans && !emitResult && (
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-bold uppercase tracking-wide" style={{ color: GOLD }}>
                        Prévia — {previewPlans.length} receita(s) será(ão) gerada(s)
                      </h4>
                      {previewPlans.map((plan, i) => (
                        <div key={i} className="panel-3d-sub flex items-start gap-3 rounded-md p-3">
                          {plan.anvisaColor ? (
                            <span
                              className="mt-0.5 h-3 w-3 shrink-0 rounded-[2px] border border-input"
                              style={{ background: plan.anvisaColor }}
                            />
                          ) : (
                            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground">{plan.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {plan.items.length} fórmula(s)
                              {plan.anvisaColorName ? ` · Receituário ${plan.anvisaColorName}` : ""}
                              {plan.needsSncr ? " · exige nº SNCR" : ""}
                              {plan.pharmacyId ? ` · ${pharmacies?.find((p) => p.id === plan.pharmacyId)?.name ?? "Farmácia"}` : ""}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {/* Resultado independe do formulário, que fica vazio após o sucesso. */}
                  {emitResult && (
                    <div className="space-y-3">
                      {emitResult.sncrAlerts.length > 0 && (
                        <div className="space-y-1">
                          {emitResult.sncrAlerts.map((a, i) => (
                            <div
                              key={i}
                              className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${a.status === "exhausted" ? "border-red-500/40 bg-red-500/10 text-red-700" : "border-amber-400/40 bg-amber-500/10 text-amber-700"}`}
                            >
                              <AlertTriangle className="h-4 w-4 shrink-0" />
                              {a.message}
                            </div>
                          ))}
                        </div>
                      )}

                      {emitResult.recipes.map((rec) => (
                        <div key={rec.id} className="bevel-3d flex flex-wrap items-center justify-between gap-2 !rounded-[3px] p-3">
                          <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">{rec.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {rec.anvisaColorName ? `Receituário ${rec.anvisaColorName}` : "Manipulação"}
                              {rec.sncrNumber ? ` · SNCR nº ${rec.sncrNumber}` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <PrescriptionPdfLink
                              href={`${BASE}${rec.pdfUrl}`}
                              className="flex items-center gap-1 text-xs font-semibold hover:underline"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Abrir PDF
                            </PrescriptionPdfLink>
                            {rec.driveWebViewLink && (
                              <a
                                href={rec.driveWebViewLink}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1 text-xs font-semibold hover:underline"
                                style={{ color: GOLD }}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Drive
                              </a>
                            )}
                          </div>
                        </div>
                      ))}

                      {emitResult.pharmacyDispatches.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide" style={{ color: GOLD }}>
                            <MessageSquare className="h-3.5 w-3.5" />
                            WhatsApp às farmácias
                          </h4>
                          {emitResult.pharmacyDispatches.map((d) => (
                            <div key={d.pharmacyId} className="bevel-3d flex flex-wrap items-center justify-between gap-2 !rounded-[3px] p-3">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-foreground">{d.pharmacyName}</p>
                                <p className="text-xs text-muted-foreground">
                                  {d.recipeCount} receita(s) · {d.sent ? "enviado automaticamente" : "envio manual"}
                                </p>
                              </div>
                              {d.whatsappLink && (
                                <a
                                  href={d.whatsappLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex shrink-0 items-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                                >
                                  <MessageSquare className="h-4 w-4" />
                                  Abrir WhatsApp
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {!emitResult && selected.length > 0 && !pharmacies?.length && (
                    <p className="concave-3d !rounded-[3px] px-3 py-3 text-xs text-muted-foreground" data-testid="emissao-vazia" role="status">Cadastre uma farmácia para liberar a emissão.</p>
                  )}
      </PainelRecolhivel>
      {(selected.length > 0 || envioAuto) && <div className="md:sticky md:bottom-0 md:z-30" data-testid="dock-envio">
        <div className="panel-3d-sub space-y-2 !rounded-[3px] p-2 shadow-lg">
          {selected.length > 0 && !!pharmacies?.length && (
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                      <Building2 className="h-3.5 w-3.5" />
                      Farmácia padrão:
                    </label>
                    <select
                      className="concave-3d rounded-md bg-transparent px-3 py-1.5 text-sm text-foreground"
                      value={defaultPharmacyId ?? ""}
                      onChange={(e) => changeDefaultPharmacy(e.target.value ? Number(e.target.value) : null)}
                    >
                      <option value="" className="bg-background text-foreground">
                        — selecione —
                      </option>
                      {pharmacies.map((p) => (
                        <option key={p.id} value={p.id} className="bg-background text-foreground">
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
          )}
                  {identity.data?.canPrescribe && selected.length > 0 && (
                    <DestinosEmissao clientId={clientId} marcados={destinos} onChange={setDestinos} disabled={emitMutation.isPending} onContatos={setContatos} />
                  )}
                  {envioAuto && (
                    <div className="bevel-3d space-y-2 !rounded-[3px] p-3 text-sm" role="status" data-testid="resultado-envio-emissao">
                      {envioAuto.enviando && <p className="text-xs font-bold">Enviando…</p>}
                      {envioAuto.itens.map((it, i) => (
                        <div key={i}>
                          <p className="font-semibold">{it.titulo}</p>
                          <ul className="space-y-0.5">
                            {it.linhas.map((l, j) => <li key={j} className={l.ok ? "text-emerald-800" : "font-bold text-destructive"}>{l.texto}</li>)}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2" data-testid="barra-emissao">
                    <button
                      onClick={() => void handlePreviewPdf()}
                      disabled={previaLoading || selected.length === 0 || !identity.data?.canPrescribe}
                      data-testid="button-previa-pdf"
                      className="mr-auto flex items-center gap-2 rounded-[2px] border border-current/30 px-3 py-2 text-xs font-semibold disabled:opacity-40"
                      style={{ color: GOLD }}
                    >
                      {previaLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                      {previaLoading ? "Gerando…" : "Visualizar PDF"}
                    </button>
                    {identity.data?.canPrescribe ? (
                      <>
                      <button
                        onClick={() => handleEmit("unsigned_expired")}
                        disabled={emitMutation.isPending || envioAuto?.enviando || identity.isFetching || identity.isError || selected.length === 0 || !pharmacies?.length}
                        data-testid="button-emit-unsigned"
                        className="btn-3d-soft flex items-center justify-center gap-2 !rounded-[2px] px-4 py-2 text-xs font-semibold disabled:opacity-40"
                      >
                        <FileSignature className="h-4 w-4" />
                        Gerar sem Assinar
                      </button>
                      <button
                        onClick={() => handleEmit()}
                        disabled={emitMutation.isPending || identity.isFetching || identity.isError || selected.length === 0 || !pharmacies?.length}
                        data-testid="button-emit-prescriptions"
                        className="btn-3d-soft flex items-center justify-center gap-2 !rounded-[2px] px-4 py-2 text-xs font-semibold disabled:opacity-40"
                        style={{ color: GOLD }}
                      >
                        {emitMutation.isPending && !envioAuto ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                        Apenas Emitir
                      </button>
                      <button
                        onClick={() => handleEmit("signed", destinos)}
                        disabled={emitMutation.isPending || envioAuto?.enviando || identity.isFetching || identity.isError || selected.length === 0 || !pharmacies?.length || destinos.length === 0}
                        data-testid="button-emit-and-send"
                        title={destinos.length === 0 ? "Marque ao menos um destino." : undefined}
                        className="btn-3d flex items-center justify-center gap-2 !rounded-[2px] px-5 py-2 text-sm font-bold disabled:opacity-40"
                      >
                        {emitMutation.isPending || envioAuto?.enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                        {emitMutation.isPending ? "Emitindo…" : envioAuto?.enviando ? "Enviando…" : "Assinar e Enviar"}
                      </button>
                      </>
                    ) : identity.data?.canPreparePrescription ? (
                      <button
                        onClick={handleSubmitForReview}
                        disabled={createApproval.isPending || identity.isFetching || identity.isError || selected.length === 0 || !pharmacies?.length}
                        data-testid="button-submit-prescription-review"
                        className="btn-3d flex items-center justify-center gap-2 !rounded-[2px] px-5 py-2 text-sm font-bold disabled:opacity-40"
                      >
                        {createApproval.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                        {createApproval.isPending ? "Enviando para revisão…" : "Enviar ao médico responsável"}
                      </button>
                    ) : null}
                  </div>
        </div>
      </div>}
      </div>
      <PainelRecolhivel titulo="Prescrições — Histórico" testId="painel-historico">
        <div className="flex gap-2">
          <button type="button" onClick={() => setAbaHistorico("emitidas")} data-testid="aba-emitidas"
            className={`${abaHistorico === "emitidas" ? "btn-3d-apertado" : "btn-3d-soft"} !rounded-[2px] px-4 py-2 text-xs font-bold uppercase tracking-wider`}>Emitidas</button>
          <button type="button" onClick={() => setAbaHistorico("comparar")} data-testid="aba-comparar"
            className={`${abaHistorico === "comparar" ? "btn-3d-apertado" : "btn-3d-soft"} !rounded-[2px] px-4 py-2 text-xs font-bold uppercase tracking-wider`}>Comparar</button>
          <div id="slot-gerar-prescricao" className="ml-auto" />
        </div>
        {abaHistorico === "emitidas"
          ? <PrescricoesEmitidas fixo embutido clientId={clientId} emissionId={emitResult?.prescriptionId} />
          : <HistoricoReceitasExpandido clientId={clientId} onLevarParaEdicao={levarDaComparacao} />}
      </PainelRecolhivel>
      </fieldset>}
    </div>
  );
}
