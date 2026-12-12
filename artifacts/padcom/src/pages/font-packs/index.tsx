// Font Packs: o CEO digita o texto, escolhe a fonte (PAX geometrica ou cursiva), o acabamento e o fundo,
// e baixa a imagem renderizada (PNG com bordas suaves; transparente tem canal alfa real).
import { useEffect, useRef, useState } from "react";
import { FAMILIAS, renderizarFont, type Acabamento, type FontePack, type FundoPack } from "@/lib/font-packs-render";

const FONTES: Array<[FontePack, string]> = [["pax", "PAX (GEOMÉTRICA)"], ["cursiva", "CURSIVA"]];
const ACABAMENTOS: Array<[Acabamento, string]> = [
  ["preto", "PRETO"], ["cor", "COR"], ["aco-suave", "AÇO ESCOVADO 3D SUAVE"],
  ["aco-realce", "AÇO ESCOVADO 3D COM REALCE"], ["aco-polido", "AÇO POLIDO"],
];
const FUNDOS: Array<[FundoPack, string]> = [["branco", "FUNDO BRANCO"], ["preto", "FUNDO PRETO"], ["transparente", "FUNDO TRANSPARENTE"]];

function Escolha<T extends string>({ rotulo, itens, valor, onChange, id }: { rotulo: string; itens: Array<[T, string]>; valor: T; onChange: (v: T) => void; id: string }) {
  return (
    <div>
      <div className="text-xs font-bold uppercase tracking-wider mb-1">{rotulo}</div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={rotulo}>
        {itens.map(([v, r]) => (
          <button key={v} type="button" aria-pressed={valor === v} data-testid={`${id}-${v}`} onClick={() => onChange(v)}
            className={`px-3 py-2 rounded-[6px] text-xs font-bold ${valor === v ? "bevel-3d" : "btn-3d-soft"}`}>{r}</button>
        ))}
      </div>
    </div>
  );
}

export default function FontPacks() {
  const q = new URLSearchParams(window.location.search);
  const [texto, setTexto] = useState(q.get("texto") ?? "Odonto");
  const [fonte, setFonte] = useState<FontePack>(q.get("fonte") === "pax" ? "pax" : "cursiva");
  const [acabamento, setAcabamento] = useState<Acabamento>((q.get("acabamento") as Acabamento) || "aco-realce");
  const [cor, setCor] = useState("#b8860b");
  const [fundo, setFundo] = useState<FundoPack>((q.get("fundo") as FundoPack) || "preto");
  const [pronta, setPronta] = useState(false);
  const tela = useRef<HTMLCanvasElement>(null);
  const ultima = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let vivo = true;
    setPronta(false);
    const f = FAMILIAS[fonte];
    document.fonts.load(`${f.peso} 100px "${f.css}"`, texto || "A").then(() => document.fonts.ready).then(() => {
      if (!vivo || !tela.current) return;
      const img = renderizarFont({ texto: texto.trim(), fonte, acabamento, cor, fundo });
      ultima.current = img;
      const c = tela.current;
      c.width = img.width;
      c.height = img.height;
      c.getContext("2d")!.drawImage(img, 0, 0);
      setPronta(true);
    });
    return () => { vivo = false; };
  }, [texto, fonte, acabamento, cor, fundo]);

  const baixar = () => {
    const img = ultima.current;
    if (!img) return;
    img.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = `font-pack-${fonte}-${acabamento}-${fundo}.png`;
      a.click();
      URL.revokeObjectURL(a.href);
    }, "image/png");
  };

  const xadrez = fundo === "transparente"
    ? { backgroundImage: "linear-gradient(45deg,#cfcfcf 25%,transparent 25%,transparent 75%,#cfcfcf 75%),linear-gradient(45deg,#cfcfcf 25%,#fff 25%,#fff 75%,#cfcfcf 75%)", backgroundSize: "20px 20px", backgroundPosition: "0 0,10px 10px" }
    : { background: "#e9e7e0" };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-wide">FONT PACKS</h1>
        <p className="text-sm text-muted-foreground">Digite o texto, escolha a fonte, o acabamento e o fundo. Depois baixe a imagem.</p>
      </div>
      <div className="panel-3d-sub p-4 space-y-4">
        <label className="block">
          <span className="text-xs font-bold uppercase tracking-wider">Texto</span>
          <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={24} data-testid="fp-texto"
            className="mt-1 w-full rounded-[6px] border border-border bg-background px-3 py-2 text-lg" />
        </label>
        <Escolha id="fp-fonte" rotulo="Fonte" itens={FONTES} valor={fonte} onChange={(v) => setFonte(v as FontePack)} />
        <Escolha id="fp-acab" rotulo="Acabamento" itens={ACABAMENTOS} valor={acabamento} onChange={(v) => setAcabamento(v as Acabamento)} />
        {acabamento === "cor" && (
          <label className="flex items-center gap-2 text-sm font-bold">COR
            <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} data-testid="fp-cor" className="h-9 w-14" />
          </label>
        )}
        <Escolha id="fp-fundo" rotulo="Fundo" itens={FUNDOS} valor={fundo} onChange={(v) => setFundo(v as FundoPack)} />
      </div>
      <div className="rounded-[10px] p-6 flex items-center justify-center overflow-auto" style={xadrez}>
        <canvas ref={tela} data-testid="fp-saida" data-pronta={pronta} style={{ maxWidth: "100%", height: "auto" }} />
      </div>
      <button type="button" onClick={baixar} data-testid="fp-baixar" className="btn-3d px-5 py-3 rounded-[6px] font-bold">BAIXAR IMAGEM (PNG)</button>
      {acabamento === "preto" && fundo === "preto" && (
        <p className="text-sm font-bold">Letra preta sobre fundo preto não aparece. Troque o fundo ou o acabamento.</p>
      )}
    </div>
  );
}
