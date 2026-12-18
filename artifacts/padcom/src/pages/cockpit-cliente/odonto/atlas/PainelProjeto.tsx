// Painel de projeto do Atlas 4D: implante, pino, coroa e lente. Só atlas de referência; nunca troca o STL do cliente.
import { useMemo, useState, type ReactNode } from "react";
import { Eye, Redo2, Trash2, Undo2 } from "lucide-react";
import {
  alertasDoImplante, alertasDoPino, aplicarHistorico, colocarImplante, colocarPino, definirLente, desfazer, exemploImplanteELente, LENTE_PADRAO, LIMITES, LIMITES_LENTE,
  MATERIAIS_IMPLANTE, MATERIAIS_PINO, materialCabe, novoImplante, novoPino, refazer, retirarPeca, TIPOS_IMPLANTE, tipoCabe, FDI_ATLAS,
  type Historico, type ImplanteColocado, type LenteParams,
} from "./implantes";
import { NOMES_PARTES, type Partes } from "./ProjetoPecas";
import type { LenteMalha } from "./lenteGeometria";
import { perfilDeEspessura } from "./lenteGeometria";
import { interpretarComando } from "../looper/looperModelo";

const n1 = (v: number): string => v.toFixed(1).replace(".", ",");
const Bt = ({ children, onClick, t, ativo, off }: { children: ReactNode; onClick: () => void; t?: string; ativo?: boolean; off?: boolean }) => (
  <button type="button" data-testid={t} aria-pressed={ativo} disabled={off} onClick={onClick} className={`flex items-center gap-1 px-2 py-1 text-[11px] uppercase disabled:opacity-40 ${ativo ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{children}</button>
);
const Num = ({ r, v, min, max, passo, onV, t }: { r: string; v: number; min: number; max: number; passo: number; onV: (n: number) => void; t: string }) => (
  <label className="flex items-center gap-1 text-[11px] font-bold"><span className="w-24 shrink-0 uppercase">{r}</span><input type="range" min={min} max={max} step={passo} value={v} data-testid={t} aria-label={r} onChange={(e) => onV(Number(e.target.value))} className="min-w-0 flex-1" /><span className="w-12 text-right tabular-nums">{n1(v)}</span></label>
);
export interface PainelProjetoProps {
  h: Historico; aoHistorico: (h: Historico) => void; dente: number | null; aoDente: (f: number | null) => void; partes: Partes; aoPartes: (p: Partes) => void;
  iso: boolean; aoIso: (v: boolean) => void; aoVer: () => void; stats: Record<number, LenteMalha["estatistica"] | null>; bloqueio: string | null;
  persistencia?: { salvar: () => void; abrir: () => void; msg: string | null };
}
export function PainelProjeto(p: PainelProjetoProps) {
  const proj = p.h.atual; const f = p.dente; const [texto, setTexto] = useState(""); const [resp, setResp] = useState<string | null>(null);
  const imp = f ? proj.implantes[f] : undefined; const pino = f ? proj.pinos[f] : undefined; const lente = f ? proj.lentes[f] : undefined;
  const alertas = useMemo(() => (f && imp ? alertasDoImplante(f, imp, [], proj.implantes) : f && pino ? alertasDoPino(f, pino) : []), [f, imp, pino, proj.implantes]);
  const grava = (n: typeof proj): void => p.aoHistorico(aplicarHistorico(p.h, n));
  const setImp = (x: Partial<ImplanteColocado>): void => { if (f && imp) grava(colocarImplante(proj, f, { ...imp, ...x })); };
  const setLen = (x: Partial<LenteParams>): void => { if (f) grava(definirLente(proj, f, { ...(lente ?? LENTE_PADRAO), ...x })); };
  const comando = (): void => {
    const c = interpretarComando(texto);
    if (c.acao === "lente") { p.aoDente(c.fdi); grava(definirLente(proj, c.fdi, { ...(proj.lentes[c.fdi] ?? LENTE_PADRAO), modo: c.modo })); setResp(`Dente ${c.fdi}: ${c.modo === "sem" ? "sem lente (o projeto foi mantido)" : c.modo === "com" ? "com lente" : "comparando"}.`); }
    else if (c.acao === "ambiguo") setResp(`${c.pergunta} (${c.opcoes.join(" / ")})`); else setResp("Comando não entendido para o projeto. Exemplo: mostrar o 11 sem lente.");
  };
  return (
    <div className="space-y-2" data-testid="painel-projeto">
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" data-testid="projeto-ver-implante-lente" className="btn-3d flex items-center gap-1 px-3 py-1.5 text-xs font-black uppercase" onClick={p.aoVer}><Eye size={14} />Ver implante e lente</button>
        <Bt t="projeto-desfazer" off={p.h.passado.length === 0} onClick={() => p.aoHistorico(desfazer(p.h))}><Undo2 size={12} />Desfazer</Bt>
        <Bt t="projeto-refazer" off={p.h.futuro.length === 0} onClick={() => p.aoHistorico(refazer(p.h))}><Redo2 size={12} />Refazer</Bt>
        <Bt t="projeto-iso" ativo={p.iso} onClick={() => p.aoIso(!p.iso)}>Peça isolada</Bt>
        <Bt t="projeto-corte" ativo={proj.cortarNoImplante} onClick={() => grava({ ...proj, cortarNoImplante: !proj.cortarNoImplante })}>Corte no implante</Bt>
        {p.persistencia && <><Bt t="projeto-salvar" onClick={p.persistencia.salvar}>Salvar projeto</Bt><Bt t="projeto-abrir" onClick={p.persistencia.abrir}>Reabrir projeto</Bt></>}
        <span className="text-[11px] font-bold" data-testid="projeto-msg">{p.persistencia?.msg ?? ""}</span>
      </div>
      <p className="text-[10px] font-bold">Exemplo anatômico sem cliente e sem cobrança. A posição no atlas é referência, não medida cirúrgica.</p>
      {p.bloqueio && <div role="alert" data-testid="projeto-bloqueio" className="concave-3d p-2 text-[11px] font-bold text-red-600">{p.bloqueio}</div>}
      <div className="flex flex-wrap items-center gap-1">
        <label className="flex items-center gap-1 text-[11px] font-bold uppercase">Dente
          <select data-testid="projeto-dente" className="field-engraved px-1 py-1 text-xs" value={f ?? ""} onChange={(e) => p.aoDente(e.target.value ? Number(e.target.value) : null)}><option value="">Escolha</option>{FDI_ATLAS.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") comando(); }} placeholder="Ex.: mostrar o 11 sem lente" aria-label="Comando" data-testid="projeto-comando" className="field-engraved min-w-0 flex-1 px-1 py-1 text-xs" />
        <Bt t="projeto-comando-ok" onClick={comando}>Executar</Bt>
      </div>
      {resp && <p className="text-[11px] font-bold" data-testid="projeto-resp">{resp}</p>}
      {f && !p.bloqueio && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          <div className="concave-3d space-y-1 p-2" data-testid="projeto-bloco-implante"><strong className="text-[10px] uppercase">Implante e pino do dente {f}</strong>
            <div className="flex flex-wrap gap-1">
              <Bt t="projeto-colocar-implante" ativo={Boolean(imp)} onClick={() => grava(colocarImplante(proj, f, novoImplante(f, true)))}>Implante com coroa</Bt>
              <Bt t="projeto-colocar-pino" ativo={Boolean(pino)} onClick={() => grava(colocarPino(proj, f, novoPino(f)))}>Pino intrarradicular</Bt>
              <Bt t="projeto-retirar" off={!imp && !pino} onClick={() => grava(retirarPeca(proj, f))}><Trash2 size={12} />Retirar</Bt></div>
            {imp && (<>
              <select data-testid="projeto-tipo" aria-label="Tipo" className="field-engraved w-full px-1 py-1 text-xs" value={imp.tipo} onChange={(e) => { const t = TIPOS_IMPLANTE.find((x) => x.id === e.target.value)!; setImp({ tipo: t.id, diametroMm: t.diametro, comprimentoMm: t.comprimento }); }}>
                {TIPOS_IMPLANTE.map((t) => <option key={t.id} value={t.id}>{t.rotulo}{tipoCabe(t.id, f) ? "" : " (não usual aqui)"}</option>)}</select>
              <select data-testid="projeto-material" aria-label="Material" className="field-engraved w-full px-1 py-1 text-xs" value={imp.material} onChange={(e) => setImp({ material: e.target.value })}>
                {MATERIAIS_IMPLANTE.map((m) => <option key={m.id} value={m.id} disabled={!materialCabe(m.id, imp.tipo)}>{m.rotulo}</option>)}</select>
              <Num r="Diâmetro mm" t="projeto-diametro" v={imp.diametroMm} min={LIMITES.diametro[0]} max={LIMITES.diametro[1]} passo={0.1} onV={(n) => setImp({ diametroMm: n })} />
              <Num r="Comprimento mm" t="projeto-comprimento" v={imp.comprimentoMm} min={LIMITES.comprimento[0]} max={LIMITES.comprimento[1]} passo={0.5} onV={(n) => setImp({ comprimentoMm: n })} />
              <Num r="Profundidade mm" t="projeto-profundidade" v={imp.profundidadeMm} min={LIMITES.profundidade[0]} max={LIMITES.profundidade[1]} passo={0.1} onV={(n) => setImp({ profundidadeMm: n })} />
              <Num r="Assento mm" t="projeto-assento" v={imp.assentoMm} min={LIMITES.assento[0]} max={LIMITES.assento[1]} passo={0.1} onV={(n) => setImp({ assentoMm: n })} />
              <Num r="Inclin. mesio-distal" t="projeto-inclx" v={imp.ajuste.inclXGraus} min={-45} max={45} passo={1} onV={(n) => setImp({ ajuste: { ...imp.ajuste, inclXGraus: n } })} />
              <Num r="Inclin. vest.-ling." t="projeto-incly" v={imp.ajuste.inclYGraus} min={-45} max={45} passo={1} onV={(n) => setImp({ ajuste: { ...imp.ajuste, inclYGraus: n } })} />
              <Num r="Eixo X mm" t="projeto-x" v={imp.ajuste.xMm} min={-2} max={2} passo={0.1} onV={(n) => setImp({ ajuste: { ...imp.ajuste, xMm: n } })} />
              <Num r="Eixo Z mm" t="projeto-z" v={imp.ajuste.zMm} min={-2} max={2} passo={0.1} onV={(n) => setImp({ ajuste: { ...imp.ajuste, zMm: n } })} />
              <div className="flex flex-wrap gap-1" data-testid="projeto-partes">{NOMES_PARTES.map(([k, r]) => <Bt key={k} t={`projeto-parte-${k}`} ativo={p.partes[k]} onClick={() => p.aoPartes({ ...p.partes, [k]: !p.partes[k] })}>{r}</Bt>)}</div>
            </>)}
            {pino && <p className="text-[11px] font-bold" data-testid="projeto-pino-info">Pino de {MATERIAIS_PINO.find((m) => m.id === pino.material)?.rotulo}: {n1(pino.diametroMm)} x {n1(pino.comprimentoMm)} mm dentro da raiz original.</p>}
            <ul data-testid="projeto-alertas" className="space-y-0.5">{alertas.map((a) => <li key={a.id} className={`text-[11px] font-bold ${a.gravidade === "impeditivo" ? "text-red-600" : "text-amber-600"}`}>{a.texto}</li>)}</ul>
          </div>
          <div className="concave-3d space-y-1 p-2 md:col-span-2" data-testid="projeto-bloco-lente"><strong className="text-[10px] uppercase">Lente do dente {f}</strong>
            <div className="flex flex-wrap gap-1">
              <Bt t="lente-sem" ativo={lente?.modo === "sem" || !lente} onClick={() => setLen({ modo: "sem" })}>Sem lente</Bt>
              <Bt t="lente-com" ativo={lente?.modo === "com"} onClick={() => setLen({ modo: "com" })}>Com lente</Bt>
              <Bt t="lente-comparar" ativo={lente?.modo === "comparar"} onClick={() => setLen({ modo: "comparar" })}>Comparar</Bt></div>
            {lente && (<div className="grid grid-cols-1 gap-x-3 md:grid-cols-2">
              <Num r="Margem mm" t="lente-margem" v={lente.margemMm} min={LIMITES_LENTE.margem[0]} max={LIMITES_LENTE.margem[1]} passo={0.1} onV={(n) => setLen({ margemMm: n })} />
              <Num r="Curva da margem" t="lente-curva" v={lente.curvaMargem} min={0} max={1} passo={0.05} onV={(n) => setLen({ curvaMargem: n })} />
              <Num r="Esp. cervical mm" t="lente-cervical" v={lente.espCervicalMm} min={0.2} max={1.2} passo={0.1} onV={(n) => setLen({ espCervicalMm: n })} />
              <Num r="Esp. média mm" t="lente-media" v={lente.espMediaMm} min={0.2} max={1.2} passo={0.1} onV={(n) => setLen({ espMediaMm: n })} />
              <Num r="Esp. incisal mm" t="lente-incisal" v={lente.espIncisalMm} min={0.2} max={1.2} passo={0.1} onV={(n) => setLen({ espIncisalMm: n })} />
              <Num r="Translucidez" t="lente-transl" v={lente.translucidez} min={0} max={1} passo={0.05} onV={(n) => setLen({ translucidez: n })} />
              <Bt t="lente-mapa" ativo={lente.mapa} onClick={() => setLen({ mapa: !lente.mapa })}>Mapa de espessura</Bt>
              <Bt t="lente-contorno" ativo={lente.contorno} onClick={() => setLen({ contorno: !lente.contorno })}>Contorno</Bt>
              <p className="text-[11px] font-bold md:col-span-2" data-testid="lente-perfil">Perfil (mm): {perfilDeEspessura(lente, 5).map((x) => n1(x.mm)).join(" · ")} (cervical a incisal). {p.stats[f] ? `Sólido ${p.stats[f]!.fechada ? "fechado" : "ABERTO"}, ${p.stats[f]!.triangulos} triângulos, espessura ${n1(p.stats[f]!.espMinMm)} a ${n1(p.stats[f]!.espMaxMm)} mm.` : "Sem geometria gerada (modo sem lente)."}</p>
            </div>)}
          </div>
        </div>
      )}
      {!f && <p className="text-[11px] font-bold">Selecione um dente (toque nele ou escolha o número) para colocar implante, pino ou lente.</p>}
      <div className="hidden" data-testid="projeto-resumo">{Object.keys(proj.implantes).length} implantes, {Object.keys(proj.lentes).filter((k) => proj.lentes[Number(k)]!.modo !== "sem").length} lentes</div>
      <button type="button" className="hidden" onClick={() => grava(exemploImplanteELente())} data-testid="projeto-exemplo-oculto" />
    </div>
  );
}
