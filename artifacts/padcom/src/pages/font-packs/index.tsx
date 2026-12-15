// Font Packs: o CEO digita o texto, escolhe a fonte (PAX geometrica ou cursiva), o acabamento e o fundo,
// e baixa a imagem renderizada (PNG com bordas suaves; transparente tem canal alfa real).
import { PainelMarcasCategoria } from "./PainelMarcasCategoria";
import { KitMarcaPaineis } from "../kit-marca";
import { PainelRecolhivel } from "@/components/ui/painel-recolhivel";
import { useLayoutEffect, useRef, useState } from "react";
import {
  ACABAMENTOS_ACO,
  ACABAMENTOS_OURO,
  normalizarAcabamento,
  normalizarTexto,
  caracteresNaoSuportados,
  renderizarWordmarkPax,
  type Acabamento,
  type AlturaWordmark,
  type FontePack,
  type FundoPack,
  type TrechoWordmark,
} from "@/lib/font-packs-render";

const FONTES: Array<[FontePack, string]> = [["pax", "PAX (GEOMÉTRICA)"], ["cursiva", "CURSIVA"]];
const ACABAMENTOS_UNIFORME: Array<[Acabamento, string]> = [
  ["original", "REFERÊNCIA · REPARO PARCIAL NA CURSIVA"],
  ["preto", "PRETO"],
  ["cor", "COR"],
  ...ACABAMENTOS_OURO,
  ...ACABAMENTOS_ACO,
];
const ACABAMENTOS_COMPOSTA: Array<[Acabamento, string]> = [
  ["original", "REFERÊNCIA · REPARO PARCIAL NA CURSIVA"],
  ...ACABAMENTOS_OURO,
  ...ACABAMENTOS_ACO,
];
const FUNDOS: Array<[FundoPack, string]> = [["branco", "FUNDO BRANCO"], ["preto", "FUNDO PRETO"], ["transparente", "FUNDO TRANSPARENTE"]];
const ALTURAS: Array<[string, string]> = [["120", "120 PIXELS"], ["160", "160 PIXELS · PADRÃO"], ["240", "240 PIXELS"]];
type ModoWordmark = "composta" | "unica";
const MODOS: Array<[ModoWordmark, string]> = [["composta", "MARCA COMPOSTA"], ["unica", "FONTE ÚNICA"]];

function Escolha<T extends string>({ rotulo, itens, valor, onChange, id }: { rotulo: string; itens: Array<[T, string]>; valor: string; onChange: (v: T) => void; id: string }) {
  return (
    <div>
      <div className="text-xs font-bold uppercase tracking-wider mb-1">{rotulo}</div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={rotulo}>
        {itens.map(([v, r]) => (
          <button key={v} type="button" aria-pressed={valor === v} data-testid={`${id}-${v}`} onClick={() => onChange(v)}
            className={`min-h-10 px-3 py-2 rounded-[6px] text-xs font-bold ${valor === v ? "bevel-3d" : "btn-3d-soft"}`}>{r}</button>
        ))}
      </div>
    </div>
  );
}

export default function FontPacks() {
  const q = new URLSearchParams(window.location.search);
  const modoInicial: ModoWordmark = q.get("modo") === "unica" ? "unica" : "composta";
  const acabamentosValidos = new Set(ACABAMENTOS_UNIFORME.map(([valor]) => valor));
  const fundosValidos = new Set(FUNDOS.map(([valor]) => valor));
  const acabamentoDaUrl = q.get("acabamento") as Acabamento | null;
  const acabamentoNormalizado = acabamentoDaUrl ? normalizarAcabamento(acabamentoDaUrl) : null;
  const [texto, setTexto] = useState(q.get("texto") ?? "Odonto");
  const [fonte, setFonte] = useState<FontePack>(q.get("fonte") === "pax" ? "pax" : "cursiva");
  const [modo, setModo] = useState<ModoWordmark>(modoInicial);
  const [trechos, setTrechos] = useState<TrechoWordmark[]>([
    { texto: q.get("prefixo") ?? "PAX", fonte: "pax" },
    { texto: q.get("complemento") ?? "Med", fonte: "cursiva" },
  ]);
  const [altura, setAltura] = useState<AlturaWordmark>(q.get("altura") === "120" ? 120 : q.get("altura") === "240" ? 240 : 160);
  const [acabamento, setAcabamento] = useState<Acabamento>(() => {
    const compativelComModo = modoInicial === "composta"
      ? ACABAMENTOS_COMPOSTA.some(([valor]) => valor === acabamentoNormalizado)
      : acabamentosValidos.has(acabamentoNormalizado as Acabamento);
    return acabamentoNormalizado && compativelComModo
      ? acabamentoNormalizado
      : modoInicial === "composta" ? "ouro-escovado-sem-realce" : "original";
  });
  const [cor, setCor] = useState("#b8860b");
  const [fundo, setFundo] = useState<FundoPack>(() => {
    const pedido = q.get("fundo") as FundoPack | null;
    return pedido && fundosValidos.has(pedido) ? pedido : "transparente";
  });
  const [pronta, setPronta] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const ultima = useRef<HTMLCanvasElement | null>(null);
  const textoComposto = trechos.map((trecho) => trecho.texto).join("");
  const textoAtual = modo === "composta" ? textoComposto : texto;
  const textoNormalizado = modo === "composta"
    ? trechos.map((trecho) => normalizarTexto(trecho.texto, trecho.fonte)).join("")
    : normalizarTexto(texto, fonte);
  const possuiSimbolosSemFonte = caracteresNaoSuportados(textoNormalizado).length > 0;

  const alterarTrecho = (indice: number, parcial: Partial<TrechoWordmark>) => {
    setTrechos((atuais) => atuais.map((trecho, i) => i === indice ? { ...trecho, ...parcial } : trecho));
  };

  const trocarModo = (novoModo: ModoWordmark) => {
    setModo(novoModo);
    if (novoModo === "composta") {
      setFundo("transparente");
      if (!ACABAMENTOS_COMPOSTA.some(([valor]) => valor === acabamento)) setAcabamento("ouro-escovado-sem-realce");
    }
  };

  useLayoutEffect(() => {
    let vivo = true;
    setPronta(false);
    setErro(null);
    ultima.current = null;
    if (tela.current) {
      tela.current.width = 1;
      tela.current.height = 1;
    }
    const mostrar = (img: HTMLCanvasElement) => {
      if (!vivo || !tela.current) return;
      ultima.current = img;
      const c = tela.current;
      c.width = img.width;
      c.height = img.height;
      c.getContext("2d")!.drawImage(img, 0, 0);
      setPronta(true);
    };
    const desenhar = async () => {
      const trechosAtuais = modo === "composta" ? trechos : [{ texto, fonte }];
      mostrar(await renderizarWordmarkPax(trechosAtuais, {
        acabamento,
        cor,
        fundo,
        altura,
        misto: modo === "composta",
      }));
    };
    desenhar().catch((e: Error) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
  }, [texto, fonte, acabamento, cor, fundo, modo, trechos, altura]);

  const baixar = () => {
    const img = ultima.current;
    if (!img) return;
    img.toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      const nome = textoAtual.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "wordmark";
      a.download = `pax-${nome}-${acabamento}-${fundo}.png`;
      a.click();
      URL.revokeObjectURL(a.href);
    }, "image/png");
  };

  const xadrez = fundo === "transparente"
    ? { backgroundImage: "linear-gradient(45deg,#cfcfcf 25%,transparent 25%,transparent 75%,#cfcfcf 75%),linear-gradient(45deg,#cfcfcf 25%,#fff 25%,#fff 75%,#cfcfcf 75%)", backgroundSize: "20px 20px", backgroundPosition: "0 0,10px 10px" }
    : { background: "#e9e7e0" };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-wide">FONTE PAX (GERADOR DE LETRAS)</h1>
        <p className="text-sm text-muted-foreground">Monte novas marcas PAX com as letras geométricas e cursivas extraídas das referências.</p>
        <p className="mt-1 text-xs text-muted-foreground">Este gerador não substitui a arte oficial do PAXMED nem publica uma marca automaticamente.</p>
      </div>
      <PainelRecolhivel chave="font-packs-gerador" titulo="Gerador de letras" testId="painel-gerador-letras">
      <div className="space-y-5">
      <Escolha id="fp-modo" rotulo="Composição" itens={MODOS} valor={modo} onChange={trocarModo} />
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          A fonte, o espaçamento e o relevo permanecem iguais ao alternar entre aço e ouro; muda apenas a aparência do material.
        </p>
        {modo === "composta" ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Digite cada parte em seu campo. O exemplo começa com PAX geométrico + Med cursivo, na mesma linha.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {trechos.map((trecho, indice) => (
                <div key={indice} className="panel-3d-sub p-3 space-y-3">
                  <label className="block">
                    <span className="text-xs font-bold uppercase tracking-wider">
                      {indice === 0 ? "Trecho 1 · prefixo" : "Trecho 2 · complemento"}
                    </span>
                    <input value={trecho.texto} onChange={(e) => alterarTrecho(indice, { texto: e.target.value })}
                      maxLength={100} data-testid={`fp-trecho-${indice}`}
                      className="mt-1 w-full min-h-10 rounded-[6px] border border-border bg-background px-3 py-2 text-lg" />
                  </label>
                  <Escolha id={`fp-trecho-${indice}-fonte`} rotulo="Fonte deste trecho" itens={FONTES}
                    valor={trecho.fonte} onChange={(v) => alterarTrecho(indice, { fonte: v })} />
                </div>
              ))}
            </div>
            <Escolha id="fp-altura" rotulo="Altura da maiúscula geométrica" itens={ALTURAS}
              valor={String(altura)} onChange={(v) => setAltura(Number(v) as AlturaWordmark)} />
          </div>
        ) : (
          <>
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider">Texto</span>
              <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={100} data-testid="fp-texto"
                className="mt-1 w-full min-h-10 rounded-[6px] border border-border bg-background px-3 py-2 text-lg" />
            </label>
            <Escolha id="fp-fonte" rotulo="Fonte" itens={FONTES} valor={fonte} onChange={(v) => setFonte(v)} />
            <Escolha id="fp-altura-unica" rotulo="Altura da fonte" itens={ALTURAS}
              valor={String(altura)} onChange={(v) => setAltura(Number(v) as AlturaWordmark)} />
          </>
        )}
        <div className="space-y-3">
          <Escolha id="fp-acab" rotulo="Ouro" itens={ACABAMENTOS_OURO}
            valor={acabamento} onChange={(v) => setAcabamento(v)} />
          <Escolha id="fp-acab" rotulo="Aço" itens={ACABAMENTOS_ACO}
            valor={acabamento} onChange={(v) => setAcabamento(v)} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Escolha id="fp-acab-original" rotulo="Referência"
              itens={[["original", "REFERÊNCIA · REPARO PARCIAL NA CURSIVA"]]}
              valor={acabamento} onChange={(v) => setAcabamento(v)} />
            {modo === "unica" && (
              <Escolha id="fp-acab-plano" rotulo="Acabamento plano"
                itens={[["preto", "PRETO"], ["cor", "COR"]]}
                valor={acabamento} onChange={(v) => setAcabamento(v)} />
            )}
          </div>
        </div>
        {modo === "unica" && acabamento === "cor" && (
          <label className="flex items-center gap-2 text-sm font-bold">COR
            <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} data-testid="fp-cor" className="h-9 w-14" />
          </label>
        )}
        <Escolha id="fp-fundo" rotulo="Fundo" itens={FUNDOS} valor={fundo} onChange={(v) => setFundo(v as FundoPack)} />
      </div>
      <div className="rounded-[10px] p-3 sm:p-6 flex items-center justify-center overflow-auto" style={xadrez}>
        <canvas ref={tela} aria-label="Prévia do wordmark" data-testid="fp-saida" data-pronta={pronta}
          data-acabamento={acabamento} data-fonte={modo === "composta" ? "mista" : fonte}
          style={{ maxWidth: "100%", height: "auto" }} />
      </div>
      <button type="button" onClick={baixar} disabled={!pronta || !textoAtual.trim()} data-testid="fp-baixar"
        className="btn-3d min-h-11 px-5 py-3 rounded-[6px] font-bold disabled:cursor-wait">BAIXAR IMAGEM</button>
      </div>
      </PainelRecolhivel>
      <hr className="border-border" />
      <KitMarcaPaineis />
      <PainelMarcasCategoria />
      {erro && <p className="text-sm font-bold text-red-600" role="alert">Erro: {erro}</p>}
      {possuiSimbolosSemFonte && (
        <p className="text-sm font-bold" role="status">Alguns caracteres não existem neste alfabeto e foram ignorados.</p>
      )}
      {modo === "unica" && acabamento === "preto" && fundo === "preto" && (
        <p className="text-sm font-bold">Letra preta sobre fundo preto não aparece. Troque o fundo ou o acabamento.</p>
      )}
    </div>
  );
}
