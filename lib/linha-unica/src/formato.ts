// Leitura estrita de um caso vindo de fora (rede ou banco). Campo desconhecido é descartado; fora do limite = recusa.
import { ErroLinha } from "./caso";
import { PARAMETROS_PADRAO } from "./parametros";
import type { CasoLinha, Dente, Papila, ParametrosLinha, PontoObservado, PontoTermino } from "./tipos";

const LIMITE_BYTES = 120_000;
const FDI = new Set([1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((d) => q * 10 + d)));
const rec = (m: string): never => { throw new ErroLinha(`Caso inválido: ${m}`, 400); };
const obj = (v: unknown, onde: string): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : rec(`${onde} precisa ser um objeto.`));
const arr = (v: unknown, onde: string, max: number): unknown[] => (Array.isArray(v) && v.length <= max ? v : rec(`${onde} precisa ser uma lista de até ${String(max)} itens.`));
const num = (v: unknown, a: number, b: number, onde: string): number => (typeof v === "number" && Number.isFinite(v) && v >= a && v <= b ? v : rec(`${onde} fora do limite (${String(a)} a ${String(b)}).`));
const txt = (v: unknown, max: number, onde: string): string => (typeof v === "string" && v.length >= 1 && v.length <= max ? v : rec(`${onde} inválido.`));

const LIM_PARAM: Record<keyof ParametrosLinha, [number, number]> = {
  limiarObservadoConfianca: [0, 1], viradaMaximaGraus: [10, 170], janelaPreservacaoPontos: [0, 6], toleranciaVizinhoMm: [0, 5], limiteEmbrasuraMm: [0, 15],
  fracaoContatoIncisal: [0, 1], folgaContatoMaxMm: [0, 2], sobreposicaoMaximaMm: [0, 2], profundidadeSubgengivalMaxMm: [0, 5], deslocamentoMaxArrastoMm: [0.1, 10],
  passoMinimoUMm: [0.01, 2], concavidadeMaxMm: [0, 5],
};
function parametros(v: unknown): ParametrosLinha {
  const o = v === undefined ? {} : obj(v, "parâmetros");
  const r = { ...PARAMETROS_PADRAO } as ParametrosLinha;
  for (const k of Object.keys(LIM_PARAM) as Array<keyof ParametrosLinha>) if (o[k] !== undefined) r[k] = num(o[k], LIM_PARAM[k][0], LIM_PARAM[k][1], `parâmetro ${k}`);
  if (!Number.isInteger(r.janelaPreservacaoPontos)) rec("janelaPreservacaoPontos precisa ser inteiro.");
  return r;
}
const C = 200;
const ponto = (v: unknown, onde: string): { u: number; v: number; z: number } => { const o = obj(v, onde); return { u: num(o.u, -C, C, `${onde}.u`), v: num(o.v, -C, C, `${onde}.v`), z: num(o.z, -C, C, `${onde}.z`) }; };

export function lerCaso(bruto: unknown): CasoLinha {
  if (JSON.stringify(bruto ?? null).length > LIMITE_BYTES) rec("tamanho acima do limite.");
  const c = obj(bruto, "caso");
  const sup = obj(c.superficie, "superfície");
  const params = parametros(c.parametros);
  const papilas: Papila[] = arr(c.papilas, "papilas", 40).map((x, i) => {
    const o = obj(x, `papila ${String(i)}`); const f = arr(o.fdis, "fdis da papila", 2);
    if (f.length !== 2 || !f.every((n) => typeof n === "number" && FDI.has(n))) rec("papila com dentes inválidos.");
    return { id: txt(o.id, 24, "id da papila"), ...ponto(o, `papila ${String(i)}`), fdis: [f[0] as number, f[1] as number] };
  });
  const ids = new Set(papilas.map((p) => p.id));
  if (ids.size !== papilas.length) rec("papila duplicada.");
  const dentes: Dente[] = arr(c.dentes, "dentes", 32).map((x, i) => {
    const o = obj(x, `dente ${String(i)}`);
    const fdi = o.fdi; if (typeof fdi !== "number" || !FDI.has(fdi)) rec(`dente ${String(i)}: FDI inválido.`);
    const obs = arr(o.observado, `dente ${String(fdi)}: observado`, 64).map((p, j): PontoObservado => ({ ...ponto(p, `observado ${String(j)}`), confianca: num(obj(p, "ponto").confianca, 0, 1, "confiança") }));
    const ter = arr(o.termino, `dente ${String(fdi)}: término`, 64).map((p, j): PontoTermino => ponto(p, `término ${String(j)}`));
    if (obs.length < 3 || obs.length !== ter.length) rec(`dente ${String(fdi)}: observado e término precisam ter o mesmo tamanho (mínimo 3).`);
    const pid = (k: string): string | null => { const s = o[k]; if (s === null || s === undefined) return null; const id = txt(s, 24, k); if (!ids.has(id)) rec(`dente ${String(fdi)}: ${k} desconhecida.`); return id; };
    return {
      fdi: fdi as number, larguraMm: num(o.larguraMm, 1, 20, "largura"), alturaCoroaMm: num(o.alturaCoroaMm, 1, 30, "altura da coroa"), uCentro: num(o.uCentro, -C, C, "uCentro"), vIncisal: num(o.vIncisal, 0, 40, "vIncisal"),
      uQuinaInicioIncisal: num(o.uQuinaInicioIncisal, -C, C, "quina início"), uQuinaFimIncisal: num(o.uQuinaFimIncisal, -C, C, "quina fim"),
      observado: obs, termino: ter, papilaInicioId: pid("papilaInicioId"), papilaFimId: pid("papilaFimId"), concavidadeMm: num(o.concavidadeMm ?? 0, 0, params.concavidadeMaxMm, "concavidade"),
    };
  });
  if (new Set(dentes.map((d) => d.fdi)).size !== dentes.length) rec("dente duplicado.");
  return { chave: txt(c.chave, 80, "chave"), nome: txt(c.nome, 120, "nome"), sintetico: c.sintetico === true, dentes, papilas, parametros: params, superficie: { tipo: txt(sup.tipo, 60, "tipo de superfície") } };
}
