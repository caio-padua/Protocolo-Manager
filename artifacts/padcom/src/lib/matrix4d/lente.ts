// Construção da lente desejada, recorte pelas barreiras (carve) e avaliação das seis matrizes.
// Protótipo SANDBOX — cálculo vetorial local em colunas (x, z) com intervalo em y.

import {
  CONSTANTES_MATRIX4D,
  dente11Natural,
  dente11Preparado,
  fatorAlargamentoMesial,
  limiteGengivalAsaX,
  limiteProximalX,
  margemGengivalZ,
  perfilNatural11,
  pesoVestibular,
  type IntervaloY,
  type ParametrosLente,
} from "./geometria";
import { ANTAGONISTA, obterMovimento, type PoseAntagonista } from "./movimento";

export type StatusMatriz = "ok" | "atencao" | "bloqueio";

export interface CartaoMatriz {
  id: "gengival" | "interproximal" | "oclusal" | "interna" | "estetica" | "industrial";
  nome: string;
  status: StatusMatriz;
  valorPrincipal: number;
  unidade: string;
  casas: number;
  metaTexto: string;
  resumo: string;
}

export interface ExcecaoEspessura {
  id: number;
  x: number;
  z: number;
  espessuraMin: number;
  colunas: number;
}

export interface PontoCurvaFolga {
  indice: number;
  tempo: number;
  fase: PoseAntagonista["fase"];
  folgaDesejo: number;
  folgaProposta: number;
}

export interface ResultadoLente {
  parametros: ParametrosLente;
  nx: number;
  nz: number;
  xs: number[];
  zs: number[];
  /** Intervalos da lente desejada (antes do recorte). NaN = ausente. */
  desejoYMin: Float64Array;
  desejoYMax: Float64Array;
  /** Intervalos da lente recortada (proposta segura). NaN = ausente. */
  finalYMin: Float64Array;
  finalYMax: Float64Array;
  /** Espessura da lente final em cada coluna (0 = ausente). */
  espessuraFinal: Float64Array;
  /** Barreira que mais recortou a coluna: 0=nenhuma, 1=gengiva, 2=proximal, 3=estática, 4=dinâmica. */
  barreiraColuna: Uint8Array;
  /** Volumes em mm³. */
  volumeDesejoMm3: number;
  volumeFinalMm3: number;
  volumePerdidoGengivaMm3: number;
  volumePerdidoProximalMm3: number;
  volumePerdidoEstaticaMm3: number;
  volumePerdidoDinamicaMm3: number;
  /** Métricas clínicas calculadas. */
  espessuraMinimaControleMm: number;
  folgaProximalMinMm: number;
  folgaOclusalEstaticaMinMm: number;
  folgaOclusalDinamicaMinMm: number;
  folgaDesejoDinamicaMinMm: number;
  recuoGengivalMinMm: number;
  proporcaoLarguraAlturaPct: number;
  larguraFinalMm: number;
  alturaFinalMm: number;
  /** Aglomerados de colunas com espessura < 0,30 mm (exceções para conferência humana). */
  excecoes: ExcecaoEspessura[];
  /** Curva de folga oclusal ao longo do tempo (desejo x proposta). */
  curvaFolga: PontoCurvaFolga[];
  /** Seis matrizes de verificação (a industrial é atualizada pelo módulo industrial). */
  matrizes: CartaoMatriz[];
  /** Verdadeiro se todas as restrições geométricas/clínicas passaram sem bloqueio. */
  viavel: boolean;
}

/** Calcula o intervalo em y da lente DESEJADA (sem recortes) na coluna (x, z). */
export function intervaloDesejoColuna(x: number, z: number, p: ParametrosLente): IntervaloY | null {
  const H = CONSTANTES_MATRIX4D.alturaCoroa11;
  if (z < -p.deltaL || z > H) return null;

  // Caso 1: extensão incisal (z < 0).
  if (z < 0) {
    const p0 = perfilNatural11(0);
    const aEsq = p0.a;
    const aDir = p0.a + p.deltaW * fatorAlargamentoMesial(0);
    const centroX = 0.5 * (aDir - aEsq);
    const semiX = 0.5 * (aDir + aEsq);
    const u = (x - centroX) / semiX;
    if (Math.abs(u) >= 1) return null;
    const raiz = Math.sqrt(Math.max(0, 1 - u * u));
    const avancoLab = p.deltaV * pesoVestibular(0);
    // Na borda incisal, a lente segue a inclinação lingual sL à medida que desce (z < 0 -> -z > 0).
    const deslocaY = p.inclinacaoLingual * -z;
    const lab = p0.lab - avancoLab + deslocaY;
    const ling = p0.ling + deslocaY;
    const cy = 0.5 * (lab + ling);
    const b = 0.5 * (ling - lab);
    return { yMin: cy - b * raiz, yMax: cy + b * raiz };
  }

  // Caso 2: região coronária (0 <= z <= H).
  const pZ = perfilNatural11(z);
  const wMesial = p.deltaW * fatorAlargamentoMesial(z);
  const aEsq = pZ.a;
  const aDir = pZ.a + wMesial;
  const centroX = 0.5 * (aDir - aEsq);
  const semiX = 0.5 * (aDir + aEsq);
  const u = (x - centroX) / semiX;
  if (Math.abs(u) >= 1) return null;
  const raiz = Math.sqrt(Math.max(0, 1 - u * u));

  const avancoLab = p.deltaV * pesoVestibular(z);
  const labAlvo = pZ.lab - avancoLab;
  const cyAlvo = 0.5 * (labAlvo + pZ.ling);
  const bAlvo = 0.5 * (pZ.ling - labAlvo);
  const eLab = cyAlvo - bAlvo * raiz;
  const eLing = cyAlvo + bAlvo * raiz;

  const prep = dente11Preparado(x, z, p.preparo);
  if (prep) {
    // Casca vestibular sobre o dente preparado: vai da face externa desejada até a face preparada.
    if (eLab >= prep.yMin) return null;
    return { yMin: eLab, yMax: prep.yMin };
  }

  // Asa mesial (onde não há dente natural): profundidade total da seção elíptica.
  if (x > 0) {
    return { yMin: eLab, yMax: eLing };
  }
  return null;
}

/** Avalia a lente completa na grade 2,5D, aplica o recorte em ordem de prioridade e mede as seis matrizes. */
export function avaliarLente(
  parametros: ParametrosLente,
  erroIndustrialResidualMm = 0.036,
  amostrasIndustriais = 0,
): ResultadoLente {
  const mov = obterMovimento();
  const { xs, zs, nx, nz, limiteEstaticoY, limiteDinamicoY, poses } = mov;
  const total = nx * nz;
  const areaCelula = CONSTANTES_MATRIX4D.gradeDX * CONSTANTES_MATRIX4D.gradeDZ;

  const desejoYMin = new Float64Array(total);
  const desejoYMax = new Float64Array(total);
  const finalYMin = new Float64Array(total);
  const finalYMax = new Float64Array(total);
  const espessuraFinal = new Float64Array(total);
  const barreiraColuna = new Uint8Array(total);

  desejoYMin.fill(Number.NaN);
  desejoYMax.fill(Number.NaN);
  finalYMin.fill(Number.NaN);
  finalYMax.fill(Number.NaN);

  let volDesejo = 0;
  let volFinal = 0;
  let volGengiva = 0;
  let volProximal = 0;
  let volEstatica = 0;
  let volDinamica = 0;

  let espMinControle = Infinity;
  let folgaProximalMin = Infinity;
  let recuoGengivalMin = Infinity;
  let xMinFinal = Infinity;
  let xMaxFinal = -Infinity;
  let zMinFinal = Infinity;
  let zMaxFinal = -Infinity;

  // Pré-calcula limites por linha z.
  for (let iz = 0; iz < nz; iz += 1) {
    const z = zs[iz];
    const base = iz * nx;
    const limProxX = z >= 0 ? limiteProximalX(z) : limiteProximalX(0);
    const limGengAsaX = z >= 0 ? limiteGengivalAsaX(z) : Infinity;
    const zMargem = CONSTANTES_MATRIX4D.alturaCoroa11 - CONSTANTES_MATRIX4D.recuoGengivalMin;

    for (let ix = 0; ix < nx; ix += 1) {
      const x = xs[ix];
      const idx = base + ix;
      const d = intervaloDesejoColuna(x, z, parametros);
      if (!d) continue;

      const espDesejo = Math.max(0, d.yMax - d.yMin);
      if (espDesejo <= 0) continue;

      desejoYMin[idx] = d.yMin;
      desejoYMax[idx] = d.yMax;
      volDesejo += espDesejo * areaCelula;

      let yMin = d.yMin;
      let yMax = d.yMax;
      let cortadoPor = 0;

      // 1. Barreira Gengival: acima de H - 0,20 ou acima da papila zp(x) - 0,20.
      const zGengLocal = margemGengivalZ(x) - CONSTANTES_MATRIX4D.recuoGengivalMin;
      const temDente = dente11Natural(x, z) !== null;
      if (z > zMargem || z > zGengLocal || (!temDente && x > limGengAsaX)) {
        volGengiva += espDesejo * areaCelula;
        barreiraColuna[idx] = 1;
        continue;
      }

      // 2. Barreira Interproximal: nunca invadir o dente 21 + 0,05 mm.
      if (x > limProxX) {
        volProximal += espDesejo * areaCelula;
        barreiraColuna[idx] = 2;
        continue;
      }

      // 3. Barreira Oclusal Estática (MIC, c = 0).
      const limEst = limiteEstaticoY[idx];
      if (yMax > limEst) {
        const novoYMax = Math.min(yMax, limEst);
        const perda = Math.max(0, yMax - Math.max(yMin, novoYMax));
        volEstatica += perda * areaCelula;
        yMax = novoYMax;
        cortadoPor = 3;
      }

      // 4. Barreira Oclusal Dinâmica (varredura, c = 0,10 mm).
      const limDin = limiteDinamicoY[idx];
      if (yMax > limDin) {
        const novoYMax = Math.min(yMax, limDin);
        const perda = Math.max(0, yMax - Math.max(yMin, novoYMax));
        volDinamica += perda * areaCelula;
        yMax = novoYMax;
        if (perda > 1e-9) cortadoPor = 4;
      }

      const esp = yMax - yMin;
      if (esp <= 1e-6) {
        barreiraColuna[idx] = cortadoPor || 4;
        continue;
      }

      finalYMin[idx] = yMin;
      finalYMax[idx] = yMax;
      espessuraFinal[idx] = esp;
      barreiraColuna[idx] = cortadoPor;
      volFinal += esp * areaCelula;

      if (x < xMinFinal) xMinFinal = x;
      if (x > xMaxFinal) xMaxFinal = x;
      if (z < zMinFinal) zMinFinal = z;
      if (z > zMaxFinal) zMaxFinal = z;

      // Folga proximal real da coluna mais próxima ao dente 21.
      const dist21 = limProxX + CONSTANTES_MATRIX4D.folgaProximalMin - x;
      if (dist21 < folgaProximalMin) folgaProximalMin = dist21;

      // Recuo gengival real da coluna.
      const recuoLocal = margemGengivalZ(x) - z;
      if (recuoLocal < recuoGengivalMin) recuoGengivalMin = recuoLocal;

      // Espessura mínima nas colunas de controle (|u| <= 0,70 sobre o corpo da coroa, evitando borda extrema).
      if (z >= 0.2 && z <= CONSTANTES_MATRIX4D.alturaCoroa11 - 0.5) {
        const pZ = perfilNatural11(z);
        const u = x / pZ.a;
        if (Math.abs(u) <= 0.7 && esp < espMinControle) {
          espMinControle = esp;
        }
      }
    }
  }

  // Curva de folga oclusal ao longo do tempo (desejo vs proposta).
  const meiaLargura = ANTAGONISTA.largura / 2;
  const folgaAlvo = CONSTANTES_MATRIX4D.folgaOclusalMin;
  const curvaFolga: PontoCurvaFolga[] = new Array(poses.length);
  let folgaEstaticaMin = Infinity;
  let folgaDinamicaMin = Infinity;
  let folgaDesejoMin = Infinity;

  for (let k = 0; k < poses.length; k += 1) {
    const pose = poses[k];
    let minDesejo = 2.0;
    let minProposta = 2.0;

    for (let iz = 0; iz < nz; iz += 1) {
      const z = zs[iz];
      if (z > pose.ze + folgaAlvo) break;
      const base = iz * nx;
      for (let ix = 0; ix < nx; ix += 1) {
        const x = xs[ix];
        if (Math.abs(x - pose.xc) > meiaLargura + folgaAlvo) continue;
        const idx = base + ix;
        const dyMax = desejoYMax[idx];
        if (!Number.isNaN(dyMax)) {
          const folgaD = pose.yl - dyMax;
          if (folgaD < minDesejo) minDesejo = folgaD;
        }
        const fyMax = finalYMax[idx];
        if (!Number.isNaN(fyMax)) {
          const folgaF = pose.yl - fyMax;
          if (folgaF < minProposta) minProposta = folgaF;
        }
      }
    }

    if (k === 0 && minProposta < folgaEstaticaMin) folgaEstaticaMin = minProposta;
    if (minProposta < folgaDinamicaMin) folgaDinamicaMin = minProposta;
    if (minDesejo < folgaDesejoMin) folgaDesejoMin = minDesejo;

    curvaFolga[k] = {
      indice: pose.indice,
      tempo: pose.tempo,
      fase: pose.fase,
      folgaDesejo: Number(minDesejo.toFixed(3)),
      folgaProposta: Number(minProposta.toFixed(3)),
    };
  }

  // Detecção de exceções: aglomerados de colunas de controle com espessura < 0,30 mm (flood fill 4-vizinhos).
  const visitado = new Uint8Array(total);
  const excecoes: ExcecaoEspessura[] = [];
  const ehFina = (ix: number, iz: number): boolean => {
    const idx = iz * nx + ix;
    const esp = espessuraFinal[idx];
    if (esp <= 0 || esp >= CONSTANTES_MATRIX4D.espessuraMinima) return false;
    const z = zs[iz];
    if (z < 0.2 || z > CONSTANTES_MATRIX4D.alturaCoroa11 - 0.5) return false;
    const pZ = perfilNatural11(z);
    return Math.abs(xs[ix] / pZ.a) <= 0.72;
  };

  for (let iz = 0; iz < nz; iz += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const start = iz * nx + ix;
      if (visitado[start] || !ehFina(ix, iz)) continue;
      const fila: number[] = [start];
      visitado[start] = 1;
      let somaX = 0;
      let somaZ = 0;
      let cont = 0;
      let minEsp = Infinity;

      while (fila.length > 0) {
        const cur = fila.pop()!;
        const ciz = Math.floor(cur / nx);
        const cix = cur - ciz * nx;
        somaX += xs[cix];
        somaZ += zs[ciz];
        cont += 1;
        if (espessuraFinal[cur] < minEsp) minEsp = espessuraFinal[cur];

        const vizinhos = [
          [cix - 1, ciz],
          [cix + 1, ciz],
          [cix, ciz - 1],
          [cix, ciz + 1],
        ];
        for (const [vx, vz] of vizinhos) {
          if (vx < 0 || vx >= nx || vz < 0 || vz >= nz) continue;
          const vIdx = vz * nx + vx;
          if (!visitado[vIdx] && ehFina(vx, vz)) {
            visitado[vIdx] = 1;
            fila.push(vIdx);
          }
        }
      }

      if (cont >= 2) {
        excecoes.push({
          id: excecoes.length + 1,
          x: Number((somaX / cont).toFixed(2)),
          z: Number((somaZ / cont).toFixed(2)),
          espessuraMin: Number(minEsp.toFixed(3)),
          colunas: cont,
        });
      }
    }
  }

  const larguraFinalMm = Number.isFinite(xMinFinal) ? Math.max(0, xMaxFinal - xMinFinal) : 0;
  const alturaFinalMm = Number.isFinite(zMinFinal) ? Math.max(0, zMaxFinal - zMinFinal) : 0;
  const proporcaoLarguraAlturaPct = alturaFinalMm > 0 ? (larguraFinalMm / alturaFinalMm) * 100 : 0;

  if (!Number.isFinite(espMinControle)) espMinControle = 0;
  if (!Number.isFinite(folgaProximalMin)) folgaProximalMin = 0;
  if (!Number.isFinite(recuoGengivalMin)) recuoGengivalMin = 0;
  if (!Number.isFinite(folgaEstaticaMin)) folgaEstaticaMin = 0;
  if (!Number.isFinite(folgaDinamicaMin)) folgaDinamicaMin = 0;
  if (!Number.isFinite(folgaDesejoMin)) folgaDesejoMin = 0;

  // Monta as 6 matrizes de verificação.
  const statusGengival: StatusMatriz =
    volGengiva > 0.05 ? "atencao" : recuoGengivalMin >= CONSTANTES_MATRIX4D.recuoGengivalMin - 0.01 ? "ok" : "bloqueio";
  const statusProximal: StatusMatriz =
    volProximal > 0.05 ? "atencao" : folgaProximalMin >= CONSTANTES_MATRIX4D.folgaProximalMin - 0.005 ? "ok" : "bloqueio";
  const statusOclusal: StatusMatriz =
    folgaDinamicaMin < CONSTANTES_MATRIX4D.folgaOclusalMin - 0.005
      ? "bloqueio"
      : volEstatica + volDinamica > 0.05
        ? "atencao"
        : "ok";
  const statusInterna: StatusMatriz =
    parametros.preparo > CONSTANTES_MATRIX4D.esmalteMaximo || espMinControle < CONSTANTES_MATRIX4D.espessuraMinima - 0.005
      ? "bloqueio"
      : espMinControle < CONSTANTES_MATRIX4D.espessuraMinima + 0.08
        ? "atencao"
        : "ok";
  const statusEstetica: StatusMatriz =
    proporcaoLarguraAlturaPct >= CONSTANTES_MATRIX4D.proporcaoEsteticaMin &&
    proporcaoLarguraAlturaPct <= CONSTANTES_MATRIX4D.proporcaoEsteticaMax
      ? "ok"
      : "atencao";
  const statusIndustrial: StatusMatriz =
    amostrasIndustriais === 0 ? "atencao" : erroIndustrialResidualMm <= 0.025 ? "ok" : "atencao";

  const matrizes: CartaoMatriz[] = [
    {
      id: "gengival",
      nome: "Matriz gengival",
      status: statusGengival,
      valorPrincipal: Number(recuoGengivalMin.toFixed(2)),
      unidade: "mm",
      casas: 2,
      metaTexto: "Recuo mínimo de 0,20 mm acima da margem e da papila",
      resumo: volGengiva > 0.05 ? "Parte do desejo encostou na papila e foi recortada." : "Margem e papila respeitadas.",
    },
    {
      id: "interproximal",
      nome: "Matriz interproximal",
      status: statusProximal,
      valorPrincipal: Number(folgaProximalMin.toFixed(2)),
      unidade: "mm",
      casas: 2,
      metaTexto: "Folga mínima de 0,05 mm contra o dente 21",
      resumo: volProximal > 0.05 ? "Asa mesial recortada para não invadir o dente 21." : "Ponto de contato seguro com o dente 21.",
    },
    {
      id: "oclusal",
      nome: "Matriz oclusal (4D)",
      status: statusOclusal,
      valorPrincipal: Number(folgaDinamicaMin.toFixed(2)),
      unidade: "mm",
      casas: 2,
      metaTexto: "Folga dinâmica mínima de 0,10 mm em todo o movimento",
      resumo:
        volEstatica + volDinamica > 0.05
          ? "Movimento mandibular recortou o excesso na borda e na face palatina."
          : "Sem interferência em protrusão e lateralidades.",
    },
    {
      id: "interna",
      nome: "Matriz interna e preparo",
      status: statusInterna,
      valorPrincipal: Number(espMinControle.toFixed(2)),
      unidade: "mm",
      casas: 2,
      metaTexto: "Espessura mínima de 0,30 mm; preparo até 0,80 mm de esmalte",
      resumo:
        parametros.preparo > CONSTANTES_MATRIX4D.esmalteMaximo
          ? "Preparo ultrapassou o limite de esmalte (0,80 mm)."
          : espMinControle < CONSTANTES_MATRIX4D.espessuraMinima - 0.005
            ? "Existem zonas mais finas que 0,30 mm (veja as exceções)."
            : "Espessura cerâmica e preparo dentro do limite seguro.",
    },
    {
      id: "estetica",
      nome: "Matriz estética",
      status: statusEstetica,
      valorPrincipal: Number(proporcaoLarguraAlturaPct.toFixed(1)),
      unidade: "%",
      casas: 1,
      metaTexto: "Faixa didática de proporção largura por altura: 75% a 85%",
      resumo:
        statusEstetica === "ok"
          ? "Proporção dentro da faixa de referência didática."
          : "Proporção fora da faixa didática de 75% a 85% (referência não verificada).",
    },
    {
      id: "industrial",
      nome: "Matriz industrial",
      status: statusIndustrial,
      valorPrincipal: Number(erroIndustrialResidualMm.toFixed(3)),
      unidade: "mm",
      casas: 3,
      metaTexto: "Erro médio residual após compensação da fresadora/forno",
      resumo:
        amostrasIndustriais === 0
          ? "Sem peças escaneadas ainda; erro sem compensação."
          : "Compensação linear ajustada pelas peças escaneadas.",
    },
  ];

  const viavel =
    statusGengival !== "bloqueio" &&
    statusProximal !== "bloqueio" &&
    statusOclusal !== "bloqueio" &&
    statusInterna !== "bloqueio";

  return {
    parametros,
    nx,
    nz,
    xs,
    zs,
    desejoYMin,
    desejoYMax,
    finalYMin,
    finalYMax,
    espessuraFinal,
    barreiraColuna,
    volumeDesejoMm3: Number(volDesejo.toFixed(2)),
    volumeFinalMm3: Number(volFinal.toFixed(2)),
    volumePerdidoGengivaMm3: Number(volGengiva.toFixed(2)),
    volumePerdidoProximalMm3: Number(volProximal.toFixed(2)),
    volumePerdidoEstaticaMm3: Number(volEstatica.toFixed(2)),
    volumePerdidoDinamicaMm3: Number(volDinamica.toFixed(2)),
    espessuraMinimaControleMm: Number(espMinControle.toFixed(3)),
    folgaProximalMinMm: Number(folgaProximalMin.toFixed(3)),
    folgaOclusalEstaticaMinMm: Number(folgaEstaticaMin.toFixed(3)),
    folgaOclusalDinamicaMinMm: Number(folgaDinamicaMin.toFixed(3)),
    folgaDesejoDinamicaMinMm: Number(folgaDesejoMin.toFixed(3)),
    recuoGengivalMinMm: Number(recuoGengivalMin.toFixed(3)),
    proporcaoLarguraAlturaPct: Number(proporcaoLarguraAlturaPct.toFixed(1)),
    larguraFinalMm: Number(larguraFinalMm.toFixed(2)),
    alturaFinalMm: Number(alturaFinalMm.toFixed(2)),
    excecoes,
    curvaFolga,
    matrizes,
    viavel,
  };
}
