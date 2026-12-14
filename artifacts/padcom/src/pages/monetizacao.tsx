import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";

// Monetização e Retorno (titular): base ativa, 12 meses, média de 3 meses, organograma com as metas embaixo.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
export type EmpBase = { empresaId: number; nome: string; categoria: string; planoCodigo: string; planoNome: string; licencaNome: string; licencaCentavos: number; mensalidadeCentavos: number; inicioMes: string; meses: { licenca: number; mensalidade: number }[] };
export type Meta = { codigo: string; rotulo: string; qtd: number; planoCodigo: string; planoNome: string; licencaCodigo: string; licencaNome: string; mensalidadeAdicionalCentavos: number; licencaAdicionalCentavos: number; novoMensalCentavos: number; total12AdicionalCentavos: number };
export type DadosMon = {
  mesBase: string; janela: string[]; futuros: string[];
  planos: { codigo: string; nome: string; precoMensalCentavos: number }[]; licencas: { codigo: string; nome: string; valorCentavos: number }[];
  base: EmpBase[]; metas: Meta[]; candidatas: { empresaId: number; nome: string; categoria: string }[];
  meses: { mes: string; licencas: number; mensalidades: number; total: number; media3m: number | null; empresasAtivas: number }[];
  resumo: { mrrCentavos: number; media3mCentavos: number; total12mCentavos: number; licencas12mCentavos: number; mensalidades12mCentavos: number; projecao12Centavos: number };
};
export const rotuloMes = (ym: string) => `${ym.slice(5)}/${ym.slice(0, 4)}`;
export async function carregarMonetizacao(): Promise<DadosMon> {
  const r = await fetch(`${BASE}/api/monetizacao`, { headers: collabAuthHeaders() });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) throw new Error(j?.error ?? "Não foi possível carregar.");
  return j;
}
const V = ({ c }: { c: number }) => <Valor valor={c / 100} />;

function Kpi({ titulo, nota, c }: { titulo: string; nota: string; c: number }) {
  return (
    <div className="panel-3d rounded-xl p-4 space-y-1">
      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{titulo}</p>
      <div className="text-xl text-primary font-black"><V c={c} /></div>
      <p className="text-[11px] text-muted-foreground">{nota}</p>
    </div>
  );
}

export default function Monetizacao() {
  const [d, setD] = useState<DadosMon | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const carregar = useCallback(async () => { setErro(null); try { setD(await carregarMonetizacao()); } catch (e) { setErro((e as Error).message); } }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  if (erro) return <div role="alert" className="paxter-alert paxter-alert-amber p-4 text-sm">{erro} <button className="btn-3d-soft ml-3 px-3 min-h-[44px] text-xs font-black uppercase" onClick={() => void carregar()}>Tentar novamente</button></div>;
  if (!d) return <div className="concave-3d h-24 animate-pulse rounded-lg" aria-busy="true" />;

  const r = d.resumo;
  return (
    <div className="space-y-5" data-testid="monetizacao">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>Monetização e Retorno</h1>
          <p className="text-muted-foreground text-xs mt-1">Licenças e mensalidades das empresas licenciadas, mês a mês, nos últimos 12 meses.</p>
        </div>
        <Link href="/monetizacao/planejamento"><span className="btn-3d min-h-[44px] px-4 inline-flex items-center text-xs font-black uppercase tracking-widest cursor-pointer">Planejamento de metas</span></Link>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Mensalidades por mês (hoje)" nota={`${d.base.length} empresas licenciadas`} c={r.mrrCentavos} />
        <Kpi titulo="Média dos últimos 3 meses" nota="Licenças e mensalidades" c={r.media3mCentavos} />
        <Kpi titulo="Total dos últimos 12 meses" nota={`Licenças ${(r.licencas12mCentavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} + mensalidades`} c={r.total12mCentavos} />
        <Kpi titulo="Próximos 12 meses" nota="Mensalidades da base atual" c={r.projecao12Centavos} />
      </div>

      <section className="panel-3d rounded-xl p-4 space-y-3 overflow-x-auto" aria-label="Organograma">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Organograma da operação e das metas</h2>
        <div className="min-w-[720px] flex flex-col items-center gap-0">
          <div className="bevel-3d rounded-lg px-6 py-3 text-center"><p className="font-black text-primary">PADCOM</p><p className="text-[11px] text-muted-foreground">Mensalidades <V c={r.mrrCentavos} /> por mês</p></div>
          <div className="w-px h-5 bg-border" />
          <div className="flex flex-wrap justify-center gap-3 border-t pt-4 w-full">
            {d.base.map((e) => (
              <div key={e.empresaId} className="concave-3d rounded-lg p-3 w-[200px] text-center space-y-0.5" data-testid="no-empresa">
                <p className="font-black text-xs">{e.nome}</p><p className="text-[11px] text-muted-foreground">{e.categoria}</p>
                <p className="text-[11px]">{e.planoNome} · {e.licencaNome}</p><p className="text-sm font-black text-primary"><V c={e.mensalidadeCentavos} /></p>
              </div>
            ))}
          </div>
          <div className="w-px h-6 bg-border" />
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-2">Metas a conquistar</p>
          <div className="flex flex-wrap justify-center gap-3 w-full">
            {d.metas.map((m) => (
              <div key={m.codigo} className="bevel-3d rounded-lg p-3 w-[220px] text-center space-y-0.5" data-testid="no-meta">
                <p className="font-black text-xs uppercase tracking-widest">{m.rotulo}</p>
                <p className="text-[11px]">+{m.qtd} empresas · {m.planoNome}</p>
                <p className="text-sm font-black text-primary"><V c={m.novoMensalCentavos} /> por mês</p>
                <p className="text-[11px] text-muted-foreground">+<V c={m.mensalidadeAdicionalCentavos} /> por mês</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2 overflow-x-auto" aria-label="Últimos 12 meses">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Retorno mês a mês (últimos 12 meses)</h2>
        <table className="text-xs w-full min-w-[640px]">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1">Mês</th><th>Empresas</th><th>Licenças</th><th>Mensalidades</th><th>Total do mês</th><th>Média 3 meses</th></tr></thead>
          <tbody>
            {d.meses.map((m) => (
              <tr key={m.mes} className="border-t" data-testid="linha-mes"><td className="py-1 font-semibold">{rotuloMes(m.mes)}</td><td>{m.empresasAtivas}</td><td><V c={m.licencas} /></td><td><V c={m.mensalidades} /></td><td className="font-black"><V c={m.total} /></td><td>{m.media3m === null ? "—" : <V c={m.media3m} />}</td></tr>
            ))}
            <tr className="border-t-2 font-black" data-testid="total-12m"><td className="py-1">Total 12 meses</td><td /><td><V c={r.licencas12mCentavos} /></td><td><V c={r.mensalidades12mCentavos} /></td><td><V c={r.total12mCentavos} /></td><td /></tr>
            <tr className="font-black" data-testid="media-3m"><td className="py-1">Média dos últimos 3 meses</td><td /><td /><td /><td><V c={r.media3mCentavos} /></td><td /></tr>
          </tbody>
        </table>
      </section>

      <section className="panel-3d rounded-xl p-4 space-y-2 overflow-x-auto" aria-label="Por empresa">
        <h2 className="text-primary font-black text-sm uppercase tracking-widest">Por empresa</h2>
        <table className="text-xs w-full min-w-[760px]">
          <thead><tr className="text-left text-muted-foreground"><th className="py-1">Empresa</th><th>Categoria</th><th>Plano</th><th>Licença</th><th>Mensalidade</th><th>Desde</th><th>Total 12 meses</th></tr></thead>
          <tbody>
            {d.base.map((e) => (
              <tr key={e.empresaId} className="border-t" data-testid="linha-empresa"><td className="py-1 font-semibold">{e.nome}</td><td>{e.categoria}</td><td>{e.planoNome}</td>
                <td>{e.licencaNome} · <V c={e.licencaCentavos} /></td><td><V c={e.mensalidadeCentavos} /></td><td>{rotuloMes(e.inicioMes)}</td>
                <td className="font-black"><V c={e.meses.reduce((s, x) => s + x.licenca + x.mensalidade, 0)} /></td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
