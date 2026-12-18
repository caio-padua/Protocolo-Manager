// PAXTER LOOPER — botão de luz (canto superior direito, abaixo do Recentrar), seletor circular e ajustes.
// Em tela estreita o seletor vira uma faixa rolável no rodapé da vista. Prévia instantânea ao passar/focar; clique confirma.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Lightbulb, Pause, Play, RotateCcw, Star, Link2, Grid2x2 } from "lucide-react";
import { ajustarLuz, acrescentarFavorito, chaveFavoritos, lerFavoritos, LUZES, normalizarLuz, PARAMS_PADRAO, paramsDoPreset, PRESETS, proximoPreset, type Favorito, type LuzId, type LuzParams, type PresetId } from "./looperModelo";

export function idsDoUsuario(): { clinica: string; profissional: string } {
  let profissional = "0", clinica = "0";
  try { const p = JSON.parse(localStorage.getItem("padcom_collab_prof") ?? "null") as { id?: number; empresaId?: number } | null; profissional = String(p?.id ?? 0); clinica = String(p?.empresaId ?? localStorage.getItem("padcom_empresa_id") ?? 0); } catch { /* sem sessão */ }
  return { clinica, profissional };
}
const Faixa = ({ r, v, min, max, passo, onV, t, un = "" }: { r: string; v: number; min: number; max: number; passo: number; onV: (n: number) => void; t: string; un?: string }) => (
  <label className="flex items-center gap-2 text-[10px] font-bold"><span className="w-24 shrink-0 uppercase">{r}</span><input type="range" min={min} max={max} step={passo} value={v} data-testid={t} aria-label={r} onChange={(e) => onV(Number(e.target.value))} className="min-w-0 flex-1" /><span className="w-12 text-right tabular-nums">{Number.isInteger(passo) ? Math.round(v) : v.toFixed(2).replace(".", ",")}{un}</span></label>
);
const Bt = ({ children, onClick, t, ativo, titulo }: { children: ReactNode; onClick: () => void; t?: string; ativo?: boolean; titulo?: string }) => (
  <button type="button" data-testid={t} title={titulo} aria-pressed={ativo} onClick={onClick} className={`flex items-center gap-1 px-2 py-1 text-[10px] font-bold uppercase ${ativo ? "bvl-active btn-3d" : "btn-3d-soft"}`}>{children}</button>
);

export function LuzLooper({ luz, aoMudar, aoPrevia, aoSincronizar, aoPrancha, id }: { luz: LuzParams; aoMudar: (l: LuzParams) => void; aoPrevia: (l: LuzParams | null) => void; aoSincronizar?: () => void; aoPrancha?: () => void; id: string }) {
  const [aberto, setAberto] = useState(false); const [ajustes, setAjustes] = useState(false);
  const [estreito, setEstreito] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches);
  const [favs, setFavs] = useState<Favorito[]>([]); const [nomeFav, setNomeFav] = useState(""); const [foco, setFoco] = useState<PresetId>(luz.preset);
  const { clinica, profissional } = useMemo(idsDoUsuario, []); const chave = chaveFavoritos(clinica, profissional);
  const arrasto = useRef<{ x: number; acum: number } | null>(null);
  useEffect(() => { const m = window.matchMedia("(max-width: 640px)"); const f = (): void => setEstreito(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  useEffect(() => { setFavs(lerFavoritos(localStorage.getItem(chave))); }, [chave]);
  useEffect(() => { setFoco(luz.preset); }, [luz.preset]);
  const guardarFavs = (l: Favorito[]): void => { setFavs(l); localStorage.setItem(chave, JSON.stringify(l)); };
  const escolher = (pid: PresetId): void => { aoPrevia(null); aoMudar(paramsDoPreset(pid)); };
  const previa = (pid: PresetId): void => { setFoco(pid); aoPrevia(paramsDoPreset(pid)); };
  const teclas = (e: KeyboardEvent): void => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); previa(proximoPreset(foco, 1)); } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); previa(proximoPreset(foco, -1)); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); escolher(foco); } else if (e.key === "Escape") { aoPrevia(null); setAberto(false); }
  };
  const desliza = (e: PointerEvent<HTMLDivElement>): void => {
    if (e.type === "pointerdown") { arrasto.current = { x: e.clientX, acum: 0 }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); return; }
    const a = arrasto.current; if (!a || e.buttons === 0) return; const dx = e.clientX - a.x; if (Math.abs(dx) > 36) { previa(proximoPreset(foco, dx > 0 ? 1 : -1)); arrasto.current = { x: e.clientX, acum: 0 }; }
  };
  const L = (id2: LuzId): LuzParams["luzes"][LuzId] => luz.luzes[id2];
  const m = (x: Partial<LuzParams>): void => aoMudar(normalizarLuz({ ...luz, ...x }));
  const circulo = (
    <div role="listbox" aria-label="Modos de iluminação" tabIndex={0} onKeyDown={teclas} onPointerDown={desliza} onPointerMove={desliza} data-testid={`looper-circulo-${id}`} className="relative mx-auto h-[210px] w-[210px] touch-none select-none rounded-full concave-3d">
      {PRESETS.map((p, i) => { const a = (i / PRESETS.length) * 2 * Math.PI - Math.PI / 2; return (
        <button key={p.id} type="button" role="option" aria-selected={luz.preset === p.id} data-testid={`looper-modo-${p.id}`} title={p.resumo} style={{ left: 105 + Math.cos(a) * 78 - 28, top: 105 + Math.sin(a) * 78 - 28 }}
          onMouseEnter={() => previa(p.id)} onMouseLeave={() => aoPrevia(null)} onFocus={() => previa(p.id)} onClick={() => escolher(p.id)}
          className={`absolute flex h-14 w-14 flex-col items-center justify-center rounded-full text-center text-[8px] font-black uppercase leading-tight ${luz.preset === p.id ? "bvl-active btn-3d" : foco === p.id ? "btn-3d" : "btn-3d-soft"}`}><span className="text-base leading-none">{p.icone}</span>{p.nome}</button>); })}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center text-[9px] font-bold uppercase leading-tight"><span>{PRESETS.find((p) => p.id === foco)?.nome}</span><span className="mt-0.5 font-normal normal-case">{PRESETS.find((p) => p.id === foco)?.resumo}</span></div>
    </div>
  );
  const faixa = (
    <div className="flex gap-1 overflow-x-auto px-1 py-1" data-testid={`looper-faixa-${id}`} role="listbox" aria-label="Modos de iluminação">
      {PRESETS.map((p) => <button key={p.id} type="button" role="option" aria-selected={luz.preset === p.id} data-testid={`looper-modo-${p.id}`} onClick={() => escolher(p.id)} className={`flex shrink-0 items-center gap-1 px-2 py-1 text-[10px] font-black uppercase ${luz.preset === p.id ? "bvl-active btn-3d" : "btn-3d-soft"}`}><span>{p.icone}</span>{p.nome}</button>)}
      <button type="button" data-testid={`looper-ajustes-${id}`} onClick={() => setAjustes((a) => !a)} className="btn-3d-soft shrink-0 px-2 py-1 text-[10px] font-black uppercase">Ajustes</button>
    </div>
  );
  const painelAjustes = (
    <div className="max-h-[38vh] space-y-1 overflow-y-auto p-2" data-testid={`looper-ajustes-painel-${id}`}>
      {LUZES.map((l) => (
        <div key={l.id} className="space-y-0.5 border-b border-black/10 pb-1">
          <Bt t={`looper-luz-${l.id}`} ativo={L(l.id).ligada} onClick={() => aoMudar(ajustarLuz(luz, l.id, { ligada: !L(l.id).ligada }))}>Luz {l.nome.toLowerCase()} {L(l.id).ligada ? "ligada" : "desligada"}</Bt>
          <Faixa r="Intensidade" t={`looper-${l.id}-int`} v={L(l.id).intensidade} min={0} max={2} passo={0.05} onV={(n) => aoMudar(ajustarLuz(luz, l.id, { intensidade: n }))} />
          <Faixa r="Direção" t={`looper-${l.id}-dir`} v={L(l.id).direcao} min={-180} max={180} passo={1} un="°" onV={(n) => aoMudar(ajustarLuz(luz, l.id, { direcao: n }))} />
          <Faixa r="Suavidade" t={`looper-${l.id}-suav`} v={L(l.id).suavidade} min={0} max={1} passo={0.05} onV={(n) => aoMudar(ajustarLuz(luz, l.id, { suavidade: n }))} />
        </div>))}
      <Faixa r="Temperatura" t="looper-temperatura" v={luz.temperatura} min={2500} max={9000} passo={100} un="K" onV={(n) => m({ temperatura: n })} />
      <Faixa r="Exposição" t="looper-exposicao" v={luz.exposicao} min={-2} max={2} passo={0.1} onV={(n) => m({ exposicao: n })} />
      <Faixa r="Contraste" t="looper-contraste" v={luz.contraste} min={0} max={1} passo={0.05} onV={(n) => m({ contraste: n })} />
      <Faixa r="Sombra contato" t="looper-sombra" v={luz.sombraContato} min={0} max={1} passo={0.05} onV={(n) => m({ sombraContato: n })} />
      <Faixa r="Brilho gengiva" t="looper-gengiva" v={luz.brilhoGengiva} min={0} max={1} passo={0.05} onV={(n) => m({ brilhoGengiva: n })} />
      <Faixa r="Translucidez" t="looper-translucidez" v={luz.translucidezEsmalte} min={0} max={1} passo={0.05} onV={(n) => m({ translucidezEsmalte: n })} />
      <div className="space-y-0.5 border-t border-black/10 pt-1"><strong className="text-[10px] uppercase">Luz em órbita (peça parada)</strong>
        <div className="flex flex-wrap gap-1">
          <Bt t="looper-orbita-ativa" ativo={luz.orbita.ativa} onClick={() => m({ orbita: { ...luz.orbita, ativa: !luz.orbita.ativa, pausada: false } })}><Play size={11} />{luz.orbita.ativa ? "Órbita ligada" : "Ligar órbita"}</Bt>
          <Bt t="looper-orbita-pausa" ativo={luz.orbita.pausada} onClick={() => m({ orbita: { ...luz.orbita, pausada: !luz.orbita.pausada } })}><Pause size={11} />{luz.orbita.pausada ? "Pausada" : "Pausar"}</Bt></div>
        <Faixa r="Ângulo da luz" t="looper-orbita-angulo" v={luz.orbita.angulo} min={-180} max={180} passo={1} un="°" onV={(n) => m({ orbita: { ...luz.orbita, angulo: n } })} />
        <Faixa r="Velocidade" t="looper-orbita-vel" v={luz.orbita.velocidade} min={5} max={180} passo={5} un="°/s" onV={(n) => m({ orbita: { ...luz.orbita, velocidade: n } })} />
      </div>
      <div className="flex flex-wrap items-center gap-1 border-t border-black/10 pt-1">
        {aoSincronizar && <Bt t={`looper-sincronizar-${id}`} onClick={aoSincronizar} titulo="Copia estas luzes para os outros painéis"><Link2 size={11} />Sincronizar luzes</Bt>}
        {aoPrancha && <Bt t={`looper-prancha-${id}`} onClick={aoPrancha} titulo="Seis iluminações no mesmo ângulo"><Grid2x2 size={11} />Prancha de seis luzes</Bt>}
        <Bt t={`looper-restaurar-${id}`} onClick={() => { aoPrevia(null); aoMudar(PARAMS_PADRAO); }}><RotateCcw size={11} />Restaurar padrão</Bt>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <input value={nomeFav} onChange={(e) => setNomeFav(e.target.value)} placeholder="Nome do favorito" aria-label="Nome do favorito" data-testid="looper-fav-nome" className="field-engraved min-w-0 flex-1 px-1 py-0.5 text-[11px]" />
        <Bt t="looper-fav-salvar" onClick={() => { guardarFavs(acrescentarFavorito(favs, nomeFav, luz)); setNomeFav(""); }}><Star size={11} />Salvar favorito</Bt>
      </div>
      {favs.length > 0 && <div className="flex flex-wrap gap-1" data-testid="looper-favoritos">{favs.map((f) => <Bt key={f.nome} t={`looper-fav-${f.nome}`} onClick={() => aoMudar(f.params)}>{f.nome}</Bt>)}</div>}
    </div>
  );
  return (
    <>
      <button type="button" data-testid={`looper-botao-${id}`} aria-label="Luz (Paxter Looper)" aria-expanded={aberto} title="Paxter Looper: iluminação" onClick={() => { setAberto((a) => !a); aoPrevia(null); }}
        className={`absolute right-2 top-11 z-20 flex h-7 w-7 items-center justify-center ${aberto ? "bvl-active btn-3d" : "btn-3d-soft"}`}><Lightbulb size={14} /></button>
      {aberto && !estreito && (
        <div className="panel-3d-sub absolute right-2 top-[76px] z-30 w-[268px] max-w-[92%] p-2 shadow-xl" data-testid={`looper-painel-${id}`}>
          <div className="mb-1 text-center text-[10px] font-black uppercase tracking-wide">Paxter Looper</div>{circulo}
          <div className="mt-1 flex justify-center"><Bt t={`looper-ajustes-${id}`} ativo={ajustes} onClick={() => setAjustes((a) => !a)}>Ajustes de luz</Bt></div>
          {ajustes && painelAjustes}
        </div>
      )}
      {aberto && estreito && (
        <div className="panel-3d-sub absolute inset-x-0 bottom-0 z-30" data-testid={`looper-painel-${id}`}>{ajustes && painelAjustes}{faixa}</div>
      )}
    </>
  );
}
