// PX-E1-24G: perfil de UMA peça, UMA casca orientada, unidades mm, antes de aceitar o STL4 (adaptado da bancada do Dr. Caio). SOMA ao `conferirIntegridade`; não o substitui.
// Recusa: contagem fora do teto, coordenada não finita, face repetida (mesmos três vértices, em qualquer ordem), área zero, aresta sem par, aresta com mais de duas faces,
// duas faces que percorrem a mesma aresta no MESMO sentido (face invertida), mais de uma casca (ilhas) e volume com sinal não positivo (orientação para dentro).
// O chamador valida escala e cotas ANTES de alocar. Não cobre autointerseções.
export type ResultadoCasca = { ok: true; volumeMm3: number; vertices: number; faces: number } | { ok: false; motivo: string };
export function cascaUnica(v: Float64Array, teto: number): ResultadoCasca {
  const fail = (motivo: string) => ({ ok: false as const, motivo });
  const n = v.length / 9;
  if (!Number.isSafeInteger(teto) || teto < 4 || n < 4 || !Number.isInteger(n) || n > teto) return fail("contagem");
  const pontos = new Map<string, number>(), faces = new Set<string>();
  const arestas = new Map<string, { origem: number; face: number; fechada: boolean }>();
  const pais = Int32Array.from({ length: n }, (_, i) => i);
  function raiz(i: number): number { while (pais[i] !== i) { pais[i] = pais[pais[i]!]!; i = pais[i]!; } return i; }
  let volume6 = 0;
  for (let f = 0; f < n; f++) {
    const t = v.subarray(9 * f, 9 * f + 9);
    if (!t.every(Number.isFinite)) return fail("invalida");
    const ids = [0, 3, 6].map((k) => {
      const p = t.subarray(k, k + 3).join(",");
      if (!pontos.has(p)) pontos.set(p, pontos.size);
      return pontos.get(p)!;
    });
    const key = [...ids].sort((a, b) => a - b).join(",");
    if (faces.has(key)) return fail("repetida");
    faces.add(key);
    const [x, y, z, a, b, c, d, e, g] = t as unknown as number[];
    const nx = (b! - y!) * (g! - z!) - (c! - z!) * (e! - y!), ny = (c! - z!) * (d! - x!) - (a! - x!) * (g! - z!), nz = (a! - x!) * (e! - y!) - (b! - y!) * (d! - x!);
    if (!(Math.hypot(nx, ny, nz) > 0)) return fail("area");
    volume6 += (x! - v[0]!) * nx + (y! - v[1]!) * ny + (z! - v[2]!) * nz;
    for (let j = 0; j < 3; j++) {
      const p = ids[j]!, q = ids[(j + 1) % 3]!, k = p < q ? p + "|" + q : q + "|" + p, anterior = arestas.get(k);
      if (!anterior) arestas.set(k, { origem: p, face: f, fechada: false });
      else {
        if (anterior.fechada || anterior.origem === p) return fail("incidencia_ou_orientacao");
        anterior.fechada = true;
        pais[raiz(f)] = raiz(anterior.face);
      }
    }
  }
  for (const e of arestas.values()) if (!e.fechada) return fail("aberta");
  for (let f = 1; f < n; f++) if (raiz(f) !== raiz(0)) return fail("desconexa");
  if (!Number.isFinite(volume6) || !(volume6 > 0)) return fail("volume_ou_orientacao");
  return { ok: true as const, volumeMm3: volume6 / 6, vertices: pontos.size, faces: n };
}
