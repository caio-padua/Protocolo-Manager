import { aplicarRelevoNovo } from "./font-packs-relevo-novo";
import { eSimboloPax } from "./font-packs-simbolos";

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
  if (partes.length === 1 && (/^[A-Za-z0-9]$/.test(partes[0]) || eSimboloPax(partes[0]))) return { base: partes[0] };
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
  inclina = 0.68,
  espessuraH = 0,
  chanfroLetra = false,
) {
  const peca = document.createElement("canvas");
  const larguraPeca = Math.max(2, Math.ceil(largura + 8));
  const alturaPeca = Math.max(2, Math.ceil(altura + 8));
  const fator = 2;
  peca.width = larguraPeca * fator;
  peca.height = alturaPeca * fator;
  const destino = ctx;
  ctx = peca.getContext("2d")!;
  ctx.scale(fator, fator);
  ctx.translate(larguraPeca / 2, 4);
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
  if (fonte === "pax" && (marca === "\u0301" || marca === "\u0300")) {
    // Tronco de pirâmide (pirâmide maia, sem quina): base larga embaixo, mesa menor em cima.
    // As quatro faces têm a MESMA espessura em todo o contorno, inclusive junto ao topo.
    ctx.scale(marca === "\u0301" ? 1 : -1, 1);
    // Paralelogramo que mantém a angulação da perna do A (inclina = deslocamento horizontal / vertical).
    const L = inclina * h * 0.92, T = espessuraH;
    const ext: number[][] = [[-L / 2 - T / 2, 0.96 * h], [L / 2 - T / 2, 0.04 * h], [L / 2 + T / 2, 0.04 * h], [-L / 2 + T / 2, 0.96 * h]];
    const t = chanfroLetra ? Math.min(h * 0.16, T * 0.24) : Math.min(h * 0.07, T * 0.1); // friso fino, como o das letras
    const inset = (pts: number[][], d: number) => {
      const n = pts.length;
      const lin = pts.map((p, k) => {
        const q = pts[(k + 1) % n];
        const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy);
        const nx = -dy / len, ny = dx / len; // normal para dentro (polígono horário em tela)
        return { px: p[0] + nx * d, py: p[1] + ny * d, dx, dy };
      });
      return lin.map((_, k) => {
        const A = lin[(k + n - 1) % n], B = lin[k];
        const den = A.dx * B.dy - A.dy * B.dx;
        const u = ((B.px - A.px) * B.dy - (B.py - A.py) * B.dx) / den;
        return [A.px + A.dx * u, A.py + A.dy * u];
      });
    };
    const int = inset(ext, t);
    const face = (cor: string, ...v: number[][]) => {
      ctx.fillStyle = cor; ctx.beginPath(); ctx.moveTo(v[0][0], v[0][1]);
      for (const x of v.slice(1)) ctx.lineTo(x[0], x[1]);
      ctx.closePath(); ctx.fill();
    };
    // ext: 0 base-esq, 1 topo-esq, 2 topo-dir, 3 base-dir
    face("#f0d49a", ext[0], ext[1], int[1], int[0]); // face esquerda (clara)
    face("#fff0c4", ext[1], ext[2], int[2], int[1]); // face superior (mais clara)
    face("#4d3216", ext[2], ext[3], int[3], int[2]); // face direita (escura)
    face("#6a4722", ext[3], ext[0], int[0], int[3]); // face inferior (média)
    const centro = ctx.createLinearGradient(0, int[1][1], 0, int[0][1]);
    centro.addColorStop(0, "#d7b172"); centro.addColorStop(0.5, "#b98d50"); centro.addColorStop(1, "#946a36");
    face(centro as unknown as string, int[0], int[1], int[2], int[3]);
    // Aço/ouro escovado: fios finos na diagonal, só dentro do miolo, como nas letras.
    ctx.save();
    ctx.beginPath(); ctx.moveTo(int[0][0], int[0][1]);
    for (const q of int.slice(1)) ctx.lineTo(q[0], q[1]);
    ctx.closePath(); ctx.clip();
    ctx.lineWidth = 0.6;
    for (let k = -T - h; k < T + h; k += 2.2) {
      ctx.strokeStyle = (Math.round(k) % 2 ? "rgba(255,236,190,0.10)" : "rgba(70,45,15,0.10)");
      ctx.beginPath(); ctx.moveTo(k, h); ctx.lineTo(k + L * 0.5, 0); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(70,45,15,0.65)"; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(ext[0][0], ext[0][1]);
    for (const q of ext.slice(1)) ctx.lineTo(q[0], q[1]);
    ctx.closePath(); ctx.stroke();
    destino.drawImage(peca, centroX - larguraPeca / 2, topo - 4, larguraPeca, alturaPeca);
    return;
  }
  ctx.beginPath();
  if (marca === "\u0301" || marca === "\u0300") {
    const direcao = marca === "\u0301" ? 1 : -1;
    ctx.moveTo(-direcao * w * 0.9, h * 0.88);
    if (fonte === "cursiva") {
      // Traço RETO e afilado (ponta fina embaixo, mais grosso em cima); nada de curva ovalada.
      ctx.lineTo(direcao * w * 0.30, h * 0.04);
      ctx.lineTo(direcao * w, h * 0.16);
      ctx.lineTo(-direcao * w * 0.55, h * 0.88);
    } else {
      ctx.lineTo(direcao * w * 0.25, h * 0.08);
      ctx.lineTo(direcao * w, h * 0.08);
      ctx.lineTo(-direcao * w * 0.35, h * 0.88);
    }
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
  aplicarRelevoNovo(peca, fonte, Math.max(1, altura * fator * (fonte === "pax" ? 0.22 : 0.15)));
  destino.drawImage(peca, centroX - larguraPeca / 2, topo - 4, larguraPeca, alturaPeca);
}
