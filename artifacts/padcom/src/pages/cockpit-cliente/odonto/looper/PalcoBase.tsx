// Palco 3D com Paxter Looper embutido: fundo branco puro por padrão, luz independente por painel, prancha de seis luzes.
// Usado pelo atlas, pela peça isolada e pelas vistas de exame (STL/GLB). O canto superior direito fica: Recentrar (alto) e luz (abaixo).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Bounds, OrbitControls, useBounds } from "@react-three/drei";
import { ACESFilmicToneMapping, Vector3, type WebGLRenderer } from "three";
import { RotateCcw, X } from "lucide-react";
import { CenaLuz, estiloFundo, ExpoeGl } from "./CenaLuz";
import { LuzLooper } from "./LuzLooper";
import { PARAMS_PADRAO, paramsDoPreset, PRANCHA_SEIS, PRESETS, SETIMO_MODO, type LuzParams, type PresetId } from "./looperModelo";

export interface VistaAlvo { alvo: [number, number, number]; direcao: [number, number, number]; distancia: number; chave: number }
function VistaCamera({ vista }: { vista?: VistaAlvo }) {
  const { camera, controls, invalidate } = useThree();
  useEffect(() => {
    if (!vista) return; const c = controls as unknown as { target: Vector3; update: () => void } | null;
    const d = new Vector3(...vista.direcao).normalize(); camera.position.set(vista.alvo[0] + d.x * vista.distancia, vista.alvo[1] + d.y * vista.distancia, vista.alvo[2] + d.z * vista.distancia);
    if (c) { c.target.set(...vista.alvo); c.update(); } camera.lookAt(...vista.alvo); invalidate();
  }, [vista?.chave]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
function Reenquadra({ k }: { k?: string }) {
  const b = useBounds(); const primeira = useRef(true);
  useEffect(() => { if (primeira.current) { primeira.current = false; return; } const t = setTimeout(() => b.refresh().clip().fit(), 60); return () => clearTimeout(t); }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
const quadros = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
function compor(cv: HTMLCanvasElement, l: LuzParams): string {
  const o = document.createElement("canvas"); o.width = Math.min(480, cv.width); o.height = Math.round((o.width * cv.height) / cv.width); const g = o.getContext("2d")!;
  g.fillStyle = l.fundo; g.fillRect(0, 0, o.width, o.height); g.drawImage(cv, 0, 0, o.width, o.height); return o.toDataURL("image/jpeg", 0.85);
}

export interface PalcoBaseProps {
  id: string; rotulo: string; testid: string; luz: LuzParams; aoLuz: (l: LuzParams) => void; aoSincronizar?: () => void;
  camera?: { position: [number, number, number]; fov: number }; dentroBounds: ReactNode; fora?: ReactNode; baseY?: number; vista?: VistaAlvo; aoRecentrar?: () => void; semBounds?: boolean; refitKey?: string; maisAcoes?: ReactNode;
}
export function PalcoBase(p: PalcoBaseProps) {
  const [reinicio, setReinicio] = useState(0); const [previa, setPrevia] = useState<LuzParams | null>(null); const [prancha, setPrancha] = useState<Array<{ preset: PresetId; img: string }> | null>(null);
  const gl = useRef<WebGLRenderer | null>(null); const luzEf = previa ?? p.luz;
  const aoGl = useCallback((g: WebGLRenderer) => { gl.current = g; }, []);
  const abrirPrancha = async (): Promise<void> => {
    if (!gl.current) return; const orig = p.luz; const imgs: Array<{ preset: PresetId; img: string }> = [];
    for (const pid of [...PRANCHA_SEIS]) { p.aoLuz(paramsDoPreset(pid)); await quadros(); await quadros(); imgs.push({ preset: pid, img: compor(gl.current.domElement, paramsDoPreset(pid)) }); }
    p.aoLuz(orig); setPrancha(imgs);
  };
  const trocarSetimo = (): void => { p.aoLuz(paramsDoPreset(SETIMO_MODO)); setPrancha(null); };
  const Cont = p.semBounds ? "group" : Bounds;
  return (
    <div className="relative h-full min-h-[240px] w-full overflow-hidden" data-testid={p.testid} data-luz={luzEf.preset} data-fundo={luzEf.fundo}>
      <span className="absolute left-2 top-2 z-20 bg-black/40 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">{p.rotulo}</span>
      <div className="absolute right-2 top-2 z-20 flex gap-1">
        {p.maisAcoes}
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-xs" onClick={() => { setReinicio((n) => n + 1); p.aoRecentrar?.(); }}><RotateCcw size={12} />Recentrar</button>
      </div>
      <Canvas key={reinicio} frameloop="demand" className="!absolute inset-0 z-10" camera={p.camera ?? { position: [0, 40, 160], fov: 38 }} gl={{ alpha: true, preserveDrawingBuffer: true, localClippingEnabled: true, toneMapping: ACESFilmicToneMapping }} style={{ background: estiloFundo(luzEf) }}>
        <ExpoeGl aoGl={aoGl} />
        <CenaLuz luz={luzEf} baseY={p.baseY} />
        {p.semBounds ? <group>{p.dentroBounds}</group> : <Bounds fit clip margin={1.25}><Reenquadra k={p.refitKey} />{p.dentroBounds}</Bounds>}
        {p.fora}
        <OrbitControls makeDefault enablePan enableZoom enableRotate />
        <VistaCamera vista={p.vista} />
      </Canvas>
      <LuzLooper id={p.id} luz={p.luz} aoMudar={p.aoLuz} aoPrevia={setPrevia} aoSincronizar={p.aoSincronizar} aoPrancha={() => { void abrirPrancha(); }} />
      {prancha && (
        <div className="absolute inset-0 z-40 overflow-y-auto bg-white/95 p-2" data-testid={`prancha-${p.id}`}>
          <div className="mb-1 flex items-center justify-between"><strong className="text-[11px] uppercase">Seis iluminações, mesmo ângulo</strong><button type="button" aria-label="Fechar prancha" data-testid={`prancha-fechar-${p.id}`} className="btn-3d-soft p-1" onClick={() => setPrancha(null)}><X size={12} /></button></div>
          <div className="grid grid-cols-2 gap-1 md:grid-cols-3">{prancha.map((x) => <button type="button" key={x.preset} onClick={() => { p.aoLuz(paramsDoPreset(x.preset)); setPrancha(null); }} className="text-left"><img src={x.img} alt={PRESETS.find((q) => q.id === x.preset)?.nome} className="w-full border border-black/20" /><span className="text-[10px] font-black uppercase">{PRESETS.find((q) => q.id === x.preset)?.nome}</span></button>)}</div>
          <button type="button" data-testid={`prancha-setimo-${p.id}`} className="btn-3d mt-2 px-3 py-1 text-[11px] font-black uppercase" onClick={trocarSetimo}>Sétimo modo: Inspeção (luz rasante)</button>
        </div>
      )}
    </div>
  );
}
export { PARAMS_PADRAO };
