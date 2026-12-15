// Quarta dimensão (movimento mandibular) da PAXODONTO Matrix 4D (SANDBOX).
// O antagonista inferior desliza guiado pela face palatina do dente 11 natural
// em protrusão (ida e volta até topo a topo) e lateralidades (para o 21 e para o 12).

import { CONSTANTES_MATRIX4D, dente11Natural, montarEixo } from "./geometria";

export interface PoseAntagonista {
  /** Índice do quadro na animação. */
  indice: number;
  /** Tempo normalizado [0, 1] ao longo do ciclo funcional. */
  tempo: number;
  /** Fase do movimento. */
  fase: "MIC" | "Protrusão" | "Lateral direita (21)" | "Lateral esquerda (12)";
  /** Centro X do bloco antagonista (mm). */
  xc: number;
  /** Face labial Y do bloco antagonista (mm). */
  yl: number;
  /** Altura máxima Z alcançada pelo antagonista sem atravessar o dente 11 natural (mm). */
  ze: number;
}

export const ANTAGONISTA = {
  largura: 5.4,
  espessura: 4.0,
  centroInicialX: 1.95,
  faceLabialMicY: -0.8,
  zMicTeto: 1.5,
  faceLabialTopoY: -2.65,
  faceLabialLateralY: -1.1,
  excursaoLateralX: 3.2,
} as const;

/**
 * Calcula z_e(xc, yl): maior altura Z que o antagonista atinge sem invadir o dente 11 natural.
 * Varre 28 colunas ao longo da largura do antagonista e retorna o mínimo entre elas (limitado a zMicTeto).
 */
export function calcularAlturaContato(xc: number, yl: number): number {
  const meiaLargura = ANTAGONISTA.largura / 2;
  const colunas = 28;
  let zMin: number = ANTAGONISTA.zMicTeto;

  for (let i = 0; i <= colunas; i += 1) {
    const x = xc - meiaLargura + (ANTAGONISTA.largura * i) / colunas;
    // Busca a menor altura z >= 0 onde o dente 11 natural existe e sua face lingual é <= yl + espessura
    // (ou seja, o antagonista [yl, yl + espessura] encostaria na face lingual do 11).
    let zParada: number = ANTAGONISTA.zMicTeto;
    for (let z = 0; z <= ANTAGONISTA.zMicTeto; z += 0.01) {
      const nat = dente11Natural(x, z);
      if (nat && nat.yMax >= yl) {
        // A face lingual do dente 11 está em yMax >= yl; o antagonista para imediatamente abaixo.
        zParada = z === 0 ? -0.01 : z - 0.01;
        break;
      }
    }
    if (zParada < zMin) zMin = zParada;
  }
  return Number(zMin.toFixed(4));
}

export interface MovimentoCalculado {
  /** Todas as poses da animação (~103 quadros: MIC -> protrusão -> MIC -> lateral 21 -> MIC -> lateral 12 -> MIC). */
  poses: PoseAntagonista[];
  /** Pose estática em máxima intercuspidação habitual (MIC). */
  poseMic: PoseAntagonista;
  /** Eixos da grade de avaliação. */
  xs: number[];
  zs: number[];
  /**
   * Limite oclusal estático (MIC, folga 0 mm) em cada célula (ix, iz):
   * máximo y permitido pela presença do antagonista (Infinity quando livre).
   */
  limiteEstaticoY: Float64Array;
  /**
   * Limite oclusal dinâmico (todo o movimento, folga 0,10 mm) em cada célula (ix, iz):
   * máximo y permitido pela varredura do antagonista (Infinity quando livre).
   */
  limiteDinamicoY: Float64Array;
  /** Número de colunas em X e linhas em Z. */
  nx: number;
  nz: number;
}

let cacheMovimento: MovimentoCalculado | null = null;

/** Constrói e memoiza a 4ª dimensão (poses + mapas de limite oclusal estático e dinâmico). */
export function obterMovimento(): MovimentoCalculado {
  if (cacheMovimento) return cacheMovimento;

  const cruas: Array<{ fase: PoseAntagonista["fase"]; xc: number; yl: number }> = [];

  // 1. Protrusão: 19 poses de MIC (-0,8) até topo a topo (-2,65) e volta (18 poses).
  const nProt = 19;
  for (let i = 0; i < nProt; i += 1) {
    const t = i / (nProt - 1);
    const yl = ANTAGONISTA.faceLabialMicY + t * (ANTAGONISTA.faceLabialTopoY - ANTAGONISTA.faceLabialMicY);
    cruas.push({ fase: i === 0 ? "MIC" : "Protrusão", xc: ANTAGONISTA.centroInicialX, yl });
  }
  for (let i = nProt - 2; i >= 0; i -= 1) {
    const t = i / (nProt - 1);
    const yl = ANTAGONISTA.faceLabialMicY + t * (ANTAGONISTA.faceLabialTopoY - ANTAGONISTA.faceLabialMicY);
    cruas.push({ fase: i === 0 ? "MIC" : "Protrusão", xc: ANTAGONISTA.centroInicialX, yl });
  }

  // 2. Lateralidade em direção ao dente 21 (16 ida + 16 volta).
  const nLat = 16;
  for (let i = 1; i <= nLat; i += 1) {
    const t = i / nLat;
    cruas.push({
      fase: "Lateral direita (21)",
      xc: ANTAGONISTA.centroInicialX + t * ANTAGONISTA.excursaoLateralX,
      yl: ANTAGONISTA.faceLabialLateralY,
    });
  }
  for (let i = nLat - 1; i >= 0; i -= 1) {
    const t = i / nLat;
    cruas.push({
      fase: i === 0 ? "MIC" : "Lateral direita (21)",
      xc: ANTAGONISTA.centroInicialX + t * ANTAGONISTA.excursaoLateralX,
      yl: i === 0 ? ANTAGONISTA.faceLabialMicY : ANTAGONISTA.faceLabialLateralY,
    });
  }

  // 3. Lateralidade em direção ao dente 12 (16 ida + 16 volta).
  for (let i = 1; i <= nLat; i += 1) {
    const t = i / nLat;
    cruas.push({
      fase: "Lateral esquerda (12)",
      xc: ANTAGONISTA.centroInicialX - t * ANTAGONISTA.excursaoLateralX,
      yl: ANTAGONISTA.faceLabialLateralY,
    });
  }
  for (let i = nLat - 1; i >= 0; i -= 1) {
    const t = i / nLat;
    cruas.push({
      fase: i === 0 ? "MIC" : "Lateral esquerda (12)",
      xc: ANTAGONISTA.centroInicialX - t * ANTAGONISTA.excursaoLateralX,
      yl: i === 0 ? ANTAGONISTA.faceLabialMicY : ANTAGONISTA.faceLabialLateralY,
    });
  }

  const total = cruas.length;
  const poses: PoseAntagonista[] = cruas.map((p, idx) => ({
    indice: idx,
    tempo: total > 1 ? idx / (total - 1) : 0,
    fase: p.fase,
    xc: Number(p.xc.toFixed(4)),
    yl: Number(p.yl.toFixed(4)),
    ze: calcularAlturaContato(p.xc, p.yl),
  }));

  const poseMic = poses[0];
  const xs = montarEixo(CONSTANTES_MATRIX4D.gradeXMin, CONSTANTES_MATRIX4D.gradeXMax, CONSTANTES_MATRIX4D.gradeDX);
  const zs = montarEixo(CONSTANTES_MATRIX4D.gradeZMin, CONSTANTES_MATRIX4D.gradeZMax, CONSTANTES_MATRIX4D.gradeDZ);
  const nx = xs.length;
  const nz = zs.length;

  const limiteEstaticoY = new Float64Array(nx * nz);
  const limiteDinamicoY = new Float64Array(nx * nz);
  limiteEstaticoY.fill(Infinity);
  limiteDinamicoY.fill(Infinity);

  const meiaLargura = ANTAGONISTA.largura / 2;
  const folga = CONSTANTES_MATRIX4D.folgaOclusalMin;

  // Preenche limite estático (MIC, c = 0).
  for (let iz = 0; iz < nz; iz += 1) {
    const z = zs[iz];
    if (z > poseMic.ze) continue;
    for (let ix = 0; ix < nx; ix += 1) {
      const x = xs[ix];
      if (Math.abs(x - poseMic.xc) <= meiaLargura) {
        limiteEstaticoY[iz * nx + ix] = poseMic.yl;
      }
    }
  }

  // Preenche limite dinâmico (todas as poses, c = 0,10 mm).
  for (let k = 0; k < poses.length; k += 1) {
    const pose = poses[k];
    const zTopo = pose.ze + folga;
    const xRaio = meiaLargura + folga;
    const yLim = pose.yl - folga;
    for (let iz = 0; iz < nz; iz += 1) {
      if (zs[iz] > zTopo) break;
      const base = iz * nx;
      for (let ix = 0; ix < nx; ix += 1) {
        if (Math.abs(xs[ix] - pose.xc) <= xRaio && yLim < limiteDinamicoY[base + ix]) {
          limiteDinamicoY[base + ix] = yLim;
        }
      }
    }
  }

  cacheMovimento = { poses, poseMic, xs, zs, limiteEstaticoY, limiteDinamicoY, nx, nz };
  return cacheMovimento;
}

/** Retorna se o ponto (x, y, z) pertence à caixa do antagonista em uma pose específica. */
export function pontoNoAntagonista(x: number, y: number, z: number, pose: PoseAntagonista): boolean {
  return (
    z <= pose.ze &&
    z >= pose.ze - 6.0 &&
    Math.abs(x - pose.xc) <= ANTAGONISTA.largura / 2 &&
    y >= pose.yl &&
    y <= pose.yl + ANTAGONISTA.espessura
  );
}
