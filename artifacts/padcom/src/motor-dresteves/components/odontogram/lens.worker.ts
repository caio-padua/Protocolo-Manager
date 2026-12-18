import { calculateLens } from "./lens-work";
import type { LensJob } from "./lens-work";

self.addEventListener("message", (event: MessageEvent<LensJob>): void => {
  const reply = calculateLens(event.data);
  self.postMessage(reply, { transfer: [reply.mesh.positions.buffer, reply.mesh.index.buffer] });
});
