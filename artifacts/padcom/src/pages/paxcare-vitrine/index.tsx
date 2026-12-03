import { useEffect, useMemo, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Potinho } from "./Potinho";

// PAXCARE > VITRINE DE FORMULAS PRONTAS (MODO DE TESTE): nada e cobrado, assinado ou enviado.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Formula = { id: number; name: string; ativos: string | null; posologia: string | null; via: string | null; categoria: string | null; usos: number };
type Etapa = "vitrine" | "identificacao" | "pagamento" | "assinatura" | "entregue";
const ETAPAS: { k: Etapa; t: string }[] = [
  { k: "vitrine", t: "1. Escolher" }, { k: "identificacao", t: "2. Nome e CPF" }, { k: "pagamento", t: "3. Pagamento" },
  { k: "assinatura", t: "4. Assinatura" }, { k: "entregue", t: "5. Entrega" },
];
const cpfMask = (v: string) => v.replace(/\D/g, "").slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");

const CORES = ["#2b5cab", "#2e8b57", "#8a2d3b", "#b9770e", "#5b3a8a", "#16808a"];

export default function PaxCareVitrine({ token, onSair }: { token?: string; onSair?: () => void } = {}) {
  const [lista, setLista] = useState<Formula[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [carrinho, setCarrinho] = useState<number[]>([]);
  const [etapa, setEtapa] = useState<Etapa>("vitrine");
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [chave1, setChave1] = useState(true);

  useEffect(() => {
    fetch(`${BASE}/api/paxcare/vitrine/formulas`, { headers: token ? { Authorization: `Bearer ${token}` } : collabAuthHeaders() })
      .then(async (r) => { if (!r.ok) throw new Error(); const j = await r.json(); setLista(j.formulas); })
      .catch(() => { setErro("Não foi possível carregar as fórmulas."); setLista([]); });
  }, []);

  const filtrada = useMemo(() => {
    const q = busca.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return (lista ?? []).filter((f) => !q || `${f.name} ${f.ativos ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q));
  }, [lista, busca]);
  const escolhidas = (lista ?? []).filter((f) => carrinho.includes(f.id));
  const alterna = (id: number) => setCarrinho((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const cpfOk = cpf.replace(/\D/g, "").length === 11;
  const idx = ETAPAS.findIndex((e) => e.k === etapa);
  const rot = "block text-[10px] font-black uppercase tracking-widest text-primary mb-1";
  const campo = "w-full min-h-[44px] rounded-md border bg-background px-3 text-sm";
  const btn = "bevel-3d min-h-[44px] rounded-md px-4 text-sm font-black uppercase tracking-wide disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-50 overflow-auto text-[#f4e3b0]" style={{ background: "linear-gradient(#2a0a12,#3a0d18)" }} data-testid="vitrine-tela-cheia">
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 px-4 sm:px-8 py-3 border-b border-[#c9a24a]/40" style={{ background: "#3a0d18" }}>
      <b className="text-[#e6c75a] text-xl tracking-[.25em] mr-4" style={{ fontFamily: "'EB Garamond', serif" }}>PAXLAB</b>
      {["Suplementos", "Manipulados", "Injetáveis", "Receitas"].map((c) => (
        <button key={c} type="button" onClick={() => c !== "Manipulados" && c !== "Suplementos" ? setErro(`${c}: em breve nesta vitrine de teste.`) : setErro(null)} className="rounded-md border border-[#c9a24a]/50 px-3 min-h-[40px] text-sm bg-[#5a1626]">{c}</button>
      ))}
      <span className="ml-auto rounded-full border border-[#c9a24a]/60 px-3 min-h-[40px] flex items-center text-sm">Sacola ({carrinho.length})</span>
    </div>
    <section className="px-4 sm:px-8 py-10 text-center" style={{ background: "radial-gradient(circle at 70% 30%,#7a2335,#2a0a12 70%)" }}>
      <p className="text-[10px] font-black uppercase tracking-widest text-[#e6c75a]">Suplementos e fórmulas PaxLab</p>
      <h2 className="text-4xl sm:text-5xl mt-2" style={{ fontFamily: "'EB Garamond', serif" }}>PaxLab · <span className="text-[#e6c75a]">Suplementos e fórmulas</span></h2>
      <p className="mt-2 text-sm opacity-80">Explore fórmulas prontas, com composição por dose, em um só lugar.</p>
    </section>
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-4">
      <header className="panel-3d rounded-xl p-5 text-foreground">
        <p className="text-accent text-[9px] font-black uppercase tracking-widest">PaxCare · Modo de teste</p>
        <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Vitrine de fórmulas prontas</h1>
        <a href={`${BASE}/area`} onClick={(e) => { e.preventDefault(); if (onSair) onSair(); else history.back(); }} className="bevel-3d inline-flex min-h-[44px] items-center rounded-md px-4 text-sm font-black uppercase float-right">Sair da vitrine</a>
        <p className="text-muted-foreground text-xs mt-1">Fórmulas reais do sistema, sem substância controlada. Nada aqui cobra, assina ou envia: é uma simulação para ver o caminho completo.</p>
      </header>

      <nav className="panel-3d rounded-xl p-3 flex flex-wrap gap-2" aria-label="Etapas">
        {ETAPAS.map((e, i) => (
          <span key={e.k} className={`concave-3d rounded-md px-3 py-2 text-[11px] font-black uppercase ${i === idx ? "text-accent" : i < idx ? "text-primary" : "text-muted-foreground"}`}>{e.t}</span>
        ))}
      </nav>

      <section className="panel-3d rounded-xl p-4 flex flex-wrap items-center gap-4" aria-label="Chaves">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={chave1} onChange={(e) => setChave1(e.target.checked)} />
          <span><b>Chave 1:</b> o humano valida antes de liberar</span></label>
        <span className="text-xs text-muted-foreground">
          {chave1 ? "Ligada: o pedido pago espera o humano liberar; então o sistema assina e entrega." : "Desligada: o sistema assina e entrega sozinho; a Chave 2 manda para a fila de ratificação."}
        </span>
      </section>

      {erro && <div role="status" className="concave-3d rounded-lg px-4 py-3 text-sm">{erro}</div>}

      {etapa === "vitrine" && (
        <>
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar fórmula ou ativo" className={campo} aria-label="Buscar fórmula" />
          {lista === null && <p className="text-sm text-muted-foreground">Carregando...</p>}
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filtrada.map((f) => {
              const dentro = carrinho.includes(f.id);
              return (
                <article key={f.id} className="rounded-lg p-3 flex flex-col gap-2 border border-[#c9a24a]/50" style={{ background: "#4a1220" }}>
                  <div className="h-36 mx-auto w-28"><Potinho nome={f.name} cor={CORES[f.id % CORES.length]} /></div>
                  <h2 className="text-[#e6c75a] font-black text-sm uppercase text-center">{f.name}</h2>
                  <p className="text-xs opacity-80 whitespace-pre-line line-clamp-5">{f.ativos ?? "Sem composição cadastrada"}</p>
                  {f.posologia && <p className="text-[11px]"><b>Posologia:</b> {f.posologia.split(";")[0]}</p>}
                  <button type="button" onClick={() => alterna(f.id)} className={`${btn} mt-auto`}>{dentro ? "Retirar" : "Adicionar"}</button>
                </article>
              );
            })}
          </div>
          <div className="panel-3d rounded-xl p-4 flex items-center justify-between gap-3">
            <span className="text-sm"><b>{escolhidas.length}</b> fórmula(s) escolhida(s)</span>
            <button type="button" disabled={!escolhidas.length} onClick={() => setEtapa("identificacao")} className={btn}>Continuar</button>
          </div>
        </>
      )}

      {etapa === "identificacao" && (
        <section className="panel-3d rounded-xl p-4 space-y-3">
          <p className="text-sm">O cliente confirma o nome e o CPF. O documento sai para o telefone que já está no cadastro.</p>
          <div><label className={rot} htmlFor="vn">Nome completo</label><input id="vn" value={nome} onChange={(e) => setNome(e.target.value)} className={campo} /></div>
          <div><label className={rot} htmlFor="vc">CPF</label><input id="vc" value={cpf} inputMode="numeric" onChange={(e) => setCpf(cpfMask(e.target.value))} className={campo} /></div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEtapa("vitrine")} className={btn}>Voltar</button>
            <button type="button" disabled={nome.trim().length < 3 || !cpfOk} onClick={() => setEtapa("pagamento")} className={btn}>Continuar</button>
          </div>
        </section>
      )}

      {etapa === "pagamento" && (
        <section className="panel-3d rounded-xl p-4 space-y-3">
          <ul className="text-sm list-disc pl-5">{escolhidas.map((f) => <li key={f.id}>{f.name}</li>)}</ul>
          <p className="text-xs text-muted-foreground">Preço ainda não definido: o Dr. Caio decide. Neste teste o pagamento é simulado.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEtapa("identificacao")} className={btn}>Voltar</button>
            <button type="button" onClick={() => setEtapa("assinatura")} className={btn}>Simular pagamento</button>
          </div>
        </section>
      )}

      {etapa === "assinatura" && (
        <section className="panel-3d rounded-xl p-4 space-y-3">
          <p className="text-sm">{chave1 ? "Pedido pago. Aguardando um humano liberar." : "Pedido pago. O sistema assina sozinho com o certificado digital."}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setEtapa("pagamento")} className={btn}>Voltar</button>
            <button type="button" onClick={() => setEtapa("entregue")} className={btn}>{chave1 ? "Humano libera (simulado)" : "Assinar e entregar (simulado)"}</button>
          </div>
        </section>
      )}

      {etapa === "entregue" && (
        <section className="panel-3d rounded-xl p-4 space-y-3">
          <p className="text-sm"><b>{nome}</b>, sua receita com {escolhidas.length} fórmula(s) foi assinada e enviada ao telefone do cadastro (simulado).</p>
          <p className="text-xs text-muted-foreground">{chave1 ? "Liberada por humano." : "Liberada pela IA: vai para a fila de ratificação e retificação."}</p>
          <button type="button" onClick={() => { setCarrinho([]); setNome(""); setCpf(""); setEtapa("vitrine"); }} className={btn}>Novo pedido de teste</button>
        </section>
      )}
    </div>
    </div>
  );
}
