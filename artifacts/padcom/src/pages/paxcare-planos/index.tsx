import { useCallback, useEffect, useRef, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Numeral, Valor } from "@/components/numeral/Numeral";
import { SimuladorPlanos } from "./SimuladorPlanos";
import { AssinaturasPlanos } from "./AssinaturasPlanos";
import { ConsumoPlanos } from "./ConsumoPlanos";
import { AdminCreditsCorporate } from "./AdminCreditsCorporate";

// PAXCARE > PLANOS (titular da plataforma). Nada vem preenchido: preço, franquia, excedente e desconto nascem vazios.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Plano = {
  id: number; nome: string; descricao: string | null; status: "rascunho" | "ativo" | "encerrado"; gratuito: boolean;
  precoCentavos: number | null; periodicidade: "mensal" | "anual" | null;
  franquiaQtd: number | null; franquiaUnidade: string | null; franquiaPeriodo: "mensal" | "anual" | null;
  precoExcedenteCentavos: number | null; descontoExcedentePct: number | null; beneficios: string[]; termoAceite: string | null;
  assinaturasPorAmbiente?: { ambiente: "teste" | "real"; status: "ativa" | "cancelada"; quantidade: number }[];
};
const reais = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(".", ","));
const paraCentavos = (s: string) => { const t = s.trim().replace(/\./g, "").replace(",", "."); if (!t) return null; const n = Number(t); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
const paraInt = (s: string) => { const t = s.trim(); if (!t) return null; const n = Number(t); return Number.isInteger(n) && n >= 0 ? n : NaN; };
const paraPct = (s: string) => { const t = s.trim().replace(",", "."); if (!t) return null; const n = Number(t); return Number.isFinite(n) && n >= 0 && n <= 100 ? n : NaN; };

function Editor({ plano, onDone, onMsg }: { plano: Plano; onDone: () => void; onMsg: (m: string) => void }) {
  const [f, setF] = useState({
    nome: plano.nome, descricao: plano.descricao ?? "", gratuito: plano.gratuito, preco: reais(plano.precoCentavos), per: plano.periodicidade ?? "",
    fq: plano.franquiaQtd === null ? "" : String(plano.franquiaQtd), fu: plano.franquiaUnidade ?? "", fp: plano.franquiaPeriodo ?? "",
    pe: reais(plano.precoExcedenteCentavos), de: plano.descontoExcedentePct === null ? "" : String(plano.descontoExcedentePct).replace(".", ","),
    be: plano.beneficios.join("\n"), te: plano.termoAceite ?? "",
  });
  const [ocupado, setOcupado] = useState(false);
  const encerrado = plano.status === "encerrado";
  async function chamar(path: string, method: string, body?: unknown) {
    const r = await fetch(`${BASE}/api/paxcare/planos/${plano.id}${path}`, { method, headers: collabAuthHeaders(body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Não foi possível concluir.");
  }
  async function salvar() {
    const preco = paraCentavos(f.preco), pe = paraCentavos(f.pe), fq = paraInt(f.fq), de = paraPct(f.de);
    if ([preco, pe, fq, de].some((v) => typeof v === "number" && Number.isNaN(v))) { onMsg("Confira os números digitados."); return; }
    setOcupado(true);
    try {
      await chamar("", "PATCH", {
        nome: f.nome, descricao: f.descricao.trim() || null, gratuito: f.gratuito, precoCentavos: f.gratuito ? null : preco,
        periodicidade: f.gratuito ? null : (f.per || null), franquiaQtd: fq, franquiaUnidade: f.fu.trim() || null, franquiaPeriodo: f.fp || null,
        precoExcedenteCentavos: pe, descontoExcedentePct: de,
        beneficios: f.be.split("\n").map((s) => s.trim()).filter(Boolean), termoAceite: f.te.trim() || null,
      });
      onMsg("Plano salvo."); onDone();
    } catch (e) { onMsg((e as Error).message); } finally { setOcupado(false); }
  }
  async function status(acao: "ativar" | "encerrar") {
    setOcupado(true);
    try { await chamar(`/${acao}`, "POST"); onMsg(acao === "ativar" ? "Plano ativado." : "Plano encerrado."); onDone(); }
    catch (e) { onMsg((e as Error).message); } finally { setOcupado(false); }
  }
  const campo = "w-full min-h-[44px] rounded-md border bg-background px-3 text-sm";
  const rot = "block text-[10px] font-black uppercase tracking-widest text-primary mb-1";
  return (
    <div className="concave-3d rounded-lg p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-primary font-black text-sm uppercase tracking-wide">#{plano.id} · {plano.status}</p>
      </div>
      <fieldset disabled={encerrado || ocupado} className="space-y-3">
        <div><label className={rot}>Nome</label><input className={campo} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></div>
        <div><label className={rot}>Descrição</label><textarea className={campo} rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></div>
        <label className="flex items-center gap-2 min-h-[44px] text-sm"><input type="checkbox" checked={f.gratuito} onChange={(e) => setF({ ...f, gratuito: e.target.checked })} />Plano gratuito</label>
        {!f.gratuito && (
          <div className="grid grid-cols-2 gap-3">
            <div><label className={rot}>Preço (R$)</label><input inputMode="decimal" className={campo} value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} placeholder="não informado" /></div>
            <div><label className={rot}>Cobrança</label>
              <select className={campo} value={f.per} onChange={(e) => setF({ ...f, per: e.target.value as "mensal" | "anual" | "" })}><option value="">não informada</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></div>
          </div>
        )}
        <div className="grid grid-cols-3 gap-3">
          <div><label className={rot}>Franquia</label><input inputMode="numeric" className={campo} value={f.fq} onChange={(e) => setF({ ...f, fq: e.target.value })} placeholder="sem franquia" /></div>
          <div><label className={rot}>Unidade</label><input className={campo} value={f.fu} onChange={(e) => setF({ ...f, fu: e.target.value })} placeholder="ex.: pedidos" /></div>
          <div><label className={rot}>Período</label>
            <select className={campo} value={f.fp} onChange={(e) => setF({ ...f, fp: e.target.value as "mensal" | "anual" | "" })}><option value="">—</option><option value="mensal">Mensal</option><option value="anual">Anual</option></select></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={rot}>Preço do excedente (R$)</label><input inputMode="decimal" className={campo} value={f.pe} onChange={(e) => setF({ ...f, pe: e.target.value })} placeholder="não informado" /></div>
          <div><label className={rot}>Desconto no excedente (%)</label><input inputMode="decimal" className={campo} value={f.de} onChange={(e) => setF({ ...f, de: e.target.value })} placeholder="nenhum" /></div>
        </div>
        <div><label className={rot}>Benefícios (um por linha)</label><textarea className={campo} rows={3} value={f.be} onChange={(e) => setF({ ...f, be: e.target.value })} /></div>
        <div><label className={rot}>Termo de aceite (texto que o cliente lê)</label><textarea className={campo} rows={4} value={f.te} onChange={(e) => setF({ ...f, te: e.target.value })} /></div>
      </fieldset>
      {!encerrado && (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void salvar()} disabled={ocupado} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest disabled:opacity-40">Salvar</button>
          {plano.status === "rascunho" && <button onClick={() => void status("ativar")} disabled={ocupado} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest disabled:opacity-40">Ativar</button>}
          {plano.status === "ativo" && <button onClick={() => void status("encerrar")} disabled={ocupado} className="min-h-[44px] px-4 text-xs font-black uppercase tracking-widest underline text-accent">Encerrar (fecha novas contratações)</button>}
        </div>
      )}
    </div>
  );
}

type Carga =
  | { estado: "carregando" }
  | { estado: "ok"; planos: Plano[] }
  | { estado: "sem-sessao" }
  | { estado: "recusado" }
  | { estado: "rede" }
  | { estado: "falha"; status: number };

const brl = (c: number | null) => (c === null ? null : <Valor valor={c / 100} planilha />);
const NI = <span className="text-muted-foreground italic">não informado</span>;

function Comparacao({ planos }: { planos: Plano[] }) {
  const linhas: Array<[string, (p: Plano) => React.ReactNode]> = [
    ["Situação", (p) => p.status],
    ["Preço", (p) => (p.gratuito ? "gratuito" : brl(p.precoCentavos) ?? NI)],
    ["Cobrança", (p) => (p.gratuito ? "—" : p.periodicidade ?? NI)],
    ["Franquia", (p) => (p.franquiaQtd === null ? NI : <><Numeral>{p.franquiaQtd}</Numeral> {p.franquiaUnidade ?? ""}{p.franquiaPeriodo ? ` / ${p.franquiaPeriodo}` : ""}</>)],
    ["Excedente", (p) => brl(p.precoExcedenteCentavos) ?? NI],
    ["Desconto no excedente", (p) => (p.descontoExcedentePct === null ? NI : <Numeral>{new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 20 }).format(p.descontoExcedentePct)}%</Numeral>)],
    ["Benefícios", (p) => (p.beneficios.length ? <Numeral>{p.beneficios.length}</Numeral> : "nenhum")],
    ["Termo de aceite", (p) => (p.termoAceite ? "redigido" : NI)],
    ["Assinaturas registradas", (p) => p.assinaturasPorAmbiente === undefined ? NI : p.assinaturasPorAmbiente.length === 0 ? "nenhuma" :
      <div className="space-y-1">{p.assinaturasPorAmbiente.map(a => <div key={`${a.ambiente}-${a.status}`}><Numeral>{a.quantidade}</Numeral> · {a.ambiente} · {a.status}</div>)}</div>],
  ];
  return (
    <section className="panel-3d rounded-xl p-4" aria-label="Comparação dos planos" data-testid="paxcare-comparacao">
      <h2 className="bevel-3d inline-flex px-3 py-1.5 text-[11px] font-black uppercase tracking-widest text-primary">Comparação dos planos cadastrados</h2>
      <p className="mt-2 text-[11px] text-muted-foreground">Somente valores salvos no catálogo PaxCare. Campo vazio aparece como não informado, nunca como zero. Uma assinatura registrada não comprova pagamento.</p>
      <div className="mt-3 overflow-x-auto" tabIndex={0} aria-label="Tabela rolável de comparação">
        <table className="w-full min-w-[520px] border-separate border-spacing-y-1 text-xs">
          <thead><tr>
            <th scope="col" className="concave-3d px-2 py-2 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Condição</th>
            {planos.map((p) => <th key={p.id} scope="col" className="concave-3d px-2 py-2 text-left font-bold text-primary">{p.nome}</th>)}
          </tr></thead>
          <tbody>{linhas.map(([rot, f]) => (
            <tr key={rot}><th scope="row" className="px-2 py-1.5 text-left text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{rot}</th>
              {planos.map((p) => <td key={p.id} className="px-2 py-1.5 text-primary">{f(p)}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

/** Painel reutilizável (tela /paxcare-planos e aba PAXCARE de /cadastros/governanca). A autorização é do servidor. */
export function PaxCarePlanosPainel({ embutido = false }: { embutido?: boolean }) {
  const [carga, setCarga] = useState<Carga>({ estado: "carregando" });
  const [msg, setMsg] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [criando, setCriando] = useState(false);
  const criandoRef = useRef(false);
  const carregar = useCallback(async () => {
    let r: Response;
    try { r = await fetch(`${BASE}/api/paxcare/planos`, { headers: collabAuthHeaders() }); }
    catch { setCarga({ estado: "rede" }); return; }
    if (r.status === 401) { setCarga({ estado: "sem-sessao" }); return; }
    if (r.status === 403) { setCarga({ estado: "recusado" }); return; }
    if (!r.ok) { setCarga({ estado: "falha", status: r.status }); return; }
    try {
      const j = await r.json();
      if (!Array.isArray(j)) { setCarga({ estado: "falha", status: r.status }); return; }
      setCarga({ estado: "ok", planos: j as Plano[] });
    } catch { setCarga({ estado: "falha", status: r.status }); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  async function criar() {
    if (criandoRef.current || carga.estado !== "ok" || nome.trim().length < 2) return;
    criandoRef.current = true;
    setCriando(true);
    try {
      let r: Response;
      try { r = await fetch(`${BASE}/api/paxcare/planos`, { method: "POST", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ nome }) }); }
      catch { setMsg("Não foi possível confirmar a criação. Confira os planos antes de tentar novamente."); await carregar(); return; }
      if (r.status === 401) { setMsg("Sessão de colaborador ausente ou expirada."); return; }
      if (r.status === 403) { setMsg("Acesso restrito ao titular da plataforma."); return; }
      if (!r.ok) { const j = await r.json().catch(() => ({})); setMsg(j.error ?? "Não foi possível criar o rascunho."); return; }
      setNome(""); setMsg("Rascunho criado. Preencha e ative."); await carregar();
    } finally { criandoRef.current = false; setCriando(false); }
  }
  const bloqueio = carga.estado === "sem-sessao" ? "Sessão de colaborador ausente ou expirada. Entre novamente para administrar os planos."
    : carga.estado === "recusado" ? "Acesso recusado pelo servidor: os planos PaxCare são restritos ao titular da plataforma."
    : carga.estado === "rede" ? "Sem conexão com o servidor. Os planos não foram carregados; isto não significa catálogo vazio."
    : carga.estado === "falha" ? `O servidor não entregou os planos (código ${carga.status}). Isto não significa catálogo vazio.` : null;
  return (
    <div className={embutido ? "space-y-4" : "p-4 max-w-3xl mx-auto space-y-4"}>
      <header className="panel-3d rounded-xl p-5">
        <p className="text-accent text-[9px] font-black uppercase tracking-widest">PaxCare</p>
        {embutido
          ? <h2 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Planos do cliente</h2>
          : <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Planos do cliente</h1>}
        <p className="text-muted-foreground text-xs mt-1">Nenhum valor vem preenchido. A assinatura do PaxCare é separada do PAM de cada clínica. Planos encerrados ficam guardados e contratos existentes continuam.</p>
      </header>
      {msg && <div role="status" className="concave-3d rounded-lg px-4 py-3 text-sm">{msg}</div>}
      {bloqueio ? (
        <div role="alert" className="paxter-alert paxter-alert-amber flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:justify-between" data-testid="paxcare-erro">
          <span>{bloqueio}</span>
          <button type="button" onClick={() => { setCarga({ estado: "carregando" }); void carregar(); }} className="btn-3d-soft min-h-[44px] shrink-0 px-4 text-xs font-black uppercase tracking-widest">Tentar de novo</button>
        </div>
      ) : (
        <div className="panel-3d rounded-xl p-4 flex gap-2">
          <input value={nome} onChange={(e) => setNome(e.target.value)} aria-label="Nome do novo plano" placeholder="Nome do novo plano" className="flex-1 min-w-0 min-h-[44px] rounded-md border bg-background px-3 text-sm" />
          <button disabled={nome.trim().length < 2 || carga.estado !== "ok" || criando} onClick={() => void criar()} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest disabled:opacity-40">{criando ? "Criando…" : "Criar rascunho"}</button>
        </div>
      )}
      {carga.estado === "carregando" ? <div className="space-y-2" aria-busy="true"><div className="concave-3d h-16 animate-pulse rounded-lg" /><div className="concave-3d h-16 animate-pulse rounded-lg" /><span className="sr-only">Carregando…</span></div>
        : carga.estado === "ok" && carga.planos.length === 0 ? <p className="concave-3d rounded-lg px-4 py-3 text-sm text-muted-foreground">Nenhum plano cadastrado no catálogo PaxCare.</p>
        : carga.estado === "ok" ? <>
            <AdminCreditsCorporate />
            <Comparacao planos={carga.planos} />
            <AssinaturasPlanos />
            <ConsumoPlanos />
            <SimuladorPlanos planos={carga.planos} />
            {carga.planos.map((p) => <Editor key={`${p.id}-${p.status}`} plano={p} onDone={() => void carregar()} onMsg={setMsg} />)}
          </> : null}
    </div>
  );
}

export default function PaxCarePlanos() {
  return <PaxCarePlanosPainel />;
}
