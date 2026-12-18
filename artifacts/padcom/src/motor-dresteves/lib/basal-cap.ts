import { BufferAttribute, BufferGeometry, Ray, Vector3 } from "three";
import { reconstructTooth, signedVolume, toothFrame } from "./tooth-reconstruction";
import type { SolidMesh } from "./tooth-reconstruction";
import { enamelCoordinates, paintLocalTooth } from "./enamel-finish";

type Edge = { from: number; to: number; face: number; paired: boolean };
type Topology = { edges: Map<number, Edge>; main: Array<number>; used: number };
type Surface = { positions: Array<number>; colors: Array<number>; indices: Array<number> };

function topology(mesh: SolidMesh, extracting = false): Topology | null {
  const { positions, index } = mesh;
  const count = positions.length / 3;
  if (
    positions.length % 3 !== 0 ||
    index.length === 0 ||
    index.length % 3 !== 0 ||
    !positions.every((v): boolean => Number.isFinite(v))
  ) {
    return null;
  }
  const edges = new Map<number, Edge>();
  const parent = Uint32Array.from({ length: index.length / 3 }, (_, i): number => i);
  function root(id: number): number {
    let i = id;
    while (parent[i] !== i) {
      parent[i] = parent[parent[i] ?? i] ?? i;
      i = parent[i] ?? i;
    }
    return i;
  }
  const used = new Set<number>();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const u = index[i] ?? count;
    const v = index[i + 1] ?? count;
    const w = index[i + 2] ?? count;
    if (Math.max(u, v, w) >= count) {
      return null;
    }
    a.fromArray(positions, 3 * u);
    b.fromArray(positions, 3 * v).sub(a);
    c.fromArray(positions, 3 * w).sub(a);
    if (b.cross(c).lengthSq() < 1e-20) {
      // A collapsed scrap stays disconnected during extraction only. Certification
      // below always rejects every zero-area face, even in a separate component.
      if (extracting) {
        continue;
      }
      return null;
    }
    for (let j = 0; j < 3; j++) {
      const from = index[i + j] ?? 0;
      const to = index[i + ((j + 1) % 3)] ?? 0;
      used.add(from);
      const key = Math.min(from, to) * count + Math.max(from, to);
      const edge = edges.get(key);
      if (edge === undefined) {
        edges.set(key, { from, to, face: i / 3, paired: false });
      } else if (edge.paired || edge.from !== to) {
        return null;
      } else {
        edge.paired = true;
        parent[root(i / 3)] = root(edge.face);
      }
    }
  }
  const parts = new Map<number, Array<number>>();
  let main: Array<number> = [];
  for (let i = 0; i < parent.length; i++) {
    const r = root(i);
    const part = parts.get(r) ?? [];
    part.push(i);
    parts.set(r, part);
    if (part.length > main.length) {
      main = part;
    }
  }
  return { edges, main, used: used.size };
}

// A genus-zero crown requires a single connected surface, two oppositely directed
// uses per edge and Euler characteristic two. The canal is an independent object.
export function closedCrown(mesh: SolidMesh): boolean {
  const check = topology(mesh);
  if (
    check === null ||
    check.main.length * 3 !== mesh.index.length ||
    check.used - check.edges.size + check.main.length !== 2
  ) {
    return false;
  }
  for (const edge of check.edges.values()) {
    if (!edge.paired) {
      return false;
    }
  }
  return signedVolume(mesh) > 1e-6;
}

function loops(next: Map<number, number>): Array<Array<number>> | null {
  const result: Array<Array<number>> = [];
  for (const start of next.keys()) {
    const cycle: Array<number> = [];
    let current = start;
    do {
      const to = next.get(current);
      if (to === undefined) {
        return null;
      }
      cycle.push(current);
      next.delete(current);
      current = to;
    } while (current !== start);
    if (cycle.length < 3) {
      return null;
    }
    result.push(cycle);
  }
  return result;
}

// Filtering the inner enamel may leave disconnected scraps and pinched rims.
// Remove only a small minority of triangles. Retain every other source position exactly.
function exterior(source: SolidMesh): { mesh: SolidMesh; rims: Array<Array<number>> } | null {
  let mesh = source;
  for (let pass = 0; pass < 5; pass++) {
    const check = topology(mesh, pass === 0);
    if (check === null || check.main.length * 3 < source.index.length * 0.9) {
      return null;
    }
    const single = check.main.length * 3 === mesh.index.length;
    const next = new Map<number, number>();
    const pinches = new Set<number>();
    for (const e of check.edges.values()) {
      if (e.paired) {
        continue;
      }
      if (next.has(e.from)) {
        pinches.add(e.from);
      }
      next.set(e.from, e.to);
    }
    if (single && pinches.size === 0) {
      const rims = loops(next);
      return rims === null ? null : { mesh, rims };
    }
    const kept: Array<number> = [];
    for (const f of check.main) {
      const a = mesh.index[f * 3] ?? 0;
      const b = mesh.index[f * 3 + 1] ?? 0;
      const c = mesh.index[f * 3 + 2] ?? 0;
      if (!single || !(pinches.has(a) || pinches.has(b) || pinches.has(c))) {
        kept.push(a, b, c);
      }
    }
    mesh = { positions: source.positions, index: Uint32Array.from(kept) };
  }
  return null;
}

// A curved seam can cross itself under XY projection. Follow its oriented 3D
// order, relax the internal rings only, then close towards the axis of the patch.
function seal(surface: Surface, rim: Array<number>): void {
  const center = new Vector3();
  const tint = new Vector3();
  const p = new Vector3();
  for (const id of rim) {
    center.add(p.fromArray(surface.positions, id * 3));
    tint.add(p.fromArray(surface.colors, id * 3));
  }
  center.divideScalar(rim.length);
  tint.divideScalar(rim.length);
  let ring = rim;
  if (rim.length >= 12) {
    center.z -= 0.18;
    for (const factor of [0.12, 0.3, 0.5]) {
      const inner: Array<number> = [];
      for (let i = 0; i < ring.length; i++) {
        const id = ring[i] ?? 0;
        const left = ring[(i + ring.length - 1) % ring.length] ?? 0;
        const right = ring[(i + 1) % ring.length] ?? 0;
        const point = new Vector3().fromArray(surface.positions, id * 3).multiplyScalar(0.5);
        point.addScaledVector(p.fromArray(surface.positions, left * 3), 0.25);
        point.addScaledVector(p.fromArray(surface.positions, right * 3), 0.25);
        point.lerp(center, factor);
        inner.push(surface.positions.length / 3);
        surface.positions.push(point.x, point.y, point.z);
        p.fromArray(surface.colors, id * 3).lerp(tint, factor);
        surface.colors.push(p.x, p.y, p.z);
      }
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        const a = ring[i] ?? 0;
        const b = ring[j] ?? 0;
        const c = inner[i] ?? 0;
        const d = inner[j] ?? 0;
        surface.indices.push(b, a, c, b, c, d);
      }
      ring = inner;
    }
  }
  const pole = surface.positions.length / 3;
  surface.positions.push(center.x, center.y, center.z);
  surface.colors.push(tint.x, tint.y, tint.z);
  for (let i = 0; i < ring.length; i++) {
    surface.indices.push(ring[(i + 1) % ring.length] ?? 0, ring[i] ?? 0, pole);
  }
}

function makeGeometry(mesh: SolidMesh): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(mesh.positions, 3));
  g.setIndex(new BufferAttribute(mesh.index, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// When clipping collapses a sliver onto a single edge, subdivide the longer
// triangle to meet its neighbours. A fan here would generate zero-area faces.
function stitch(surface: Surface, rim: Array<number>): boolean {
  if (rim.length > 12) {
    return false;
  }
  const point = (v: number): Vector3 => new Vector3().fromArray(surface.positions, v * 3);
  for (let i = 0; i < rim.length; i++) {
    const chain = rim.map((_, k): number => rim[(i + rim.length - k) % rim.length] ?? 0);
    const a = chain[0] ?? 0;
    const b = chain.at(-1) ?? 0;
    const base = point(a);
    const edge = point(b).sub(base);
    let prev = 0;
    const straight = chain.slice(1, -1).every((id): boolean => {
      const v = point(id).sub(base);
      const t = v.dot(edge) / edge.lengthSq();
      if (t <= prev || t >= 1 || v.addScaledVector(edge, -t).lengthSq() > 1e-14) {
        return false;
      }
      prev = t;
      return true;
    });
    if (!straight) {
      continue;
    }
    for (let j = 0; j < surface.indices.length; j++) {
      const face = j - (j % 3);
      if (surface.indices[j] !== a || surface.indices[face + ((j + 1) % 3)] !== b) {
        continue;
      }
      const third = surface.indices[face + ((j + 2) % 3)] ?? 0;
      surface.indices.splice(face, 3);
      for (let k = 1; k < chain.length; k++) {
        surface.indices.push(chain[k - 1] ?? 0, chain[k] ?? 0, third);
      }
      return true;
    }
  }
  return false;
}

type Face = {
  ids: [number, number, number];
  points: [Vector3, Vector3, Vector3];
  lo: Vector3;
  hi: Vector3;
  patch: boolean;
  active: boolean;
};
type Crossings = { enamel: number; mixed: number; base: number };
type Corrections = {
  before: Crossings;
  after: Crossings;
  adjusted: number;
  cervicalShift: number;
  rmsMm: number;
  maximumMm: number;
  passes: number;
};
function crossingCount(c: Crossings): number {
  return c.enamel + c.mixed + c.base;
}

// Strict segment/triangle crossings away from edge endpoints. A shared edge or a
// coplanar contact is outside this test. The sweep only revisits changed pairs.
function collisions(
  faces: Array<Face>,
  moving: Set<number> | null,
  touched: Set<number>,
): Crossings {
  const ray = new Ray();
  const hit = new Vector3();
  const probe = (f: Face, g: Face): boolean => {
    for (let i = 0; i < 3; i++) {
      const u = f.points[i];
      const v = f.points[(i + 1) % 3];
      if (u === undefined || v === undefined) {
        continue;
      }
      ray.origin.copy(u);
      ray.direction.copy(v).sub(u).normalize();
      if (
        ray.intersectTriangle(g.points[0], g.points[1], g.points[2], false, hit) !== null &&
        hit.distanceTo(u) > 1e-7 &&
        hit.distanceTo(u) < u.distanceTo(v) - 1e-7
      ) {
        return true;
      }
    }
    return false;
  };
  for (const f of faces) {
    const [i, j, k] = f.ids;
    f.active = moving === null || moving.has(i) || moving.has(j) || moving.has(k);
    if (f.active) {
      const [a, b, c] = f.points;
      f.lo.copy(a).min(b).min(c);
      f.hi.copy(a).max(b).max(c);
    }
  }
  const stats = { enamel: 0, mixed: 0, base: 0 };
  faces.sort((f, g): number => f.lo.x - g.lo.x);
  // For unchanged faces, jump directly to the next moved candidate in the sweep.
  const active = new Uint32Array(faces.length + 1);
  active[faces.length] = faces.length;
  for (let i = faces.length - 1; i >= 0; i--) {
    active[i] = faces[i]?.active === true ? i : (active[i + 1] ?? faces.length);
  }
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    if (f === undefined) {
      continue;
    }
    for (
      let j = f.active ? i + 1 : (active[i + 1] ?? faces.length);
      j < faces.length;
      j = f.active ? j + 1 : (active[j + 1] ?? faces.length)
    ) {
      const g = faces[j];
      if (g === undefined || g.lo.x > f.hi.x) {
        break;
      }
      if (g.lo.y > f.hi.y || g.hi.y < f.lo.y || g.lo.z > f.hi.z || g.hi.z < f.lo.z) {
        continue;
      }
      const [a, b, c] = f.ids;
      if (Number(g.ids.includes(a)) + Number(g.ids.includes(b)) + Number(g.ids.includes(c)) >= 2) {
        continue;
      }
      if (!probe(f, g) && !probe(g, f)) {
        continue;
      }
      if (f.patch && g.patch) {
        stats.base++;
      } else if (f.patch || g.patch) {
        stats.mixed++;
      } else {
        stats.enamel++;
      }
      for (const id of f.ids) {
        touched.add(id);
      }
      for (const id of g.ids) {
        touched.add(id);
      }
    }
  }
  return stats;
}

// Local fold repair on the derived mesh only. Preserve cervical height, limit
// displacement and keep the best verified state if a pass worsens the result.
function unfold(mesh: SolidMesh, enamelIndices: number, originalCount: number): Corrections {
  const { positions, index } = mesh;
  const source = positions.slice();
  const vertices = Array.from({ length: positions.length / 3 }, (_, i): Vector3 =>
    new Vector3().fromArray(source, 3 * i),
  );
  const links = vertices.map((): Set<number> => new Set<number>());
  const faces: Array<Face> = [];
  for (let i = 0; i < index.length; i += 3) {
    const ids: [number, number, number] = [index[i] ?? 0, index[i + 1] ?? 0, index[i + 2] ?? 0];
    for (const u of ids) {
      for (const v of ids) {
        if (v !== u) {
          links[u]?.add(v);
        }
      }
    }
    const [a, b, c] = [vertices[ids[0]], vertices[ids[1]], vertices[ids[2]]];
    if (a === undefined || b === undefined || c === undefined) {
      continue;
    }
    faces.push({
      ids,
      points: [a, b, c],
      lo: new Vector3(),
      hi: new Vector3(),
      patch: i >= enamelIndices,
      active: true,
    });
  }
  let touched = new Set<number>();
  const before = collisions(faces, null, touched);
  const best = source.slice();
  let after = before;
  let passes = 0;
  const base = new Vector3();
  const mean = new Vector3();
  for (let step = 0; step < 14 && touched.size > 0; step++) {
    if (step >= 3) {
      const core = touched;
      touched = new Set(core);
      for (const id of core) {
        for (const n of links[id] ?? []) {
          touched.add(n);
        }
      }
    }
    for (const id of touched) {
      const neighbours = links[id];
      const point = vertices[id];
      if (neighbours === undefined || neighbours.size === 0 || point === undefined) {
        continue;
      }
      mean.set(0, 0, 0);
      for (const n of neighbours) {
        const q = vertices[n];
        if (q !== undefined) {
          mean.add(q);
        }
      }
      mean.divideScalar(neighbours.size).lerp(point, 0.5);
      base.fromArray(source, id * 3);
      if (id < originalCount) {
        if (base.z <= 0.15) {
          mean.z = base.z;
        }
        mean.sub(base).clampLength(0, 1).add(base);
      }
      mean.toArray(positions, id * 3);
    }
    for (const id of touched) {
      vertices[id]?.fromArray(positions, id * 3);
    }
    const changed = touched;
    touched = new Set<number>();
    const now = collisions(faces, changed, touched);
    if (crossingCount(now) < crossingCount(after)) {
      after = now;
      passes = step + 1;
      best.set(positions);
    }
  }
  positions.set(best);
  // Verify the selected result from scratch, including all previously fixed faces.
  if (passes > 0) {
    for (let i = 0; i < vertices.length; i++) {
      vertices[i]?.fromArray(positions, 3 * i);
    }
    after = collisions(faces, null, new Set<number>());
  }
  let adjusted = 0;
  let cervicalShift = 0;
  let squared = 0;
  let maximumMm = 0;
  for (let i = 0; i < originalCount; i++) {
    const distance = base.fromArray(source, 3 * i).distanceTo(mean.fromArray(positions, 3 * i));
    if (base.z <= 0.15) {
      cervicalShift = Math.max(cervicalShift, Math.abs(base.z - mean.z));
    }
    squared += distance * distance;
    if (distance > 0) {
      adjusted++;
      maximumMm = Math.max(maximumMm, distance);
    }
  }
  return {
    before,
    after,
    adjusted,
    maximumMm,
    passes,
    cervicalShift,
    rmsMm: Math.sqrt(squared / Math.max(1, originalCount)),
  };
}

function repair(source: SolidMesh, input: BufferGeometry, height: number): BufferGeometry | null {
  const cleaned = exterior(source);
  if (cleaned === null) {
    return null;
  }
  const surface: Surface = { positions: [], colors: [], indices: [] };
  const remap = new Map<number, number>();
  const colors = input.getAttribute("color");
  for (const old of cleaned.mesh.index) {
    const known = remap.get(old);
    if (known !== undefined) {
      surface.indices.push(known);
      continue;
    }
    const fresh = remap.size;
    remap.set(old, fresh);
    surface.indices.push(fresh);
    surface.positions.push(
      source.positions[3 * old] ?? 0,
      source.positions[3 * old + 1] ?? 0,
      source.positions[3 * old + 2] ?? 0,
    );
    if (colors === undefined) {
      surface.colors.push(1, 1, 1);
    } else {
      surface.colors.push(colors.getX(old), colors.getY(old), colors.getZ(old));
    }
  }
  const patches: Array<Array<number>> = [];
  for (const rim of cleaned.rims) {
    const local = rim.map((id): number => remap.get(id) ?? -1);
    if (local.includes(-1)) {
      return null;
    }
    if (!stitch(surface, local)) {
      patches.push(local);
    }
  }
  const retained = surface.indices.length;
  for (const patch of patches) {
    seal(surface, patch);
  }
  const mesh = {
    positions: Float32Array.from(surface.positions),
    index: Uint32Array.from(surface.indices),
  };
  const corrections = unfold(mesh, retained, remap.size);
  if (crossingCount(corrections.after) > 0 || !closedCrown(mesh)) {
    return null;
  }
  const result = makeGeometry(mesh);
  if (colors === undefined) {
    paintLocalTooth(result, height);
  } else {
    result.setAttribute("color", new BufferAttribute(Float32Array.from(surface.colors), 3));
    enamelCoordinates(result, 1);
  }
  result.userData["folds"] = corrections;
  result.userData["enamelIndexCount"] = retained;
  result.userData["sealedCycles"] = cleaned.rims.length;
  result.userData["sourceVertices"] = source.positions.length / 3;
  result.userData["retainedVertices"] = remap.size;
  result.userData["sourceFaces"] = source.index.length / 3;
  result.userData["retainedFaces"] = cleaned.mesh.index.length / 3;
  return result;
}

// The caller supplies the outer natural enamel only, before creation of prosthetic voids.
export function closeMoldedCrown(
  input: BufferGeometry,
  tooth: number,
  height: number,
): BufferGeometry | null {
  const attr = input.getAttribute("position");
  if (
    attr === undefined ||
    attr.itemSize !== 3 ||
    attr.count < 3 ||
    !Number.isFinite(height) ||
    height <= 0
  ) {
    return null;
  }
  const positions = Float32Array.from(attr.array);
  if (!positions.every((v): boolean => Number.isFinite(v))) {
    return null;
  }
  const source = { positions, index: Uint32Array.from(input.getIndex()?.array ?? []) };
  const sealed = repair(source, input, height);
  if (sealed !== null) {
    return sealed;
  }
  const projected = reconstructTooth(positions, tooth, toothFrame([0, 0, 0], 0, tooth < 30))?.crown;
  if (projected === undefined || !closedCrown(projected)) {
    return null;
  }
  // buildMesh writes the triangular fan incident to basal pole 0 first.
  // Move that fan behind the usable outer surface without changing its winding.
  const order = projected.index;
  let cap = 0;
  while (cap < order.length && order[cap] === 0) {
    cap += 3;
  }
  const basalFan = order.slice(0, cap);
  order.copyWithin(0, cap);
  order.set(basalFan, order.length - cap);
  const result = makeGeometry(projected);
  result.userData["enamelIndexCount"] = order.length - cap;
  result.userData["projected"] = true;
  paintLocalTooth(result, height);
  return result;
}
