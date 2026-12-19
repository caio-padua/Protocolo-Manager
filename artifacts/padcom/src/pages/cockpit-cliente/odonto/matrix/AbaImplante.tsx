// Aba IMPLANTE do Estúdio: tipo, material, coroa, ajuste fino e leitura do assento. Cálculo = motor DRESTEVES; tela nova (padrão Paxter).
import { useMemo } from "react";
import { Download } from "lucide-react";
import type { JawScan } from "@/motor-dresteves/components/odontogram/real-tooth";
import { implantTypes, type ImplantAdjustment, type PlacedImplant } from "@/motor-dresteves/lib/implants";
import { Escolha, Rotulo } from "./controles";
import { baixarBytes, mm, type EstadoProposta } from "./estudioLogica";
import { LIMITES_AJUSTE, ajustar, assentoDoImplante, formaDoTipo, implanteInicial, materiaisDoTipo, saidaDoEixoMm, stlDoImplante, temAjuste, tiposDoDente, trocarMaterial, trocarTipo, SEM_AJUSTE } from "./implanteLogica";

export type VistaImplante = { transparente: boolean; vazada: boolean };
export type PropsImplante = {
  implantes: Readonly<Record<number, PlacedImplant>>;
  onImplante: (fdi: number, implante: PlacedImplant | null) => void;
  vistaImp: VistaImplante; onVistaImp: (v: VistaImplante) => void;
  propImp: EstadoProposta;
};
type Props = PropsImplante & { fdi: number; scan: JawScan | null };

const CAMPOS: ReadonlyArray<readonly [keyof ImplantAdjustment, string, number, "mm" | "graus"]> = [
  ["xMm", "Mesial · distal", 0.1, "mm"], ["yMm", "Vestibular · lingual", 0.1, "mm"], ["zMm", "Profundidade", 0.1, "mm"], ["tiltXDeg", "Inclinação X", 1, "graus"], ["tiltYDeg", "Inclinação Y", 1, "graus"],
];
const num = (x: number, casas = 2): string => x.toFixed(casas).replace(".", ",");

export function AbaImplante(p: Props) {
  const imp = p.implantes[p.fdi];
  const assento = useMemo(() => (imp ? assentoDoImplante(p.fdi, imp) : null), [p.fdi, imp]);
  const coroa = p.propImp.proposta?.geometry ?? null;
  const saida = useMemo(() => (assento && imp?.crown ? saidaDoEixoMm(coroa, assento) : null), [assento, coroa, imp?.crown]);
  if (p.fdi < 11) return <p className="concave-3d px-2 py-2" data-testid="implante-sem-dente">Escolha um dente na barra abaixo (lista “Dente estimado”) para simular o implante.</p>;
  const indisponivel = p.propImp.fase === "indisponivel";
  if (!imp) return <div className="grid gap-2" data-testid="aba-implante">
    <Rotulo>Implante · FDI {p.fdi}</Rotulo>
    <p className="concave-3d px-2 py-1">O motor assenta o implante pela coroa do dente: plataforma 2,00 mm abaixo da junção com a gengiva, eixo em direção à coroa.</p>
    <button type="button" data-testid="implante-colocar" className="btn-3d px-2 py-1.5 text-xs" onClick={() => p.onImplante(p.fdi, implanteInicial(p.fdi))}>Colocar implante no FDI {p.fdi}</button>
    {Object.keys(p.implantes).length > 0 && <p className="opacity-80" data-testid="implante-lista">Já na simulação: FDI {Object.keys(p.implantes).join(", ")}</p>}
  </div>;
  const tipo = implantTypes.find((t) => t.id === imp.type);
  const mudar = (novo: PlacedImplant) => p.onImplante(p.fdi, novo);
  const baixar = () => { try { if (!p.propImp.matriz) throw new Error("Sem a posição do dente na arcada."); baixarBytes(stlDoImplante(p.fdi, imp, p.propImp.matriz), `implante-${String(p.fdi)}-${imp.type}-estudo.stl`, "model/stl"); } catch (e) { alert(e instanceof Error ? e.message : "Falha ao gerar o STL."); } };
  return <div className="grid gap-2" data-testid="aba-implante">
    <div className="flex flex-wrap items-center gap-1.5"><Rotulo>Implante · FDI {p.fdi}</Rotulo>
      <button type="button" data-testid="implante-retirar" className="btn-3d-soft px-2 py-1 text-xs" onClick={() => p.onImplante(p.fdi, null)}>Retirar da simulação</button></div>
    {indisponivel && <p role="alert" className="concave-3d px-2 py-1" data-testid="implante-sem-referencia">Sem coroa de referência para o FDI {p.fdi} (falta espaço medido ou modelo). O implante não é desenhado; nada foi inventado.</p>}
    {p.propImp.fase === "calculando" && <p className="concave-3d px-2 py-1">Preparando a coroa de referência…</p>}
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Tipo de implante"><span>Tipo</span>
      {tiposDoDente(p.fdi).map((t) => <Escolha key={t.id} ativo={imp.type === t.id} teste={`implante-tipo-${t.id}`} onClick={() => mudar(trocarTipo(imp, p.fdi, t.id))}>{t.label}</Escolha>)}</div>
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Material"><span>Material</span>
      {materiaisDoTipo(imp.type).map((m) => <Escolha key={m.id} ativo={imp.material === m.id} teste={`implante-material-${m.id}`} onClick={() => mudar(trocarMaterial(imp, m.id))}>{m.label}</Escolha>)}</div>
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Coroa"><span>Coroa</span>
      <Escolha ativo={imp.crown} teste="implante-coroa-sim" onClick={() => mudar({ ...imp, crown: true })}>Com coroa</Escolha>
      <Escolha ativo={!imp.crown} teste="implante-coroa-nao" onClick={() => { mudar({ ...imp, crown: false }); p.onVistaImp({ ...p.vistaImp, vazada: false }); }}>Sem coroa (dente retirado)</Escolha></div>
    <div className="grid gap-1" role="group" aria-label="Ajuste fino">
      <div className="flex items-center gap-1.5"><Rotulo>Ajuste fino</Rotulo>
        <button type="button" data-testid="implante-zerar" className="btn-3d-soft px-2 py-0.5 text-[11px]" disabled={!temAjuste(imp)} onClick={() => mudar({ ...imp, adjustment: SEM_AJUSTE })}>Zerar ajuste</button></div>
      <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {CAMPOS.map(([campo, nome, passo, unidade]) => {
          const lim = unidade === "mm" ? LIMITES_AJUSTE.mm : LIMITES_AJUSTE.graus; const v = (imp.adjustment ?? SEM_AJUSTE)[campo];
          return <label key={campo} className="concave-3d flex items-center gap-1.5 px-2 py-1">
            <span className="w-24 shrink-0 leading-tight">{nome}</span>
            <input data-testid={`implante-aj-${campo}`} aria-label={nome} type="range" min={-lim} max={lim} step={passo} value={v} className="min-w-0 flex-1" onChange={(e) => mudar(ajustar(imp, { [campo]: e.currentTarget.valueAsNumber }))} />
            <span className="w-14 shrink-0 text-right tabular-nums">{num(v, unidade === "mm" ? 1 : 0)} {unidade === "mm" ? "mm" : "°"}</span></label>;
        })}</div></div>
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Vista"><span>Vista</span>
      <Escolha ativo={p.vistaImp.transparente} teste="implante-transparente" onClick={() => p.onVistaImp({ ...p.vistaImp, transparente: !p.vistaImp.transparente })}>Ver através da gengiva</Escolha>
      <Escolha ativo={p.vistaImp.vazada} desabilitado={!imp.crown} teste="implante-vazada" onClick={() => p.onVistaImp({ ...p.vistaImp, vazada: !p.vistaImp.vazada })}>Coroa vazada</Escolha></div>
    <div className="concave-3d grid gap-0.5 px-2 py-1" role="status" data-testid="implante-leitura">
      <span>Corpo {tipo ? `${num(tipo.diameter)} × ${num(tipo.length)} mm` : "—"}{tipo && tipo.tilt > 0 ? ` · inclinado ${String(tipo.tilt)}°` : ""} · {tipo?.note}</span>
      {assento && <span>Plataforma {mm(2)} abaixo da junção · emergência {num(assento.emergenceRadiiMm[0] * 2)} × {num(assento.emergenceRadiiMm[1] * 2)} mm</span>}
      {imp.crown && !indisponivel && p.propImp.fase === "pronta" && <span data-testid="implante-eixo">{saida === null ? "Eixo de acesso: não cruza a coroa de referência; revise o ajuste." : `Eixo de acesso sai da coroa a ${mm(saida)} da plataforma.`}</span>}
      {formaDoTipo(imp.type) === "subperiosteo" && <span>Subperiosteal: desenhado de peças soltas, sem STL único.</span>}
    </div>
    <button type="button" data-testid="implante-baixar" className="btn-3d-soft flex items-center justify-center gap-1 px-2 py-1.5" disabled={p.propImp.fase !== "pronta" || formaDoTipo(imp.type) === "subperiosteo"} onClick={baixar}><Download size={14} />Baixar STL do implante (estudo)</button>
    <p className="opacity-80" data-testid="implante-aviso">Simulação de estudo. Não há tomografia carregada: osso, nervo e seio não são avaliados. Não é planejamento cirúrgico. Nada é gravado, enviado ou cobrado.</p>
  </div>;
}
