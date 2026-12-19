// ESTÚDIO do MATRIX: um painel só, três abas sem repetição entre si (Lente · Entrega · Dente ausente).
// Seleção de dente, isolar e gengiva continuam na barra do MATRIX (não duplicados aqui). Cálculo = motor DRESTEVES.
import { Download, Layers, PackageCheck, Plus } from "lucide-react";
import type { ReactNode } from "react";
import type { Draft } from "@/motor-dresteves/components/odontogram/piece-state";
import type { JawScan } from "@/motor-dresteves/components/odontogram/real-tooth";
import type { MarginCoverage } from "@/motor-dresteves/lib/veneer-coverage";
import { BASE_REFORM, type VeneerReform } from "@/motor-dresteves/lib/veneer-reform";
import { EntregaLente } from "./EntregaLente";
import { ABRACOS, ESPESSURAS, MODOS, ORIGEM_PROPOSTA, QUINAS, falhaDoAtlas, baixarBytes, draftVersion, entradaDeEntrega, mm, stlDaProposta, unidadeDoDente, type EstadoLente, type EstadoProposta } from "./estudioLogica";

export type AbaEstudio = "lente" | "entrega" | "ausente";
export type PropsEstudio = {
  fdi: number; scan: JawScan | null; espessura: number; onEspessura: (v: number) => void;
  draft: Draft; onDraft: (d: Draft) => void; estado: EstadoLente;
  aba: AbaEstudio; onAba: (a: AbaEstudio) => void; soLente: boolean; onSoLente: (v: boolean) => void;
  ausentes: number[]; propostaFdi: number; onProposta: (n: number) => void; prop: EstadoProposta;
};

const Escolha = ({ ativo, children, onClick, teste }: { ativo: boolean; children: ReactNode; onClick: () => void; teste?: string }) =>
  <button type="button" data-testid={teste} aria-pressed={ativo} onClick={onClick} className={`${ativo ? "concave-3d" : "btn-3d-soft"} px-2 py-1 text-xs font-semibold`}>{children}</button>;
const Rotulo = ({ children }: { children: ReactNode }) => <span className="bevel-3d px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">{children}</span>;

function RelatorioMargem({ d }: { d: MarginCoverage | null }) {
  if (!d) return <p className="concave-3d px-2 py-1">Sem traçado cervical suficiente para comparar.</p>;
  return <details className="concave-3d px-2 py-1" data-testid="lente-margem">
    <summary className="cursor-pointer font-semibold">{d.complete ? "Traçado coberto" : "Conferir margem"} · {mm(d.analysedMm)} de {mm(d.referenceMm)} · desvio máximo {mm(d.worstMm)}</summary>
    <p>Perímetro interno {mm(d.perimeterMm)} · borda cervical {mm(d.cervicalMm)} · pendência {mm(d.pendingMm)} · tolerância 0,25 mm</p>
    <ol className="max-h-24 overflow-auto">{d.pendingSegments.map((p, i) => <li key={i}>{p.direction === "reference" ? "Referência" : "Lente"} · {mm(p.fromMm)} a {mm(p.toMm)}</li>)}</ol>
  </details>;
}

function AbaLente(p: PropsEstudio) {
  const { design, versions } = p.draft;
  const versao = draftVersion(p.draft);
  const muda = (patch: Partial<VeneerReform>) => p.onDraft({ ...p.draft, design: { ...design, ...patch } });
  if (p.fdi < 11) return <p className="concave-3d px-2 py-2" data-testid="lente-sem-dente">Escolha um dente na barra abaixo (lista “Dente estimado”) para desenhar a lente.</p>;
  const u = unidadeDoDente(p.fdi);
  const lente = p.estado.lente;
  return <div className="grid gap-2" data-testid="aba-lente">
    <div className="flex flex-wrap items-center gap-1.5"><Rotulo>Lente {p.fdi} · {versao}</Rotulo>
      <Escolha ativo={p.soLente} teste="lente-so-lente" onClick={() => p.onSoLente(!p.soLente)}>Ver só a lente</Escolha>
      <button type="button" data-testid="lente-restaurar" className="btn-3d-soft px-2 py-1 text-xs" onClick={() => muda(BASE_REFORM)}>Restaurar original</button></div>
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Espessura"><span>Espessura</span>
      {ESPESSURAS.map(([v, nome]) => <Escolha key={v} ativo={p.espessura === v} onClick={() => p.onEspessura(v)}>{nome} {mm(v)}</Escolha>)}</div>
    <div className="grid grid-cols-3 gap-1" role="group" aria-label="Face externa">
      {MODOS.map(([modo, forca, nome]) => <Escolha key={modo} ativo={design.mode === modo} teste={`lente-modo-${modo}`} onClick={() => muda({ mode: modo, strength: forca })}>{nome}</Escolha>)}</div>
    {design.mode !== "preserve" && <label className="concave-3d flex items-center gap-2 px-2 py-1">Correção {design.strength}%
      <input aria-label="Correção externa" data-testid="lente-correcao" type="range" min={0} max={100} step={5} value={design.strength} className="min-w-0 flex-1" onChange={(e) => muda({ strength: e.currentTarget.valueAsNumber })} /></label>}
    {u === 3 && <Escolha ativo={design.contour === "point" && design.mode !== "preserve"} teste="lente-canino" onClick={() => muda({ mode: design.mode === "preserve" ? "soften" : design.mode, strength: design.mode === "preserve" ? 50 : design.strength, contour: "point" })}>Canino mais pontudo</Escolha>}
    {u <= 3 && <>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Quina incisal"><span>Quina</span>
        {QUINAS.map(([c, nome]) => <Escolha key={c} ativo={design.contour === c} teste={`lente-quina-${c}`} onClick={() => muda({ contour: c })}>{nome}</Escolha>)}</div>
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Abraço incisal"><span>Abraço</span>
        {ABRACOS.map((w) => <Escolha key={w} ativo={design.wrap === w} teste={`lente-abraco-${String(w)}`} onClick={() => muda({ wrap: w })}>{w === 0 ? "Sem retorno" : mm(w)}</Escolha>)}</div></>}
    <div className="flex flex-wrap items-center gap-1">
      <button type="button" data-testid="lente-salvar" className="btn-3d px-2 py-1 text-xs" disabled={lente?.warning !== null || versao !== "Rascunho"} onClick={() => p.onDraft({ design, versions: [...versions, { ...design }] })}>Salvar versão</button>
      {versions.map((v, i) => <Escolha key={i} ativo={versao === "V" + String(i + 1)} teste={`lente-v${String(i + 1)}`} onClick={() => p.onDraft({ design: v, versions })}>V{i + 1}</Escolha>)}
      <span className="opacity-70">Versões só nesta sessão</span></div>
    <div role="status" data-testid="lente-estado">
      {p.estado.fase === "calculando" && <p className="concave-3d px-2 py-1">Preparando superfície da lente…</p>}
      {p.estado.fase === "recusado" && <p role="alert" className="concave-3d px-2 py-1">O motor não formou a lente deste dente (sem dente reconstruído ou sem o modelo do atlas). Nada foi inventado.{falhaDoAtlas.ultima ? " Atlas: " + falhaDoAtlas.ultima : ""}</p>}
      {lente && <div className="grid gap-1">
        {lente.warning === null ? <p className="concave-3d px-2 py-1">Deslocamento externo máximo {mm(lente.peakMm)} · sem contar o retorno incisal</p> : <p role="alert" className="concave-3d px-2 py-1">{lente.warning} Exibindo a original.</p>}
        <RelatorioMargem d={lente.coverage} /></div>}
    </div>
  </div>;
}

function AbaEntrega(p: PropsEstudio) {
  const lente = p.estado.lente;
  if (p.fdi < 11) return <p className="concave-3d px-2 py-2">Escolha um dente para preparar a entrega.</p>;
  if (!lente || !p.scan) return <p className="concave-3d px-2 py-2" data-testid="entrega-sem-lente">{p.estado.fase === "calculando" ? "Preparando a lente…" : "Sem lente calculada para este dente."}</p>;
  const rotulo = p.scan.inspections?.get(p.fdi)?.reviewLabel === true ? "Revise a separação e a numeração FDI na arcada." : null;
  return <div className="grid gap-1.5"><Rotulo>Lente {p.fdi} · {draftVersion(p.draft)} · {mm(p.espessura)}</Rotulo>
    {rotulo && <p role="alert" className="concave-3d px-2 py-1">{rotulo}</p>}
    <EntregaLente entrada={entradaDeEntrega(lente, p.fdi, p.espessura, p.draft.design, draftVersion(p.draft), rotulo)} /></div>;
}

function AbaAusente(p: PropsEstudio) {
  const { prop } = p;
  if (!p.ausentes.length) return <p className="concave-3d px-2 py-2" data-testid="ausente-nenhum">O motor reconstruiu todos os dentes esperados desta arcada.</p>;
  return <div className="grid gap-2" data-testid="aba-ausente">
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Dente ausente"><Rotulo>Sem corpo reconstruído</Rotulo>
      {p.ausentes.map((f) => <Escolha key={f} ativo={p.propostaFdi === f} teste={`ausente-${String(f)}`} onClick={() => p.onProposta(p.propostaFdi === f ? 0 : f)}>FDI {f}</Escolha>)}</div>
    {p.propostaFdi === 0 && <p className="concave-3d px-2 py-1">Escolha um dente para ver a proposta. O motor usa, nesta ordem: coroa do paciente, espelho do dente do lado oposto, atlas.</p>}
    <div role="status" data-testid="ausente-estado">
      {prop.fase === "calculando" && <p className="concave-3d px-2 py-1">Preparando proposta…</p>}
      {prop.fase === "indisponivel" && <p role="alert" className="concave-3d px-2 py-1">Sem proposta para o FDI {p.propostaFdi}: falta espaço medido, vizinhos ou modelo. Nada foi inventado.</p>}
      {prop.fase === "pronta" && prop.proposta && prop.matriz && <div className="grid gap-1.5">
        <p className="concave-3d px-2 py-1" data-testid="ausente-origem">Proposta {ORIGEM_PROPOSTA[prop.proposta.source]} (FDI {prop.proposta.sourceTooth}). Estimativa de estudo, não é peça aprovada.</p>
        <button type="button" data-testid="ausente-baixar" className="btn-3d-soft flex items-center justify-center gap-1 px-2 py-1.5" onClick={() => { try { baixarBytes(stlDaProposta(prop.proposta!, prop.matriz!), `proposta-${String(p.propostaFdi)}-estudo.stl`, "model/stl"); } catch (e) { alert(e instanceof Error ? e.message : "Falha ao gerar o STL."); } }}><Download size={14} />Baixar STL da proposta</button></div>}
    </div>
  </div>;
}

const ABAS: ReadonlyArray<readonly [AbaEstudio, string, typeof Layers]> = [["lente", "Lente", Layers], ["entrega", "Entrega", PackageCheck], ["ausente", "Dente ausente", Plus]];
export function EstudioMatrix(p: PropsEstudio) {
  return <section aria-label="Estúdio do dente" data-testid="estudio" className="panel-3d-sub w-full min-w-0 p-2 text-xs">
    <div className="mb-2 grid grid-cols-3 gap-1" role="tablist" aria-label="Estúdio">
      {ABAS.map(([id, nome, Icone]) => <button key={id} type="button" role="tab" aria-selected={p.aba === id} data-testid={`estudio-aba-${id}`} onClick={() => p.onAba(id)}
        className={`${p.aba === id ? "concave-3d" : "btn-3d-soft"} flex items-center justify-center gap-1 px-1 py-1 text-[11px] font-semibold uppercase tracking-wide`}><Icone size={12} />{nome}</button>)}
    </div>
    {p.aba === "lente" && <AbaLente {...p} />}{p.aba === "entrega" && <AbaEntrega {...p} />}{p.aba === "ausente" && <AbaAusente {...p} />}
  </section>;
}
