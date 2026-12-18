// Três painéis 3D com UMA câmera compartilhada. Geometria ILUSTRATIVA, não clínica.
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ARCO, camera as posCam, geometriaLente, posicaoDente } from "./geometria";

export interface Vista { az: number; el: number; dist: number; corte: number }
export const VISTA_INICIAL: Vista = { az: 0, el: 12, dist: 70, corte: 1 };
export const temWebGL = () => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } };
const limitar = (v: Vista): Vista => ({ az: ((v.az % 360) + 360) % 360, el: Math.max(-80, Math.min(80, v.el)), dist: Math.max(25, Math.min(140, v.dist)), corte: Math.max(0.05, Math.min(1, v.corte)) });

function Rig({ vista }: { vista: Vista }) {
  const { camera, invalidate } = useThree();
  useEffect(() => { camera.position.set(...posCam(vista.az, vista.el, vista.dist)); camera.lookAt(0, 0, 0); invalidate(); }, [vista, camera, invalidate]);
  return null;
}
function Dente({ fdi, cor, destaque, onTocar }: { fdi: number; cor: string; destaque: boolean; onTocar?: (f: number) => void }) {
  const p = posicaoDente(fdi);
  return (
    <mesh position={[p.x, 0, p.z]} rotation={[0, p.rot, 0]} onClick={(e) => { e.stopPropagation(); onTocar?.(fdi); }} data-fdi={fdi}>
      <boxGeometry args={[p.larg, p.alt, p.prof]} />
      <meshStandardMaterial color={destaque ? "#d4af37" : cor} roughness={0.5} emissive={destaque ? "#5a4400" : "#000"} />
    </mesh>);
}
function Lente({ param, fdi, plano, cor }: { param: any; fdi: number; plano: THREE.Plane | null; cor: string }) {
  const g = useMemo(() => { const d = geometriaLente(param), bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(d.posicoes, 3)); bg.setIndex(d.indices); bg.computeVertexNormals(); return bg; }, [param]);
  const p = posicaoDente(fdi);
  return <mesh geometry={g} position={[p.x - Math.sin(p.rot) * -0, 0, p.z + p.prof / 2 + 0.05]} rotation={[0, p.rot, 0]}>
    <meshStandardMaterial color={cor} roughness={0.25} side={THREE.DoubleSide} transparent opacity={0.92} clippingPlanes={plano ? [plano] : []} /></mesh>;
}
function Cena({ modo, pecas, foco, onTocar, vista }: { modo: "original" | "projeto" | "peca"; pecas: any[]; foco: number | null; onTocar: (f: number) => void; vista: Vista }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => { gl.localClippingEnabled = true; }, [gl]);
  const plano = useMemo(() => new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), []);
  plano.constant = (vista.corte - 0.5) * 11; // visual; corte 1 = peça inteira
  const peca = pecas.find((p) => p.fdi === foco) ?? pecas[0];
  const par = (p: any) => p.versoes[p.versoes.length - 1].parametros;
  return (<>
    <ambientLight intensity={0.7} /><directionalLight position={[20, 30, 40]} intensity={1.1} />
    {modo !== "peca" && ARCO.map((f) => <Dente key={f} fdi={f} cor="#f4f1ea" destaque={foco === f} onTocar={pecas.some((p) => p.fdi === f) || modo === "original" ? onTocar : undefined} />)}
    {modo === "projeto" && pecas.map((p) => <Lente key={p.fdi} param={par(p)} fdi={p.fdi} plano={null} cor="#8fb8e8" />)}
    {modo === "peca" && peca && <group scale={2.6}><mesh visible={false} /><LenteSolta param={par(peca)} plano={plano} /></group>}
  </>);
}
function LenteSolta({ param, plano }: { param: any; plano: THREE.Plane }) {
  const g = useMemo(() => { const d = geometriaLente(param), bg = new THREE.BufferGeometry(); bg.setAttribute("position", new THREE.Float32BufferAttribute(d.posicoes, 3)); bg.setIndex(d.indices); bg.computeVertexNormals(); return bg; }, [param]);
  return <mesh geometry={g}><meshStandardMaterial color="#8fb8e8" roughness={0.25} side={THREE.DoubleSide} clippingPlanes={[plano]} /></mesh>;
}
function Roda({ children }: { children: React.ReactNode }) { useFrame(() => {}); return <>{children}</>; }

export function Painel3D({ modo, titulo, pecas, foco, onTocar, vista, setVista }: { modo: "original" | "projeto" | "peca"; titulo: string; pecas: any[]; foco: number | null; onTocar: (f: number) => void; vista: Vista; setVista: (v: Vista) => void }) {
  const alvo = useRef<HTMLDivElement>(null);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const dist0 = useRef(0);
  const dist = modo === "peca" ? vista.dist * 0.45 : vista.dist;
  const v = { ...vista, dist };
  useEffect(() => { // roda do mouse sem rolar a página
    const el = alvo.current; if (!el) return;
    const f = (e: WheelEvent) => { e.preventDefault(); setVista(limitar({ ...vista, dist: vista.dist + e.deltaY * 0.05 })); };
    el.addEventListener("wheel", f, { passive: false }); return () => el.removeEventListener("wheel", f);
  }, [vista, setVista]);
  const pd = (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; dist0.current = Math.hypot(a!.x - b!.x, a!.y - b!.y); } };
  const pm = (e: React.PointerEvent) => {
    const ant = ptrs.current.get(e.pointerId); if (!ant) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; const d = Math.hypot(a!.x - b!.x, a!.y - b!.y); setVista(limitar({ ...vista, dist: vista.dist * (dist0.current / (d || 1)) })); dist0.current = d; return; }
    setVista(limitar({ ...vista, az: vista.az - (e.clientX - ant.x) * 0.5, el: vista.el + (e.clientY - ant.y) * 0.4 }));
  };
  const pu = (e: React.PointerEvent) => { ptrs.current.delete(e.pointerId); };
  return (
    <div>
      <b className="text-xs uppercase">{titulo}</b>
      <div ref={alvo} className="well-3d h-56 w-full cursor-grab select-none" style={{ touchAction: "none" }} onPointerDown={pd} onPointerMove={pm} onPointerUp={pu} onPointerCancel={pu} data-testid={`canvas3d-${modo}`}>
        <Canvas frameloop="demand" camera={{ fov: 35, near: 0.1, far: 500 }} gl={{ antialias: true, preserveDrawingBuffer: true }}>
          <Rig vista={v} /><Roda><Cena modo={modo} pecas={pecas} foco={foco} onTocar={onTocar} vista={vista} /></Roda>
        </Canvas>
      </div>
    </div>);
}
