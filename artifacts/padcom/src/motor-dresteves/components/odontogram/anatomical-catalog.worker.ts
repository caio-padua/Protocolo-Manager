import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { catalogCrown } from "./anatomical-crown";
import { packLayer } from "./atlas-transfer";

export type CatalogJob = { tooth: number; model: ArrayBuffer };

async function prepare(job: CatalogJob): Promise<void> {
  const scene = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(job.model, "");
  const crown = catalogCrown(scene.scene, job.tooth);
  if (crown === null) {
    self.postMessage(null, { transfer: [] });
    return;
  }
  const data = packLayer(crown);
  const transfer: Array<Transferable> = [data.positions.buffer, data.normals.buffer];
  if (data.colors !== null) {
    transfer.push(data.colors.buffer);
  }
  if (data.index !== null) {
    transfer.push(data.index.buffer);
  }
  self.postMessage(data, { transfer });
}

self.addEventListener("message", (event: MessageEvent<CatalogJob>): void => {
  void prepare(event.data).catch((): void => {
    self.postMessage(null, { transfer: [] });
  });
});
