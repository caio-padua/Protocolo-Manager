import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";
import { rotuloMes } from "./monetizacao";

// Aportes das empresas (titular): % da licença como aporte inicial + aportes periódicos somados. Campos editáveis recalculam na hora.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const V = ({ c }: { c: number }) => <Valor valor={c / 100} />;
const campo = "min-h-[44px] w-full rounded-md border bg-background px-3 text-sm";
type Inv = { empresaId: number; nome: string; categoria: string; licencaCodigo: string; licencaCentavos: number; pctCenti: number; periodicoCentavos: number; periodicidadeMeses: number; inicioMes: string };
type Dados = {
  mesBase: string; licencas: { codigo: string; nome: string; valorCentavos: number }[]; investidoras: Inv[];
  candidatas: { empresaId: number; nome: string; categoria: string; licencaCentavos: number | null }[];
};
type Linha = { chave: number; empresaId: number; nome: string; categoria: string; baseLic: number | null; licenca: string; pct: string; periodico: string; cada: number; inicio: string; salvo: boolean };

const idx = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)) - 1;
const ym = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const fmt = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const num = (s: string) => { const n = Number(s.trim().replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : NaN; };

async function chamar(metodo: string, url: string, corpo?: unknown) {
  const r = await fetch(`${BASE}${url}`, { method: metodo, headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: corpo ? JSON.stringify(corpo) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(j?.error ?? "Não foi possível concluir.");
  return j;
}

export default function MonetizacaoAportes() {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [horizonte, setHorizonte] = useState(12);
  const [escolha, setEscolha] = useState("");

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const j = (await chamar("GET", "/api/monetizacao/aportes")) as Dados;
      setD(j);
      setLinhas(j.investidoras.map((i, k) => ({ chave: k, empresaId: i.empresaId, nome: i.nome, categoria: i.categoria, baseLic: i.licencaCentavos,
        licenca: i.licencaCodigo, pct: (i.pctCenti / 100).toFixed(2).replace(".", ","), periodico: fmt(i.periodicoCentavos), cada: i.periodicidadeMeses, inicio: i.inicioMes, salvo: true })));
    } catch (e) { setErro((e as Error).message); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const calc = useMemo(() => {
    if (!d) return null;
    const base = idx(d.mesBase);
    const meses = Array.from({ length: horizonte }, (_, i) => ym(base + 1 + i));
    const por = linhas.map((l) => {
      const lic = l.baseLic ?? d.licencas.find((x) => x.codigo === l.licenca)?.valorCentavos ?? 0;
      const p = num(l.pct); const per = num(l.periodico);
      const valido = Number.isFinite(p) && p <= 1000 && Number.isFinite(per) && /^\d{4}-(0[1-9]|1[0-2])$/.test(l.inicio);
      const inicial = valido ? Math.round((lic * p) / 100) : 0; const periodicoC = valido ? Math.round(per * 100) : 0;
      const saldo = (mes: string) => {
        if (!valido) return 0; const dif = idx(mes) - idx(l.inicio); if (dif < 0) return 0;
        return inicial + periodicoC * Math.floor(dif / l.cada);
      };
      return { lic, inicial, periodicoC, valido, serie: meses.map(saldo), saldoHoje: saldo(d.mesBase) };
    });
    const totalSerie = meses.map((_, i) => por.reduce((s, x) => s + x.serie[i], 0));
    return { meses, por, totalSerie, inicialTotal: por.reduce((s, x) => s + x.inicial, 0), saldoHoje: por.reduce((s, x) => s + x.saldoHoje, 0) };
  }, [d, linhas, horizonte]);

  if (erro) return <div role="alert" className="paxter-alert paxter-alert-amber p-4 text-sm">{erro} <button className="btn-3d-soft ml-3 px-3 min-h-[44px] text-xs font-black uppercase" onClick={() => void carregar()}>Tentar novamente</button></div>;
  if (!d || !calc) return <div className="concave-3d h-24 animate-pulse rounded-lg" aria-busy="true" />;

  const mudar = (k: number, p: Partial<Linha>) => setLinhas((a) => a.map((l) => (l.chave === k ? { ...l, ...p, salvo: false } : l)));
  const adicionar = () => {
    const c = d.candidatas.find((x) => x.empresaId === Number(escolha)); if (!c) return;
    setLinhas((a) => [...a, { chave: Date.now(), empresaId: c.empresaId, nome: c.nome, categoria: c.categoria, baseLic: c.licencaCentavos,
      licenca: d.licencas.find((l) => l.codigo === "mediana")?.codigo ?? d.licencas[0]?.codigo ?? "", pct: "25,00", periodico: "1.000,00", cada: 1, inicio: ym(idx(d.mesBase) + 1), salvo: false }]);
    setEscolha("");
  };
  const salvar = async (l: Linha, c: (typeof calc.por)[number]) => {
    try {
      await chamar("PUT", `/api/monetizacao/aportes/${l.empresaId}`, { licencaCodigo: l.licenca, pctCenti: Math.round(num(l.pct) * 100), periodicoCentavos: c.periodicoC, periodicidadeMeses: l.cada, inicioMes: l.inicio });
      setMsg(`${l.nome} salva.`); setLinhas((a) => a.map((x) => (x.chave === l.chave ? { ...x, salvo: true } : x)));
    } catch (e) { setMsg((e as Error).message); }
  };
  const ja = new Set(linhas.map((l) => l.empresaId));
  const opcoes = d.candidatas.filter((c) => !ja.has(c.empresaId));
  const fim = calc.totalSerie[calc.totalSerie.length - 1] ?? 0;

  return (
    <div className="space-y-5" data-testid="monetizacao-aportes">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Aportes das Empresas</h1>
          <p className="text-muted-foreground text-xs mt-1">Cada empresa aporta uma porcentagem da licença no início e aportes periódicos que se somam ao inicial. Mude qualquer número e o saldo recalcula.</p>
        </div>
        <Link href="/monetizacao"><span className="btn-3d-soft min-h-[44px] px-4 inline-flex items-center text-xs font-black uppercase tracking-widest cursor-pointer">Monetização e Retorno</span></Link>
      </header>
      {msg && <div role="status" className="concave-3d rounded-lg px-4 py-3 text-sm">{msg}</div>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[["Empresas aportando", String(linhas.length)], ["Aporte inicial somado", null], ["Saldo acumulado hoje", null], [`Saldo em ${calc.meses[calc.meses.length - 1] ? rotuloMes(calc.meses[calc.meses.length - 1]) : ""}`, null]].map(([t, v], i) => (
          <div key={i} className="panel-3d rounded-xl p-4 space-y-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{t}</p>
            <div className="text-xl text-primary font-black">{v ?? <V c={i === 1 ? calc.inicialTotal : i === 2 ? calc.saldoHoje : fim} />}</div>
          </div>
        ))}
      </div>

      <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Empresas que aportam">
        <div className="flex flex-wrap items-end gap-3 justify-between">
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">Empresas que aportam</h2>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-black uppercase tracking-widest">Incluir empresa
              <select aria-label="Incluir empresa" className={campo} value={escolha} onChange={(e) => setEscolha(e.target.value)}><option value="">Escolher</option>{opcoes.map((c) => <option key={c.empresaId} value={c.empresaId}>{c.nome}</option>)}</select></label>
            <button className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest" disabled={!escolha} onClick={adicionar}>Incluir</button>
          </div>
        </div>
        <div className="space-y-3">
          {linhas.map((l, i) => {
            const c = calc.por[i];
            return (
              <div key={l.chave} className="concave-3d rounded-lg p-3 space-y-2" data-testid="linha-aporte">
                <div className="flex flex-wrap items-baseline gap-3"><b className="text-sm">{l.nome}</b><span className="text-xs text-muted-foreground">{l.categoria}</span></div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <label className="text-xs font-black uppercase tracking-widest">Licença
                    <select aria-label={`Licença ${l.nome}`} className={campo} value={l.licenca} onChange={(e) => mudar(l.chave, { licenca: e.target.value, baseLic: null })}>{d.licencas.map((x) => <option key={x.codigo} value={x.codigo}>{x.nome}</option>)}</select></label>
                  <label className="text-xs font-black uppercase tracking-widest">% da licença no início
                    <input aria-label={`Porcentagem ${l.nome}`} className={campo} value={l.pct} onChange={(e) => mudar(l.chave, { pct: e.target.value })} /></label>
                  <label className="text-xs font-black uppercase tracking-widest">Aporte periódico (R$)
                    <input aria-label={`Aporte periódico ${l.nome}`} className={campo} value={l.periodico} onChange={(e) => mudar(l.chave, { periodico: e.target.value })} /></label>
                  <label className="text-xs font-black uppercase tracking-widest">A cada
                    <select aria-label={`Periodicidade ${l.nome}`} className={campo} value={l.cada} onChange={(e) => mudar(l.chave, { cada: Number(e.target.value) })}>{[1, 3, 6, 12].map((n) => <option key={n} value={n}>{n === 1 ? "1 mês" : `${n} meses`}</option>)}</select></label>
                  <label className="text-xs font-black uppercase tracking-widest">Começa em (AAAA-MM)
                    <input aria-label={`Início ${l.nome}`} className={campo} value={l.inicio} onChange={(e) => mudar(l.chave, { inicio: e.target.value })} /></label>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span>Licença <b><V c={c.lic} /></b></span><span>Aporte inicial <b><V c={c.inicial} /></b></span><span>Saldo hoje <b><V c={c.saldoHoje} /></b></span>
                  <button className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest" disabled={!c.valido || l.salvo} onClick={() => void salvar(l, c)}>{l.salvo ? "Salvo" : "Salvar"}</button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2" aria-label="Saldo mês a mês">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-primary font-black text-sm uppercase tracking-widest">Saldo acumulado mês a mês</h2>
          <label className="text-xs font-black uppercase tracking-widest">Horizonte
            <select aria-label="Horizonte" className={campo} value={horizonte} onChange={(e) => setHorizonte(Number(e.target.value))}>{[12, 24, 36].map((n) => <option key={n} value={n}>{n} meses</option>)}</select></label>
        </div>
        <div className="overflow-x-auto">
          <table className="text-xs w-full min-w-[640px]">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Mês</th>{linhas.map((l) => <th key={l.chave}>{l.nome}</th>)}<th>Total</th></tr></thead>
            <tbody>
              {calc.meses.map((m, i) => (
                <tr key={m} className="border-t" data-testid="linha-saldo"><td className="py-1 font-semibold">{rotuloMes(m)}</td>{calc.por.map((p, k) => <td key={k}><V c={p.serie[i]} /></td>)}<td className="font-black"><V c={calc.totalSerie[i]} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
