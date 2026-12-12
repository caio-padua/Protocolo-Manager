export type AcabamentoMetalico =
  | "aco-suave"
  | "aco-realce"
  | "aco-polido"
  | "ouro-escovado"
  | "ouro-escovado-sem-realce"
  | "ouro-escovado-com-realce"
  | "ouro-polido";

export interface MascaraFonte3D {
  fonte: "pax" | "cursiva";
  mascara: HTMLCanvasElement;
  altura: number;
}

type Parada = [number, string];

interface Material {
  face: Parada[];
  lateral: [string, string];
  baseSombra: string;
  luzBisel: string;
  sombraBisel: string;
  opacidadeLuz: number;
  opacidadeSombra: number;
  escovado: number;
}

const MATERIAIS: Record<AcabamentoMetalico, Material> = {
  "ouro-escovado-sem-realce": {
    face: [[0, "#765329"], [0.22, "#9c713d"], [0.48, "#bd945c"], [0.72, "#c6a16a"], [1, "#946a35"]],
    lateral: ["#4b321a", "#765027"],
    baseSombra: "#342314",
    luzBisel: "#d1ad78",
    sombraBisel: "#52371b",
    opacidadeLuz: 0.08,
    opacidadeSombra: 0.28,
    escovado: 0.035,
  },
  "ouro-escovado": {
    face: [[0, "#68441d"], [0.2, "#a2773e"], [0.42, "#d5ad6f"], [0.62, "#b48649"], [0.82, "#e1c181"], [1, "#92672f"]],
    lateral: ["#493019", "#8a5d28"],
    baseSombra: "#342314",
    luzBisel: "#f2d49b",
    sombraBisel: "#4a3016",
    opacidadeLuz: 0.32,
    opacidadeSombra: 0.38,
    escovado: 0.07,
  },
  "ouro-escovado-com-realce": {
    face: [[0, "#604019"], [0.18, "#ad8147"], [0.4, "#e5c184"], [0.59, "#b18448"], [0.76, "#f3d99f"], [1, "#865b27"]],
    lateral: ["#442d17", "#95652c"],
    baseSombra: "#302113",
    luzBisel: "#fff2ca",
    sombraBisel: "#422b15",
    opacidadeLuz: 0.72,
    opacidadeSombra: 0.43,
    escovado: 0.045,
  },
  "ouro-polido": {
    face: [[0, "#684516"], [0.16, "#edcc82"], [0.3, "#fff1c2"], [0.46, "#a57536"], [0.55, "#fff8df"], [0.72, "#c0934d"], [0.86, "#f1d393"], [1, "#684516"]],
    lateral: ["#392512", "#b17b32"],
    baseSombra: "#281b10",
    luzBisel: "#fff6d9",
    sombraBisel: "#39230f",
    opacidadeLuz: 0.86,
    opacidadeSombra: 0.48,
    escovado: 0,
  },
  "aco-suave": {
    face: [[0, "#646b72"], [0.22, "#b6bdc4"], [0.52, "#8e969e"], [0.78, "#b7bdc3"], [1, "#6e757c"]],
    lateral: ["#31373c", "#727a82"],
    baseSombra: "#20252a",
    luzBisel: "#dce1e6",
    sombraBisel: "#343b42",
    opacidadeLuz: 0.18,
    opacidadeSombra: 0.34,
    escovado: 0.055,
  },
  "aco-realce": {
    face: [[0, "#525a62"], [0.2, "#d5d9dd"], [0.42, "#8c949c"], [0.62, "#cbd1d6"], [0.82, "#f1f3f5"], [1, "#626a72"]],
    lateral: ["#262c32", "#89929b"],
    baseSombra: "#1c2126",
    luzBisel: "#ffffff",
    sombraBisel: "#252b31",
    opacidadeLuz: 0.64,
    opacidadeSombra: 0.42,
    escovado: 0.045,
  },
  "aco-polido": {
    face: [[0, "#414950"], [0.16, "#f4f6f8"], [0.3, "#b5bdc5"], [0.46, "#424a52"], [0.56, "#ffffff"], [0.72, "#8f99a2"], [0.88, "#e6eaed"], [1, "#505860"]],
    lateral: ["#1d2328", "#adb7c0"],
    baseSombra: "#171c20",
    luzBisel: "#ffffff",
    sombraBisel: "#1d2328",
    opacidadeLuz: 0.88,
    opacidadeSombra: 0.48,
    escovado: 0,
  },
};

function novoCanvas(largura: number, altura: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  return canvas;
}

function uniaoMascaras(mascaras: MascaraFonte3D[], largura: number, altura: number): HTMLCanvasElement {
  const uniao = novoCanvas(largura, altura);
  const ctx = uniao.getContext("2d")!;
  for (const item of mascaras) ctx.drawImage(item.mascara, 0, 0);
  return uniao;
}

function preencherMascara(
  destino: CanvasRenderingContext2D,
  mascara: HTMLCanvasElement,
  deslocamentoY: number,
  cor: string,
  opacidade = 1,
): void {
  const camada = novoCanvas(mascara.width, mascara.height);
  const ctx = camada.getContext("2d")!;
  ctx.drawImage(mascara, 0, deslocamentoY);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = cor;
  ctx.fillRect(0, 0, camada.width, camada.height);
  ctx.globalCompositeOperation = "source-over";
  destino.save();
  destino.globalAlpha = opacidade;
  destino.drawImage(camada, 0, 0);
  destino.restore();
}

function desenharBisel(
  destino: CanvasRenderingContext2D,
  mascara: HTMLCanvasElement,
  deslocamentoX: number,
  deslocamentoY: number,
  cor: string,
  opacidade: number,
): void {
  if (opacidade <= 0) return;
  const filete = novoCanvas(mascara.width, mascara.height);
  const ctx = filete.getContext("2d")!;
  ctx.drawImage(mascara, 0, 0);
  ctx.globalCompositeOperation = "destination-out";
  ctx.drawImage(mascara, deslocamentoX, deslocamentoY);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = cor;
  ctx.fillRect(0, 0, filete.width, filete.height);
  ctx.globalCompositeOperation = "source-over";
  destino.save();
  destino.globalAlpha = opacidade;
  destino.drawImage(filete, 0, 0);
  destino.restore();
}

function aplicarTexturaEscovada(
  superficie: HTMLCanvasElement,
  mascaraFace: HTMLCanvasElement,
  alturaReferencia: number,
  intensidade: number,
): void {
  if (intensidade <= 0) return;
  const textura = novoCanvas(superficie.width, superficie.height);
  const ctx = textura.getContext("2d")!;
  const passo = Math.max(3, Math.round(alturaReferencia * 0.035));
  for (let y = 0, linha = 0; y < textura.height; y += passo, linha++) {
    const clara = linha % 2 === 0;
    ctx.fillStyle = clara
      ? `rgba(255, 247, 220, ${intensidade})`
      : `rgba(20, 16, 12, ${intensidade * 0.65})`;
    ctx.fillRect(0, y, textura.width, 1);
  }
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(mascaraFace, 0, 0);
  const superficieCtx = superficie.getContext("2d")!;
  superficieCtx.drawImage(textura, 0, 0);
}

/**
 * Aplica material à máscara raster única. A cobertura alfa é criada sem consultar
 * o acabamento; ouro e aço, portanto, não podem alterar forma nem relevo.
 */
export function renderizarMaterialMetalico(
  mascaras: MascaraFonte3D[],
  acabamento: AcabamentoMetalico,
  alturaReferencia: number,
): HTMLCanvasElement {
  if (!mascaras.length) return novoCanvas(1, 1);
  const largura = mascaras[0].mascara.width;
  const altura = mascaras[0].mascara.height;
  const material = MATERIAIS[acabamento];
  const mascaraFace = uniaoMascaras(mascaras, largura, altura);

  const cobertura = novoCanvas(largura, altura);
  const coberturaCtx = cobertura.getContext("2d")!;
  for (const item of mascaras) {
    const profundidade = Math.max(1, Math.round(item.altura * 0.05));
    for (let passo = profundidade; passo >= 1; passo--) {
      coberturaCtx.drawImage(item.mascara, 0, passo);
    }
    coberturaCtx.save();
    coberturaCtx.shadowColor = "rgba(255,255,255,0.34)";
    coberturaCtx.shadowBlur = item.altura * 0.045;
    coberturaCtx.shadowOffsetY = item.altura * 0.025;
    coberturaCtx.drawImage(item.mascara, 0, 0);
    coberturaCtx.restore();
    coberturaCtx.drawImage(item.mascara, 0, 0);
  }

  // Esta camada fica opaca até o recorte alfa final, para preservar a mesma
  // cobertura inclusive nos pixels de sombra e de realce.
  const superficie = novoCanvas(largura, altura);
  const superficieCtx = superficie.getContext("2d")!;
  superficieCtx.fillStyle = material.baseSombra;
  superficieCtx.fillRect(0, 0, largura, altura);

  for (const item of mascaras) {
    const profundidade = Math.max(1, Math.round(item.altura * 0.05));
    for (let passo = profundidade; passo >= 1; passo--) {
      const proporcao = 1 - passo / (profundidade + 1);
      const corLateral = proporcao > 0.5 ? material.lateral[1] : material.lateral[0];
      preencherMascara(superficieCtx, item.mascara, passo, corLateral);
    }

    const face = novoCanvas(largura, altura);
    const faceCtx = face.getContext("2d")!;
    const gradiente = faceCtx.createLinearGradient(0, 0, 0, alturaReferencia);
    for (const [posicao, cor] of material.face) gradiente.addColorStop(posicao, cor);
    faceCtx.fillStyle = gradiente;
    faceCtx.fillRect(0, 0, largura, altura);
    faceCtx.globalCompositeOperation = "destination-in";
    faceCtx.drawImage(item.mascara, 0, 0);
    superficieCtx.drawImage(face, 0, 0);

    const proporcaoBisel = item.fonte === "cursiva" ? 0.01 : 0.015;
    const suavidadeCursiva = item.fonte === "cursiva" ? 0.72 : 1;
    const larguraBisel = Math.max(1, Math.round(item.altura * proporcaoBisel));
    desenharBisel(
      superficieCtx,
      item.mascara,
      -larguraBisel,
      -larguraBisel,
      material.luzBisel,
      material.opacidadeLuz * suavidadeCursiva,
    );
    desenharBisel(
      superficieCtx,
      item.mascara,
      larguraBisel,
      larguraBisel,
      material.sombraBisel,
      material.opacidadeSombra,
    );
  }

  aplicarTexturaEscovada(superficie, mascaraFace, alturaReferencia, material.escovado);
  superficieCtx.globalCompositeOperation = "destination-in";
  superficieCtx.drawImage(cobertura, 0, 0);
  superficieCtx.globalCompositeOperation = "source-over";
  return superficie;
}
