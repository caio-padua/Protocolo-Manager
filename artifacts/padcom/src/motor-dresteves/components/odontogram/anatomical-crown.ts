import { Box3, Vector3, Mesh, MeshBasicMaterial, DoubleSide, Quaternion, Raycaster } from "three";
import type { BufferGeometry, Object3D } from "three";
import { closedCrown } from "@/motor-dresteves/lib/basal-cap";
import type { AnatomicalImplantSeat } from "@/motor-dresteves/lib/implant-placement";
import { crownEmergenceOutline, PLATFORM_BELOW_CEJ_MM } from "@/motor-dresteves/lib/implant-placement";
import { crownSize } from "@/motor-dresteves/lib/implants";
import { buildAtlasTooth } from "./atlas-crown-geometry";

// The reference is the same outer enamel used for a fitted tooth. No invented
// sample surface is allowed to pull its cusp tips, grooves or incisal edge.
export function catalogCrown(scene: Object3D, tooth: number): BufferGeometry | null {
  const { width, height } = crownSize(tooth);
  const built = buildAtlasTooth(scene, tooth, null, height, { minX: -width / 2, maxX: width / 2 });
  if (built === null) {
    return null;
  }
  built.root?.dispose();
  built.canal?.dispose();
  return built.crown;
}

export function crownExtent(geometry: BufferGeometry): Vector3 | null {
  const p = geometry.getAttribute("position");
  if (p === undefined || p.itemSize !== 3 || p.count < 4) {
    return null;
  }
  const box = new Box3();
  const point = new Vector3();
  for (let i = 0; i < p.count; i++) {
    box.expandByPoint(point.fromBufferAttribute(p, i));
  }
  const extent = box.getSize(new Vector3());
  return extent.toArray().every((value): boolean => Number.isFinite(value) && value > 0)
    ? extent
    : null;
}

// Both sources are in a right-handed tooth frame. Mirror mesiodistally
// only, never labial to palatal. Reversing each face restores outward normals.
// Translation to the receiving site is independent of fixture adjustments.
export function fitCrown(
  geometry: BufferGeometry,
  width: number,
  depth: number,
  height: number,
  mirror: boolean,
  pivot: Vector3,
): BufferGeometry | null {
  const size = crownExtent(geometry);
  if (
    size === null ||
    geometry.index === null ||
    ![width, depth, height].every((v): boolean => Number.isFinite(v) && v > 0)
  ) {
    return null;
  }
  const copy = geometry.clone();
  const index = copy.getIndex();
  if (index === null) {
    copy.dispose();
    return null;
  }
  copy.scale((mirror ? -width : width) / size.x, depth / size.y, height / size.z);
  if (mirror) {
    const data = index.array;
    for (let i = 0; i < data.length; i += 3) {
      const b = data[i + 1] ?? 0;
      data[i + 1] = data[i + 2] ?? 0;
      data[i + 2] = b;
    }
    index.needsUpdate = true;
  }
  copy.computeBoundingBox();
  const base = copy.boundingBox?.min.z ?? 0;
  copy.translate(0, 0, -base);
  const positions = copy.getAttribute("position");
  const outline = crownEmergenceOutline(positions.array, height);
  copy.translate(pivot.x - outline.center[0], pivot.y - outline.center[1], pivot.z);
  if (
    !closedCrown({
      positions: Float32Array.from(positions.array),
      index: Uint32Array.from(index.array),
    })
  ) {
    copy.dispose();
    return null;
  }
  copy.computeVertexNormals();
  copy.computeBoundingSphere();
  return copy;
}

export function mirrorCrown(
  geometry: BufferGeometry,
  width: number,
  depth: number,
  height: number,
  pivot: Vector3 = new Vector3(),
): BufferGeometry | null {
  return fitCrown(geometry, width, depth, height, true, pivot);
}

// Sample the basal side of a *new proposal*, along the unadjusted fixture
// direction. An enamel shell often has a scalloped basal tip below its centre.
// Setting the lowest vertex to zero then leaves the post visible in the middle.
// Keep the tip-facing plane fixed, stretch the basal side only up to the platform.
export function seatProposal(
  geometry: BufferGeometry,
  pivot: Vector3,
  seat?: AnatomicalImplantSeat,
): void {
  const axis = seat === undefined ? new Vector3(0, 0, 1) : new Vector3(...seat.axis).normalize();
  const p = geometry.getAttribute("position");
  const point = new Vector3();
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < p.count; i++) {
    const distance = point.fromBufferAttribute(p, i).sub(pivot).dot(axis);
    low = Math.min(low, distance);
    high = Math.max(high, distance);
  }
  if (!(high > 0.05) || axis.lengthSq() < 0.5) {
    return;
  }
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis);
  const reach = -low + PLATFORM_BELOW_CEJ_MM + 1;
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const surface = new Mesh(geometry, material);
  const ray = new Raycaster();
  let gap = 0;
  const radius = (seat?.emergenceRadiusMm ?? 2) * 0.5;
  for (let i = 0; i <= 8; i++) {
    const angle = (Math.PI * i) / 4;
    const r = i === 0 ? 0 : radius;
    const start = point
      .set(r * Math.cos(angle), -reach, r * Math.sin(angle))
      .applyQuaternion(turn)
      .add(pivot);
    ray.set(start, axis);
    const first = ray.intersectObject(surface, false)[0];
    if (first !== undefined) {
      gap = Math.max(gap, first.distance - reach);
    }
  }
  material.dispose();
  if (!(gap > 0) || gap >= high * 0.5) {
    return;
  }
  const clearance = PLATFORM_BELOW_CEJ_MM - 0.05;
  const stretch = Math.min((gap + 0.03) / (high - gap), (low + clearance) / (high - low));
  if (!(stretch > 0)) {
    return;
  }
  for (let i = 0; i < p.count; i++) {
    const t = point.fromBufferAttribute(p, i).sub(pivot).dot(axis);
    point.add(pivot).addScaledVector(axis, (t - high) * stretch);
    p.setXYZ(i, point.x, point.y, point.z);
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
