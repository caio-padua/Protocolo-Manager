import { Matrix4 } from "three";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";
import { reformVeneer } from "@/motor-dresteves/lib/veneer-reform";
import type { VeneerReform } from "@/motor-dresteves/lib/veneer-reform";
import { measureMeshMargin } from "@/motor-dresteves/lib/veneer-coverage";
import type { MarginCoverage } from "@/motor-dresteves/lib/veneer-coverage";
import type { Inspection } from "@/motor-dresteves/lib/scan-inspection";

export type LensJob = {
  source: SolidMesh;
  design: VeneerReform;
  tooth: number;
  support: Float32Array | undefined;
  inspection: Inspection | undefined;
  matrix: Array<number>;
};
export type LensReply = ReturnType<typeof reformVeneer> & { coverage: MarginCoverage | null };

export function calculateLens(input: LensJob): LensReply {
  const { source, design, tooth, support, inspection, matrix } = input;
  const result = reformVeneer(source, design, tooth, support);
  const coverage =
    inspection === undefined
      ? null
      : measureMeshMargin(
          inspection.margin,
          result.mesh,
          new Matrix4().fromArray(matrix),
          inspection.marginBreaks,
        );
  return { ...result, coverage };
}
