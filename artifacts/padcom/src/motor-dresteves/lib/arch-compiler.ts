import { cleanFaceIndices, inspectParts } from "./scan-inspection";
import type { Inspection } from "./scan-inspection";
import { familyAudit } from "./tooth-landmarks";
import type { ToothMap } from "./tooth-landmarks";
import { faceCentroids, GINGIVA, jawLabels } from "@/motor-dresteves/lib/scan-marking";
import { toothSegmentation } from "@/motor-dresteves/lib/scan-simulation";
import type { SimJaw, ToothSegmentation } from "@/motor-dresteves/lib/scan-simulation";
import { estimateCrownAxis } from "./implant-fit";
import { crownEmergenceOutline, implantSeatFromCervical } from "./implant-placement";
import type { AnatomicalImplantSeat } from "./implant-placement";
import { crownSize } from "@/motor-dresteves/lib/implants";
import { reconstructArch } from "@/motor-dresteves/lib/tooth-reconstruction";
import type { ToothSolid } from "@/motor-dresteves/lib/tooth-reconstruction";

type Point = [number, number, number];
export type CompileMessage =
  { kind: "phase"; completed: number } | { kind: "done"; data: ArchCompilation };
export type ScanJob = {
  positions: Float32Array;
  normals: Float32Array;
  jaw: SimJaw;
  gumLine: number;
  reviewed?: Uint8Array;
};
export type ScanPart = {
  label: number;
  positions: Float32Array;
  normals: Float32Array;
  faces: Uint32Array;
};
export type RehabSite = {
  tooth: number;
  source: "present" | "gap" | "unlocated";
  origin: Point | null;
  theta: number;
};
export type CompiledSeat = { seat: AnatomicalImplantSeat; baseZ: number };
export type ArchCompilation = {
  reviewed?: boolean;
  inspections: Map<number, Inspection>;
  discarded: number;
  seats: Map<number, CompiledSeat>;
  seg: ToothSegmentation;
  solids: Map<number, ToothSolid>;
  parts: Array<ScanPart>;
  sites: Array<RehabSite>;
};

// Partition every original triangle exactly once. Zero preserves unassigned surfaces.
export function partitionScan(job: ScanJob, seg: ToothSegmentation): Array<ScanPart> {
  const count = seg.faceTooth.length;
  if (
    job.positions.length !== 9 * count ||
    job.normals.length !== job.positions.length ||
    seg.labels.length !== count
  ) {
    throw new RangeError("Buffers da arcada incompatíveis.");
  }
  const buckets = new Map<number, Array<number>>();
  for (let face = 0; face < count; face += 1) {
    const label = seg.labels[face] === GINGIVA ? GINGIVA : (seg.faceTooth[face] ?? 0);
    const list = buckets.get(label);
    if (list === undefined) {
      buckets.set(label, [face]);
    } else {
      list.push(face);
    }
  }
  return Array.from(buckets, ([label, faces]): ScanPart => {
    const positions = new Float32Array(9 * faces.length);
    const normals = new Float32Array(positions.length);
    faces.forEach((face, i): void => {
      positions.set(job.positions.subarray(face * 9, face * 9 + 9), i * 9);
      normals.set(job.normals.subarray(face * 9, face * 9 + 9), i * 9);
    });
    return { label, faces: Uint32Array.from(faces), positions, normals };
  });
}

// Interpolate bracketed gaps by FDI width, then anchor on a nearby ridge triangle.
export function rehabilitationSites(
  jaw: SimJaw,
  seg: ToothSegmentation,
  centers: Float32Array,
): Array<RehabSite> {
  const order = jawLabels(jaw).slice(1);
  const known = new Map(
    seg.sites.map((site): [number, ToothSegmentation["sites"][number]] => [site.tooth, site]),
  );
  let distance = 0;
  const offsets = order.map((tooth): number => {
    const width = crownSize(tooth).width;
    distance += width;
    return distance - width / 2;
  });
  const proposals = order.map((tooth, i): RehabSite => {
    const current = known.get(tooth);
    if (current !== undefined) {
      return { tooth, source: "present", origin: current.position, theta: current.theta };
    }
    const absent: RehabSite = { tooth, source: "unlocated", origin: null, theta: 0 };
    if (!seg.missing.includes(tooth)) {
      return absent;
    }
    const l = order.slice(0, i).findLastIndex((id): boolean => known.has(id));
    const next = order.slice(i + 1).findIndex((id): boolean => known.has(id));
    if (l < 0 || next < 0) {
      return absent;
    }
    const r = next + i + 1;
    const left = known.get(order[l] ?? 0);
    const right = known.get(order[r] ?? 0);
    if (left === undefined || right === undefined) {
      return absent;
    }
    const span = (offsets[r] ?? 0) - (offsets[l] ?? 0);
    const dx = right.position[0] - left.position[0];
    const dy = right.position[1] - left.position[1];
    if (Math.hypot(dx, dy) < 0.55 * span || Math.hypot(dx, dy) > 1.5 * span) {
      return absent;
    }
    const t = ((offsets[i] ?? 0) - (offsets[l] ?? 0)) / span;
    const x = left.position[0] + dx * t;
    const y = left.position[1] + dy * t;
    const z = left.position[2] + (right.position[2] - left.position[2]) * t;
    let score = (crownSize(tooth).width * 0.55) ** 2;
    let origin: Point | null = null;
    for (let face = 0; face < seg.labels.length; face += 1) {
      if (seg.labels[face] !== GINGIVA) {
        continue;
      }
      if (face * 3 + 2 >= centers.length) {
        continue;
      }
      const px = centers[face * 3] ?? 0;
      const py = centers[face * 3 + 1] ?? 0;
      const pz = centers[face * 3 + 2] ?? 0;
      const d = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2 * 0.25;
      if (d < score) {
        origin = [px, py, pz];
        score = d;
      }
    }
    const delta = right.theta - left.theta;
    return origin === null
      ? absent
      : {
          tooth,
          source: "gap",
          origin,
          theta: left.theta + t * Math.atan2(Math.sin(delta), Math.cos(delta)),
        };
  });
  // Do not award a shared ridge sample to whichever FDI is traversed first.
  // Apply the same lower spacing bound used for the interpolation span.
  return proposals.map((site): RehabSite => {
    const point = site.origin;
    if (!point || site.source !== "gap") {
      return site;
    }
    const conflict = proposals.some((other): boolean => {
      if (other === site || !other.origin) {
        return false;
      }
      const spacing = (crownSize(site.tooth).width + crownSize(other.tooth).width) / 2;
      return Math.hypot(point[0] - other.origin[0], point[1] - other.origin[1]) < 0.55 * spacing;
    });
    return conflict ? { tooth: site.tooth, source: "unlocated", origin: null, theta: 0 } : site;
  });
}

// Compute partition, anatomical references and supported rehabilitation sites off the render thread.
export function compileScan(
  input: ScanJob,
  advance?: (completed: number) => void,
): ArchCompilation {
  if (input.positions.length % 9 !== 0 || input.normals.length !== input.positions.length) {
    throw new RangeError("Triângulos incompatíveis.");
  }
  if (input.reviewed !== undefined && input.reviewed.length * 9 !== input.positions.length) { throw new RangeError("Marcação incompatível."); }
  const kept = cleanFaceIndices(input.positions);
  const count = input.positions.length / 9;
  const discarded = count - kept.length;
  function compact(values: Float32Array): Float32Array {
    if (discarded === 0) {
      return values;
    }
    const output = new Float32Array(kept.length * 9);
    kept.forEach((face, i): void => {
      output.set(values.subarray(face * 9, face * 9 + 9), i * 9);
    });
    return output;
  }
  const job = { ...input, positions: compact(input.positions), normals: compact(input.normals) };
  advance?.(1);
  const centers = faceCentroids(job.positions);
  const normals = new Float32Array(centers.length);
  for (let i = 0; i < normals.length; i += 3) {
    normals.set(job.normals.subarray(i * 3, i * 3 + 3), i);
  }
  advance?.(2);
  const originalMarks = input.reviewed;
  const reviewed = originalMarks !== undefined && originalMarks.some((m): boolean => m !== 0)
    ? Uint8Array.from(kept, (index): number => originalMarks[index] ?? 0)
    : undefined;
  const seg = toothSegmentation(centers, normals, job.jaw, job.gumLine, reviewed);
  advance?.(3);
  const solids = reconstructArch(job.positions, seg.faceTooth, seg.sites, job.jaw === "upper");
  advance?.(4);
  const parts = partitionScan(job, seg);
  const seats = new Map<number, CompiledSeat>();
  for (const part of parts) {
    const solid = solids.get(part.label);
    if (solid === undefined) {
      continue;
    }
    const heights: Array<number> = [];
    const sign = solid.frame.z[2];
    for (let i = 2; i < part.positions.length; i += 3) {
      heights.push(((part.positions[i] ?? 0) - solid.frame.origin[2]) * sign);
    }
    heights.sort((a, b): number => a - b);
    const baseZ = heights[Math.floor(heights.length * 0.02)] ?? 0;
    const outline = crownEmergenceOutline(solid.crown.positions, solid.crownHeight);
    const fit = estimateCrownAxis(solid.crown.positions, solid.crownHeight);
    const seat = implantSeatFromCervical(
      fit?.center ?? outline.center,
      fit?.axis ?? [0, 0, 1],
      solid.cervicalRadius,
    );
    if (seat !== null) {
      const platform: Point = [seat.platform[0], seat.platform[1], seat.platform[2] - baseZ];
      seats.set(part.label, {
        baseZ,
        seat: { ...seat, platform, emergenceRadiiMm: outline.radii },
      });
    }
  }
  const sites = rehabilitationSites(job.jaw, seg, centers);
  advance?.(5);
  const inspections = inspectParts(parts, seg, job.jaw);
  seg.audit = inspectLabels(seg.audit, inspections);
  const families = familyAudit(new Map([...inspections].flatMap(([id, entry]): Array<[number, ToothMap]> => (entry.map === undefined ? [] : [[id, entry.map]]))));
  seg.stages = [...seg.stages, { name: "Forma", detail: String(families.agree) + " de " + String(families.checked) + " coroas com a forma do número" }];
  if (families.differ.length > 0) {
    // Canino e primeiro molar são âncoras: reconhecidos só pela forma, têm de cair nas posições 3 e 6.
    seg.audit = {
      ...seg.audit,
      approved: seg.audit.approved && families.anchors.length === 0,
      issues: [...seg.audit.issues, (families.anchors.length > 0 ? "Âncora discorda da numeração · " + families.anchors.join(" · ") + " · " : "") + "Forma difere do número · " + families.differ.join(" · ")],
    };
  }
  if (discarded > 0) {
    const labels = new Uint8Array(count);
    const faceTooth = new Uint8Array(count);
    kept.forEach((face, i): void => {
      labels[face] = seg.labels[i] ?? 0;
      faceTooth[face] = seg.faceTooth[i] ?? 0;
    });
    seg.labels = labels;
    seg.faceTooth = faceTooth;
    for (const part of parts) {
      part.faces = part.faces.map((face): number => kept[face] ?? face);
    }
  }
  return { inspections, discarded, seg, solids, parts, seats, sites, reviewed: reviewed !== undefined };
}

// A high template score cannot approve a fragmented FDI.
export function inspectLabels(
  audit: ToothSegmentation["audit"],
  inspections: ReadonlyMap<number, Inspection>,
): ToothSegmentation["audit"] {
  const labels = [...inspections].flatMap(([id, entry]): Array<number> =>
    entry.reviewLabel === true ? [id] : [],
  );
  if (labels.length === 0) {
    return audit;
  }
  return {
    ...audit,
    approved: false,
    issues: [
      ...audit.issues,
      "Rever separação e numeração FDI · " + labels.toSorted((a, b): number => a - b).join(", "),
    ],
  };
}
