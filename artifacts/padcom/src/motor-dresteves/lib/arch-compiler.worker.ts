import { compileScan } from "./arch-compiler";
import type { CompileMessage, ScanJob } from "./arch-compiler";

self.addEventListener("message", (event: MessageEvent<ScanJob>): void => {
  const result = compileScan(event.data, (completed): void => {
    const progress: CompileMessage = { kind: "phase", completed };
    self.postMessage(progress, { transfer: [] });
  });
  const buffers: Array<Transferable> = [result.seg.labels.buffer, result.seg.faceTooth.buffer];
  for (const part of result.parts) {
    buffers.push(part.faces.buffer, part.normals.buffer, part.positions.buffer);
  }
  for (const solid of result.solids.values()) {
    for (const mesh of [solid.crown, solid.full, solid.pulp]) {
      buffers.push(mesh.positions.buffer, mesh.index.buffer);
    }
  }
  const reply: CompileMessage = { kind: "done", data: result };
  self.postMessage(reply, { transfer: [...new Set(buffers)] });
});
