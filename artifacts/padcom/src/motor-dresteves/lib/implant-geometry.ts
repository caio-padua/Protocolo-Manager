import { LatheGeometry, Vector2 } from "three";
import type { BufferGeometry } from "three";

const PITCH = 0.6;

/**
 * Builds the osseous fixture in millimetres with the platform at Y=0.
 * Tilt is baked before clipping the platform, so no threaded vertex enters Y>0.
 * @param form - Catalog fixture form.
 * @param diameter - Fixture diameter in millimetres.
 * @param length - Fixture length in millimetres.
 * @param tilt - Signed tilt in radians.
 * @returns Fixture geometry entirely on the osseous side of the platform.
 */
export function implantFixtureGeometry(form: string, diameter: number, length: number, tilt: number): BufferGeometry {
  const radius = diameter / 2;
  const points: Array<Vector2> = [new Vector2(0, -length), new Vector2(radius * 0.42, -length)];
  if (form === "basal") {
    for (let y = -length; y < 0; y += 0.2) {
      const disc = Math.abs(y + length * 0.8) < 0.35 || Math.abs(y + length * 0.55) < 0.35;
      points.push(new Vector2(disc ? radius : radius * 0.42, y));
    }
  } else {
    for (let y = -length + 0.4; y < -0.3; y += PITCH / 2) {
      const progress = (y + length) / length;
      const core = form === "conico" ? radius * (0.58 + 0.28 * progress) : radius * 0.8;
      const thread = form === "conico" ? radius * (0.7 + 0.3 * progress) : radius;
      points.push(new Vector2(core, y), new Vector2(core + (thread - core) * 0.7, y + PITCH * 0.15), new Vector2(thread, y + PITCH * 0.25), new Vector2(core + (thread - core) * 0.7, y + PITCH * 0.35));
    }
  }
  points.push(new Vector2(radius * 0.9, -0.3), new Vector2(radius * 0.96, -0.12), new Vector2(radius * 0.92, 0), new Vector2(0, 0));
  const geometry = new LatheGeometry(points, 128).rotateZ(tilt);
  const position = geometry.getAttribute("position");
  for (let v = 0; v < position.count; v += 1) { position.setY(v, Math.min(0, position.getY(v))); }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Circular at the fixture, elliptical at the crown: no global scaling of the titanium screw.
 * @param platformRadius - Fixture neck radius in millimetres.
 * @param height - Transmucosal height in millimetres.
 * @param radii - Crown half-width and half-depth in the implant's X/Z plane.
 * @returns Closed emergence collar with the crown's elliptical proportions.
 */
export function implantCollarGeometry(platformRadius: number, height: number, radii: readonly [number, number]): BufferGeometry {
  const mean = Math.sqrt(radii[0] * radii[1]);
  const points: Array<Vector2> = [new Vector2(0, 0)];
  for (let i = 0; i <= 16; i += 1) {
    const t = i / 16;
    const flare = t * t * (3 - 2 * t) * 0.35 + t * t * 0.65;
    points.push(new Vector2(platformRadius + (mean - platformRadius) * flare, t * height));
  }
  points.push(new Vector2(0, height));
  const geometry = new LatheGeometry(points, 96);
  const position = geometry.getAttribute("position");
  for (let v = 0; v < position.count; v += 1) {
    const t = height > 0 ? position.getY(v) / height : 0;
    const flare = t * t * (3 - 2 * t) * 0.35 + t * t * 0.65;
    const radius = platformRadius + (mean - platformRadius) * flare;
    position.setX(v, position.getX(v) * (platformRadius + (radii[0] - platformRadius) * flare) / radius);
    position.setZ(v, position.getZ(v) * (platformRadius + (radii[1] - platformRadius) * flare) / radius);
  }
  geometry.computeVertexNormals();
  return geometry;
}
