// PX-ODONTO-08-R3 / Kaizen (PREPARADO, NÃO ATIVADO): REGRESSÃO GEOMÉTRICA independente da margem.
// Compara a peça nova com a peça já APROVADA do mesmo dente usando distância bidirecional entre superfícies (nos dois sentidos) e mapa de desvios.
// Não usa a medida de margem: uma peça pode passar na margem e ter mudado de forma em outro lugar, e é isso que esta conferência pega.
// Os limites são do PERFIL (argumento vindo de tabela de parâmetros em fase futura). "Não medido" bloqueia.
import { compararSuperficies, type CelulaDesvio, type OpcoesSuperficie } from "../distancia-superficies";

export interface LimitesRegressao { perfil: string; versao: number; sintetico: boolean; maximoMm: number; p95Mm: number }
export interface ResultadoRegressao {
  medido: boolean; ok: boolean; motivo: string | null;
  maximoMm: number | null; p95Mm: number | null; mediaMm: number | null; maximoNovaParaAprovadaMm: number | null; maximoAprovadaParaNovaMm: number | null;
  /** Células do mapa de desvios acima do limite (onde a forma mudou), piores primeiro. */
  regioesForaDoLimite: CelulaDesvio[];
  detalhe: string;
}
const f = (n: number) => n.toFixed(3).replace(".", ",");

export function conferirRegressaoGeometrica(nova: ArrayLike<number>, aprovada: ArrayLike<number>, limites: LimitesRegressao, opcoes: Partial<OpcoesSuperficie> = {}): ResultadoRegressao {
  const r = compararSuperficies(nova, aprovada, opcoes);
  const nulo = { maximoMm: null, p95Mm: null, mediaMm: null, maximoNovaParaAprovadaMm: null, maximoAprovadaParaNovaMm: null, regioesForaDoLimite: [] };
  if (!r.medido) return { medido: false, ok: false, motivo: r.motivo, ...nulo, detalhe: `Regressão não medida: ${r.motivo}. Sem medida, a peça não passa.` };
  const fora = r.mapa.filter((c) => c.maximoMm > limites.maximoMm);
  const ok = r.maximoMm <= limites.maximoMm && r.p95Mm <= limites.p95Mm;
  return {
    medido: true, ok, motivo: null, maximoMm: r.maximoMm, p95Mm: r.p95Mm, mediaMm: r.mediaMm, maximoNovaParaAprovadaMm: r.maximoABMm, maximoAprovadaParaNovaMm: r.maximoBAMm, regioesForaDoLimite: fora,
    detalhe: `Peça nova x peça aprovada, nos dois sentidos: máximo ${f(r.maximoMm)} mm (limite ${f(limites.maximoMm)}), percentil 95 ${f(r.p95Mm)} mm (limite ${f(limites.p95Mm)}); ${fora.length} região(ões) do mapa fora do limite. Perfil ${limites.perfil} v${limites.versao}${limites.sintetico ? " (sintético)" : ""}.`,
  };
}
