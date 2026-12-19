import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { MathUtils } from "three";
import type { BufferGeometry } from "three";
import { implantCollarGeometry, implantFixtureGeometry } from "@/motor-dresteves/lib/implant-geometry";
import { implantConnection } from "@/motor-dresteves/lib/implant-placement";
import { implantMaterials, implantTypes } from "@/motor-dresteves/lib/implants";
import type { PlacedImplant } from "@/motor-dresteves/lib/implants";

export type Emergence = { heightMm: number; radiusMm: number; radiiMm?: readonly [number, number] };

type ImplantProps = { implant: PlacedImplant; tooth: number; side: number; emergence?: Emergence | null; guideHeightMm?: number };

// Catalog geometry is immutable and bounded by fixture type and handedness.
const catalogFixtures = new Map<string, BufferGeometry>();

export function catalogFixture(id: string, side: number): BufferGeometry | null {
  const type = implantTypes.find((entry): boolean => entry.id === id);
  if (type === undefined) { return null; }
  const tilt = MathUtils.degToRad(type.tilt) * Math.sign(side);
  const key = type.id + "/" + String(tilt);
  const existing = catalogFixtures.get(key);
  if (existing !== undefined) { return existing; }
  const geometry = implantFixtureGeometry(type.form, type.diameter, type.length, tilt);
  catalogFixtures.set(key, geometry);
  return geometry;
}

/**
 * Only the fixture and its internal connection are drawn. The patient's/atlas crown is rendered
 * separately and is never replaced or scaled here. All parts use normal depth testing: the fixture shows
 * only through the transparent tissue of the implanted jaw and never in front of the crown.
 * @param props - Chosen implant, FDI tooth and side for tilted fixtures.
 * @returns The fixture and its internal connection, without a generated crown.
 */
export function Implant3D(props: ImplantProps): ReactNode {
  const { implant, tooth, side } = props;
  const emergence = props.emergence ?? null;
  const type = implantTypes.find((candidate): boolean => candidate.id === implant.type);
  const material = implantMaterials.find((candidate): boolean => candidate.id === implant.material);
  const connection = implantConnection(tooth, implant.type);
  const fixture = catalogFixture(implant.type, side);
  const collar = useMemo(
    (): BufferGeometry | null => (type === undefined || emergence === null ? null : implantCollarGeometry(type.diameter * 0.46, emergence.heightMm, emergence.radiiMm ?? [emergence.radiusMm, emergence.radiusMm])),
    [type, emergence?.heightMm, emergence?.radiusMm, emergence?.radiiMm?.[0], emergence?.radiiMm?.[1]],
  );
  useEffect((): () => void => (): void => { collar?.dispose(); }, [collar]);
  if (type === undefined || material === undefined || connection === null || fixture === null) { return null; }
  const surface = {
    color: material.color,
    metalness: material.metal ? 0.95 : 0,
    roughness: material.metal ? 0.22 : 0.18,
    clearcoat: material.metal ? 0.6 : 1,
    clearcoatRoughness: 0.15,
    envMapIntensity: 1.4,
  };
  const tilt = MathUtils.degToRad(type.tilt) * side;
  const base = emergence?.heightMm ?? 0;
  const abutmentHeight = connection.abutmentTop + base;
  const channelRadius = implant.channelDiameterMm !== undefined && implant.channelDiameterMm !== null && implant.channelDiameterMm > 0 ? implant.channelDiameterMm / 2 : 0.08;
  return (
    <group name={`implant-${String(tooth)}`}>
      <group name="implant-fixture">
        {type.form === "subperiosteo" ? (
          <group rotation={[0, 0, tilt]}>
            <mesh position={[0, -1.5, 0]}><cylinderGeometry args={[1.2, 1.5, 3, 64]} /><meshPhysicalMaterial {...surface} /></mesh>
            {[-2.5, 2.5].map((x): ReactNode => <group key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]}><mesh rotation={[0, 0, Math.PI]}><torusGeometry args={[4, 0.4, 24, 64, Math.PI]} /><meshPhysicalMaterial {...surface} /></mesh></group>)}
            <mesh position={[0, -0.2, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.4, 0.4, 5.8, 32]} /><meshPhysicalMaterial {...surface} /></mesh>
          </group>
        ) : <mesh geometry={fixture}><meshPhysicalMaterial {...surface} /></mesh>}
      </group>
      <mesh name="implant-connection" position={[0, abutmentHeight / 2, 0]}>
        <cylinderGeometry args={[type.diameter * 0.28, type.diameter * 0.4, abutmentHeight, 64]} />
        <meshPhysicalMaterial {...surface} />
      </mesh>
      {collar === null ? null : <mesh name="implant-emergence" geometry={collar}><meshPhysicalMaterial color="#efe9dc" roughness={0.3} clearcoat={1} clearcoatRoughness={0.2} /></mesh>}
      {props.guideHeightMm === undefined || props.guideHeightMm <= 0 ? null : <mesh name="implant-access-axis-guide" position={[0, props.guideHeightMm / 2, 0]}>
        <cylinderGeometry args={[channelRadius, channelRadius, props.guideHeightMm, 32, 1, true]} />
        <meshBasicMaterial color="#20b6b0" wireframe transparent opacity={0.45} depthWrite={false} />
      </mesh>}
      {implant.crown ? <group name="implant-retention-screw">
        <mesh position={[0, abutmentHeight - 0.2, 0]}><cylinderGeometry args={[0.42, 0.42, 1.25, 48]} /><meshPhysicalMaterial {...surface} /></mesh>
        <mesh position={[0, abutmentHeight + 0.45, 0]}><cylinderGeometry args={[0.62, 0.62, 0.34, 6]} /><meshPhysicalMaterial {...surface} roughness={0.16} /></mesh>
        {[-0.62, -0.38, -0.14].map((y): ReactNode => <mesh key={y} position={[0, abutmentHeight + y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[0.45, 0.08, 12, 48]} /><meshPhysicalMaterial {...surface} /></mesh>)}
      </group> : null}
    </group>
  );
}
