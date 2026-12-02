import { useCallback, useEffect, useState } from "react";
import { useLocation, useRoute } from "wouter";
import { Mail, UserPlus, Sparkles, ClipboardCheck } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";

// Interessados PAXMED: tudo que chega pelo site (candidaturas, convites, demonstrações) em um só lugar.
// Marcar como contatado ou mudar o status NÃO envia mensagem, NÃO cria login e NÃO cobra.
// Lei do lugar fixo: abas, filtro, toggle e botão ficam sempre nas mesmas posições e com as mesmas alturas.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const fmt = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

type Aba = "candidaturas" | "convites" | "demonstracoes" | "pre-cadastros";
const ABAS: { chave: Aba; rotulo: string; curto: string; icone: typeof Mail; ajuda: string }[] = [
  { chave: "candidaturas", rotulo: "Candidaturas", curto: "Candidat.", icone: Mail, ajuda: "Formulário \"Quero contratar\" da página inicial do site." },
  { chave: "convites", rotulo: "Convites", curto: "Convites", icone: UserPlus, ajuda: "Médicos e clínicas que pediram convite, com protocolo e etapa." },
  { chave: "demonstracoes", rotulo: "Demonstrações", curto: "Demos", icone: Sparkles, ajuda: "Pessoas que preencheram o portão para ver a apresentação." },
  { chave: "pre-cadastros", rotulo: "Pré-cadastro", curto: "Pré-cad.", icone: ClipboardCheck, ajuda: "Clientes convidados que ainda completam (ou já completaram) o cadastro básico." },
];
const STATUS = [
  { valor: "recebida", rotulo: "Recebida" },
  { valor: "em_analise", rotulo: "Em análise" },
  { valor: "aprovada", rotulo: "Aprovada" },
  { valor: "lista_espera", rotulo: "Lista de espera" },
  { valor: "recusada", rotulo: "Não aprovada" },
];

type Item = {
  id: number; titulo: string; linhas: string[]; texto: string | null; data: string; selo: string;
  contatado?: boolean; status?: string;
};

function paraItens(aba: Aba, d: Record<string, unknown>): Item[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (aba === "pre-cadastros") {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((d.itens ?? []) as any[]).map((r) => ({
      id: r.id, titulo: r.nome, selo: r.completoEm ? "CADASTRO COMPLETO" : "PRÉ-CADASTRO PENDENTE", data: r.completoEm ?? new Date().toISOString(),
      texto: r.completoEm ? null : `Faltam: ${(r.faltam as string[]).join(", ") || "confirmação"}`,
      linhas: [r.telefone, r.email].filter(Boolean),
    }));
  }
  const lista = ((aba === "candidaturas" ? d.contatos : aba === "convites" ? d.convites : d.leads) ?? []) as any[];
  return lista.map((r) => {
    if (aba === "candidaturas") return {
      id: r.id, titulo: r.nome, selo: "CANDIDATURA", data: r.criado_em, texto: r.necessidade, contatado: !!r.contatado,
      linhas: [r.email, r.telefone, r.clinica, r.especialidade, r.volume_protocolos ? `${r.volume_protocolos} protocolos/mês` : null].filter(Boolean),
    };
    if (aba === "convites") return {
      id: r.id, titulo: r.nome, selo: r.protocolo, data: r.criado_em, texto: r.mensagem, status: r.status,
      linhas: [r.email, `CRM ${r.crm}/${r.uf}`, r.especialidade, r.cidade, r.clinica].filter(Boolean),
    };
    return {
      id: r.id, titulo: r.nome || "Sem nome", selo: r.tipo === "clinica" ? "CLÍNICA" : "CLIENTE", data: r.ultimo_acesso, contatado: !!r.contatado,
      texto: r.observacao ?? null,
      linhas: [r.telefone, r.cnpj ? `CNPJ ${r.cnpj}` : null, `${r.acessos} acesso(s)`].filter(Boolean),
    };
  });
}

const CAMINHO: Record<Aba, string> = { candidaturas: "vitrine-contatos", convites: "vitrine-convites", demonstracoes: "vitrine-leads", "pre-cadastros": "onboarding/pre-cadastros" };

export default function InteressadosPage() {
  const { toast } = useToast();
  const [, navegar] = useLocation();
  const [, params] = useRoute("/interessados/:aba");
  const aba: Aba = ABAS.some((a) => a.chave === params?.aba) ? (params!.aba as Aba) : "candidaturas";
  const [itens, setItens] = useState<Item[] | null>(null);
  const [contagem, setContagem] = useState<Partial<Record<Aba, number>>>({});
  const [filtro, setFiltro] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [escolha, setEscolha] = useState<Record<number, string>>({});

  const carregar = useCallback(async () => {
    setItens(null);
    try {
      const qs = aba === "convites" && filtro ? `?status=${filtro}` : aba === "candidaturas" && filtro ? `?contatado=${filtro}` : "";
      const r = await fetch(`${API}/${CAMINHO[aba]}${qs}`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error(r.status === 403 ? "Somente o titular da plataforma vê os interessados." : r.status === 401 ? "Entre como colaborador para ver os interessados." : "Não foi possível carregar a lista.");
      const lista = paraItens(aba, (await r.json()) as Record<string, unknown>);
      setItens(lista); setErro("");
      if (!filtro) setContagem((c) => ({ ...c, [aba]: lista.length }));
    } catch (e) { setItens([]); setErro((e as Error).message); }
  }, [aba, filtro]);
  useEffect(() => { setFiltro(""); }, [aba]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function enviar(caminho: string, corpo: unknown, aviso: string) {
    if (ocupado) return;
    setOcupado(true);
    try {
      const r = await fetch(`${API}/${caminho}`, { method: "PATCH", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(corpo) });
      const d = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(d.error ?? "Não foi possível salvar.");
      toast({ title: "Salvo", description: aviso });
      await carregar();
    } catch (e) { toast({ title: "Erro", description: (e as Error).message, variant: "destructive" }); } finally { setOcupado(false); }
  }

  const info = ABAS.find((a) => a.chave === aba)!;
  const comFiltro = aba === "candidaturas" || aba === "convites";

  return (
    <div className="space-y-4 max-w-4xl" data-testid="interessados">
      <header className="panel-3d rounded-xl overflow-hidden">
        <div className="login-card-topbar px-5 py-4">
          <p className="text-accent text-[9px] font-black uppercase tracking-widest">PAXMED</p>
          <h1 className="text-primary font-black text-2xl mt-0.5" style={{ fontFamily: "'EB Garamond', serif" }}>Interessados</h1>
          <p className="text-muted-foreground text-xs mt-1">{info.ajuda} Nenhuma ação aqui envia mensagem, cria login ou cobra.</p>
        </div>
      </header>

      <nav aria-label="Origem do interessado" className="grid grid-cols-4 gap-2 sm:gap-3">
        {ABAS.map((a) => {
          const ativa = a.chave === aba; const Icone = a.icone;
          return (
            <button key={a.chave} type="button" aria-current={ativa ? "page" : undefined} data-testid={`aba-${a.chave}`}
              onClick={() => navegar(`/interessados/${a.chave}`)}
              className={`${ativa ? "concave-3d" : "tecla-3d"} h-14 sm:h-12 px-1 sm:px-2 rounded-[6px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 text-[8px] sm:text-[10px] font-black uppercase tracking-normal sm:tracking-widest`}>
              <Icone className="hidden sm:block w-3.5 h-3.5" /><span className="max-w-full"><span className="sm:hidden">{a.curto}</span><span className="hidden sm:inline">{a.rotulo}</span></span>
              <span className="min-w-[1.75rem] text-center">{contagem[a.chave] ?? "·"}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-3 h-12">
        <label className="text-[10px] font-black uppercase tracking-widest w-16" htmlFor="filtro-interessados">Filtrar</label>
        <select id="filtro-interessados" value={filtro} onChange={(e) => setFiltro(e.target.value)} disabled={!comFiltro}
          className="concave-3d h-11 w-56 px-3 text-sm rounded-[6px]">
          <option value="">Todos</option>
          {aba === "convites" ? STATUS.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>) : null}
          {aba === "candidaturas" ? <><option value="false">Ainda não contatados</option><option value="true">Já contatados</option></> : null}
        </select>
      </div>

      <div role="status" aria-live="polite" className="min-h-[20px] text-xs text-red-600">{erro}</div>
      {!itens && <div className="concave-3d rounded-[6px] px-4 py-3 text-sm">Carregando…</div>}
      {itens && itens.length === 0 && !erro && <div className="concave-3d rounded-[6px] px-4 py-3 text-sm">Nenhum interessado nesta lista.</div>}

      {itens?.map((c) => (
        <section key={`${aba}-${c.id}`} className="panel-3d rounded-xl p-4 space-y-2" data-testid={`interessado-${c.id}`}>
          <p className="text-[10px] uppercase tracking-widest text-accent">{c.selo} · {fmt(c.data)}</p>
          <p className="text-primary font-black text-base break-words">{c.titulo}</p>
          <p className="text-xs text-muted-foreground break-words">{c.linhas.join(" · ")}</p>
          {c.texto ? <p className="text-xs break-words">{c.texto}</p> : null}
          {c.status !== undefined || c.contatado !== undefined ? <div className="flex items-center gap-3 min-h-[44px]">
            {c.status !== undefined ? (
              <>
                <select aria-label={`Etapa de ${c.selo}`} value={escolha[c.id] ?? c.status} onChange={(e) => setEscolha((m) => ({ ...m, [c.id]: e.target.value }))}
                  className="concave-3d h-11 w-56 px-3 text-sm rounded-[6px]">
                  {STATUS.map((s) => <option key={s.valor} value={s.valor}>{s.rotulo}</option>)}
                </select>
                <button type="button" disabled={ocupado || (escolha[c.id] ?? c.status) === c.status}
                  onClick={() => void enviar(`vitrine-convites/${c.id}/status`, { status: escolha[c.id] ?? c.status }, "Nenhum acesso, cobrança ou mensagem foi criado.")}
                  className="btn-3d h-11 w-40 text-[10px] font-black uppercase tracking-widest disabled:opacity-100 disabled:cursor-not-allowed">Salvar etapa</button>
              </>
            ) : c.contatado === undefined ? null : (
              <label className="concave-3d h-11 w-56 px-3 rounded-[6px] flex items-center gap-3 text-[10px] font-black uppercase tracking-widest">
                <Switch checked={!!c.contatado} disabled={ocupado} aria-label={`Contatado: ${c.titulo}`}
                  onCheckedChange={(v) => void enviar(`${CAMINHO[aba]}/${c.id}/contato`, { contatado: v }, "Nenhuma mensagem foi enviada.")} />
                {c.contatado ? "Contatado" : "Não contatado"}
              </label>
            )}
          </div> : null}
        </section>
      ))}
    </div>
  );
}
