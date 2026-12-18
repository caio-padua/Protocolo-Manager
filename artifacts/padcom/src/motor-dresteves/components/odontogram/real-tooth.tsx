import type { Inspection } from "@/motor-dresteves/lib/scan-inspection";
import type { CompiledSeat, RehabSite } from "@/motor-dresteves/lib/arch-compiler";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { SimJaw, ToothSegmentation } from "@/motor-dresteves/lib/scan-simulation";
import type { SolidMesh, ToothSolid } from "@/motor-dresteves/lib/tooth-reconstruction";

/** Reconstructed tooth ready for three.js: closed geometries and its placement in the scan. */
export type ToothBody = { solid: ToothSolid; full: BufferGeometry; crown: BufferGeometry; pulp: BufferGeometry; matrix: Matrix4 };

/** Segmented real scan of one jaw, shared with the side viewer. */
export type JawScan = { reviewed?: boolean; inspections?: ReadonlyMap<number, Inspection>; planningSites?: ReadonlyArray<RehabSite>; seats?: ReadonlyMap<number, CompiledSeat>; surfaces?: ReadonlyMap<number, Float32Array>; jaw: SimJaw; geometry: BufferGeometry; seg: ToothSegmentation; bodies: Map<number, ToothBody> };

function toGeometry(mesh: SolidMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(mesh.positions, 3));
  g.setIndex(new BufferAttribute(mesh.index, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * Turns reconstructed solids into geometries placed in scan millimetres.
 * @param solids - Solids keyed by FDI number.
 * @returns Bodies keyed by FDI number.
 */
export function toBodies(solids: Map<number, ToothSolid>): Map<number, ToothBody> {
  const out = new Map<number, ToothBody>();
  for (const [tooth, solid] of solids) {
    const f = solid.frame;
    const matrix = new Matrix4().makeBasis(new Vector3(...f.x), new Vector3(...f.y), new Vector3(...f.z)).setPosition(...f.origin);
    out.set(tooth, { solid, full: toGeometry(solid.full), crown: toGeometry(solid.crown), pulp: toGeometry(solid.pulp), matrix });
  }
  return out;
}

/**
 * Frees the GPU buffers of reconstructed bodies when they are replaced.
 * @param bodies - Bodies to dispose on unmount.
 */
export function useDisposeBodies(bodies: Map<number, ToothBody>): void {
  useEffect((): () => void => (): void => { for (const b of bodies.values()) { b.full.dispose(); b.crown.dispose(); b.pulp.dispose(); } }, [bodies]);
}

type BodyProps = {
  body: ToothBody;
  color: string;
  root: boolean;
  pulp: boolean;
  placed?: boolean;
  highlight?: boolean;
  onPick?: (tooth: number) => void;
  onHover?: (tooth: number | null) => void;
};

/**
 * One solid tooth: plaster-filled crown, fitted root and optional pulp.
 * @param props - Body, colour and visible layers.
 * @returns The tooth mesh in scan millimetres, or centred when not placed.
 */
export function SolidTooth(props: BodyProps): ReactNode {
  const { body, color, root, pulp, placed = true, highlight = false } = props;
  const geometry = root ? body.full : body.crown;
  const click = (event: ThreeEvent<MouseEvent>): void => {
    if (props.onPick === undefined || event.delta > 6) { return; }
    event.stopPropagation();
    props.onPick(body.solid.tooth);
  };
  const over = (event: ThreeEvent<PointerEvent>): void => {
    if (props.onHover === undefined) { return; }
    event.stopPropagation();
    props.onHover(body.solid.tooth);
  };
  const inner = <>
    <mesh geometry={geometry} renderOrder={2} {...(props.onPick === undefined ? {} : { onClick: click })} {...(props.onHover === undefined ? {} : { onPointerOver: over, onPointerOut: (): void => { props.onHover?.(null); } })}>
      <meshPhysicalMaterial color={color} emissive={highlight ? "#c9a24a" : "#000000"} emissiveIntensity={highlight ? 0.22 : 0} roughness={0.3} clearcoat={0.6} clearcoatRoughness={0.18} sheen={0.3} transparent={pulp} opacity={pulp ? 0.42 : 1} depthWrite={!pulp} />
    </mesh>
    {pulp ? <mesh geometry={body.pulp} renderOrder={3}><meshStandardMaterial color="#d2474f" emissive="#7a1d22" roughness={0.5} /></mesh> : null}
  </>;
  return placed ? <group matrixAutoUpdate={false} matrix={body.matrix}>{inner}</group> : inner;
}
