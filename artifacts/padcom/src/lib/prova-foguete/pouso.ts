// Pouso vertical de popa ("voltar de ré" / queima retropropulsiva 1D na Lua).
// Engenharia reversa por bisseção para encontrar a altitude exata de ignição
// que zera a velocidade no instante do toque no solo lunar (h = 0, v = 0).
// Parâmetros inspirados num módulo lunar didático (exemplo, não verificado para missão real).

export const PARAMETROS_POUSO_EXEMPLO = {
  /** Gravidade superficial da Lua (m/s²). */
  gravidadeLunarMS2: 1.62,
  /** Altitude inicial de descida (m). */
  altitudeInicialM: 15000,
  /** Velocidade vertical inicial de descida (m/s, negativa = descendo). */
  velocidadeInicialMS: -120,
  /** Massa total inicial com propelente (kg) — exemplo didático. */
  massaInicialKg: 15000,
  /** Massa seca estrutural sem propelente (kg) — exemplo didático. */
  massaSecaKg: 6800,
  /** Empuxo máximo do motor de descida (N) — exemplo didático (~45 kN). */
  empuxoMaxN: 45000,
  /** Impulso específico do motor (s) — exemplo didático (~311 s). */
  ispS: 311,
} as const;

export interface PontoPouso {
  tempoS: number;
  altitudeM: number;
  velocidadeMS: number;
  massaKg: number;
  motorLigado: boolean;
}

export interface ResultadoPousoPopa {
  altitudeIgnicaoM: number;
  tempoIgnicaoS: number;
  tempoTotalS: number;
  velocidadeToqueMS: number;
  propelenteGastoKg: number;
  propelenteRestanteKg: number;
  iteracoesBissecao: number;
  pontos: PontoPouso[];
}

const G0 = 9.80665;

/** Simula a descida 1D: queda livre exata até altitudeIgnicaoM e depois queima contínua com passo fino. */
function simularDescida(altitudeIgnicaoM: number, registrar: boolean): {
  velocidadeNoSoloMS: number;
  tempoIgnicaoS: number;
  tempoTotalS: number;
  massaFinalKg: number;
  pontos: PontoPouso[];
} {
  const { gravidadeLunarMS2, altitudeInicialM, velocidadeInicialMS, massaInicialKg, massaSecaKg, empuxoMaxN, ispS } =
    PARAMETROS_POUSO_EXEMPLO;
  const taxaMassaKgS = empuxoMaxN / (ispS * G0);
  const pontos: PontoPouso[] = registrar ? [{ tempoS: 0, altitudeM: altitudeInicialM, velocidadeMS: velocidadeInicialMS, massaKg: massaInicialKg, motorLigado: false }] : [];

  // Fase 1: queda livre analítica exata de altitudeInicialM até altitudeIgnicaoM.
  const quedaM = Math.max(0, altitudeInicialM - altitudeIgnicaoM);
  const vIgnicao = -Math.sqrt(velocidadeInicialMS * velocidadeInicialMS + 2 * gravidadeLunarMS2 * quedaM);
  const tempoIgnicaoS = (velocidadeInicialMS - vIgnicao) / gravidadeLunarMS2;

  if (registrar && tempoIgnicaoS > 0) {
    const nQueda = 25;
    for (let i = 1; i <= nQueda; i += 1) {
      const ti = (tempoIgnicaoS * i) / nQueda;
      const hi = altitudeInicialM + velocidadeInicialMS * ti - 0.5 * gravidadeLunarMS2 * ti * ti;
      const vi = velocidadeInicialMS - gravidadeLunarMS2 * ti;
      pontos.push({ tempoS: ti, altitudeM: Math.max(0, hi), velocidadeMS: vi, massaKg: massaInicialKg, motorLigado: i === nQueda });
    }
  }

  // Fase 2: queima retropropulsiva contínua (dt = 0,02 s).
  const dt = 0.02;
  let t = tempoIgnicaoS;
  let h = altitudeIgnicaoM;
  let v = vIgnicao;
  let m: number = massaInicialKg;

  for (let step = 0; step < 60000; step += 1) {
    const motorLigado = m > massaSecaKg;
    const empuxo = motorLigado ? empuxoMaxN : 0;
    const a = empuxo / m - gravidadeLunarMS2;

    const hAnt = h;
    const vAnt = v;
    v += a * dt;
    h += vAnt * dt + 0.5 * a * dt * dt;
    if (motorLigado) m = Math.max(massaSecaKg, m - taxaMassaKgS * dt);
    t += dt;

    if (motorLigado && v >= 0 && h > 0) {
      if (registrar) pontos.push({ tempoS: t, altitudeM: h, velocidadeMS: v, massaKg: m, motorLigado });
      return { velocidadeNoSoloMS: Math.sqrt(2 * gravidadeLunarMS2 * h), tempoIgnicaoS, tempoTotalS: t, massaFinalKg: m, pontos };
    }

    if (h <= 0) {
      const frac = hAnt > h ? hAnt / (hAnt - h) : 1;
      const vSolo = vAnt + frac * (v - vAnt);
      const tSolo = t - dt + frac * dt;
      if (registrar) pontos.push({ tempoS: tSolo, altitudeM: 0, velocidadeMS: vSolo, massaKg: m, motorLigado });
      return { velocidadeNoSoloMS: vSolo, tempoIgnicaoS, tempoTotalS: tSolo, massaFinalKg: m, pontos };
    }

    if (registrar && step % 40 === 0) {
      pontos.push({ tempoS: t, altitudeM: h, velocidadeMS: v, massaKg: m, motorLigado });
    }
  }
  return { velocidadeNoSoloMS: v, tempoIgnicaoS, tempoTotalS: t, massaFinalKg: m, pontos };
}

let cachePouso: ResultadoPousoPopa | null = null;

/** Encontra por bisseção a altitude exata de ignição para pouso suave de popa na Lua. */
export function calcularPousoVerticalPopa(): ResultadoPousoPopa {
  if (cachePouso) return cachePouso;

  let lo = 500;
  let hi = PARAMETROS_POUSO_EXEMPLO.altitudeInicialM - 100;
  let iteracoes = 0;

  for (let it = 0; it < 36; it += 1) {
    iteracoes += 1;
    const mid = 0.5 * (lo + hi);
    const res = simularDescida(mid, false);
    // Se vSolo < 0, bateu no chão -> precisa ligar o motor MAIS ALTO (lo = mid).
    // Se vSolo > 0, parou acima do chão -> precisa ligar o motor MAIS BAIXO (hi = mid).
    if (res.velocidadeNoSoloMS < 0) {
      lo = mid;
    } else {
      hi = mid;
    }
    if (Math.abs(res.velocidadeNoSoloMS) < 0.05) break;
  }

  const altitudeIgnicaoM = 0.5 * (lo + hi);
  const finalSim = simularDescida(altitudeIgnicaoM, true);
  const propelenteGastoKg = PARAMETROS_POUSO_EXEMPLO.massaInicialKg - finalSim.massaFinalKg;
  const propelenteRestanteKg = finalSim.massaFinalKg - PARAMETROS_POUSO_EXEMPLO.massaSecaKg;

  cachePouso = {
    altitudeIgnicaoM: Number(altitudeIgnicaoM.toFixed(1)),
    tempoIgnicaoS: Number(finalSim.tempoIgnicaoS.toFixed(1)),
    tempoTotalS: Number(finalSim.tempoTotalS.toFixed(1)),
    velocidadeToqueMS: Number(finalSim.velocidadeNoSoloMS.toFixed(2)),
    propelenteGastoKg: Number(propelenteGastoKg.toFixed(1)),
    propelenteRestanteKg: Number(propelenteRestanteKg.toFixed(1)),
    iteracoesBissecao: iteracoes,
    pontos: finalSim.pontos,
  };
  return cachePouso;
}
