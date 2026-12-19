import { Matrix4, Vector3 } from "three";
import { closedCrown } from "@/motor-dresteves/lib/basal-cap";
import { veneerArchMatrix } from "@/motor-dresteves/lib/scan-restorations";
import { transformSolid } from "@/motor-dresteves/lib/stl-solid";
import { toothFrame } from "@/motor-dresteves/lib/tooth-reconstruction";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";
import { preparedTooth } from "./filled-tooth";
import { crownSite } from "./anatomical-proposal";
import type { Proposal } from "./anatomical-proposal";
import type { JawScan } from "./real-tooth";

// Only a measured frame or a located site establishes the tooth-to-arch
// transform. Camera zoom, articulation, pulse and panel rotation are excluded.
export function crownArchMatrix(scan: JawScan, tooth: number): Matrix4 | null {
  const body = scan.bodies.get(tooth);
  if (body !== undefined) {
    const baseZ =
      scan.seats?.get(tooth)?.baseZ ?? preparedTooth(scan, tooth, body.solid.frame)?.crown.baseZ;
    return baseZ === undefined || !Number.isFinite(baseZ)
      ? null
      : veneerArchMatrix(body.matrix, baseZ);
  }
  const site = crownSite(scan, tooth);
  if (site === undefined || site.origin === null || site.source !== "gap") {
    return null;
  }
  const frame = toothFrame(site.origin, site.theta, scan.jaw === "upper");
  return new Matrix4()
    .makeBasis(new Vector3(...frame.x), new Vector3(...frame.y), new Vector3(...frame.z))
    .setPosition(...site.origin);
}

export function proposalInArch(proposal: Proposal, toArch: Matrix4): SolidMesh {
  const index = proposal.geometry.getIndex();
  const position = proposal.geometry.getAttribute("position");
  if (index === null || position === undefined || position.itemSize !== 3) {
    throw new Error("A proposta precisa de coroa e base fechadas.");
  }
  const mesh = {
    positions: Float32Array.from(position.array),
    index: Uint32Array.from(index.array),
  };
  if (!closedCrown(mesh)) {
    throw new Error("A coroa exibida falhou na verificação de fechamento.");
  }
  return transformSolid(mesh, toArch);
}
