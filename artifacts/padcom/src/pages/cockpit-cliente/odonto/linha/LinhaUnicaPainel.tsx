// LINHA ÚNICA 3D (ESTUDO SINTÉTICO). O dentista ou protético arrasta a linha do término de cada dente; o motor
// (@workspace/linha-unica) decide a geometria e recusa o que quebra. Nada aqui é escaneamento de paciente, cobrança ou envio.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as EventoPonteiro } from "react";
import {
  aplicarCandidata, aplicarTermino, carregarVersao, casoAnderson, corrigirTermino, definirConcavidade, denteDe, desfazer, gerarCandidatas,
  iniciarHistorico, provocarFalha, refazer, registrar, restaurarDente, restaurarOriginal, validarCaso, validarTermino,
  type CasoLinha, type Falha, type Historico, type PontoTermino, type RelatorioCorrecao, type ResultadoOperacao,
} from "@workspace/linha-unica";
import { Escolha, Rotulo } from "../matrix/controles";
import { LinhaDesenho } from "./LinhaDesenho";
import { QuadroCandidatas, QuadroCorte, QuadroFalha, QuadroValidacao, QuadroVersoes, type TipoFalha } from "./LinhaPaineis";
import { gravarVersao, listarVersoes, type VersaoLinha } from "./linhaApi";
import { clienteParaMm, mmBR, mudou, passoArrasto, SUPERFICIE, type Arrasto } from "./linhaLogica";

const botao = "btn-3d-soft px-2 py-1 text-xs disabled:cursor-not-allowed disabled:opacity-60";
interface Falhando { fdi: number; ruim: PontoTermino[]; falhas: Falha[]; relatorio: RelatorioCorrecao | null }

/** `aoMudar` recebe o caso atual a cada alteração (usado pelo aceite da peça no DentalWorks). */
export function LinhaUnicaPainel({ aoMudar }: { aoMudar?: (caso: CasoLinha) => void } = {}) {
  const [h, setH] = useState<Historico>(() => iniciarHistorico(casoAnderson()));
  const [previa, setPrevia] = useState<CasoLinha | null>(null);
  const [sel, setSel] = useState(11);
  const [escondeGengiva, setEsconde] = useState(false);
  const [corte, setCorte] = useState(false);
  const [candidatas, setCandidatas] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [falhando, setFalhando] = useState<Falhando | null>(null);
  const [versoes, setVersoes] = useState<VersaoLinha[]>([]);
  const [avisoVersao, setAvisoVersao] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const arrasto = useRef<{ a: Arrasto; base: CasoLinha; id: number } | null>(null);
  const previaRef = useRef<CasoLinha | null>(null);
  const caso = previa ?? h.presente;
  const dente = denteDe(caso, sel);
  const validacao = useMemo(() => validarCaso(caso, SUPERFICIE), [caso]);
  const lista = useMemo(() => (candidatas ? gerarCandidatas(h.presente, SUPERFICIE, sel) : []), [candidatas, h.presente, sel]);

  const recarregar = useCallback(async () => {
    try { setVersoes(await listarVersoes(h.original.chave)); } catch (e) { setVersoes([]); setAvisoVersao({ ok: false, texto: `Não consegui ler as versões gravadas: ${(e as Error).message}` }); }
  }, [h.original.chave]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  useEffect(() => { aoMudar?.(h.presente); }, [aoMudar, h.presente]);

  const definirPrevia = (c: CasoLinha | null) => { previaRef.current = c; setPrevia(c); };
  const aplicar = (r: ResultadoOperacao, ok?: string) => {
    if (r.recusado) { setAviso(r.recusado); return false; }
    setH((x) => registrar(x, r.caso)); setAviso(r.ajustes.length > 0 ? r.ajustes.join(" ") : ok ?? null); return true;
  };

  const comecar = (a: Arrasto, e: EventoPonteiro<SVGElement>) => {
    e.stopPropagation(); e.preventDefault();
    svgRef.current?.setPointerCapture(e.pointerId);
    arrasto.current = { a, base: h.presente, id: e.pointerId };
    setSel(a.fdi); setAviso(null);
  };
  const mover = (e: EventoPonteiro<SVGSVGElement>) => {
    const s = arrasto.current; if (!s || s.id !== e.pointerId || !svgRef.current) return;
    const r = passoArrasto(s.base, s.a, clienteParaMm(svgRef.current.getBoundingClientRect(), e.clientX, e.clientY));
    if (r.recusado) { setAviso(r.recusado); return; }
    definirPrevia(r.caso); setAviso(r.ajustes.length > 0 ? r.ajustes.join(" ") : null);
  };
  const soltar = (e: EventoPonteiro<SVGSVGElement>) => {
    const s = arrasto.current; if (!s || s.id !== e.pointerId) return;
    arrasto.current = null;
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    const p = previaRef.current; definirPrevia(null);
    if (p && mudou(s.base, p)) setH((x) => registrar(x, p));
  };

  const concavidade = (mm: number) => { const r = definirConcavidade(h.presente, SUPERFICIE, sel, mm); if (r.recusado) setAviso(r.recusado); else { definirPrevia(r.caso); setAviso(null); } };
  const fecharConcavidade = () => { const p = previaRef.current; definirPrevia(null); if (p && mudou(h.presente, p)) setH((x) => registrar(x, p)); };

  const escolherFalha = (t: TipoFalha) => {
    const ruim = provocarFalha(h.presente, SUPERFICIE, sel, t);
    setFalhando({ fdi: sel, ruim, falhas: validarTermino(denteDe(h.presente, sel), ruim, h.presente.parametros, SUPERFICIE), relatorio: null });
  };
  const corrigir = () => { if (falhando) setFalhando({ ...falhando, relatorio: corrigirTermino(h.presente, SUPERFICIE, falhando.fdi, falhando.ruim) }); };
  const aplicarCorrecao = () => {
    if (!falhando?.relatorio) return;
    if (aplicar(aplicarTermino(h.presente, SUPERFICIE, falhando.fdi, falhando.relatorio.termino), "Correção aplicada.")) setFalhando(null);
  };

  const gravar = async () => {
    if (ocupado) return;
    setOcupado(true); setAvisoVersao(null);
    try {
      const r = await gravarVersao(h.presente, "Linha Única");
      setAvisoVersao({ ok: true, texto: r.repetido ? `Conteúdo idêntico à versão ${r.versao}: nada foi duplicado.` : `Versão ${r.versao} gravada. O servidor recalculou a conferência.` });
      await recarregar();
    } catch (e) { setAvisoVersao({ ok: false, texto: (e as Error).message }); } finally { setOcupado(false); }
  };
  const carregar = (v: VersaoLinha) => { definirPrevia(null); setFalhando(null); setH((x) => carregarVersao(x, v.caso)); setAvisoVersao({ ok: true, texto: `Versão ${v.versao} carregada. Desfazer volta ao estado anterior.` }); };

  const falhaVisual = falhando && (falhando.falhas.length > 0 || falhando.relatorio !== null) ? { fdi: falhando.fdi, ruim: falhando.ruim, corrigido: falhando.relatorio?.termino ?? null } : null;
  return <section aria-label="Linha única 3D" data-testid="linha-unica" className="panel-3d-sub grid w-full min-w-0 gap-2 p-2 text-xs">
    <div className="flex flex-wrap items-center gap-2"><Rotulo>Linha única · estudo</Rotulo><span className="concave-3d px-2 py-0.5" data-testid="linha-rotulo-sintetico">CASO SINTÉTICO · não é escaneamento de paciente</span>
      <span className="opacity-70">Âmbar = inferido (hipótese). Verde-azulado = observado. Tracejado cinza = escaneamento travado.</span></div>
    <div className="overflow-x-auto"><LinhaDesenho caso={caso} selecionado={sel} escondeGengiva={escondeGengiva} svgRef={svgRef} falha={falhaVisual} onSelecionar={setSel} onComecar={comecar} onMover={mover} onSoltar={soltar} /></div>
    <p role="status" data-testid="linha-aviso" className="concave-3d min-h-6 px-2 py-1">{aviso ?? "Arraste uma alça do dente selecionado (ou o losango da papila) com o mouse ou o dedo."}</p>

    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Histórico">
      <button type="button" className={botao} data-testid="linha-desfazer" disabled={h.passado.length === 0} onClick={() => { setFalhando(null); setH(desfazer); }}>Desfazer</button>
      <button type="button" className={botao} data-testid="linha-refazer" disabled={h.futuro.length === 0} onClick={() => { setFalhando(null); setH(refazer); }}>Refazer</button>
      <button type="button" className={botao} data-testid="linha-restaurar-original" onClick={() => { setFalhando(null); setH(restaurarOriginal); setAviso("Original restaurado. Desfazer volta ao estado anterior."); }}>Restaurar original</button></div>
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Visualização e concavidade">
      <Escolha ativo={escondeGengiva} teste="linha-esconder-gengiva" onClick={() => setEsconde((x) => !x)}>Esconder gengiva</Escolha>
      <Escolha ativo={corte} teste="linha-corte-botao" onClick={() => setCorte((x) => !x)}>Corte</Escolha>
      <label className="concave-3d flex items-center gap-2 px-2 py-1">Concavidade {mmBR(dente.concavidadeMm, 1)} mm
        <input data-testid="linha-concavidade" aria-label="Concavidade do término, em milímetros" type="range" min={0} max={caso.parametros.concavidadeMaxMm} step={0.1} value={dente.concavidadeMm} className="w-32"
          onChange={(e) => concavidade(e.currentTarget.valueAsNumber)} onPointerUp={fecharConcavidade} onKeyUp={fecharConcavidade} onBlur={fecharConcavidade} /></label></div>
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Candidatas, falha e gravação">
      <Escolha ativo={candidatas} teste="linha-candidatas-botao" onClick={() => setCandidatas((x) => !x)}>Candidatas</Escolha>
      <button type="button" className={botao} data-testid="linha-provocar-falha" aria-pressed={falhando !== null} onClick={() => setFalhando((f) => (f ? null : { fdi: sel, ruim: h.presente.dentes.find((d) => d.fdi === sel)!.termino, falhas: [], relatorio: null }))}>Provocar falha de teste</button>
      <button type="button" className="btn-3d px-2 py-1 text-xs disabled:opacity-60" data-testid="linha-gravar" disabled={ocupado || !validacao.ok} onClick={() => void gravar()}>Gravar versão</button></div>

    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Dente selecionado"><span>Dente</span>
      {caso.dentes.map((d) => <Escolha key={d.fdi} ativo={d.fdi === sel} teste={`linha-sel-${d.fdi}`} onClick={() => setSel(d.fdi)}>{d.fdi}</Escolha>)}
      <button type="button" className={botao} data-testid="linha-restaurar-dente" onClick={() => aplicar(restaurarDente(h.presente, h.original, sel), `Dente ${sel} restaurado.`)}>Restaurar dente {sel}</button></div>

    {corte && <QuadroCorte d={dente} />}
    {candidatas && <QuadroCandidatas lista={lista} onAplicar={(id) => aplicar(aplicarCandidata(h.presente, SUPERFICIE, sel, id), `Candidata aplicada ao dente ${sel}.`)} />}
    {falhando && <QuadroFalha ativa={falhando.falhas.length > 0 || falhando.relatorio !== null} falhas={falhando.falhas} relatorio={falhando.relatorio} onEscolher={escolherFalha} onCorrigir={corrigir} onAplicar={aplicarCorrecao} onDescartar={() => setFalhando(null)} />}
    <QuadroValidacao v={validacao} />
    <QuadroVersoes versoes={versoes} aviso={avisoVersao} onCarregar={carregar} />
  </section>;
}
