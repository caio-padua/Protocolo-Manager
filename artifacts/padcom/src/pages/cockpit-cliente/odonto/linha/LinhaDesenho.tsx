// Desenho SVG da Linha Única: coroa, gengiva, contorno do escaneamento (travado), término proposto (âmbar onde é hipótese) e alças.
// Eventos de ponteiro (mouse e dedo). `touch-action: none` fica só nas alças, para o dedo arrastar sem rolar a página.
import type { PointerEvent as EventoPonteiro, RefObject } from "react";
import type { CasoLinha, PontoTermino } from "@workspace/linha-unica";
import { areaGengiva, contornoCoroa, COR_INFERIDO, COR_OBSERVADO, pontosSvg, segmentosDoTermino, VB, VISTA, type Arrasto } from "./linhaLogica";

const R_ALCA = 0.52, R_PAPILA = 0.62;
interface Props {
  caso: CasoLinha; selecionado: number; escondeGengiva: boolean; svgRef: RefObject<SVGSVGElement | null>;
  falha: { fdi: number; ruim: PontoTermino[]; corrigido: PontoTermino[] | null } | null;
  onSelecionar: (fdi: number) => void; onComecar: (a: Arrasto, e: EventoPonteiro<SVGElement>) => void;
  onMover: (e: EventoPonteiro<SVGSVGElement>) => void; onSoltar: (e: EventoPonteiro<SVGSVGElement>) => void;
}

export function LinhaDesenho({ caso, selecionado, escondeGengiva, svgRef, falha, onSelecionar, onComecar, onMover, onSoltar }: Props) {
  return <svg ref={svgRef} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} data-testid="linha-svg" role="group" aria-label="Linha única por dente, vista frontal em milímetros"
    className="w-full select-none rounded" style={{ background: "#faf7f0", minWidth: 640 }}
    onPointerMove={onMover} onPointerUp={onSoltar} onPointerCancel={onSoltar}>
    <line x1={VISTA.uMin} x2={VISTA.uMax} y1={0} y2={0} stroke="#cbd5e1" strokeWidth={0.06} strokeDasharray="0.4 0.4" />
    {!escondeGengiva && caso.dentes.map((d) => <polygon key={`g${d.fdi}`} data-testid={`linha-gengiva-${d.fdi}`} points={areaGengiva(d)} fill="#f3c6c6" opacity={0.75} />)}
    {caso.dentes.map((d) => <g key={`c${d.fdi}`} onPointerDown={() => onSelecionar(d.fdi)} className="cursor-pointer" data-testid={`linha-dente-${d.fdi}`}>
      <polygon points={contornoCoroa(d)} fill="#fffdf6" stroke={d.fdi === selecionado ? "#0b2a4a" : "#94a3b8"} strokeWidth={d.fdi === selecionado ? 0.14 : 0.07} />
      <text x={d.uCentro} y={-d.vIncisal * 0.55} textAnchor="middle" fontSize={1.1} fill="#0b2a4a" fontWeight={d.fdi === selecionado ? 700 : 400}>{d.fdi}</text></g>)}
    {caso.dentes.map((d) => <polyline key={`o${d.fdi}`} points={pontosSvg(d.observado)} fill="none" stroke="#64748b" strokeWidth={0.08} strokeDasharray="0.25 0.2" data-testid={`linha-observado-${d.fdi}`} />)}
    {caso.dentes.map((d) => segmentosDoTermino(d, caso).map((s, i) => <polyline key={`t${d.fdi}-${i}`} points={s.pontos} fill="none" strokeLinecap="round" strokeLinejoin="round"
      stroke={s.tipo === "inferido" ? COR_INFERIDO : COR_OBSERVADO} strokeWidth={d.fdi === selecionado ? 0.22 : 0.15} data-testid={`linha-trecho-${d.fdi}-${s.tipo}`} />))}
    {falha && <polyline data-testid="linha-falha-ruim" points={pontosSvg(falha.ruim)} fill="none" stroke="#c0392b" strokeWidth={0.2} strokeDasharray="0.5 0.3" />}
    {falha?.corrigido && <polyline data-testid="linha-falha-corrigida" points={pontosSvg(falha.corrigido)} fill="none" stroke="#2e8b57" strokeWidth={0.2} />}
    {caso.papilas.map((p) => <g key={p.id}>
      <rect data-testid={`linha-papila-${p.id}`} x={p.u - 0.28} y={-p.v - 0.28} width={0.56} height={0.56} transform={`rotate(45 ${p.u} ${-p.v})`} fill="#fff" stroke="#0b2a4a" strokeWidth={0.1} pointerEvents="none" />
      <circle data-testid={`linha-alca-papila-${p.id}`} cx={p.u} cy={-p.v} r={R_PAPILA} fill="transparent" style={{ touchAction: "none", cursor: "grab" }}
        onPointerDown={(e) => onComecar({ tipo: "papila", papilaId: p.id, fdi: p.fdis[0] }, e)} /></g>)}
    {caso.dentes.filter((d) => d.fdi === selecionado).flatMap((d) => d.termino.map((p, i) => {
      const ehPapila = (i === 0 && d.papilaInicioId !== null) || (i === d.termino.length - 1 && d.papilaFimId !== null);
      if (ehPapila) return null;
      return <g key={`a${d.fdi}-${i}`}>
        <circle cx={p.u} cy={-p.v} r={0.3} fill="#fff" stroke="#0b2a4a" strokeWidth={0.08} pointerEvents="none" />
        <circle data-testid={`linha-alca-${d.fdi}-${i}`} cx={p.u} cy={-p.v} r={R_ALCA} fill="transparent" style={{ touchAction: "none", cursor: "grab" }}
          onPointerDown={(e) => onComecar({ tipo: "ponto", fdi: d.fdi, indice: i }, e)} /></g>;
    }))}
  </svg>;
}
