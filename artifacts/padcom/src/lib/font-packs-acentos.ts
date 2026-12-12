/** Marcas portuguesas desenhadas para complementar os alfabetos de referência. */
export type Marca = "\u0301" | "\u0300" | "\u0302" | "\u0303" | "\u0308" | "\u0327";

const MARCAS: Record<string, string> = {
  "\u0301": "AEIOUaeiou",
  "\u0300": "Aa",
  "\u0302": "AEIOaeio",
  "\u0303": "AOao",
  "\u0308": "Uu",
  "\u0327": "Cc",
};

export function decomporLetra(ch: string): { base: string; marca?: Marca } | null {
  const partes = Array.from(ch.normalize("NFD"));
  if (partes.length === 1 && /^[A-Za-z0-9]$/.test(partes[0])) return { base: partes[0] };
  if (partes.length !== 2 || !MARCAS[partes[1]]?.includes(partes[0])) return null;
  return { base: partes[0], marca: partes[1] as Marca };
}

/** O acento é uma peça nova, não um recorte supostamente original. */
export function desenharMarca(
  ctx: CanvasRenderingContext2D,
  marca: Marca,
  fonte: "pax" | "cursiva",
  centroX: number,
  topo: number,
  largura: number,
  altura: number,
) {
  ctx.save();
  ctx.translate(centroX, topo);
  const degradê = ctx.createLinearGradient(-largura / 2, 0, largura / 2, altura);
  degradê.addColorStop(0, "#fff0be");
  degradê.addColorStop(0.38, "#d8b26d");
  degradê.addColorStop(0.7, "#a4783e");
  degradê.addColorStop(1, "#5b381b");
  ctx.fillStyle = degradê;
  ctx.strokeStyle = "#684720";
  ctx.lineWidth = Math.max(0.5, altura * 0.035);
  ctx.lineJoin = "round";
  const w = largura / 2;
  const h = altura;
  ctx.beginPath();
  if (marca === "\u0301" || marca === "\u0300") {
    const direcao = marca === "\u0301" ? 1 : -1;
    ctx.moveTo(-direcao * w * 0.9, h * 0.88);
    ctx.lineTo(direcao * w * 0.25, h * 0.08);
    ctx.lineTo(direcao * w, h * 0.08);
    ctx.lineTo(-direcao * w * 0.35, h * 0.88);
    ctx.closePath();
  } else if (marca === "\u0302") {
    ctx.moveTo(-w, h * 0.88);
    ctx.lineTo(-w * 0.18, h * 0.12);
    ctx.lineTo(w * 0.2, h * 0.12);
    ctx.lineTo(w, h * 0.88);
    ctx.lineTo(w * 0.55, h * 0.88);
    ctx.lineTo(0, h * 0.42);
    ctx.lineTo(-w * 0.55, h * 0.88);
    ctx.closePath();
  } else if (marca === "\u0303") {
    ctx.moveTo(-w, h * 0.70);
    ctx.bezierCurveTo(-w * 0.75, 0, -w * 0.3, h * 0.17, 0, h * 0.38);
    ctx.bezierCurveTo(w * 0.45, h * 0.68, w * 0.58, h * 0.50, w, h * 0.17);
    ctx.lineTo(w, h * 0.50);
    ctx.bezierCurveTo(w * 0.65, h, w * 0.25, h * 0.82, 0, h * 0.66);
    ctx.bezierCurveTo(-w * 0.45, h * 0.34, -w * 0.65, h * 0.43, -w, h);
    ctx.closePath();
  } else if (marca === "\u0308") {
    ctx.ellipse(-w * 0.5, h * 0.52, w * 0.24, h * 0.24, fonte === "cursiva" ? -0.3 : 0, 0, Math.PI * 2);
    ctx.moveTo(w * 0.74, h * 0.52);
    ctx.ellipse(w * 0.5, h * 0.52, w * 0.24, h * 0.24, fonte === "cursiva" ? -0.3 : 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(-w * 0.12, 0);
    ctx.lineTo(w * 0.12, 0);
    ctx.lineTo(-w * 0.05, h * 0.32);
    ctx.bezierCurveTo(w * 0.8, h * 0.22, w * 0.75, h * 0.85, w * 0.15, h * 0.95);
    ctx.bezierCurveTo(-w * 0.3, h * 1.02, -w * 0.62, h * 0.82, -w * 0.68, h * 0.7);
    ctx.lineTo(-w * 0.4, h * 0.62);
    ctx.bezierCurveTo(w * 0.2, h * 0.94, w * 0.6, h * 0.55, -w * 0.32, h * 0.48);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
