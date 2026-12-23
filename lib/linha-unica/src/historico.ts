// Histórico imutável: desfazer, refazer e restaurar original (restaurar também é desfazível).
import { clonar } from "./caso";
import type { CasoLinha } from "./tipos";

export interface Historico { passado: CasoLinha[]; presente: CasoLinha; futuro: CasoLinha[]; original: CasoLinha }
export const LIMITE_HISTORICO = 200;

export const iniciarHistorico = (c: CasoLinha): Historico => ({ passado: [], presente: clonar(c), futuro: [], original: clonar(c) });
export function registrar(h: Historico, novo: CasoLinha): Historico {
  return { ...h, passado: [...h.passado, h.presente].slice(-LIMITE_HISTORICO), presente: novo, futuro: [] };
}
export function desfazer(h: Historico): Historico {
  const ant = h.passado[h.passado.length - 1];
  return ant ? { ...h, passado: h.passado.slice(0, -1), presente: ant, futuro: [h.presente, ...h.futuro] } : h;
}
export function refazer(h: Historico): Historico {
  const prox = h.futuro[0];
  return prox ? { ...h, passado: [...h.passado, h.presente].slice(-LIMITE_HISTORICO), presente: prox, futuro: h.futuro.slice(1) } : h;
}
/** Volta ao original como um passo NOVO: o estado anterior continua recuperável por `desfazer`. */
export const restaurarOriginal = (h: Historico): Historico => registrar(h, clonar(h.original));
/** Carrega uma versão gravada como novo ponto de partida do presente (o original da sessão permanece). */
export const carregarVersao = (h: Historico, c: CasoLinha): Historico => registrar(h, clonar(c));
