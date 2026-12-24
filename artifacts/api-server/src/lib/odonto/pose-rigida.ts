// PX-E1-24F: pose rígida e escala, conferidas NO SERVIDOR. Nada de "confirmed" autodeclarado: a confirmação nasce aqui, do cálculo, nunca do corpo recebido.
//   Pose: matriz 4x4 (linha por linha, 16 números), parte de rotação ortonormal com determinante +1, última linha 0 0 0 1, translação finita.
//   Lastro: pontos correspondentes (referência -> alvo); mínimo 3 não colineares; o resíduo é calculado aqui contra a tolerância.
//   Escala: a conversão metro -> milímetro acontece UMA vez; segunda conversão é recusada.
export type M16 = readonly number[];
const TOL_ORTO = 1e-6;
export interface ResultadoPose { ok: boolean; motivo: string | null }
const finito = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
export function validarPoseRigida(entrada: unknown): ResultadoPose {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return { ok: false, motivo: "pose ausente ou em formato inválido" };
  const o = entrada as Record<string, unknown>;
  for (const k of ["confirmed", "confirmado", "validada", "validated"]) if (k in o) return { ok: false, motivo: `o campo "${k}" não é aceito: a confirmação da pose é calculada pelo servidor` };
  const m = o.matriz;
  if (!Array.isArray(m) || m.length !== 16 || !m.every(finito)) return { ok: false, motivo: "matriz precisa ter 16 números finitos" };
  const r = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]] as number[][];
  if (m[12] !== 0 || m[13] !== 0 || m[14] !== 0 || m[15] !== 1) return { ok: false, motivo: "última linha da matriz precisa ser 0 0 0 1 (sem perspectiva)" };
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const d = r[i]![0]! * r[j]![0]! + r[i]![1]! * r[j]![1]! + r[i]![2]! * r[j]![2]!;
    if (Math.abs(d - (i === j ? 1 : 0)) > TOL_ORTO) return { ok: false, motivo: "rotação não ortonormal (escala, cisalhamento ou espelho embutido)" };
  }
  const det = r[0]![0]! * (r[1]![1]! * r[2]![2]! - r[1]![2]! * r[2]![1]!) - r[0]![1]! * (r[1]![0]! * r[2]![2]! - r[1]![2]! * r[2]![0]!) + r[0]![2]! * (r[1]![0]! * r[2]![1]! - r[1]![1]! * r[2]![0]!);
  if (Math.abs(det - 1) > TOL_ORTO) return { ok: false, motivo: `determinante ${det.toFixed(6)}: precisa ser +1 (rotação própria, sem espelhamento)` };
  return { ok: true, motivo: null };
}
type P3 = readonly [number, number, number];
const aplicar = (m: M16, p: P3): P3 => [m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2] + m[3]!, m[4]! * p[0] + m[5]! * p[1] + m[6]! * p[2] + m[7]!, m[8]! * p[0] + m[9]! * p[1] + m[10]! * p[2] + m[11]!];
export interface ResultadoLastro { confirmada: boolean; motivo: string | null; rmsMm: number | null; maximoMm: number | null }
/** Lastro = pontos correspondentes. A pose só é CONFIRMADA se for rígida, tiver ao menos 3 pontos não colineares e o resíduo couber na tolerância. */
export function conferirLastro(pose: unknown, referencia: readonly P3[], alvo: readonly P3[], toleranciaMm: number): ResultadoLastro {
  const v = validarPoseRigida(pose);
  if (!v.ok) return { confirmada: false, motivo: v.motivo, rmsMm: null, maximoMm: null };
  if (referencia.length !== alvo.length || referencia.length < 3) return { confirmada: false, motivo: "lastro precisa de ao menos 3 pontos correspondentes, em número igual nos dois lados", rmsMm: null, maximoMm: null };
  if (![...referencia, ...alvo].every((p) => p.length === 3 && p.every(finito))) return { confirmada: false, motivo: "ponto do lastro não finito", rmsMm: null, maximoMm: null };
  // não colinearidade: algum triângulo de pontos com área > 0
  const [a, b] = [referencia[0]!, referencia[1]!];
  let area = 0;
  for (let i = 2; i < referencia.length; i++) {
    const c = referencia[i]!, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    area = Math.max(area, Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx));
  }
  if (!(area > 1e-9)) return { confirmada: false, motivo: "pontos do lastro colineares ou repetidos: não fixam a pose", rmsMm: null, maximoMm: null };
  const m = ((pose as { matriz: M16 }).matriz);
  let soma = 0, max = 0;
  referencia.forEach((p, i) => { const q = aplicar(m, p), t = alvo[i]!, d = Math.hypot(q[0] - t[0], q[1] - t[1], q[2] - t[2]); soma += d * d; if (d > max) max = d; });
  const rms = Math.sqrt(soma / referencia.length);
  return { confirmada: max <= toleranciaMm, motivo: max <= toleranciaMm ? null : `resíduo máximo ${max.toFixed(4)} mm acima da tolerância ${toleranciaMm} mm`, rmsMm: rms, maximoMm: max };
}
export type UnidadeEscala = "mm" | "m";
/** Converte coordenadas para milímetros UMA vez. `jaConvertido` precisa vir do registro do servidor; segunda conversão lança erro (metro x milímetro aplicado duas vezes). */
export function paraMilimetros(valores: ArrayLike<number>, unidade: UnidadeEscala, jaConvertido: boolean): Float64Array {
  if (jaConvertido) throw new Error("escala já convertida para milímetros: converter de novo multiplicaria por mil outra vez");
  const f = unidade === "m" ? 1000 : 1;
  return Float64Array.from(Array.from(valores, (x) => x * f));
}
/** Plausibilidade de unidade: peça dentária em milímetros tem o maior eixo entre 2 e 200 mm; fora disso a unidade declarada é suspeita. */
export function escalaPlausivelMm(maiorEixoMm: number): boolean { return maiorEixoMm >= 2 && maiorEixoMm <= 200; }
