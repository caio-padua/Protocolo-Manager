import { useSyncExternalStore } from "react";
import { Vector3 } from "three";
import type { RehabSite } from "@/motor-dresteves/lib/arch-compiler";
import type { BufferGeometry } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { buccolingual } from "@/motor-dresteves/lib/arch-teeth";
import { PLATFORM_BELOW_CEJ_MM } from "@/motor-dresteves/lib/implant-placement";
import { crownSize } from "@/motor-dresteves/lib/implants";
import { jawLabels } from "@/motor-dresteves/lib/scan-marking";
import { toothFrame, toLocal } from "@/motor-dresteves/lib/tooth-reconstruction";
import { fonteDeModelo, toothModelUrl } from "./anatomy-assets";
import { catalogCrown, crownExtent, fitCrown, mirrorCrown, seatProposal } from "./anatomical-crown";
import type { CatalogJob } from "./anatomical-catalog.worker";
import { unpackLayer } from "./atlas-transfer";
import type { LayerBuffers } from "./atlas-transfer";
import { loadFilledCrown } from "./filled-tooth";
import type { JawScan } from "./real-tooth";

export type Proposal = {
  geometry: BufferGeometry;
  source: "own" | "mirror" | "atlas";
  sourceTooth: number;
};
type Resources = {
  filled: (scan: JawScan, id: number) => Promise<BufferGeometry | null>;
  atlas: (id: number) => Promise<BufferGeometry | null>;
};

async function decodeCatalog(tooth: number): Promise<BufferGeometry | null> {
  // ALTERAÇÃO LOCAL (ver ORIGEM.json): fonte injetável dos GLB por dente, igual a filled-tooth.
  const injetado = fonteDeModelo.bytes === null ? null : await fonteDeModelo.bytes(tooth);
  let model: ArrayBuffer;
  if (injetado !== null) {
    model = injetado.slice(0);
  } else {
    const url = toothModelUrl(tooth);
    if (url === null) {
      return null;
    }
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) {
      return null;
    }
    model = await response.arrayBuffer();
  }
  if (typeof Worker === "undefined") {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(model, "");
    return catalogCrown(gltf.scene, tooth);
  }
  return new Promise((resolve): void => {
    const worker = new Worker(new URL("./anatomical-catalog.worker.ts", import.meta.url), {
      type: "module",
    });
    const stop = (result: BufferGeometry | null): void => {
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };
    const fail = (): void => {
      stop(null);
    };
    const timer = setTimeout(fail, 20_000);
    worker.addEventListener("error", fail, { once: true });
    worker.addEventListener("messageerror", fail, { once: true });
    worker.addEventListener(
      "message",
      (event: MessageEvent<LayerBuffers | null>): void => {
        stop(event.data === null ? null : unpackLayer(event.data));
      },
      { once: true },
    );
    const job: CatalogJob = { tooth, model };
    worker.postMessage(job, [job.model]);
  });
}

// Only the immutable 32 reference meshes may outlive a case.
const models = new Map<number, Promise<BufferGeometry | null>>();
function reference(tooth: number): Promise<BufferGeometry | null> {
  const existing = models.get(tooth);
  if (existing !== undefined) {
    return existing;
  }
  const pending = decodeCatalog(tooth)
    .catch((): null => null)
    .then((g): BufferGeometry | null => {
      if (g === null) {
        models.delete(tooth);
      }
      return g;
    });
  models.set(tooth, pending);
  return pending;
}

// Triage geometry only. A segmented crown with suspect dimensions, little
// support or a flagged surface is not a reliable model for the opposite tooth.
export function usableCrown(scan: JawScan, tooth: number): boolean {
  return (
    (scan.inspections?.get(tooth)?.signals.length ?? 0) === 0 && presentCrown(scan, tooth)
  );
}

// The patient's own crown stays usable with surface wear or a local
// depression: only a missing, mislabelled or implausibly sized tooth is rejected.
export function presentCrown(scan: JawScan, tooth: number): boolean {
  const site = scan.seg.sites.find((entry): boolean => entry.tooth === tooth);
  const body = scan.bodies.get(tooth);
  const { height, width } = crownSize(tooth);
  return (
    site !== undefined &&
    body !== undefined &&
    !scan.seg.missing.includes(tooth) &&
    scan.inspections?.get(tooth)?.reviewLabel !== true &&
    site.volume >= 0.5 &&
    site.width >= width * 0.65 &&
    site.width <= width * 1.35 &&
    body.solid.crownHeight >= height * 0.55 &&
    body.solid.crownHeight <= height * 1.55
  );
}

type Listeners = Set<() => void>;
type AnchorState = { positions: Map<number, RehabSite>; listeners: Map<number, Listeners> };
const anchors = new WeakMap<JawScan, AnchorState>();

function anchorState(scan: JawScan): AnchorState {
  let state = anchors.get(scan);
  if (state === undefined) {
    state = { positions: new Map(), listeners: new Map() };
    anchors.set(scan, state);
  }
  return state;
}

export function crownSite(scan: JawScan, tooth: number): RehabSite | undefined {
  return (
    anchors.get(scan)?.positions.get(tooth) ??
    scan.planningSites?.find((s): boolean => s.tooth === tooth)
  );
}

// Invalidate just this proposal. Replacing scan would drop all draft and
// geometry caches and restart background preparation for the entire jaw.
export function setCrownAnchor(scan: JawScan, site: RehabSite): void {
  if (
    site.origin === null ||
    site.source !== "gap" ||
    scan.bodies.has(site.tooth) ||
    !jawLabels(scan.jaw).slice(1).includes(site.tooth) ||
    ![...site.origin, site.theta].every((value): boolean => Number.isFinite(value))
  ) {
    return;
  }
  const state = anchorState(scan);
  state.positions.set(site.tooth, { ...site, origin: [...site.origin] });
  patientCache.get(scan)?.delete(site.tooth);
  for (const emit of state.listeners.get(site.tooth) ?? []) {
    emit();
  }
}

export function useCrownSite(scan: JawScan | undefined, tooth: number): RehabSite | undefined {
  const read = (): RehabSite | undefined =>
    scan === undefined ? undefined : crownSite(scan, tooth);
  return useSyncExternalStore(
    (emit): (() => void) => {
      if (scan === undefined) {
        return (): void => {};
      }
      const state = anchorState(scan);
      const listeners = state.listeners.get(tooth) ?? new Set<() => void>();
      state.listeners.set(tooth, listeners);
      listeners.add(emit);
      return (): void => {
        listeners.delete(emit);
        if (listeners.size === 0) {
          state.listeners.delete(tooth);
        }
      };
    },
    read,
    read,
  );
}

// Project immediate neighbours into the receiving tooth frame. Their half
// widths constrain the proposal on either side of the fixed cervical centre.
// This is a size estimate, not a triangle-to-triangle contact validation.
export function availableWidth(scan: JawScan, tooth: number, pivotX: number): number | null {
  const planned = crownSite(scan, tooth);
  const frame =
    scan.bodies.get(tooth)?.solid.frame ??
    (planned?.origin === null || planned === undefined
      ? null
      : toothFrame(planned.origin, planned.theta, scan.jaw === "upper"));
  const standard = crownSize(tooth).width;
  const order = jawLabels(scan.jaw).slice(1);
  const i = order.indexOf(tooth);
  if (i < 0) {
    return null;
  }
  let limit = standard * 1.2;
  if (frame !== null) {
    for (const id of [order[i - 1], order[i + 1]]) {
      const n = scan.seg.sites.find((other): boolean => other.tooth === id);
      if (n === undefined || n.width <= 0 || scan.inspections?.get(n.tooth)?.reviewLabel === true) {
        continue;
      }
      const dx = (toLocal(n.position, frame)[0] ?? 0) - pivotX;
      limit = Math.min(limit, 2 * Math.abs(dx) - n.width);
    }
  }
  // Do not shrink a crown into a sliver to mask an inconsistent site.
  return Number.isFinite(limit) && limit >= standard * 0.55 ? limit : null;
}

const resources: Resources = { filled: loadFilledCrown, atlas: reference };

export async function chooseAnatomy(
  scan: JawScan | undefined,
  tooth: number,
  load: Resources = resources,
): Promise<Proposal | null> {
  const jaw = tooth < 30 ? "upper" : "lower";
  if (!jawLabels(jaw).slice(1).includes(tooth) || (scan !== undefined && scan.jaw !== jaw)) {
    return null;
  }
  const seat = scan?.seats?.get(tooth)?.seat;
  const pivot =
    seat === undefined
      ? new Vector3()
      : new Vector3(...seat.platform).addScaledVector(
          new Vector3(...seat.axis),
          PLATFORM_BELOW_CEJ_MM,
        );
  const { width, height } = crownSize(tooth);
  // A flagged local depression need not invalidate measured overall size.
  // A measured site takes priority over projected centre spacing in a curved arch.
  const site = scan?.seg.sites.find((entry): boolean => entry.tooth === tooth);
  const measured = scan?.bodies.get(tooth)?.solid.crownHeight;
  const known =
    site !== undefined &&
    site.volume >= 0.5 &&
    scan?.bodies.has(tooth) === true &&
    scan.inspections?.get(tooth)?.reviewLabel !== true &&
    site.width >= width * 0.65 &&
    site.width <= width * 1.35 &&
    !scan.seg.missing.includes(tooth);
  const targetHeight =
    known && measured !== undefined && measured >= height * 0.65 && measured <= height * 1.35
      ? measured
      : null;
  const limit = known
    ? site.width
    : scan === undefined
      ? width
      : availableWidth(scan, tooth, pivot.x);
  if (limit === null) {
    return null;
  }
  // The patient's own crown comes first; mirror or atlas only fill a gap.
  // A loaded scan crown is already in the normalized frame restored by the
  // arch matrix. Applying the fixture rotation here would tilt it twice.
  if (scan !== undefined && presentCrown(scan, tooth)) {
    const own = await load.filled(scan, tooth).catch((): null => null);
    if (own !== null) {
      return { geometry: own, source: "own", sourceTooth: tooth };
    }
  }
  const opposite = tooth + (Math.floor(tooth / 10) % 2 === 1 ? 10 : -10);
  if (scan !== undefined && usableCrown(scan, opposite)) {
    const source = await load.filled(scan, opposite).catch((): null => null);
    if (source !== null && source.userData["projected"] !== true) {
      const extent = crownExtent(source);
      const depth = buccolingual(tooth);
      if (
        extent !== null &&
        extent.x >= width * 0.65 &&
        extent.x <= width * 1.35 &&
        extent.y >= depth * 0.55 &&
        extent.y <= depth * 1.45 &&
        extent.z >= height * 0.55 &&
        extent.z <= height * 1.55
      ) {
        const geometry = mirrorCrown(
          source,
          known ? limit : Math.min(limit, extent.x),
          extent.y,
          targetHeight ?? extent.z,
          pivot,
        );
        if (geometry !== null) {
          seatProposal(geometry, pivot, seat);
          return { geometry, source: "mirror", sourceTooth: opposite };
        }
      }
    }
  }
  const catalog = await load.atlas(tooth);
  if (catalog === null) {
    return null;
  }
  const geometry = fitCrown(
    catalog,
    known ? limit : Math.min(width, limit),
    buccolingual(tooth),
    targetHeight ?? height,
    false,
    pivot,
  );
  if (geometry !== null) {
    seatProposal(geometry, pivot, seat);
  }
  return geometry === null ? null : { geometry, source: "atlas", sourceTooth: tooth };
}

type Cache = Map<number, Promise<Proposal | null>>;
const referenceCache: Cache = new Map();
const patientCache = new WeakMap<JawScan, Cache>();

export function loadAnatomicalCrown(
  scan: JawScan | undefined,
  tooth: number,
): Promise<Proposal | null> {
  let cache = scan === undefined ? referenceCache : patientCache.get(scan);
  if (cache === undefined) {
    cache = new Map();
    if (scan !== undefined) {
      patientCache.set(scan, cache);
    }
  }
  const hit = cache.get(tooth);
  if (hit !== undefined) {
    return hit;
  }
  const pending: Promise<Proposal | null> = chooseAnatomy(scan, tooth)
    .catch((): null => null)
    .then((result): Proposal | null => {
      if (result === null && cache.get(tooth) === pending) {
        cache.delete(tooth);
      }
      return result;
    });
  cache.set(tooth, pending);
  return pending;
}
