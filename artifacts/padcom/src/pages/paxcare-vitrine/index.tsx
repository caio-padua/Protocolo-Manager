import { useEffect, useMemo, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Potinho } from "./Potinho";

// PAXPHARMA: loja de formulas prontas do PaxCare (MODO DE TESTE: nada e cobrado, assinado ou enviado).
// O cliente ja esta logado na area dele: nao pede nome nem CPF.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Formula = { id: number; name: string; ativos: string | null; posologia: string | null; via: string | null; categoria: string | null; usos: number };
type Etapa = "sacola" | "pagamento" | "assinatura" | "entregue";
const ETAPAS: { k: Etapa; t: string }[] = [
  { k: "sacola", t: "1. Sacola" }, { k: "pagamento", t: "2. Pagamento" }, { k: "assinatura", t: "3. Assinatura" }, { k: "entregue", t: "4. Entrega" },
];
const sem = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function PaxPharma({ token, onSair }: { token?: string; onSair?: () => void } = {}) {
  const [lista, setLista] = useState<Formula[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [via, setVia] = useState("");
  const [sacola, setSacola] = useState<Record<number, number>>({});
  const [aberta, setAberta] = useState<number | null>(null);
  const [etapa, setEtapa] = useState<Etapa>("sacola");
  const [chave1, setChave1] = useState(true);

  useEffect(() => {
    fetch(`${BASE}/api/paxcare/vitrine/formulas`, { headers: token ? { Authorization: `Bearer ${token}` } : collabAuthHeaders() })
      .then(async (r) => { if (!r.ok) throw new Error(); const j = await r.json(); setLista(j.formulas); })
      .catch(() => { setErro("Não foi possível carregar as fórmulas."); setLista([]); });
  }, [token]);

  const vias = useMemo(() => Array.from(new Set((lista ?? []).map((f) => (f.via ?? "").trim()).filter(Boolean))).sort(), [lista]);
  const filtrada = useMemo(() => {
    const q = sem(busca).trim();
    return (lista ?? []).filter((f) => (!via || (f.via ?? "").trim() === via) && (!q || sem(`${f.name} ${f.ativos ?? ""}`).includes(q)));
  }, [lista, busca, via]);
  const itens = (lista ?? []).filter((f) => sacola[f.id] > 0);
  const total = itens.reduce((n, f) => n + sacola[f.id], 0);
  const mais = (id: number) => setSacola((s) => ({ ...s, [id]: (s[id] ?? 0) + 1 }));
  const menos = (id: number) => setSacola((s) => { const n = (s[id] ?? 0) - 1; const c = { ...s }; if (n > 0) c[id] = n; else delete c[id]; return c; });
  const idx = ETAPAS.findIndex((e) => e.k === etapa);
  const btn = "bevel-3d min-h-[44px] rounded-md px-4 text-xs font-black uppercase tracking-wide disabled:opacity-60";
  const pequeno = "bevel-3d min-h-[44px] min-w-[44px] rounded-md text-base font-black";

  return (
    <div className="w-full space-y-4" data-testid="vitrine-tela-cheia">
      <header className="panel-3d rounded-xl p-5 flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-accent text-[9px] font-black uppercase tracking-widest">PaxCare · Modo de teste</p>
          <h1 className="text-primary font-black text-3xl sm:text-4xl" style={{ fontFamily: "'EB Garamond', serif" }}>PAXPHARMA</h1>
          <p className="text-muted-foreground text-sm mt-1">Fórmulas prontas e rápidas, com composição e posologia. Nada aqui cobra, assina ou envia: é uma simulação.</p>
        </div>
        <span className="concave-3d rounded-md px-4 min-h-[44px] inline-flex items-center text-xs font-black uppercase">Sacola ({total})</span>
        {onSair && <button type="button" onClick={onSair} className={btn}>Sair da loja</button>}
      </header>

      <section className="grid gap-2 grid-cols-2 lg:grid-cols-4" aria-label="Benefícios">
        {["Composição e posologia", "Receita assinada", "Entrega no telefone do cadastro", "Sem substância controlada"].map((t) => (
          <div key={t} className="panel-3d-sub rounded-lg px-3 py-3 text-[11px] font-black uppercase tracking-wide text-center">{t}</div>
        ))}
      </section>

      {erro && <div role="status" className="concave-3d rounded-lg px-4 py-3 text-sm">{erro}</div>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] items-start">
        <div className="space-y-3 min-w-0">
          <div className="panel-3d-sub rounded-xl p-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar fórmula ou ativo" aria-label="Buscar fórmula" className="field-engraved w-full min-h-[44px] rounded-md px-3 text-sm" />
            <select value={via} onChange={(e) => setVia(e.target.value)} aria-label="Filtrar por via" className="field-engraved w-full min-h-[44px] rounded-md px-3 text-sm">
              <option value="">Todas as vias</option>
              {vias.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          {lista === null && <p className="text-sm text-muted-foreground">Carregando...</p>}
          <p className="text-xs text-muted-foreground">{filtrada.length} fórmulas encontradas</p>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {filtrada.map((f) => {
              const q = sacola[f.id] ?? 0;
              const abre = aberta === f.id;
              return (
                <article key={f.id} className="panel-3d-sub rounded-lg p-3 flex flex-col gap-2">
                  <div className="h-36 mx-auto w-28"><Potinho nome={f.name} /></div>
                  <h2 className="text-primary font-black text-sm uppercase text-center">{f.name}</h2>
                  {f.via && <span className="concave-3d self-center rounded-md px-2 py-1 text-[10px] font-black uppercase">{f.via}</span>}
                  <p className={`text-xs text-muted-foreground whitespace-pre-line ${abre ? "" : "line-clamp-4"}`}>{f.ativos ?? "Sem composição cadastrada"}</p>
                  {abre && f.posologia && <p className="text-xs whitespace-pre-line"><b>Posologia:</b> {f.posologia.split(";").join("\n")}</p>}
                  <button type="button" aria-expanded={abre} onClick={() => setAberta(abre ? null : f.id)} className={btn}>Detalhes</button>
                  <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] gap-2 mt-auto items-center">
                    <button type="button" onClick={() => menos(f.id)} className={`${pequeno} ${q ? "" : "invisible"}`} aria-label="Tirar uma unidade">-</button>
                    <button type="button" onClick={() => mais(f.id)} className={btn}>Adicionar{q ? ` (${q})` : ""}</button>
                    <button type="button" onClick={() => mais(f.id)} className={`${pequeno} ${q ? "" : "invisible"}`} aria-label="Pôr mais uma unidade">+</button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <aside className="panel-3d rounded-xl p-4 space-y-3 xl:sticky xl:top-24" aria-label="Sacola" id="sacola-pharma">
          <h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>Sua sacola</h2>
          <nav className="flex flex-wrap gap-1.5" aria-label="Etapas">
            {ETAPAS.map((e, i) => <span key={e.k} className={`concave-3d rounded-md px-2 py-1.5 text-[10px] font-black uppercase ${i === idx ? "text-accent" : i < idx ? "text-primary" : "text-muted-foreground"}`}>{e.t}</span>)}
          </nav>

          {etapa === "sacola" && (
            <>
              {itens.length === 0 && <p className="text-sm text-muted-foreground">A sacola está vazia. Toque em Adicionar numa fórmula.</p>}
              <ul className="space-y-2">
                {itens.map((f) => (
                  <li key={f.id} className="concave-3d rounded-md px-3 py-2 flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate font-bold uppercase text-xs">{f.name}</span>
                    <span className="shrink-0 text-xs">x {sacola[f.id]}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Preço ainda não definido: o Dr. Caio decide.</p>
              <button type="button" disabled={!total} onClick={() => setEtapa("pagamento")} className={`${btn} w-full`}>Ir para o pagamento</button>
            </>
          )}
          {etapa === "pagamento" && (
            <>
              <p className="text-sm">{total} unidade(s) em {itens.length} fórmula(s). Neste teste o pagamento é simulado.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setEtapa("sacola")} className={btn}>Voltar</button>
                <button type="button" onClick={() => setEtapa("assinatura")} className={btn}>Simular pagamento</button>
              </div>
            </>
          )}
          {etapa === "assinatura" && (
            <>
              {!token && (
                <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={chave1} onChange={(e) => setChave1(e.target.checked)} />
                  <span><b>Chave 1:</b> o humano valida antes de liberar</span></label>
              )}
              <p className="text-sm">{chave1 ? "Pedido pago. Aguardando a clínica liberar a receita." : "Pedido pago. O sistema assina sozinho com o certificado digital."}</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setEtapa("pagamento")} className={btn}>Voltar</button>
                <button type="button" onClick={() => setEtapa("entregue")} className={btn}>{chave1 ? "Clínica libera (simulado)" : "Assinar (simulado)"}</button>
              </div>
            </>
          )}
          {etapa === "entregue" && (
            <>
              <p className="text-sm">Sua receita com {itens.length} fórmula(s) foi assinada e enviada ao telefone do seu cadastro (simulado).</p>
              <p className="text-xs text-muted-foreground">{chave1 ? "Liberada pela clínica." : "Liberada pela IA: vai para a fila de ratificação e retificação."}</p>
              <button type="button" onClick={() => { setSacola({}); setEtapa("sacola"); }} className={`${btn} w-full`}>Novo pedido de teste</button>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
