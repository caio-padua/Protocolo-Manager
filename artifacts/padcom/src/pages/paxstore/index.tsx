import { useState } from "react";
import PaxCareVitrine from "@/pages/paxcare-vitrine";

// PAXSTORE: agrupa as lojas de venda. Botoes retangulares empilhados (um embaixo do outro).
type Aba = { k: string; t: string; url?: string };
const ABAS: Aba[] = [
  { k: "paxlab", t: "PAXLAB", url: "https://paxlab.lovable.app" },
  { k: "paxpharma", t: "PAXPHARMA" },
  { k: "paxfit", t: "PAXFIT", url: "https://paxfitness.lovable.app" },
  { k: "paxscent", t: "PAXSCENT", url: "https://paxbeauty.lovable.app" },
];

const BTN = "min-h-[48px] w-full rounded-md px-4 text-left text-xs font-black uppercase tracking-wide";

// Site externo: duas opcoes. Navegar aqui dentro (embutido) ou abrir o site completo em outra aba.
export function SiteEmbutido({ titulo, url }: { titulo: string; url: string }) {
  const [dentro, setDentro] = useState(true);
  return (
    <section className="space-y-3" data-testid={`site-${titulo.toLowerCase()}`}>
      <div className="panel-3d-sub rounded-xl p-3 grid gap-2 sm:grid-cols-2">
        <button type="button" aria-pressed={dentro} onClick={() => setDentro(true)} className={`${BTN} ${dentro ? "concave-3d text-accent" : "bevel-3d"}`}>Navegar aqui dentro do PaxCare</button>
        <a href={url} target="_blank" rel="noreferrer" onClick={() => setDentro(false)} className={`${BTN} bevel-3d inline-flex items-center`}>Abrir o site {titulo} completo</a>
      </div>
      {dentro ? (
        <div className="panel-3d rounded-xl p-1.5">
          <iframe title={titulo} src={url} className="w-full rounded-lg border-0 block" style={{ height: "max(560px, 78dvh)" }} allow="clipboard-write; fullscreen" />
        </div>
      ) : (
        <div className="panel-3d-sub rounded-xl p-4 text-sm">O site {titulo} abriu em outra aba. Para voltar a navegar aqui, toque em "Navegar aqui dentro do PaxCare".</div>
      )}
    </section>
  );
}

export default function PaxStore({ token, onSair }: { token?: string; onSair?: () => void }) {
  const [aba, setAba] = useState("paxlab");
  const atual = ABAS.find((a) => a.k === aba)!;
  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)] items-start" data-testid="paxstore">
      <nav className="panel-3d rounded-xl p-3 flex flex-col gap-2 lg:sticky lg:top-24" aria-label="Lojas">
        <h1 className="text-primary font-black text-2xl px-1" style={{ fontFamily: "'EB Garamond', serif" }}>PAXSTORE</h1>
        {ABAS.map((a) => (
          <button key={a.k} type="button" aria-pressed={a.k === aba} onClick={() => setAba(a.k)} className={`${BTN} ${a.k === aba ? "concave-3d text-accent" : "bevel-3d"}`}>{a.t}</button>
        ))}
        {onSair && <button type="button" onClick={onSair} className={`${BTN} bevel-3d`}>Sair da loja</button>}
      </nav>
      <div className="min-w-0">
        {atual.k === "paxpharma" ? <PaxCareVitrine token={token} /> : <SiteEmbutido key={atual.k} titulo={atual.t} url={atual.url!} />}
      </div>
    </div>
  );
}
