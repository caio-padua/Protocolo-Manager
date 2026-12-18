import { chooseVeneerSource } from "./veneer-margin-fit";
import type { VeneerSources } from "./veneer-margin-fit";
import { veneerFromTriangles, veneerProfiles } from "./scan-restorations";
import type { SolidMesh } from "./tooth-reconstruction";

self.addEventListener("message", (event: MessageEvent<VeneerSources>): void => {
  const source = chooseVeneerSource(event.data);
  const batch = new Map<number, SolidMesh | null>();
  const buffers: Array<Transferable> = [];
  for (const profile of veneerProfiles) {
    const mesh = veneerFromTriangles(source, profile.thicknessMm);
    batch.set(profile.thicknessMm, mesh);
    if (mesh !== null) { buffers.push(mesh.positions.buffer, mesh.index.buffer); }
  }
  self.postMessage(batch, { transfer: buffers });
});
