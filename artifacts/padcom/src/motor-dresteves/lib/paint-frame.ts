/** Size the AI image model works in; captures are padded to it so it never reframes the arch. */
export const PAINT_SIZE = { width: 1536, height: 1024 } as const;

export type Box = { x: number; y: number; width: number; height: number };

/**
 * Centres a capture inside the AI frame without stretching it.
 * @param width - Capture width in pixels.
 * @param height - Capture height in pixels.
 * @returns Where the capture sits inside PAINT_SIZE.
 */
export function fitBox(width: number, height: number): Box {
  const scale = Math.min(PAINT_SIZE.width / width, PAINT_SIZE.height / height);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  return { x: Math.round((PAINT_SIZE.width - w) / 2), y: Math.round((PAINT_SIZE.height - h) / 2), width: w, height: h };
}
