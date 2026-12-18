import { Matrix4 } from "three";
import { veneerFromTriangles } from "./scan-restorations";
import { measureMeshMargin } from "./veneer-coverage";
import type { SolidMesh } from "./tooth-reconstruction";

type Point = [number, number, number];
export type VeneerSources = {
  filled: Float32Array;
  observed: Float32Array | null;
  margin: Array<Point>;
  marginBreaks?: ReadonlyArray<number> | undefined;
};

function extents(mesh: SolidMesh): [number, number] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.positions.length / 2; i += 3) {
    const x = mesh.positions[i] ?? 0;
    const z = mesh.positions[i + 2] ?? 0;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return [maxX - minX, maxZ - minZ];
}
// Select the facial support once per batch. Only substitute a connected scan patch with
// comparable width/height and a better bidirectional fit to the cervical arc.
export function chooseVeneerSource(input: VeneerSources): Float32Array {
  if (input.margin.length === 0 || input.observed === null) {
    return input.filled;
  }
  function evaluate(
    source: Float32Array,
  ): {
    width: number;
    height: number;
    within: number;
    pending: number;
    worst: number;
    complete: boolean;
  } | null {
    const shell = veneerFromTriangles(source, 0.4);
    if (shell === null) {
      return null;
    }
    const cover = measureMeshMargin(input.margin, shell, new Matrix4(), input.marginBreaks);
    if (cover === null) {
      return null;
    }
    const [width, height] = extents(shell);
    return {
      width,
      height,
      within: cover.within,
      pending: cover.pendingMm,
      worst: cover.upperBoundMm,
      complete: cover.complete,
    };
  }
  const filled = evaluate(input.filled);
  if (filled?.complete === true) {
    return input.filled;
  }
  const observed = evaluate(input.observed);
  if (observed === null) {
    return input.filled;
  }
  if (
    filled === null ||
    (observed.width >= filled.width * 0.85 &&
      observed.height >= filled.height * 0.85 &&
      (observed.complete ||
        (observed.worst < filled.worst &&
          observed.pending <= filled.pending &&
          observed.within >= filled.within)))
  ) {
    return input.observed;
  }
  return input.filled;
}
