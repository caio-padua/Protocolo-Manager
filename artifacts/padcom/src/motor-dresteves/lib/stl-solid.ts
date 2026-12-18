import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import type { Matrix4 } from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";

/**
 * Reads STL triangles and welds matching positions for subsequent solid validation.
 * @param bytes - Binary or ASCII STL bytes.
 * @returns Indexed mesh in the original STL coordinates.
 */
export function solidFromStl(bytes: ArrayBuffer): SolidMesh {
  const input = new STLLoader().parse(bytes);
  const raw = new BufferGeometry();
  const positions = input.getAttribute("position");
  if (positions === undefined || positions.count < 12) { input.dispose(); throw new Error("STL sem triângulos suficientes."); }
  raw.setAttribute("position", new BufferAttribute(Float32Array.from(positions.array), 3));
  const welded = mergeVertices(raw, 1e-5);
  const index = welded.getIndex();
  if (index === null) { input.dispose(); raw.dispose(); welded.dispose(); throw new Error("Não foi possível indexar o STL."); }
  const result = { positions: Float32Array.from(welded.getAttribute("position").array), index: Uint32Array.from(index.array) };
  input.dispose(); raw.dispose(); welded.dispose();
  return result;
}

/**
 * Applies a matrix to a solid without modifying the source.
 * @param mesh - Input indexed solid.
 * @param matrix - Coordinate-frame transformation.
 * @returns Transformed copy.
 */
export function transformSolid(mesh: SolidMesh, matrix: Matrix4): SolidMesh {
  const output = new Float32Array(mesh.positions.length);
  const point = new Vector3();
  for (let i = 0; i < output.length; i += 3) {
    point.set(mesh.positions[i] ?? 0, mesh.positions[i + 1] ?? 0, mesh.positions[i + 2] ?? 0).applyMatrix4(matrix);
    output[i] = point.x; output[i + 1] = point.y; output[i + 2] = point.z;
  }
  return { positions: output, index: Uint32Array.from(mesh.index) };
}
