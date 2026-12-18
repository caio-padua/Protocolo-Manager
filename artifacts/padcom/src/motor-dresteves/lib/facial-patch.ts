// The veneer starts with a topological disk. Gluing two such patches along a
// single rim produces one shell. Triangle normals alone cannot enforce that.
type Face = { a: number; b: number; c: number };
type Triple = [number, number, number];

function keys(face: Face, n: number): Triple {
  const { a, b, c } = face;
  return [
    Math.min(a, b) * n + Math.max(a, b),
    Math.min(b, c) * n + Math.max(b, c),
    Math.min(c, a) * n + Math.max(c, a),
  ];
}

function enqueue(id: number, visited: Set<number>, pending: Array<number>): void {
  if (!visited.has(id)) {
    pending.push(id);
    visited.add(id);
  }
}

// A local change in slope can mask a few triangles in the middle of an otherwise
// intact facial surface. Recover only fully surrounded patches from the original
// scan. Unknown boundaries, missing triangles and the palatal side stay excluded.
export function includeEnclosed(
  selected: Array<Triple>,
  length: number,
  indexOf: (sourceIndex: number) => number,
): void {
  if (selected.length < 32 || selected.length * 9 === length) {
    return;
  }
  const n = length / 3;
  const pass = new Set(selected.map((face): number => face[0]));
  const boundary = new Map<number, number>();
  const missing: Array<{ at: number; edges: Triple }> = [];
  const links = new Map<number, Array<number>>();
  for (let i = 0; i < n; i += 3) {
    const edges = keys({ a: indexOf(i), b: indexOf(i + 1), c: indexOf(i + 2) }, n);
    if (pass.has(i)) {
      for (const edge of edges) {
        boundary.set(edge, (boundary.get(edge) ?? 0) + 1);
      }
      continue;
    }
    for (const edge of edges) {
      const list = links.get(edge) ?? [];
      list.push(missing.length);
      links.set(edge, list);
    }
    missing.push({ at: i, edges });
  }
  const visited = new Set<number>();
  const limit = Math.min(128, Math.ceil(selected.length * 0.025));
  for (let i = 0; i < missing.length; i++) {
    if (visited.has(i)) {
      continue;
    }
    const pending = [i];
    visited.add(i);
    const faces: Array<number> = [];
    let enclosed = true;
    let joins = 0;
    for (let k = 0; k < pending.length; k++) {
      const f = missing[pending[k] ?? -1];
      if (f === undefined) {
        continue;
      }
      faces.push(f.at);
      for (const key of f.edges) {
        const list = links.get(key) ?? [];
        const count = boundary.get(key) ?? 0;
        if (list.length + count !== 2) {
          enclosed = false;
        }
        joins += count;
        for (const j of list) {
          enqueue(j, visited, pending);
        }
      }
    }
    if (enclosed && joins >= 3 && faces.length <= limit) {
      for (const i0 of faces) {
        selected.push([i0, i0 + 1, i0 + 2]);
      }
    }
  }
}

// A new triangle may introduce one new corner across a single boundary
// edge, or close a two-edge notch. Never bridge to an unrelated rim vertex.
export function facialDisk(faces: Array<Face>, positions: ReadonlyArray<number>): Array<Face> {
  const n = positions.length / 3;
  const edgeLists = new Map<number, Array<number>>();
  const faceKeys = faces.map((face, i): Triple => {
    const tri = keys(face, n);
    for (const key of tri) {
      const list = edgeLists.get(key) ?? [];
      list.push(i);
      edgeLists.set(key, list);
    }
    return tri;
  });
  const adjacent = new Map<number, number>();
  const used = new Set<number>();
  const done = new Uint8Array(faces.length);
  const output: Array<Face> = [];
  const pending: Array<number> = [];
  let seed = 0;
  let area = 0;
  const x = (id: number): number => positions[id * 3] ?? 0;
  const z = (id: number): number => positions[id * 3 + 2] ?? 0;
  faces.forEach(({ a, b, c }, i): void => {
    const projected = Math.abs((x(b) - x(a)) * (z(c) - z(a)) - (x(c) - x(a)) * (z(b) - z(a)));
    if (projected > area) {
      area = projected;
      seed = i;
    }
  });
  pending.push(seed);
  for (let k = 0; k < pending.length; k++) {
    const id = pending[k] ?? -1;
    const f = faces[id];
    const tri = faceKeys[id];
    if (f === undefined || tri === undefined || done[id] === 1) {
      continue;
    }
    const ids = [f.a, f.b, f.c];
    let shared = 0;
    let orientation = 0;
    let invalid = false;
    for (let j = 0; j < 3; j++) {
      const owner = adjacent.get(tri[j] ?? -1);
      if (owner === undefined) {
        continue;
      }
      shared++;
      const sign = owner === ids[j] ? -1 : 1;
      if (owner < 0 || (orientation !== 0 && orientation !== sign)) {
        invalid = true;
      }
      orientation = sign;
    }
    if (invalid || shared === 3 || (shared === 1 && ids.every((v): boolean => used.has(v)))) {
      continue;
    }
    done[id] = 1;
    const face = orientation === -1 ? { a: f.a, b: f.c, c: f.b } : f;
    output.push(face);
    const corners = [face.a, face.b, face.c];
    const edges = keys(face, n);
    for (let j = 0; j < 3; j++) {
      const from = corners[j] ?? -1;
      const edge = edges[j] ?? -1;
      used.add(from);
      if (adjacent.has(edge)) {
        adjacent.set(edge, -1);
        continue;
      }
      adjacent.set(edge, from);
      for (const next of edgeLists.get(edge) ?? []) {
        if (done[next] !== 1) {
          pending.push(next);
        }
      }
    }
  }
  return output;
}
