// Operações da Linha Única. Todas são IMUTÁVEIS (devolvem um caso novo) e RECUSAM, sem alterar nada, o que quebra a geometria.
// O contorno observado nunca é tocado: só o término proposto se move.
import { clonar, denteDe, papilaDe } from "./caso";
import { limitar, normal2D, viradas } from "./geometria";
import { medirTermino, validarTermino } from "./medidas";
import type { Candidata, CasoLinha, Dente, Falha, PontoTermino, RelatorioCorrecao, ResultadoOperacao, Superficie } from "./tipos";

const recusa = (caso: CasoLinha, motivo: string, ajustes: string[] = []): ResultadoOperacao => ({ caso, ajustes, recusado: motivo });
const normalApical = (t: PontoTermino[], i: number): [number, number] => { const [a, b] = normal2D(t, i); return [-a, -b]; };

function recolocarZ(t: PontoTermino[], sup: Superficie, indices?: Iterable<number>): void {
  for (const i of indices ?? t.keys()) t[i]!.z = sup.z(t[i]!.u, t[i]!.v);
}
const ehPapila = (d: Dente, i: number): boolean => (i === 0 && d.papilaInicioId !== null) || (i === d.termino.length - 1 && d.papilaFimId !== null);

/** Primeira falha mecânica dos dentes citados, ou null. */
function primeiraFalha(caso: CasoLinha, sup: Superficie | null, fdis: number[]): Falha | null {
  for (const fdi of fdis) { const d = denteDe(caso, fdi); const f = validarTermino(d, d.termino, caso.parametros, sup)[0]; if (f) return f; }
  return null;
}

/**
 * Arrasta UM ponto do término. O movimento é projetado na NORMAL da curva (perpendicular à tangente no plano u,v);
 * o z é recalculado da superfície, então o ponto continua sobre ela. `sigma` > 0 faz os vizinhos acompanharem com atenuação
 * gaussiana (curva suave); 0 move só o ponto. Pontos de papila só se movem por `arrastarPapila`.
 */
export function arrastarPonto(caso: CasoLinha, sup: Superficie, fdi: number, indice: number, alvo: { u: number; v: number }, sigma = 0): ResultadoOperacao {
  const novo = clonar(caso);
  const d = denteDe(novo, fdi);
  const n = d.termino.length;
  if (!Number.isInteger(indice) || indice < 0 || indice >= n) return recusa(caso, "Ponto inexistente.");
  if (ehPapila(d, indice)) return recusa(caso, "Este ponto é a papila compartilhada: arraste a papila do par.");
  if (![alvo.u, alvo.v].every(Number.isFinite)) return recusa(caso, "Posição inválida.");
  const ajustes: string[] = [];
  const base = clonar(d.termino);
  const p0 = base[indice]!;
  const [nu, nv] = normal2D(base, indice);
  let s = (alvo.u - p0.u) * nu + (alvo.v - p0.v) * nv;
  const max = caso.parametros.deslocamentoMaxArrastoMm;
  if (Math.abs(s) > max) { s = limitar(s, -max, max); ajustes.push(`Arrasto limitado a ${String(max)} mm por ação.`); }
  const tocados = new Set<number>();
  const mover = (i: number, fator: number) => {
    if (i < 0 || i >= n || ehPapila(d, i)) return;
    const [a, b] = normal2D(base, i);
    d.termino[i]!.u = base[i]!.u + a * s * fator; d.termino[i]!.v = base[i]!.v + b * s * fator; tocados.add(i);
  };
  mover(indice, 1);
  if (sigma > 0) for (let k = 1; k <= Math.ceil(2 * sigma); k++) { const w = Math.exp(-((k / sigma) ** 2)); mover(indice - k, w); mover(indice + k, w); }
  recolocarZ(d.termino, sup, tocados);
  const f = primeiraFalha(novo, sup, [fdi]);
  if (f) return recusa(caso, `Movimento recusado: ${f.detalhe}`, ajustes);
  return { caso: novo, ajustes, recusado: null };
}

/** Arrasta a linha INTEIRA do dente pela normal (envelope 4t(1-t): as pontas de papila ficam fixas). */
export function arrastarLinha(caso: CasoLinha, sup: Superficie, fdi: number, deslocamentoMm: number): ResultadoOperacao {
  if (!Number.isFinite(deslocamentoMm)) return recusa(caso, "Deslocamento inválido.");
  const novo = clonar(caso);
  const d = denteDe(novo, fdi);
  const ajustes: string[] = [];
  const max = caso.parametros.deslocamentoMaxArrastoMm;
  let s = deslocamentoMm;
  if (Math.abs(s) > max) { s = limitar(s, -max, max); ajustes.push(`Arrasto limitado a ${String(max)} mm por ação.`); }
  const base = clonar(d.termino), n = base.length;
  for (let i = 0; i < n; i++) {
    if (ehPapila(d, i)) continue;
    const t = i / (n - 1), w = 4 * t * (1 - t);
    const [a, b] = normal2D(base, i);
    d.termino[i]!.u = base[i]!.u + a * s * w; d.termino[i]!.v = base[i]!.v + b * s * w;
  }
  recolocarZ(d.termino, sup);
  const f = primeiraFalha(novo, sup, [fdi]);
  if (f) return recusa(caso, `Movimento recusado: ${f.detalhe}`, ajustes);
  return { caso: novo, ajustes, recusado: null };
}

/**
 * Arrasta a PAPILA do par. Direção = média das normais das duas curvas na extremidade (orientada para incisal).
 * Os dois dentes acompanham dentro da janela de preservação, com atenuação linear; fora dela ficam IDÊNTICOS.
 */
export function arrastarPapila(caso: CasoLinha, sup: Superficie, papilaId: string, alvo: { u: number; v: number }, origemFdi?: number): ResultadoOperacao {
  const novo = clonar(caso);
  const pa = papilaDe(novo, papilaId);
  if (![alvo.u, alvo.v].every(Number.isFinite)) return recusa(caso, "Posição inválida.");
  const lados = pa.fdis.map((fdi) => { const d = denteDe(novo, fdi); const fim = d.papilaFimId === papilaId; return { d, fim, idx: fim ? d.termino.length - 1 : 0 }; });
  let du = 0, dv = 0;
  for (const l of lados) { const [a, b] = normal2D(l.d.termino, l.idx); du += a; dv += b; }
  const m = Math.hypot(du, dv) || 1; du /= m; dv /= m;
  const ajustes: string[] = [];
  let s = (alvo.u - pa.u) * du + (alvo.v - pa.v) * dv;
  const max = caso.parametros.deslocamentoMaxArrastoMm;
  if (Math.abs(s) > max) { s = limitar(s, -max, max); ajustes.push(`Arrasto limitado a ${String(max)} mm por ação.`); }
  pa.u += du * s; pa.v += dv * s; pa.z = sup.z(pa.u, pa.v);
  const K = caso.parametros.janelaPreservacaoPontos;
  for (const l of lados) {
    const baseT = clonar(l.d.termino);
    l.d.termino[l.idx] = { u: pa.u, v: pa.v, z: pa.z };
    const tocados = new Set<number>();
    for (let k = 1; k <= K; k++) {
      const i = l.fim ? l.idx - k : l.idx + k;
      if (i <= 0 || i >= baseT.length - 1) continue;
      const w = 1 - k / (K + 1);
      l.d.termino[i]!.u = baseT[i]!.u + du * s * w; l.d.termino[i]!.v = baseT[i]!.v + dv * s * w; tocados.add(i);
    }
    recolocarZ(l.d.termino, sup, tocados);
  }
  if (origemFdi !== undefined) ajustes.push(`Papila ${papilaId} movida a partir do dente ${String(origemFdi)}; o vizinho acompanhou só a faixa de ${String(K)} ponto(s).`);
  const f = primeiraFalha(novo, sup, pa.fdis);
  if (f) return recusa(caso, `Movimento recusado: ${f.detalhe}`, ajustes);
  return { caso: novo, ajustes, recusado: null };
}

/** Concavidade do término (mm, apical, envelope 4t(1-t)). Aplica só a diferença para a anterior; 0 volta ao festão do arrasto. */
export function definirConcavidade(caso: CasoLinha, sup: Superficie, fdi: number, mm: number): ResultadoOperacao {
  if (!Number.isFinite(mm) || mm < 0 || mm > caso.parametros.concavidadeMaxMm) return recusa(caso, `Concavidade fora de 0 a ${String(caso.parametros.concavidadeMaxMm)} mm.`);
  const novo = clonar(caso);
  const d = denteDe(novo, fdi);
  const delta = mm - d.concavidadeMm;
  const base = clonar(d.termino), n = base.length;
  for (let i = 0; i < n; i++) {
    if (ehPapila(d, i)) continue;
    const t = i / (n - 1), w = 4 * t * (1 - t);
    const [a, b] = normalApical(d.observado, i);
    d.termino[i]!.u = base[i]!.u + a * delta * w; d.termino[i]!.v = base[i]!.v + b * delta * w;
  }
  d.concavidadeMm = mm;
  recolocarZ(d.termino, sup);
  const f = primeiraFalha(novo, sup, [fdi]);
  if (f) return recusa(caso, `Concavidade recusada: ${f.detalhe}`);
  return { caso: novo, ajustes: [], recusado: null };
}

/**
 * Restaura UM dente ao original. Papilas do dente voltam; o vizinho que acompanhou a papila também devolve a faixa da janela
 * daquela extremidade (o resto do vizinho fica como está).
 */
export function restaurarDente(caso: CasoLinha, original: CasoLinha, fdi: number): ResultadoOperacao {
  const novo = clonar(caso);
  const d = denteDe(novo, fdi), o = denteDe(original, fdi);
  d.termino = clonar(o.termino); d.concavidadeMm = o.concavidadeMm;
  const K = caso.parametros.janelaPreservacaoPontos;
  for (const id of [d.papilaInicioId, d.papilaFimId]) {
    if (!id) continue;
    const pa = papilaDe(novo, id), po = papilaDe(original, id);
    pa.u = po.u; pa.v = po.v; pa.z = po.z;
    const outro = pa.fdis.find((x) => x !== fdi);
    if (outro === undefined) continue;
    const v = denteDe(novo, outro), vo = denteDe(original, outro);
    const fim = v.papilaFimId === id, idx = fim ? v.termino.length - 1 : 0;
    v.termino[idx] = clonar(vo.termino[idx]!);
    for (let k = 1; k <= K; k++) { const i = fim ? idx - k : idx + k; if (i > 0 && i < v.termino.length - 1) v.termino[i] = clonar(vo.termino[i]!); }
  }
  return { caso: novo, ajustes: [], recusado: null };
}

// ---------- Candidatas ----------
const DEFINICOES = [
  { id: "supra", nome: "Supragengival", deslocamentoMm: 0.4, concavidadeMm: 0 },
  { id: "equi", nome: "Equigengival", deslocamentoMm: 0, concavidadeMm: 0 },
  { id: "sub", nome: "Subgengival 0,5 mm", deslocamentoMm: -0.5, concavidadeMm: 0 },
  { id: "sub-conc", nome: "Subgengival com concavidade", deslocamentoMm: -0.3, concavidadeMm: 0.3 },
] as const;

/** Candidatas medidas pelo motor. As pontas (papilas) ficam onde estão; o restante segue o contorno observado deslocado pela normal. */
export function gerarCandidatas(caso: CasoLinha, sup: Superficie, fdi: number): Candidata[] {
  const d = denteDe(caso, fdi);
  const n = d.termino.length;
  return DEFINICOES.map((def) => {
    const t: PontoTermino[] = d.termino.map((p, i) => {
      if (ehPapila(d, i)) return { ...p };
      const tt = i / (n - 1), w = 4 * tt * (1 - tt);
      const [a, b] = normal2D(d.observado, i);
      const u = d.observado[i]!.u + a * def.deslocamentoMm * w, v = d.observado[i]!.v + b * def.deslocamentoMm * w;
      const [ca, cb] = normalApical(d.observado, i);
      return { u: u + ca * def.concavidadeMm * w, v: v + cb * def.concavidadeMm * w, z: 0 };
    });
    recolocarZ(t, sup);
    return { id: def.id, nome: def.nome, deslocamentoMm: def.deslocamentoMm, concavidadeMm: def.concavidadeMm, termino: t, medidas: medirTermino(d, t, caso.parametros, def.concavidadeMm), falhas: validarTermino(d, t, caso.parametros, sup) };
  });
}

export function aplicarCandidata(caso: CasoLinha, sup: Superficie, fdi: number, candidataId: string): ResultadoOperacao {
  const c = gerarCandidatas(caso, sup, fdi).find((x) => x.id === candidataId);
  if (!c) return recusa(caso, "Candidata inexistente.");
  if (c.falhas.length > 0) return recusa(caso, `Candidata recusada: ${c.falhas[0]!.detalhe}`);
  const novo = clonar(caso);
  const d = denteDe(novo, fdi);
  d.termino = clonar(c.termino); d.concavidadeMm = c.concavidadeMm;
  return { caso: novo, ajustes: [], recusado: null };
}

// ---------- Falha provocada e correção ----------
export type FalhaProvocada = "invade_vizinho" | "curvatura_excessiva" | "auto_interseccao";
/** Devolve um término DEFEITUOSO (para teste e treinamento). Não altera o caso. */
export function provocarFalha(caso: CasoLinha, sup: Superficie, fdi: number, tipo: FalhaProvocada): PontoTermino[] {
  const d = denteDe(caso, fdi);
  const t = clonar(d.termino);
  const m = Math.floor(t.length / 2);
  if (tipo === "invade_vizinho") { t[2]!.u = t[0]!.u - 1.5; }
  else if (tipo === "curvatura_excessiva") { t[m]!.v += 3; }
  else { const a = t[m - 1]!, b = t[m]!; t[m - 1] = { ...b }; t[m] = { ...a }; }
  recolocarZ(t, sup);
  return t;
}

/**
 * Corrige só o que falhou: limita ao intervalo do dente, restaura ordem e passo mínimo em u, suaviza onde a curvatura passa do
 * limite (apenas esses pontos e os vizinhos imediatos) e recoloca na superfície. As áreas boas ficam idênticas.
 */
export function corrigirTermino(caso: CasoLinha, sup: Superficie, fdi: number, ruim: PontoTermino[]): RelatorioCorrecao {
  const d = denteDe(caso, fdi);
  const p = caso.parametros;
  const t = clonar(ruim);
  const n = t.length;
  const falhasAntes = validarTermino(d, ruim, p, sup);
  const correcoes: string[] = [];
  const alterados = new Set<number>();
  const marca = (i: number, msg: string) => { alterados.add(i); correcoes.push(msg); };
  if (n >= 3 && n === d.observado.length) {
    const u0 = t[0]!.u, un = t[n - 1]!.u;
    for (let i = 1; i < n - 1; i++) {
      const piso = u0 + p.passoMinimoUMm * i, teto = un - p.passoMinimoUMm * (n - 1 - i);
      const u = limitar(t[i]!.u, piso, teto);
      if (Math.abs(u - t[i]!.u) > 1e-12) { t[i]!.u = u; marca(i, `Ponto ${String(i)}: posição em u limitada ao dente.`); }
    }
    for (let i = 1; i < n - 1; i++) {
      const min = t[i - 1]!.u + p.passoMinimoUMm;
      if (t[i]!.u < min - 1e-12) { t[i]!.u = min; marca(i, `Ponto ${String(i)}: ordem e passo mínimo em u restabelecidos.`); }
    }
    for (let i = 1; i < n - 1; i++) {
      const piso = d.observado[i]!.v - p.profundidadeSubgengivalMaxMm;
      if (t[i]!.v < piso - 1e-12) { t[i]!.v = piso; marca(i, `Ponto ${String(i)}: profundidade subgengival limitada.`); }
    }
    for (let it = 0; it < 80; it++) {
      const k = viradas(t);
      const ruins = new Set<number>();
      const cruz = validarTermino(d, t, p, sup).filter((f) => f.codigo === "auto_interseccao");
      k.forEach((c, j) => { if (c > p.viradaMaximaGraus + 1e-9) for (const i of [j, j + 1, j + 2]) if (i > 0 && i < n - 1) ruins.add(i); });
      for (const c of cruz) if (c.indice !== undefined) for (const i of [c.indice, c.indice + 1, c.indice + 2]) if (i > 0 && i < n - 1) ruins.add(i);
      if (ruins.size === 0) break;
      const base = clonar(t);
      for (const i of ruins) {
        t[i]!.u = 0.5 * base[i]!.u + 0.25 * (base[i - 1]!.u + base[i + 1]!.u);
        t[i]!.v = 0.5 * base[i]!.v + 0.25 * (base[i - 1]!.v + base[i + 1]!.v);
        if (!alterados.has(i)) correcoes.push(`Ponto ${String(i)}: suavizado (curvatura ou cruzamento).`);
        alterados.add(i);
      }
    }
    for (const i of alterados) t[i]!.z = sup.z(t[i]!.u, t[i]!.v);
  }
  return { termino: t, correcoes, falhasAntes, falhasDepois: validarTermino(d, t, p, sup), pontosAlterados: [...alterados].sort((a, b) => a - b) };
}

/** Aplica um término corrigido (ou qualquer término válido) ao dente. Recusa se ainda houver falha. */
export function aplicarTermino(caso: CasoLinha, sup: Superficie, fdi: number, termino: PontoTermino[]): ResultadoOperacao {
  const novo = clonar(caso);
  const d = denteDe(novo, fdi);
  const falhas = validarTermino(d, termino, caso.parametros, sup);
  if (falhas.length > 0) return recusa(caso, `Término recusado: ${falhas[0]!.detalhe}`);
  const atual = d.termino;
  if (Math.hypot(termino[0]!.u - atual[0]!.u, termino[0]!.v - atual[0]!.v) > 1e-9 || Math.hypot(termino[termino.length - 1]!.u - atual[atual.length - 1]!.u, termino[termino.length - 1]!.v - atual[atual.length - 1]!.v) > 1e-9)
    return recusa(caso, "As extremidades (papilas) não podem ser trocadas por esta ação.");
  d.termino = clonar(termino);
  return { caso: novo, ajustes: [], recusado: null };
}

