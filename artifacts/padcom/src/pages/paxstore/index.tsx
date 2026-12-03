import { useState } from "react";
import PaxCareVitrine from "@/pages/paxcare-vitrine";

// PAXSTORE: agrupa as lojas de venda (PAXLAB, PAXFIT, PAXSCENT). Lojas externas abrem embutidas por link.
type Aba = { k: string; t: string; url?: string };
const ABAS: Aba[] = [
  { k: "paxlab", t: "PAXLAB", url: "https://paxlab.lovable.app" },
  { k: "paxfit", t: "PAXFIT", url: "https://paxfitness.lovable.app" },
  { k: "paxscent", t: "PAXSCENT", url: "https://paxbeauty.lovable.app" },
  { k: "formulas", t: "FÓRMULAS PRONTAS (TESTE)" },
];

export function SiteEmbutido({ titulo, url }: { titulo: string; url: string }) {
  return (
    <section className="panel-3d rounded-xl p-2 space-y-2" data-testid={`site-${titulo.toLowerCase()}`}>
      <div className="flex justify-end">
        <a href={url} target="_blank" rel="noreferrer" className="bevel-3d inline-flex min-h-[44px] items-center rounded-md px-4 text-xs font-black uppercase">Abrir {titulo} em nova aba</a>
      </div>
      <iframe title={titulo} src={url} className="w-full rounded-lg border-0" style={{ height: "80vh" }} />
    </section>
  );
}

export default function PaxStore({ token, onSair }: { token?: string; onSair?: () => void }) {
  const [aba, setAba] = useState("paxlab");
  const atual = ABAS.find((a) => a.k === aba)!;
  const tela = atual.k === "formulas";
  if (tela) return <PaxCareVitrine token={token} onSair={() => setAba("paxlab")} />;
  return (
    <div className="space-y-4" data-testid="paxstore">
      <section className="panel-3d rounded-xl p-4 space-y-3">
        <h1 className="text-primary font-black text-2xl" style={{ fontFamily: "'EB Garamond', serif" }}>PAXSTORE</h1>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Lojas">
          {ABAS.map((a) => (
            <button key={a.k} type="button" role="tab" aria-selected={a.k === aba} onClick={() => setAba(a.k)}
              className={`min-h-[44px] rounded-md px-4 text-xs font-black uppercase tracking-wide ${a.k === aba ? "concave-3d text-accent" : "bevel-3d"}`}>{a.t}</button>
          ))}
          {onSair && <button type="button" onClick={onSair} className="bevel-3d min-h-[44px] rounded-md px-4 text-xs font-black uppercase ml-auto">Sair da loja</button>}
        </div>
      </section>
      {atual.url ? (
        <section className="panel-3d rounded-xl p-2 space-y-2">
          <div className="flex justify-end">
            <a href={atual.url} target="_blank" rel="noreferrer" className="bevel-3d inline-flex min-h-[44px] items-center rounded-md px-4 text-xs font-black uppercase">Abrir {atual.t} em nova aba</a>
          </div>
          <iframe title={atual.t} src={atual.url} className="w-full rounded-lg border-0" style={{ height: "75vh" }} />
        </section>
      ) : (
        <section className="panel-3d rounded-xl p-6 text-sm">{atual.t} ainda não foi publicado no Lovable. Assim que for publicado, abre aqui.</section>
      )}
    </div>
  );
}
