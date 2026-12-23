// Construção do caso: dentes, pareamento de papila por vizinhança de superfície e o caso sintético "Anderson".
import { dist3 } from "./geometria";
import { PARAMETROS_PADRAO } from "./parametros";
import { superficieSintetica, TIPO_SUPERFICIE_SINTETICA } from "./superficie";
import type { CasoLinha, Dente, Papila, ParametrosLinha, PontoObservado, PontoTermino, Superficie } from "./tipos";

export class ErroLinha extends Error {
  constructor(message: string, readonly status = 422) { super(message); this.name = "ErroLinha"; }
}

export const clonar = <T,>(x: T): T => structuredClone(x);

export function denteDe(caso: CasoLinha, fdi: number): Dente {
  const d = caso.dentes.find((x) => x.fdi === fdi);
  if (!d) throw new ErroLinha(`Dente ${String(fdi)} não existe neste caso.`, 404);
  return d;
}
export function papilaDe(caso: CasoLinha, id: string): Papila {
  const p = caso.papilas.find((x) => x.id === id);
  if (!p) throw new ErroLinha(`Papila ${id} não existe neste caso.`, 404);
  return p;
}

export interface EspecDente {
  fdi: number; uInicio: number; larguraMm: number; alturaCoroaMm: number;
  /** Altura da papila acima do zênite cervical (mm). */
  vPapilaMm: number; pontos?: number;
  /** Confiança por ponto (tamanho = pontos). */
  confianca?: number[];
  /** Folga incisal proximal usada nas quinas (mm de cada lado). */
  recuoQuinaMm?: number;
}

/** Curva cervical em festão: zênite no centro (v = 0), extremidades na altura da papila. */
export function construirDente(e: EspecDente, sup: Superficie): Dente {
  const n = e.pontos ?? 9;
  const conf = e.confianca ?? Array.from({ length: n }, (_, i) => { const t = i / (n - 1); const borda = Math.min(t, 1 - t); return borda < 0.1 ? 0.35 : borda < 0.2 ? 0.6 : 0.95; });
  const observado: PontoObservado[] = [];
  const termino: PontoTermino[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const u = e.uInicio + t * e.larguraMm;
    const v = e.vPapilaMm * (2 * t - 1) ** 2;
    const z = sup.z(u, v);
    observado.push({ u, v, z, confianca: conf[i]! });
    termino.push({ u, v, z });
  }
  const recuo = e.recuoQuinaMm ?? 0;
  return {
    fdi: e.fdi, larguraMm: e.larguraMm, alturaCoroaMm: e.alturaCoroaMm, uCentro: e.uInicio + e.larguraMm / 2, vIncisal: e.alturaCoroaMm,
    uQuinaInicioIncisal: e.uInicio + recuo, uQuinaFimIncisal: e.uInicio + e.larguraMm - recuo,
    observado, termino, papilaInicioId: null, papilaFimId: null, concavidadeMm: 0,
  };
}

/**
 * Papila por VIZINHANÇA de superfície (nada por número FDI): extremidades de dentes consecutivos a no máximo
 * `toleranciaVizinhoMm` (distância 3D medida sobre a superfície) compartilham UMA papila no ponto médio.
 * Acima disso (diastema) as extremidades ficam livres.
 */
export function parearPorVizinhanca(dentes: Dente[], sup: Superficie, p: ParametrosLinha): { dentes: Dente[]; papilas: Papila[] } {
  const ds = clonar(dentes).sort((a, b) => a.uCentro - b.uCentro);
  const papilas: Papila[] = [];
  for (const d of ds) { d.papilaInicioId = null; d.papilaFimId = null; }
  for (let i = 0; i + 1 < ds.length; i++) {
    const a = ds[i]!, b = ds[i + 1]!;
    const fimA = a.termino[a.termino.length - 1]!, iniB = b.termino[0]!;
    if (dist3(fimA, iniB) > p.toleranciaVizinhoMm) continue;
    const u = (fimA.u + iniB.u) / 2, v = (fimA.v + iniB.v) / 2;
    const id = `pap:${String(a.fdi)}-${String(b.fdi)}`;
    papilas.push({ id, u, v, z: sup.z(u, v), fdis: [a.fdi, b.fdi] });
    a.papilaFimId = id; b.papilaInicioId = id;
    for (const [d, idx] of [[a, a.termino.length - 1], [b, 0]] as const) { d.termino[idx] = { u, v, z: sup.z(u, v) }; }
  }
  return { dentes: ds, papilas };
}

/** Caso sintético "Anderson": incisivos 12, 11, 21 e 22 de uma arcada superior fictícia. Rotulado sintético em todo lugar. */
export function casoAnderson(parametros: Partial<ParametrosLinha> = {}): CasoLinha {
  const p: ParametrosLinha = { ...PARAMETROS_PADRAO, ...parametros };
  const sup = superficieSintetica;
  const dentes = [
    construirDente({ fdi: 12, uInicio: -15.2, larguraMm: 6.6, alturaCoroaMm: 9.0, vPapilaMm: 3.5 }, sup),
    construirDente({ fdi: 11, uInicio: -8.6, larguraMm: 8.6, alturaCoroaMm: 10.4, vPapilaMm: 4.2 }, sup),
    construirDente({ fdi: 21, uInicio: 0, larguraMm: 8.4, alturaCoroaMm: 10.4, vPapilaMm: 4.2 }, sup),
    construirDente({ fdi: 22, uInicio: 8.4, larguraMm: 6.5, alturaCoroaMm: 8.8, vPapilaMm: 3.5 }, sup),
  ];
  const par = parearPorVizinhanca(dentes, sup, p);
  return { chave: "anderson-sintetico", nome: "Caso Anderson (sintético)", sintetico: true, dentes: par.dentes, papilas: par.papilas, parametros: p, superficie: { tipo: TIPO_SUPERFICIE_SINTETICA } };
}
