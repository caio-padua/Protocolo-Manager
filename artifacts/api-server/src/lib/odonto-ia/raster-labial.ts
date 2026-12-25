// raster-labial.ts — Correção v2: coordenadas físicas (mm) no centro do pixel e rejeição de -Infinity / NaN.

export type V3 = readonly [number, number, number];
export type Tri3 = readonly [V3, V3, V3];

export interface GridLabial {
  readonly x0: number;
  readonly z0: number;
  readonly pxPorMm: number;
  readonly width: number;
  readonly height: number;
}

export interface VisitaRaster {
  readonly index: number;
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly bary: readonly [number, number, number];
}

export const VISIBILIDADE = {
  NENHUM: 0,
  A_NA_FRENTE: 1,
  B_NA_FRENTE: 2,
  EMPATE_ABSTER: 3,
} as const;

const finite3 = (v: V3): boolean =>
  Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);

export function rasterizarTriangulo(
  tri: Tri3,
  grid: GridLabial,
  visit: (p: VisitaRaster) => void,
): void {
  const { x0, z0, pxPorMm, width, height } = grid;
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(z0) ||
    !Number.isFinite(pxPorMm) ||
    pxPorMm <= 0 ||
    !Number.isInteger(width) ||
    width <= 0 ||
    !Number.isInteger(height) ||
    height <= 0
  ) {
    return;
  }

  const [v0, v1, v2] = tri;
  if (!finite3(v0) || !finite3(v1) || !finite3(v2)) {
    return;
  }

  const ax = (v0[0] - x0) * pxPorMm;
  const az = (v0[2] - z0) * pxPorMm;
  const bx = (v1[0] - x0) * pxPorMm;
  const bz = (v1[2] - z0) * pxPorMm;
  const cx = (v2[0] - x0) * pxPorMm;
  const cz = (v2[2] - z0) * pxPorMm;

  const det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (!Number.isFinite(det) || Math.abs(det) <= 1e-12) {
    return;
  }

  const minPx = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
  const maxPx = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)) - 1);
  const minPz = Math.max(0, Math.floor(Math.min(az, bz, cz)));
  const maxPz = Math.min(height - 1, Math.ceil(Math.max(az, bz, cz)) - 1);

  if (minPx > maxPx || minPz > maxPz) {
    return;
  }

  const invDet = 1 / det;
  const epsArea = 1e-9 * Math.abs(det);
  const invPx = 1 / pxPorMm;

  for (let pz = minPz; pz <= maxPz; pz++) {
    const py = pz + 0.5;
    const zMm = z0 + py * invPx;
    const rowIndex = (height - 1 - pz) * width;

    for (let px = minPx; px <= maxPx; px++) {
      const pxx = px + 0.5;
      const xMm = x0 + pxx * invPx;

      const e0 = (cx - bx) * (py - bz) - (cz - bz) * (pxx - bx);
      const e1 = (ax - cx) * (py - cz) - (az - cz) * (pxx - cx);
      const e2 = (bx - ax) * (py - az) - (bz - az) * (pxx - ax);

      const inside =
        det > 0
          ? e0 >= -epsArea && e1 >= -epsArea && e2 >= -epsArea
          : e0 <= epsArea && e1 <= epsArea && e2 <= epsArea;

      if (!inside) {
        continue;
      }

      const w0 = e0 * invDet;
      const w1 = e1 * invDet;
      const w2 = e2 * invDet;
      const soma = w0 + w1 + w2;
      if (!Number.isFinite(soma) || Math.abs(soma) <= 1e-9) {
        continue;
      }

      const b0 = w0 / soma;
      const b1 = w1 / soma;
      const b2 = w2 / soma;
      const y = b0 * v0[1] + b1 * v1[1] + b2 * v2[1];
      if (!Number.isFinite(y)) {
        continue;
      }

      visit({
        index: rowIndex + px,
        x: xMm,
        z: zMm,
        y,
        bary: [b0, b1, b2],
      });
    }
  }
}

export function combinarVisibilidade(
  depthA: Float64Array,
  depthB: Float64Array,
  eps: number,
): Uint8Array {
  if (depthA.length !== depthB.length) {
    throw new RangeError(
      `combinarVisibilidade: tamanhos incompatíveis (${depthA.length} vs ${depthB.length}).`,
    );
  }
  if (!Number.isFinite(eps) || eps < 0) {
    throw new RangeError("combinarVisibilidade: eps deve ser finito e >= 0.");
  }

  const n = depthA.length;
  const out = new Uint8Array(n);

  for (let i = 0; i < n; i++) {
    const a = depthA[i]!;
    const b = depthB[i]!;

    if (Number.isNaN(a) || Number.isNaN(b) || a === Number.NEGATIVE_INFINITY || b === Number.NEGATIVE_INFINITY) {
      throw new RangeError(
        `combinarVisibilidade: profundidade inválida (-Infinity ou NaN) no índice ${i}.`,
      );
    }

    const aAusente = a === Number.POSITIVE_INFINITY;
    const bAusente = b === Number.POSITIVE_INFINITY;

    if (aAusente && bAusente) {
      out[i] = VISIBILIDADE.NENHUM;
      continue;
    }
    if (aAusente) {
      out[i] = VISIBILIDADE.B_NA_FRENTE;
      continue;
    }
    if (bAusente) {
      out[i] = VISIBILIDADE.A_NA_FRENTE;
      continue;
    }

    const diff = a - b;
    if (Math.abs(diff) <= eps) {
      out[i] = VISIBILIDADE.EMPATE_ABSTER;
    } else if (diff < 0) {
      out[i] = VISIBILIDADE.A_NA_FRENTE;
    } else {
      out[i] = VISIBILIDADE.B_NA_FRENTE;
    }
  }

  return out;
}
