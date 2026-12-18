import { BufferAttribute, BufferGeometry } from "three";
import type { MoldWindow } from "@/motor-dresteves/lib/tooth-fill";

export type LayerBuffers = {
  projected: boolean;
  enamelIndexCount: number | null;
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array | null;
  index: Uint32Array | null;
};
export type AtlasJob = {
  tooth: number;
  model: ArrayBuffer;
  scanPoints: Float32Array;
  height: number;
  window: MoldWindow;
};
export type AtlasReply = {
  crown: LayerBuffers;
  root: LayerBuffers | null;
  canal: LayerBuffers | null;
} | null;

export function packLayer(g: BufferGeometry): LayerBuffers {
  const color = g.getAttribute("color");
  const count = Number(g.userData["enamelIndexCount"]);
  return {
    projected: g.userData["projected"] === true,
    enamelIndexCount: Number.isSafeInteger(count) && count > 0 ? count : null,
    positions: Float32Array.from(g.getAttribute("position").array),
    normals: Float32Array.from(g.getAttribute("normal").array),
    colors: color === undefined ? null : Float32Array.from(color.array),
    index: g.index === null ? null : Uint32Array.from(g.index.array),
  };
}

export function unpackLayer(data: LayerBuffers): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(data.positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(data.normals, 3));
  if (data.colors !== null) {
    geometry.setAttribute("color", new BufferAttribute(data.colors, 3));
  }
  if (data.index !== null) {
    geometry.setIndex(new BufferAttribute(data.index, 1));
  }
  if (data.enamelIndexCount !== null) {
    geometry.userData["enamelIndexCount"] = data.enamelIndexCount;
  }
  if (data.projected) {
    geometry.userData["projected"] = true;
  }
  return geometry;
}
