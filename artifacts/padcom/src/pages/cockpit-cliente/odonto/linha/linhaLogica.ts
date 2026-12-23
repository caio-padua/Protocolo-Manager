// Lógica PURA da tela da Linha Única (sem React, sem DOM): conversão de ponteiro em milímetros, sessão de arrasto e resumo de validação.
// O motor é o pacote @workspace/linha-unica; esta camada só traduz gesto em operação e nunca decide geometria.
import {
  arrastarPapila, arrastarPonto, impressao, superficieSintetica, trechosDoDente,
  type CasoLinha, type Dente, type ResultadoOperacao, type Superficie, type Validacao,
} from "@workspace/linha-unica";

export const SUPERFICIE: Superficie = superficieSintetica;
/** Janela visível, em mm: u ao longo da arcada, v vertical (incisal para cima). */
export const VISTA = { uMin: -17.5, uMax: 17.5, vMin: -3.5, vMax: 12 } as const;
export const VB = { x: VISTA.uMin, y: -VISTA.vMax, w: VISTA.uMax - VISTA.uMin, h: VISTA.vMax - VISTA.vMin };
export const COR_OBSERVADO = "#0f766e";
export const COR_INFERIDO = "#d97706";
export const SIGMA_ARRASTO = 1.5;

export interface Retangulo { left: number; top: number; width: number; height: number }
/** Ponteiro (pixels da tela) -> milímetros do caso, respeitando o encaixe "meet" do SVG (centralizado, sem distorcer). */
export function clienteParaMm(r: Retangulo, clientX: number, clientY: number): { u: number; v: number } {
  const escala = Math.min(r.width / VB.w, r.height / VB.h);
  const offX = (r.width - VB.w * escala) / 2, offY = (r.height - VB.h * escala) / 2;
  const x = VB.x + (clientX - r.left - offX) / escala, y = VB.y + (clientY - r.top - offY) / escala;
  return { u: x, v: -y };
}

export type Arrasto =
  | { tipo: "ponto"; fdi: number; indice: number }
  | { tipo: "papila"; papilaId: string; fdi: number };

/** Resultado de UM passo do arrasto, SEMPRE calculado a partir do caso do início do arrasto (nada se acumula entre passos). */
export function passoArrasto(base: CasoLinha, a: Arrasto, alvo: { u: number; v: number }): ResultadoOperacao {
  return a.tipo === "ponto" ? arrastarPonto(base, SUPERFICIE, a.fdi, a.indice, alvo, SIGMA_ARRASTO) : arrastarPapila(base, SUPERFICIE, a.papilaId, alvo, a.fdi);
}
export const mudou = (a: CasoLinha, b: CasoLinha): boolean => impressao(a) !== impressao(b);

export interface SegmentoDesenho { tipo: "observado" | "inferido"; pontos: string }
export const pontosSvg = (pts: ReadonlyArray<{ u: number; v: number }>): string => pts.map((p) => `${p.u.toFixed(3)},${(-p.v).toFixed(3)}`).join(" ");
/** Término dividido em trechos observado/inferido (âmbar), cada um como lista de pontos do SVG. */
export function segmentosDoTermino(d: Dente, caso: CasoLinha): SegmentoDesenho[] {
  return trechosDoDente(d, d.termino, caso.parametros).map((t) => ({ tipo: t.tipo, pontos: pontosSvg(d.termino.slice(t.de, t.ate + 1)) }));
}
export function contornoCoroa(d: Dente): string {
  const t = d.termino, a = t[0]!, z = t[t.length - 1]!;
  return pontosSvg([a, { u: d.uQuinaInicioIncisal, v: d.vIncisal }, { u: d.uQuinaFimIncisal, v: d.vIncisal }, z]);
}
export function areaGengiva(d: Dente): string {
  const o = d.observado, fundo = VISTA.vMin;
  return pontosSvg([...o, { u: o[o.length - 1]!.u, v: fundo }, { u: o[0]!.u, v: fundo }]);
}
/** Perfil de profundidade (z) ao longo do término, para a visão em corte. Retorna pontos (u, -z) em escala própria. */
export function perfilCorte(d: Dente): { observado: string; termino: string; zMin: number; zMax: number } {
  const zs = [...d.observado.map((p) => p.z), ...d.termino.map((p) => p.z)];
  const zMin = Math.min(...zs), zMax = Math.max(...zs);
  const lin = (pts: ReadonlyArray<{ u: number; z: number }>) => pts.map((p) => `${p.u.toFixed(3)},${(-p.z).toFixed(3)}`).join(" ");
  return { observado: lin(d.observado), termino: lin(d.termino), zMin, zMax };
}

export const mmBR = (n: number, casas = 2): string => n.toFixed(casas).replace(".", ",");
export interface ResumoValidacao { situacao: string; falhas: string[]; avisos: string[]; naoMedido: string[]; liberado: boolean }
export function resumirValidacao(v: Validacao): ResumoValidacao {
  return {
    situacao: v.ok ? "Sem falha mecânica" : "Com falha mecânica",
    falhas: v.falhas.map((f) => f.detalhe), avisos: v.avisos.map((f) => f.detalhe), naoMedido: v.naoMedido,
    liberado: v.liberadoParaFabricacao,
  };
}
