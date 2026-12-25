// PAX PINTURA DA ARCADA — passo 3: da imagem pintada de volta aos triângulos do STL REAL.
// classificarPixel/somarVotos/votosParaTecido PORTAM, para o servidor, a lógica de tissue-projection.ts do Lovable (espelho DRESTEVES; cópia literal em padcom/src/motor-dresteves/lib).
// Diferença deliberada: o Lovable nomeia o dente (FDI) pelo separador automático; aqui o separador automático juntou os seis dentes anteriores, então a pintura decide SÓ o TECIDO
// (gengiva x esmalte x cervical) e o dente (11 ou 21) continua vindo dos cortes em x já gravados (separarDentes). Nada do corte manual é apagado.
import { PNG } from "pngjs";

export const TECIDO = { nenhum: 0, gengiva: 1, esmalte: 2, cervical: 3 } as const;
export type Tecido = (typeof TECIDO)[keyof typeof TECIDO];

function hsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min; let h = 0;
  if (d > 0) { if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; }
  h *= 60; if (h < 0) h += 360; return [h, max === 0 ? 0 : d / max, max / 255];
}
export const saturacaoDoTom = (hex: string): number => { const v = Number.parseInt(hex.slice(1), 16); return hsv((v >> 16) & 255, (v >> 8) & 255, v & 255)[1]; };
export function classificarPixel(r: number, g: number, b: number, satEsmalte: number): Tecido {
  const [h, s, v] = hsv(r, g, b);
  if (v < 0.28 || b > r) return TECIDO.nenhum;
  if ((h >= 330 || h <= 16) && s >= 0.25) return TECIDO.gengiva;
  if (v >= 0.55 && s < satEsmalte + 0.09) return TECIDO.esmalte;
  if (h > 16 && h <= 50 && s >= satEsmalte + 0.12 && s < 0.5 && v >= 0.6) return TECIDO.cervical;
  return TECIDO.nenhum;
}
/** Soma os votos de UMA vista: ids = triângulo+1 por pixel (0 = fundo); a imagem pintada é reamostrada (vizinho mais próximo) se tiver tamanho diferente do buffer de identidade. */
export function somarVotos(votos: Uint16Array, ids: Int32Array, largura: number, altura: number, pintadaPng: Buffer, satEsmalte: number): { larguraIA: number; alturaIA: number; reamostrada: boolean; pixelsClassificados: number } {
  const img = PNG.sync.read(pintadaPng), re = img.width !== largura || img.height !== altura; let usados = 0;
  for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) {
    const id = ids[y * largura + x]!; if (id === 0) continue;
    const sx = re ? Math.min(img.width - 1, Math.floor(((x + 0.5) / largura) * img.width)) : x, sy = re ? Math.min(img.height - 1, Math.floor(((y + 0.5) / altura) * img.height)) : y, o = (sy * img.width + sx) * 4;
    const t = classificarPixel(img.data[o]!, img.data[o + 1]!, img.data[o + 2]!, satEsmalte); if (t === TECIDO.nenhum) continue;
    const slot = (id - 1) * 3 + t - 1; if (slot < votos.length && votos[slot]! < 65535) { votos[slot]!++; usados++; }
  }
  return { larguraIA: img.width, alturaIA: img.height, reamostrada: re, pixelsClassificados: usados };
}
export const FAIXA_MAIORIA = 0.6;
export interface TecidoPorTriangulo { tecido: Uint8Array; gengiva: number; esmalte: number; cervical: number; semVoto: number; semMaioria: number }
/** tecido por triângulo: 0 sem voto/sem maioria, 1 gengiva, 2 esmalte, 3 cervical exposto (só onde domina claramente o esmalte). */
export function votosParaTecido(votos: Uint16Array, n: number): TecidoPorTriangulo {
  const tecido = new Uint8Array(n); let g = 0, e = 0, c = 0, sv = 0, sm = 0;
  for (let f = 0; f < n; f++) {
    const vg = votos[f * 3]!, ve = votos[f * 3 + 1]!, vc = votos[f * 3 + 2]!, total = vg + ve + vc;
    if (total === 0) { sv++; continue; }
    if (vg / total >= FAIXA_MAIORIA) { tecido[f] = TECIDO.gengiva; g++; continue; }
    if ((ve + vc) / total < FAIXA_MAIORIA) { sm++; continue; }
    if (vc >= 3 && vc / (ve + vc) >= 0.75) { tecido[f] = TECIDO.cervical; c++; } else { tecido[f] = TECIDO.esmalte; e++; }
  }
  return { tecido, gengiva: g, esmalte: e, cervical: c, semVoto: sv, semMaioria: sm };
}
