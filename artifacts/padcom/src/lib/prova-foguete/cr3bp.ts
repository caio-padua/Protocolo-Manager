// Problema Restrito de Três Corpos Plano (CR3BP) no referencial baricêntrico rotativo Terra–Lua.
// Integrador adaptativo Dormand–Prince (RK45) + engenharia reversa (método de tiro / bisseção)
// para encontrar uma trajetória de retorno livre Terra -> Lua -> Terra.
// Protótipo SANDBOX de prova de método numérico (não é engenharia de missão espacial real).

export const CONSTANTES_CR3BP = {
  /** Parâmetro gravitacional padrão da Terra (km³/s²). */
  gmTerra: 398600.4418,
  /** Parâmetro gravitacional padrão da Lua (km³/s²). */
  gmLua: 4902.800066,
  /** Distância média Terra–Lua (km). */
  distanciaTerraLuaKm: 384400,
  /** Raio equatorial da Terra (km). */
  raioTerraKm: 6378.137,
  /** Raio médio da Lua (km). */
  raioLuaKm: 1737.4,
  /** Altitude alvo da órbita terrestre baixa (LEO) de partida (km). */
  altitudeLeoAlvoKm: 200,
  /** Altitude alvo do perilune atrás da Lua (km). */
  altitudePeriluneAlvoKm: 225,
} as const;

export const MU_TERRA_LUA =
  CONSTANTES_CR3BP.gmLua / (CONSTANTES_CR3BP.gmTerra + CONSTANTES_CR3BP.gmLua);
export const UNIDADE_TEMPO_S = Math.sqrt(
  Math.pow(CONSTANTES_CR3BP.distanciaTerraLuaKm, 3) /
    (CONSTANTES_CR3BP.gmTerra + CONSTANTES_CR3BP.gmLua),
);
export const UNIDADE_VELOCIDADE_KM_S =
  CONSTANTES_CR3BP.distanciaTerraLuaKm / UNIDADE_TEMPO_S;

export type EstadoCR3BP = [number, number, number, number]; // [x, y, vx, vy] adimensionais

export interface PontoTrajetoria {
  tAdim: number;
  dias: number;
  /** Coordenadas no referencial rotativo (adimensionais; 1 = 384.400 km). */
  xRot: number;
  yRot: number;
  /** Coordenadas no referencial inercial baricêntrico (adimensionais). */
  xIner: number;
  yIner: number;
  /** Posição da Lua no referencial inercial neste instante. */
  luaXIner: number;
  luaYIner: number;
  /** Velocidade inercial (km/s). */
  velocidadeKmS: number;
  /** Altitude sobre a Terra (km) e sobre a Lua (km). */
  altitudeTerraKm: number;
  altitudeLuaKm: number;
  /** Constante de Jacobi neste ponto. */
  jacobi: number;
}

export interface ResultadoRetornoLivre {
  pontos: PontoTrajetoria[];
  /** Impulso de injeção translunar (TLI) a partir da órbita circular de 200 km (km/s). */
  deltaVTliKmS: number;
  /** Velocidade inercial no perigeu de partida e reentrada (km/s). */
  velocidadeReentradaKmS: number;
  /** Altitude mínima atingida atrás da Lua (km). */
  periluneKm: number;
  /** Altitude do perigeu de partida (km). */
  perigeuPartidaKm: number;
  /** Altitude do perigeu de retorno à Terra (km). */
  perigeuRetornoKm: number;
  /** Tempo de ida até o perilune (dias). */
  tempoIdaDias: number;
  /** Tempo total ida e volta (dias). */
  tempoTotalDias: number;
  /** Constante de Jacobi inicial e variação máxima absoluta ao longo de toda a integração. */
  jacobiInicial: number;
  desvioMaximoJacobi: number;
  /** Erro de simetria da reversão temporal ("voltar de ré"): distância em km entre ida espelhada e volta. */
  erroSimetriaReversaKm: number;
  /** Iterações da engenharia reversa (bisseção). */
  iteracoesSolver: number;
}

/** Derivada do sistema CR3BP plano no referencial baricêntrico rotativo. */
export function derivadaCR3BP(s: EstadoCR3BP): EstadoCR3BP {
  const [x, y, vx, vy] = s;
  const x1 = x + MU_TERRA_LUA;
  const x2 = x - (1 - MU_TERRA_LUA);
  const r1Sq = x1 * x1 + y * y;
  const r2Sq = x2 * x2 + y * y;
  const r1_3 = r1Sq * Math.sqrt(r1Sq);
  const r2_3 = r2Sq * Math.sqrt(r2Sq);
  const ax = 2 * vy + x - ((1 - MU_TERRA_LUA) * x1) / r1_3 - (MU_TERRA_LUA * x2) / r2_3;
  const ay = -2 * vx + y - ((1 - MU_TERRA_LUA) * y) / r1_3 - (MU_TERRA_LUA * y) / r2_3;
  return [vx, vy, ax, ay];
}

/** Constante de Jacobi C (invariante exato de energia no referencial rotativo). */
export function constanteJacobi(s: EstadoCR3BP): number {
  const [x, y, vx, vy] = s;
  const r1 = Math.hypot(x + MU_TERRA_LUA, y);
  const r2 = Math.hypot(x - (1 - MU_TERRA_LUA), y);
  return x * x + y * y + (2 * (1 - MU_TERRA_LUA)) / r1 + (2 * MU_TERRA_LUA) / r2 - (vx * vx + vy * vy);
}

/** Um passo adaptativo Dormand–Prince RK45 (retorna estado de 5ª ordem e erro estimado). */
function passoDormandPrince(s: EstadoCR3BP, h: number): { proximo: EstadoCR3BP; erro: number } {
  const k1 = derivadaCR3BP(s);
  const s2: EstadoCR3BP = [
    s[0] + h * (1 / 5) * k1[0],
    s[1] + h * (1 / 5) * k1[1],
    s[2] + h * (1 / 5) * k1[2],
    s[3] + h * (1 / 5) * k1[3],
  ];
  const k2 = derivadaCR3BP(s2);
  const s3: EstadoCR3BP = [
    s[0] + h * ((3 / 40) * k1[0] + (9 / 40) * k2[0]),
    s[1] + h * ((3 / 40) * k1[1] + (9 / 40) * k2[1]),
    s[2] + h * ((3 / 40) * k1[2] + (9 / 40) * k2[2]),
    s[3] + h * ((3 / 40) * k1[3] + (9 / 40) * k2[3]),
  ];
  const k3 = derivadaCR3BP(s3);
  const s4: EstadoCR3BP = [
    s[0] + h * ((44 / 45) * k1[0] - (56 / 15) * k2[0] + (32 / 9) * k3[0]),
    s[1] + h * ((44 / 45) * k1[1] - (56 / 15) * k2[1] + (32 / 9) * k3[1]),
    s[2] + h * ((44 / 45) * k1[2] - (56 / 15) * k2[2] + (32 / 9) * k3[2]),
    s[3] + h * ((44 / 45) * k1[3] - (56 / 15) * k2[3] + (32 / 9) * k3[3]),
  ];
  const k4 = derivadaCR3BP(s4);
  const s5: EstadoCR3BP = [
    s[0] + h * ((19372 / 6561) * k1[0] - (25360 / 2187) * k2[0] + (64448 / 6561) * k3[0] - (212 / 729) * k4[0]),
    s[1] + h * ((19372 / 6561) * k1[1] - (25360 / 2187) * k2[1] + (64448 / 6561) * k3[1] - (212 / 729) * k4[1]),
    s[2] + h * ((19372 / 6561) * k1[2] - (25360 / 2187) * k2[2] + (64448 / 6561) * k3[2] - (212 / 729) * k4[2]),
    s[3] + h * ((19372 / 6561) * k1[3] - (25360 / 2187) * k2[3] + (64448 / 6561) * k3[3] - (212 / 729) * k4[3]),
  ];
  const k5 = derivadaCR3BP(s5);
  const s6: EstadoCR3BP = [
    s[0] + h * ((9017 / 3168) * k1[0] - (355 / 33) * k2[0] + (46732 / 5247) * k3[0] + (49 / 176) * k4[0] - (5103 / 18656) * k5[0]),
    s[1] + h * ((9017 / 3168) * k1[1] - (355 / 33) * k2[1] + (46732 / 5247) * k3[1] + (49 / 176) * k4[1] - (5103 / 18656) * k5[1]),
    s[2] + h * ((9017 / 3168) * k1[2] - (355 / 33) * k2[2] + (46732 / 5247) * k3[2] + (49 / 176) * k4[2] - (5103 / 18656) * k5[2]),
    s[3] + h * ((9017 / 3168) * k1[3] - (355 / 33) * k2[3] + (46732 / 5247) * k3[3] + (49 / 176) * k4[3] - (5103 / 18656) * k5[3]),
  ];
  const k6 = derivadaCR3BP(s6);

  // Solução de 5ª ordem.
  const y5: EstadoCR3BP = [
    s[0] + h * ((35 / 384) * k1[0] + (500 / 1113) * k3[0] + (125 / 192) * k4[0] - (2187 / 6784) * k5[0] + (11 / 84) * k6[0]),
    s[1] + h * ((35 / 384) * k1[1] + (500 / 1113) * k3[1] + (125 / 192) * k4[1] - (2187 / 6784) * k5[1] + (11 / 84) * k6[1]),
    s[2] + h * ((35 / 384) * k1[2] + (500 / 1113) * k3[2] + (125 / 192) * k4[2] - (2187 / 6784) * k5[2] + (11 / 84) * k6[2]),
    s[3] + h * ((35 / 384) * k1[3] + (500 / 1113) * k3[3] + (125 / 192) * k4[3] - (2187 / 6784) * k5[3] + (11 / 84) * k6[3]),
  ];
  const k7 = derivadaCR3BP(y5);

  // Erro entre 5ª e 4ª ordem.
  let maxErr = 0;
  for (let i = 0; i < 4; i += 1) {
    const e = Math.abs(
      h *
        ((71 / 57600) * k1[i] -
          (71 / 16695) * k3[i] +
          (71 / 1920) * k4[i] -
          (17253 / 339200) * k5[i] +
          (22 / 525) * k6[i] -
          (1 / 40) * k7[i]),
    );
    if (e > maxErr) maxErr = e;
  }
  return { proximo: y5, erro: maxErr };
}

/** Integra o CR3BP de t = 0 até tAlvo (positivo ou negativo) usando Dormand–Prince adaptativo. */
export function integrarCR3BP(
  estadoInicial: EstadoCR3BP,
  tAlvo: number,
  tol = 1e-10,
  registrarPassos = false,
): { estadoFinal: EstadoCR3BP; historico: Array<{ t: number; s: EstadoCR3BP }> } {
  const dir = tAlvo >= 0 ? 1 : -1;
  let t = 0;
  let s: EstadoCR3BP = [...estadoInicial];
  let h = dir * Math.min(0.002, Math.abs(tAlvo));
  const historico: Array<{ t: number; s: EstadoCR3BP }> = registrarPassos ? [{ t: 0, s: [...s] }] : [];

  let guard = 0;
  while (dir * (tAlvo - t) > 1e-12 && guard < 25000) {
    guard += 1;
    if (dir * (t + h - tAlvo) > 0) h = tAlvo - t;
    const { proximo, erro } = passoDormandPrince(s, h);
    if (erro <= tol || Math.abs(h) < 1e-9) {
      t += h;
      s = proximo;
      if (registrarPassos) historico.push({ t, s: [...s] });
      const fator = erro > 1e-15 ? Math.min(2.5, Math.max(0.5, 0.9 * Math.pow(tol / erro, 0.2))) : 2.0;
      h *= fator;
      if (Math.abs(h) > 0.015) h = dir * 0.015;
    } else {
      const fator = Math.max(0.2, 0.9 * Math.pow(tol / erro, 0.25));
      h *= fator;
    }
  }
  return { estadoFinal: s, historico };
}

/** A partir do perilune simétrico (x0, 0, 0, vy0), integra para trás até o perigeu da Terra. */
function encontrarPerigeuTras(x0: number, vy0: number): { altTerraKm: number; tIda: number; estadoPerigeu: EstadoCR3BP } {
  const rTerraAdim = CONSTANTES_CR3BP.raioTerraKm / CONSTANTES_CR3BP.distanciaTerraLuaKm;
  let s: EstadoCR3BP = [x0, 0, 0, vy0];
  let t = 0;
  let h = -0.002;
  let minR1 = Infinity;
  let tMin = 0;
  let sMin: EstadoCR3BP = [...s];

  for (let i = 0; i < 6000; i += 1) {
    const r1 = Math.hypot(s[0] + MU_TERRA_LUA, s[1]);
    if (r1 < minR1) {
      minR1 = r1;
      tMin = -t;
      sMin = [...s];
    }
    if (t < -0.35 && r1 > minR1 + 0.008 && minR1 < 0.05) break;
    if (r1 < rTerraAdim * 0.4) break;

    const { proximo, erro } = passoDormandPrince(s, h);
    if (erro <= 1e-9 || Math.abs(h) < 1e-8) {
      t += h;
      s = proximo;
      const fator = erro > 1e-15 ? Math.min(2, Math.max(0.5, 0.9 * Math.pow(1e-9 / erro, 0.2))) : 1.5;
      h = Math.max(-0.008, h * fator);
    } else {
      h *= Math.max(0.25, 0.9 * Math.pow(1e-9 / erro, 0.25));
    }
  }
  return {
    altTerraKm: (minR1 - rTerraAdim) * CONSTANTES_CR3BP.distanciaTerraLuaKm,
    tIda: tMin,
    estadoPerigeu: sMin,
  };
}

let cacheRetornoLivre: ResultadoRetornoLivre | null = null;

/**
 * Resolve por engenharia reversa (bisseção) e integra a trajetória completa de retorno livre
 * Terra (LEO ~200 km) -> Lua (perilune ~225 km) -> Terra (~200 km).
 */
export function calcularRetornoLivreLunar(): ResultadoRetornoLivre {
  if (cacheRetornoLivre) return cacheRetornoLivre;

  const rLuaAdim = CONSTANTES_CR3BP.raioLuaKm / CONSTANTES_CR3BP.distanciaTerraLuaKm;
  const rTerraAdim = CONSTANTES_CR3BP.raioTerraKm / CONSTANTES_CR3BP.distanciaTerraLuaKm;
  const x0 = 1 - MU_TERRA_LUA + rLuaAdim + CONSTANTES_CR3BP.altitudePeriluneAlvoKm / CONSTANTES_CR3BP.distanciaTerraLuaKm;

  // Bisseção em vy0 para atingir perigeu de ~200 km na Terra.
  let lo = -2.62;
  let hi = -2.55;
  let melhor = encontrarPerigeuTras(x0, -2.59);
  let iteracoes = 0;

  for (let it = 0; it < 22; it += 1) {
    iteracoes += 1;
    const mid = 0.5 * (lo + hi);
    const res = encontrarPerigeuTras(x0, mid);
    melhor = res;
    if (Math.abs(res.altTerraKm - CONSTANTES_CR3BP.altitudeLeoAlvoKm) < 0.5) break;
    // Quanto mais negativo vy0, maior a energia -> perigeu mais próximo da Terra (ou menor altitude).
    const resLo = encontrarPerigeuTras(x0, lo);
    if ((resLo.altTerraKm - CONSTANTES_CR3BP.altitudeLeoAlvoKm) * (res.altTerraKm - CONSTANTES_CR3BP.altitudeLeoAlvoKm) <= 0) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  // Agora integramos PARA FRENTE a partir do perigeu de partida por exatamente 2 * tIda!
  const tTotal = 2 * melhor.tIda;
  const { historico } = integrarCR3BP(melhor.estadoPerigeu, tTotal, 1e-10, true);

  // Mede a conservação exata da constante de Jacobi nos estados reais integrados (sem erro de interpolação linear).
  const jacobiInicial = constanteJacobi(melhor.estadoPerigeu);
  let desvioMaximoJacobi = 0;
  for (const hPonto of historico) {
    const desvioJ = Math.abs(constanteJacobi(hPonto.s) - jacobiInicial);
    if (desvioJ > desvioMaximoJacobi) desvioMaximoJacobi = desvioJ;
  }

  // Reamostra ~240 pontos uniformes no tempo para animação suave e medição precisa.
  const nAmostras = 240;
  const pontos: PontoTrajetoria[] = [];
  let periluneKm = Infinity;

  let j = 0;
  for (let i = 0; i <= nAmostras; i += 1) {
    const tAlvo = (tTotal * i) / nAmostras;
    while (j < historico.length - 2 && historico[j + 1].t < tAlvo) j += 1;
    const a = historico[j];
    const b = historico[Math.min(historico.length - 1, j + 1)];
    const frac = b.t > a.t ? (tAlvo - a.t) / (b.t - a.t) : 0;
    const s: EstadoCR3BP = [
      a.s[0] + frac * (b.s[0] - a.s[0]),
      a.s[1] + frac * (b.s[1] - a.s[1]),
      a.s[2] + frac * (b.s[2] - a.s[2]),
      a.s[3] + frac * (b.s[3] - a.s[3]),
    ];

    const c = Math.cos(tAlvo);
    const sn = Math.sin(tAlvo);
    const xIner = s[0] * c - s[1] * sn;
    const yIner = s[0] * sn + s[1] * c;
    const luaXRot = 1 - MU_TERRA_LUA;
    const luaXIner = luaXRot * c;
    const luaYIner = luaXRot * sn;

    const vxIner = (s[2] - s[1]) * UNIDADE_VELOCIDADE_KM_S;
    const vyIner = (s[3] + s[0]) * UNIDADE_VELOCIDADE_KM_S;
    const velocidadeKmS = Math.hypot(vxIner, vyIner);
    const r1 = Math.hypot(s[0] + MU_TERRA_LUA, s[1]);
    const r2 = Math.hypot(s[0] - (1 - MU_TERRA_LUA), s[1]);
    const altitudeTerraKm = (r1 - rTerraAdim) * CONSTANTES_CR3BP.distanciaTerraLuaKm;
    const altitudeLuaKm = (r2 - rLuaAdim) * CONSTANTES_CR3BP.distanciaTerraLuaKm;
    const jacobi = constanteJacobi(s);

    if (altitudeLuaKm < periluneKm) periluneKm = altitudeLuaKm;

    pontos.push({
      tAdim: tAlvo,
      dias: (tAlvo * UNIDADE_TEMPO_S) / 86400,
      xRot: s[0],
      yRot: s[1],
      xIner,
      yIner,
      luaXIner,
      luaYIner,
      velocidadeKmS,
      altitudeTerraKm,
      altitudeLuaKm,
      jacobi,
    });
  }

  // Erro de simetria "voltar de ré" (espelho y -> -y entre ponto i e ponto N-i).
  let maxErrSimAdim = 0;
  for (let i = 0; i <= nAmostras / 2; i += 1) {
    const ida = pontos[i];
    const volta = pontos[nAmostras - i];
    const d = Math.hypot(ida.xRot - volta.xRot, ida.yRot + volta.yRot);
    if (d > maxErrSimAdim) maxErrSimAdim = d;
  }

  const pIni = pontos[0];
  const pFim = pontos[pontos.length - 1];
  const vCircLeo = Math.sqrt(CONSTANTES_CR3BP.gmTerra / (CONSTANTES_CR3BP.raioTerraKm + pIni.altitudeTerraKm));
  const deltaVTliKmS = pIni.velocidadeKmS - vCircLeo;

  cacheRetornoLivre = {
    pontos,
    deltaVTliKmS: Number(deltaVTliKmS.toFixed(3)),
    velocidadeReentradaKmS: Number(pFim.velocidadeKmS.toFixed(2)),
    periluneKm: Number(periluneKm.toFixed(1)),
    perigeuPartidaKm: Number(pIni.altitudeTerraKm.toFixed(1)),
    perigeuRetornoKm: Number(pFim.altitudeTerraKm.toFixed(1)),
    tempoIdaDias: Number(((melhor.tIda * UNIDADE_TEMPO_S) / 86400).toFixed(2)),
    tempoTotalDias: Number(((tTotal * UNIDADE_TEMPO_S) / 86400).toFixed(2)),
    jacobiInicial: Number(jacobiInicial.toFixed(6)),
    desvioMaximoJacobi,
    erroSimetriaReversaKm: Number((maxErrSimAdim * CONSTANTES_CR3BP.distanciaTerraLuaKm).toFixed(2)),
    iteracoesSolver: iteracoes,
  };
  return cacheRetornoLivre;
}
