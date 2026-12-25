import type { Mesh, BufferGeometry, Matrix4, Object3D } from "three";
import type { ViewCamera } from "./tissue-projection";

/** True only when the mesh and every parent group are visible in the current clinical view.
 * @param object Mesh or group to inspect.
 * @returns Whether the complete object hierarchy is visible.
 */
export function hierarchyVisible(object: Object3D | null): boolean {
  let current = object;
  while (current !== null) {
    if (!current.visible) { return false; }
    current = current.parent;
  }
  return true;
}

/** Captures the exact per-tooth segmentation visible in the current arch camera. */
export type ScanFrames = { photo: string; segmentation: string; camera: ViewCamera };
export type ScanMaskCapture = () => ScanFrames | null;

/** Captures the registered STL surfaces with their own lights and materials.
 * @param scene - Visible planning scene.
 * @param surfaces - Meshes registered from the original scan.
 * @param snapshot - Synchronous camera capture.
 * @returns The source image with all planning hardware excluded.
 */
export function captureSurfaces(scene: Object3D, surfaces: ReadonlySet<Object3D>, snapshot: () => string): string {
  const excluded: Array<Object3D> = [];
  scene.traverse((object): void => {
    if (("geometry" in object || "isSprite" in object) && object.visible && !surfaces.has(object)) {
      excluded.push(object);
      object.visible = false;
    }
  });
  try { return snapshot(); } finally {
    for (const mesh of excluded) { mesh.visible = true; }
  }
}
export type ScanMaskSource = {
  mesh: Mesh;
  geometry: BufferGeometry;
  matrixWorld: Matrix4;
  updateWorldMatrix: (updateParents: boolean, updateChildren: boolean) => void;
  isVisible: () => boolean;
  faceTooth: Uint8Array;
  jaw: "upper" | "lower";
  faces: Uint32Array;
  positions: Float32Array;
};
/** One saved painted view to project back onto the mesh. */
export type PaintedView = { image: HTMLImageElement; camera: ViewCamera };
export type ProjectionResult = { faces: number; gum: number; tooth: number; cervical: number };
export type TissueProjector = (views: ReadonlyArray<PaintedView>, toothColor: string) => ProjectionResult | null;
export type ScanMaskCaptureRef = { current: ScanMaskCapture | null; sources: Map<string, ScanMaskSource>; project?: TissueProjector | null };
