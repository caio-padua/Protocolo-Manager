import { useEffect, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";

// Mapa PAX (PM-MED-02): organograma estratégico top-down. Lê a fonte canônica versionada pelo servidor (restrita ao titular).
// A tela pura `MapaView` não faz requisição: serve ao teste local isolado e à prévia.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
export type StatusMapa = "existente" | "em_teste" | "planejado";
export type NoMapa = { id: string; pai: string | null; nome: string; papel: string; status: StatusMapa; detalhes: string[]; proximosPassos: string[] };
export type MapaPax = { versao: string; atualizadoEm: string; titulo: string; legenda: { status: StatusMapa; rotulo: string; descricao: string }[]; nos: NoMapa[]; regrasGlobais: string[];
  monetizacao: { titulo: string; itens: string[]; piloto: string }; proximaPrioridade: { titulo: string; itens: string[] }; historico: { versao: string; data: string; nota: string }[] };

// Cor + símbolo + texto: o estado nunca depende só da cor. Textos escuros sobre fundos claros (contraste >= 4,5:1).
const ESTILO: Record<StatusMapa, { simbolo: string; cartao: string; selo: string }> = {
  existente: { simbolo: "●", cartao: "border-emerald-700 bg-emerald-50", selo: "text-emerald-900" },
  em_teste: { simbolo: "◐", cartao: "border-amber-700 bg-amber-50", selo: "text-amber-950" },
  planejado: { simbolo: "○", cartao: "border-slate-500 bg-slate-50 border-dashed", selo: "text-slate-800" },
};

function Ramo({ no, nos, sel, onSel, rotulo }: { no: NoMapa; nos: NoMapa[]; sel: string; onSel: (id: string) => void; rotulo: (s: StatusMapa) => string }) {
  const filhos = nos.filter((x) => x.pai === no.id); const e = ESTILO[no.status];
  return (
    <li className="flex flex-col items-center">
      <button type="button" onClick={() => onSel(no.id)} aria-pressed={sel === no.id} data-testid={`mapa-no-${no.id}`}
        className={`min-h-[44px] min-w-[88px] max-w-[110px] rounded-lg border-2 px-2 py-2 text-center focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#16284a] ${e.cartao} ${sel === no.id ? "ring-4 ring-[#16284a]/60" : ""}`}>
        <span className="block text-xs font-black text-[#16284a] leading-tight">{no.nome}</span>
        <span className={`block text-[11px] font-bold ${e.selo}`}>{e.simbolo} {rotulo(no.status)}</span>
      </button>
      {filhos.length > 0 && <>
        <span aria-hidden className="block h-4 w-0.5 bg-[#16284a]/60" />
        <ul className="flex items-start gap-2 border-t-2 border-[#16284a]/60 pt-4">{filhos.map((f) => <Ramo key={f.id} no={f} nos={nos} sel={sel} onSel={onSel} rotulo={rotulo} />)}</ul>
      </>}
    </li>
  );
}

function useCelular() {
  const q = "(max-width: 639px)";
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => { const mm = window.matchMedia(q); const f = () => setM(mm.matches); f(); mm.addEventListener("change", f); return () => mm.removeEventListener("change", f); }, []);
  return m;
}

/** Celular: árvore VERTICAL recuada. Raiz no topo, tudo dentro da largura da tela, detalhe aberto logo abaixo do item tocado. */
function RamoVertical({ no, nos, sel, onSel, rotulo, detalhe }: { no: NoMapa; nos: NoMapa[]; sel: string; onSel: (id: string) => void; rotulo: (s: StatusMapa) => string; detalhe: React.ReactNode }) {
  const filhos = nos.filter((x) => x.pai === no.id); const e = ESTILO[no.status];
  return (
    <li className="min-w-0">
      <button type="button" onClick={() => onSel(no.id)} aria-pressed={sel === no.id} aria-expanded={sel === no.id} data-testid={`mapa-no-${no.id}`}
        className={`w-full min-h-[44px] rounded-lg border-2 px-3 py-2 text-left flex items-center justify-between gap-2 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#16284a] ${e.cartao} ${sel === no.id ? "ring-4 ring-[#16284a]/60" : ""}`}>
        <span className="text-sm font-black text-[#16284a] break-words">{no.nome}</span>
        <span className={`text-[11px] font-bold shrink-0 ${e.selo}`}>{e.simbolo} {rotulo(no.status)}</span>
      </button>
      {sel === no.id && <div className="mt-2">{detalhe}</div>}
      {filhos.length > 0 && <ul className="mt-2 ml-3 pl-3 border-l-2 border-[#16284a]/50 space-y-2">{filhos.map((f) => <RamoVertical key={f.id} no={f} nos={nos} sel={sel} onSel={onSel} rotulo={rotulo} detalhe={detalhe} />)}</ul>}
    </li>
  );
}

export function MapaView({ mapa }: { mapa: MapaPax }) {
  const celular = useCelular();
  const raiz = mapa.nos.find((x) => x.pai === null)!;
  const [sel, setSel] = useState(raiz.id);
  const no = mapa.nos.find((x) => x.id === sel) ?? raiz; const rot = (s: StatusMapa) => mapa.legenda.find((l) => l.status === s)?.rotulo ?? s;
  const detalhe = (
<div role="region" aria-live="polite" aria-label="Detalhes do item" className="concave-3d rounded-lg p-4 space-y-2 min-w-0 break-words" data-testid="mapa-detalhe">
      <h3 className="font-black text-lg text-[#16284a]">{no.nome} <span className={`text-xs ${ESTILO[no.status].selo}`}>{ESTILO[no.status].simbolo} {rot(no.status)}</span></h3>
      <p className="text-sm">{no.papel}</p>
      <ul className="list-disc pl-5 text-sm space-y-1">{no.detalhes.map((d) => <li key={d}>{d}</li>)}</ul>
      {no.proximosPassos.length > 0 && <div><p className="text-[10px] font-black uppercase tracking-widest">Próximos passos</p><ul className="list-disc pl-5 text-sm">{no.proximosPassos.map((d) => <li key={d}>{d}</li>)}</ul></div>}
    </div>
  );
  return (
    <section className="panel-3d rounded-xl overflow-hidden" aria-label="Mapa PAX estratégico" data-testid="mapa-pax">
      <div className="login-card-topbar px-4 py-3 flex flex-wrap items-baseline justify-between gap-2">
        <div><p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest">ECOSSISTEMA PAX · SEÇÃO ESTRATÉGICA</p>
          <h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>{mapa.titulo}</h2></div>
        <p className="text-xs font-bold text-[#16284a]" data-testid="mapa-versao">Versão {mapa.versao} · {mapa.atualizadoEm.split("-").reverse().join("/")}</p>
      </div>
      <div className="p-4 space-y-4">
        <ul className="flex flex-wrap gap-3" aria-label="Legenda" data-testid="mapa-legenda">{mapa.legenda.map((l) => <li key={l.status} className={`rounded-md border-2 px-3 py-1 text-xs font-bold ${ESTILO[l.status].cartao} ${ESTILO[l.status].selo}`}>{ESTILO[l.status].simbolo} {l.rotulo}: <span className="font-normal">{l.descricao}</span></li>)}</ul>
        {celular ? (
          <ul className="space-y-2" aria-label="Organograma em lista vertical" data-testid="mapa-arvore-vertical"><RamoVertical no={raiz} nos={mapa.nos} sel={sel} onSel={setSel} rotulo={rot} detalhe={detalhe} /></ul>
        ) : (<>
        <div className="overflow-x-auto pb-2" tabIndex={0} aria-label="Organograma, role para os lados no celular">
          <ul className="min-w-max flex justify-center"><Ramo no={raiz} nos={mapa.nos} sel={sel} onSel={setSel} rotulo={rot} /></ul>
        </div>
        {/* detalhe */}
        <div role="region" aria-live="polite" aria-label="Detalhes do item" className="concave-3d rounded-lg p-4 space-y-2" data-testid="mapa-detalhe">
          <h3 className="font-black text-lg text-[#16284a]">{no.nome} <span className={`text-xs ${ESTILO[no.status].selo}`}>{ESTILO[no.status].simbolo} {rot(no.status)}</span></h3>
          <p className="text-sm">{no.papel}</p>
          <ul className="list-disc pl-5 text-sm space-y-1">{no.detalhes.map((d) => <li key={d}>{d}</li>)}</ul>
          {no.proximosPassos.length > 0 && <div><p className="text-[10px] font-black uppercase tracking-widest">Próximos passos</p><ul className="list-disc pl-5 text-sm">{no.proximosPassos.map((d) => <li key={d}>{d}</li>)}</ul></div>}
        </div>
        </>)}
        <div className="grid md:grid-cols-2 gap-3">
          <div className="concave-3d rounded-lg p-4"><p className="text-[10px] font-black uppercase tracking-widest">Regras que valem para tudo</p><ul className="list-disc pl-5 text-sm">{mapa.regrasGlobais.map((r) => <li key={r}>{r}</li>)}</ul></div>
          <div className="concave-3d rounded-lg p-4" data-testid="mapa-monetizacao"><p className="text-[10px] font-black uppercase tracking-widest">{mapa.monetizacao.titulo}</p><p className="text-sm">{mapa.monetizacao.itens.join(" · ")}</p><p className="text-sm font-bold mt-1">{mapa.monetizacao.piloto}</p><p className="text-xs mt-1">Apenas documentação. Nenhum dinheiro é movimentado.</p></div>
        </div>
        <div className="bevel-3d rounded-lg p-4" data-testid="mapa-proxima-prioridade"><p className="font-black text-sm">{mapa.proximaPrioridade.titulo}</p><p className="text-sm">{mapa.proximaPrioridade.itens.join(" · ")}</p></div>
      </div>
    </section>
  );
}

export default function PaxMapaEstrategico() {
  const [mapa, setMapa] = useState<MapaPax | null>(null); const [erro, setErro] = useState("");
  useEffect(() => { void fetch(`${API}/ceo/pax-mapa`, { headers: collabAuthHeaders(), cache: "no-store" }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) setErro(j.error ?? "Não foi possível abrir o Mapa PAX."); else setMapa(j); }).catch(() => setErro("Não foi possível abrir o Mapa PAX.")); }, []);
  if (erro) return <p role="alert" className="panel-3d rounded-xl p-4 text-sm text-red-800" data-testid="mapa-erro">{erro}</p>;
  if (!mapa) return <p role="status" className="panel-3d rounded-xl p-4 text-sm">Carregando o Mapa PAX…</p>;
  return <MapaView mapa={mapa} />;
}
