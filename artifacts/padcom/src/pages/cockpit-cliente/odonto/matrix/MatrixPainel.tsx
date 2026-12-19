import { createPortal } from "react-dom";
import { Component, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { type BufferGeometry, DoubleSide, Matrix4, MeshPhysicalMaterial, PMREMGenerator, Quaternion, Vector3, type Group, type Texture } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useThree } from "@react-three/fiber";
import { Wand2 } from "lucide-react";
import type { Draft } from "@/motor-dresteves/components/odontogram/piece-state";
import { meshGeometry } from "@/motor-dresteves/lib/scan-restorations";
import { montarJawScan } from "../coroa/scanParaLente";
import { EstudioMatrix, type AbaEstudio } from "./EstudioMatrix";
import type { VistaImplante } from "./AbaImplante";
import { Implant3D } from "@/motor-dresteves/components/odontogram/Implant3D";
import { implantSide, PLATFORM_BELOW_CEJ_MM } from "@/motor-dresteves/lib/implant-placement";
import type { PlacedImplant } from "@/motor-dresteves/lib/implants";
import { assentoDoImplante, giroDoAssento, saidaDoEixoMm } from "./implanteLogica";
import { RASCUNHO_VAZIO, arcadaDoDente, chaveRascunho, dentesSemCorpo, ligarAtlasDoServidor, useLente, useProposta } from "./estudioLogica";
import { ProcessingContext, useActivityStore } from "@/motor-dresteves/components/odontogram/processing-activity";
import { useArchCompilation } from "@/motor-dresteves/components/odontogram/use-arch-compilation";
import { defaultSimulation } from "@/motor-dresteves/lib/scan-simulation";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";
import type { ScanPart } from "@/motor-dresteves/lib/arch-compiler";
import { desenharFaixa, iniciarSom } from "./varredura";
import { useControleMatrix, type ControleMatrix } from "./MatrixControle";
import { PalcoBase, type PalcoBaseProps } from "../looper/PalcoBase";

type Props = { superior?: BufferGeometry; inferior?: BufferGeometry; palco:PalcoBaseProps };
const botao="btn-3d-soft px-2 py-1 text-xs";
const reduzMovimento=()=>typeof matchMedia!=="undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
class Limite extends Component<{children:ReactNode; sair:()=>void}> {
  state={ erro:false };
  static getDerivedStateFromError(){ return {erro:true}; }
  render(){return this.state.erro ? <div role="alert" data-testid="matrix-erro">Não foi possível segmentar este STL. <button type="button" className={botao} onClick={this.props.sair}>Voltar ao original</button></div> : this.props.children;}
}

function Parte({parte, selecionar, ativo, opacidade=1}:{parte:ScanPart; selecionar:(fdi:number)=>void; ativo:boolean; opacidade?:number}) {
  const f=parte.label;
  return <mesh onClick={e=>{if(f>1 && e.delta<4){e.stopPropagation();selecionar(f);}}}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[parte.positions,3]}/>
      <bufferAttribute attach="attributes-normal" args={[parte.normals,3]}/>
    </bufferGeometry>
    <meshStandardMaterial side={DoubleSide} color={f===GINGIVA?defaultSimulation.gumColor:f===0?"#e69b31":ativo?"#69cfc3":defaultSimulation.toothColor} roughness={0.5} transparent={opacidade<1} opacity={opacidade} depthWrite={opacidade>=1}/>
  </mesh>;
}

function Peca({geometria,cor,teste}:{geometria:BufferGeometry;cor:string;teste:string}){
  return <mesh geometry={geometria} name={teste}><meshPhysicalMaterial side={DoubleSide} color={cor} clearcoat={0.8} roughness={0.22} transparent opacity={0.92}/></mesh>;
}

// O titânio (metalness 0,95) fica preto sem reflexo; o palco não tem mapa de ambiente. Só o implante recebe uma sala neutra.
function ImplanteNaCena({fdi,imp,matriz,coroa,guia}:{fdi:number;imp:PlacedImplant;matriz:Matrix4;coroa:BufferGeometry|null;guia:boolean}){
  const {gl,invalidate}=useThree();
  const grupo=useRef<Group>(null);
  const [env,mudarEnv]=useState<Texture|null>(null);
  useEffect(()=>{const pm=new PMREMGenerator(gl);const t=pm.fromScene(new RoomEnvironment(),0.04).texture;mudarEnv(t);return ()=>{t.dispose();pm.dispose();};},[gl]);
  const assento=useMemo(()=>assentoDoImplante(fdi,imp),[fdi,imp]);
  const giro=useMemo(()=>giroDoAssento(assento),[assento]);
  const pose=useMemo(()=>{const p=new Vector3(),q=new Quaternion(),e=new Vector3();matriz.decompose(p,q,e);return {p,q,e};},[matriz]);
  const dist=useMemo(()=>imp.crown?saidaDoEixoMm(coroa,assento):null,[imp.crown,coroa,assento]);
  const emergencia=imp.crown?{heightMm:PLATFORM_BELOW_CEJ_MM,radiusMm:assento.emergenceRadiusMm,radiiMm:assento.emergenceRadiiMm}:null;
  useEffect(()=>{grupo.current?.traverse(o=>{const m=(o as {material?:unknown}).material;if(m instanceof MeshPhysicalMaterial&&m.envMap!==env){m.envMap=env;m.needsUpdate=true;}});invalidate();});
  return <group ref={grupo} name={`implante-cena-${String(fdi)}`} position={pose.p} quaternion={pose.q} scale={pose.e}>
    <group position={assento.platform} quaternion={giro}>
      <Implant3D tooth={fdi} side={implantSide(fdi)} implant={imp} emergence={emergencia} {...(guia&&dist!==null?{guideHeightMm:dist}:{})}/>
    </group>
  </group>;
}

function Faixa({valor, faces, rotulo}:{valor:number;faces:number;rotulo?:string}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const dest=ref.current, pai=dest?.parentElement;
    if(!dest || !pai)return;
    const reduz=reduzMovimento();
    const pintar=()=>{
      const fonte=pai.querySelector<HTMLCanvasElement>("canvas:not([data-faixa])");
      if(!fonte)return;
      if(dest.width!==pai.clientWidth || dest.height!==pai.clientHeight){dest.width=pai.clientWidth;dest.height=pai.clientHeight;}
      desenharFaixa(dest,fonte,valor,faces,reduz?0:Math.floor(performance.now()/100),rotulo);
    };
    pintar();const id=window.setInterval(pintar,120);
    return ()=>window.clearInterval(id);
  },[valor,faces,rotulo]);
  return <canvas data-faixa="" data-testid="matrix-faixa" ref={ref} role="progressbar" aria-label="Varredura do STL" aria-valuenow={Math.floor(valor)} className="absolute inset-0 z-30 h-full w-full pointer-events-none"/>;
}

function Estudo({superior,inferior,palco,controle,atividade}:{controle:ControleMatrix;atividade:ReturnType<typeof useActivityStore>} & Props){
  const progresso=useSyncExternalStore(atividade.subscribe,atividade.read,atividade.read);
  const sup=useArchCompilation(superior??null,"upper",defaultSimulation.gumLine);
  const inf=useArchCompilation(inferior??null,"lower",defaultSimulation.gumLine);
  const pronto=(!superior||sup!==null)&&(!inferior||inf!==null);
  const [selecionado,selecionar]=useState(0);
  const [gengiva,mostrarGengiva]=useState(true);
  const [isolado,isolar]=useState(false);
  const [replay,rever]=useState<number|null>(null);
  const [som,alternar]=useState(false);
  const parar=useRef<null|(()=>void)>(null);
  const {informarFase,exibindo,reverToken,descartar,mostrarSeparacao}=controle;
  useEffect(()=>{informarFase(pronto?"pronto":"executando");},[pronto,informarFase]);
  const emReplay=replay!==null;
  const animando=exibindo&&(!pronto||emReplay);
  useEffect(()=>{if(!animando){parar.current?.();parar.current=null;alternar(false);}},[animando]);
  useEffect(()=>()=>{parar.current?.();},[]);
  // Pedido de rever: só anima (reduzir movimento = sem animação). Nunca recompila.
  const ultimoToken=useRef(0);
  useEffect(()=>{
    if(reverToken===ultimoToken.current)return;
    ultimoToken.current=reverToken;
    if(reverToken>0&&pronto&&!reduzMovimento())rever(0);
  },[reverToken,pronto]);
  useEffect(()=>{
    if(!emReplay)return;
    const inicio=performance.now();
    const id=window.setInterval(()=>{const p=(performance.now()-inicio)/45;rever(p>=100?null:p);},45);
    return ()=>window.clearInterval(id);
  },[emReplay]);
  const [estudioAberto,abrirEstudio]=useState(false);
  const [aba,mudarAba]=useState<AbaEstudio>("lente");
  const [espessura,mudarEspessura]=useState(0.4);
  const [rascunhos,mudarRascunhos]=useState<Record<string,Draft>>({});
  const [soLente,verSoLente]=useState(false);
  const [implantes,mudarImplantes]=useState<Record<number,PlacedImplant>>({});
  const [vistaImp,mudarVistaImp]=useState<VistaImplante>({transparente:false,vazada:false});
  const trocarImplante=(fdi:number,i:PlacedImplant|null)=>mudarImplantes(r=>{const {[fdi]:_antigo,...resto}=r;return i===null?resto:{...resto,[fdi]:i};});
  const [propostaFdi,escolherProposta]=useState(0);
  // O estúdio fica numa doca DENTRO da janela (Radix bloqueia clique e foco fora dela), no lado OPOSTO ao palco, para não cobrir o dente.
  const marca=useRef<HTMLSpanElement>(null);
  const [doca,mudarDoca]=useState<{lado:"left"|"right";janela:HTMLElement|null}>({lado:"right",janela:null});
  useEffect(()=>{
    if(!estudioAberto)return;
    const medir=()=>{const palco=marca.current?.parentElement;if(!palco)return;
      const janela=palco.closest<HTMLElement>('[role="dialog"]')??document.body;
      const p=palco.getBoundingClientRect(),j=janela.getBoundingClientRect();
      mudarDoca({lado:p.left+p.width/2<j.left+j.width/2?"right":"left",janela});};
    medir();window.addEventListener("resize",medir);return()=>window.removeEventListener("resize",medir);
  },[estudioAberto]);
  useEffect(()=>{ligarAtlasDoServidor();},[]);
  const scanSup=useMemo(()=>sup&&superior?montarJawScan(sup,superior,"upper"):null,[sup,superior]);
  const scanInf=useMemo(()=>inf&&inferior?montarJawScan(inf,inferior,"lower"):null,[inf,inferior]);
  const scanDe=(fdi:number)=>fdi<=0?null:arcadaDoDente(fdi)==="upper"?scanSup:scanInf;
  const chave=chaveRascunho(selecionado,espessura);
  const rascunho=rascunhos[chave]??RASCUNHO_VAZIO;
  const estadoLente=useLente(scanDe(selecionado),selecionado,espessura,rascunho.design,estudioAberto&&pronto&&aba!=="ausente"&&aba!=="implante");
  const prop=useProposta(scanDe(propostaFdi),propostaFdi,estudioAberto&&pronto&&aba==="ausente");
  const propImp=useProposta(scanDe(selecionado),selecionado,estudioAberto&&pronto&&aba==="implante");
  const impAtual=estudioAberto&&aba==="implante"?implantes[selecionado]:undefined;
  const ausentes=[scanSup,scanInf].flatMap(sc=>sc?dentesSemCorpo(sc):[]);
  const geoLente=useMemo(()=>{const l=estadoLente.lente;if(!l||l.warning!==null)return null;const g=meshGeometry(l.mesh);g.applyMatrix4(l.toArch);return g;},[estadoLente.lente]);
  const geoProposta=useMemo(()=>{if(!prop.proposta||!prop.matriz)return null;const g=prop.proposta.geometry.clone();g.applyMatrix4(prop.matriz);return g;},[prop.proposta,prop.matriz]);
  useEffect(()=>()=>{geoLente?.dispose();},[geoLente]);
  useEffect(()=>()=>{geoProposta?.dispose();},[geoProposta]);
  const esconde=(soLente&&geoLente!==null)||(impAtual!==undefined&&!impAtual.crown&&propImp.fase==="pronta")?selecionado:-1;
  const opacidadeDe=(label:number)=>impAtual&&vistaImp.transparente&&label===GINGIVA?0.28:impAtual&&impAtual.crown&&vistaImp.vazada&&label===selecionado?0.24:1;
  const resultados=[sup,inf].filter(a=>a!==null);
  const partes=resultados.flatMap(a=>a.parts);
  const dentes=partes.filter(p=>p.label>1).map(p=>p.label).sort((a,b)=>a-b);
  const desconhecidos=partes.reduce((s,p)=>s+(p.label===0?p.faces.length:0),0);
  const descartados=resultados.reduce((s,a)=>s+a.discarded,0);
  const faces=[superior,inferior].reduce((s,g)=>s+(g?.getAttribute("position").count??0)/3,0);
  const revisar=resultados.some(a=>!a.seg.audit.approved)||!dentes.length;
  const vista=<group>{resultados.map((a,j)=><group key={j}>
    {a.parts.map(p=> p.label!==esconde&&(isolado?p.label===selecionado:gengiva||p.label!==GINGIVA)
      ? <Parte key={p.label} parte={p} ativo={p.label===selecionado} selecionar={selecionar} opacidade={opacidadeDe(p.label)}/> : null)}
  </group>)}
    {estudioAberto&&geoLente&&<Peca geometria={geoLente} cor="#f4efe6" teste="matrix-lente"/>}
    {impAtual&&propImp.fase==="pronta"&&propImp.matriz&&<ImplanteNaCena fdi={selecionado} imp={impAtual} matriz={propImp.matriz} coroa={propImp.proposta?.geometry??null} guia={vistaImp.vazada}/>}
    {estudioAberto&&geoProposta&&<Peca geometria={geoProposta} cor="#cfe9e4" teste="matrix-proposta"/>}
  </group>;
  const mostraSeparacao=exibindo&&pronto&&!emReplay;
  return <>
    <span ref={marca} className="hidden" aria-hidden="true"/>
    <PalcoBase {...palco} refitKey={`${palco.refitKey??""}|${isolado?selecionado:0}|${impAtual?[impAtual.type,String(impAtual.crown),propImp.fase].join("/"):""}`} dentroBounds={mostraSeparacao?vista:palco.dentroBounds}/>
    {animando && <Faixa valor={emReplay?(replay??0):(progresso?.percent??0)} faces={faces} rotulo={emReplay?"REPLAY":undefined}/>}
    {(exibindo||!pronto) && <div className="absolute bottom-1 left-1 right-1 z-40 flex max-h-[85%] flex-col items-stretch gap-1">
    {estudioAberto&&pronto&&exibindo&&!animando&&doca.janela&&createPortal(
      <div data-testid="estudio-doca" className={`${doca.janela===document.body?"fixed":"absolute"} bottom-2 z-[300] max-h-[50%] overflow-auto max-sm:inset-x-2 sm:w-[26rem] ${doca.lado==="right"?"sm:right-2":"sm:left-2"}`}>
        <div className="mb-0.5 flex justify-end"><button type="button" data-testid="estudio-fechar" className="btn-3d-soft px-2 py-0.5 text-[11px]" onClick={()=>abrirEstudio(false)}>Fechar estúdio</button></div>
        <EstudioMatrix fdi={selecionado} scan={scanDe(selecionado)} espessura={espessura} onEspessura={mudarEspessura}
          draft={rascunho} onDraft={d=>mudarRascunhos(r=>({...r,[chave]:d}))} estado={estadoLente} aba={aba} onAba={mudarAba} soLente={soLente} onSoLente={verSoLente}
          ausentes={ausentes} propostaFdi={propostaFdi} onProposta={escolherProposta} prop={prop}
          implantes={implantes} onImplante={trocarImplante} vistaImp={vistaImp} onVistaImp={mudarVistaImp} propImp={propImp}/>
      </div>,doca.janela)}
    <div className="flex w-full max-h-[40%] flex-wrap items-center justify-center gap-1 overflow-auto rounded-md bg-slate-950/90 p-1 text-xs text-white" data-testid="matrix-barra">
      {animando ? <>
        <span data-testid="matrix-estado">{emReplay?"Reprodução local (sem novo cálculo, sem cobrança)":"Separando superfícies (trabalho real do motor)"} · {faces} faces</span>
        {typeof AudioContext!=="undefined" && <button type="button" data-testid="matrix-som" aria-pressed={som} onClick={()=>{
          if(som){parar.current?.();parar.current=null;}else{parar.current=iniciarSom();}alternar(!som);
        }}>{som?"Silenciar":"Ativar som (desligado por padrão)"}</button>}
        <button type="button" data-testid="matrix-cancelar" onClick={()=>emReplay?rever(null):descartar()}>{emReplay?"Encerrar":"Cancelar"}</button>
      </> : <>
        <span role="status" data-testid="matrix-estado">Estudo · {dentes.length} dentes estimados (separação automática, pode divergir da anatomia real) · {desconhecidos} faces em âmbar (sem classe) · {descartados} descartadas{revisar?" · Rever divisão":""}</span>
        <select aria-label="Dente estimado" data-testid="matrix-dente" className="bg-slate-900 p-1" value={selecionado} onChange={e=>{selecionar(Number(e.target.value));isolar(false);}}>
          <option value={0}>Arcada</option>{dentes.map(id=><option key={id} value={id}>FDI {id} (estimado)</option>)}
        </select>
        {selecionado>0 && <button type="button" data-testid="matrix-isolar" className={botao} onClick={()=>isolar(!isolado)}>{isolado?"Ver arcada":"Isolar "+selecionado}</button>}
        {!isolado && <button type="button" data-testid="matrix-gengiva" className={botao} onClick={()=>mostrarGengiva(!gengiva)}>{gengiva?"Ocultar gengiva":"Mostrar gengiva"}</button>}
        <button type="button" data-testid="matrix-estudio" aria-pressed={estudioAberto} className={botao} onClick={()=>abrirEstudio(!estudioAberto)}><Wand2 size={12} className="mr-1 inline"/>{estudioAberto?"Fechar estúdio":"Estúdio do dente"}</button>
        <button type="button" data-testid="matrix-original" className={botao} onClick={()=>mostrarSeparacao(false)}>Ver original</button>
      </>}
    </div></div>}
  </>;
}

// A chave (no chamador) remonta toda a sessão em cada troca de geometria. Nenhuma cobrança, envio ou gravação.
export function MatrixPainel(props:Props){
  const controle=useControleMatrix();
  const atividade=useActivityStore();
  if(!controle||!controle.ligado)return <PalcoBase {...props.palco}/>;
  return <Limite sair={controle.descartar}><ProcessingContext.Provider value={atividade}>
    <Estudo {...props} controle={controle} atividade={atividade}/>
  </ProcessingContext.Provider></Limite>;
}
