export type ViewerAngles = { yaw: number; pitch: number };

export const DRAG_DEGREES_PER_PIXEL = 1.25;
export const ARROW_STEP_DEGREES = 10;
export const MIN_TOOTH_ZOOM = 0.55;
export const MAX_TOOTH_ZOOM = 2.5;

/**
 * Frames an arch in portrait or landscape without changing its geometry.
 * @param width - Viewport width.
 * @param height - Viewport height.
 * @param minimum - Default camera distance.
 * @param fieldOfView - Vertical camera angle in degrees.
 * @returns Initial camera distance, also used on reset.
 */
export function archCameraDistance(width: number, height: number, minimum: number, fieldOfView: number): number {
  const aspect = Math.max(width, 1) / Math.max(height, 1);
  return Math.max(minimum, 9 / (Math.tan(fieldOfView * Math.PI / 360) * aspect));
}

/**
 * Applies the whole pointer delta immediately, without velocity or inertia.
 * @param current - Current viewer angles in degrees.
 * @param dx - Horizontal pointer movement in pixels.
 * @param dy - Vertical pointer movement in pixels.
 * @returns The exact new angles, with pitch limited to ±90°.
 */
export function draggedAngles(current: ViewerAngles, dx: number, dy: number): ViewerAngles {
  return {
    yaw: current.yaw + dx * DRAG_DEGREES_PER_PIXEL,
    pitch: Math.max(-90, Math.min(90, current.pitch + dy * DRAG_DEGREES_PER_PIXEL)),
  };
}

/**
 * Applies one discrete keyboard step to the selected viewer.
 * @param current - Current viewer angles in degrees.
 * @param key - Keyboard key name.
 * @param step - Rotation step in degrees.
 * @returns The angles after one arrow-key step.
 */
export function arrowAngles(current: ViewerAngles, key: string, step = ARROW_STEP_DEGREES): ViewerAngles {
  if (key === "ArrowLeft") { return { ...current, yaw: current.yaw - step }; }
  if (key === "ArrowRight") { return { ...current, yaw: current.yaw + step }; }
  if (key === "ArrowUp") { return { ...current, pitch: Math.max(-90, current.pitch - step) }; }
  if (key === "ArrowDown") { return { ...current, pitch: Math.min(90, current.pitch + step) }; }
  return current;
}

/**
 * Zooms proportionally to the wheel delta, including trackpad pinches.
 * @param current - Current zoom multiplier.
 * @param deltaY - Wheel delta reported by the browser.
 * @param deltaMode - Browser unit: pixels, lines or pages.
 * @returns The new zoom multiplier, within the allowed limits.
 */
export function wheelZoom(current: number, deltaY: number, deltaMode = 0): number {
  const pixels = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 100 : 1);
  return Math.max(MIN_TOOTH_ZOOM, Math.min(MAX_TOOTH_ZOOM, current * Math.exp(-pixels * 0.0015)));
}
