import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";

// Governança comercial (titular): plano, módulos, mensalidade e licença por empresa; 12 meses consolidados; projeção.
// Estimativa NÃO é pagamento recebido, contrato firmado nem histórico comprovado. Cobrança, links e contratação ficam DESLIGADOS.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Plano = { codigo: string; nome: string; modulos: string[]; precoMensalCentavos: number | null; faixa: string | null };
type Emp = {
  empresaId: number; nome: string; categoria: string; planoCodigo: string; planoNome: string; faixa: string | null; modulos: string[];
  mensalidadeCentavos: number; licencaCentavos: number; inicioMes: string; editada: boolean; observacao: string | null; celulas: string[];
  contratado: { status: string; mensalidadeCentavos: number } | null;
};
type Mes = {
  mes: string; estimadoMensalidades: number; recebidoPlano: number | null; recebidoAvulso: number | null; recebidoTeste: number | null;
  recebidoSemOrigem: number | null; mediaEstimado3m: number | null; mediaRecebidoPlano3m: number | null;
};
type Soma = { estimadoMensalidades: number; recebidoPlano: number | null; recebidoAvulso: number | null; recebidoTeste: number | null; recebidoSemOrigem: number | null };
type Dados = {
  mesBase: string; avisoEstimativa: string; fontePagamentos: boolean; empresas: Emp[]; planos: Plano[];
  distribuicao: { codigo: string; nome: string; faixa: string | null; qtd: number; mensalidade: number; licenca: number }[];
  criterio: string[]; semPlanoProposto: number; meses: Mes[]; resumo3m: Soma; totais12m: Soma; contratosAtivos: number;
  projecao: { mes: string; licenca: number; mensalidade: number; total: number; empresasComMensalidade: number }[]; projecaoTotal: number;
};
const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const centavos = (s: string): number | null => { const t = s.trim().replace(/\./g, "").replace(",", "."); const n = Number(t); return t && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
const rotuloMes = (ym: string) => `${ym.slice(5)}/${ym.slice(0, 4)}`;
const ROTULO_FAIXA: Record<string, string> = { minima: "Mínima", media: "Média", maxima: "Máxima" };
const campo = "min-h-[44px] w-full rounded-md border bg-background px-3 text-sm";
const R = ({ c }: { c: number | null }) => (c === null ? <span className="text-muted-foreground">sem fonte</span> : <Valor valor={c / 100} />);

function Kpi({ titulo, nota, children }: { titulo: string; nota: string; children: React.ReactNode }) {
  return (
    <div className="panel-3d rounded-xl p-4 space-y-1">
      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{titulo}</p>
      <div className="text-xl text-primary font-black">{children}</div>
      <p className="text-[11px] text-muted-foreground">{nota}</p>
    </div>
  );
}

export default function TransicaoGovernanca() {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<Emp | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("todos");

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await fetch(`${BASE}/api/paxcare/transicao-comercial/governanca`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j) { setErro(j?.error ?? "Não foi possível carregar a governança comercial."); return; }
      setD(j);
    } catch { setErro("Falha de conexão. Tente novamente."); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const lista = useMemo(() => (d?.empresas ?? []).filter((e) =>
    (filtro === "todos" || e.planoCodigo === filtro) && `${e.nome} ${e.categoria}`.toLowerCase().includes(busca.toLowerCase())), [d, busca, filtro]);

  async function salvar(id: number, corpo: unknown, nome: string) {
    const r = await fetch(`${BASE}/api/paxcare/transicao-comercial/empresas/${id}`, { method: "PUT", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Não foi possível salvar."); return; }
    setMsg(`Configuração de ${nome} salva. Nenhuma cobrança, link ou contrato foi criado.`); setSel(null); await carregar();
  }

  if (erro) return <div role="alert" className="paxter-alert paxter-alert-amber p-4 text-sm">{erro} <button className="btn-3d-soft ml-3 px-3 min-h-[44px] text-xs font-black uppercase" onClick={() => void carregar()}>Tentar novamente</button></div>;
  if (!d) return <div className="concave-3d h-24 animate-pulse rounded-lg" aria-busy="true" />;

  const mensalTotal = d.empresas.reduce((s, e) => s + e.mensalidadeCentavos, 0);
  const licencaTotal = d.empresas.reduce((s, e) => s + e.licencaCentavos, 0);

  return (
    <div className="space-y-5" data-testid="transicao-governanca">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Governança comercial por empresa</h1>
          <p className="text-muted-foreground text-xs mt-1">Plano, módulos, mensalidade e licença de cada empresa ativa, com 12 meses consolidados e projeção.</p>
        </div>
        <Link href="/transicao-comercial"><span className="btn-3d-soft min-h-[44px] px-4 inline-flex items-center text-xs font-black uppercase tracking-widest cursor-pointer">Potencial 36 meses</span></Link>
      </header>

      <div role="note" className="paxter-alert paxter-alert-amber p-4 text-sm" data-testid="aviso-estimativa">
        {d.avisoEstimativa} Cobrança automática, links de pagamento, contratação automática e comunicação externa estão DESLIGADOS.
      </div>
      {msg && <div role="status" className="concave-3d rounded-lg px-4 py-3 text-sm">{msg}</div>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Empresas com plano proposto" nota={`${d.semPlanoProposto} sem plano proposto. Proposta, não contrato.`}><span>{d.empresas.length - d.semPlanoProposto} de {d.empresas.length}</span></Kpi>
        <Kpi titulo="Mensalidade potencial por mês" nota="Soma das mensalidades propostas. Estimativa."><R c={mensalTotal} /></Kpi>
        <Kpi titulo="Licenças potenciais (única vez)" nota="Entram no mês de início de cada empresa. Estimativa."><R c={licencaTotal} /></Kpi>
        <Kpi titulo="Contratos firmados" nota="Contrato ativo no catálogo comercial. Só isso conta."><span>{d.contratosAtivos}</span></Kpi>
      </div>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Distribuição">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Distribuição entre planos e critério</h2>
        <div className="overflow-x-auto">
          <table className="text-xs w-full min-w-[560px]">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Faixa</th><th>Plano</th><th>Empresas</th><th>Mensalidade por empresa</th><th>Mensalidade total</th><th>Licença total</th></tr></thead>
            <tbody>
              {d.distribuicao.map((x) => (
                <tr key={x.codigo} className="border-t" data-testid="linha-distribuicao">
                  <td className="py-1">{x.faixa ? ROTULO_FAIXA[x.faixa] : "Manual"}</td><td className="font-semibold">{x.nome}</td><td>{x.qtd}</td>
                  <td><R c={Math.round(x.mensalidade / x.qtd)} /></td><td><R c={x.mensalidade} /></td><td><R c={x.licenca} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-5">{d.criterio.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="text-[11px] text-muted-foreground">Preço da mensalidade = valor do plano no catálogo comercial. Licença = padrão da transição. Ambos editáveis por empresa.</p>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2 overflow-x-auto" aria-label="Últimos 12 meses">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Últimos 12 meses consolidados</h2>
        <p className="text-[11px] text-muted-foreground">Coluna "Estimado" = mensalidades dos planos propostos, como se já valessem. NÃO é recebimento. Colunas "Recebido" = pagamentos reais do Asaas por data de pagamento, separados por natureza. Pagamento avulso, teste e sem origem NÃO são mensalidade de plano.</p>
        <table className="text-xs w-full min-w-[820px]">
          <thead><tr className="text-left text-muted-foreground">
            <th className="py-1">Mês</th><th>Estimado (plano proposto)</th><th>Média 3 meses estimada</th><th>Recebido de plano (real)</th><th>Média 3 meses recebido de plano</th>
            <th>Avulsos (real, não é plano)</th><th>Testes (real, não é plano)</th><th>Sem origem (real, não é plano)</th></tr></thead>
          <tbody>
            {d.meses.map((m) => (
              <tr key={m.mes} className="border-t" data-testid="linha-mes">
                <td className="py-1 font-semibold">{rotuloMes(m.mes)}</td><td><R c={m.estimadoMensalidades} /></td><td>{m.mediaEstimado3m === null ? "—" : <R c={m.mediaEstimado3m} />}</td>
                <td><R c={m.recebidoPlano} /></td><td>{m.mediaRecebidoPlano3m === null ? "—" : <R c={m.mediaRecebidoPlano3m} />}</td>
                <td><R c={m.recebidoAvulso} /></td><td><R c={m.recebidoTeste} /></td><td><R c={m.recebidoSemOrigem} /></td>
              </tr>
            ))}
            <tr className="border-t-2 font-black" data-testid="total-12m"><td className="py-1">Total 12 meses</td><td><R c={d.totais12m.estimadoMensalidades} /></td><td>—</td>
              <td><R c={d.totais12m.recebidoPlano} /></td><td>—</td><td><R c={d.totais12m.recebidoAvulso} /></td><td><R c={d.totais12m.recebidoTeste} /></td><td><R c={d.totais12m.recebidoSemOrigem} /></td></tr>
            <tr className="font-black" data-testid="media-3m"><td className="py-1">Média dos últimos 3 meses</td><td><R c={d.resumo3m.estimadoMensalidades} /></td><td>—</td>
              <td><R c={d.resumo3m.recebidoPlano} /></td><td>—</td><td><R c={d.resumo3m.recebidoAvulso} /></td><td><R c={d.resumo3m.recebidoTeste} /></td><td><R c={d.resumo3m.recebidoSemOrigem} /></td></tr>
          </tbody>
        </table>
        {!d.fontePagamentos && <p role="alert" className="text-xs text-red-600">Fonte de pagamentos indisponível: os valores recebidos ficam sem comprovação.</p>}
        {d.totais12m.recebidoPlano === 0 && <p className="text-[11px] text-muted-foreground">Nenhuma cobrança de plano consta no Asaas nesta janela: o recebido de plano é zero comprovado, não omissão.</p>}
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2 overflow-x-auto" aria-label="Projeção">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Projeção dos próximos 12 meses (potencial estimado)</h2>
        <table className="text-xs w-full min-w-[640px]">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1">Mês</th><th>Empresas com mensalidade</th><th>Mensalidades</th><th>Licenças</th><th>Total potencial</th></tr></thead>
          <tbody>
            {d.projecao.map((p) => (
              <tr key={p.mes} className="border-t" data-testid="linha-projecao"><td className="py-1 font-semibold">{rotuloMes(p.mes)}</td><td>{p.empresasComMensalidade}</td><td><R c={p.mensalidade} /></td><td><R c={p.licenca} /></td><td><R c={p.total} /></td></tr>
            ))}
            <tr className="border-t-2 font-black"><td className="py-1">Total 12 meses</td><td /><td /><td /><td><R c={d.projecaoTotal} /></td></tr>
          </tbody>
        </table>
        <p className="text-[11px] text-muted-foreground">Previsão calculada dos planos propostos e do mês de início de cada empresa. Não é contrato nem cobrança.</p>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Empresas">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">Empresas ({lista.length})</h2>
          <input aria-label="Buscar empresa" placeholder="Buscar empresa ou categoria" className={`${campo} max-w-xs`} value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Filtrar por plano" className={`${campo} max-w-[200px]`} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="todos">Todos os planos</option>{d.planos.map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}<option value="transicao">Transição (sem plano)</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="text-xs w-full min-w-[960px]">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Empresa</th><th>Categoria</th><th>Faixa</th><th>Plano</th><th>Módulos</th><th>Mensalidade</th><th>Licença</th><th>Início</th><th>Cobrança</th><th /></tr></thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.empresaId} className="border-t align-top" data-testid="linha-empresa">
                  <td className="py-1 font-semibold">{e.nome}</td><td>{e.categoria}</td><td>{e.faixa ? ROTULO_FAIXA[e.faixa] : "Manual"}</td>
                  <td>{e.planoNome}{!e.editada && <span className="text-muted-foreground"> (sem proposta)</span>}</td>
                  <td className="max-w-[240px]">{e.modulos.length ? e.modulos.join(", ") : "—"}</td>
                  <td><R c={e.mensalidadeCentavos} /></td><td><R c={e.licencaCentavos} /></td><td>{rotuloMes(e.inicioMes)}</td><td>Desligada</td>
                  <td><button className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => setSel(e)}>Editar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {sel && <Editor emp={sel} planos={d.planos} onClose={() => setSel(null)} onSalvar={(c) => salvar(sel.empresaId, c, sel.nome)} />}
    </div>
  );
}

function Editor({ emp, planos, onClose, onSalvar }: { emp: Emp; planos: Plano[]; onClose: () => void; onSalvar: (c: unknown) => Promise<void> }) {
  const [f, setF] = useState({ plano: emp.planoCodigo, lic: reais(emp.licencaCentavos), men: reais(emp.mensalidadeCentavos), inicio: emp.inicioMes, modulos: emp.modulos.join(", "), obs: emp.observacao ?? "" });
  const [err, setErr] = useState<string | null>(null);
  function trocarPlano(codigo: string) {
    const p = planos.find((x) => x.codigo === codigo);
    setF((a) => ({ ...a, plano: codigo, men: p?.precoMensalCentavos != null ? reais(p.precoMensalCentavos) : a.men, modulos: p ? p.modulos.join(", ") : a.modulos }));
  }
  return (
    <div role="dialog" aria-label={`Editar ${emp.nome}`} className="panel-3d rounded-xl p-4 space-y-3 border-2" data-testid="editor-empresa">
      <h2 className="text-primary font-black text-sm uppercase tracking-widest">Editar: {emp.nome}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-black uppercase tracking-widest">Plano
          <select className={campo} value={f.plano} onChange={(e) => trocarPlano(e.target.value)}>
            <option value="transicao">Transição (sem plano)</option>{planos.map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}{p.precoMensalCentavos != null ? ` (R$ ${reais(p.precoMensalCentavos)})` : ""}</option>)}
          </select></label>
        <label className="text-xs font-black uppercase tracking-widest">Mensalidade (R$)<input className={campo} value={f.men} onChange={(e) => setF({ ...f, men: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest">Licença (R$)<input className={campo} value={f.lic} onChange={(e) => setF({ ...f, lic: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest">Início (AAAA-MM)<input className={campo} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest sm:col-span-2">Módulos (separe por vírgula)<input className={campo} value={f.modulos} onChange={(e) => setF({ ...f, modulos: e.target.value })} /></label>
        <label className="text-xs font-black uppercase tracking-widest sm:col-span-3">Observação<input className={campo} value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value })} /></label>
      </div>
      {err && <p role="alert" className="text-xs text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest" onClick={() => {
          const l = centavos(f.lic), m = centavos(f.men);
          if (l === null || m === null || !/^\d{4}-(0[1-9]|1[0-2])$/.test(f.inicio)) { setErr("Confira licença, mensalidade e o mês de início (AAAA-MM)."); return; }
          void onSalvar({ categoria: null, planoCodigo: f.plano, licencaCentavos: l, mensalidadeCentavos: m, inicioMes: f.inicio, modulos: f.modulos.split(",").map((x) => x.trim()).filter(Boolean), celulas: emp.celulas, observacao: f.obs });
        }}>Salvar configuração</button>
        <button className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase tracking-widest" onClick={onClose}>Cancelar</button>
      </div>
    </div>
  );
}
