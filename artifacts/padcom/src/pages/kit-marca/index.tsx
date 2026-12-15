import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { PaxterSymbolGlass } from "@/components/layout/paxter-fx/PaxterSymbolGlass";
import { PaxterWordmarkArt } from "@/components/layout/paxter-fx/PaxterWordmarkArt";
import { renderizarWordmarkPax } from "@/lib/font-packs-render";
import {
  ACABAMENTOS_SIMBOLO, FUNDOS_KIT, canvasParaPng, simboloComAcabamento, simboloQuadrado, type FundoKit,
} from "./desenho";
import {
  NOMES_ZIP, RESPIRO_AMPLO, TAMANHOS_MEDALHAO, TAMANHOS_SIMBOLO, TEXTO_PROMPT_BRILHO, TEXTO_PROMPT_FLUTUANTE,
  TEXTO_PROMPT_MESTRE, URL_NOME_VITRINE, URL_SIMBOLO_VITRINE, SITUACOES_MEDALHAO, canvasSituacao, demoFlutuanteHtml,
  gerarPacote, pngSituacao, salvarBlob, zipSituacao, type IdPacote, type SituacaoMedalhao,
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

function Painel({ numero, titulo, funcao, previa, acoes, estado, largo = false }: {
  numero: string; titulo: string; funcao: string; previa: ReactNode; acoes: ReactNode;
  estado?: { ocupado: boolean; texto: string; erro: string }; largo?: boolean;
}) {
  const cabeca = (
    <div className="space-y-2 min-w-0 lg:flex-1">
      <div className="flex items-center gap-3">
        <span className="bevel-3d inline-flex h-10 w-10 items-center justify-center rounded-[6px] font-extrabold">{numero}</span>
        <h3 className="text-base font-extrabold uppercase tracking-wide leading-tight">{titulo}</h3>
      </div>
      <p className="text-sm text-muted-foreground">{funcao}</p>
    </div>
  );
  const botoes = (
    <div className="lg:w-60 shrink-0 flex flex-col gap-2">
      {acoes}
      {estado?.texto && <p className="text-xs text-muted-foreground" role="status">{estado.texto}</p>}
      {estado?.erro && <p className="text-xs font-bold text-red-600" role="alert">Erro: {estado.erro}</p>}
    </div>
  );
  if (largo) {
    return (
      <section className="panel-3d-sub p-4 flex flex-col gap-4" data-testid={`km-painel-${numero}`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">{cabeca}{botoes}</div>
        <div className="min-w-0">{previa}</div>
      </section>
    );
  }
  return (
    <section className="panel-3d-sub p-4 flex flex-col gap-4 lg:flex-row lg:items-center" data-testid={`km-painel-${numero}`}>
      <div className="lg:w-60 shrink-0">{cabeca}</div>
      <div className="flex-1 min-w-0 overflow-x-auto">{previa}</div>
      {botoes}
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

function CartaoSituacao({ s, lado, fundo }: { s: SituacaoMedalhao; lado: number; fundo: FundoKit }) {
  const [url, setUrl] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState("");
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    canvasSituacao(s, 192, "transparente")
      .then((c) => { if (vivo) setUrl(c.toDataURL("image/png")); })
      .catch((e) => { if (vivo) setErro(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, [s]);
  const rodar = async (fn: () => Promise<void>) => {
    setOcupado(true); setErro(""); setMsg("");
    try { await fn(); } catch (e) { setErro(e instanceof Error ? e.message : String(e)); } finally { setOcupado(false); }
  };
  return (
    <div className="bevel-3d rounded-[8px] p-3 space-y-2 w-[188px] shrink-0" data-testid={`km-situacao-${s.id}`}>
      <div className="rounded-[6px] flex items-center justify-center" style={{ ...XADREZ, height: 132 }}>
        {url ? <img src={url} alt={s.rotulo} style={{ width: 112, height: 112 }} draggable={false} /> : <span className="text-xs">…</span>}
      </div>
      <div className="text-[11px] font-extrabold uppercase leading-tight">{s.rotulo}</div>
      <div className="text-[11px] text-muted-foreground leading-snug min-h-[44px]">{s.detalhe}</div>
      <button type="button" disabled={ocupado} data-testid={`km-situacao-png-${s.id}`}
        onClick={() => rodar(async () => salvarBlob(await pngSituacao(s, lado, fundo), `${s.id}-${fundo}-${lado}px.png`))}
        className="btn-3d-soft min-h-11 w-full px-2 rounded-[6px] text-xs font-bold">BAIXAR PNG {lado}px</button>
      <button type="button" disabled={ocupado} data-testid={`km-situacao-zip-${s.id}`}
        onClick={() => rodar(async () => { const b = await zipSituacao(s, setMsg); salvarBlob(b, `kit-marca-${s.id}.zip`); setMsg("Pronto"); })}
        className="btn-3d min-h-11 w-full px-2 rounded-[6px] text-xs font-bold disabled:cursor-wait">{ocupado ? "GERANDO…" : "BAIXAR ESTE (ZIP)"}</button>
      {msg && <p className="text-[10px] text-muted-foreground" role="status">{msg}</p>}
      {erro && <p className="text-[10px] font-bold text-red-600" role="alert">Erro: {erro}</p>}
    </div>
  );
}

function PreviaMedalhao() {
  const [lado, setLado] = useState(120);
  const [fundo, setFundo] = useState<FundoKit>("transparente");
  const seletor = "min-h-11 rounded-[6px] border border-border bg-background px-2 text-sm";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 items-center">
        <label className="text-xs font-bold uppercase">Tamanho do PNG
          <select className={`${seletor} ml-2`} value={lado} onChange={(e) => setLado(Number(e.target.value))} data-testid="km-med-lado">
            {[...TAMANHOS_MEDALHAO, 380, 512].map((t) => <option key={t} value={t}>{t} px</option>)}
          </select>
        </label>
        <label className="text-xs font-bold uppercase">Fundo do PNG
          <select className={`${seletor} ml-2`} value={fundo} onChange={(e) => setFundo(e.target.value as FundoKit)} data-testid="km-med-fundo">
            {FUNDOS_KIT.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        {SITUACOES_MEDALHAO.map((s) => <CartaoSituacao key={s.id} s={s} lado={lado} fundo={fundo} />)}
      </div>
    </div>
  );
}

export function KitMarcaPaineis() {
  const g01 = useGerar("01");
  const g02 = useGerar("02");
  const g03 = useGerar("03");
  const g04 = useGerar("04");
  const g05 = useGerar("05");
  const gAll = useGerar("completo");
  const [lado, setLado] = useState(240);
  const [fundo, setFundo] = useState<FundoKit>("transparente");
  const [erroTile, setErroTile] = useState("");
  useEffect(() => {
    if (window.location.hash === "#kit-marca") document.getElementById("kit-marca")?.scrollIntoView();
  }, []);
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
    <div className="space-y-5" id="kit-marca" data-testid="kit-marca">
      <div>
        <h2 className="text-2xl font-extrabold tracking-wide">KIT DE MARCA PARA LLM</h2>
        <p className="text-sm text-muted-foreground">Cada painel entrega código exato, imagens e instruções para outra LLM (Lovable, Cursor, Claude Code) aplicar a marca PAXMED sem redesenhar nada.</p>
      </div>

      <Painel numero="01" titulo="Brilho com raio (código exato)"
        funcao="Faixa de luz e faísca do símbolo e luz passando no nome PAXMED. ZIP com os arquivos reais, imagens, instruções e o prompt pronto."
        previa={<PreviaBrilho />} estado={g01}
        acoes={<><BotaoZip id="01" rotulo="BAIXAR CÓDIGO (ZIP)" g={g01} /><BotaoCopiar texto={TEXTO_PROMPT_BRILHO} rotulo="COPIAR PROMPT PRONTO" /></>} />

      <Painel numero="02" largo titulo="Logo símbolo em todos os acabamentos"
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

      <Painel numero="04" largo titulo="Medalhões de vidro e símbolo puro"
        funcao={`Cada situação é um download separado: 3 tons (escuro, claro pastel, espresso) em versão apertada e folga ampla, mais o símbolo puro em 4 brilhos. Escolha tamanho e fundo e baixe o PNG, ou baixe o ZIP da situação (${TAMANHOS_MEDALHAO.join(", ")} px).`}
        previa={<PreviaMedalhao />} estado={g04}
        acoes={<BotaoZip id="04" rotulo="BAIXAR TODOS OS MEDALHÕES (ZIP)" g={g04} />} />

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

export default KitMarcaPaineis;
