// Visualizador 3D da face (e da camada de implante). Câmera por vista: frente, perfil direito 90°, perfil esquerdo 90°.
import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Box3, Group, Vector3, type Mesh, type Object3D } from "three";
import type { Implante, Modelo3d, Vista } from "./tipos";

const ALVO = 20;
/** Paciente de frente olha para +Z; o perfil direito do paciente aparece à esquerda de quem olha de frente (-X). */
const POSICAO: Record<Vista, [number, number, number]> = { frente: [0, 0, 1], perfil_dir: [-1, 0, 0], perfil_esq: [1, 0, 0] };

function preparar(objeto: Object3D, opacidade: number | null): Object3D {
  const clone = objeto.clone(true);
  clone.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && opacidade !== null) {
      const mat = (m.material as { clone: () => { transparent: boolean; opacity: number; depthWrite: boolean; color?: { set: (c: string) => void } } }).clone();
      mat.transparent = true; mat.opacity = opacidade; mat.depthWrite = false; mat.color?.set("#e2a14a");
      m.material = mat as never;
    }
  });
  const caixa = new Box3().setFromObject(clone);
  const tam = caixa.getSize(new Vector3());
  const centro = caixa.getCenter(new Vector3());
  const escala = ALVO / Math.max(tam.x, tam.y, tam.z, 1e-6);
  const g = new Group();
  clone.position.copy(centro).multiplyScalar(-1);
  const interno = new Group(); interno.add(clone); interno.scale.setScalar(escala);
  interno.position.set(0, 0, 0);
  // o centro é aplicado antes da escala: o clone fica centrado dentro do grupo escalado
  g.add(interno);
  return g;
}

export function Visualizador3D({ modelo, implante, camadaImplante, vista, zoom, reinicio, escuro, soImplante }: {
  modelo: Modelo3d | null; implante?: Implante; camadaImplante?: Modelo3d | null; vista: Vista; zoom: number; reinicio: number; escuro: boolean; soImplante?: boolean;
}) {
  const base = useMemo(() => (modelo && !soImplante && implante?.modo !== "implante" ? preparar(modelo.objeto, null) : null), [modelo, soImplante, implante?.modo]);
  const camada = useMemo(() => (camadaImplante && implante?.modo !== "face"
    ? preparar(camadaImplante.objeto, soImplante ? 1 : implante?.opacidade ?? 0.6) : null), [camadaImplante, implante?.modo, implante?.opacidade, soImplante]);
  const d = 48 / Math.max(zoom, 0.25);
  const [x, y, z] = POSICAO[vista];
  return (
    <Canvas key={`${vista}-${zoom}-${reinicio}`} className="!absolute inset-0 z-10" camera={{ position: [x * d, y * d, z * d], fov: 40 }}
      gl={{ alpha: true, preserveDrawingBuffer: true }} style={{ background: "transparent" }} data-escuro={escuro}>
      <ambientLight intensity={0.9} />
      <directionalLight position={[20, 30, 40]} intensity={1.6} />
      <directionalLight position={[-20, -10, -30]} intensity={0.6} />
      {base && <primitive object={base} />}
      {camada && <primitive object={camada} />}
      <OrbitControls makeDefault enablePan enableZoom enableRotate />
    </Canvas>
  );
}
