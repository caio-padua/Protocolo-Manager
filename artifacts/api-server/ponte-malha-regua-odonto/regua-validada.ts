// PAXODONTO · ETAPA 2B · REGUA COM VALIDACAO DE ENTRADA (camada sobre a referencia, que NAO foi alterada)
//
// DESVIO IDENTIFICADO DA REFERENCIA (D1) — a referencia (../referencia-regua-odonto/regua.ts, byte a byte igual a f2434124)
// calcula estatisticas ANTES de validar a entrada. Consequencias medidas (ver regua-validada.test.ts, grupo "D1"):
//   a) lista vazia: maxMm = -Infinity e quantis undefined; o status ate sai NAO_MEDIDO/sem_amostras, mas com numeros invalidos;
//   b) BERCO sem amostras devolve direcoesLivres = 6 (numero inventado);
//   c) comprimentos incompativeis (areas a mais) ou area NaN podem sair como ENCAIXA;
//   d) valores nao finitos nao sao recusados.
// Correcao desta etapa: validar ANTES de calcular; entrada invalida -> NAO_MEDIDO com motivo explicito e TODAS as medicoes null
// (nunca zero inventado, undefined, NaN ou Infinity). Entrada valida -> a referencia e chamada sem mudar nenhum algoritmo
// nem limite, e o resultado e apenas saneado. Os 63 testes originais continuam rodando contra a referencia intacta.
import {
  ceuDeEntrada, medirBerco, medirBorda, medirFolga, resultadoDaPeca,
  type FaixaFolga, type Origem, type ParamEntrada, type Status, type TrechoBorda, type Vec3,
} from "../referencia-regua-odonto/regua";

export type { FaixaFolga, Origem, ParamEntrada, Status, TrechoBorda, Vec3 };
export type Num = number | null;
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const n = (x: unknown): Num => (fin(x) ? x : null);
const ORIGENS: readonly string[] = ["HUMANO", "ACORDO", "COLORACAO", "GEOMETRIA", "LEGADO", "INCERTO"];
const STATUS: readonly string[] = ["ENCAIXA", "AJUSTA", "NAO_ENCAIXA", "NAO_MEDIDO"];
const vec3Ok = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(fin);

// ───────────── FOLGA ─────────────
export interface LaudoFolgaV {
  status: Status; motivo: string; incertezaMm: Num; minMm: Num; p5Mm: Num; p50Mm: Num; p95Mm: Num; maxMm: Num;
  areaInterferenciaMm2: Num; areaSemCimentoMm2: Num; areaApertadaMm2: Num; areaSobrandoMm2: Num; areaNaFaixaPct: Num;
}
const folgaNula = (motivo: string, inc: unknown = null): LaudoFolgaV => ({ status: "NAO_MEDIDO", motivo, incertezaMm: n(inc), minMm: null, p5Mm: null, p50Mm: null, p95Mm: null, maxMm: null, areaInterferenciaMm2: null, areaSemCimentoMm2: null, areaApertadaMm2: null, areaSobrandoMm2: null, areaNaFaixaPct: null });
export function medirFolgaValidada(distanciasMm: unknown, areasMm2: unknown, faixa: unknown, incertezaMm: unknown): LaudoFolgaV {
  if (!Array.isArray(distanciasMm) || !Array.isArray(areasMm2)) return folgaNula("entrada_nao_e_lista", incertezaMm);
  if (distanciasMm.length !== areasMm2.length) return folgaNula("comprimentos_incompativeis", incertezaMm);
  const f = faixa as Partial<FaixaFolga> | null | undefined;
  if (!f || !fin(f.minMm) || !fin(f.maxMm) || !(f.maxMm > f.minMm) || !fin(f.areaForaToleradaPct) || f.areaForaToleradaPct < 0 || f.areaForaToleradaPct > 100) return folgaNula("faixa_invalida", incertezaMm);
  if (!fin(incertezaMm) || incertezaMm < 0) return folgaNula("incerteza_invalida", incertezaMm);
  if (distanciasMm.length === 0) return folgaNula("sem_amostras", incertezaMm);
  if (!distanciasMm.every(fin)) return folgaNula("distancia_nao_finita", incertezaMm);
  if (!areasMm2.every((a) => fin(a) && a > 0)) return folgaNula("area_invalida", incertezaMm);
  const l = medirFolga(distanciasMm as number[], areasMm2 as number[], f as FaixaFolga, incertezaMm);
  const s: LaudoFolgaV = { status: l.status, motivo: l.motivo, incertezaMm: n(l.incertezaMm), minMm: n(l.minMm), p5Mm: n(l.p5Mm), p50Mm: n(l.p50Mm), p95Mm: n(l.p95Mm), maxMm: n(l.maxMm), areaInterferenciaMm2: n(l.areaInterferenciaMm2), areaSemCimentoMm2: n(l.areaSemCimentoMm2), areaApertadaMm2: n(l.areaApertadaMm2), areaSobrandoMm2: n(l.areaSobrandoMm2), areaNaFaixaPct: n(l.areaNaFaixaPct) };
  if (Object.values(s).some((x) => x === null) && s.status !== "NAO_MEDIDO") return folgaNula("resultado_nao_finito", incertezaMm);
  return s;
}

// ───────────── ENTRADA ─────────────
export interface LaudoEntradaV { status: Status; motivo: string; eixo: Vec3 | null; folgaAngularGraus: Num; aberturaConeGraus: Num; areaRetentivaMm2: Num; areaRetentivaPct: Num }
const entradaNula = (motivo: string): LaudoEntradaV => ({ status: "NAO_MEDIDO", motivo, eixo: null, folgaAngularGraus: null, aberturaConeGraus: null, areaRetentivaMm2: null, areaRetentivaPct: null });
export function ceuDeEntradaValidado(normais: unknown, areasMm2: unknown, p: unknown): LaudoEntradaV {
  if (!Array.isArray(normais) || !Array.isArray(areasMm2)) return entradaNula("entrada_nao_e_lista");
  if (normais.length !== areasMm2.length) return entradaNula("comprimentos_incompativeis");
  const q = p as Partial<ParamEntrada> | null | undefined;
  if (!q || !fin(q.coneMinGraus) || q.coneMinGraus < 0 || !fin(q.areaRetentivaToleradaPct) || q.areaRetentivaToleradaPct < 0 || q.areaRetentivaToleradaPct > 100 || (q.amostras !== undefined && (!Number.isInteger(q.amostras) || q.amostras < 100))) return entradaNula("parametro_invalido");
  if (normais.length === 0) return entradaNula("sem_amostras");
  if (!normais.every(vec3Ok)) return entradaNula("normal_nao_finita");
  if (!(normais as Vec3[]).every((v) => Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) <= 1e-6)) return entradaNula("normal_nao_unitaria");
  if (!areasMm2.every((a) => fin(a) && a > 0)) return entradaNula("area_invalida");
  const l = ceuDeEntrada(normais as Vec3[], areasMm2 as number[], q as ParamEntrada);
  if (!vec3Ok(l.eixo) || !fin(l.folgaAngularGraus) || !fin(l.aberturaConeGraus) || !fin(l.areaRetentivaMm2) || !fin(l.areaRetentivaPct)) return entradaNula("resultado_nao_finito");
  return { status: l.status, motivo: l.motivo, eixo: l.eixo, folgaAngularGraus: l.folgaAngularGraus, aberturaConeGraus: l.aberturaConeGraus, areaRetentivaMm2: l.areaRetentivaMm2, areaRetentivaPct: l.areaRetentivaPct };
}

// ───────────── BERCO ─────────────
export interface LaudoBercoV { status: Status; motivo: string; direcoesLivres: Num; autovaloresRelativos: number[] | null }
const bercoNulo = (motivo: string): LaudoBercoV => ({ status: "NAO_MEDIDO", motivo, direcoesLivres: null, autovaloresRelativos: null });
export function medirBercoValidado(pontos: unknown, normais: unknown, areasMm2: unknown, limiteRelativo: unknown, livresTolerados: unknown): LaudoBercoV {
  if (!Array.isArray(pontos) || !Array.isArray(normais) || !Array.isArray(areasMm2)) return bercoNulo("entrada_nao_e_lista");
  if (pontos.length !== normais.length || pontos.length !== areasMm2.length) return bercoNulo("comprimentos_incompativeis");
  if (!fin(limiteRelativo) || limiteRelativo <= 0 || limiteRelativo >= 1 || !Number.isInteger(livresTolerados) || (livresTolerados as number) < 0 || (livresTolerados as number) > 6) return bercoNulo("parametro_invalido");
  if (pontos.length < 6) return bercoNulo("sem_amostras");
  if (!pontos.every(vec3Ok) || !normais.every(vec3Ok)) return bercoNulo("vetor_nao_finito");
  if (!(normais as Vec3[]).every((v) => Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) <= 1e-6)) return bercoNulo("normal_nao_unitaria");
  if (!areasMm2.every((a) => fin(a) && a > 0)) return bercoNulo("area_invalida");
  const l = medirBerco(pontos as Vec3[], normais as Vec3[], areasMm2 as number[], limiteRelativo, livresTolerados as number);
  if (!fin(l.direcoesLivres) || !l.autovaloresRelativos.every(fin) || l.autovaloresRelativos.length !== 6) return bercoNulo("resultado_nao_finito");
  return { status: l.status, motivo: l.motivo, direcoesLivres: l.direcoesLivres, autovaloresRelativos: l.autovaloresRelativos };
}

// ───────────── BORDA ─────────────
export interface LaudoBordaV { status: Status; motivo: string; p95Mm: Num; piorMm: Num; pctPorOrigem: Record<Origem, number> | null }
const bordaNula = (motivo: string): LaudoBordaV => ({ status: "NAO_MEDIDO", motivo, p95Mm: null, piorMm: null, pctPorOrigem: null });
export function medirBordaValidada(trechos: unknown, desvioMaxMm: unknown, incertezaMm: unknown): LaudoBordaV {
  if (!Array.isArray(trechos)) return bordaNula("entrada_nao_e_lista");
  if (!fin(desvioMaxMm) || desvioMaxMm <= 0 || !fin(incertezaMm) || incertezaMm < 0) return bordaNula("parametro_invalido");
  if (trechos.length === 0) return bordaNula("sem_amostras");
  for (const t of trechos as Partial<TrechoBorda>[]) {
    if (!t || !fin(t.comprimentoMm) || t.comprimentoMm <= 0) return bordaNula("comprimento_invalido");
    if (!fin(t.desvioMm)) return bordaNula("desvio_nao_finito");
    if (typeof t.origem !== "string" || !ORIGENS.includes(t.origem)) return bordaNula("origem_invalida");
  }
  const l = medirBorda(trechos as TrechoBorda[], desvioMaxMm, incertezaMm);
  if (!fin(l.p95Mm) || !fin(l.piorMm)) return bordaNula("resultado_nao_finito");
  return { status: l.status, motivo: l.motivo, p95Mm: l.p95Mm, piorMm: l.piorMm, pctPorOrigem: l.pctPorOrigem };
}

/** Resultado da peca: exige exatamente os 4 status conhecidos; qualquer outra coisa e NAO_MEDIDO (nunca verde). */
export function resultadoDaPecaValidado(s: unknown): Status {
  if (!Array.isArray(s) || s.length !== 4 || !s.every((x) => typeof x === "string" && STATUS.includes(x))) return "NAO_MEDIDO";
  return resultadoDaPeca(s as Status[]);
}
