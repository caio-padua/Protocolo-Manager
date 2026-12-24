// PX-E1-24F: integridade de malha de triângulos (arestas abertas, arestas compartilhadas por mais de duas faces, triângulos degenerados).
// Duas políticas, ditas em voz alta no resultado:
//   STL1 (escaneamento da arcada): bordas abertas são ESPERADAS (o scanner não fecha a base); aceitas e CATALOGADAS (quantidade), nunca escondidas.
//   STL4 (peça final): exige fechamento total (zero borda aberta, zero aresta compartilhada por 3+ faces, zero degenerado).
// Puro e determinístico. Só mede.
export interface Integridade {
  triangulos: number; vertices: number; arestasAbertas: number; arestasNaoVariedade: number; degenerados: number; fechada: boolean;
}
const ESCALA = 1e4; // vértices iguais até 0,0001 mm contam como o mesmo ponto
export function analisarIntegridade(tri: ArrayLike<number>): Integridade {
  const n = Math.floor(tri.length / 9);
  const ids = new Map<string, number>(), arestas = new Map<number, number>();
  let degenerados = 0;
  const id = (x: number, y: number, z: number): number => {
    const k = `${Math.round(x * ESCALA)},${Math.round(y * ESCALA)},${Math.round(z * ESCALA)}`;
    let v = ids.get(k); if (v === undefined) { v = ids.size; ids.set(k, v); } return v;
  };
  for (let t = 0; t < n; t++) {
    const o = t * 9, a = id(tri[o]!, tri[o + 1]!, tri[o + 2]!), b = id(tri[o + 3]!, tri[o + 4]!, tri[o + 5]!), c = id(tri[o + 6]!, tri[o + 7]!, tri[o + 8]!);
    if (a === b || b === c || a === c) { degenerados++; continue; }
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const lo = Math.min(p, q), hi = Math.max(p, q), k = lo * 67_108_864 + hi;
      arestas.set(k, (arestas.get(k) ?? 0) + 1);
    }
  }
  let abertas = 0, naoVar = 0;
  for (const c of arestas.values()) { if (c === 1) abertas++; else if (c > 2) naoVar++; }
  return { triangulos: n, vertices: ids.size, arestasAbertas: abertas, arestasNaoVariedade: naoVar, degenerados, fechada: n > 0 && abertas === 0 && naoVar === 0 && degenerados === 0 };
}
export type PoliticaMalha = "arcada_aberta_catalogada" | "peca_fechada";
export function conferirIntegridade(tri: ArrayLike<number> | undefined, politica: PoliticaMalha): { ok: boolean; detalhe: string; integridade: Integridade | null } {
  if (!tri || tri.length < 9) return { ok: false, detalhe: "Não medido: triângulos ilegíveis.", integridade: null };
  const g = analisarIntegridade(tri);
  const cat = `${g.arestasAbertas} aresta(s) aberta(s), ${g.arestasNaoVariedade} aresta(s) compartilhada(s) por mais de duas faces, ${g.degenerados} triângulo(s) degenerado(s), em ${g.triangulos} triângulos.`;
  if (politica === "arcada_aberta_catalogada") return { ok: g.triangulos > g.degenerados, detalhe: `Arcada (STL1): bordas abertas aceitas e catalogadas: ${cat}`, integridade: g };
  return { ok: g.fechada, detalhe: g.fechada ? `Peça (STL4) fechada: ${cat}` : `Peça (STL4) NÃO fechada: ${cat}`, integridade: g };
}
