// Geometria 2,5D do protótipo PAXODONTO Matrix 4D (SANDBOX).
// Sistema de coordenadas em milímetros:
// - x positivo: do dente 11 em direção ao dente 21 (mesial); x negativo: direção ao dente 12 (distal).
// - y negativo: vestibular (lábio); y positivo: lingual / palatino (língua).
// - z = 0: borda incisal natural do dente 11; z positivo: direção à gengiva (cervical); z negativo: alongamento incisal.

export interface IntervaloY {
  yMin: number; // face vestibular (mais negativa)
  yMax: number; // face lingual (mais positiva)
}

export interface ParametrosLente {
  /** Alongamento incisal em mm (0 a 3). */
  deltaL: number;
  /** Alargamento mesial (fechamento de diastema) em mm (0 a 1,2). */
  deltaW: number;
  /** Volume vestibular adicional em mm (0 a 1). */
  deltaV: number;
  /** Preparo vestibular do esmalte em mm (0 a 1). */
  preparo: number;
  /** Inclinação lingual da borda alongada em mm/mm (0 a 0,6). */
  inclinacaoLingual: number;
}

export const CONSTANTES_MATRIX4D = {
  /** Altura coronária natural do incisivo central superior 11 (mm). */
  alturaCoroa11: 10.5,
  /** Posição X do centro do dente 11 (mm). */
  centro11: 0,
  /** Posição X do centro do dente 21 (mm) -> diastema inicial ~0,8 mm na borda. */
  centro21: 9.3,
  /** Posição X do centro do incisivo lateral 12 (mm). */
  centro12: -7.565,
  /** Espessura mínima segura da cerâmica (mm). */
  espessuraMinima: 0.3,
  /** Espessura máxima segura de esmalte para preparo (mm). */
  esmalteMaximo: 0.8,
  /** Folga interproximal mínima contra o dente 21 (mm). */
  folgaProximalMin: 0.05,
  /** Folga oclusal dinâmica mínima contra o antagonista inferior (mm). */
  folgaOclusalMin: 0.1,
  /** Recuo cervical mínimo em relação à margem gengival (mm). */
  recuoGengivalMin: 0.2,
  /** Inclinação lingual natural da borda incisal (mm/mm). */
  inclinacaoNatural: 0.2,
  /** Faixa estética didática de proporção largura/altura (%). */
  proporcaoEsteticaMin: 75,
  proporcaoEsteticaMax: 85,
  /** Grade espacial de avaliação (resolução ~0,1 mm). */
  gradeXMin: -4.6,
  gradeXMax: 6.2,
  gradeDX: 0.1,
  gradeZMin: -3.4,
  gradeZMax: 10.4,
  gradeDZ: 0.1,
} as const;

export const LIMITES_PARAMETROS = {
  deltaL: { min: 0, max: 3, passo: 0.05 },
  deltaW: { min: 0, max: 1.2, passo: 0.05 },
  deltaV: { min: 0, max: 1, passo: 0.05 },
  preparo: { min: 0, max: 1, passo: 0.05 },
  inclinacaoLingual: { min: 0, max: 0.6, passo: 0.02 },
} as const;

/** Alvo padrão do dentista (gera conflitos propositais para demonstrar a engenharia reversa). */
export const ALVO_DENTISTA_PADRAO: ParametrosLente = {
  deltaL: 2.0,
  deltaW: 0.8,
  deltaV: 0.3,
  preparo: 0.2,
  inclinacaoLingual: CONSTANTES_MATRIX4D.inclinacaoNatural,
};

// Nós do perfil anatômico do dente 11 (z em mm, meia-largura a, face labial, face lingual).
const NOS_Z = [0, 1, 2, 3, 4, 6, 8, 10.5];
const NOS_A = [3.9, 4.15, 4.25, 4.2, 4.1, 3.8, 3.5, 3.1];
const NOS_LAB = [-3.2, -3.4, -3.55, -3.65, -3.7, -3.7, -3.5, -2.9];
const NOS_LING = [-2.1, -1.4, -0.2, 1.0, 1.9, 2.9, 3.4, 3.7];

/** Interpolador cúbico monotônico por partes (PCHIP — Fritsch-Carlson). */
export function criarPchip(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length;
  const h: number[] = [];
  const delta: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    h.push(xs[i + 1] - xs[i]);
    delta.push((ys[i + 1] - ys[i]) / h[i]);
  }
  const d: number[] = new Array(n).fill(0);

  // Derivadas internas com média harmônica ponderada (preserva monotonicidade).
  for (let i = 1; i < n - 1; i += 1) {
    if (delta[i - 1] * delta[i] > 0) {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      d[i] = (w1 + w2) / (w1 / delta[i - 1] + w2 / delta[i]);
    } else {
      d[i] = 0;
    }
  }

  // Derivadas de contorno (fórmula não-centrada de três pontos com limite de sinal).
  const ajustarBorda = (di: number, d0: number, d1: number): number => {
    if (di * d0 <= 0) return 0;
    if (d0 * d1 <= 0 && Math.abs(di) > Math.abs(3 * d0)) return 3 * d0;
    return di;
  };
  d[0] = ajustarBorda(((2 * h[0] + h[1]) * delta[0] - h[0] * delta[1]) / (h[0] + h[1]), delta[0], delta[1]);
  d[n - 1] = ajustarBorda(
    ((2 * h[n - 2] + h[n - 3]) * delta[n - 2] - h[n - 2] * delta[n - 3]) / (h[n - 2] + h[n - 3]),
    delta[n - 2],
    delta[n - 3],
  );

  return (x: number): number => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0;
    let hi = n - 2;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (x >= xs[mid] && x <= xs[mid + 1]) {
        lo = mid;
        break;
      }
      if (x < xs[mid]) hi = mid - 1;
      else lo = mid + 1;
    }
    const i = Math.min(n - 2, Math.max(0, lo));
    const t = (x - xs[i]) / h[i];
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    return h00 * ys[i] + h10 * h[i] * d[i] + h01 * ys[i + 1] + h11 * h[i] * d[i + 1];
  };
}

const pchipA = criarPchip(NOS_Z, NOS_A);
const pchipLab = criarPchip(NOS_Z, NOS_LAB);
const pchipLing = criarPchip(NOS_Z, NOS_LING);

export interface PerfilCoroa {
  /** Meia-largura em x (mm). */
  a: number;
  /** Face labial mais saliente (y negativo). */
  lab: number;
  /** Face lingual mais posterior (y positivo). */
  ling: number;
  /** Centro da seção elíptica em y. */
  cy: number;
  /** Semieixo em y. */
  b: number;
}

/** Perfil da seção transversal do dente 11 natural em uma altura z ∈ [0, 10,5]. */
export function perfilNatural11(z: number): PerfilCoroa {
  const a = pchipA(z);
  const lab = pchipLab(z);
  const ling = pchipLing(z);
  return { a, lab, ling, cy: 0.5 * (lab + ling), b: 0.5 * (ling - lab) };
}

/** Intervalo em y ocupado por um dente genérico (seção elíptica) na coluna (x, z). */
function intervaloDente(
  x: number,
  z: number,
  centroX: number,
  escalaLargura: number,
  escalaAltura: number,
  escalaEspessura: number,
): IntervaloY | null {
  const hMax = CONSTANTES_MATRIX4D.alturaCoroa11 * escalaAltura;
  if (z < 0 || z > hMax) return null;
  const zRef = z / escalaAltura;
  const p = perfilNatural11(zRef);
  const a = p.a * escalaLargura;
  const u = (x - centroX) / a;
  if (Math.abs(u) >= 1) return null;
  const raiz = Math.sqrt(Math.max(0, 1 - u * u));
  const b = p.b * escalaEspessura;
  return {
    yMin: p.cy - b * raiz,
    yMax: p.cy + b * raiz,
  };
}

/** Intervalo em y do dente 11 natural na coluna (x, z). */
export function dente11Natural(x: number, z: number): IntervaloY | null {
  return intervaloDente(x, z, CONSTANTES_MATRIX4D.centro11, 1, 1, 1);
}

/** Intervalo em y do incisivo central vizinho 21 na coluna (x, z). */
export function dente21Natural(x: number, z: number): IntervaloY | null {
  return intervaloDente(x, z, CONSTANTES_MATRIX4D.centro21, 1, 1, 1);
}

/** Intervalo em y do incisivo lateral vizinho 12 na coluna (x, z). */
export function dente12Natural(x: number, z: number): IntervaloY | null {
  return intervaloDente(x, z, CONSTANTES_MATRIX4D.centro12, 0.78, 0.86, 0.85);
}

/** Altura da margem gengival + papila interdental entre 11 e 21: zp(x) em mm. */
export function margemGengivalZ(x: number): number {
  const d = (x - 4.65) / 1.0;
  return CONSTANTES_MATRIX4D.alturaCoroa11 - 3.5 * Math.exp(-(d * d));
}

/** Peso de suavização vestibular/preparo ao longo da altura z (0,6 na borda -> 1 no terço médio -> 0,5 na cervical). */
export function pesoVestibular(z: number): number {
  const H = CONSTANTES_MATRIX4D.alturaCoroa11;
  if (z <= 0) return 0.6;
  if (z < 1.5) {
    const t = z / 1.5;
    return 0.6 + 0.4 * (0.5 - 0.5 * Math.cos(Math.PI * t));
  }
  if (z <= 7.0) return 1.0;
  if (z < H) {
    const t = (z - 7.0) / (H - 7.0);
    return 1.0 - 0.5 * (0.5 - 0.5 * Math.cos(Math.PI * t));
  }
  return 0.5;
}

/** Fator de alargamento mesial g(z): 1 até z = 2 mm, cai em cos² até 0 em z = 8 mm. */
export function fatorAlargamentoMesial(z: number): number {
  if (z <= 2.0) return 1.0;
  if (z >= 8.0) return 0.0;
  const t = (z - 2.0) / 6.0;
  const c = Math.cos(0.5 * Math.PI * t);
  return c * c;
}

/** Dente 11 após o preparo vestibular p (remove p·wp(z) da face labial). */
export function dente11Preparado(x: number, z: number, preparo: number): IntervaloY | null {
  const nat = dente11Natural(x, z);
  if (!nat) return null;
  const corte = Math.max(0, preparo) * pesoVestibular(z);
  const yMin = nat.yMin + corte;
  if (yMin >= nat.yMax) return null;
  return { yMin, yMax: nat.yMax };
}

/** Limite máximo de x (lado do 21) que a asa mesial pode atingir sem violar a folga proximal de 0,05 mm. */
export function limiteProximalX(z: number): number {
  const p = perfilNatural11(Math.max(0, Math.min(CONSTANTES_MATRIX4D.alturaCoroa11, z)));
  return CONSTANTES_MATRIX4D.centro21 - p.a - CONSTANTES_MATRIX4D.folgaProximalMin;
}

/** Limite máximo de x permitido pela papila gengival na altura z (com recuo de 0,20 mm). */
export function limiteGengivalAsaX(z: number): number {
  const H = CONSTANTES_MATRIX4D.alturaCoroa11;
  const zMaxPapila = H - CONSTANTES_MATRIX4D.recuoGengivalMin;
  if (z > zMaxPapila) return -Infinity;
  // zp(x) - 0,2 >= z  =>  3,5 * exp(-((x - 4,65)/1)^2) <= H - 0,2 - z
  const margem = zMaxPapila - z;
  if (margem >= 3.5) return Infinity;
  if (margem <= 0) return -Infinity;
  const razao = margem / 3.5;
  // Para x < 4,65 (lado do dente 11), a papila impõe x <= 4,65 - sqrt(-ln(razao)).
  return 4.65 - Math.sqrt(Math.max(0, -Math.log(razao)));
}

/** Gera o vetor de coordenadas da grade (incluindo extremos). */
export function montarEixo(min: number, max: number, passo: number): number[] {
  const n = Math.round((max - min) / passo) + 1;
  const arr: number[] = new Array(n);
  for (let i = 0; i < n; i += 1) {
    arr[i] = Number((min + i * passo).toFixed(4));
  }
  return arr;
}
