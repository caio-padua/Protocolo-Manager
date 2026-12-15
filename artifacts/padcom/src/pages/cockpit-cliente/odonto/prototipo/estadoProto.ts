// Estado puro dos três painéis do protótipo (Etapa 0). Sem React, sem three.
// Regras da ordem de trabalho: clicar no dente ADICIONA o objeto com o número FDI; arrastar a seleção para
// outro painel transfere a REFERÊNCIA (lista de números), nunca a geometria; câmera e visibilidade são
// estado local de cada painel; a câmera só é compartilhada se o painel pedir "sincronizar".
import { fdiValido } from "./arcadaSintetica";

export type VistaProto = "frontal" | "lateral" | "oclusal" | "livre";
export interface CameraProto { yaw: number; pitch: number; zoom: number }
export interface PainelProto {
  objetos: number[];
  selecionados: number[];
  camera: CameraProto;
  vista: VistaProto;
  gengivaOpacidade: number;
  camadas: { dentes: boolean; gengiva: boolean };
  sincronizar: boolean;
}
export type EstadoProto = { paineis: [PainelProto, PainelProto, PainelProto] };
export type IndicePainel = 0 | 1 | 2;

export const VISTAS: Readonly<Record<Exclude<VistaProto, "livre">, CameraProto>> = {
  frontal: { yaw: 0, pitch: 0, zoom: 1 },
  lateral: { yaw: 90, pitch: 0, zoom: 1 },
  oclusal: { yaw: 0, pitch: 89, zoom: 1 },
};
export const OPACIDADE_PADRAO = 0.35;

export const painelInicial = (): PainelProto => ({
  objetos: [], selecionados: [], camera: { ...VISTAS.frontal }, vista: "frontal",
  gengivaOpacidade: OPACIDADE_PADRAO, camadas: { dentes: true, gengiva: true }, sincronizar: false,
});
export const estadoInicial = (): EstadoProto => ({ paineis: [painelInicial(), painelInicial(), painelInicial()] });

export type Acao =
  | { tipo: "adicionar"; painel: IndicePainel; fdi: number; multi?: boolean }
  | { tipo: "clicar"; painel: IndicePainel; fdi: number; multi: boolean }
  | { tipo: "selecionarTodos"; painel: IndicePainel }
  | { tipo: "limparSelecao"; painel: IndicePainel }
  | { tipo: "remover"; painel: IndicePainel; fdis: number[] }
  | { tipo: "transferir"; origem: IndicePainel; destino: IndicePainel; fdis: number[]; modo: "mover" | "copiar" }
  | { tipo: "camera"; painel: IndicePainel; camera: CameraProto }
  | { tipo: "vista"; painel: IndicePainel; vista: Exclude<VistaProto, "livre"> }
  | { tipo: "gengivaOpacidade"; painel: IndicePainel; valor: number }
  | { tipo: "camada"; painel: IndicePainel; camada: "dentes" | "gengiva"; ligada: boolean }
  | { tipo: "sincronizar"; painel: IndicePainel; ligado: boolean };

const trocar = (e: EstadoProto, i: IndicePainel, f: (p: PainelProto) => PainelProto): EstadoProto => {
  const paineis = [...e.paineis] as EstadoProto["paineis"];
  paineis[i] = f(paineis[i]!);
  return { paineis };
};
const ordenar = (l: number[]) => [...l].sort((a, b) => a - b);
const unico = (l: number[]) => ordenar([...new Set(l)]);
const limitar = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Propaga uma câmera a todo painel que pediu sincronização (inclusive o de origem). */
function propagar(e: EstadoProto, origem: IndicePainel, camera: CameraProto, vista: VistaProto): EstadoProto {
  if (!e.paineis[origem].sincronizar) return trocar(e, origem, (p) => ({ ...p, camera, vista }));
  return { paineis: e.paineis.map((p) => (p.sincronizar ? { ...p, camera: { ...camera }, vista } : p)) as EstadoProto["paineis"] };
}

export function reduzir(e: EstadoProto, a: Acao): EstadoProto {
  switch (a.tipo) {
    case "adicionar":
      if (!fdiValido(a.fdi)) return e;
      return trocar(e, a.painel, (p) => ({ ...p, objetos: unico([...p.objetos, a.fdi]), selecionados: a.multi ? unico([...p.selecionados, a.fdi]) : [a.fdi] }));
    case "clicar":
      return trocar(e, a.painel, (p) => {
        if (!p.objetos.includes(a.fdi)) return p;
        const ja = p.selecionados.includes(a.fdi);
        const selecionados = a.multi ? (ja ? p.selecionados.filter((x) => x !== a.fdi) : ordenar([...p.selecionados, a.fdi])) : [a.fdi];
        return { ...p, selecionados };
      });
    case "selecionarTodos":
      return trocar(e, a.painel, (p) => ({ ...p, selecionados: [...p.objetos] }));
    case "limparSelecao":
      return trocar(e, a.painel, (p) => ({ ...p, selecionados: [] }));
    case "remover":
      return trocar(e, a.painel, (p) => ({
        ...p, objetos: p.objetos.filter((x) => !a.fdis.includes(x)), selecionados: p.selecionados.filter((x) => !a.fdis.includes(x)),
      }));
    case "transferir": {
      if (a.origem === a.destino) return e;
      const lista = a.fdis.filter((f) => e.paineis[a.origem].objetos.includes(f));
      if (lista.length === 0) return e;
      let r = trocar(e, a.destino, (p) => ({ ...p, objetos: unico([...p.objetos, ...lista]), selecionados: ordenar(lista) }));
      if (a.modo === "mover") {
        r = trocar(r, a.origem, (p) => ({ ...p, objetos: p.objetos.filter((x) => !lista.includes(x)), selecionados: p.selecionados.filter((x) => !lista.includes(x)) }));
      }
      return r;
    }
    case "camera":
      return propagar(e, a.painel, { yaw: a.camera.yaw, pitch: limitar(a.camera.pitch, -89, 89), zoom: limitar(a.camera.zoom, 0.3, 4) }, "livre");
    case "vista":
      return propagar(e, a.painel, { ...VISTAS[a.vista] }, a.vista);
    case "gengivaOpacidade":
      return trocar(e, a.painel, (p) => ({ ...p, gengivaOpacidade: limitar(a.valor, 0, 1) }));
    case "camada":
      return trocar(e, a.painel, (p) => ({ ...p, camadas: { ...p.camadas, [a.camada]: a.ligada } }));
    case "sincronizar":
      return trocar(e, a.painel, (p) => ({ ...p, sincronizar: a.ligado }));
  }
}
