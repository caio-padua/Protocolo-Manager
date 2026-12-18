import { useEffect, useMemo, useState } from "react";
import type { BufferGeometry, Matrix4 } from "three";
import type { VeneerReform } from "@/motor-dresteves/lib/veneer-reform";
import { BASE_REFORM } from "@/motor-dresteves/lib/veneer-reform";
import { enamelTriangles, meshGeometry, veneerArchMatrix } from "@/motor-dresteves/lib/scan-restorations";
import type { JawScan } from "./real-tooth";
import { loadFilledCrown, loadScanVeneer, preparedTooth } from "./filled-tooth";
import { calculateLens } from "./lens-work";
import type { LensJob, LensReply } from "./lens-work";
import { useProcessing } from "./processing-activity";

export type DesignedLens = LensReply & { toArch: Matrix4 };
type LensRequest = {
  scan: JawScan;
  tooth: number;
  thickness: number | undefined;
  design: VeneerReform;
};
type Load = Promise<DesignedLens | null>;
const cases = new WeakMap<JawScan, Map<string, Load>>();
const waiting: Array<() => void> = [];
let running = 0;
const limit = 2;

function run(job: LensJob): Promise<LensReply> {
  if (typeof Worker === "undefined") {
    return Promise.resolve(calculateLens(job));
  }
  return new Promise((resolve, reject): void => {
    const worker = new Worker(new URL("./lens.worker.ts", import.meta.url), { type: "module" });
    const fail = (): void => {
      worker.terminate();
      clearTimeout(timer);
      reject(new Error("Não foi possível concluir a reforma."));
    };
    const timer = setTimeout(fail, 45_000);
    worker.addEventListener("error", fail, { once: true });
    worker.addEventListener("messageerror", fail, { once: true });
    worker.addEventListener(
      "message",
      (event: MessageEvent<LensReply>): void => {
        clearTimeout(timer);
        worker.terminate();
        resolve(event.data);
      },
      { once: true },
    );
    // The source belongs to the profile cache. Only transfer the private support copy.
    try {
      worker.postMessage(job, job.support === undefined ? [] : [job.support.buffer]);
    } catch {
      fail();
    }
  });
}

async function compute(
  scan: JawScan,
  tooth: number,
  thickness: number,
  design: VeneerReform,
): Load {
  const body = scan.bodies.get(tooth);
  if (body === undefined) {
    return null;
  }
  const prepared = preparedTooth(scan, tooth, body.solid.frame);
  if (prepared === null) {
    return null;
  }
  const toArch = veneerArchMatrix(body.matrix, prepared.crown.baseZ);
  if (running >= limit) {
    await new Promise<void>((resolve): void => {
      waiting.push(resolve);
    });
  } else {
    running += 1;
  }
  try {
    const source = await loadScanVeneer(scan, tooth, thickness);
    if (source === null) {
      return null;
    }
    const crown = design.wrap === 0 ? null : await loadFilledCrown(scan, tooth);
    const reply = await run({
      source,
      design,
      tooth,
      inspection: scan.inspections?.get(tooth),
      matrix: toArch.toArray(),
      support: crown === null ? undefined : enamelTriangles(crown),
    });
    return { ...reply, toArch };
  } finally {
    const next = waiting.shift();
    if (next === undefined) {
      running -= 1;
    } else {
      next();
    }
  }
}

export function loadDesignedLens(
  scan: JawScan,
  tooth: number,
  thickness: number,
  design: VeneerReform = BASE_REFORM,
): Load {
  const key = [tooth, thickness, design.mode, design.strength, design.contour, design.wrap].join(
    "/",
  );
  const cache = cases.get(scan) ?? new Map<string, Load>();
  cases.set(scan, cache);
  const cached = cache.get(key);
  if (cached !== undefined) {
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }
  const pending = compute(scan, tooth, thickness, design);
  cache.set(key, pending);
  const evict = (): void => {
    if (cache.get(key) === pending) {
      cache.delete(key);
    }
  };
  void pending
    .then((value): null => {
      if (value === null) {
        evict();
      }
      return null;
    })
    .catch(evict);
  if (cache.size > 20) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }
  return pending;
}

export function useDesignedLens(
  scan: JawScan,
  tooth: number,
  thickness: number | undefined,
  design: VeneerReform = BASE_REFORM,
): DesignedLens | null | undefined {
  const begin = useProcessing();
  const request = useMemo(
    (): LensRequest => ({
      scan,
      tooth,
      thickness,
      design,
    }),
    [scan, tooth, thickness, design],
  );
  const [result, setResult] = useState<{
    request: typeof request;
    value: DesignedLens | null;
  } | null>(null);
  useEffect((): (() => void) => {
    if (request.thickness === undefined) {
      return (): void => {};
    }
    let active = true;
    const report = begin("lens", 2);
    const mm = request.thickness;
    const schedule = window.setTimeout(
      (): void => {
        void loadDesignedLens(request.scan, request.tooth, mm, request.design)
          .then((value): null => {
            if (active) {
              setResult({ request, value });
            }
            return null;
          })
          .catch((): void => {
            if (active) {
              setResult({ request, value: null });
            }
          })
          .finally(report);
      },
      request.design.mode === "preserve" ? 0 : 65,
    );
    return (): void => {
      clearTimeout(schedule);
      active = false;
      report();
    };
  }, [begin, request]);
  return result?.request === request ? result.value : undefined;
}

export function useLensGeometry(lens: DesignedLens | null | undefined): BufferGeometry | null {
  const geometry = useMemo(
    (): BufferGeometry | null =>
      lens === null || lens === undefined ? null : meshGeometry(lens.mesh),
    [lens],
  );
  useEffect(
    (): (() => void) => (): void => {
      geometry?.dispose();
    },
    [geometry],
  );
  return geometry;
}
