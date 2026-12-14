import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";

// Transição comercial (titular). Configuração interna: não é contrato, cobrança nem recebimento. Cobrança e links ficam DESLIGADOS.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Emp = {
  empresaId: number; nome: string; tipoUnidade: string | null; categoria: string; planoCodigo: string;
  licencaCentavos: number; mensalidadeCentavos: number; inicioMes: string; modulos: string[]; celulas: string[]; editada: boolean;
  observacao: string | null; contratado: { status: string; mensalidadeCentavos: number } | null;
  potencial: { licenca: number; mensalidade: number }[]; cobradoCentavos: (number | null)[]; recebidoCentavos: (number | null)[];
};
type Dados = {
  meses: string[]; padroes: { licencaCentavos: number; mensalidadeCentavos: number; editado: boolean };
  planos: { codigo: string; nome: string; modulos: string[] }[]; empresas: Emp[];
  totaisMes: { licenca: number; mensalidade: number }[]; fontes: { cobranca: boolean; contratos: number };
};
const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const centavos = (s: string): number | null => { const t = s.trim().replace(/\./g, "").replace(",", "."); const n = Number(t); return t && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
const rotuloMes = (ym: string) => `${ym.slice(5)}/${ym.slice(0, 4)}`;
const soma = (v: (number | null)[]) => v.reduce<number>((s, x) => s + (x ?? 0), 0);
const campo = "min-h-[44px] w-full rounded-md border bg-background px-3 text-sm";

function Kpi({ titulo, children, nota }: { titulo: string; children: React.ReactNode; nota: string }) {
  return (
    <div className="panel-3d rounded-xl p-4 space-y-1">
      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{titulo}</p>
      <div className="text-xl text-primary">{children}</div>
      <p className="text-[11px] text-muted-foreground">{nota}</p>
    </div>
  );
}

export default function TransicaoComercial() {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<Emp | null>(null);
  const [busca, setBusca] = useState("");
  const [pad, setPad] = useState({ lic: "", men: "" });

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await fetch(`${BASE}/api/paxcare/transicao-comercial`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { setErro(j?.error ?? "Não foi possível carregar a transição comercial."); return; }
      setD(j); setPad({ lic: reais(j.padroes.licencaCentavos), men: reais(j.padroes.mensalidadeCentavos) });
    } catch { setErro("Falha de conexão. Tente novamente."); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  async function enviar(url: string, corpo: unknown, ok: string) {
    const r = await fetch(`${BASE}${url}`, { method: "PUT", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Não foi possível salvar."); return false; }
    setMsg(ok); await carregar(); return true;
  }

  const porCategoria = useMemo(() => {
    const m = new Map<string, { qtd: number; mes: number[] }>();
    for (const e of d?.empresas ?? []) {
      const c = m.get(e.categoria) ?? { qtd: 0, mes: Array(d!.meses.length).fill(0) };
      c.qtd++; e.potencial.forEach((p, i) => { c.mes[i] += p.licenca + p.mensalidade; }); m.set(e.categoria, c);
    }
    return [...m.entries()].sort((a, b) => b[1].qtd - a[1].qtd);
  }, [d]);

  if (erro) return <div role="alert" className="paxter-alert paxter-alert-amber p-4 text-sm">{erro} <button className="btn-3d-soft ml-3 px-3 min-h-[44px] text-xs font-black uppercase" onClick={() => void carregar()}>Tentar novamente</button></div>;
  if (!d) return <div className="concave-3d h-24 animate-pulse rounded-lg" aria-busy="true" />;

  const empresas = d.empresas.filter((e) => `${e.nome} ${e.categoria}`.toLowerCase().includes(busca.toLowerCase()));
  const mensalAtual = d.totaisMes[0].mensalidade;
  const licTotal = d.totaisMes.reduce((s, t) => s + t.licenca, 0);
  const potTotal = d.totaisMes.reduce((s, t) => s + t.licenca + t.mensalidade, 0);
  const recebido = d.empresas.reduce((s, e) => s + soma(e.recebidoCentavos), 0);
  const cobrado = d.empresas.reduce((s, e) => s + soma(e.cobradoCentavos), 0);

  return (
    <div className="space-y-5" data-testid="transicao-comercial">
      <header>
        <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Transição comercial</h1>
        <p className="text-muted-foreground text-xs mt-1">PaxMed B2B por empresa. Os planos PaxCare B2C Silver, Gold, Platinum e Diamond continuam em Planos PaxCare, sem assinantes inventados.</p>
      </header>
      <Link href="/transicao-comercial/governanca"><span className="btn-3d min-h-[44px] px-4 inline-flex items-center text-xs font-black uppercase tracking-widest cursor-pointer">Governança por empresa e 12 meses</span></Link>
      <div role="note" className="paxter-alert paxter-alert-amber p-4 text-sm" data-testid="aviso-transicao">
        CONFIGURAÇÃO INTERNA DE TRANSIÇÃO. Proposta não é contrato, cobrança nem recebimento. Cobrança automática e links de pagamento estão DESLIGADOS. Nada aqui altera contratos assinados, pacientes ou permissões clínicas.
      </div>
      {msg && <div role="status" className="concave-3d rounded-lg px-4 py-3 text-sm">{msg}</div>}

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Padrões">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Ponto de partida (editável)</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-black uppercase tracking-widest">Licença (R$)<input aria-label="Licença padrão" className={campo} value={pad.lic} onChange={(e) => setPad({ ...pad, lic: e.target.value })} /></label>
          <label className="text-xs font-black uppercase tracking-widest">Mensalidade B2B (R$)<input aria-label="Mensalidade padrão" className={campo} value={pad.men} onChange={(e) => setPad({ ...pad, men: e.target.value })} /></label>
          <button className="btn-3d min-h-[44px] self-end px-4 text-xs font-black uppercase tracking-widest" onClick={() => {
            const l = centavos(pad.lic), m = centavos(pad.men);
            if (l === null || m === null) { setMsg("Informe valores válidos."); return; }
            void enviar("/api/paxcare/transicao-comercial/padroes", { licencaCentavos: l, mensalidadeCentavos: m }, "Padrões salvos. Empresas ainda não editadas seguem os novos valores.");
          }}>Salvar padrões</button>
        </div>
        <p className="text-[11px] text-muted-foreground">{d.padroes.editado ? "Valores definidos pelo titular." : "Sugestão inicial do CEO-assistente (R$ 5.000,00 e R$ 499,00), ainda não alterada."}</p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Empresas reais" nota="Cadastros ativos em empresas."><span className="font-black">{d.empresas.length}</span></Kpi>
        <Kpi titulo="Potencial mensal (mês 1)" nota="Soma das mensalidades configuradas. É previsão."><Valor valor={mensalAtual / 100} /></Kpi>
        <Kpi titulo="Potencial em 36 meses" nota={`Licenças ${licTotal / 100 > 0 ? "incluídas" : ""}: licença no mês de início + mensalidades.`}><Valor valor={potTotal / 100} semCentavos /></Kpi>
        <Kpi titulo="Contratado / cobrado / recebido" nota={d.fontes.cobranca ? `${d.fontes.contratos} contrato(s) ativo(s) em cat_contratos; cobranças Asaas ligadas a empresas.` : "Fonte de cobranças indisponível: sem comprovação."}>
          <span className="text-sm font-black">{d.fontes.contratos} contratos · <Valor valor={cobrado / 100} /> · <Valor valor={recebido / 100} /></span>
        </Kpi>
      </div>

      <section className="panel-3d rounded-xl p-4 space-y-2" aria-label="Origem dos totais">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">De onde vem cada número</h2>
        <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-5">
          <li><b>Potencial</b>: cálculo desta tela = licença no mês de início + mensalidade de cada mês, a partir da configuração de cada empresa. Não é dinheiro garantido.</li>
          <li><b>Contratado</b>: só contrato com status ativo em cat_contratos. Proposta e configuração não contam.</li>
          <li><b>Cobrado e recebido</b>: só cobranças reais do Asaas ligadas à empresa (recebido = pago confirmado). Sem fonte, aparece "sem comprovação".</li>
        </ul>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2 overflow-x-auto" aria-label="Por categoria e mês">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Potencial por categoria e mês (36 meses)</h2>
        <table className="text-xs w-full min-w-[720px]">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-3">Categoria</th><th className="pr-3">Empresas</th>{d.meses.map((m) => <th key={m} className="px-2 whitespace-nowrap">{rotuloMes(m)}</th>)}</tr></thead>
          <tbody>
            {porCategoria.map(([cat, v]) => (
              <tr key={cat} className="border-t"><td className="py-1 pr-3 font-semibold">{cat}</td><td className="pr-3">{v.qtd}</td>
                {v.mes.map((x, i) => <td key={i} className="px-2 whitespace-nowrap"><Valor valor={x / 100} semCentavos /></td>)}</tr>
            ))}
            <tr className="border-t-2 font-black"><td className="py-1 pr-3">Total potencial</td><td>{d.empresas.length}</td>
              {d.totaisMes.map((t, i) => <td key={i} className="px-2 whitespace-nowrap"><Valor valor={(t.licenca + t.mensalidade) / 100} semCentavos /></td>)}</tr>
          </tbody>
        </table>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Empresas">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">Empresas ({empresas.length})</h2>
          <input aria-label="Buscar empresa" placeholder="Buscar empresa ou categoria" className={`${campo} max-w-xs`} value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="overflow-x-auto">
          <table className="text-xs w-full min-w-[860px]">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Empresa</th><th>Categoria</th><th>Plano</th><th>Licença</th><th>Mensalidade</th><th>Início</th><th>Cobrança</th><th>Contrato</th><th /></tr></thead>
            <tbody>
              {empresas.map((e) => (
                <tr key={e.empresaId} className="border-t" data-testid="linha-empresa">
                  <td className="py-1 font-semibold">{e.nome}</td><td>{e.categoria}</td>
                  <td>{e.planoCodigo}{!e.editada && <span className="text-muted-foreground"> (padrão não editado)</span>}</td>
                  <td><Valor valor={e.licencaCentavos / 100} /></td><td><Valor valor={e.mensalidadeCentavos / 100} /></td>
                  <td>{rotuloMes(e.inicioMes)}</td><td>Desligada</td>
                  <td>{e.contratado ? `Ativo` : "Sem contrato ativo"}</td>
                  <td><button className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => setSel(e)}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {sel && <Editor emp={sel} d={d} onClose={() => setSel(null)} onSalvar={async (corpo) => { if (await enviar(`/api/paxcare/transicao-comercial/empresas/${sel.empresaId}`, corpo, `Configuração de ${sel.nome} salva. Nenhuma cobrança foi criada.`)) setSel(null); }} />}
    </div>
  );
}

function Editor({ emp, d, onClose, onSalvar }: { emp: Emp; d: Dados; onClose: () => void; onSalvar: (c: unknown) => Promise<void> }) {
  const [f, setF] = useState({
    categoria: emp.categoria, plano: emp.planoCodigo, lic: reais(emp.licencaCentavos), men: reais(emp.mensalidadeCentavos), inicio: emp.inicioMes,
    modulos: emp.modulos.join(", "), celulas: emp.celulas.join(", "), obs: emp.observacao ?? "",
  });
  const [err, setErr] = useState<string | null>(null);
  const lista = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
  return (
    <div role="dialog" aria-label={`Editar ${emp.nome}`} className="panel-3d rounded-xl p-4 space-y-3 border-2" data-testid="editor-empresa">
      <h2 className="text-primary font-black text-sm uppercase tracking-widest">Editar: {emp.nome}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-black uppercase tracking-widest">Categoria<input className={campo} value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest">Plano
          <select className={campo} value={f.plano} onChange={(e) => setF({ ...f, plano: e.target.value })}>
            <option value="transicao">transicao</option>{d.planos.map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}
          </select></label>
        <label className="text-xs font-black uppercase tracking-widest">Início (AAAA-MM)<input className={campo} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest">Licença (R$)<input className={campo} value={f.lic} onChange={(e) => setF({ ...f, lic: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest">Mensalidade (R$)<input className={campo} value={f.men} onChange={(e) => setF({ ...f, men: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest">Observação<input className={campo} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest sm:col-span-2">Módulos (separe por vírgula)<input className={campo} value={f.modulos} onChange={(e) => setF({ ...f, modulos: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest">Células de governança<input className={campo} value={f.celulas} onChange={(e) => setF({ ...f, celulas: e.target.value })} /></label>
      </div>
      {err && <p role="alert" className="text-xs text-red-600">{err}</p>}
      <div className="overflow-x-auto"><table className="text-[11px] min-w-[720px]"><tbody>
        <tr><th className="pr-2 text-left">Mês</th>{d.meses.slice(0, 12).map((m) => <td key={m} className="px-2">{rotuloMes(m)}</td>)}</tr>
        <tr><th className="pr-2 text-left">Potencial</th>{emp.potencial.slice(0, 12).map((p, i) => <td key={i} className="px-2"><Valor valor={(p.licenca + p.mensalidade) / 100} semCentavos /></td>)}</tr>
        <tr><th className="pr-2 text-left">Cobrado</th>{emp.cobradoCentavos.slice(0, 12).map((v, i) => <td key={i} className="px-2">{v === null ? "sem comprovação" : <Valor valor={v / 100} semCentavos />}</td>)}</tr>
        <tr><th className="pr-2 text-left">Recebido</th>{emp.recebidoCentavos.slice(0, 12).map((v, i) => <td key={i} className="px-2">{v === null ? "sem comprovação" : <Valor valor={v / 100} semCentavos />}</td>)}</tr>
      </tbody></table></div>
      <div className="flex gap-2">
        <button className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest" onClick={() => {
          const l = centavos(f.lic), m = centavos(f.men);
          if (l === null || m === null || !/^\d{4}-(0[1-9]|1[0-2])$/.test(f.inicio)) { setErr("Confira licença, mensalidade e o mês de início (AAAA-MM)."); return; }
          void onSalvar({ categoria: f.categoria, planoCodigo: f.plano, licencaCentavos: l, mensalidadeCentavos: m, inicioMes: f.inicio, modulos: lista(f.modulos), celulas: lista(f.celulas), observacao: f.obs });
        }}>Salvar configuração</button>
        <button className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase tracking-widest" onClick={onClose}>Cancelar</button>
      </div>
    </div>
  );
}
