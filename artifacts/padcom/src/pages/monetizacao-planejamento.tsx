import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";
import { carregarMonetizacao, rotuloMes, type DadosMon, type Meta } from "./monetizacao";

// Planejamento de metas (titular): metas baixa, média e alta editáveis + simulador com listas suspensas.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const V = ({ c }: { c: number }) => <Valor valor={c / 100} />;
const campo = "min-h-[44px] w-full rounded-md border bg-background px-3 text-sm";
type Linha = { chave: number; empresaId: number | null; plano: string; licenca: string; inicio: string };

async function enviar(url: string, corpo: unknown): Promise<string | null> {
  const r = await fetch(`${BASE}${url}`, { method: "PUT", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? null : (j.error ?? "Não foi possível salvar.");
}

function CartaoMeta({ m, d, onSalvo, onMsg }: { m: Meta; d: DadosMon; onSalvo: () => void; onMsg: (s: string) => void }) {
  const [qtd, setQtd] = useState(String(m.qtd)); const [plano, setPlano] = useState(m.planoCodigo); const [lic, setLic] = useState(m.licencaCodigo);
  useEffect(() => { setQtd(String(m.qtd)); setPlano(m.planoCodigo); setLic(m.licencaCodigo); }, [m]);
  const n = Number(qtd); const valido = Number.isInteger(n) && n >= 0 && n <= 1000;
  const preco = d.planos.find((p) => p.codigo === plano)?.precoMensalCentavos ?? 0; const lv = d.licencas.find((l) => l.codigo === lic)?.valorCentavos ?? 0;
  const mrr = d.resumo.mrrCentavos;
  return (
    <div className="panel-3d rounded-xl p-4 space-y-3" data-testid={`meta-${m.codigo}`}>
      <h3 className="text-primary font-black text-sm uppercase tracking-widest">{m.rotulo}</h3>
      <label className="text-xs font-black uppercase tracking-widest block">Novas empresas<input aria-label={`${m.rotulo} novas empresas`} className={campo} value={qtd} onChange={(e) => setQtd(e.target.value)} /></label>
      <label className="text-xs font-black uppercase tracking-widest block">Plano de mensalidade
        <select aria-label={`${m.rotulo} plano`} className={campo} value={plano} onChange={(e) => setPlano(e.target.value)}>{d.planos.map((p) => <option key={p.codigo} value={p.codigo}>{p.nome}</option>)}</select></label>
      <label className="text-xs font-black uppercase tracking-widest block">Plano de licença
        <select aria-label={`${m.rotulo} licença`} className={campo} value={lic} onChange={(e) => setLic(e.target.value)}>{d.licencas.map((l) => <option key={l.codigo} value={l.codigo}>{l.nome}</option>)}</select></label>
      <dl className="text-xs space-y-1">
        <div className="flex justify-between"><dt>Mensalidades por mês hoje</dt><dd><V c={mrr} /></dd></div>
        <div className="flex justify-between"><dt>Acrescenta por mês</dt><dd><V c={valido ? n * preco : 0} /></dd></div>
        <div className="flex justify-between font-black"><dt>Passa a ser por mês</dt><dd><V c={mrr + (valido ? n * preco : 0)} /></dd></div>
        <div className="flex justify-between"><dt>Licenças a receber</dt><dd><V c={valido ? n * lv : 0} /></dd></div>
        <div className="flex justify-between font-black"><dt>Acrescenta em 12 meses</dt><dd><V c={valido ? n * (lv + 12 * preco) : 0} /></dd></div>
      </dl>
      <button className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest" disabled={!valido} onClick={async () => {
        const e = await enviar(`/api/monetizacao/metas/${m.codigo}`, { qtd: n, planoCodigo: plano, licencaCodigo: lic });
        if (e) { onMsg(e); return; } onMsg(`${m.rotulo} salva.`); onSalvo();
      }}>Salvar meta</button>
    </div>
  );
}

export default function MonetizacaoPlanejamento() {
  const [d, setD] = useState<DadosMon | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const carregar = useCallback(async () => { setErro(null); try { setD(await carregarMonetizacao()); } catch (e) { setErro((e as Error).message); } }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const calculo = useMemo(() => {
    if (!d) return null;
    const por = linhas.map((l) => {
      const emp = d.candidatas.find((c) => c.empresaId === l.empresaId);
      const pl = d.planos.find((p) => p.codigo === l.plano); const li = d.licencas.find((x) => x.codigo === l.licenca);
      const men = pl?.precoMensalCentavos ?? 0; const lic = li?.valorCentavos ?? 0;
      const meses = d.futuros.map((m) => (emp && m === l.inicio ? lic : 0) + (emp && m >= l.inicio ? men : 0));
      return { emp, men, lic, meses, total: meses.reduce((s, x) => s + x, 0) };
    });
    const adicional = d.futuros.map((_, i) => por.reduce((s, p) => s + p.meses[i], 0));
    return { por, adicional };
  }, [d, linhas]);

  if (erro) return <div role="alert" className="paxter-alert paxter-alert-amber p-4 text-sm">{erro} <button className="btn-3d-soft ml-3 px-3 min-h-[44px] text-xs font-black uppercase" onClick={() => void carregar()}>Tentar novamente</button></div>;
  if (!d || !calculo) return <div className="concave-3d h-24 animate-pulse rounded-lg" aria-busy="true" />;

  const mrr = d.resumo.mrrCentavos;
  const nova = () => setLinhas((a) => [...a, { chave: Date.now() + a.length, empresaId: null, plano: d.planos[0]?.codigo ?? "", licenca: d.licencas.find((l) => l.codigo === "mediana")?.codigo ?? d.licencas[0]?.codigo ?? "", inicio: d.futuros[0] }]);
  const mudar = (k: number, p: Partial<Linha>) => setLinhas((a) => a.map((l) => (l.chave === k ? { ...l, ...p } : l)));
  const totalAdic = calculo.adicional.reduce((s, x) => s + x, 0);

  return (
    <div className="space-y-5" data-testid="monetizacao-planejamento">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Planejamento de metas</h1>
          <p className="text-muted-foreground text-xs mt-1">Defina as metas baixa, média e alta e escolha empresas nas listas para ver o faturamento dos próximos 12 meses.</p>
        </div>
        <Link href="/monetizacao"><span className="btn-3d-soft min-h-[44px] px-4 inline-flex items-center text-xs font-black uppercase tracking-widest cursor-pointer">Monetização e Retorno</span></Link>
      </header>
      {msg && <div role="status" className="concave-3d rounded-lg px-4 py-3 text-sm">{msg}</div>}

      <section className="space-y-3" aria-label="Metas">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Metas</h2>
        <div className="grid gap-3 lg:grid-cols-3">{d.metas.map((m) => <CartaoMeta key={m.codigo} m={m} d={d} onSalvo={() => void carregar()} onMsg={setMsg} />)}</div>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Simulador">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">Escolher empresas e ver o faturamento</h2>
          <button className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest" onClick={nova}>Adicionar empresa</button>
        </div>
        {linhas.length === 0 && <p className="text-xs text-muted-foreground">Clique em "Adicionar empresa" e escolha a empresa, a licença e a mensalidade.</p>}
        <div className="space-y-3">
          {linhas.map((l, i) => {
            const c = calculo.por[i];
            return (
              <div key={l.chave} className="concave-3d rounded-lg p-3 space-y-2" data-testid="linha-plano">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="text-xs font-black uppercase tracking-widest">Empresa
                    <select aria-label="Empresa" className={campo} value={l.empresaId ?? ""} onChange={(e) => mudar(l.chave, { empresaId: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">Escolher</option>{d.candidatas.map((x) => <option key={x.empresaId} value={x.empresaId}>{x.nome}</option>)}</select></label>
                  <div className="text-xs font-black uppercase tracking-widest">Categoria<p className="min-h-[44px] flex items-center font-normal normal-case text-sm">{c.emp?.categoria ?? "—"}</p></div>
                  <label className="text-xs font-black uppercase tracking-widest">Licença
                    <select aria-label="Licença" className={campo} value={l.licenca} onChange={(e) => mudar(l.chave, { licenca: e.target.value })}>{d.licencas.map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}</option>)}</select></label>
                  <label className="text-xs font-black uppercase tracking-widest">Mensalidade
                    <select aria-label="Mensalidade" className={campo} value={l.plano} onChange={(e) => mudar(l.chave, { plano: e.target.value })}>{d.planos.map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}</option>)}</select></label>
                  <label className="text-xs font-black uppercase tracking-widest">Começa em
                    <select aria-label="Começa em" className={campo} value={l.inicio} onChange={(e) => mudar(l.chave, { inicio: e.target.value })}>{d.futuros.map((m) => <option key={m} value={m}>{rotuloMes(m)}</option>)}</select></label>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span>Licença <b><V c={c.lic} /></b></span><span>Mensalidade <b><V c={c.men} /></b></span><span>Em 12 meses <b><V c={c.total} /></b></span>
                  <button className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => setLinhas((a) => a.filter((x) => x.chave !== l.chave))}>Tirar da conta</button>
                  <button className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest" disabled={!c.emp} onClick={async () => {
                    const e = await enviar(`/api/monetizacao/base/${l.empresaId}`, { planoCodigo: l.plano, licencaCodigo: l.licenca, licencaCentavos: c.lic, mensalidadeCentavos: c.men, inicioMes: l.inicio });
                    if (e) { setMsg(e); return; } setMsg(`${c.emp?.nome} entrou na base de empresas licenciadas.`); setLinhas((a) => a.filter((x) => x.chave !== l.chave)); void carregar();
                  }}>Colocar na base</button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="overflow-x-auto">
          <table className="text-xs w-full min-w-[720px]">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Mês</th><th>Base atual</th><th>Empresas escolhidas</th><th>Faturamento do mês</th></tr></thead>
            <tbody>
              {d.futuros.map((m, i) => (
                <tr key={m} className="border-t" data-testid="linha-futuro"><td className="py-1 font-semibold">{rotuloMes(m)}</td><td><V c={mrr} /></td><td><V c={calculo.adicional[i]} /></td><td className="font-black"><V c={mrr + calculo.adicional[i]} /></td></tr>
              ))}
              <tr className="border-t-2 font-black" data-testid="total-futuro"><td className="py-1">Total 12 meses</td><td><V c={mrr * 12} /></td><td><V c={totalAdic} /></td><td><V c={mrr * 12 + totalAdic} /></td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2" aria-label="Licenças">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Valor de cada licença</h2>
        <div className="grid gap-3 sm:grid-cols-3">{d.licencas.map((l) => <LicencaEditor key={l.codigo} cod={l.codigo} nome={l.nome} valor={l.valorCentavos} onSalvo={() => void carregar()} onMsg={setMsg} />)}</div>
      </section>
    </div>
  );
}

function LicencaEditor({ cod, nome, valor, onSalvo, onMsg }: { cod: string; nome: string; valor: number; onSalvo: () => void; onMsg: (s: string) => void }) {
  const fmt = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const [v, setV] = useState(fmt(valor));
  useEffect(() => setV(fmt(valor)), [valor]);
  return (
    <div className="flex items-end gap-2">
      <label className="text-xs font-black uppercase tracking-widest flex-1">{nome} (R$)<input aria-label={nome} className={campo} value={v} onChange={(e) => setV(e.target.value)} /></label>
      <button className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest" onClick={async () => {
        const n = Number(v.trim().replace(/\./g, "").replace(",", "."));
        if (!Number.isFinite(n) || n < 0) { onMsg("Valor inválido."); return; }
        const e = await enviar(`/api/monetizacao/licencas/${cod}`, { valorCentavos: Math.round(n * 100) });
        if (e) { onMsg(e); return; } onMsg(`${nome} salva.`); onSalvo();
      }}>Salvar</button>
    </div>
  );
}
