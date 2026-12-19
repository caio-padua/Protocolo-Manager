import { Component, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { type BufferGeometry, DoubleSide } from "three";
import { ProcessingContext, useActivityStore } from "@/motor-dresteves/components/odontogram/processing-activity";
import { useArchCompilation } from "@/motor-dresteves/components/odontogram/use-arch-compilation";
import { defaultSimulation } from "@/motor-dresteves/lib/scan-simulation";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";
import type { ScanPart } from "@/motor-dresteves/lib/arch-compiler";
import { desenharFaixa, iniciarSom } from "./varredura";
import { PalcoBase, type PalcoBaseProps } from "../looper/PalcoBase";

type Props = { superior?: BufferGeometry; inferior?: BufferGeometry; palco:PalcoBaseProps };
const botao="btn-3d-soft px-2 py-1 text-xs";
class Limite extends Component<{children:ReactNode; sair:()=>void}> {
  state={ erro:false };
  static getDerivedStateFromError(){ return {erro:true}; }
  render(){return this.state.erro ? <div role="alert">Não foi possível segmentar este STL. <button type="button" className={botao} onClick={this.props.sair}>Voltar ao original</button></div> : this.props.children;}
}

function Parte({parte, selecionar, ativo}:{parte:ScanPart; selecionar:(fdi:number)=>void; ativo:boolean}) {
  const f=parte.label;
  return <mesh onClick={e=>{if(f>1 && e.delta<4){e.stopPropagation();selecionar(f);}}}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[parte.positions,3]}/>
      <bufferAttribute attach="attributes-normal" args={[parte.normals,3]}/>
    </bufferGeometry>
    <meshStandardMaterial side={DoubleSide} color={f===GINGIVA?defaultSimulation.gumColor:f===0?"#e69b31":ativo?"#69cfc3":defaultSimulation.toothColor} roughness={0.5}/>
  </mesh>;
}

function Faixa({valor, faces}:{valor:number;faces:number}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const dest=ref.current, pai=dest?.parentElement;
    if(!dest || !pai)return;
    const reduz=matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pintar=()=>{
      const fonte=pai.querySelector<HTMLCanvasElement>("canvas:not([data-faixa])");
      if(!fonte)return;
      if(dest.width!==pai.clientWidth || dest.height!==pai.clientHeight){dest.width=pai.clientWidth;dest.height=pai.clientHeight;}
      desenharFaixa(dest,fonte,valor,faces,reduz?0:Math.floor(performance.now()/100));
    };
    pintar();const id=window.setInterval(pintar,120);
    return ()=>window.clearInterval(id);
  },[valor,faces]);
  return <canvas data-faixa="" ref={ref} role="progressbar" aria-label="Varredura do STL" aria-valuenow={valor} className="absolute inset-0 z-30 h-full w-full"/>;
}

function Estudo({superior,inferior,palco,sair,atividade}:{sair:()=>void;atividade:ReturnType<typeof useActivityStore>} & Props){
  const progresso=useSyncExternalStore(atividade.subscribe,atividade.read,atividade.read);
  const sup=useArchCompilation(superior??null,"upper",defaultSimulation.gumLine);
  const inf=useArchCompilation(inferior??null,"lower",defaultSimulation.gumLine);
  const pronto=(!superior||sup!==null)&&(!inferior||inf!==null);
  const [selecionado,selecionar]=useState(0);
  const [gengiva,mostrarGengiva]=useState(true);
  const [isolado,isolar]=useState(false);
  const [original,verOriginal]=useState(false);
  const [replay,rever]=useState<number|null>(null);
  const [som,alternar]=useState(false);
  const parar=useRef<null|(()=>void)>(null);
  const animando=!pronto||replay!==null;
  useEffect(()=>{if(!animando){parar.current?.();parar.current=null;alternar(false);}},[animando]);
  useEffect(()=>()=>{parar.current?.();},[]);
  const emReplay=replay!==null;
  useEffect(()=>{
    if(!emReplay)return;
    const inicio=performance.now();
    const id=window.setInterval(()=>{const p=Math.floor((performance.now()-inicio)/45);rever(p>=100?null:p);},45);
    return ()=>window.clearInterval(id);
  },[emReplay]);
  const resultados=[sup,inf].filter(a=>a!==null);
  const partes=resultados.flatMap(a=>a.parts);
  const dentes=partes.filter(p=>p.label>1).map(p=>p.label).sort((a,b)=>a-b);
  const desconhecidos=partes.reduce((s,p)=>s+(p.label===0?p.faces.length:0),0);
  const descartados=resultados.reduce((s,a)=>s+a.discarded,0);
  const faces=[superior,inferior].reduce((s,g)=>s+(g?.getAttribute("position").count??0)/3,0);
  const revisar=resultados.some(a=>!a.seg.audit.approved)||!dentes.length;
  const vista=<group>{resultados.map((a,j)=><group key={j}>
    {a.parts.map(p=> (isolado?p.label===selecionado:gengiva||p.label!==GINGIVA)
      ? <Parte key={p.label} parte={p} ativo={p.label===selecionado} selecionar={selecionar}/> : null)}
  </group>)}</group>;
  return <>
    <PalcoBase {...palco} dentroBounds={emReplay||original||!pronto?palco.dentroBounds:vista}/>
    {animando && <Faixa valor={replay??progresso?.percent??0} faces={faces}/>}
    <div className="absolute bottom-1 left-1 right-1 z-40 flex max-h-[40%] flex-wrap items-center justify-center gap-1 overflow-auto rounded-md bg-slate-950/90 p-1 text-xs text-white">
      {animando ? <>
        <span>{emReplay?"Reprodução local":"Separando superfícies"} · {faces} faces</span>
        {typeof AudioContext!=="undefined" && <button type="button" aria-pressed={som} onClick={()=>{
          if(som){parar.current?.();parar.current=null;}else{parar.current=iniciarSom();}alternar(!som);
        }}>{som?"Silenciar":"Ativar som"}</button>}
        <button type="button" onClick={()=>emReplay?rever(null):sair()}>{emReplay?"Encerrar":"Cancelar"}</button>
      </> : <>
        <span role="status">Estudo · {dentes.length} dentes estimados · {desconhecidos} faces em âmbar · {descartados} descartadas{revisar?" · Rever divisão":""}</span>
        <button type="button" className={botao} onClick={()=>verOriginal(!original)}>{original?"Ver separação":"Ver original"}</button>
        {!original && <>
          <select aria-label="Dente estimado" className="bg-slate-900 p-1" value={selecionado} onChange={e=>{selecionar(Number(e.target.value));isolar(false);}}>
            <option value={0}>Arcada</option>{dentes.map(id=><option key={id} value={id}>FDI {id}</option>)}
          </select>
          {selecionado>0 && <button type="button" className={botao} onClick={()=>isolar(!isolado)}>{isolado?"Ver arcada":"Isolar "+selecionado}</button>}
          {!isolado && <button type="button" className={botao} onClick={()=>mostrarGengiva(!gengiva)}>{gengiva?"Ocultar gengiva":"Mostrar gengiva"}</button>}
          <button type="button" className={botao} onClick={()=>rever(0)}>Rever varredura</button>
        </>}
        <button type="button" onClick={sair}>Sair</button>
      </>}
    </div>
  </>;
}

// A chave remonta toda a sessão em cada troca de geometria. Nenhuma cobrança ou gravação.
export function MatrixPainel(props:Props){
  const [ativo,ativar]=useState(false);
  const atividade=useActivityStore();
  const sair=()=>ativar(false);
  return ativo?<Limite sair={sair}><ProcessingContext.Provider value={atividade.begin}>
    <Estudo {...props} sair={sair} atividade={atividade}/>
  </ProcessingContext.Provider></Limite>:<>
    <PalcoBase {...props.palco}/>
    <button type="button" className="absolute bottom-2 left-2 z-30 rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white" onClick={()=>ativar(true)}>MATRIX 6D · Separar em estudo</button>
  </>;
}
