import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Quaternion, Vector3 } from "three";
import type { BufferGeometry } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { buccolingual } from "@/motor-dresteves/lib/arch-teeth";
import { implantAxisExit } from "@/motor-dresteves/lib/implant-exit";
import { adjustedImplantSeat } from "@/motor-dresteves/lib/implant-fit";
import { implantSide, implantCrownOpacity, PLATFORM_BELOW_CEJ_MM } from "@/motor-dresteves/lib/implant-placement";
import type { AnatomicalImplantSeat } from "@/motor-dresteves/lib/implant-placement";
import { crownSize } from "@/motor-dresteves/lib/implants";
import type { PlacedImplant } from "@/motor-dresteves/lib/implants";
import { Implant3D } from "./Implant3D";
import { loadAnatomicalCrown, useCrownSite } from "./anatomical-proposal";
import type { Proposal } from "./anatomical-proposal";
import { useProcessing } from "./processing-activity";
import type { JawScan } from "./real-tooth";

export function warmAnatomicalCrown(scan: JawScan | undefined, tooth: number): void {
  void loadAnatomicalCrown(scan, tooth);
}

export function referenceSeat(tooth: number, implant: PlacedImplant): AnatomicalImplantSeat {
  const radius = Math.min(crownSize(tooth).width, buccolingual(tooth)) * 0.31;
  return adjustedImplantSeat(
    {
      platform: [0, 0, -PLATFORM_BELOW_CEJ_MM],
      axis: [0, 0, 1],
      emergenceRadiusMm: radius,
      emergenceRadiiMm: [crownSize(tooth).width * 0.31, buccolingual(tooth) * 0.31],
    },
    implant.adjustment,
  );
}

type FixtureProps = {
  tooth: number;
  seat: AnatomicalImplantSeat;
  implant: PlacedImplant;
  open: boolean;
  scan?: JawScan | undefined;
  onPick?: ((id: number) => void) | undefined;
  onSource?: ((name: string) => void) | undefined;
  proposalOnly?: boolean | undefined;
};
type Loaded = {
  site: ReturnType<typeof useCrownSite>;
  tooth: number;
  scan: JawScan | undefined;
  result: Proposal | null;
};

function useProposal(
  scan: JawScan | undefined,
  tooth: number,
  visible: boolean,
): Proposal | null | undefined {
  const site = useCrownSite(scan, tooth);
  const [current, setCurrent] = useState<Loaded | null>(null);
  const begin = useProcessing();
  useEffect((): (() => void) => {
    if (!visible) {
      return (): void => {};
    }
    let active = true;
    const finish = begin("mold");
    void loadAnatomicalCrown(scan, tooth).then((result): null => {
      if (active) {
        setCurrent({ site, scan, tooth, result });
      }
      finish();
      return null;
    });
    return (): void => {
      active = false;
      finish();
    };
  }, [site, scan, tooth, visible, begin]);
  // During fast navigation, never show the previous tooth or the previous exam.
  return visible && current?.tooth === tooth && current.scan === scan && current.site === site
    ? current.result
    : undefined;
}

function provenance(proposal: Proposal | null | undefined): string {
  if (proposal === undefined) {
    return "Preparando coroa";
  }
  if (proposal === null) {
    return "Coroa indisponível · conferir espaço e modelo";
  }
  const label = {
    own: "Atlas moldado ao escaneamento",
    mirror: "Proposta espelhada do dente",
    atlas: "Referência anatômica FDI",
  };
  const extra =
    proposal.geometry.userData["projected"] === true ? " · superfície reconstruída" : "";
  return label[proposal.source] + " " + String(proposal.sourceTooth) + extra;
}

function useGuide(
  geometry: BufferGeometry | undefined,
  seat: AnatomicalImplantSeat,
): number | null {
  const [x, y, z] = seat.platform;
  const [ax, ay, az] = seat.axis;
  const radius = seat.emergenceRadiusMm;
  const [rx, ry] = seat.emergenceRadiiMm;
  return useMemo((): number | null => {
    if (geometry === undefined) {
      return null;
    }
    const exit = implantAxisExit(geometry, {
      emergenceRadiusMm: radius,
      emergenceRadiiMm: [rx, ry],
      platform: [x, y, z],
      axis: [ax, ay, az],
    });
    return exit === null ? null : new Vector3(...exit).distanceTo(new Vector3(x, y, z));
  }, [geometry, x, y, z, ax, ay, az, radius, rx, ry]);
}

export function PlannedFixture({
  tooth,
  seat,
  implant,
  open,
  onPick,
  scan,
  onSource,
  proposalOnly = false,
}: FixtureProps): ReactNode {
  const visible = proposalOnly || implant.crown;
  const proposal = useProposal(scan, tooth, visible);
  const showGuide = open && implant.crown && !proposalOnly;
  const distance = useGuide(showGuide ? proposal?.geometry : undefined, seat);
  const missed = showGuide && proposal?.geometry !== undefined && distance === null;
  const source = visible ? provenance(proposal) + (missed ? " · eixo sem interseção" : "") : "";
  useEffect((): void => {
    onSource?.(source);
  }, [source, onSource]);
  const pick = (event: ThreeEvent<MouseEvent>): void => {
    if (event.delta <= 6 && onPick !== undefined) {
      event.stopPropagation();
      onPick(tooth);
    }
  };
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...seat.axis));
  const emergence = implant.crown
    ? {
        heightMm: PLATFORM_BELOW_CEJ_MM,
        radiusMm: seat.emergenceRadiusMm,
        radiiMm: seat.emergenceRadiiMm,
      }
    : null;
  return (
    <>
      {proposal === null || proposal === undefined ? null : (
        <mesh
          name={`coroa-proposta-${String(tooth)}`}
          geometry={proposal.geometry}
          onClick={pick}
          userData={{ source: proposal.source, sourceTooth: proposal.sourceTooth }}
        >
          <meshPhysicalMaterial
            vertexColors={proposal.geometry.hasAttribute("color")}
            color={proposal.geometry.hasAttribute("color") ? "#ffffff" : "#f8f6f0"}
            clearcoat={0.65}
            roughness={0.24}
            transparent={showGuide}
            opacity={implantCrownOpacity(showGuide)}
            depthWrite={!showGuide}
          />
        </mesh>
      )}
      {proposalOnly ? null : (
        <group position={seat.platform} quaternion={turn} onClick={pick}>
          <Implant3D
            tooth={tooth}
            side={implantSide(tooth)}
            implant={implant}
            emergence={emergence}
            {...(distance === null ? {} : { guideHeightMm: distance })}
          />
          {distance === null ? null : (
            <mesh position={[0, distance, 0]}>
              <sphereGeometry args={[0.22, 12, 8]} />
              <meshBasicMaterial color="#20b6b0" />
            </mesh>
          )}
        </group>
      )}
    </>
  );
}
