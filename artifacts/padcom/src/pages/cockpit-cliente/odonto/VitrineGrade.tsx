// Vitrine do Odontograma 3D. Dois andares de botões: no 1º, Painel 1, 2 e 3 (liga e desliga cada retângulo);
// no 2º, embaixo de cada painel, três botõezinhos: "Conteúdo" (o que aparece ali), "Opções" (como aparece)
// e "Projeto" (implante, coroa, ponte e lente; ver specs/odonto-estudio-projeto.md).
// Só exibe o que existe de verdade (STL/GLB do cliente). O que ainda não foi portado fica INDISPONÍVEL,
// nunca como arcada genérica. Trocar conteúdo, opção ou painel não processa nem cobra nada.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AtlasCena } from "./atlas/AtlasCena";
import { MatrixPainel } from "./matrix/MatrixPainel";
import { PalcoBase, type PalcoBaseProps } from "./looper/PalcoBase";
import { PARAMS_PADRAO, type LuzParams } from "./looper/looperModelo";
import type { BufferGeometry, Object3D } from "three";
import { Minus, Plus } from "lucide-react";
import type { Arcada, StlLido } from "./arcadaPrevia";
import { FERRAMENTAS_PROJETO, SAIDAS_PROJETO, ferramentaProjeto, type FerramentaProjeto } from "./projetoOdonto";

export type Conteudo = "real" | "glb" | "atlas" | "dente";
export type Parte = "ambas" | "superior" | "inferior";
export type Com = "sem" | "com";
export interface ConfigPainel { ativo: boolean; conteudo: Conteudo; parte: Parte; implante: Com; lente: Com; projeto: FerramentaProjeto | null }

export const CONTEUDOS: ReadonlyArray<{ id: Conteudo; rotulo: string; pendente?: string }> = [
  { id: "real", rotulo: "Arcada real do cliente (STL)" },
  { id: "glb", rotulo: "GLB aberto" },
  { id: "atlas", rotulo: "Arcada básica (atlas)" },
  { id: "dente", rotulo: "Dente isolado", pendente: "Falta a segmentação dos dentes, que é o que identifica cada dente." },
];
const PARTES: ReadonlyArray<{ id: Parte; rotulo: string }> = [{ id: "ambas", rotulo: "Ambas" }, { id: "superior", rotulo: "Superior" }, { id: "inferior", rotulo: "Inferior" }];

type StlMap = Partial<Record<Arcada, StlLido & { nome: string }>>;
export interface DadosVitrine { stl: StlMap; glb: { nome: string; cena: Object3D; temCor: boolean } | null }

const INICIAL: ConfigPainel[] = [
  { ativo: true, conteudo: "atlas", parte: "ambas", implante: "sem", lente: "sem", projeto: null },
  { ativo: false, conteudo: "real", parte: "ambas", implante: "sem", lente: "sem", projeto: null },
  { ativo: false, conteudo: "real", parte: "ambas", implante: "sem", lente: "sem", projeto: null },
];
const clamp = (n: number) => Math.min(85, Math.max(15, n));

function Malha({ geometria, cor }: { geometria: BufferGeometry; cor: string }) {
  return <mesh geometry={geometria}><meshStandardMaterial color={cor} roughness={0.55} metalness={0.05} /></mesh>;
}

function pendenteDe(c: ConfigPainel): string | null {
  const def = CONTEUDOS.find((o) => o.id === c.conteudo)!;
  if (def.pendente) return def.pendente;
  if (c.conteudo === "atlas") return null; // no atlas, implante, coroa e lente são operantes (painel de projeto da própria vista)
  const proj = ferramentaProjeto(c.projeto);
  if (proj) return `${proj.rotulo}: ${proj.pendente}`;
  if (c.implante === "com") return "Arcada com implante: implantes ainda não foram portados.";
  if (c.lente === "com") return "Arcada com lente: lentes ainda não foram portadas.";
  return null;
}

function Tela({ numero, cfg, dados, escuro, primeira }: { numero: number; cfg: ConfigPainel; dados: DadosVitrine; escuro: boolean; primeira: boolean }) {
  const [reinicio] = useState(0);
  const [luz, setLuz] = useState<LuzParams>(PARAMS_PADRAO);
  const pend = pendenteDe(cfg);
  if (cfg.conteudo === "atlas" && !pend) {
    return (
      <div className={`panel-3d-sub relative isolate h-full min-h-[180px] w-full overflow-y-auto ${escuro ? "dark" : ""}`} data-testid={primeira ? "arcada-visualizador" : `vitrine-visualizador-${numero}`}>
        <div className="p-1 pt-0" data-testid="vitrine-atlas"><AtlasCena altura="min(44vh, 360px)" /></div>
      </div>
    );
  }
  const usaStl = cfg.conteudo === "real";
  const sup = usaStl && cfg.parte !== "inferior" ? dados.stl.superior : undefined;
  const inf = usaStl && cfg.parte !== "superior" ? dados.stl.inferior : undefined;
  const glb = cfg.conteudo === "glb" ? dados.glb : null;
  const temModelo = Boolean(sup || inf || glb);
  let aviso: ReactNode = null;
  if (pend) aviso = <><strong data-testid="vitrine-indisponivel">INDISPONÍVEL NESTA ETAPA</strong><br />{pend} Nenhuma arcada genérica é exibida no lugar.</>;
  else if (!temModelo) aviso = <span data-testid={primeira ? "arcada-vazio" : undefined}>Nada aberto aqui. Abra um STL, importe o ZIP ou abra um exame gravado. Nenhuma arcada genérica é exibida.</span>;
  const palco: PalcoBaseProps = {
    id: `p${numero}`, rotulo: `Painel ${numero}`, testid: `vitrine-palco-${numero}`,
    luz, aoLuz: setLuz, camera: { position: [0, 0, 120], fov: 40 },
    dentroBounds: glb ? <primitive object={glb.cena} /> : <group>
      {sup && <Malha geometria={sup.geometria} cor="#e7e1d2" />}
      {inf && <Malha geometria={inf.geometria} cor="#d6d0c0" />}
    </group>,
  };
  return (
    <div className={`panel-3d-sub relative isolate h-full min-h-[180px] w-full overflow-hidden ${escuro ? "dark" : ""}`} data-testid={primeira ? "arcada-visualizador" : `vitrine-visualizador-${numero}`}>
      <div className="leva-fabric" aria-hidden="true" />
      <span className="absolute left-2 top-2 z-20 text-[10px] font-black uppercase tracking-wide">Painel {numero}</span>
      {temModelo && !pend ? (
        <div className="absolute inset-0 z-10">{import.meta.env.DEV && usaStl
          ? <MatrixPainel key={JSON.stringify([sup?.geometria.uuid, inf?.geometria.uuid])}
              superior={sup?.geometria} inferior={inf?.geometria} palco={palco}/>
          : <PalcoBase key={`${cfg.conteudo}-${reinicio}`} {...palco}/> }</div>
      ) : (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-4 pt-7 text-center text-xs font-bold">{aviso}</div>
      )}
    </div>
  );
}

/** Divisória: arrasta com o ponteiro (mouse ou toque) ou usa os botões menos e mais. */
function Divisoria({ eixo, valor, onValor, alvo }: { eixo: "x" | "y"; valor: number; onValor: (n: number) => void; alvo: React.RefObject<HTMLDivElement | null> }) {
  const mover = (e: React.PointerEvent) => {
    const r = alvo.current?.getBoundingClientRect();
    if (!r || e.buttons === 0) return;
    onValor(clamp(eixo === "x" ? ((e.clientX - r.left) / r.width) * 100 : ((e.clientY - r.top) / r.height) * 100));
  };
  const vertical = eixo === "x";
  return (
    <div className={`flex shrink-0 items-center justify-center gap-1 ${vertical ? "w-4 flex-col" : "h-4 flex-row"}`} data-testid={`vitrine-divisoria-${eixo}`}>
      <button type="button" aria-label="Diminuir esta tela" className="btn-3d-soft flex h-4 w-4 items-center justify-center" onClick={() => onValor(clamp(valor - 5))}><Minus size={10} /></button>
      <div role="separator" aria-orientation={vertical ? "vertical" : "horizontal"} onPointerDown={(e) => (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)} onPointerMove={mover}
        className={`concave-3d touch-none ${vertical ? "h-12 w-2 cursor-col-resize" : "h-2 w-12 cursor-row-resize"}`} />
      <button type="button" aria-label="Aumentar esta tela" className="btn-3d-soft flex h-4 w-4 items-center justify-center" onClick={() => onValor(clamp(valor + 5))}><Plus size={10} /></button>
    </div>
  );
}

function Opcao({ ativo, onClick, children, testid }: { ativo: boolean; onClick: () => void; children: ReactNode; testid?: string }) {
  return <button type="button" data-testid={testid} aria-pressed={ativo} onClick={onClick} className={`px-2 py-1 text-left text-[11px] ${ativo ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{children}</button>;
}

export function VitrineGrade({ dados, escuro }: { dados: DadosVitrine; escuro: boolean }) {
  const [cfgs, setCfgs] = useState<ConfigPainel[]>(INICIAL);
  const [aberta, setAberta] = useState<{ i: number; aba: "conteudo" | "opcoes" | "projeto" } | null>(null);
  const [h, setH] = useState(50);
  const [v, setV] = useState(60);
  const refLinha = useRef<HTMLDivElement>(null);
  const refTudo = useRef<HTMLDivElement>(null);
  // Sem exame: painel 1 mostra o atlas de referência. Ao abrir o primeiro STL, painel 1 vira o exame e o atlas fica ao lado.
  const temStl = Boolean(dados.stl.superior || dados.stl.inferior);
  const jaAuto = useRef(false);
  useEffect(() => {
    if (!temStl || jaAuto.current) return;
    jaAuto.current = true;
    setCfgs((a) => a.map((c, k) => (k === 0 ? { ...c, conteudo: "real" } : k === 1 ? { ...c, ativo: true, conteudo: "atlas" } : c)));
  }, [temStl]);
  const muda = (i: number, p: Partial<ConfigPainel>) => setCfgs((a) => a.map((c, k) => (k === i ? { ...c, ...p } : c)));
  const alterna = (i: number) => {
    if (cfgs[i]!.ativo && cfgs.filter((c) => c.ativo).length === 1) return; // sempre fica ao menos um painel
    muda(i, { ativo: !cfgs[i]!.ativo });
    setAberta((a) => (a?.i === i ? null : a));
  };
  const ativos = cfgs.map((c, i) => ({ c, i })).filter((x) => x.c.ativo);
  const tela = (x: { c: ConfigPainel; i: number }, k: number) => <Tela key={x.i} numero={x.i + 1} cfg={x.c} dados={dados} escuro={escuro} primeira={k === 0} />;

  return (
    <div className="space-y-2" data-testid="vitrine">
      <div className="grid grid-cols-3 gap-2" data-testid="vitrine-andares">
        {cfgs.map((c, i) => (
          <div key={i} className="relative flex flex-col gap-1" data-testid={`vitrine-coluna-${i + 1}`}>
            <button type="button" data-testid={`vitrine-painel-${i + 1}`} aria-pressed={c.ativo} onClick={() => alterna(i)}
              className={`px-2 py-2 text-xs uppercase tracking-wide ${c.ativo ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>Painel {i + 1}</button>
            <div className="grid grid-cols-3 gap-1">
              {(["conteudo", "opcoes", "projeto"] as const).map((aba) => (
                <button key={aba} type="button" disabled={!c.ativo} data-testid={`vitrine-${aba}-${i + 1}`} aria-expanded={aberta?.i === i && aberta.aba === aba}
                  onClick={() => setAberta((a) => (a?.i === i && a.aba === aba ? null : { i, aba }))}
                  className={`px-1 py-1 text-[10px] font-bold uppercase disabled:opacity-40 ${aberta?.i === i && aberta.aba === aba ? "bvl-active btn-3d" : "btn-3d-soft"}`}>{aba === "conteudo" ? "Conteúdo" : aba === "opcoes" ? "Opções" : "Projeto"}</button>
              ))}
            </div>
            {aberta?.i === i && c.ativo && (
              <div className="panel-3d-sub absolute inset-x-0 top-full z-30 mt-1 flex flex-col gap-1 p-2 shadow-xl" data-testid={`vitrine-lingueta-${i + 1}`}>
                {aberta.aba === "conteudo" ? CONTEUDOS.map((o) => (
                  <Opcao key={o.id} testid={`vitrine-c${i + 1}-${o.id}`} ativo={c.conteudo === o.id} onClick={() => muda(i, { conteudo: o.id })}>{o.rotulo}{o.pendente ? " — indisponível" : ""}</Opcao>
                )) : aberta.aba === "projeto" ? (
                  <>
                    <strong className="text-[10px] uppercase">Ferramenta do projeto</strong>
                    <Opcao testid={`vitrine-p${i + 1}-nenhuma`} ativo={c.projeto === null} onClick={() => muda(i, { projeto: null })}>Nenhuma (só ver)</Opcao>
                    {FERRAMENTAS_PROJETO.map((f) => (
                      <Opcao key={f.id} testid={`vitrine-p${i + 1}-${f.id}`} ativo={c.projeto === f.id} onClick={() => muda(i, { projeto: f.id })}>{f.rotulo}{c.conteudo === "atlas" ? " — operante no atlas" : " — indisponível"}</Opcao>
                    ))}
                    <strong className="text-[10px] uppercase">Saídas</strong>
                    {SAIDAS_PROJETO.map((o) => (
                      <button key={o.id} type="button" disabled title={o.pendente} data-testid={`vitrine-saida-${i + 1}-${o.id}`}
                        className="btn-3d-soft px-2 py-1 text-left text-[11px] opacity-60">{o.rotulo} — indisponível</button>
                    ))}
                  </>
                ) : (
                  <>
                    <strong className="text-[10px] uppercase">Parte da arcada</strong>
                    <div className="flex flex-wrap gap-1">{PARTES.map((o) => <Opcao key={o.id} testid={`vitrine-o${i + 1}-${o.id}`} ativo={c.parte === o.id} onClick={() => muda(i, { parte: o.id })}>{o.rotulo}</Opcao>)}</div>
                    <strong className="text-[10px] uppercase">Implante</strong>
                    <div className="flex gap-1">
                      <Opcao testid={`vitrine-o${i + 1}-sem-implante`} ativo={c.implante === "sem"} onClick={() => muda(i, { implante: "sem" })}>Sem implante</Opcao>
                      <Opcao testid={`vitrine-o${i + 1}-com-implante`} ativo={c.implante === "com"} onClick={() => muda(i, { implante: "com" })}>Com implante{c.conteudo === "atlas" ? "" : " — indisponível"}</Opcao>
                    </div>
                    <strong className="text-[10px] uppercase">Lente</strong>
                    <div className="flex gap-1">
                      <Opcao ativo={c.lente === "sem"} onClick={() => muda(i, { lente: "sem" })}>Sem lente</Opcao>
                      <Opcao ativo={c.lente === "com"} onClick={() => muda(i, { lente: "com" })}>Com lente{c.conteudo === "atlas" ? "" : " — indisponível"}</Opcao>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {ativos.length === 1 && <div className="h-[52vh] min-h-[300px]" data-testid="vitrine-grade-1">{tela(ativos[0]!, 0)}</div>}
      {ativos.length === 2 && (
        <div ref={refTudo} className="flex h-[52vh] min-h-[300px]" data-testid="vitrine-grade-2">
          <div style={{ width: `${h}%` }} className="min-w-0" data-testid="vitrine-celula-1">{tela(ativos[0]!, 0)}</div>
          <Divisoria eixo="x" valor={h} onValor={setH} alvo={refTudo} />
          <div style={{ width: `${100 - h}%` }} className="min-w-0" data-testid="vitrine-celula-2">{tela(ativos[1]!, 1)}</div>
        </div>
      )}
      {ativos.length === 3 && (
        <div ref={refTudo} className="flex h-[62vh] min-h-[400px] flex-col" data-testid="vitrine-grade-3">
          <div ref={refLinha} style={{ height: `${v}%` }} className="flex min-h-0">
            <div style={{ width: `${h}%` }} className="min-w-0" data-testid="vitrine-celula-1">{tela(ativos[0]!, 0)}</div>
            <Divisoria eixo="x" valor={h} onValor={setH} alvo={refLinha} />
            <div style={{ width: `${100 - h}%` }} className="min-w-0" data-testid="vitrine-celula-2">{tela(ativos[1]!, 1)}</div>
          </div>
          <Divisoria eixo="y" valor={v} onValor={setV} alvo={refTudo} />
          <div style={{ height: `${100 - v}%` }} className="min-h-0" data-testid="vitrine-celula-3">{tela(ativos[2]!, 2)}</div>
        </div>
      )}
    </div>
  );
}
