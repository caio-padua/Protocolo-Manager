// Matriz Industrial (Manufacturing Intelligence) — SANDBOX.
// Simula peças fresadas/queimadas escaneadas pelo laboratório:
//   medido = k_real * projeto + b_real + ruído
// Ajusta (k_estimado, b_estimado) por mínimos quadrados ordinários e calcula a compensação inversa:
//   projeto_compensado = (alvo - b_estimado) / k_estimado.

export interface AmostraIndustrial {
  id: number;
  projetoMm: number;
  medidoMm: number;
  desvioMm: number;
}

export interface EstadoIndustrial {
  amostras: AmostraIndustrial[];
  kEstimado: number;
  bEstimado: number;
  erroMedioSemCompensacaoMm: number;
  erroMedioComCompensacaoMm: number;
  /** Valor de projeto compensado para entregar exatamente 1,000 mm na boca. */
  projetoParaAlvo1Mm: number;
}

/** Parâmetros verdadeiros do processo simulado (fresadora + contração térmica). */
export const VERDADE_INDUSTRIAL_SIMULADA = {
  k: 0.9962,
  b: -0.034,
  ruidoSigma: 0.012,
  sementeInicial: 20261215,
} as const;

/** Gerador determinístico mulberry32 (reprodutível em testes). */
export function criarMulberry32(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ruído gaussiano aproximado (Box-Muller determinístico). */
function gaussiano(rng: () => number): number {
  const u1 = Math.max(1e-9, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Gera um lote determinístico de N peças escaneadas acumuladas a partir do índice atual. */
export function gerarLoteEscaneado(
  amostrasAtuais: readonly AmostraIndustrial[],
  quantidade = 6,
  semente = VERDADE_INDUSTRIAL_SIMULADA.sementeInicial,
): AmostraIndustrial[] {
  const totalNovo = amostrasAtuais.length + quantidade;
  const rng = criarMulberry32(semente);
  const todas: AmostraIndustrial[] = [];

  for (let i = 0; i < totalNovo; i += 1) {
    // Espessuras/dimensões de projeto variadas entre 0,40 mm e 2,40 mm.
    const projetoMm = Number((0.4 + rng() * 2.0).toFixed(3));
    const ruido = gaussiano(rng) * VERDADE_INDUSTRIAL_SIMULADA.ruidoSigma;
    const medidoMm = Number((VERDADE_INDUSTRIAL_SIMULADA.k * projetoMm + VERDADE_INDUSTRIAL_SIMULADA.b + ruido).toFixed(4));
    todas.push({
      id: i + 1,
      projetoMm,
      medidoMm,
      desvioMm: Number((medidoMm - projetoMm).toFixed(4)),
    });
  }
  return todas;
}

/** Estima (k, b) por mínimos quadrados e mede erro médio antes e depois da compensação. */
export function analisarProcessoIndustrial(amostras: readonly AmostraIndustrial[]): EstadoIndustrial {
  if (amostras.length < 2) {
    return {
      amostras: [...amostras],
      kEstimado: 1,
      bEstimado: 0,
      erroMedioSemCompensacaoMm: Math.abs(VERDADE_INDUSTRIAL_SIMULADA.b),
      erroMedioComCompensacaoMm: Math.abs(VERDADE_INDUSTRIAL_SIMULADA.b),
      projetoParaAlvo1Mm: 1,
    };
  }

  const n = amostras.length;
  let sx = 0;
  let sy = 0;
  for (const a of amostras) {
    sx += a.projetoMm;
    sy += a.medidoMm;
  }
  const mx = sx / n;
  const my = sy / n;

  let num = 0;
  let den = 0;
  for (const a of amostras) {
    const dx = a.projetoMm - mx;
    num += dx * (a.medidoMm - my);
    den += dx * dx;
  }

  const kEstimado = den > 1e-12 ? num / den : 1;
  const bEstimado = my - kEstimado * mx;

  let somaErroBruto = 0;
  let somaErroComp = 0;
  for (const a of amostras) {
    somaErroBruto += Math.abs(a.medidoMm - a.projetoMm);
    // Se tivéssemos compensado o projeto para atingir o alvo = a.projetoMm:
    const projComp = (a.projetoMm - bEstimado) / kEstimado;
    const medidoRealSimulado = VERDADE_INDUSTRIAL_SIMULADA.k * projComp + VERDADE_INDUSTRIAL_SIMULADA.b + (a.medidoMm - (VERDADE_INDUSTRIAL_SIMULADA.k * a.projetoMm + VERDADE_INDUSTRIAL_SIMULADA.b));
    somaErroComp += Math.abs(medidoRealSimulado - a.projetoMm);
  }

  const projetoParaAlvo1Mm = compensarDimensao(1.0, kEstimado, bEstimado);

  return {
    amostras: [...amostras],
    kEstimado: Number(kEstimado.toFixed(5)),
    bEstimado: Number(bEstimado.toFixed(4)),
    erroMedioSemCompensacaoMm: Number((somaErroBruto / n).toFixed(4)),
    erroMedioComCompensacaoMm: Number((somaErroComp / n).toFixed(4)),
    projetoParaAlvo1Mm: Number(projetoParaAlvo1Mm.toFixed(4)),
  };
}

/** Aplica a compensação inversa: dado o alvo desejado na boca, devolve a medida a enviar à fresadora. */
export function compensarDimensao(alvoMm: number, kEstimado: number, bEstimado: number): number {
  if (!Number.isFinite(kEstimado) || Math.abs(kEstimado) < 0.5) return alvoMm;
  return (alvoMm - bEstimado) / kEstimado;
}
