// PX-ODONTO-08-R3 / Kaizen (PREPARADO, NÃO ATIVADO): três IAs de visão olhando as mesmas vistas, com DISCORDÂNCIA POR REGIÃO e MAPA DE INCERTEZA.
// Objetivo: o humano revisa SÓ o trecho incerto (não a imagem inteira) e, quando a região não foi vista, o sistema pede RECAPTURA PARCIAL (não refazer o escaneamento todo).
// Função pura e determinística: não lê banco, arquivo ou rede, e não chama nenhuma IA. Quem a chamar (fase futura) precisa passar os limites vindos do banco.
// Os limites abaixo são valores de partida de ESTUDO SINTÉTICO: antes de qualquer uso clínico viram linhas de tabela de parâmetros com tela administrativa.
import { ErroOdonto } from "../odonto-servico";

export interface Caixa2D { x: number; y: number; largura: number; altura: number }
export interface SegmentoVisao { fdi: number; tipo: string; confianca: number; origem: string; vista: string; caixa2d: Caixa2D }
export interface SaidaVisaoIA { provedor: string; segmentos: SegmentoVisao[]; naoVisto: number[] }
export interface LimitesIncerteza {
  /** Interseção sobre união mínima entre as caixas de duas IAs para a região ser considerada concordante. */
  iouMinimo: number;
  /** Maior diferença aceita entre a maior e a menor confiança declaradas. */
  dispersaoConfiancaMax: number;
  /** Se TODAS as IAs ficam abaixo desta confiança, a região vai para revisão e recaptura. */
  confiancaMinima: number;
  /** Células por eixo do mapa de incerteza (1 a 64). */
  celulasMapa: number;
  /** Quantas IAs independentes são exigidas (a decisão do Dr. Caio é: três). */
  numeroDeIAs: number;
}
export const LIMITES_INCERTEZA_SINTETICOS: Readonly<LimitesIncerteza> = Object.freeze({ iouMinimo: 0.5, dispersaoConfiancaMax: 0.25, confiancaMinima: 0.5, celulasMapa: 8, numeroDeIAs: 3 });

export interface RegiaoIncerta {
  chave: string; fdi: number; tipo: string; vista: string;
  /** 0 = concordância total, 1 = incerteza máxima. */
  incerteza: number; motivos: string[]; caixaUniao: Caixa2D; provedoresAusentes: string[]; iouMinimo: number | null;
}
export interface PedidoRecaptura { fdi: number; vista: string | null; motivo: string }
export interface ResultadoIncerteza {
  regioesParaRevisar: RegiaoIncerta[];
  regioesConcordantes: string[];
  /** Linhas = eixo y, colunas = eixo x, valores de 0 a 1. */
  mapaIncerteza: number[][];
  /** Fração das células do mapa com incerteza maior que zero: quanto da imagem o humano precisa olhar (nunca a imagem inteira por padrão). */
  fracaoParaRevisar: number;
  recapturaParcial: PedidoRecaptura[];
}

export function iou(a: Caixa2D, b: Caixa2D): number {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y), x2 = Math.min(a.x + a.largura, b.x + b.largura), y2 = Math.min(a.y + a.altura, b.y + b.altura);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1), uniao = a.largura * a.altura + b.largura * b.altura - inter;
  return uniao > 0 ? inter / uniao : 0;
}
const uniaoDeCaixas = (cs: Caixa2D[]): Caixa2D => {
  const x1 = Math.min(...cs.map((c) => c.x)), y1 = Math.min(...cs.map((c) => c.y)), x2 = Math.max(...cs.map((c) => c.x + c.largura)), y2 = Math.max(...cs.map((c) => c.y + c.altura));
  return { x: x1, y: y1, largura: x2 - x1, altura: y2 - y1 };
};
const caixaOk = (c: Caixa2D): boolean => [c.x, c.y, c.largura, c.altura].every(Number.isFinite) && c.largura > 0 && c.altura > 0 && c.x >= 0 && c.y >= 0 && c.x + c.largura <= 1.000001 && c.y + c.altura <= 1.000001;

function validar(saidas: SaidaVisaoIA[], l: LimitesIncerteza): void {
  if (!Number.isInteger(l.celulasMapa) || l.celulasMapa < 1 || l.celulasMapa > 64) throw new ErroOdonto(400, "Limite celulasMapa inválido (1 a 64).");
  if (saidas.length !== l.numeroDeIAs) throw new ErroOdonto(400, `São necessárias exatamente ${l.numeroDeIAs} saídas de IA independentes; recebi ${saidas.length}.`);
  if (new Set(saidas.map((s) => s.provedor)).size !== saidas.length) throw new ErroOdonto(400, "As IAs precisam ser independentes: dois provedores com a mesma identificação.");
  for (const s of saidas) for (const g of s.segmentos) {
    if (!caixaOk(g.caixa2d)) throw new ErroOdonto(400, `Caixa inválida na saída de ${s.provedor} (dente ${g.fdi}): precisa estar normalizada entre 0 e 1 e ter área.`);
    if (!Number.isFinite(g.confianca) || g.confianca < 0 || g.confianca > 1) throw new ErroOdonto(400, `Confiança inválida na saída de ${s.provedor} (dente ${g.fdi}).`);
  }
}

export function calcularIncerteza(saidas: SaidaVisaoIA[], limites: LimitesIncerteza = LIMITES_INCERTEZA_SINTETICOS): ResultadoIncerteza {
  validar(saidas, limites);
  const chaves = new Map<string, { fdi: number; tipo: string; vista: string }>();
  for (const s of saidas) for (const g of s.segmentos) chaves.set(`${g.fdi}|${g.tipo}|${g.vista}`, { fdi: g.fdi, tipo: g.tipo, vista: g.vista });
  const revisar: RegiaoIncerta[] = [], concordantes: string[] = [];
  for (const [chave, k] of [...chaves.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const achadas = saidas.map((s) => ({ provedor: s.provedor, g: s.segmentos.filter((x) => `${x.fdi}|${x.tipo}|${x.vista}` === chave).sort((a, b) => b.confianca - a.confianca)[0] }));
    const presentes = achadas.filter((x) => x.g !== undefined) as Array<{ provedor: string; g: SegmentoVisao }>;
    const ausentes = achadas.filter((x) => x.g === undefined).map((x) => x.provedor);
    const motivos: string[] = []; let incerteza = 0, iouMin: number | null = null;
    if (ausentes.length) { motivos.push(`ausente em ${ausentes.length} de ${saidas.length} IAs (${ausentes.join(", ")})`); incerteza = 1; }
    if (presentes.length >= 2) {
      iouMin = 1;
      for (let i = 0; i < presentes.length; i++) for (let j = i + 1; j < presentes.length; j++) iouMin = Math.min(iouMin, iou(presentes[i]!.g.caixa2d, presentes[j]!.g.caixa2d));
      if (iouMin < limites.iouMinimo) { motivos.push(`posições discordam (interseção sobre união mínima ${iouMin.toFixed(2)}; limite ${limites.iouMinimo})`); incerteza = Math.max(incerteza, 1 - iouMin); }
    }
    const confs = presentes.map((x) => x.g.confianca), maxC = Math.max(...confs), minC = Math.min(...confs);
    if (maxC - minC > limites.dispersaoConfiancaMax) { motivos.push(`confianças discordam (de ${minC.toFixed(2)} a ${maxC.toFixed(2)}; limite de dispersão ${limites.dispersaoConfiancaMax})`); incerteza = Math.max(incerteza, maxC - minC); }
    const baixaUnanime = ausentes.length === 0 && maxC < limites.confiancaMinima;
    if (baixaUnanime) { motivos.push(`todas as IAs abaixo da confiança mínima (${limites.confiancaMinima})`); incerteza = Math.max(incerteza, 1 - maxC); }
    if (motivos.length === 0) { concordantes.push(chave); continue; }
    revisar.push({ chave, ...k, incerteza: Math.min(1, incerteza), motivos, caixaUniao: uniaoDeCaixas(presentes.map((x) => x.g.caixa2d)), provedoresAusentes: ausentes, iouMinimo: iouMin });
  }
  revisar.sort((a, b) => b.incerteza - a.incerteza || a.chave.localeCompare(b.chave));
  const n = limites.celulasMapa, mapa = Array.from({ length: n }, () => Array.from({ length: n }, () => 0));
  for (const r of revisar) {
    const c = r.caixaUniao;
    for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
      const cx1 = ix / n, cy1 = iy / n, cx2 = (ix + 1) / n, cy2 = (iy + 1) / n;
      if (c.x < cx2 && c.x + c.largura > cx1 && c.y < cy2 && c.y + c.altura > cy1) mapa[iy]![ix] = Math.max(mapa[iy]![ix]!, r.incerteza);
    }
  }
  const marcadas = mapa.flat().filter((v) => v > 0).length;
  // Recaptura parcial: região que nenhuma IA achou mas a maioria declarou "não visto", ou região em que todas ficaram abaixo da confiança mínima.
  const recaptura: PedidoRecaptura[] = [];
  const naoVistoPor = new Map<number, number>();
  for (const s of saidas) for (const f of new Set(s.naoVisto)) naoVistoPor.set(f, (naoVistoPor.get(f) ?? 0) + 1);
  const achados = new Set([...chaves.values()].map((k) => k.fdi));
  for (const [fdi, qtd] of [...naoVistoPor.entries()].sort(([a], [b]) => a - b)) {
    if (qtd * 2 > saidas.length && !achados.has(fdi)) recaptura.push({ fdi, vista: null, motivo: `dente ${fdi} declarado "não visto" por ${qtd} de ${saidas.length} IAs e não segmentado por nenhuma` });
  }
  for (const r of revisar) if (r.motivos.some((m) => m.startsWith("todas as IAs abaixo"))) recaptura.push({ fdi: r.fdi, vista: r.vista, motivo: `região ${r.chave} com confiança baixa unânime` });
  return { regioesParaRevisar: revisar, regioesConcordantes: concordantes, mapaIncerteza: mapa, fracaoParaRevisar: marcadas / (n * n), recapturaParcial: recaptura };
}
