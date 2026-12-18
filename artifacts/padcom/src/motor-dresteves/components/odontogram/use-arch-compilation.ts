import { useProcessing } from "./processing-activity";
import { useEffect, useState } from "react";
import type { BufferGeometry } from "three";
import type { ArchCompilation, CompileMessage, ScanJob } from "@/motor-dresteves/lib/arch-compiler";
import type { SimJaw } from "@/motor-dresteves/lib/scan-simulation";

type Loaded = {
  geometry: BufferGeometry;
  jaw: SimJaw;
  gumLine: number;
  result: ArchCompilation | Error;
};

// A worker belongs to one exact scan/threshold pair and is stopped on replacement.
export function useArchCompilation(
  geometry: BufferGeometry | null,
  jaw: SimJaw,
  gumLine: number,
  reviewed?: Uint8Array,
): ArchCompilation | null {
  const begin = useProcessing();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect((): (() => void) => {
    setLoaded(null);
    if (geometry === null) {
      return (): void => {};
    }
    const worker = new Worker(new URL("../../lib/arch-compiler.worker.ts", import.meta.url), {
      type: "module",
    });
    const report = begin("split", 6);
    const receive = (event: MessageEvent<CompileMessage>): void => {
      if (event.data.kind === "phase") {
        report(event.data.completed);
        return;
      }
      setLoaded({ geometry, jaw, gumLine, result: event.data.data });
      report();
      worker.terminate();
    };
    const fail = (): void => {
      report();
      setLoaded({
        geometry,
        jaw,
        gumLine,
        result: new Error("Falha ao preparar a visualização. Reabra o exame."),
      });
      worker.terminate();
    };
    worker.addEventListener("message", receive);
    worker.addEventListener("error", fail);
    const positions = Float32Array.from(geometry.getAttribute("position").array);
    const normals = Float32Array.from(geometry.getAttribute("normal").array);
    const job: ScanJob = { positions, normals, jaw, gumLine };
    if (reviewed !== undefined) { job.reviewed = reviewed; }
    worker.postMessage(job, [positions.buffer, normals.buffer]);
    return (): void => {
      report();
      worker.removeEventListener("message", receive);
      worker.removeEventListener("error", fail);
      worker.terminate();
    };
  }, [geometry, jaw, gumLine, begin, reviewed]);
  if (
    loaded === null ||
    loaded.geometry !== geometry ||
    loaded.jaw !== jaw ||
    loaded.gumLine !== gumLine
  ) {
    return null;
  }
  if (loaded.result instanceof Error) {
    throw loaded.result;
  }
  return loaded.result;
}
