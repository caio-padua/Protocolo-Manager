// Engenharia reversa da PAXODONTO Matrix 4D (SANDBOX).
// Dado um alvo do dentista, encontra o conjunto máximo seguro de parâmetros
// que respeita preparo em esmalte, espessura >= 0,30 mm, folga proximal >= 0,05 mm,
// recuo gengival >= 0,20 mm e folga oclusal dinâmica >= 0,10 mm sem desperdício.

import {
  CONSTANTES_MATRIX4D,
  LIMITES_PARAMETROS,
  fatorAlargamentoMesial,
  limiteGengivalAsaX,
  limiteProximalX,
  perfilNatural11,
  pesoVestibular,
  type ParametrosLente,
} from "./geometria";
import { avaliarLente, intervaloDesejoColuna } from "./lente";
import { obterMovimento } from "./movimento";

export interface ResultadoEngenhariaReversa {
  proposta: ParametrosLente;
  ajustes: string[];
}

const arredondarPasso = (v: number, passo: number, min: number, max: number): number => {
  const limitado = Math.min(max, Math.max(min, v));
  return Number((Math.round(limitado / passo) * passo).toFixed(3));
};

/** Verifica rapidamente se (deltaL, inclinacaoLingual) passa sem recorte na região incisal (z < 0). */
function incisalLivre(p: ParametrosLente): boolean {
  const mov = obterMovimento();
  const { xs, zs, nx, nz, limiteDinamicoY } = mov;
  for (let iz = 0; iz < nz; iz += 1) {
    const z = zs[iz];
    if (z >= 0) break;
    if (z < -p.deltaL) continue;
    const base = iz * nx;
    for (let ix = 0; ix < nx; ix += 1) {
      const d = intervaloDesejoColuna(xs[ix], z, p);
      if (!d) continue;
      if (d.yMax > limiteDinamicoY[base + ix]) return false;
      if (d.yMax - d.yMin < CONSTANTES_MATRIX4D.espessuraMinima) return false;
    }
  }
  return true;
}

/** Resolve por engenharia reversa o máximo possível próximo do alvo do dentista sem violar as matrizes. */
export function resolverMaximoPossivel(alvo: ParametrosLente): ResultadoEngenhariaReversa {
  const ajustes: string[] = [];

  // 1. Preparo mínimo analítico + refino exato para garantir espessura >= 0,30 mm nas colunas de controle.
  const wpMinControle = Math.min(pesoVestibular(0.2), pesoVestibular(CONSTANTES_MATRIX4D.alturaCoroa11 - 0.5));
  const fatorElipse = 0.5 + 0.5 * Math.sqrt(1 - 0.7 * 0.7);
  let deltaV = arredondarPasso(alvo.deltaV, LIMITES_PARAMETROS.deltaV.passo, LIMITES_PARAMETROS.deltaV.min, LIMITES_PARAMETROS.deltaV.max);
  let preparo = Math.max(alvo.preparo, (CONSTANTES_MATRIX4D.espessuraMinima / wpMinControle - deltaV * fatorElipse) + 0.04);
  if (preparo > CONSTANTES_MATRIX4D.esmalteMaximo) {
    preparo = CONSTANTES_MATRIX4D.esmalteMaximo;
    deltaV = Math.min(LIMITES_PARAMETROS.deltaV.max, Math.max(deltaV, (CONSTANTES_MATRIX4D.espessuraMinima / wpMinControle - preparo) / fatorElipse + 0.04));
  }
  preparo = arredondarPasso(preparo, LIMITES_PARAMETROS.preparo.passo, LIMITES_PARAMETROS.preparo.min, CONSTANTES_MATRIX4D.esmalteMaximo);
  deltaV = arredondarPasso(deltaV, LIMITES_PARAMETROS.deltaV.passo, LIMITES_PARAMETROS.deltaV.min, LIMITES_PARAMETROS.deltaV.max);

  if (Math.abs(preparo - alvo.preparo) >= 0.01) {
    ajustes.push(`Preparo ajustado de ${alvo.preparo.toFixed(2).replace(".", ",")} mm para ${preparo.toFixed(2).replace(".", ",")} mm para garantir espessura mínima de 0,30 mm em esmalte.`);
  }

  // 2. Alargamento mesial máximo analítico respeitando proximal (0,05 mm) e papila gengival (0,20 mm).
  let deltaWMax = alvo.deltaW;
  for (let z = 0; z <= 8.0; z += 0.2) {
    const g = fatorAlargamentoMesial(z);
    if (g < 0.05) continue;
    const pZ = perfilNatural11(z);
    const limX = Math.min(limiteProximalX(z), limiteGengivalAsaX(z));
    if (Number.isFinite(limX)) {
      const permitido = Math.max(0, (limX - pZ.a) / g);
      if (permitido < deltaWMax) deltaWMax = permitido;
    }
  }
  const deltaW = arredondarPasso(
    Math.min(alvo.deltaW, deltaWMax),
    LIMITES_PARAMETROS.deltaW.passo,
    LIMITES_PARAMETROS.deltaW.min,
    LIMITES_PARAMETROS.deltaW.max,
  );
  if (deltaW < alvo.deltaW - 0.01) {
    ajustes.push(`Alargamento mesial contido de ${alvo.deltaW.toFixed(2).replace(".", ",")} mm para ${deltaW.toFixed(2).replace(".", ",")} mm pela folga proximal e papila.`);
  }

  // 3. Busca em (deltaL, inclinacaoLingual) para maximizar o alongamento sem interferência oclusal dinâmica.
  let melhorDeltaL = 0;
  let melhorIncl = alvo.inclinacaoLingual;
  const inclinacoesCandidatas = [alvo.inclinacaoLingual, 0.16, 0.12, 0.08, 0.04, 0.0];

  for (const incl of inclinacoesCandidatas) {
    const inclLim = arredondarPasso(
      incl,
      LIMITES_PARAMETROS.inclinacaoLingual.passo,
      LIMITES_PARAMETROS.inclinacaoLingual.min,
      LIMITES_PARAMETROS.inclinacaoLingual.max,
    );
    // Busca binária/passo descendente a partir do deltaL do alvo.
    for (let dl = alvo.deltaL; dl >= 0; dl -= LIMITES_PARAMETROS.deltaL.passo) {
      const dlRound = arredondarPasso(dl, LIMITES_PARAMETROS.deltaL.passo, LIMITES_PARAMETROS.deltaL.min, LIMITES_PARAMETROS.deltaL.max);
      if (dlRound < melhorDeltaL) break;
      const candidato: ParametrosLente = {
        deltaL: dlRound,
        deltaW,
        deltaV,
        preparo,
        inclinacaoLingual: inclLim,
      };
      if (incisalLivre(candidato)) {
        if (
          dlRound > melhorDeltaL + 1e-6 ||
          (Math.abs(dlRound - melhorDeltaL) <= 1e-6 && Math.abs(inclLim - alvo.inclinacaoLingual) < Math.abs(melhorIncl - alvo.inclinacaoLingual))
        ) {
          melhorDeltaL = dlRound;
          melhorIncl = inclLim;
        }
        break;
      }
    }
  }

  if (melhorDeltaL < alvo.deltaL - 0.01) {
    ajustes.push(`Alongamento incisal reduzido de ${alvo.deltaL.toFixed(2).replace(".", ",")} mm para ${melhorDeltaL.toFixed(2).replace(".", ",")} mm para manter folga de 0,10 mm na protrusão.`);
  }
  if (Math.abs(melhorIncl - alvo.inclinacaoLingual) >= 0.01) {
    ajustes.push(`Inclinação lingual ajustada para ${melhorIncl.toFixed(2).replace(".", ",")} mm/mm para aliviar o contato incisal.`);
  }
  if (ajustes.length === 0) {
    ajustes.push("O alvo do dentista já está dentro de todas as seis matrizes.");
  }

  // 4. Conferência final exata na grade completa (garante que nenhum efeito de borda deixe espessura < 0,30 mm).
  let proposta: ParametrosLente = {
    deltaL: melhorDeltaL,
    deltaW,
    deltaV,
    preparo,
    inclinacaoLingual: melhorIncl,
  };
  let check = avaliarLente(proposta);
  while (check.espessuraMinimaControleMm < CONSTANTES_MATRIX4D.espessuraMinima && proposta.preparo < CONSTANTES_MATRIX4D.esmalteMaximo) {
    proposta = {
      ...proposta,
      preparo: arredondarPasso(proposta.preparo + LIMITES_PARAMETROS.preparo.passo, LIMITES_PARAMETROS.preparo.passo, 0, CONSTANTES_MATRIX4D.esmalteMaximo),
    };
    check = avaliarLente(proposta);
  }
  while (check.espessuraMinimaControleMm < CONSTANTES_MATRIX4D.espessuraMinima && proposta.deltaV < LIMITES_PARAMETROS.deltaV.max) {
    proposta = {
      ...proposta,
      deltaV: arredondarPasso(proposta.deltaV + LIMITES_PARAMETROS.deltaV.passo, LIMITES_PARAMETROS.deltaV.passo, 0, LIMITES_PARAMETROS.deltaV.max),
    };
    check = avaliarLente(proposta);
  }

  return {
    proposta,
    ajustes,
  };
}
