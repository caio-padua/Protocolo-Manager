/**
 * Acabamentos do Font Packs.
 *
 * A imagem de entrada já contém o relevo fotografado na referência. Alterar
 * somente a cor de cada pixel preserva faces, contornos, espaçamento e alfa;
 * não se deve desenhar outra extrusão, chanfro, sombra ou textura sobre ela.
 */
export type AcabamentoMetalico =
  | "aco-suave"
  | "aco-realce"
  | "aco-polido"
  | "ouro-escovado"
  | "ouro-escovado-sem-realce"
  | "ouro-escovado-com-realce"
  | "ouro-polido";

type Cor = readonly [number, number, number];
type Parada = readonly [number, Cor];

interface Material {
  tons: readonly Parada[];
  contraste: number;
}

// As cores são monotônicas em luminosidade: nenhum detalhe espacial é criado.
const MATERIAIS: Record<AcabamentoMetalico, Material> = {
  "ouro-escovado-sem-realce": {
    tons: [[0, [37, 24, 13]], [0.36, [112, 77, 38]], [0.70, [186, 145, 87]], [1, [228, 202, 155]]],
    contraste: 0.86,
  },
  "ouro-escovado": {
    tons: [[0, [31, 19, 9]], [0.36, [118, 76, 32]], [0.70, [198, 151, 83]], [1, [246, 220, 169]]],
    contraste: 1,
  },
  "ouro-escovado-com-realce": {
    tons: [[0, [25, 15, 7]], [0.36, [126, 79, 31]], [0.70, [211, 162, 88]], [1, [255, 235, 191]]],
    contraste: 1.10,
  },
  "ouro-polido": {
    tons: [[0, [21, 13, 6]], [0.36, [118, 70, 25]], [0.70, [211, 158, 76]], [1, [255, 247, 218]]],
    contraste: 1.22,
  },
  "aco-suave": {
    tons: [[0, [25, 27, 29]], [0.36, [92, 97, 101]], [0.70, [166, 172, 176]], [1, [224, 227, 230]]],
    contraste: 0.86,
  },
  "aco-realce": {
    tons: [[0, [18, 20, 22]], [0.36, [85, 91, 97]], [0.70, [175, 182, 188]], [1, [245, 247, 249]]],
    contraste: 1.08,
  },
  "aco-polido": {
    tons: [[0, [12, 14, 16]], [0.36, [72, 78, 84]], [0.70, [181, 189, 196]], [1, [255, 255, 255]]],
    contraste: 1.22,
  },
};

function corDoTom(tons: readonly Parada[], intensidade: number): Cor {
  for (let i = 1; i < tons.length; i++) {
    const [fim, corFim] = tons[i];
    if (intensidade <= fim) {
      const [inicio, corInicio] = tons[i - 1];
      const proporcao = (intensidade - inicio) / (fim - inicio);
      return [
        corInicio[0] + (corFim[0] - corInicio[0]) * proporcao,
        corInicio[1] + (corFim[1] - corInicio[1]) * proporcao,
        corInicio[2] + (corFim[2] - corInicio[2]) * proporcao,
      ];
    }
  }
  return tons[tons.length - 1][1];
}

export function renderizarMaterialMetalico(
  original: HTMLCanvasElement,
  acabamento: AcabamentoMetalico,
): HTMLCanvasElement {
  const saida = document.createElement("canvas");
  saida.width = original.width;
  saida.height = original.height;
  const ctx = saida.getContext("2d")!;
  ctx.drawImage(original, 0, 0);

  const imagem = ctx.getImageData(0, 0, saida.width, saida.height);
  const material = MATERIAIS[acabamento];
  for (let i = 0; i < imagem.data.length; i += 4) {
    if (imagem.data[i + 3] === 0) continue;
    const intensidade = (
      0.2126 * imagem.data[i] +
      0.7152 * imagem.data[i + 1] +
      0.0722 * imagem.data[i + 2]
    ) / 255;
    const ajustada = Math.max(0, Math.min(1, (intensidade - 0.5) * material.contraste + 0.5));
    const [r, g, b] = corDoTom(material.tons, ajustada);
    imagem.data[i] = r;
    imagem.data[i + 1] = g;
    imagem.data[i + 2] = b;
    // O canal alfa é copiado sem alteração.
  }
  ctx.putImageData(imagem, 0, 0);
  return saida;
}
