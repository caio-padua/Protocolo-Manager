import { aplicarRelevoNovo } from "./font-packs-relevo-novo";
import type { FontePack } from "./font-packs-render";

/** Símbolos construídos para as duas famílias; não são recortes da referência. */
export const SIMBOLOS_PAX = `!?#@.,:;'\"“”‘’()[]{}\\/−–—-_=+*%$&<>|~^\`®©€£°ºª§…`;
const suporte = new Set(Array.from(SIMBOLOS_PAX));
export function eSimboloPax(ch: string): boolean { return suporte.has(ch); }

type Contexto = CanvasRenderingContext2D;
function desenharForma(ctx: Contexto, ch: string, cursiva: boolean, larguraRelativa: number): void {
  ctx.strokeStyle = "#e4c58d";
  ctx.fillStyle = "#e4c58d";
  ctx.lineWidth = (cursiva ? 8 : 11) * (larguraRelativa < 0.4 ? 1.8 : 1);
  ctx.lineCap = cursiva ? "round" : "butt";
  ctx.lineJoin = cursiva ? "round" : "bevel";
  const traco = (...pontos: number[]) => {
    ctx.beginPath();
    ctx.moveTo(pontos[0], pontos[1]);
    for (let i = 2; i < pontos.length; i += 2) ctx.lineTo(pontos[i], pontos[i + 1]);
    ctx.stroke();
  };
  const ponto = (x: number, y: number, r = 8) => {
    ctx.beginPath();
    const raioX = Math.min(40, r / larguraRelativa);
    if (cursiva) ctx.ellipse(x, y, raioX, r * 0.8, -0.15, 0, 2 * Math.PI);
    else ctx.rect(x - raioX, y - r, 2 * raioX, 2 * r);
    ctx.fill();
  };
  const oval = (x: number, y: number, rx: number, ry: number) => {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); ctx.stroke();
  };
  const curva = (x: number, y: number, instrucoes: (c: Contexto) => void) => {
    ctx.beginPath(); ctx.moveTo(x, y); instrucoes(ctx); ctx.stroke();
  };
  switch (ch) {
    case ".": ponto(50, 92); break;
    case "…": ponto(14, 92, 6); ponto(50, 92, 6); ponto(86, 92, 6); break;
    case ",": ponto(50, 90); traco(53, 92, 38, 112); break;
    case ":": ponto(50, 45); ponto(50, 92); break;
    case ";": ponto(50, 45); ponto(50, 90); traco(53, 92, 38, 112); break;
    case "!":
      if (cursiva) {
        ctx.beginPath(); ctx.moveTo(42, 8);
        ctx.bezierCurveTo(61, 1, 67, 8, 58, 31);
        ctx.bezierCurveTo(54, 45, 51, 58, 48, 72);
        ctx.bezierCurveTo(43, 56, 43, 36, 42, 8); ctx.closePath(); ctx.fill();
      } else traco(50, 4, 50, 70);
      ponto(50, 92); break;
    case "?":
      if (cursiva) {
        ctx.lineWidth = 10;
        curva(15, 23, c => { c.bezierCurveTo(20, -2, 85, -2, 82, 25); c.bezierCurveTo(80, 40, 61, 43, 52, 49); });
        ctx.lineWidth = 5;
        curva(52, 49, c => c.bezierCurveTo(45, 54, 45, 62, 50, 68));
      } else curva(18, 23, c => { c.bezierCurveTo(20, -2, 80, -2, 82, 25); c.bezierCurveTo(83, 43, 50, 47, 50, 68); });
      ponto(50, 92); break;
    case "#":
      if (cursiva) {
        curva(35, 2, c => c.bezierCurveTo(32, 28, 26, 69, 24, 99));
        curva(75, 2, c => c.bezierCurveTo(72, 28, 66, 69, 64, 99));
        curva(5, 34, c => c.bezierCurveTo(33, 30, 68, 38, 95, 34));
        curva(2, 68, c => c.bezierCurveTo(32, 64, 66, 72, 92, 68));
      } else { traco(35, 2, 24, 99); traco(75, 2, 64, 99); traco(5, 34, 95, 34); traco(2, 68, 92, 68); }
      break;
    case "@":
      curva(75, 76, c => { c.bezierCurveTo(50, 104, 8, 91, 8, 51); c.bezierCurveTo(8, -7, 95, -10, 95, 42); c.bezierCurveTo(95, 75, 75, 77, 73, 56); });
      oval(51, 50, 20, 23); traco(73, 28, 73, 57); break;
    case "'": case "‘": case "’": case "`": traco(54, 5, 41, 29); break;
    case "\"": case "“": case "”": traco(35, 5, 25, 29); traco(75, 5, 65, 29); break;
    case "(": curva(75, 3, c => c.bezierCurveTo(20, 22, 20, 80, 75, 105)); break;
    case ")": curva(25, 3, c => c.bezierCurveTo(80, 22, 80, 80, 25, 105)); break;
    case "[": traco(78, 3, 25, 3, 25, 105, 78, 105); break;
    case "]": traco(22, 3, 75, 3, 75, 105, 22, 105); break;
    case "{": curva(77, 3, c => { c.bezierCurveTo(40, 3, 58, 43, 25, 52); c.bezierCurveTo(58, 60, 40, 105, 77, 105); }); break;
    case "}": curva(23, 3, c => { c.bezierCurveTo(60, 3, 42, 43, 75, 52); c.bezierCurveTo(42, 60, 60, 105, 23, 105); }); break;
    case "/": traco(8, 102, 92, 0); break;
    case "\\": traco(8, 0, 92, 102); break;
    case "-": case "−": case "–": case "—": traco(5, 55, 95, 55); break;
    case "_": traco(3, 106, 97, 106); break;
    case "=": traco(8, 38, 92, 38); traco(8, 68, 92, 68); break;
    case "+": traco(8, 52, 92, 52); traco(50, 10, 50, 94); break;
    case "*": traco(50, 10, 50, 80); traco(19, 27, 81, 63); traco(19, 63, 81, 27); break;
    case "%": oval(25, 20, 15, 15); oval(75, 82, 15, 15); traco(15, 100, 85, 2); break;
    case "$":
      curva(80, 18, c => { c.bezierCurveTo(70, 0, 20, 0, 19, 27); c.bezierCurveTo(18, 49, 82, 48, 81, 73); c.bezierCurveTo(80, 101, 30, 101, 18, 83); });
      traco(50, -2, 50, 103); break;
    case "&":
      curva(80, 94, c => { c.bezierCurveTo(63, 78, 23, 48, 26, 22); c.bezierCurveTo(29, -4, 67, 1, 67, 22); c.bezierCurveTo(67, 44, 15, 46, 15, 72); c.bezierCurveTo(15, 103, 64, 107, 85, 56); });
      break;
    case "<": traco(80, 10, 20, 52, 80, 94); break;
    case ">": traco(20, 10, 80, 52, 20, 94); break;
    case "|": traco(50, 0, 50, 105); break;
    case "~": curva(6, 62, c => { c.bezierCurveTo(30, 25, 55, 88, 94, 40); }); break;
    case "^": traco(8, 37, 50, 4, 92, 37); break;
    case "°": oval(50, 18, 20, 17); break;
    case "º": oval(50, 18, 22, 17); traco(22, 46, 78, 46); break;
    case "ª": oval(45, 19, 20, 16); traco(67, 3, 67, 35); traco(19, 46, 78, 46); break;
    case "®": case "©":
      oval(50, 50, 44, 44);
      ctx.lineWidth = cursiva ? 6 : 7;
      if (ch === "®") {
        traco(35, 73, 35, 26, 53, 26);
        curva(53, 26, c => { c.bezierCurveTo(77, 26, 77, 49, 53, 49); });
        traco(35, 49, 54, 49, 69, 73);
      } else curva(69, 34, c => { c.bezierCurveTo(37, 13, 22, 38, 29, 57); c.bezierCurveTo(34, 77, 57, 79, 70, 66); });
      break;
    case "€":
      curva(82, 13, c => { c.bezierCurveTo(25, -7, 18, 26, 18, 50); c.bezierCurveTo(18, 75, 25, 108, 82, 90); });
      traco(3, 40, 67, 40); traco(3, 62, 62, 62); break;
    case "£":
      curva(75, 13, c => { c.bezierCurveTo(55, -7, 28, 6, 30, 30); c.lineTo(30, 82); c.lineTo(18, 95); c.lineTo(85, 95); });
      traco(12, 54, 65, 54); break;
    case "§":
      curva(78, 14, c => { c.bezierCurveTo(50, -5, 19, 6, 25, 27); c.bezierCurveTo(29, 42, 80, 48, 76, 68); c.bezierCurveTo(73, 84, 39, 81, 23, 71); });
      curva(70, 31, c => { c.bezierCurveTo(40, 16, 20, 32, 25, 50); c.bezierCurveTo(29, 65, 80, 70, 75, 87); c.bezierCurveTo(70, 103, 39, 102, 22, 90); });
      break;
  }
}

export function criarSimboloPax(ch: string, fonte: FontePack, alturaBase: number, pad: number) {
  if (!eSimboloPax(ch)) throw new Error(`Símbolo não suportado: ${ch}`);
  const estreitos = `!. ,:;'‘’\`|`;
  const delimitadores = `()[]{}`;
  const larguraRelativa = estreitos.includes(ch) ? 0.32 : delimitadores.includes(ch) ? 0.46 : ch === "@" ? 0.95 : "—–_".includes(ch) ? 0.85 : 0.73;
  const largura = Math.max(1, Math.round(alturaBase * larguraRelativa));
  const descida = Math.ceil(alturaBase * 0.16);
  const meta = { file: "", w: largura + pad * 2, h: alturaBase + descida + pad * 2, dy: descida };
  const fator = 2;
  const imagem = document.createElement("canvas");
  imagem.width = meta.w * fator;
  imagem.height = meta.h * fator;
  const ctx = imagem.getContext("2d")!;
  ctx.scale(fator, fator);
  ctx.translate(pad, pad);
  ctx.scale(largura / 100, alturaBase / 100);
  // Reservar área para a espessura dos traços e as caudas, inclusive no topo.
  ctx.translate(0, 6);
  ctx.scale(1, 0.9);
  if (fonte === "cursiva") ctx.transform(1, 0, -0.12, 1, 12, 0);
  desenharForma(ctx, ch, fonte === "cursiva", larguraRelativa);
  aplicarRelevoNovo(imagem, fonte, Math.max(1, alturaBase * fator * (fonte === "pax" ? 0.035 : 0.02)));
  return { meta, imagem };
}
