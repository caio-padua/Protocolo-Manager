import { BufferAttribute, BufferGeometry } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { buildAtlasTooth } from "./atlas-crown-geometry";
import { packLayer } from "./atlas-transfer";
import type { AtlasJob, AtlasReply } from "./atlas-transfer";

async function fit(job: AtlasJob): Promise<void> {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(job.model, "");
  const surface = new BufferGeometry();
  surface.setAttribute("position", new BufferAttribute(job.scanPoints, 3));
  const built = buildAtlasTooth(gltf.scene, job.tooth, surface, job.height, job.window);
  const reply: AtlasReply = built === null ? null : { crown: packLayer(built.crown), root: built.root === null ? null : packLayer(built.root), canal: built.canal === null ? null : packLayer(built.canal) };
  const buffers: Array<Transferable> = [];
  if (reply !== null) {
    for (const layer of [reply.crown, reply.root, reply.canal]) {
      if (layer === null) { continue; }
      buffers.push(layer.positions.buffer, layer.normals.buffer);
      if (layer.colors !== null) { buffers.push(layer.colors.buffer); }
      if (layer.index !== null) { buffers.push(layer.index.buffer); }
    }
  }
  self.postMessage(reply, { transfer: buffers });
}

self.addEventListener("message", (event: MessageEvent<AtlasJob>): void => {
  void fit(event.data).catch((): void => { self.postMessage("invalid-model", { transfer: [] }); });
});
