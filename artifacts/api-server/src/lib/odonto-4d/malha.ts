// Verificações determinísticas de malha triangular + STL ASCII (ida e volta). O que não é medido aqui é declarado "nao_verificado".
export type Tri = [[number, number, number], [number, number, number], [number, number, number]];
export interface Relatorio {
  fechada: boolean; arestasAbertas: number; volumeMm3: number; orientacaoExterna: boolean;
  caixa: { x: number; y: number; z: number };
  espessuraMinima: "nao_verificado"; margens: "nao_verificado"; contatos: "nao_verificado"; interseccoes: "nao_verificado";
}
const chave = (a: number[], b: number[]) => { const k = (p: number[]) => p.map((n) => n.toFixed(6)).join(","); const x = k(a), y = k(b); return x < y ? `${x}|${y}` : `${y}|${x}`; };
export function analisar(tris: Tri[]): Relatorio {
  const arestas = new Map<string, number>(); let vol = 0;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const t of tris) {
    for (let i = 0; i < 3; i++) { const a = t[i]!, b = t[(i + 1) % 3]!; const k = chave(a, b); arestas.set(k, (arestas.get(k) ?? 0) + 1); for (let j = 0; j < 3; j++) { min[j] = Math.min(min[j]!, a[j]!); max[j] = Math.max(max[j]!, a[j]!); } }
    const [a, b, c] = t; vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  const abertas = [...arestas.values()].filter((n) => n !== 2).length;
  return { fechada: tris.length > 0 && abertas === 0, arestasAbertas: abertas, volumeMm3: Math.abs(vol) < 1e-9 ? 0 : vol, orientacaoExterna: vol > 0,
    caixa: { x: max[0]! - min[0]!, y: max[1]! - min[1]!, z: max[2]! - min[2]! },
    espessuraMinima: "nao_verificado", margens: "nao_verificado", contatos: "nao_verificado", interseccoes: "nao_verificado" };
}
export function paraStlAscii(nome: string, tris: Tri[]): string {
  return `solid ${nome}\n${tris.map((t) => `facet normal 0 0 0\n outer loop\n${t.map((v) => `  vertex ${v[0]} ${v[1]} ${v[2]}`).join("\n")}\n endloop\nendfacet`).join("\n")}\nendsolid ${nome}\n`;
}
export function deStlAscii(txt: string): Tri[] {
  const v = [...txt.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])] as [number, number, number]);
  if (v.length === 0 || v.length % 3 !== 0 || v.some((p) => p.some((n) => !Number.isFinite(n)))) throw new Error("STL ilegível.");
  const out: Tri[] = []; for (let i = 0; i < v.length; i += 3) out.push([v[i]!, v[i + 1]!, v[i + 2]!]); return out;
}
/** Liberação para fabricação exige as TRÊS validações; malha aberta ou medida não verificada bloqueia a "técnica" automática. */
export function validacaoTecnicaAutomatica(r: Relatorio): { ok: boolean; pendencias: string[] } {
  const p: string[] = [];
  if (!r.fechada) p.push(`Malha aberta (${r.arestasAbertas} arestas).`);
  if (r.volumeMm3 <= 0) p.push("Volume não positivo ou orientação invertida.");
  for (const k of ["espessuraMinima", "margens", "contatos", "interseccoes"] as const) if (r[k] === "nao_verificado") p.push(`${k}: ainda não verificado (exige conferência de bancada).`);
  return { ok: p.length === 0, pendencias: p };
}
