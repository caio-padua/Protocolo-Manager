// PX-ODONTO-08-R3 / Kaizen (PREPARADO, NÃO ATIVADO): crista e base da papila propostas a partir do CONTORNO gengival, com linha EDITÁVEL e DESFAZER.
// Reaproveita o motor da Linha Única (arrastarPapila + histórico imutável): a proposta é só o primeiro arrasto, que o protético continua podendo mover e desfazer.
// Quadro da Linha Única: u ao longo da arcada, v vertical (incisal positivo). Crista = ponto mais incisal do contorno na janela interdental; base = ponto mais apical.
// Meta do Kaizen: reduzir em 30% o número de edições manuais nos dentes 11 e 21. A função de medida existe aqui; a meta só é verificável com casos reais, em fase futura.
import { arrastarPapila, desfazer, registrar, type CasoLinha, type Historico, type ResultadoOperacao, type Superficie } from "@workspace/linha-unica";

export interface PontoContorno { u: number; v: number }
export interface JanelaInterdental { uMin: number; uMax: number }
export interface PropostaPapila {
  papilaId: string; fdis: [number, number]; origem: "contorno"; editavel: true;
  crista: PontoContorno; base: PontoContorno; alturaMm: number;
  /** Linha editável: base à esquerda, crista, base à direita. Cada ponto pode ser arrastado e a ação desfeita. */
  pontosDeControle: [PontoContorno, PontoContorno, PontoContorno];
}
export type ResultadoProposta = { ok: true; proposta: PropostaPapila } | { ok: false; motivo: string };
/** Valores de partida de estudo sintético (a mover para a tabela de parâmetros antes de qualquer uso clínico). */
export interface LimitesPapila { pontosMinimos: number; alturaMinimaMm: number }
export const LIMITES_PAPILA_SINTETICOS: Readonly<LimitesPapila> = Object.freeze({ pontosMinimos: 7, alturaMinimaMm: 0.2 });

export function proporPapilaPorContorno(contorno: PontoContorno[], papilaId: string, fdis: [number, number], janela: JanelaInterdental, limites: LimitesPapila = LIMITES_PAPILA_SINTETICOS): ResultadoProposta {
  if (!contorno.every((p) => Number.isFinite(p.u) && Number.isFinite(p.v))) return { ok: false, motivo: "Contorno com valor não finito: nada foi proposto." };
  for (let i = 1; i < contorno.length; i++) if (contorno[i]!.u <= contorno[i - 1]!.u) return { ok: false, motivo: "Contorno fora de ordem em u: nada foi proposto." };
  const w = contorno.filter((p) => p.u >= janela.uMin && p.u <= janela.uMax);
  if (w.length < limites.pontosMinimos) return { ok: false, motivo: `Contorno com ${w.length} ponto(s) na janela interdental (mínimo ${limites.pontosMinimos}): não dá para achar crista e base com segurança.` };
  let iCrista = 0; w.forEach((p, i) => { if (p.v > w[iCrista]!.v) iCrista = i; });
  if (iCrista === 0 || iCrista === w.length - 1) return { ok: false, motivo: "A crista cairia na borda da janela: não há pico definido. Mova a janela ou edite a linha à mão." };
  const baixo = (de: number, ate: number) => w.slice(de, ate).reduce((m, p) => (p.v < m.v ? p : m));
  const esq = baixo(0, iCrista), dir = baixo(iCrista + 1, w.length), crista = w[iCrista]!;
  const base = esq.v <= dir.v ? esq : dir, alturaMm = crista.v - base.v;
  if (alturaMm < limites.alturaMinimaMm) return { ok: false, motivo: `Altura da papila ${alturaMm.toFixed(2)} mm abaixo do mínimo (${limites.alturaMinimaMm} mm): contorno plano demais para propor.` };
  return { ok: true, proposta: { papilaId, fdis, origem: "contorno", editavel: true, crista: { ...crista }, base: { ...base }, alturaMm, pontosDeControle: [{ ...esq }, { ...crista }, { ...dir }] } };
}

/** Aplica a proposta como UM passo do histórico (editável depois com as operações normais e desfazível com `desfazerProposta`). Recusa da geometria: nada muda. */
export function aplicarPropostaNoHistorico(h: Historico, sup: Superficie, p: PropostaPapila): { historico: Historico; resultado: ResultadoOperacao } {
  const resultado = arrastarPapila(h.presente, sup, p.papilaId, p.crista);
  return { historico: resultado.recusado ? h : registrar(h, resultado.caso), resultado };
}
export const desfazerProposta = (h: Historico): Historico => desfazer(h);
export const contarEdicoes = (h: Historico): number => h.passado.length;

export interface RegistroEdicoes { casoRef: string; fdis: number[]; edicoes: number }
export interface MetricaReducao {
  medido: boolean; motivo: string | null; amostraBase: number; amostraAtual: number; mediaBase: number | null; mediaAtual: number | null;
  reducaoPercentual: number | null; alvoPercentual: number; atingiuAlvo: boolean | null;
}
/** Compara a média de edições por caso (só casos que tocam o 11 ou o 21) antes e depois. Sem amostra mínima nos dois lados: NÃO MEDIDO (nunca "atingiu"). */
export function reducaoDeEdicoes(base: RegistroEdicoes[], atual: RegistroEdicoes[], opcoes: { alvoPercentual?: number; amostraMinima?: number; fdisAlvo?: number[] } = {}): MetricaReducao {
  const alvo = opcoes.alvoPercentual ?? 30, minimo = opcoes.amostraMinima ?? 20, fdis = opcoes.fdisAlvo ?? [11, 21];
  const sel = (r: RegistroEdicoes[]) => r.filter((x) => x.fdis.some((f) => fdis.includes(f)));
  const b = sel(base), a = sel(atual);
  const media = (r: RegistroEdicoes[]) => r.reduce((s, x) => s + x.edicoes, 0) / r.length;
  const vazio = { amostraBase: b.length, amostraAtual: a.length, mediaBase: null, mediaAtual: null, reducaoPercentual: null, alvoPercentual: alvo, atingiuAlvo: null };
  if (b.length < minimo || a.length < minimo) return { medido: false, motivo: `Amostra insuficiente (base ${b.length}, atual ${a.length}; mínimo ${minimo} por lado): a meta de -${alvo}% não pode ser afirmada.`, ...vazio };
  const mb = media(b), ma = media(a);
  if (!(mb > 0)) return { medido: false, motivo: "A média de edições da base é zero: não há como calcular redução.", ...vazio, mediaBase: mb, mediaAtual: ma };
  const red = Math.round(((mb - ma) / mb) * 100 * 1e9) / 1e9; // arredondado em 9 casas: 29,9999999999 por erro de ponto flutuante não pode reprovar a meta
  return { medido: true, motivo: null, amostraBase: b.length, amostraAtual: a.length, mediaBase: mb, mediaAtual: ma, reducaoPercentual: red, alvoPercentual: alvo, atingiuAlvo: red >= alvo };
}
export type { CasoLinha };
