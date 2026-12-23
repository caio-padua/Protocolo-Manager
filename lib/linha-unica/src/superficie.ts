import type { Superficie } from "./tipos";

/** Superfície SINTÉTICA de estudo: curva da arcada (queda quadrática em u) com ondulação suave em v. Não é anatomia de paciente. */
export const superficieSintetica: Superficie = {
  z: (u, v) => -0.0125 * u * u + 0.35 * Math.cos(v / 5),
  dominio: { uMin: -22, uMax: 22, vMin: -14, vMax: 16 },
};
export const TIPO_SUPERFICIE_SINTETICA = "sintetica-anderson";
/** Só a superfície sintética é recomputável fora do navegador. Superfície de malha real entra por adaptador próprio. */
export function superficiePorTipo(tipo: string): Superficie | null { return tipo === TIPO_SUPERFICIE_SINTETICA ? superficieSintetica : null; }
