// PX-ODONTO-08 (E1): MARGEM DA LENTE medida pelo servidor no STL4 relido (nunca o número digitado ou declarado por quem enviou).
// Método: lança uma grade de raios ao longo do MENOR eixo da caixa; em cada raio soma os trechos "entra no sólido -> sai do sólido" (espessura naquele ponto).
// A margem é a MENOR espessura entre os raios da borda da pegada (raios cujo vizinho já não acerta o sólido). Raio com número ímpar de cruzamentos
// (malha aberta ou autointersecção) é descartado e contado, nunca somado. Unidade: a do STL (milímetros).
import { inspecionarStl } from "./stl-sem-cor";

export const MAX_TRIANGULOS_MEDIDA = 1_500_000;

/** Triângulos (9 números cada) de um STL já aceito pela porta única; null se o arquivo não for um STL válido. */
export function triangulosDoStl(bytes: Buffer): Float64Array | null {
  const insp = inspecionarStl(bytes);
  if (insp.formato === "invalido") return null;
  if (insp.formato === "binario") {
    const n = bytes.readUInt32LE(80), out = new Float64Array(n * 9);
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) out[i * 9 + k] = bytes.readFloatLE(84 + i * 50 + 12 + k * 4);
    return out;
  }
  const v: number[] = [];
  for (const m of bytes.toString("latin1").matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)) v.push(Number(m[1]), Number(m[2]), Number(m[3]));
  return v.length > 0 && v.length % 9 === 0 && v.every(Number.isFinite) ? Float64Array.from(v) : null;
}

export interface MedidaMargem {
  medidaMm: number | null; espessuraMinimaMm: number | null; espessuraMaximaMm: number | null; eixo: 0 | 1 | 2 | null;
  amostrasValidas: number; amostrasBorda: number; amostrasDescartadas: number; motivo: string | null;
}
const semMedida = (motivo: string, extra: Partial<MedidaMargem> = {}): MedidaMargem => ({ medidaMm: null, espessuraMinimaMm: null, espessuraMaximaMm: null, eixo: null, amostrasValidas: 0, amostrasBorda: 0, amostrasDescartadas: 0, motivo, ...extra });

export function medirMargem(tri: Float64Array, grade: number): MedidaMargem {
  const n = tri.length / 9;
  if (!Number.isInteger(grade) || grade < 4 || grade > 512) return semMedida("resolução da grade fora de 4 a 512");
  if (n === 0) return semMedida("STL sem triângulos");
  if (n > MAX_TRIANGULOS_MEDIDA) return semMedida(`STL com ${n} triângulos: acima do limite de ${MAX_TRIANGULOS_MEDIDA} para medir`);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { const x = tri[i + k]!; if (x < lo[k]!) lo[k] = x; if (x > hi[k]!) hi[k] = x; }
  const dim = [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
  const eixo = (dim[0]! <= dim[1]! && dim[0]! <= dim[2]! ? 0 : dim[1]! <= dim[2]! ? 1 : 2) as 0 | 1 | 2;
  const a = eixo === 0 ? 1 : 0, b = eixo === 2 ? 1 : 2;
  if (!(dim[a]! > 0) || !(dim[b]! > 0)) return semMedida("caixa sem área para lançar raios", { eixo });
  const ca = dim[a]! / grade, cb = dim[b]! / grade;
  const cel: number[][] = Array.from({ length: grade * grade }, () => []);
  const ci = (x: number, o: number, c: number) => Math.min(grade - 1, Math.max(0, Math.floor((x - o) / c)));
  for (let t = 0; t < n; t++) {
    const o = t * 9; let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let v = 0; v < 3; v++) { const xa = tri[o + v * 3 + a]!, xb = tri[o + v * 3 + b]!; if (xa < a0) a0 = xa; if (xa > a1) a1 = xa; if (xb < b0) b0 = xb; if (xb > b1) b1 = xb; }
    for (let i = ci(a0, lo[a]!, ca); i <= ci(a1, lo[a]!, ca); i++) for (let j = ci(b0, lo[b]!, cb); j <= ci(b1, lo[b]!, cb); j++) cel[i * grade + j]!.push(t);
  }
  // Os raios usam deslocamentos fixos e irracionais dentro da célula: um raio nunca cai exatamente sobre a diagonal ou a aresta de um triângulo.
  const espessura = new Float64Array(grade * grade).fill(NaN); // NaN = não acertou; -1 = descartado
  const ts: number[] = [];
  let descartadas = 0;
  for (let i = 0; i < grade; i++) for (let j = 0; j < grade; j++) {
    const pa = lo[a]! + (i + 0.4999137) * ca, pb = lo[b]! + (j + 0.5000731) * cb;
    ts.length = 0;
    for (const t of cel[i * grade + j]!) {
      const o = t * 9;
      const a0 = tri[o + a]!, b0 = tri[o + b]!, a1 = tri[o + 3 + a]!, b1 = tri[o + 3 + b]!, a2 = tri[o + 6 + a]!, b2 = tri[o + 6 + b]!;
      const area = (a1 - a0) * (b2 - b0) - (a2 - a0) * (b1 - b0);
      if (Math.abs(area) < 1e-12) continue; // triângulo paralelo ao raio
      const w1 = ((pa - a0) * (b2 - b0) - (a2 - a0) * (pb - b0)) / area, w2 = ((a1 - a0) * (pb - b0) - (pa - a0) * (b1 - b0)) / area, w0 = 1 - w1 - w2;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      ts.push(w0 * tri[o + eixo]! + w1 * tri[o + 3 + eixo]! + w2 * tri[o + 6 + eixo]!);
    }
    if (ts.length === 0) continue;
    if (ts.length % 2 === 1) { espessura[i * grade + j] = -1; descartadas++; continue; }
    ts.sort((x, y) => x - y);
    let soma = 0; for (let k = 0; k < ts.length; k += 2) soma += ts[k + 1]! - ts[k]!;
    espessura[i * grade + j] = soma;
  }
  const dentro = (i: number, j: number) => i >= 0 && j >= 0 && i < grade && j < grade && espessura[i * grade + j]! > 0;
  let validas = 0, borda = 0, margem = Infinity, minima = Infinity, maxima = -Infinity;
  for (let i = 0; i < grade; i++) for (let j = 0; j < grade; j++) {
    const e = espessura[i * grade + j]!;
    if (!(e > 0)) continue;
    validas++; if (e < minima) minima = e; if (e > maxima) maxima = e;
    if (!dentro(i - 1, j) || !dentro(i + 1, j) || !dentro(i, j - 1) || !dentro(i, j + 1)) { borda++; if (e < margem) margem = e; }
  }
  if (validas === 0 || borda === 0) return semMedida("nenhum raio atravessou o sólido (malha aberta ou invertida)", { eixo, amostrasDescartadas: descartadas });
  return { medidaMm: margem, espessuraMinimaMm: minima, espessuraMaximaMm: maxima, eixo, amostrasValidas: validas, amostrasBorda: borda, amostrasDescartadas: descartadas, motivo: null };
}
