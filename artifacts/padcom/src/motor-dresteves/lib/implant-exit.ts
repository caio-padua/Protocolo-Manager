import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import type { BufferGeometry } from "three";
import type { AnatomicalImplantSeat, Point3 } from "@/motor-dresteves/lib/implant-placement";

/**
 * Finds the last intersection of the implant axis with the supplied crown surface.
 * @param crown - Crown surface in normalized tooth coordinates.
 * @param seat - Implant seat in those same coordinates.
 * @returns Surface exit point in millimetres, or null when the axis misses the crown.
 */
export function implantAxisExit(crown: BufferGeometry, seat: AnatomicalImplantSeat): Point3 | null {
  const direction = new Vector3(...seat.axis);
  if (direction.lengthSq() < 1e-12) { return null; }
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const mesh = new Mesh(crown, material);
  mesh.updateMatrixWorld();
  const ray = new Raycaster(new Vector3(...seat.platform), direction.normalize());
  const hits = ray.intersectObject(mesh, false);
  material.dispose();
  const last = hits.at(-1);
  return last === undefined ? null : [last.point.x, last.point.y, last.point.z];
}
