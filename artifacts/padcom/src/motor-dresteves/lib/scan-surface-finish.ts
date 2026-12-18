import { BufferAttribute, BufferGeometry, Vector2, Vector3 } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { Earcut } from "three/src/extras/Earcut.js";
import type { InterleavedBufferAttribute } from "three";

type PositionAttribute = BufferAttribute | InterleavedBufferAttribute;

export type ScanSurfaceFinish = {
  geometry: BufferGeometry;
  sourceTriangles: number;
  removedTriangles: number;
  patchedTriangles: number;
};

type Edge = { a: number; b: number; count: number };

function edgeKey(a: number, b: number): string {
  return a < b ? `${String(a)}:${String(b)}` : `${String(b)}:${String(a)}`;
}

function faceKey(a: number, b: number, c: number): string {
  return [a, b, c].toSorted((x, y) => x - y).join(":");
}

function addBoundary(adjacency: Map<number, Array<number>>, a: number, b: number): void {
  const from = adjacency.get(a);
  if (from === undefined) { adjacency.set(a, [b]); } else { from.push(b); }
  const to = adjacency.get(b);
  if (to === undefined) { adjacency.set(b, [a]); } else { to.push(a); }
}

function removeBoundary(adjacency: Map<number, Array<number>>, a: number, b: number): void {
  for (const [from, to] of [[a, b], [b, a]] as const) {
    const remaining = (adjacency.get(from) ?? []).filter((value) => value !== to);
    if (remaining.length === 0) { adjacency.delete(from); } else { adjacency.set(from, remaining); }
  }
}

function loopNormal(loop: ReadonlyArray<number>, position: PositionAttribute): Vector3 {
  const normal = new Vector3();
  for (let index = 0; index < loop.length; index += 1) {
    const current = loop[index] ?? 0;
    const next = loop[(index + 1) % loop.length] ?? 0;
    const ax = position.getX(current);
    const ay = position.getY(current);
    const az = position.getZ(current);
    const bx = position.getX(next);
    const by = position.getY(next);
    const bz = position.getZ(next);
    normal.x += (ay - by) * (az + bz);
    normal.y += (az - bz) * (ax + bx);
    normal.z += (ax - bx) * (ay + by);
  }
  return normal;
}

function projectLoop(loop: ReadonlyArray<number>, position: PositionAttribute): Array<Vector2> {
  const normal = loopNormal(loop, position);
  const x = Math.abs(normal.x);
  const y = Math.abs(normal.y);
  const z = Math.abs(normal.z);
  return loop.map((index) => {
    if (z >= x && z >= y) { return new Vector2(position.getX(index), position.getY(index)); }
    if (y >= x) { return new Vector2(position.getX(index), position.getZ(index)); }
    return new Vector2(position.getY(index), position.getZ(index));
  });
}

function nearlyPlanar(loop: ReadonlyArray<number>, position: PositionAttribute): boolean {
  const normal = loopNormal(loop, position);
  if (normal.lengthSq() < 1e-12) { return false; }
  normal.normalize();
  const center = new Vector3();
  for (const index of loop) { center.add(new Vector3(position.getX(index), position.getY(index), position.getZ(index))); }
  center.divideScalar(loop.length);
  for (const index of loop) {
    const point = new Vector3(position.getX(index), position.getY(index), position.getZ(index));
    if (Math.abs(point.sub(center).dot(normal)) > 0.2) { return false; }
  }
  return true;
}

/** Removes only tiny disconnected scan specks when one substantial surface dominates.
 * @param geometry Welded crown geometry.
 * @returns Number of removed speck triangles.
 */
function removeTinyFragments(geometry: BufferGeometry): number {
  const index = geometry.getIndex();
  if (index === null) { return 0; }
  const triangles = index.count / 3;
  if (triangles < 100) { return 0; }
  const parents = Array.from({ length: geometry.getAttribute("position").count }, (_, vertex) => vertex);
  const root = (vertex: number): number => {
    let current = vertex;
    while ((parents[current] ?? current) !== current) { current = parents[current] ?? current; }
    return current;
  };
  const join = (a: number, b: number): void => {
    const ra = root(a);
    const rb = root(b);
    if (ra !== rb) { parents[rb] = ra; }
  };
  for (let offset = 0; offset < index.count; offset += 3) {
    const a = index.getX(offset);
    join(a, index.getX(offset + 1));
    join(a, index.getX(offset + 2));
  }
  const sizes = new Map<number, number>();
  for (let offset = 0; offset < index.count; offset += 3) {
    const component = root(index.getX(offset));
    sizes.set(component, (sizes.get(component) ?? 0) + 1);
  }
  let largest = 0;
  for (const size of sizes.values()) { largest = Math.max(largest, size); }
  if (largest < triangles * 0.6) { return 0; }
  const kept: Array<number> = [];
  let removed = 0;
  for (let offset = 0; offset < index.count; offset += 3) {
    const size = sizes.get(root(index.getX(offset))) ?? triangles;
    if (size <= 32 && size < triangles * 0.005) { removed += 1; continue; }
    kept.push(index.getX(offset), index.getX(offset + 1), index.getX(offset + 2));
  }
  if (removed > 0) { geometry.setIndex(kept); }
  return removed;
}

/**
 * Welds coincident STL vertices, removes tiny disconnected specks and closes nearly planar
 * boundary loops using only existing vertices. Folded boundaries stay open rather than receiving
 * stretched patches. Substantial original triangles and every retained coordinate remain intact.
 * @param source - Original extracted crown geometry.
 * @returns Smooth-shaded geometry and the number of original and repair triangles.
 */
export function finishScanSurface(source: BufferGeometry): ScanSurfaceFinish {
  // STL per-face normals differ at shared vertices; keeping them would prevent the weld.
  const surface = new BufferGeometry();
  surface.setAttribute("position", source.getAttribute("position").clone());
  if (source.index !== null) { surface.setIndex(source.index.clone()); }
  const geometry = mergeVertices(surface, 0.0001);
  let index = geometry.getIndex();
  const position = geometry.getAttribute("position");
  const sourceTriangles = (index?.count ?? position.count) / 3;
  if (index === null) {
    geometry.computeVertexNormals();
    return { geometry, sourceTriangles, removedTriangles: 0, patchedTriangles: 0 };
  }
  const removedTriangles = removeTinyFragments(geometry);
  index = geometry.getIndex();
  if (index === null) {
    geometry.computeVertexNormals();
    return { geometry, sourceTriangles, removedTriangles, patchedTriangles: 0 };
  }

  const edges = new Map<string, Edge>();
  const faces = new Set<string>();
  for (let offset = 0; offset < index.count; offset += 3) {
    const triangle = [index.getX(offset), index.getX(offset + 1), index.getX(offset + 2)] as const;
    faces.add(faceKey(triangle[0], triangle[1], triangle[2]));
    for (const [a, b] of [[triangle[0], triangle[1]], [triangle[1], triangle[2]], [triangle[2], triangle[0]]] as const) {
      const key = edgeKey(a, b);
      const edge = edges.get(key);
      if (edge === undefined) { edges.set(key, { a, b, count: 1 }); } else { edge.count += 1; }
    }
  }

  const adjacency = new Map<number, Array<number>>();
  for (const edge of edges.values()) { if (edge.count === 1) { addBoundary(adjacency, edge.a, edge.b); } }
  const repaired: Array<number> = [];
  let patchedTriangles = 0;
  const maximumSteps = position.count * 2;
  while (adjacency.size > 0) {
    const start = adjacency.keys().next().value;
    if (start === undefined) { break; }
    const loop: Array<number> = [];
    let previous = -1;
    let current = start;
    let closed = false;
    for (let step = 0; step < maximumSteps; step += 1) {
      loop.push(current);
      const candidates = adjacency.get(current) ?? [];
      let alternative: number | undefined;
      for (const candidate of candidates) {
        if (candidate !== previous) { alternative = candidate; break; }
      }
      const next = alternative ?? candidates[0];
      if (next === undefined) { adjacency.delete(current); break; }
      removeBoundary(adjacency, current, next);
      if (next === start) { closed = loop.length >= 3; break; }
      previous = current;
      current = next;
    }
    if (!closed || loop.length < 3) { continue; }
    if (loop.length === 3 && faces.has(faceKey(loop[0] ?? 0, loop[1] ?? 0, loop[2] ?? 0))) { continue; }
    if (!nearlyPlanar(loop, position)) { continue; }
    const contour = projectLoop(loop, position);
    const triangles = Earcut.triangulate(contour.flatMap((point) => [point.x, point.y]));
    for (let offset = 0; offset < triangles.length; offset += 3) {
      const first = triangles[offset];
      const second = triangles[offset + 1];
      const third = triangles[offset + 2];
      if (first === undefined || second === undefined || third === undefined) { continue; }
      const a = loop[first];
      const b = loop[second];
      const c = loop[third];
      if (a === undefined || b === undefined || c === undefined) { continue; }
      repaired.push(a, b, c);
      patchedTriangles += 1;
    }
  }
  if (repaired.length > 0) { geometry.setIndex([...index.array, ...repaired]); }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, sourceTriangles, removedTriangles, patchedTriangles };
}

/**
 * Converts a quantized atlas mesh to float positions and applies gentle Laplacian smoothing.
 * Only the atlas presentation is changed; anatomical roots and furcations keep their overall form.
 * @param source - Atlas geometry shared by the cached GLTF.
 * @returns A new independently owned, smooth-shaded geometry.
 */
export function smoothAtlasSurface(source: BufferGeometry): BufferGeometry {
  const sourcePosition = source.getAttribute("position");
  const positions = new Float32Array(sourcePosition.count * 3);
  for (let index = 0; index < sourcePosition.count; index += 1) {
    positions[index * 3] = sourcePosition.getX(index);
    positions[index * 3 + 1] = sourcePosition.getY(index);
    positions[index * 3 + 2] = sourcePosition.getZ(index);
  }
  const raw = new BufferGeometry();
  raw.setAttribute("position", new BufferAttribute(positions, 3));
  if (source.index !== null) { raw.setIndex(source.index.clone()); }
  const geometry = mergeVertices(raw, 0.0001);
  const index = geometry.getIndex();
  if (index === null) { geometry.computeVertexNormals(); return geometry; }
  const position = geometry.getAttribute("position");
  const neighbors = Array.from({ length: position.count }, () => new Set<number>());
  for (let offset = 0; offset < index.count; offset += 3) {
    const triangle = [index.getX(offset), index.getX(offset + 1), index.getX(offset + 2)] as const;
    for (const [a, b] of [[triangle[0], triangle[1]], [triangle[1], triangle[2]], [triangle[2], triangle[0]]] as const) {
      neighbors[a]?.add(b);
      neighbors[b]?.add(a);
    }
  }
  for (let iteration = 0; iteration < 6; iteration += 1) {
    const next = new Float32Array(position.array);
    for (let vertex = 0; vertex < position.count; vertex += 1) {
      const adjacent = [...(neighbors[vertex] ?? [])];
      if (adjacent.length === 0) { continue; }
      for (let axis = 0; axis < 3; axis += 1) {
        const offset = vertex * 3 + axis;
        const current = position.array[offset] ?? 0;
        let sum = 0;
        for (const other of adjacent) { sum += position.array[other * 3 + axis] ?? 0; }
        next[offset] = current * 0.65 + (sum / adjacent.length) * 0.35;
      }
    }
    position.array.set(next);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
