import core from "@/motor-dresteves/assets/models/dental-core-v2.glb.asset.json";
import neurovascular from "@/motor-dresteves/assets/models/dental-neurovascular.glb.asset.json";
import frames from "@/motor-dresteves/lib/tooth-frames.json";
import { Matrix4, Vector3 } from "three";

type AssetPointer = { url: string };
const toothAssets = import.meta.glob<AssetPointer>("../../assets/anatomy-v2/tooth-*.glb.asset.json", { eager: true, import: "default" });

export const coreModelUrl: string = core.url;
export const neurovascularModelUrl: string = neurovascular.url;

/** ALTERAÇÃO LOCAL (ver ORIGEM.json): fonte injetável dos GLB por dente (Manager: armazenamento privado por clínica; testes: arquivo local). */
export const fonteDeModelo: { bytes: ((id: number) => Promise<ArrayBuffer | null>) | null } = { bytes: null };

export function toothModelUrl(id: number): string | null {
  const entry = Object.entries(toothAssets).find(([path]) => path.endsWith(`tooth-${String(id)}.glb.asset.json`));
  return entry === undefined ? null : entry[1].url;
}

type Frame = { origin: Array<number>; axis: Array<number>; mesial: Array<number>; buccal: Array<number>; apex: Array<number>; extract: number };

function frameOf(id: number): Frame | null {
  const entry = Object.entries(frames).find(([key]) => key === String(id));
  return entry === undefined ? null : entry[1];
}

function vec(values: Array<number>): Vector3 {
  return new Vector3(values[0] ?? 0, values[1] ?? 0, values[2] ?? 0);
}

// Matriz que leva o dente real à pose de atlas: coroa para +Y, vestibular para +Z, centro na origem.
export function toothPose(id: number): Matrix4 {
  const frame = frameOf(id);
  if (frame === null) { return new Matrix4(); }
  const y = vec(frame.axis).normalize();
  const z = vec(frame.buccal).sub(y.clone().multiplyScalar(vec(frame.buccal).dot(y))).normalize();
  const x = new Vector3().crossVectors(y, z).normalize();
  const center = vec(frame.origin).add(vec(frame.apex)).multiplyScalar(0.5);
  const basis = new Matrix4().makeBasis(x, y, z).invert();
  return basis.multiply(new Matrix4().makeTranslation(-center.x, -center.y, -center.z));
}

// Direção em que o dente sai do alvéolo (do colo para a coroa) e a distância.
export type Extraction = { direction: Vector3; distance: number };

export function extractionOf(id: number): Extraction {
  const frame = frameOf(id);
  if (frame === null) { return { direction: new Vector3(0, 1, 0), distance: 2 }; }
  return { direction: vec(frame.axis).normalize(), distance: frame.extract };
}

const ROOT_MM = [0, 13, 13, 16, 14, 14, 13, 13, 12];

/** Cervical centre, crown direction and model units per millimetre of one atlas tooth. */
export type ToothSite = { origin: Vector3; axis: Vector3; unitsPerMm: number; rootMm: number };

export function toothSite(id: number): ToothSite | null {
  const frame = frameOf(id);
  if (frame === null) { return null; }
  const origin = vec(frame.origin);
  const rootMm = ROOT_MM[id % 10] ?? 13;
  return { origin, axis: vec(frame.axis).normalize(), unitsPerMm: origin.distanceTo(vec(frame.apex)) / rootMm, rootMm };
}
