import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PaxterSymbolGlass } from "@/components/layout/paxter-fx/PaxterSymbolGlass";
import { PaxterWordmarkArt } from "@/components/layout/paxter-fx/PaxterWordmarkArt";
import { renderizarWordmarkPax } from "@/lib/font-packs-render";
import {
  ACABAMENTOS_SIMBOLO, FUNDOS_KIT, canvasParaPng, simboloComAcabamento, simboloQuadrado, type FundoKit,
} from "./desenho";
import {
  NOMES_ZIP, RESPIRO_AMPLO, TAMANHOS_MEDALHAO, TAMANHOS_SIMBOLO, TEXTO_PROMPT_BRILHO, TEXTO_PROMPT_FLUTUANTE,
  TEXTO_PROMPT_MESTRE, URL_NOME_VITRINE, URL_SIMBOLO_VITRINE, demoFlutuanteHtml, gerarPacote, salvarBlob, type IdPacote,
} from "./pacotes";

const XADREZ = {
  backgroundColor: "#e9e4d8",
  backgroundImage:
    "linear-gradient(45deg,#cfc8b6 25%,transparent 25%),linear-gradient(-45deg,#cfc8b6 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#cfc8b6 75%),linear-gradient(-45deg,transparent 75%,#cfc8b6 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0,0 8px,8px -8px,-8px 0",
} as const;

function useGerar(id: IdPacote) {
  const [ocupado, setOcupado] = useState(false);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const gerar = useCallback(async () => {
    setOcupado(true);
    setErro("");
    try {
      const blob = await gerarPacote(id, setTexto);
      salvarBlob(blob, NOMES_ZIP[id]);
      setTexto(`Pronto: ${NOMES_ZIP[id]} (${(blob.size / 1048576).toFixed(1).replace(".", ",")} MB)`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      setTexto("");
    } finally {
      setOcupado(false);
    }
  }, [id]);
  return { ocupado, texto, erro, gerar };
}

function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [ok, setOk] = useState<"" | "sim" | "erro">("");
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setOk("sim");
    } catch {
      setOk("erro");
    }
    setTimeout(() => setOk(""), 2500);
  };
  return (
    <button type="button" onClick={copiar} data-testid="km-copiar"
      className="btn-3d-soft min-h-11 px-4 py-2 rounded-[6px] font-bold text-sm">
      {ok === "sim" ? "COPIADO" : ok === "erro" ? "NÃO COPIOU" : rotulo}
    </button>
  );
}

function Painel({ numero, titulo, funcao, previa, acoes, estado }: {
  numero: string; titulo: string; funcao: string; previa: ReactNode; acoes: ReactNode;
  estado?: { ocupado: boolean; texto: string; erro: string };
}) {
  return (
    <section className="panel-3d-sub p-4 flex flex-col gap-4 lg:flex-row lg:items-center" data-testid={`km-painel-${numero}`}>
      <div className="lg:w-60 shrink-0 space-y-2">
        <div className="flex items-center gap-3">
          <span className="bevel-3d inline-flex h-10 w-10 items-center justify-center rounded-[6px] font-extrabold">{numero}</span>
          <h2 className="text-base font-extrabold uppercase tracking-wide leading-tight">{titulo}</h2>
        </div>
        <p className="text-sm text-muted-foreground">{funcao}</p>
      </div>
      <div className="flex-1 min-w-0 overflow-x-auto">{previa}</div>
      <div className="lg:w-60 shrink-0 flex flex-col gap-2">
        {acoes}
        {estado?.texto && <p className="text-xs text-muted-foreground" role="status">{estado.texto}</p>}
        {estado?.erro && <p className="text-xs font-bold text-red-600" role="alert">Erro: {estado.erro}</p>}
      </div>
    </section>
  );
}

function BotaoZip({ id, rotulo, g }: { id: IdPacote; rotulo: string; g: ReturnType<typeof useGerar> }) {
  return (
    <button type="button" onClick={g.gerar} disabled={g.ocupado} data-testid={`km-baixar-${id}`}
      className="btn-3d min-h-11 px-4 py-3 rounded-[6px] font-bold disabled:cursor-wait">
      {g.ocupado ? "GERANDO…" : rotulo}
    </button>
  );
}

/* ---------- prévias ---------- */
function PreviaBrilho() {
  return (
    <div className="flex flex-wrap gap-3">
      <div className="rounded-[10px] p-5 flex items-center gap-3" style={{ background: "#0b1426" }}>
        <PaxterSymbolGlass size={44} tone="dark" />
        <PaxterWordmarkArt width={170} tone="dark" cycleDelay={900} />
      </div>
      <div className="rounded-[10px] p-5 flex items-center gap-3" style={{ background: "#f4ecda" }}>
        <PaxterSymbolGlass size={44} tone="pastel" respiro={0.06} />
        <PaxterWordmarkArt width={170} tone="light" cycleDelay={900} />
      </div>
    </div>
  );
}

function PreviaSimbolo({ lado, fundo, onBaixar }: { lado: number; fundo: FundoKit; onBaixar: (idx: number) => void }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const lista: string[] = [];
        for (const ac of ACABAMENTOS_SIMBOLO) {
          const c = simboloQuadrado(await simboloComAcabamento(ac.material), 160, "transparente");
          lista.push(c.toDataURL("image/png"));
        }
        if (vivo) setUrls(lista);
      } catch (e) {
        if (vivo) setErro(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { vivo = false; };
  }, []);
  if (erro) return <p className="text-sm font-bold text-red-600" role="alert">Erro: {erro}</p>;
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-3" aria-label={`Prévia ${lado}px sobre fundo ${fundo}`}>
      {ACABAMENTOS_SIMBOLO.map((ac, i) => (
        <div key={ac.id} className="space-y-1">
          <div className="rounded-[8px] p-2 flex items-center justify-center" style={{ ...XADREZ, height: 104 }}>
            {urls[i] ? <img src={urls[i]} alt={ac.rotulo} style={{ width: 88, height: 88 }} draggable={false} /> : <span className="text-xs">…</span>}
          </div>
          <div className="text-[11px] font-bold uppercase leading-tight">{ac.rotulo}</div>
          <button type="button" onClick={() => onBaixar(i)} data-testid={`km-simbolo-${ac.id}`}
            className="btn-3d-soft min-h-11 w-full px-2 rounded-[6px] text-xs font-bold">BAIXAR PNG</button>
        </div>
      ))}
    </div>
  );
}

function PreviaAlfabeto() {
  const [imgs, setImgs] = useState<Array<{ id: string; url: string }>>([]);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const base = { acabamento: "ouro-polido" as const, fundo: "transparente" as const, altura: 120 as const, misto: false };
        const a = await renderizarWordmarkPax([{ texto: "ABCDEFGHIJKLM", fonte: "pax" }], base);
        const b = await renderizarWordmarkPax([{ texto: "PAXMED PAJ", fonte: "pax" }], base);
        const c = await renderizarWordmarkPax([{ texto: "Paxmed Padua ãçé", fonte: "cursiva" }], base);
        if (vivo) setImgs([{ id: "pax", url: a.toDataURL() }, { id: "p", url: b.toDataURL() }, { id: "cursiva", url: c.toDataURL() }]);
      } catch (e) {
        if (vivo) setErro(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { vivo = false; };
  }, []);
  if (erro) return <p className="text-sm font-bold text-red-600" role="alert">Erro: {erro}</p>;
  return (
    <div className="rounded-[8px] p-3 space-y-2" style={{ background: "#0b1426" }}>
      {imgs.length === 0 && <span className="text-xs text-white">Montando letras…</span>}
      {imgs.map((i) => <img key={i.id} src={i.url} alt={`Amostra ${i.id}`} style={{ height: 52, maxWidth: "100%", objectFit: "contain", objectPosition: "left" }} draggable={false} />)}
    </div>
  );
}

function PreviaMedalhao() {
  const grupos: Array<{ rotulo: string; fundo: string; itens: ReactNode }> = [
    { rotulo: "ESCURO · PADRÃO / FOLGA AMPLA", fundo: "#0b1426", itens: (<><PaxterSymbolGlass size={56} tone="dark" /><PaxterSymbolGlass size={56} tone="dark" respiro={RESPIRO_AMPLO} /></>) },
    { rotulo: "CLARO PASTEL · PADRÃO / FOLGA AMPLA", fundo: "#f4ecda", itens: (<><PaxterSymbolGlass size={56} tone="pastel" /><PaxterSymbolGlass size={56} tone="pastel" respiro={RESPIRO_AMPLO} /></>) },
    { rotulo: "ESPRESSO · PADRÃO / FOLGA AMPLA", fundo: "#e9dfc8", itens: (<><PaxterSymbolGlass size={56} tone="espresso" /><PaxterSymbolGlass size={56} tone="espresso" respiro={RESPIRO_AMPLO} /></>) },
  ];
  return (
    <div className="flex flex-wrap gap-3">
      {grupos.map((g) => (
        <div key={g.rotulo} className="rounded-[10px] p-3 space-y-2" style={{ background: g.fundo }}>
          <div className="flex items-center gap-4">{g.itens}</div>
          <div className="text-[10px] font-bold tracking-wider" style={{ color: g.fundo === "#0b1426" ? "#e4c58d" : "#3a2c14" }}>{g.rotulo}</div>
        </div>
      ))}
    </div>
  );
}

export default function KitMarca() {
  const g01 = useGerar("01");
  const g02 = useGerar("02");
  const g03 = useGerar("03");
  const g04 = useGerar("04");
  const g05 = useGerar("05");
  const gAll = useGerar("completo");
  const [lado, setLado] = useState(240);
  const [fundo, setFundo] = useState<FundoKit>("transparente");
  const [erroTile, setErroTile] = useState("");
  const demo = useMemo(() => demoFlutuanteHtml(URL_SIMBOLO_VITRINE, URL_NOME_VITRINE), []);

  const baixarUm = async (idx: number) => {
    setErroTile("");
    try {
      const ac = ACABAMENTOS_SIMBOLO[idx];
      const png = await canvasParaPng(simboloQuadrado(await simboloComAcabamento(ac.material), lado, fundo));
      salvarBlob(png, `simbolo-${ac.id}-${fundo}-${lado}px.png`);
    } catch (e) {
      setErroTile(e instanceof Error ? e.message : String(e));
    }
  };

  const seletor = "min-h-11 rounded-[6px] border border-border bg-background px-2 text-sm";
  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-wide">KIT DE MARCA PARA LLM</h1>
        <p className="text-sm text-muted-foreground">Cada painel entrega código exato, imagens e instruções para outra LLM (Lovable, Cursor, Claude Code) aplicar a marca PAXMED sem redesenhar nada.</p>
      </div>

      <Painel numero="01" titulo="Brilho com raio (código exato)"
        funcao="Faixa de luz e faísca do símbolo e luz passando no nome PAXMED. ZIP com os arquivos reais, imagens, instruções e o prompt pronto."
        previa={<PreviaBrilho />} estado={g01}
        acoes={<><BotaoZip id="01" rotulo="BAIXAR CÓDIGO (ZIP)" g={g01} /><BotaoCopiar texto={TEXTO_PROMPT_BRILHO} rotulo="COPIAR PROMPT PRONTO" /></>} />

      <Painel numero="02" titulo="Logo símbolo em todos os acabamentos"
        funcao={`Ouro (5 variações) e aço (3 variações), fundos branco, preto e transparente, tamanhos ${TAMANHOS_SIMBOLO.join(", ")} pixels. O ZIP traz todas as combinações.`}
        previa={(
          <div className="space-y-3">
            <div className="flex flex-wrap gap-3 items-center">
              <label className="text-xs font-bold uppercase">Tamanho
                <select className={`${seletor} ml-2`} value={lado} onChange={(e) => setLado(Number(e.target.value))} data-testid="km-lado">
                  {TAMANHOS_SIMBOLO.map((t) => <option key={t} value={t}>{t} px</option>)}
                </select>
              </label>
              <label className="text-xs font-bold uppercase">Fundo
                <select className={`${seletor} ml-2`} value={fundo} onChange={(e) => setFundo(e.target.value as FundoKit)} data-testid="km-fundo">
                  {FUNDOS_KIT.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
            </div>
            <PreviaSimbolo lado={lado} fundo={fundo} onBaixar={baixarUm} />
            {erroTile && <p className="text-xs font-bold text-red-600" role="alert">Erro: {erroTile}</p>}
          </div>
        )}
        estado={g02} acoes={<BotaoZip id="02" rotulo="BAIXAR TODOS (ZIP)" g={g02} />} />

      <Painel numero="03" titulo="Alfabeto completo PAX"
        funcao="Letras geométricas e cursivas (uma imagem por letra), acentos, símbolos, regra do P, folhas prontas e o motor de montagem."
        previa={<PreviaAlfabeto />} estado={g03}
        acoes={<BotaoZip id="03" rotulo="BAIXAR ALFABETO (ZIP)" g={g03} />} />

      <Painel numero="04" titulo="Medalhão de vidro e símbolo puro"
        funcao={`Símbolo com vidro por cima em ${TAMANHOS_MEDALHAO.join(", ")} px, folga padrão e folga ampla, versão clara pastel e símbolo puro em quatro brilhos.`}
        previa={<PreviaMedalhao />} estado={g04}
        acoes={<BotaoZip id="04" rotulo="BAIXAR MEDALHÕES (ZIP)" g={g04} />} />

      <Painel numero="05" titulo="Símbolo flutuante da vitrine"
        funcao="O símbolo que levita no site PaxMed, com sombra, linha de superfície, auras e o nome na frente. Inclui demo.html, CSS e componente exatos e como posicionar a parte de baixo."
        previa={<iframe title="Demonstração do símbolo flutuante" srcDoc={demo} className="w-full rounded-[10px] border border-border" style={{ height: 420, background: "#0a0405" }} />}
        estado={g05}
        acoes={<><BotaoZip id="05" rotulo="BAIXAR FLUTUANTE (ZIP)" g={g05} /><BotaoCopiar texto={TEXTO_PROMPT_FLUTUANTE} rotulo="COPIAR PROMPT PRONTO" /></>} />

      <Painel numero="06" titulo="Kit completo + prompt mestre"
        funcao="Os cinco pacotes em um único ZIP, com um prompt mestre que manda a LLM aplicar sem redesenhar."
        previa={<pre className="text-xs whitespace-pre-wrap rounded-[8px] border border-border p-3 max-h-40 overflow-auto">{TEXTO_PROMPT_MESTRE}</pre>}
        estado={gAll}
        acoes={<><BotaoZip id="completo" rotulo="BAIXAR KIT COMPLETO (ZIP)" g={gAll} /><BotaoCopiar texto={TEXTO_PROMPT_MESTRE} rotulo="COPIAR PROMPT MESTRE" /></>} />
    </div>
  );
}
