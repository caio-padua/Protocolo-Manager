import { useCallback, useEffect, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";

// Corporate > PAX Member. Organograma PADCOM; núcleo no mesmo andar; catálogo informativo; contagens reais (sem sintéticos).
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
type Marca = { id: string; nome: string; grupo: string; situacao: string; nota?: string; cnpj: string; lovable: boolean; integraEm?: string; papel?: string; onboardingProprio?: boolean };
type Dados = { filtro: number | null; empresas: { id: number; nome: string; razaoSocial: string | null; cnpj: string | null }[];
  contagens: { pessoasUnicas: number; candidatos: number; semCpf: number; conflitosCpf: number; convitesPendentes: number; convitesAceitos: number; convitesRecusados: number; convitesExpirados: number; vinculosAtivosPorEmpresa: Record<string, number>; formalizacoes: Record<string, number>; registrosSinteticosExcluidos: number };
  catalogo: { grupos: { id: string; rotulo: string }[]; marcas: Marca[] }; aviso: string };

export default function PaxMemberCorporatePage() {
  const [d, setD] = useState<Dados | null>(null); const [erro, setErro] = useState(""); const [emp, setEmp] = useState<number | null>(null);
  const carregar = useCallback(async () => {
    const r = await fetch(`${API}/ceo/pax-member/corporate${emp ? `?empresaId=${emp}` : ""}`, { headers: collabAuthHeaders() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setD(null); setErro(r.status === 403 ? "Somente o titular da plataforma vê esta visão." : j.error ?? "Falha ao carregar."); } else { setD(j); setErro(""); }
  }, [emp]);
  useEffect(() => { void carregar(); }, [carregar]);
  const ORDEM = ["paxmed", "paxmember", "paxcare"];
  const nucleo = (d?.catalogo.marcas.filter((m) => ORDEM.includes(m.id)) ?? []).sort((a, b) => ORDEM.indexOf(a.id) - ORDEM.indexOf(b.id));
  const unidades = (d?.catalogo.marcas ?? []).filter((m) => !["padcom", "paxmember", "paxcare", "paxmed", "dresteves", "doutorcaiopadua"].includes(m.id));
  const clientes = (d?.catalogo.marcas ?? []).filter((m) => m.papel === "cliente_paxmkt");
  const c = d?.contagens;
  const kpis: [string, number | string | undefined][] = c ? [["Pessoas únicas (PAX ID)", c.pessoasUnicas], ["Candidatos preparados", c.candidatos], ["Sem CPF utilizável", c.semCpf], ["CPF repetido (conflito)", c.conflitosCpf],
    ["Convites pendentes", c.convitesPendentes], ["Convites aceitos", c.convitesAceitos], ["Convites recusados", c.convitesRecusados], ["Convites expirados", c.convitesExpirados],
    ["Vínculos ativos", Object.values(c.vinculosAtivosPorEmpresa).reduce((a, b) => a + b, 0)], ["Formalizações pendentes", (c.formalizacoes["PENDENTE_ASSINATURA"] ?? 0) + (c.formalizacoes["PENDENTE_CONFIGURACAO"] ?? 0)], ["Formalizações assinadas", c.formalizacoes["ASSINADO"] ?? 0]] : [];
  return (
    <div className="space-y-4 max-w-5xl" data-testid="pax-member-corporate">
      <header className="panel-3d rounded-xl overflow-hidden"><div className="login-card-topbar px-5 py-4">
        <p className="text-accent text-[9px] font-black uppercase tracking-widest">CORPORATE</p>
        <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>PAX Member</h1>
        <p className="text-muted-foreground text-xs mt-1">Visão do grupo. O catálogo é informativo: não concede permissão e não cria empresa.</p>
      </div></header>
      <div role="status" aria-live="polite" className="text-sm text-red-600 min-h-[20px]">{erro}</div>
      {d && <>
        <section className="panel-3d rounded-xl p-4" aria-label="Organograma" data-testid="organograma">
          <h2 className="font-black text-xs uppercase tracking-widest mb-3">Organograma único</h2>
          <div className="flex flex-col items-center gap-2">
            <div className="bevel-3d px-6 py-3 font-black tracking-widest">PADCOM</div>
            <div aria-hidden className="text-2xl leading-none">↓</div>
            <div className="w-full">
              <p className="text-[10px] font-black uppercase tracking-widest text-center mb-1">Negócios principais (mesmo andar, comunicação horizontal)</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {nucleo.map((m, i) => <div key={m.id} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden className="text-xl">↔</span>}
                  <div className={`${m.id === "paxmember" ? "bevel-3d" : "concave-3d"} px-4 py-3 text-center rounded-lg`}><p className="font-black text-sm">{m.nome}</p><p className="text-[10px] text-muted-foreground max-w-[150px]">{m.nota}</p></div></div>)}
              </div>
            </div>
            <div aria-hidden className="text-xl leading-none">↓ (convite do PAXCARE, só para membros com ZapSign assinada)</div>
            <div className="bevel-3d px-5 py-2 rounded-lg text-center" data-testid="no-paxone"><p className="font-black text-sm">PAXONE</p><p className="text-[10px] text-muted-foreground">círculo exclusivo dentro do PAX Member</p></div>
            <div className="w-full panel-3d-sub rounded-lg p-3" data-testid="faixa-pax-id">
              <p className="text-[10px] font-black uppercase tracking-widest text-center">Faixa transversal PAX ID (integração, não subordinação)</p>
              <p className="text-center text-xs" aria-hidden>━━━━ ↔ ━━━━ ↔ ━━━━ ↔ ━━━━</p>
            </div>
            <div className="w-full">
              <p className="text-[10px] font-black uppercase tracking-widest text-center mb-1">Demais unidades do catálogo: pares na mesma faixa de governança (linhas de até cinco)</p>
              {linhasDe5(unidades).map((l, i) => <div key={i} className="flex flex-wrap justify-center gap-2 mb-2" role="group" aria-label={`Linha ${i + 1} de unidades pares`}>
                {l.map((m) => <div key={m.id} className="concave-3d rounded-lg px-3 py-2 text-center w-[150px]"><p className="font-black text-xs break-words">{m.nome}</p>
                  <p className="text-[9px] text-muted-foreground">{m.integraEm ? "integra o PAXCARE" : m.papel === "cotacao" ? "cotação, não vende" : m.onboardingProprio ? "onboarding próprio" : "par"}</p></div>)}
                <span className="sr-only">Unidades pares entre si</span>
              </div>)}
            </div>
            {clientes.length > 0 && <div className="w-full">
              <p className="text-[10px] font-black uppercase tracking-widest text-center mb-1">Empresas clientes do PAXMKT (fora das unidades PAX)</p>
              <div className="flex flex-wrap justify-center gap-2">{clientes.map((m) => <div key={m.id} className="concave-3d rounded-lg px-3 py-2 text-xs font-black">{m.nome} <span aria-hidden>↔ PAXMKT</span></div>)}</div>
            </div>}
            <div className="w-full">
              <p className="text-[10px] font-black uppercase tracking-widest text-center mb-1">Prestadores independentes conectados ao PAXMED</p>
              <div className="flex flex-wrap justify-center gap-2">{["Instituto Pádua", "Padumann", "Dr. Esteves", "Outras clínicas"].map((n) => <div key={n} className="concave-3d rounded-lg px-3 py-2 text-xs font-black">{n} <span aria-hidden>↔ PAXMED</span></div>)}</div>
            </div>
          </div>
        </section>

        <ConvitesPaxOne />

        <section className="space-y-2" aria-label="Filtro por clínica">
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={emp === null} onClick={() => setEmp(null)} className={`${emp === null ? "concave-3d" : "btn-3d-soft"} min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest`}>Todas</button>
            {d.empresas.map((e) => <button key={e.id} type="button" aria-pressed={emp === e.id} onClick={() => setEmp(e.id)} className={`${emp === e.id ? "concave-3d" : "btn-3d-soft"} min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest`}>{e.nome}</button>)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {kpis.map(([k, v]) => <div key={k} className="panel-3d rounded-xl p-3"><p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">{k}</p><p className="text-2xl font-black tabular-nums">{v}</p></div>)}
          </div>
          <p className="text-[11px] text-muted-foreground">Registros sintéticos de teste excluídos destas contagens: {c?.registrosSinteticosExcluidos}.</p>
        </section>

        <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Empresas participantes">
          <h2 className="font-black text-xs uppercase tracking-widest">Empresas participantes (cadastro)</h2>
          {d.empresas.map((e) => <p key={e.id} className="text-sm break-words">{e.nome} · {e.razaoSocial ?? "razão social pendente"} · CNPJ {e.cnpj ?? "pendente"}</p>)}
        </section>

        <section className="space-y-3" aria-label="Catálogo de marcas">
          <h2 className="font-black text-xs uppercase tracking-widest">Catálogo de marcas</h2>
          {d.catalogo.grupos.map((g) => <div key={g.id} className="panel-3d rounded-xl p-3">
            <p className="font-black text-[10px] uppercase tracking-widest mb-2">{g.rotulo}</p>
            <div className="grid sm:grid-cols-2 gap-2">{d.catalogo.marcas.filter((m) => m.grupo === g.id).map((m) => <div key={m.id} className="concave-3d rounded-lg px-3 py-2 text-xs">
              <p className="font-black break-words">{m.nome} <span className="font-normal text-muted-foreground">· {m.situacao}</span></p>
              <p className="text-muted-foreground">CNPJ {m.cnpj}{m.nota ? ` · ${m.nota}` : ""}</p></div>)}</div>
          </div>)}
          <p className="text-[11px] text-muted-foreground">{d.aviso}</p>
        </section>
      </>}
    </div>
  );
}

type Conv = { id: number; paxId: string; cpfMascarado: string; estado: string; expiraEm: string; sintetico: boolean };
function ConvitesPaxOne() {
  const [l, setL] = useState<Conv[]>([]); const [cpf, setCpf] = useState(""); const [msg, setMsg] = useState(""); const [erro, setErro] = useState("");
  const J = { "Content-Type": "application/json" };
  const carregar = useCallback(async () => { const r = await fetch(`${API}/pax-member/paxone/convites`, { headers: collabAuthHeaders() }); const j = await r.json().catch(() => ({})); if (r.ok) setL(j.convites); }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  async function convidar() { setErro(""); setMsg(""); const r = await fetch(`${API}/pax-member/paxone/convites`, { method: "POST", headers: collabAuthHeaders(J), body: JSON.stringify({ cpf }) }); const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Falha."); else { setMsg("Convite criado. O membro decide no PAXCARE."); setCpf(""); void carregar(); } }
  async function cancelar(id: number) { await fetch(`${API}/pax-member/paxone/convites/${id}/cancelar`, { method: "POST", headers: collabAuthHeaders(J) }); void carregar(); }
  return (
    <section className="panel-3d rounded-xl p-4 space-y-3" aria-label="Convites PAXONE" data-testid="convites-paxone">
      <h2 className="font-black text-xs uppercase tracking-widest">Convites PAXONE (PAXCARE convida um a um)</h2>
      <p className="text-xs text-muted-foreground">Só quem é PAX Member ativo e já assinou a ZapSign pode ser convidado. O membro aceita ou recusa no PAXCARE.</p>
      <div className="flex flex-wrap gap-2 items-end">
        <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">CPF do membro</span><input value={cpf} onChange={(e) => setCpf(e.target.value)} inputMode="numeric" className="concave-3d block min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>
        <button type="button" onClick={() => void convidar()} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Convidar para o PAXONE</button>
      </div>
      <div role="status" aria-live="polite" className="text-sm min-h-[20px]"><span className="text-red-600">{erro}</span><span className="text-emerald-700">{msg}</span></div>
      {l.map((c) => <div key={c.id} className="concave-3d rounded-lg px-3 py-2 text-sm flex flex-wrap justify-between items-center gap-2"><span>{c.paxId} · {c.cpfMascarado} · {c.estado}{c.sintetico ? " · teste" : ""}</span>
        {c.estado === "pendente" && <button type="button" onClick={() => void cancelar(c.id)} className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest">Cancelar convite</button>}</div>)}
    </section>
  );
}

function linhasDe5<T>(a: T[]): T[][] { const o: T[][] = []; for (let i = 0; i < a.length; i += 5) o.push(a.slice(i, i + 5)); return o; }
