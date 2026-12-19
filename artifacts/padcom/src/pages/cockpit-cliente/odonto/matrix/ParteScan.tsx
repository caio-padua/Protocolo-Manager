// Uma região do STL (dente ou gengiva) com o ACABAMENTO do Lovable (ScanLayer do DRESTEVES): esmalte em degradê
// (colo âmbar -> pérola -> opala na borda incisal), estrias, verniz, brilho e leve translucidez; gengiva rosada com verniz.
// A cor vem do motor (enamel-finish); aqui só a aplicação na malha. Nada é gravado, enviado ou cobrado.
import { useEffect, useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import { BufferAttribute, BufferGeometry, Color, DoubleSide } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { ScanPart } from "@/motor-dresteves/lib/arch-compiler";
import { enamelColor, enamelCoordinates, pearlMaterial, toothTip } from "@/motor-dresteves/lib/enamel-finish";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";

type Props = { parte: ScanPart; jaw: "upper" | "lower"; corDente: string; corGengiva: string; ativo: boolean; opacidade: number; selecionar: (fdi: number) => void };

export function ParteScan({ parte, jaw, corDente, corGengiva, ativo, opacidade, selecionar }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const dente = parte.label > GINGIVA;
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(parte.positions, 3));
    g.setAttribute("normal", new BufferAttribute(parte.normals, 3));
    g.computeBoundingSphere();
    return g;
  }, [parte]);
  useEffect(() => () => { geo.dispose(); }, [geo]);
  const cores = useMemo(() => (dente ? new BufferAttribute(new Float32Array(parte.positions.length), 3) : null), [parte, dente]);
  useLayoutEffect(() => {
    if (!cores) return;
    const sombra = new Color(corDente); const mistura = new Color(); const sinal = jaw === "upper" ? -1 : 1;
    const pico = toothTip(parte.positions, sinal);
    for (let i = 0; i < cores.array.length; i += 3) { enamelColor(mistura, sombra, pico - sinal * (parte.positions[i + 2] ?? 0), 0, 0, 0, false); mistura.toArray(cores.array, i); }
    cores.needsUpdate = true; geo.setAttribute("color", cores); enamelCoordinates(geo, sinal); invalidate();
  }, [parte, geo, cores, corDente, jaw, invalidate]);
  const clique = (e: ThreeEvent<MouseEvent>) => { if (parte.label > 1 && e.delta < 4) { e.stopPropagation(); selecionar(parte.label); } };
  const translucido = opacidade < 1;
  if (parte.label === 0) return <mesh geometry={geo} onClick={clique}><meshStandardMaterial side={DoubleSide} color="#e69b31" roughness={0.5} /></mesh>;
  return <mesh geometry={geo} onClick={clique}>
    {dente
      ? <meshPhysicalMaterial key={ativo ? "ativo" : "dente"} side={DoubleSide} color={ativo ? "#bff2ea" : "#ffffff"} vertexColors roughness={0.27} {...pearlMaterial}
          transmission={translucido ? 0 : pearlMaterial.transmission} transparent={translucido} opacity={opacidade} depthWrite={!translucido} />
      : <meshPhysicalMaterial key="gengiva" side={DoubleSide} color={corGengiva} roughness={0.48} clearcoat={0.12} transparent={translucido} opacity={opacidade} depthWrite={!translucido} />}
  </mesh>;
}
