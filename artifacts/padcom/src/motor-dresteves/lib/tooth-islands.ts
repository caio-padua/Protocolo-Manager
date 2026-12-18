// Critério de triagem das etiquetas FDI, em mm e mm². A tolerância de agrupamento
// usa a grade de 0,01 mm. As áreas vêm sempre dos triângulos originais.
const MAX_FACES = 100_000;
const MIN_AREA = 2;
const FRACTION = 0.1;
const RADIX = 131_072;

/**
 * Pede revisão quando uma etiqueta ocupa duas superfícies relevantes.
 * Compartilhar um único ponto não une ilhas. Dados inválidos ou fora do
 * orçamento também exigem revisão, sem amostrar ou renumerar a malha.
 * @param positions - Triângulos consecutivos de um dente, sem índice.
 * @returns Verdadeiro se a atribuição do dente deve ser conferida.
 */
export function suspectIslands(positions: Float32Array): boolean {
  const faces = positions.length / 9;
  if (!Number.isInteger(faces) || faces > MAX_FACES) {
    return true;
  }
  if (faces < 2) {
    return !positions.every((value): boolean => Number.isFinite(value));
  }
  // Cada coordenada ocupa 17 bits. O deslocamento conserva a grade global
  // mesmo com grande translação do scanner. Os 51 bits cabem num inteiro exato.
  const ox = Math.round((positions[0] ?? 0) * 100) - RADIX / 2;
  const oy = Math.round((positions[1] ?? 0) * 100) - RADIX / 2;
  const oz = Math.round((positions[2] ?? 0) * 100) - RADIX / 2;
  // Endereçamento aberto. Nunca descarta uma colisão. O número de posições
  // garante ocupação máxima de 2/3, inclusive se todos os vértices forem distintos.
  // Limite adicional de 80 sondagens por chave. Esgotamento pede revisão.
  const capacity = 2 ** Math.ceil(Math.log2(faces * 4.5));
  const mask = capacity - 1;
  const vertices = new Float64Array(capacity);
  const edges = new Float64Array(capacity);
  const owners = new Uint32Array(capacity);
  function slot(table: Float64Array, key: number, hash: number): number {
    let id = hash & mask;
    const step = (hash >>> 16) | 1;
    for (let collision = 0; collision < 80; collision++) {
      const current = table[id];
      if (current === key || current === 0) {
        table[id] = key;
        return id;
      }
      id = (id + step) & mask;
    }
    return -1;
  }
  function vertex(i: number): number {
    const x = Math.round((positions[i] ?? 0) * 100) - ox;
    const y = Math.round((positions[i + 1] ?? 0) * 100) - oy;
    const z = Math.round((positions[i + 2] ?? 0) * 100) - oz;
    if (!(x >= 0 && x < RADIX && y >= 0 && y < RADIX && z >= 0 && z < RADIX)) {
      return -1;
    }
    const hash = Math.imul(x, 73_856_093) ^ Math.imul(y, 19_349_663) ^ Math.imul(z, 83_492_791);
    return slot(vertices, (x * RADIX + y) * RADIX + z + 1, hash);
  }
  const parents = new Int32Array(faces).fill(-1);
  const areas = new Float64Array(faces);
  function root(i: number): number {
    let current = i;
    while (true) {
      const parent = parents[current] ?? -1;
      if (parent < 0) {
        return current;
      }
      const grandparent = parents[parent] ?? -1;
      if (grandparent >= 0) {
        parents[current] = grandparent;
      }
      current = parent;
    }
  }
  function link(face: number, u: number, v: number): boolean {
    const lo = Math.min(u, v);
    const hi = Math.max(u, v);
    const hash = Math.imul(lo, 83_492_791) ^ Math.imul(hi, 73_856_093);
    const k = slot(edges, lo * capacity + hi + 1, hash);
    if (k < 0) {
      return false;
    }
    const other = (owners[k] ?? 0) - 1;
    if (other < 0) {
      owners[k] = face + 1;
      return true;
    }
    let a = root(face);
    let b = root(other);
    if (a === b) {
      return true;
    }
    // Raízes guardam o tamanho do conjunto com sinal negativo.
    if ((parents[a] ?? 0) > (parents[b] ?? 0)) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    parents[a] = (parents[a] ?? 0) + (parents[b] ?? 0);
    parents[b] = a;
    areas[a] = (areas[a] ?? 0) + (areas[b] ?? 0);
    return true;
  }
  for (let i = 0; i < positions.length; i += 9) {
    const a = vertex(i);
    const b = vertex(i + 3);
    const c = vertex(i + 6);
    if (a < 0 || b < 0 || c < 0) {
      return true;
    }
    if (a === b || a === c || b === c) {
      continue;
    }
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const z = positions[i + 2] ?? 0;
    const ux = (positions[i + 3] ?? 0) - x;
    const uy = (positions[i + 4] ?? 0) - y;
    const uz = (positions[i + 5] ?? 0) - z;
    const vx = (positions[i + 6] ?? 0) - x;
    const vy = (positions[i + 7] ?? 0) - y;
    const vz = (positions[i + 8] ?? 0) - z;
    const area =
      Math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2) / 2;
    if (area <= 1e-9) {
      continue;
    }
    const face = i / 9;
    areas[face] = area;
    if (!link(face, a, b) || !link(face, b, c) || !link(face, c, a)) {
      return true;
    }
  }
  let first = 0;
  let second = 0;
  for (let i = 0; i < faces; i++) {
    if ((parents[i] ?? 0) < 0) {
      const area = areas[i] ?? 0;
      second = Math.max(second, Math.min(first, area));
      first = Math.max(first, area);
    }
  }
  return second >= Math.max(MIN_AREA, first * FRACTION);
}
