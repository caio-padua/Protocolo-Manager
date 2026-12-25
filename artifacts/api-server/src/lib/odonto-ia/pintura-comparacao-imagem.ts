// PAX PINTURA DA ARCADA — imagem de comparação (pintura x corte manual) numa vista, desenhada pelo servidor a partir do STL real e do tecido gravado.
// Cores: branco = os dois métodos incluem o triângulo; azul = só o corte manual; vermelho = só a pintura; verde-acinzentado = esmalte pintado fora de 11/21; rosa = gengiva pintada; cinza escuro = sem voto.
import { PNG } from "pngjs";
import type { MalhaLida } from "../odonto/segmentacao-arcada";
import { separarDentes } from "./lente-real";
import { separarDentesPintados } from "./pintura-separacao";
import { renderizarVista, VISTAS_PINTURA } from "./pintura-render";

export const LEGENDA_COMPARACAO = [
  { cor: "#FAFAFA", texto: "Nos dois métodos (corte manual e pintura)" },
  { cor: "#3C78FF", texto: "Só no corte manual" },
  { cor: "#FF3C3C", texto: "Só na pintura" },
  { cor: "#96AA96", texto: "Esmalte pintado fora do 11 e do 21" },
  { cor: "#C87882", texto: "Gengiva pintada" },
  { cor: "#454545", texto: "Sem voto da pintura" },
] as const;
const chave = (t: number[][]) => t.map((q) => q.map((x) => Math.round(x * 1000)).join(",")).join("|");
export function renderizarComparacao(mal: MalhaLida, tecido: Uint8Array, vistaId: string): Buffer {
  const vista = VISTAS_PINTURA.find((v) => v.id === vistaId); if (!vista) throw new Error(`vista desconhecida: ${vistaId}`);
  const man = separarDentes(mal), pin = separarDentesPintados(mal, tecido).regioes, sm = new Set<string>(), sp = new Set<string>();
  for (const d of [11, 21] as const) { man[d].tris.forEach((t) => sm.add(chave(t))); pin[d].tris.forEach((t) => sp.add(chave(t))); }
  const rd = renderizarVista(mal, vista, null), foto = PNG.sync.read(rd.fotoPng), img = new PNG({ width: rd.largura, height: rd.altura }), p = mal.pos;
  for (let q = 0; q < rd.largura * rd.altura; q++) {
    const t = rd.ids[q]!, o = q * 4; let c: number[] = [10, 22, 52];
    if (t) {
      const k = (t - 1) * 9, key = chave([[p[k]!, p[k + 1]!, p[k + 2]!], [p[k + 3]!, p[k + 4]!, p[k + 5]!], [p[k + 6]!, p[k + 7]!, p[k + 8]!]]), a = sm.has(key), b = sp.has(key), tc = tecido[t - 1]!, sombra = foto.data[o]! / 255;
      c = a && b ? [250, 250, 250] : a ? [60, 120, 255] : b ? [255, 60, 60] : tc === 1 ? [200, 120, 130] : tc === 2 || tc === 3 ? [150, 170, 150] : [69, 69, 69];
      c = c.map((x) => Math.round(x * (0.6 + 0.4 * sombra)));
    }
    img.data[o] = c[0]!; img.data[o + 1] = c[1]!; img.data[o + 2] = c[2]!; img.data[o + 3] = 255;
  }
  return PNG.sync.write(img);
}
