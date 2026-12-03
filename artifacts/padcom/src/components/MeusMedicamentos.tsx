import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pill, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { BlocoAdesao, useAdesao } from "./AdesaoMedicacao";
// Mesmo modelo de prescrição do Cockpit: a posologia e a fórmula são lidas pelas MESMAS regras (nada reescrito aqui).
import { parseAtivosLines } from "@/pages/prescricao/data";

// MEUS MEDICAMENTOS & ROTINA (PaxCare, /area). Tudo vem de rotas token-bound
// (/area-paciente/medicacoes*); o paciente nunca informa o próprio id.
// Lei do lugar fixo: o formulário fica sempre no mesmo lugar, botões não mudam de texto nem de posição,
// e excluir é em dois passos com slot reservado ao lado (sem janela modal).
const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type Periodo = "jejum" | "manha" | "meio_manha" | "almoco" | "tarde" | "meio_tarde" | "noite" | "final_noite" | "ceia";
type Refeicao = "antes" | "com" | "apos" | "indiferente";
type Estado = "nao_validada" | "validada" | "recusada" | "encerrada";

// Espelho do motor de lembretes (MAPA_PERIODO): mesma ordem, mesma sigla, mesmo horário de início.
const REGUA: { k: Periodo; sigla: string; nome: string; hora: string }[] = [
  { k: "jejum", sigla: "JE", nome: "Jejum", hora: "05:00" },
  { k: "manha", sigla: "IM", nome: "Início da manhã", hora: "07:00" },
  { k: "meio_manha", sigla: "MM", nome: "Meio da manhã", hora: "09:00" },
  { k: "almoco", sigla: "AL", nome: "Almoço", hora: "11:00" },
  { k: "tarde", sigla: "IT", nome: "Início da tarde", hora: "13:30" },
  { k: "meio_tarde", sigla: "MT", nome: "Meio da tarde", hora: "16:00" },
  { k: "noite", sigla: "NO", nome: "Noite", hora: "18:00" },
  { k: "final_noite", sigla: "FN", nome: "Final da noite", hora: "20:00" },
  { k: "ceia", sigla: "CE", nome: "Ceia", hora: "22:30" },
];
const NOME_PERIODO = Object.fromEntries(REGUA.map((r) => [r.k, r.nome])) as Record<Periodo, string>;

const UNIDADES: { v: string; l: string }[] = [
  { v: "mg", l: "mg" }, { v: "mcg", l: "mcg" }, { v: "g", l: "g" }, { v: "mL", l: "mL" }, { v: "UI", l: "UI" },
  { v: "gotas", l: "gotas" }, { v: "comprimido", l: "comprimido(s)" }, { v: "capsula", l: "cápsula(s)" },
  { v: "sache", l: "sachê(s)" }, { v: "ampola", l: "ampola(s)" }, { v: "aplicacao", l: "aplicação(ões)" },
];
const REFEICOES: { v: Refeicao; l: string }[] = [
  { v: "antes", l: "Antes da refeição" }, { v: "com", l: "Junto com a refeição" },
  { v: "apos", l: "Após a refeição" }, { v: "indiferente", l: "Tanto faz" },
];
const ROTULO_UNIDADE = Object.fromEntries(UNIDADES.map((u) => [u.v, u.l])) as Record<string, string>;
const ROTULO_REFEICAO = Object.fromEntries(REFEICOES.map((r) => [r.v, r.l])) as Record<string, string>;

type Tomada = { qtd: number; via: string; periodo: Periodo; orientacao: string | null };
type TomadaForm = { qtd: string; via: string; periodo: Periodo | ""; orientacao: string };
const TOMADA_VAZIA: TomadaForm = { qtd: "1", via: "VO", periodo: "", orientacao: "" };
type Sinaleiro = { sigla: string; nome: string };
type Prescrita = {
  nome: string; ativos?: string | null; tomadas?: string[]; dose: string | null; via?: string | null; orientacao?: string | null;
  dataPrescricao?: string | null; sinaleiros?: Sinaleiro[]; observacao: string | null; periodos: string[];
  empresaId?: number | null; empresaNome?: string | null;
};
const VIAS: { v: string; l: string }[] = [
  { v: "VO", l: "VO — pela boca" }, { v: "SL", l: "SL — debaixo da língua" }, { v: "IM", l: "IM — injeção no músculo" },
  { v: "SC", l: "SC — injeção sob a pele" }, { v: "IV", l: "IV — na veia" }, { v: "Tópica", l: "Tópica — na pele" }, { v: "Nasal", l: "Nasal" },
];
type Propria = {
  id: number; nome: string; estado: Estado; pausada: boolean; doseValor: number | null; doseUnidade: string | null;
  refeicao: Refeicao | null; observacao: string | null; periodos: Periodo[]; motivoRecusa: string | null; via?: string | null; tomadas?: Tomada[];
};
type Clinica = { empresaId: number; nome: string; cidade: string | null; estado: string | null; consentido: boolean };
type Dados = { lembretePendente?: boolean; prescritas: Prescrita[]; proprias: Propria[]; clinicas: Clinica[]; consentimento: { versao: string; texto: string; hash: string } };

const ESTADO_TEXTO: Record<Estado, string> = {
  nao_validada: "Aguardando conferência da clínica",
  validada: "Conferido pela clínica",
  recusada: "Recusado pela clínica",
  encerrada: "Encerrado",
};

function fmtDose(v: number | null, u: string | null) {
  return v != null && u ? `${String(v).replace(".", ",")} ${ROTULO_UNIDADE[u] ?? u}` : "dose não informada";
}

// Horários-chave: UM DEBAIXO DO OUTRO, com sigla, nome por extenso e hora (a sigla sozinha não explica nada).
// Editável: cada linha é um botão (marcado = afundado + "✓" em slot fixo). Somente leitura: só as linhas marcadas.
function HorariosEmLinha({ valor, onChange, disabled }: { valor: Periodo[]; onChange?: (p: Periodo[]) => void; disabled?: boolean }) {
  const linhas = onChange ? REGUA : REGUA.filter((r) => valor.includes(r.k));
  return (
    <ul className="space-y-1.5" aria-label="Horários-chave do dia">
      {linhas.map((r) => {
        const on = valor.includes(r.k);
        const corpo = (
          <>
            <span className="w-9 shrink-0 text-center text-xs font-black text-accent">{r.sigla}</span>
            <span className="min-w-0 flex-1 text-left text-sm font-bold text-primary">{r.nome}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{r.hora}</span>
            {onChange && <span className="w-5 shrink-0 text-center text-base font-black text-accent" aria-hidden="true">{on ? "✓" : ""}</span>}
          </>
        );
        const cls = `w-full rounded-md min-h-[44px] px-3 flex items-center gap-3 ${on ? "concave-3d" : "bevel-3d"}`;
        return (
          <li key={r.k}>
            {onChange ? (
              <button type="button" disabled={disabled} aria-pressed={on} title={`${r.nome}: o aviso chega às ${r.hora}`} className={cls}
                onClick={() => onChange(on ? valor.filter((x) => x !== r.k) : [...valor, r.k])}>{corpo}</button>
            ) : (
              <div title={`${r.nome}: o aviso chega às ${r.hora}`} className={cls}>{corpo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// Mesmas cinco colunas da tomada no Cockpit: Qtd, Via, Período, Orientação, Sugestão de horário.
// Texto gravado pelo Cockpit (tomadaToText): "N dose(s) VIA – Período – Orientação – Sugestão: 14h".
function lerTomada(txt: string) {
  const [cabeca, ...resto] = txt.split("–").map((x) => x.trim()).filter(Boolean);
  const m = (cabeca ?? "").match(/^(\d+)\s*doses?\s*(\S+)?/i);
  let hora = "";
  const partes = resto.filter((x) => { const h = x.match(/^Sugest[ãa]o:?\s*(.+)$/i); if (h) { hora = h[1]!.trim(); return false; } return true; });
  return { qtd: m ? Number(m[1]) : 1, via: m?.[2] ?? "VO", periodo: partes[0] ?? "", orientacao: partes.slice(1).join(" – "), hora };
}

// Sugestão de horário = hora de início de cada período marcado (mesma régua do lembrete).
function sugestaoHorario(periodos: Periodo[]): string {
  const hs = REGUA.filter((r) => periodos.includes(r.k)).map((r) => `${r.nome} ${r.hora.replace(":", "h").replace(/h00$/, "h")}`);
  return hs.length ? hs.join(" · ") : "—";
}

// Fórmula prescrita: o título abre/fecha a fórmula inteira; as tomadas ficam uma debaixo da outra.
// "Avisos" = sinaleiros do lembrete (quem dispara a mensagem), não o horário da tomada.
function FormulaPrescrita({ p }: { p: Prescrita }) {
  const [aberta, setAberta] = useState(false);
  const tomadas = (p.tomadas ?? []).map(lerTomada);
  const sinais = p.sinaleiros ?? [];
  const { parsed } = parseAtivosLines(p.ativos?.trim() ?? "");
  const comDose = parsed.filter((x) => "dose" in x).length;
  const nSubst = comDose || (parsed.some((x) => "raw" in x) ? 1 : 0);
  return (
    <div className="concave-3d rounded-lg p-3 space-y-3" data-testid="formula-prescrita">
      <button type="button" aria-expanded={aberta} onClick={() => setAberta(!aberta)}
        className="w-full min-h-[44px] flex items-center gap-2 text-left">
        <span className="flex-1 text-primary font-black text-base break-words">{p.nome}</span>
        <span className="shrink-0 text-accent text-[10px] font-black uppercase tracking-widest">
          {aberta ? "Fechar" : nSubst > 1 ? `Ver ${nSubst} substâncias` : "Ver fórmula"}
        </span>
      </button>
      {aberta && (
        <div className="bevel-3d rounded-md p-3 space-y-2" data-testid="formula-aberta">
          <p className="text-[10px] font-black uppercase tracking-widest text-accent">Substâncias e dosagens</p>
          {nSubst === 0
            ? <p className="text-sm text-primary">A clínica não detalhou os componentes desta fórmula.</p>
            : (
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(5.5rem,max-content)] text-sm text-primary" data-testid="substancias">
                {parsed.map((x, i) => {
                  if ("empty" in x) return null;
                  if (!("dose" in x)) return <p key={i} className="col-span-2 py-1.5 break-words text-muted-foreground">{x.raw}</p>;
                  // "9000 FCC - Digestão eficiente": a dosagem fica na coluna alinhada; a explicação desce em letra menor.
                  const corte = x.dose.search(/\s[-–]\s/);
                  const dose = corte > 0 ? x.dose.slice(0, corte).trim() : x.dose;
                  const nota = corte > 0 ? x.dose.slice(corte).replace(/^\s*[-–]\s*/, "").trim() : "";
                  return (
                    <div key={i} className="contents">
                      <span className="py-1.5 pr-3 break-words border-b border-border/40">
                        {x.nome}
                        {nota && <span className="block text-xs text-muted-foreground font-normal">{nota}</span>}
                      </span>
                      <span className="py-1.5 pl-3 border-l-2 border-accent/60 border-b border-b-border/40 font-black tabular-nums whitespace-nowrap self-start">{dose}</span>
                    </div>
                  );
                })}
              </div>
            )}
          {p.orientacao && <><p className="text-[10px] font-black uppercase tracking-widest text-accent">Orientação</p><p className="text-sm text-primary whitespace-pre-line break-words">{p.orientacao}</p></>}
        </div>
      )}
      <div>
        <p className="text-[10px] font-black uppercase tracking-widest text-accent">Como tomar</p>
        {tomadas.length === 0 ? (
          <dl className="grid grid-cols-[6rem_1fr] gap-y-1 mt-1 text-sm">
            <dt className="text-muted-foreground">Dose</dt><dd className="font-bold text-primary">{p.dose ?? "conforme a receita"}</dd>
            <dt className="text-muted-foreground">Via</dt><dd className="font-bold text-primary">{p.via ?? "conforme a receita"}</dd>
            {p.observacao && <><dt className="text-muted-foreground">Orientação</dt><dd className="text-primary break-words">{p.observacao}</dd></>}
          </dl>
        ) : (
          <ol className="space-y-2 mt-1">
            {tomadas.map((t, i) => (
              <li key={i} className="bevel-3d rounded-md p-2" data-testid="tomada">
                <p className="text-[10px] font-black uppercase tracking-widest text-accent">Tomada {i + 1}</p>
                <dl className="grid grid-cols-[9rem_1fr] gap-y-0.5 text-sm">
                  <dt className="text-muted-foreground">Qtd</dt><dd className="font-bold text-primary">{t.qtd} dose{t.qtd > 1 ? "s" : ""}</dd>
                  <dt className="text-muted-foreground">Via</dt><dd className="font-bold text-primary">{t.via}</dd>
                  <dt className="text-muted-foreground">Período</dt><dd className="text-primary break-words">{t.periodo || "—"}</dd>
                  <dt className="text-muted-foreground">Orientação</dt><dd className="text-primary break-words">{t.orientacao || "—"}</dd>
                  <dt className="text-muted-foreground">Sugestão de horário</dt><dd className="text-primary">{t.hora || "—"}</dd>
                </dl>
              </li>
            ))}
          </ol>
        )}
      </div>
      {sinais.length > 0 && (
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-accent">Lembrete avisa em</p>
          <ul className="flex flex-wrap gap-1.5 mt-1">{sinais.map((x) => (
            <li key={x.sigla} title={`${x.nome}: é o momento em que o aviso é enviado`} className="bevel-3d rounded-md px-2 py-1 text-xs font-bold text-primary"><span className="text-accent font-black">{x.sigla}</span> {x.nome}</li>
          ))}</ul>
        </div>
      )}
      {p.dataPrescricao && <p className="text-[10px] text-muted-foreground">Prescrita em {new Date(p.dataPrescricao).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>}
    </div>
  );
}

const VAZIO = { nome: "", doseValor: "", doseUnidade: "mg", observacao: "", tomadas: [TOMADA_VAZIA] as TomadaForm[] };
const horaDoPeriodo = (k: Periodo | "") => { const h = REGUA.find((r) => r.k === k)?.hora; return h ? h.replace(":", "h").replace(/h00$/, "h") : "—"; };

export default function MeusMedicamentos({ token, somenteLeitura = false }: { token: string; somenteLeitura?: boolean }) {
  const auth = { Authorization: `Bearer ${token}` };
  const adesao = useAdesao(token);
  const [dados, setDados] = useState<Dados | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [form, setForm] = useState(VAZIO);
  const [editando, setEditando] = useState<number | null>(null);
  const [armado, setArmado] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`${API_BASE}/api/area-paciente/medicacoes`, { headers: auth });
      if (!r.ok) throw new Error(r.status === 401 ? "Sessão expirada. Entre novamente." : "Não foi possível carregar seus medicamentos.");
      setDados(await r.json());
    } catch (e) { setMsg({ tipo: "erro", texto: (e as Error).message }); } finally { setCarregando(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  useEffect(() => { void carregar(); }, [carregar]);
  // Mudou a lista de medicamentos (editar/pausar/excluir): os horários de hoje e a adesão acompanham.
  const { recarregar: recarregarAdesao } = adesao;
  useEffect(() => { if (dados) void recarregarAdesao(); }, [dados, recarregarAdesao]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function chamar(metodo: string, caminho: string, corpo?: unknown): Promise<Response> {
    return fetch(`${API_BASE}/api/area-paciente/medicacoes${caminho}`, {
      method: metodo, headers: corpo === undefined ? auth : { ...auth, "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  }
  async function erroDe(r: Response, padrao: string) {
    try { return ((await r.json()) as { error?: string }).error ?? padrao; } catch { return padrao; }
  }

  const doseNum = Number(form.doseValor.replace(",", "."));
  const formOk = form.nome.trim().length > 0 && Number.isFinite(doseNum) && doseNum > 0 && form.tomadas.length > 0 && form.tomadas.every((t) => t.periodo !== "" && Number(t.qtd) >= 1);

  async function salvar() {
    if (ocupado || !formOk) return;
    setOcupado(true); setMsg(null);
    const corpo = {
      nome: form.nome.trim(), doseValor: doseNum, doseUnidade: form.doseUnidade, observacao: form.observacao.trim() || null,
      tomadas: form.tomadas.map((t) => ({ qtd: Math.round(Number(t.qtd)), via: t.via, periodo: t.periodo, orientacao: t.orientacao.trim() || null })),
    };
    try {
      const r = editando ? await chamar("PATCH", `/${editando}`, corpo) : await chamar("POST", "", corpo);
      if (!r.ok) { setMsg({ tipo: "erro", texto: await erroDe(r, "Não foi possível salvar.") }); return; }
      setMsg({ tipo: "ok", texto: editando ? "Alterações salvas. A clínica vai conferir de novo." : "Medicamento salvo. Ele aguarda a conferência da clínica." });
      setForm(VAZIO); setEditando(null); await carregar();
    } catch { setMsg({ tipo: "erro", texto: "Sem conexão. Tente novamente." }); } finally { setOcupado(false); }
  }

  function editar(m: Propria) {
    setEditando(m.id);
    setForm({ nome: m.nome, doseValor: m.doseValor != null ? String(m.doseValor).replace(".", ",") : "", doseUnidade: m.doseUnidade ?? "mg", observacao: m.observacao ?? "", tomadas: (m.tomadas ?? []).map((t) => ({ qtd: String(t.qtd), via: t.via, periodo: t.periodo, orientacao: t.orientacao ?? "" })) });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function cancelarEdicao() { setEditando(null); setForm(VAZIO); }

  async function pausar(m: Propria) {
    if (ocupado) return;
    setOcupado(true); setMsg(null);
    try {
      const r = await chamar("PATCH", `/${m.id}`, { pausada: !m.pausada });
      if (!r.ok) setMsg({ tipo: "erro", texto: await erroDe(r, "Não foi possível alterar.") }); else await carregar();
    } finally { setOcupado(false); }
  }

  function armarExcluir(id: number) {
    setArmado(id);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setArmado(null), 4000);
  }
  async function excluir(id: number) {
    if (ocupado) return;
    setOcupado(true); setArmado(null); setMsg(null);
    try {
      const r = await chamar("DELETE", `/${id}`);
      if (!r.ok) setMsg({ tipo: "erro", texto: await erroDe(r, "Não foi possível excluir.") });
      else { if (editando === id) cancelarEdicao(); setMsg({ tipo: "ok", texto: "Medicamento excluído da sua lista." }); await carregar(); }
    } finally { setOcupado(false); }
  }

  async function autorizar(c: Clinica) {
    if (ocupado || !dados) return;
    setOcupado(true); setMsg(null);
    try {
      const r = await chamar("POST", "/consentimentos", { empresaId: c.empresaId, hash: dados.consentimento.hash });
      if (!r.ok) setMsg({ tipo: "erro", texto: await erroDe(r, "Não foi possível autorizar.") });
      else { setMsg({ tipo: "ok", texto: `Autorização registrada para ${c.nome}.` }); await carregar(); }
    } finally { setOcupado(false); }
  }
  async function revogar(c: Clinica) {
    if (ocupado) return;
    setOcupado(true); setMsg(null);
    try {
      const r = await chamar("DELETE", `/consentimentos/${c.empresaId}`);
      if (!r.ok) setMsg({ tipo: "erro", texto: await erroDe(r, "Não foi possível revogar.") });
      else { setMsg({ tipo: "ok", texto: `Autorização retirada de ${c.nome}.` }); await carregar(); }
    } finally { setOcupado(false); }
  }

  if (carregando) return <div className="concave-3d rounded-lg p-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" />Carregando…</div>;
  if (!dados) return msg ? <div role="alert" className="concave-3d rounded-lg px-4 py-3 text-sm text-red-600">{msg.texto}</div> : null;

  const grupos: { chave: string; nome: string; itens: Prescrita[] }[] = [];
  for (const p of dados.prescritas) {
    const chave = String(p.empresaId ?? p.empresaNome ?? "sem-clinica");
    let g = grupos.find((x) => x.chave === chave);
    if (!g) { g = { chave, nome: p.empresaNome ?? "Clínica não identificada", itens: [] }; grupos.push(g); }
    g.itens.push(p);
  }

  return (
    <div className="space-y-4" data-testid="meus-medicamentos">
      <header className="panel-3d rounded-xl overflow-hidden">
        <div className="login-card-topbar px-5 py-4">
          <p className="text-accent text-[9px] font-black uppercase tracking-widest">PaxCare</p>
          <h2 className="text-primary font-black text-2xl mt-0.5 tracking-wide" style={{ fontFamily: "'EB Garamond', serif" }}>Meus medicamentos &amp; rotina</h2>
          <p className="text-muted-foreground text-xs leading-snug mt-1">
            Veja as prescrições de cada clínica, com a fórmula completa e como tomar, e cadastre o que você toma por conta própria, como suplementos e remédios de outros médicos.
            O lembrete do que você cadastrou só passa a valer depois que um profissional conferir.
          </p>
        </div>
      </header>

      <div role="status" aria-live="polite" className="min-h-[44px]">
        {msg && <div className={`concave-3d rounded-lg px-4 py-3 text-sm ${msg.tipo === "erro" ? "text-red-600" : "text-primary"}`}>{msg.texto}</div>}
        {dados.lembretePendente && (
          <div className="concave-3d rounded-lg px-4 py-3 text-sm text-red-600 mt-2">
            Seus lembretes ainda não refletem a última alteração. O sistema tentará de novo ao abrir esta tela; sua alteração foi salva.
          </div>
        )}
      </div>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Prescrições recebidas">
        <h3 className="text-primary font-black text-sm uppercase tracking-widest flex items-center gap-2"><Pill className="w-4 h-4" />Prescrições recebidas</h3>
        <p className="text-xs text-muted-foreground">O que cada clínica prescreveu para você, separado por clínica.</p>
        {dados.prescritas.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma prescrição com horários definidos ainda.</p>}
        {grupos.map((g) => (
          <div key={g.chave} className="panel-3d-sub rounded-lg p-3 space-y-3" data-testid="grupo-clinica">
            <p className="text-accent text-[10px] font-black uppercase tracking-widest">Prescrito por</p>
            <h4 className="text-primary font-black text-lg leading-tight break-words" style={{ fontFamily: "'EB Garamond', serif" }}>{g.nome}</h4>
            {g.itens.map((p) => <FormulaPrescrita key={p.nome} p={p} />)}
          </div>
        ))}
        <BlocoAdesao origem="prescrita" adesao={adesao} somenteLeitura={somenteLeitura} />
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Cadastrados por mim">
        <h3 className="text-primary font-black text-sm uppercase tracking-widest flex items-center gap-2"><Pill className="w-4 h-4" />Cadastrados por mim</h3>
        <p className="text-xs text-muted-foreground">Remédios e suplementos que você compra por conta própria ou que outro médico indicou. Cada substância cadastrada sobe para esta lista.</p>
        {dados.proprias.length === 0 && <p className="text-xs text-muted-foreground">Você ainda não cadastrou nenhuma substância. Use o painel logo abaixo.</p>}
        {dados.proprias.map((m, n) => (
          <div key={m.id} className="concave-3d rounded-lg p-3 space-y-2">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-accent">Substância {n + 1}</p>
              <p className="text-primary font-black text-sm break-words">{m.nome}</p>
              <p className="text-xs text-muted-foreground">Dosagem: {fmtDose(m.doseValor, m.doseUnidade)}</p>
              <ol className="space-y-2 mt-1">
                {(m.tomadas ?? []).map((t, i) => (
                  <li key={i} className="bevel-3d rounded-md p-2" data-testid="tomada-propria">
                    <p className="text-[10px] font-black uppercase tracking-widest text-accent">Tomada {i + 1}</p>
                    <dl className="grid grid-cols-[9rem_1fr] gap-y-0.5 text-sm">
                      <dt className="text-muted-foreground">Qtd</dt><dd className="font-bold text-primary">{t.qtd} dose{t.qtd > 1 ? "s" : ""}</dd>
                      <dt className="text-muted-foreground">Via</dt><dd className="font-bold text-primary">{t.via}</dd>
                      <dt className="text-muted-foreground">Período</dt><dd className="text-primary">{NOME_PERIODO[t.periodo]}</dd>
                      <dt className="text-muted-foreground">Orientação</dt><dd className="text-primary break-words">{t.orientacao || "—"}</dd>
                      <dt className="text-muted-foreground">Sugestão de horário</dt><dd className="text-primary">{horaDoPeriodo(t.periodo)}</dd>
                    </dl>
                  </li>
                ))}
              </ol>
              <p className="text-[10px] uppercase tracking-widest text-accent mt-1">
                {ESTADO_TEXTO[m.estado]}{m.pausada ? " · Pausado" : ""}
              </p>
              {m.motivoRecusa && <p className="text-xs text-red-600 mt-1 break-words">Motivo: {m.motivoRecusa}</p>}
              {m.observacao && <p className="text-xs mt-1 break-words">{m.observacao}</p>}
            </div>
            <HorariosEmLinha valor={m.periodos} />
            {!somenteLeitura && (
              <div className="flex items-center gap-2 flex-wrap">
                <button type="button" disabled={ocupado} onClick={() => editar(m)} className="btn-3d-soft px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest">Editar</button>
                <button type="button" disabled={ocupado} aria-pressed={m.pausada} onClick={() => void pausar(m)}
                  className={`px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest rounded-md ${m.pausada ? "concave-3d text-accent" : "btn-3d-soft"}`}>Pausado</button>
                <button type="button" disabled={ocupado} onClick={() => armarExcluir(m.id)} aria-label={`Excluir ${m.nome}`}
                  className="btn-3d-soft px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest flex items-center gap-1"><Trash2 className="w-3 h-3" />Excluir</button>
                <button type="button" tabIndex={armado === m.id ? 0 : -1} disabled={ocupado || armado !== m.id} onClick={() => void excluir(m.id)}
                  className={`btn-3d px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest ${armado === m.id ? "" : "invisible"}`}>Confirmar</button>
              </div>
            )}
          </div>
        ))}
        <BlocoAdesao origem="propria" adesao={adesao} somenteLeitura={somenteLeitura} />

        {!somenteLeitura && (
          <div ref={formRef} className="panel-3d rounded-xl p-4 space-y-3" aria-label="Cadastro de prescrição" data-testid="cadastro-prescricao">
            <h4 className="text-primary font-black text-xs uppercase tracking-widest">Cadastro de prescrição</h4>
            <p className="text-accent text-sm font-black" aria-live="polite">
              {editando ? "Editando a substância escolhida" : `Substância ${dados.proprias.length + 1}`}
            </p>
            <p className="text-[11px] text-muted-foreground">Preencha uma substância por vez e toque em Salvar. Ela sobe para a lista acima e o painel fica pronto para a próxima.</p>
            <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor="mm-nome">Nome do remédio ou fórmula</label>
            <input id="mm-nome" value={form.nome} maxLength={200} onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder="Ex.: Ômega 3 comprado na farmácia" className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-3 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor="mm-dose">Dosagem do produto</label>
                <input id="mm-dose" inputMode="decimal" value={form.doseValor} onChange={(e) => setForm({ ...form, doseValor: e.target.value.replace(/[^0-9,.]/g, "") })}
                  placeholder="Ex.: 1000" className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-3 text-sm" />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor="mm-un">Unidade</label>
                <select id="mm-un" value={form.doseUnidade} onChange={(e) => setForm({ ...form, doseUnidade: e.target.value })} className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-2 text-sm">
                  {UNIDADES.map((u) => <option key={u.v} value={u.v}>{u.l}</option>)}
                </select>
              </div>
            </div>
            <p className="block text-[10px] font-black uppercase tracking-widest text-primary">Como tomar</p>
            <p className="text-[11px] text-muted-foreground">Uma tomada por linha, igual à prescrição do médico: Qtd, Via, Período, Orientação e Sugestão de horário. Cada período também é um aviso do lembrete.</p>
            {form.tomadas.map((t, i) => {
              const set = (campo: Partial<TomadaForm>) => setForm({ ...form, tomadas: form.tomadas.map((x, j) => (j === i ? { ...x, ...campo } : x)) });
              return (
                <div key={i} className="bevel-3d rounded-md p-2 space-y-2" data-testid="tomada-form">
                  <p className="text-[10px] font-black uppercase tracking-widest text-accent">Tomada {i + 1}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor={`mm-qtd-${i}`}>Qtd</label>
                      <select id={`mm-qtd-${i}`} value={t.qtd} onChange={(e) => set({ qtd: e.target.value })} className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-2 text-sm">
                        {Array.from({ length: 10 }, (_, n) => n + 1).map((n) => <option key={n} value={String(n)}>{n}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor={`mm-via-${i}`}>Via</label>
                      <select id={`mm-via-${i}`} value={t.via} onChange={(e) => set({ via: e.target.value })} className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-2 text-sm">
                        {VIAS.map((v) => <option key={v.v} value={v.v}>{v.l}</option>)}
                      </select>
                    </div>
                  </div>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor={`mm-per-${i}`}>Período</label>
                  <select id={`mm-per-${i}`} value={t.periodo} onChange={(e) => set({ periodo: e.target.value as Periodo | "" })} className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-2 text-sm">
                    <option value="">Período...</option>
                    {REGUA.map((r) => <option key={r.k} value={r.k} disabled={form.tomadas.some((x, j) => j !== i && x.periodo === r.k)}>{r.nome}</option>)}
                  </select>
                  <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor={`mm-ori-${i}`}>Orientação</label>
                  <input id={`mm-ori-${i}`} value={t.orientacao} maxLength={120} onChange={(e) => set({ orientacao: e.target.value })}
                    placeholder="Ex.: 10 minutos antes do almoço" className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-3 text-sm" />
                  <p className="block text-[10px] font-black uppercase tracking-widest text-primary">Sugestão de horário</p>
                  <p className="field-engraved w-full min-h-[44px] rounded-md border bg-background px-3 text-sm flex items-center" data-testid="sugestao-horario">{horaDoPeriodo(t.periodo)}</p>
                  <button type="button" disabled={ocupado || form.tomadas.length === 1} onClick={() => setForm({ ...form, tomadas: form.tomadas.filter((_, j) => j !== i) })}
                    className="btn-3d-soft px-3 min-h-[44px] text-[10px] font-black uppercase tracking-widest disabled:opacity-40">Remover tomada {i + 1}</button>
                </div>
              );
            })}
            <button type="button" disabled={ocupado || form.tomadas.length >= 9} onClick={() => setForm({ ...form, tomadas: [...form.tomadas, { ...TOMADA_VAZIA }] })}
              className="btn-3d-soft w-full min-h-[44px] text-[10px] font-black uppercase tracking-widest flex items-center justify-center gap-1 disabled:opacity-40"><Plus className="w-3 h-3" />Adicionar tomada</button>
            <label className="block text-[10px] font-black uppercase tracking-widest text-primary" htmlFor="mm-obs">Observação (opcional)</label>
            <textarea id="mm-obs" value={form.observacao} maxLength={300} rows={2} onChange={(e) => setForm({ ...form, observacao: e.target.value })}
              className="field-engraved w-full rounded-md border bg-background px-3 py-2 text-sm" />
            <div className="flex gap-2">
              <button type="button" disabled={ocupado || !formOk} onClick={() => void salvar()}
                className="btn-3d flex-1 min-h-[44px] text-xs font-black uppercase tracking-widest disabled:opacity-40">{ocupado ? "Salvando…" : "Salvar"}</button>
              <button type="button" disabled={ocupado || (!editando && form === VAZIO)} onClick={cancelarEdicao}
                className="btn-3d-soft px-4 min-h-[44px] text-xs font-black uppercase tracking-widest disabled:opacity-40">Limpar</button>
            </div>
          </div>
        )}
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Compartilhar com a clínica">
        <h3 className="text-primary font-black text-xs uppercase tracking-widest flex items-center gap-2"><ShieldCheck className="w-4 h-4" />Compartilhar com a clínica</h3>
        <p className="text-xs text-muted-foreground leading-snug">{dados.consentimento.texto}</p>
        {dados.clinicas.length === 0 && <p className="text-xs text-muted-foreground">Vincule uma clínica na seção Meu cofre de saúde (logo abaixo) para poder autorizar.</p>}
        {dados.clinicas.map((c) => (
          <div key={c.empresaId} className="concave-3d rounded-lg p-3 space-y-2">
            <p className="text-primary font-black text-sm">{c.nome}{c.cidade ? <span className="text-muted-foreground font-normal text-xs"> · {c.cidade}{c.estado ? `/${c.estado}` : ""}</span> : null}</p>
            <p className={`text-[10px] font-black uppercase tracking-widest ${c.consentido ? "text-accent" : "text-muted-foreground"}`}>{c.consentido ? "Autorizada" : "Não autorizada"}</p>
            {!somenteLeitura && (
              <div className="flex gap-2">
                <button type="button" disabled={ocupado || c.consentido} onClick={() => void autorizar(c)} className="btn-3d flex-1 min-h-[44px] text-[10px] font-black uppercase tracking-widest disabled:opacity-40">Autorizar</button>
                <button type="button" disabled={ocupado || !c.consentido} onClick={() => void revogar(c)} className="btn-3d-soft flex-1 min-h-[44px] text-[10px] font-black uppercase tracking-widest disabled:opacity-40">Revogar</button>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
