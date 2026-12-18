import { chooseVeneerSource } from "@/motor-dresteves/lib/veneer-margin-fit";
import type { VeneerSources } from "@/motor-dresteves/lib/veneer-margin-fit";
import type { BufferGeometry } from "three";
import { useEffect, useMemo, useState } from "react";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { crownFromSurface, extractScanCrown } from "@/motor-dresteves/lib/scan-crown";
import type { ScanCrown } from "@/motor-dresteves/lib/scan-crown";
import type { SolidMesh, ToothFrame } from "@/motor-dresteves/lib/tooth-reconstruction";
import { toLocal } from "@/motor-dresteves/lib/tooth-reconstruction";
import { finishScanSurface } from "@/motor-dresteves/lib/scan-surface-finish";
import { cutPlan } from "@/motor-dresteves/lib/tooth-contact";
import { moldWindow, robustExtent } from "@/motor-dresteves/lib/tooth-fill";
import type { MoldWindow } from "@/motor-dresteves/lib/tooth-fill";
import { cachedAtlasTooth, rememberBuilt } from "./atlas-crown-geometry";
import { unpackLayer } from "./atlas-transfer";
import type { AtlasJob, AtlasReply } from "./atlas-transfer";
import { fonteDeModelo, toothModelUrl } from "./anatomy-assets";
import type { JawScan } from "./real-tooth";
import { crownEmergenceOutline, implantSeatFromCervical } from "@/motor-dresteves/lib/implant-placement";
import type { AnatomicalImplantSeat, Point3 } from "@/motor-dresteves/lib/implant-placement";
import { adjustedImplantSeat, estimateCrownAxis } from "@/motor-dresteves/lib/implant-fit";
import { implantAxisExit } from "@/motor-dresteves/lib/implant-exit";
import type { ImplantAdjustment } from "@/motor-dresteves/lib/implants";
import {
  enamelTriangles,
  veneerFromTriangles,
  veneerProfiles,
} from "@/motor-dresteves/lib/scan-restorations";

export type Prepared = { crown: ScanCrown; finish: ReturnType<typeof finishScanSurface> };
/** Per-scan cache: a tooth is extracted and finished once, so later clicks show it at once. */
const preparedCache = new WeakMap<JawScan, Map<number, Prepared | null>>();
const filledCache = new WeakMap<JawScan, Map<number, Promise<BufferGeometry | null>>>();

const seats = new WeakMap<BufferGeometry, AnatomicalImplantSeat>();
type Profiles = Map<number, SolidMesh | null>;
type ProfileCache = {
  entries: Map<number, Promise<Profiles>>;
  sizes: Map<number, number>;
  bytes: number;
};
const profiles = new WeakMap<JawScan, ProfileCache>();
const PROFILE_BUDGET = 32 * 1024 * 1024;

function veneerSources(crown: BufferGeometry, scan: JawScan, tooth: number): VeneerSources {
  const filled = enamelTriangles(crown);
  const body = scan.bodies.get(tooth);
  const inspection = scan.inspections?.get(tooth);
  const seam = inspection?.margin;
  const prepared = body === undefined ? null : preparedTooth(scan, tooth, body.solid.frame);
  if (body === undefined || prepared === null || seam === undefined || seam.length === 0) {
    return { filled, observed: null, margin: [] };
  }
  const local = toLocal(seam.flat(), body.solid.frame);
  const margin = seam.map((_, i): [number, number, number] => [
    local[3 * i] ?? 0,
    local[3 * i + 1] ?? 0,
    (local[3 * i + 2] ?? 0) - prepared.crown.baseZ,
  ]);
  return {
    filled,
    observed: Float32Array.from(prepared.crown.geometry.getAttribute("position").array),
    margin,
    marginBreaks: inspection?.marginBreaks,
  };
}
function buildProfiles(input: VeneerSources): Promise<Profiles> {
  return new Promise((resolve, reject): void => {
    const worker = new Worker(new URL("../../lib/veneer-profiles.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.addEventListener(
      "message",
      (event: MessageEvent<Profiles>): void => {
        worker.terminate();
        resolve(event.data);
      },
      { once: true },
    );
    worker.addEventListener(
      "error",
      (): void => {
        worker.terminate();
        reject(new Error("Falha ao preparar as lentes."));
      },
      { once: true },
    );
    worker.postMessage(
      input,
      input.observed === null
        ? [input.filled.buffer]
        : [input.filled.buffer, input.observed.buffer],
    );
  });
}

/**
 * Shared normalized scan seat; arch placement restores the crown's baseZ separately.
 * @param scan - Segmented jaw.
 * @param tooth - FDI tooth.
 * @param filledCrown - Same filled crown used by the panel, never a different scan shell.
 * @param adjustment - Optional translation and inclination in tooth coordinates.
 * @returns Cervical implant seat in the same frame as the filled crown, or null.
 */
export function scanImplantSeat(
  scan: JawScan,
  tooth: number,
  filledCrown: BufferGeometry,
  adjustment?: ImplantAdjustment,
): AnatomicalImplantSeat | null {
  const body = scan.bodies.get(tooth);
  if (body === undefined) {
    return null;
  }
  const prepared = preparedTooth(scan, tooth, body.solid.frame);
  if (prepared === null) {
    return null;
  }
  const saved = seats.get(filledCrown);
  if (saved !== undefined) {
    return adjustedImplantSeat(saved, adjustment);
  }
  const outline = crownEmergenceOutline(
    filledCrown.getAttribute("position").array,
    prepared.crown.height,
  );
  const estimate = estimateCrownAxis(
    filledCrown.getAttribute("position").array,
    prepared.crown.height,
  );
  const seat = implantSeatFromCervical(
    estimate?.center ?? outline.center,
    estimate?.axis ?? [0, 0, 1],
    body.solid.cervicalRadius,
  );
  if (seat === null) {
    return null;
  }
  const base = { ...seat, emergenceRadiiMm: outline.radii };
  seats.set(filledCrown, base);
  return adjustedImplantSeat(base, adjustment);
}

export function preparedTooth(scan: JawScan, tooth: number, frame: ToothFrame): Prepared | null {
  let teeth = preparedCache.get(scan);
  if (teeth === undefined) {
    teeth = new Map();
    preparedCache.set(scan, teeth);
  }
  const cached = teeth.get(tooth);
  if (cached !== undefined) {
    return cached;
  }
  const surface = scan.surfaces?.get(tooth);
  const crown =
    surface === undefined
      ? extractScanCrown(
          scan.geometry.getAttribute("position").array,
          scan.seg.faceTooth,
          tooth,
          frame,
        )
      : crownFromSurface(surface, frame);
  const result = crown === null ? null : { crown, finish: finishScanSurface(crown.geometry) };
  teeth.set(tooth, result);
  return result;
}

/**
 * Scan points allowed to shape the crown: tight towards a touching neighbour, free on a terminal side.
 * @param scan - Segmented jaw.
 * @param tooth - FDI tooth.
 * @param frame - Tooth frame.
 * @param crownGeometry - Scan crown in the tooth frame.
 * @returns Mesiodistal window in the tooth frame.
 */
export function windowFor(
  scan: JawScan,
  tooth: number,
  frame: ToothFrame,
  crownGeometry: ReturnType<typeof finishScanSurface>["geometry"],
): MoldWindow {
  const plan = cutPlan(tooth, new Set(scan.bodies.keys()));
  const positions = crownGeometry.getAttribute("position").array;
  const rough = robustExtent(positions, 0);
  const centre = (rough[0] + rough[1]) / 2;
  const side = (neighbour: number | null): number | null => {
    const site = scan.seg.sites.find((entry): boolean => entry.tooth === neighbour);
    if (site === undefined) {
      return null;
    }
    return (toLocal(site.position, frame)[0] ?? 0) - centre;
  };
  const mesialOffset = side(plan.mesial.tooth);
  const distalOffset = side(plan.distal.tooth);
  let mesialSign: 1 | -1 = 1;
  if (mesialOffset !== null) {
    mesialSign = mesialOffset >= 0 ? 1 : -1;
  } else if (distalOffset !== null) {
    mesialSign = distalOffset >= 0 ? -1 : 1;
  }
  const mesialTouching = plan.mesial.contact === "touching";
  const distalTouching = plan.distal.contact === "touching";
  // Do lado com vizinho, os últimos pontos costumam ser a casca do dente ao lado: corte mais justo.
  const plusTouching = mesialSign === 1 ? mesialTouching : distalTouching;
  const minusTouching = mesialSign === 1 ? distalTouching : mesialTouching;
  const extent: [number, number] = [
    robustExtent(positions, 0, minusTouching ? 0.07 : 0.02, 0.5)[0],
    robustExtent(positions, 0, 0.5, plusTouching ? 0.93 : 0.98)[1],
  ];
  return moldWindow(extent, mesialSign, mesialTouching, distalTouching, positions);
}

/**
 * The same filled crown the isolated-tooth panel shows, built outside the 3D view
 * (for the prosthetist's veneer STL).
 * @param scan - Segmented patient jaw.
 * @param tooth - FDI tooth number.
 * @returns Filled crown in the tooth frame, or null when the tooth or its model is missing.
 */
async function buildFilledCrown(scan: JawScan, tooth: number): Promise<BufferGeometry | null> {
  const body = scan.bodies.get(tooth);
  const injetado = fonteDeModelo.bytes === null ? null : await fonteDeModelo.bytes(tooth);
  const url = injetado === null ? toothModelUrl(tooth) : "injetado";
  if (body === undefined || url === null) {
    return null;
  }
  const prepared = preparedTooth(scan, tooth, body.solid.frame);
  if (prepared === null) {
    return null;
  }
  const window = windowFor(scan, tooth, body.solid.frame, prepared.finish.geometry);
  if (typeof Worker !== "undefined") {
    let model: ArrayBuffer;
    if (injetado === null) {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error("Modelo do dente indisponível.");
      }
      model = await response.arrayBuffer();
    } else {
      model = injetado.slice(0);
    }
    const scanPoints = Float32Array.from(prepared.finish.geometry.getAttribute("position").array);
    const job: AtlasJob = { tooth, model, scanPoints, window, height: prepared.crown.height };
    return new Promise((resolve, reject): void => {
      const worker = new Worker(new URL("./atlas-fit.worker.ts", import.meta.url), {
        type: "module",
      });
      const fail = (): void => {
        worker.terminate();
        reject(new Error("Falha ao adaptar o atlas ao escaneamento."));
      };
      worker.addEventListener("error", fail, { once: true });
      worker.addEventListener(
        "message",
        (e: MessageEvent<AtlasReply | "invalid-model">): void => {
          const data = e.data;
          worker.terminate();
          if (data === "invalid-model") {
            fail();
            return;
          }
          const built =
            data === null
              ? null
              : {
                  crown: unpackLayer(data.crown),
                  root: data.root === null ? null : unpackLayer(data.root),
                  canal: data.canal === null ? null : unpackLayer(data.canal),
                };
          resolve(rememberBuilt(prepared.finish.geometry, built)?.crown ?? null);
        },
        { once: true },
      );
      worker.postMessage(job, [model, scanPoints.buffer]);
    });
  }
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = injetado === null ? await loader.loadAsync(url) : await loader.parseAsync(injetado.slice(0), "");
  const built = cachedAtlasTooth(
    gltf.scene,
    tooth,
    prepared.finish.geometry,
    prepared.crown.height,
    window,
  );
  return built?.crown ?? null;
}

/**
 * One pending/completed filled crown per scan and FDI for preview and export.
 * @param scan - Segmented patient jaw.
 * @param tooth - FDI number.
 * @returns Cached normalized filled crown, or null when unavailable.
 */
export function loadFilledCrown(scan: JawScan, tooth: number): Promise<BufferGeometry | null> {
  let teeth = filledCache.get(scan);
  if (teeth === undefined) {
    teeth = new Map();
    filledCache.set(scan, teeth);
  }
  const existing = teeth.get(tooth);
  if (existing !== undefined) {
    return existing;
  }
  const pending = buildFilledCrown(scan, tooth).catch((): never => {
    teeth.delete(tooth);
    throw new Error("Não foi possível carregar o dente preenchido.");
  });
  teeth.set(tooth, pending);
  return pending;
}

/**
 * Uses the compiled solid seat in arch, isolated view and export; older scans use their filled atlas surface.
 * @param scan - Segmented jaw.
 * @param tooth - FDI number.
 * @param adjustment - Optional translation and inclination in tooth coordinates.
 * @returns Shared normalized implant seat, or null while its tooth is unavailable.
 */
export function useScanImplantSeat(
  scan: JawScan,
  tooth: number,
  adjustment?: ImplantAdjustment,
): AnatomicalImplantSeat | null {
  const compiled = scan.seats?.get(tooth);
  const [result, setResult] = useState<{
    scan: JawScan;
    tooth: number;
    crown: BufferGeometry;
  } | null>(null);
  useEffect((): (() => void) => {
    let active = true;
    if (compiled !== undefined) {
      return (): void => {
        active = false;
      };
    }
    void loadFilledCrown(scan, tooth)
      .then((crown): null => {
        if (active && crown !== null) {
          setResult({ scan, tooth, crown });
        }
        return null;
      })
      .catch((): void => {
        if (active) {
          setResult(null);
        }
      });
    return (): void => {
      active = false;
    };
  }, [scan, tooth, compiled]);
  const base = useMemo(
    (): AnatomicalImplantSeat | null =>
      compiled?.seat ??
      (result === null || result.scan !== scan || result.tooth !== tooth
        ? null
        : scanImplantSeat(scan, tooth, result.crown)),
    [compiled, result, scan, tooth],
  );
  return useMemo(
    (): AnatomicalImplantSeat | null =>
      base === null ? null : adjustedImplantSeat(base, adjustment),
    [base, adjustment],
  );
}

/**
 * Computes the current axis exit on the same filled crown used to seat the implant.
 * @param scan - Segmented jaw.
 * @param tooth - FDI tooth.
 * @param seat - Current adjusted implant seat.
 * @returns Exit point in normalized tooth millimetres, or null.
 */
export function useScanImplantExit(
  scan: JawScan,
  tooth: number,
  seat: AnatomicalImplantSeat | null,
): Point3 | null {
  const [result, setResult] = useState<{
    scan: JawScan;
    tooth: number;
    crown: BufferGeometry;
  } | null>(null);
  useEffect((): (() => void) => {
    let active = true;
    void loadFilledCrown(scan, tooth)
      .then((crown): null => {
        if (active && crown !== null) {
          setResult({ scan, tooth, crown });
        }
        return null;
      })
      .catch((): void => {
        if (active) {
          setResult(null);
        }
      });
    return (): void => {
      active = false;
    };
  }, [scan, tooth]);
  return useMemo(
    (): Point3 | null =>
      result === null || result.scan !== scan || result.tooth !== tooth || seat === null
        ? null
        : implantAxisExit(result.crown, seat),
    [result, scan, tooth, seat],
  );
}

/**
 * All three veneer paths use the filled crown; a failure never silently substitutes a scan shell.
 * @param scan - Segmented jaw.
 * @param tooth - FDI number.
 * @param thickness - Thickness in millimetres.
 * @param onCrown - Fired once when the filled surface is available.
 * @returns Shared veneer mesh in normalized tooth coordinates, or null.
 */
export async function loadScanVeneer(
  scan: JawScan,
  tooth: number,
  thickness: number,
  onCrown?: () => void,
): Promise<SolidMesh | null> {
  const crown = await loadFilledCrown(scan, tooth);
  if (crown === null) {
    return null;
  }
  onCrown?.();
  if (
    typeof Worker === "undefined" ||
    !veneerProfiles.some((p): boolean => p.thicknessMm === thickness)
  ) {
    return veneerFromTriangles(chooseVeneerSource(veneerSources(crown, scan, tooth)), thickness);
  }
  let cache = profiles.get(scan);
  if (cache === undefined) {
    cache = { entries: new Map(), sizes: new Map(), bytes: 0 };
    profiles.set(scan, cache);
  }
  const existing = cache.entries.get(tooth);
  if (existing !== undefined) {
    cache.entries.delete(tooth);
    cache.entries.set(tooth, existing);
    return (await existing).get(thickness) ?? null;
  }
  const pending = buildProfiles(veneerSources(crown, scan, tooth));
  cache.entries.set(tooth, pending);
  try {
    const batch = await pending;
    let bytes = 0;
    for (const mesh of batch.values()) {
      if (mesh !== null) {
        bytes += mesh.positions.byteLength + mesh.index.byteLength;
      }
    }
    cache.sizes.set(tooth, bytes);
    cache.bytes += bytes;
    for (const id of cache.entries.keys()) {
      if (cache.bytes <= PROFILE_BUDGET) {
        break;
      }
      const size = cache.sizes.get(id);
      if (size === undefined) {
        continue;
      }
      cache.entries.delete(id);
      cache.sizes.delete(id);
      cache.bytes -= size;
    }
    return batch.get(thickness) ?? null;
  } catch (error) {
    cache.entries.delete(tooth);
    throw error;
  }
}

// Warm one tooth at a time and yield between teeth. Failed models can be retried on demand.
export function warmScan(scan: JawScan): () => void {
  let cancelled = false;
  let timer = 0;
  const ids = [...scan.bodies.keys()];
  const next = async (): Promise<void> => {
    const tooth = ids.shift();
    if (
      cancelled ||
      tooth === undefined ||
      (profiles.get(scan)?.bytes ?? 0) >= PROFILE_BUDGET * 0.9
    ) {
      return;
    }
    try {
      const crown = await loadFilledCrown(scan, tooth);
      if (cancelled) {
        return;
      }
      if (crown !== null) {
        await loadScanVeneer(scan, tooth, 0.4);
      }
    } finally {
      if (!cancelled) {
        schedule();
      }
    }
  };
  const schedule = (): void => {
    timer = window.setTimeout((): void => {
      void next().catch((): null => null);
    }, 32);
  };
  schedule();
  return (): void => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}
