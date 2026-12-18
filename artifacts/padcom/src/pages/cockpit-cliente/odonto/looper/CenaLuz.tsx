// PAXTER LOOPER dentro do Canvas: luzes (do mundo ou presas à câmera), sombra de contato, exposição e órbita da luz.
// Só muda a apresentação. A peça parada nunca gira: a órbita move as luzes ao redor dela.
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CanvasTexture, DirectionalLight, Object3D, Vector3, type WebGLRenderer } from "three";
import { luzesDe, normalizarLuz, type LuzId, type LuzParams } from "./looperModelo";

const IDS: LuzId[] = ["frontal", "lateral", "superior", "posterior"];

export function estiloFundo(l: LuzParams): string {
  return l.degrade ? `radial-gradient(circle at 50% 38%, ${l.fundo} 0%, ${sombrear(l.fundo, l.fundo === "#ffffff" ? 0.07 : 0.45)} 100%)` : l.fundo;
}
function sombrear(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16); const c = (v: number): number => Math.round(Math.min(255, Math.max(0, v * (1 - k))));
  return `#${[c((n >> 16) & 255), c((n >> 8) & 255), c(n & 255)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Sombra de contato barata (disco com degradê radial): evita renderizar a cena inteira de novo só para sombrear o chão. */
function texturaSombra(): CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, "rgba(20,28,45,0.9)"); r.addColorStop(1, "rgba(20,28,45,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}
export function ExpoeGl({ aoGl }: { aoGl: (gl: WebGLRenderer) => void }) { const gl = useThree((s) => s.gl); useEffect(() => { aoGl(gl); }, [gl, aoGl]); return null; }

export function CenaLuz({ luz, baseY = -3 }: { luz: LuzParams; baseY?: number }) {
  const { camera, invalidate, gl } = useThree();
  const p = useMemo(() => normalizarLuz(luz), [luz]);
  const luzes = useRef<Record<LuzId, DirectionalLight | null>>({ frontal: null, lateral: null, superior: null, posterior: null });
  const alvos = useMemo(() => Object.fromEntries(IDS.map((i) => [i, new Object3D()])) as Record<LuzId, Object3D>, []);
  const ang = useRef(p.orbita.angulo);
  useEffect(() => { ang.current = p.orbita.angulo; invalidate(); }, [p.orbita.angulo, invalidate]);
  useEffect(() => { gl.toneMappingExposure = Math.pow(2, p.exposicao); invalidate(); }, [gl, p.exposicao, invalidate]);
  const sombra = useMemo(texturaSombra, []);
  const tmp = useMemo(() => new Vector3(), []);
  useFrame((_, dt) => {
    const o = p.orbita; if (o.ativa && !o.pausada) { ang.current += o.velocidade * Math.min(dt, 0.1); if (ang.current > 180) ang.current -= 360; }
    const desc = luzesDe({ ...p, orbita: { ...o, angulo: ang.current } }); const D = Math.max(20, camera.position.length());
    for (const id of IDS) {
      const l = luzes.current[id]; if (!l) continue; const d = desc.find((x) => x.id === id);
      l.visible = Boolean(d); if (!d) { l.intensity = 0; continue; }
      l.intensity = d.intensidade; l.color.setRGB(d.cor[0], d.cor[1], d.cor[2]);
      if (d.anexaCamera) {
        camera.updateMatrixWorld(); l.position.copy(camera.localToWorld(tmp.set(d.posicao[0] * D, d.posicao[1] * D, d.posicao[2] < 0 ? d.posicao[2] * D * 1.8 : d.posicao[2] * D)));
        alvos[id].position.copy(camera.localToWorld(tmp.set(0, 0, -D)));
      } else { l.position.set(d.posicao[0] * 120, d.posicao[1] * 120 + 10, d.posicao[2] * 120); alvos[id].position.set(0, 10, 0); }
      alvos[id].updateMatrixWorld();
    }
    if (o.ativa && !o.pausada) invalidate();
  });
  const suave = (IDS.reduce((a, i) => a + (p.luzes[i].ligada ? p.luzes[i].suavidade : 0), 0) / IDS.length) * 0.5 + 0.12;
  return (
    <>
      <hemisphereLight args={["#ffffff", "#8b93a3", suave * (0.6 + p.contraste * -0.3)]} />
      {IDS.map((id) => <group key={id}><directionalLight ref={(l) => { luzes.current[id] = l; if (l) l.target = alvos[id]; }} /><primitive object={alvos[id]} /></group>)}
      {p.sombraContato > 0.01 && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, baseY, 0]} renderOrder={-1}><planeGeometry args={[22, 22]} /><meshBasicMaterial map={sombra} transparent opacity={p.sombraContato * 0.6} depthWrite={false} /></mesh>}
    </>
  );
}
