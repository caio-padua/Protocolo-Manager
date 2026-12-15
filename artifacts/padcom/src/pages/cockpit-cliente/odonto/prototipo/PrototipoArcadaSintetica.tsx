// PROTÓTIPO DE INTERFACE — ETAPA 0 (somente em desenvolvimento, fixture sintética).
// 3 painéis x 3 linguetas (Conteúdo / Opções / Projeto). Clicar no dente adiciona o objeto com número FDI;
// arrastar a seleção a outro painel transfere a REFERÊNCIA (nunca a geometria); câmera, camadas e
// translucidez são estado local de cada painel. Nada é gravado, enviado ou lido de cliente.
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, DoubleSide } from "three";
import {
  FDI_POR_QUADRANTE, QUADRANTE_ROTULO, arcadaDoFdi, gerarArcadaSintetica, malhaDaArcada,
  type ArcadaSintetica, type ArcadaSinteticaCompleta,
} from "./arcadaSintetica";
import { estadoInicial, reduzir, type Acao, type CameraProto, type IndicePainel, type PainelProto } from "./estadoProto";
import { provarIdaEVoltaGlb, provarIdaEVoltaStl, serializarStlBinario, sha256Hex } from "./provasMalha";
import { arrowAngles, draggedAngles, wheelZoom } from "../viewer-navigation";

type Aba = "conteudo" | "opcoes" | "projeto";
const ABAS: ReadonlyArray<[Aba, string]> = [["conteudo", "Conteúdo"], ["opcoes", "Opções"], ["projeto", "Projeto"]];
const PAINEIS: readonly IndicePainel[] = [0, 1, 2];
const MIME = "application/x-paxmed-proto-fdi";
const DIST_BASE = 170;
const ALVO: readonly [number, number, number] = [0, 4, 0];
const ROTULO_VISTA = { frontal: "Frontal", lateral: "Lateral", oclusal: "Oclusal" } as const;

function Rig({ camera }: { camera: CameraProto }) {
  const { camera: cam, invalidate } = useThree((s) => ({ camera: s.camera, invalidate: s.invalidate }));
  useEffect(() => {
    const y = (camera.yaw * Math.PI) / 180; const p = (camera.pitch * Math.PI) / 180; const d = DIST_BASE / camera.zoom;
    cam.up.set(0, 0, 1);
    cam.position.set(ALVO[0] + d * Math.sin(y) * Math.cos(p), ALVO[1] - d * Math.cos(y) * Math.cos(p), ALVO[2] + d * Math.sin(p));
    cam.lookAt(ALVO[0], ALVO[1], ALVO[2]);
    cam.updateProjectionMatrix();
    invalidate();
  }, [camera.yaw, camera.pitch, camera.zoom, cam, invalidate]);
  return null;
}

interface Fonte { completa: ArcadaSinteticaCompleta; dentes: Map<number, BufferGeometry>; gengiva: Record<ArcadaSintetica, BufferGeometry> }
function criarGeometria(posicoes: Float32Array): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(posicoes, 3)); // MESMO vetor da fonte: nenhuma cópia
  g.computeVertexNormals();
  return g;
}
function criarFonte(): Fonte {
  const completa = gerarArcadaSintetica();
  return {
    completa,
    dentes: new Map(completa.dentes.map((d) => [d.fdi, criarGeometria(d.posicoes)])),
    gengiva: { superior: criarGeometria(completa.gengiva.superior), inferior: criarGeometria(completa.gengiva.inferior) },
  };
}

function Cena({ painel, fonte, dispatch, i }: { painel: PainelProto; fonte: Fonte; dispatch: (a: Acao) => void; i: IndicePainel }) {
  const arcadas = new Set<ArcadaSintetica>(painel.objetos.map(arcadaDoFdi));
  return (
    <>
      <Rig camera={painel.camera} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[60, -80, 120]} intensity={1.6} />
      <directionalLight position={[-80, 60, -40]} intensity={0.6} />
      {painel.camadas.dentes && painel.objetos.map((fdi) => {
        const sel = painel.selecionados.includes(fdi);
        return (
          <mesh key={fdi} geometry={fonte.dentes.get(fdi)} name={`FDI-${fdi}`}
            onClick={(e) => { e.stopPropagation(); if (e.delta > 4) return; dispatch({ tipo: "clicar", painel: i, fdi, multi: e.nativeEvent.ctrlKey || e.nativeEvent.shiftKey || e.nativeEvent.metaKey }); }}>
            <meshStandardMaterial color={sel ? "#d4a72c" : "#ece6d3"} emissive={sel ? "#5a4208" : "#000000"} roughness={0.55} />
          </mesh>
        );
      })}
      {painel.camadas.gengiva && (["superior", "inferior"] as const).filter((a) => arcadas.has(a)).map((a) => (
        <mesh key={a} geometry={fonte.gengiva[a]} raycast={() => null} name={`GENGIVA-${a}`}>
          <meshStandardMaterial color="#d98f98" transparent opacity={painel.gengivaOpacidade} depthWrite={false} side={DoubleSide} roughness={0.8} />
        </mesh>
      ))}
    </>
  );
}

function VisorPainel({ painel, fonte, dispatch, i }: { painel: PainelProto; fonte: Fonte; dispatch: (a: Acao) => void; i: IndicePainel }) {
  const caixa = useRef<HTMLDivElement>(null);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const inicio = useRef<{ x: number; y: number; capturado: boolean } | null>(null);
  const cameraRef = useRef(painel.camera);
  cameraRef.current = painel.camera;

  useEffect(() => {
    const el = caixa.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const c = cameraRef.current; dispatch({ tipo: "camera", painel: i, camera: { ...c, zoom: wheelZoom(c.zoom, e.deltaY, e.deltaMode) } }); };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [dispatch, i]);

  return (
    <div className="concave-3d p-[3px]">
    <div ref={caixa} tabIndex={0} role="group" aria-label={`Visor do painel ${i + 1}`} data-testid={`proto-canvas-${i}`}
      className="relative h-56 touch-none select-none overflow-hidden bg-[#f6f1e4] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-[#0e1a33]"
      onPointerDown={(e) => { ultimo.current = { x: e.clientX, y: e.clientY }; inicio.current = { x: e.clientX, y: e.clientY, capturado: false }; }}
      onPointerMove={(e) => {
        if (!ultimo.current || !(e.buttons & 1)) return;
        // Só captura o ponteiro depois de um arrasto de verdade: capturar já no clique impediria o clique na malha 3D.
        if (inicio.current && !inicio.current.capturado && Math.hypot(e.clientX - inicio.current.x, e.clientY - inicio.current.y) > 3) {
          inicio.current.capturado = true; e.currentTarget.setPointerCapture(e.pointerId);
        }
        const dx = e.clientX - ultimo.current.x; const dy = e.clientY - ultimo.current.y; ultimo.current = { x: e.clientX, y: e.clientY };
        const c = cameraRef.current; const a = draggedAngles({ yaw: c.yaw, pitch: c.pitch }, -dx, dy);
        dispatch({ tipo: "camera", painel: i, camera: { ...c, ...a } });
      }}
      onPointerUp={() => { ultimo.current = null; inicio.current = null; }}
      onKeyDown={(e) => {
        if (!e.key.startsWith("Arrow")) return; e.preventDefault();
        const c = cameraRef.current; dispatch({ tipo: "camera", painel: i, camera: { ...c, ...arrowAngles({ yaw: c.yaw, pitch: c.pitch }, e.key) } });
      }}>
      <Canvas frameloop="demand" gl={{ alpha: true, preserveDrawingBuffer: true }} camera={{ fov: 30, near: 1, far: 1000, up: [0, 0, 1], position: [0, -DIST_BASE, 0] }}>
        <Cena painel={painel} fonte={fonte} dispatch={dispatch} i={i} />
      </Canvas>
      {painel.objetos.length === 0 && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          Painel vazio. Na lingueta Conteúdo, clique num dente.
        </p>
      )}
    </div>
    </div>
  );
}

const Tecla = ({ ativo, onClick, children, testid, desabilitado, titulo }: { ativo?: boolean; onClick: () => void; children: React.ReactNode; testid?: string; desabilitado?: boolean; titulo?: string }) => (
  <button type="button" data-testid={testid} aria-pressed={ativo} disabled={desabilitado} title={titulo} onClick={onClick}
    className={`px-2 py-1 text-[10px] font-bold uppercase tracking-wide disabled:opacity-40 ${ativo ? "bvl-active btn-3d" : "btn-3d-soft"}`}>{children}</button>
);

function AbaConteudo({ i, painel, dispatch }: { i: IndicePainel; painel: PainelProto; dispatch: (a: Acao) => void }) {
  const quad = (q: 1 | 2 | 3 | 4) => (
    <div key={q} className="min-w-0">
      <p className="mb-1 truncate text-[9px] font-bold uppercase text-muted-foreground">{QUADRANTE_ROTULO[q]}</p>
      <div className="grid grid-cols-8 gap-[3px]">
        {FDI_POR_QUADRANTE[q].map((fdi) => {
          const tem = painel.objetos.includes(fdi); const sel = painel.selecionados.includes(fdi);
          return (
            <button key={fdi} type="button" data-testid={`proto-dente-${i}-${fdi}`} aria-pressed={sel} title={`Dente ${fdi}`}
              onClick={(e) => dispatch({ tipo: "adicionar", painel: i, fdi, multi: e.ctrlKey || e.shiftKey || e.metaKey })}
              className={`h-7 px-0 text-[10px] font-bold ${sel ? "bvl-active btn-3d" : tem ? "btn-3d" : "btn-3d-soft"}`}>{fdi}</button>
          );
        })}
      </div>
    </div>
  );
  const arrasta = (e: React.DragEvent, fdi: number) => {
    const fdis = painel.selecionados.includes(fdi) ? painel.selecionados : [fdi];
    e.dataTransfer.setData(MIME, JSON.stringify({ origem: i, fdis }));
    e.dataTransfer.effectAllowed = "copyMove";
  };
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-x-3 gap-y-2 lg:grid-cols-2">{quad(1)}{quad(2)}{quad(4)}{quad(3)}</div>
      <p className="text-[9px] text-muted-foreground">Clique = adiciona. Ctrl ou Shift = soma à seleção.</p>
      <div className="concave-3d min-h-[3.25rem] p-1.5" data-testid={`proto-bandeja-${i}`}>
        {painel.objetos.length === 0 ? <span className="text-[10px] text-muted-foreground">Nenhum objeto neste painel.</span> : (
          <div className="flex flex-wrap gap-1">
            {painel.objetos.map((fdi) => {
              const sel = painel.selecionados.includes(fdi);
              return (
                <span key={fdi} draggable data-testid={`proto-chip-${i}-${fdi}`} aria-pressed={sel} onDragStart={(e) => arrasta(e, fdi)}
                  onClick={(e) => dispatch({ tipo: "clicar", painel: i, fdi, multi: e.ctrlKey || e.shiftKey || e.metaKey })}
                  className={`cursor-grab select-none px-1.5 py-0.5 text-[10px] font-bold ${sel ? "bvl-active btn-3d" : "btn-3d-soft"}`}>{fdi}</span>
              );
            })}
          </div>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1">
        <Tecla testid={`proto-sel-todos-${i}`} onClick={() => dispatch({ tipo: "selecionarTodos", painel: i })}>Selec. tudo</Tecla>
        <Tecla testid={`proto-sel-limpar-${i}`} onClick={() => dispatch({ tipo: "limparSelecao", painel: i })}>Limpar</Tecla>
        <Tecla testid={`proto-tirar-${i}`} titulo="Tira só a referência do painel; nada é apagado" onClick={() => dispatch({ tipo: "remover", painel: i, fdis: painel.selecionados })}>Tirar</Tecla>
      </div>
      {(["mover", "copiar"] as const).map((modo) => (
        <div key={modo} className="grid grid-cols-3 gap-1">
          {PAINEIS.map((d) => (
            <Tecla key={d} testid={`proto-${modo}-${i}-${d}`} desabilitado={d === i || painel.selecionados.length === 0}
              onClick={() => dispatch({ tipo: "transferir", origem: i, destino: d, fdis: painel.selecionados, modo })}>
              {modo === "mover" ? "Mover" : "Copiar"} P{d + 1}
            </Tecla>
          ))}
        </div>
      ))}
    </div>
  );
}

function AbaOpcoes({ i, painel, dispatch }: { i: IndicePainel; painel: PainelProto; dispatch: (a: Acao) => void }) {
  const cam = painel.camera; const c = (camera: CameraProto) => dispatch({ tipo: "camera", painel: i, camera });
  const ang = { yaw: cam.yaw, pitch: cam.pitch };
  return (
    <div className="space-y-2 text-[10px]">
      <div>
        <p className="mb-1 font-bold uppercase text-muted-foreground">Vistas</p>
        <div className="grid grid-cols-3 gap-1">
          {(["frontal", "lateral", "oclusal"] as const).map((v) => (
            <Tecla key={v} testid={`proto-vista-${i}-${v}`} ativo={painel.vista === v} onClick={() => dispatch({ tipo: "vista", painel: i, vista: v })}>{ROTULO_VISTA[v]}</Tecla>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1 font-bold uppercase text-muted-foreground">Rotação e zoom</p>
        <div className="grid grid-cols-6 gap-1">
          <Tecla testid={`proto-rot-esq-${i}`} titulo="Girar à esquerda" onClick={() => c({ ...cam, ...arrowAngles(ang, "ArrowLeft") })}>◀</Tecla>
          <Tecla testid={`proto-rot-dir-${i}`} titulo="Girar à direita" onClick={() => c({ ...cam, ...arrowAngles(ang, "ArrowRight") })}>▶</Tecla>
          <Tecla testid={`proto-rot-cima-${i}`} titulo="Girar para cima" onClick={() => c({ ...cam, ...arrowAngles(ang, "ArrowUp") })}>▲</Tecla>
          <Tecla testid={`proto-rot-baixo-${i}`} titulo="Girar para baixo" onClick={() => c({ ...cam, ...arrowAngles(ang, "ArrowDown") })}>▼</Tecla>
          <Tecla testid={`proto-zoom-menos-${i}`} titulo="Afastar" onClick={() => c({ ...cam, zoom: cam.zoom / 1.25 })}>−</Tecla>
          <Tecla testid={`proto-zoom-mais-${i}`} titulo="Aproximar" onClick={() => c({ ...cam, zoom: cam.zoom * 1.25 })}>+</Tecla>
        </div>
      </div>
      <Tecla testid={`proto-sincronizar-${i}`} ativo={painel.sincronizar} onClick={() => dispatch({ tipo: "sincronizar", painel: i, ligado: !painel.sincronizar })}>
        Sincronizar câmera: {painel.sincronizar ? "ligada" : "desligada"}
      </Tecla>
      <label className="block">
        <span className="font-bold uppercase text-muted-foreground">Translucidez da gengiva (opacidade {Math.round(painel.gengivaOpacidade * 100)}%)</span>
        <input type="range" min={0} max={100} value={Math.round(painel.gengivaOpacidade * 100)} data-testid={`proto-gengiva-${i}`}
          onChange={(e) => dispatch({ tipo: "gengivaOpacidade", painel: i, valor: Number(e.target.value) / 100 })} className="mt-1 w-full" />
      </label>
      <div>
        <p className="mb-1 font-bold uppercase text-muted-foreground">Camadas</p>
        <div className="grid grid-cols-2 gap-1">
          {(["dentes", "gengiva"] as const).map((k) => (
            <Tecla key={k} testid={`proto-camada-${i}-${k}`} ativo={painel.camadas[k]} onClick={() => dispatch({ tipo: "camada", painel: i, camada: k, ligada: !painel.camadas[k] })}>
              {k === "dentes" ? "Dentes" : "Gengiva"}
            </Tecla>
          ))}
        </div>
      </div>
    </div>
  );
}

function PainelProtoUI({ i, painel, fonte, dispatch }: { i: IndicePainel; painel: PainelProto; fonte: Fonte; dispatch: (a: Acao) => void }) {
  const [aba, setAba] = useState<Aba>("conteudo");
  const [sobre, setSobre] = useState(false);
  const c = painel.camera;
  return (
    <section className={`panel-3d-sub min-w-0 space-y-2 p-2 ${sobre ? "ring-2 ring-primary" : ""}`} data-testid={`proto-painel-${i}`} aria-label={`Painel ${i + 1}`}
      data-objetos={painel.objetos.join(",")} data-selecionados={painel.selecionados.join(",")} data-vista={painel.vista}
      data-yaw={c.yaw.toFixed(1)} data-pitch={c.pitch.toFixed(1)} data-zoom={c.zoom.toFixed(2)}
      data-gengiva={painel.gengivaOpacidade.toFixed(2)} data-camada-dentes={String(painel.camadas.dentes)} data-camada-gengiva={String(painel.camadas.gengiva)}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = e.altKey ? "copy" : "move"; setSobre(true); } }}
      onDragLeave={() => setSobre(false)}
      onDrop={(e) => {
        setSobre(false);
        const bruto = e.dataTransfer.getData(MIME); if (!bruto) return; e.preventDefault();
        try {
          const { origem, fdis } = JSON.parse(bruto) as { origem: IndicePainel; fdis: number[] };
          dispatch({ tipo: "transferir", origem, destino: i, fdis, modo: e.altKey ? "copiar" : "mover" });
        } catch { /* arrasto de outra origem: ignorado */ }
      }}>
      <h4 className="text-[11px] font-black uppercase tracking-wide">Painel {i + 1}</h4>
      <VisorPainel painel={painel} fonte={fonte} dispatch={dispatch} i={i} />
      <div role="tablist" className="grid grid-cols-3 gap-1">
        {ABAS.map(([k, r]) => (
          <button key={k} type="button" role="tab" aria-selected={aba === k} data-testid={`proto-aba-${i}-${k}`} onClick={() => setAba(k)}
            className={`px-1 py-1 text-[10px] font-bold uppercase ${aba === k ? "bvl-active btn-3d" : "btn-3d-soft"}`}>{r}</button>
        ))}
      </div>
      <div role="tabpanel" className="h-[21rem] overflow-y-auto pr-0.5" data-testid={`proto-aba-corpo-${i}`}>
        {aba === "conteudo" && <AbaConteudo i={i} painel={painel} dispatch={dispatch} />}
        {aba === "opcoes" && <AbaOpcoes i={i} painel={painel} dispatch={dispatch} />}
        {aba === "projeto" && (
          <div className="concave-3d p-3 text-[11px]" data-testid={`proto-projeto-${i}`}>
            <p className="font-black uppercase">Indisponível nesta etapa</p>
            <p className="mt-1 text-muted-foreground">O Estúdio de Projeto (lente, implante, laboratório) ainda não existe. Esta lingueta fica reservada no lugar definitivo e não mostra número nem resultado.</p>
          </div>
        )}
      </div>
    </section>
  );
}

export function PrototipoArcadaSintetica() {
  const fonte = useMemo(criarFonte, []);
  const [estado, dispatchBruto] = useReducer(reduzir, undefined, estadoInicial);
  const dispatch = useMemo(() => dispatchBruto as (a: Acao) => void, []);
  const [hashAbertura, setHashAbertura] = useState<Record<ArcadaSintetica, string> | null>(null);
  const [conferencia, setConferencia] = useState<string>("");
  const [prova, setProva] = useState<string>("");

  const hashesAgora = async () => ({
    superior: await sha256Hex(serializarStlBinario(malhaDaArcada(fonte.completa, "superior"))),
    inferior: await sha256Hex(serializarStlBinario(malhaDaArcada(fonte.completa, "inferior"))),
  });
  useEffect(() => { let vivo = true; void hashesAgora().then((h) => { if (vivo) setHashAbertura(h); }); return () => { vivo = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function conferir() {
    if (!hashAbertura) return;
    const h = await hashesAgora();
    const igual = h.superior === hashAbertura.superior && h.inferior === hashAbertura.inferior;
    setConferencia(igual ? "IGUAL: a geometria fonte não mudou desde a abertura." : "DIFERENTE: a geometria fonte mudou. Falha.");
  }
  async function provar() {
    setProva("Executando...");
    try {
      const partes: string[] = [];
      for (const a of ["superior", "inferior"] as const) {
        const r = await provarIdaEVoltaStl(malhaDaArcada(fonte.completa, a));
        partes.push(`STL ${a}: ${r.triangulos} triângulos, distância máxima ${r.distanciaMaxima} mm, hash ${r.hashOriginal === r.hashReexportado ? "idêntico" : "DIFERENTE"}`);
      }
      const g = await provarIdaEVoltaGlb(fonte.completa.dentes.map((d) => ({ nome: `FDI-${d.fdi}`, posicoes: d.posicoes })));
      partes.push(`GLB: ${g.objetosEncontrados} de ${g.objetosEsperados} objetos, nomes ${g.nomesPreservados ? "preservados" : "PERDIDOS"}, distância máxima ${g.distanciaMaxima} mm`);
      setProva(partes.join(" | "));
    } catch (e) { setProva(`Falhou: ${(e as Error).message}`); }
  }

  return (
    <section className="panel-3d-sub space-y-3 p-3" data-testid="proto-raiz" aria-label="Protótipo de interface da arcada (somente desenvolvimento)">
      <div className="concave-3d p-2 text-[11px] font-black uppercase tracking-wide" role="note" data-testid="proto-faixa">
        Fixture sintético. Não é arcada de cliente. Nenhum dado clínico, nada gravado, nada enviado.
      </div>
      <div className="grid min-w-0 gap-3 lg:grid-cols-3">
        {PAINEIS.map((i) => <PainelProtoUI key={i} i={i} painel={estado.paineis[i]} fonte={fonte} dispatch={dispatch} />)}
      </div>
      <div className="concave-3d space-y-1 p-2 text-[10px]" data-testid="proto-evidencia">
        <p className="font-black uppercase">Prova de que a geometria fonte não muda</p>
        <p className="break-all font-mono" data-testid="proto-hash-superior">SHA-256 superior (na abertura): {hashAbertura?.superior ?? "calculando..."}</p>
        <p className="break-all font-mono" data-testid="proto-hash-inferior">SHA-256 inferior (na abertura): {hashAbertura?.inferior ?? "calculando..."}</p>
        <div className="flex flex-wrap gap-1">
          <Tecla testid="proto-conferir" onClick={() => void conferir()}>Conferir hash agora</Tecla>
          <Tecla testid="proto-provar" onClick={() => void provar()}>Provar ida e volta (STL e GLB)</Tecla>
        </div>
        <p data-testid="proto-conferencia" role="status">{conferencia}</p>
        <p data-testid="proto-prova" role="status">{prova}</p>
      </div>
    </section>
  );
}
