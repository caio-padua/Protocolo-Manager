// Compoe a marca PAX + complemento no navegador (mesma conta de scripts/marca-categoria/compor.py).
// Usada pela tela Fonte Pax (previa) e pelo logotipo do menu (parametros vindos do banco).
import { renderizarWordmarkPax, type Acabamento } from "./font-packs-render";
import subtituloUrl from "@/assets/brand/paxmed-headline.png";

export interface ParametrosMarca {
  complemento: string;
  escalaPrefixo: number;
  escalaComplemento: number;
  larguraMaxima: number;
  acabamento: string;
}

const W = 1019, H = 275;

function bbox(c: HTMLCanvasElement, limiar = 0) {
  const { width: w, height: h } = c;
  const d = c.getContext("2d")!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > limiar) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error("marca vazia");
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}
function recorte(c: HTMLCanvasElement, x0: number, y0: number, x1: number, y1: number) {
  const o = document.createElement("canvas");
  o.width = Math.max(1, x1 - x0); o.height = Math.max(1, y1 - y0);
  o.getContext("2d")!.drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o;
}
function escalar(c: HTMLCanvasElement, s: number) {
  const o = document.createElement("canvas");
  o.width = Math.max(1, Math.round(c.width * s)); o.height = Math.max(1, Math.round(c.height * s));
  const g = o.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, o.width, o.height);
  return o;
}
const carregar = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("subtitulo")); i.src = src;
});

export async function comporMarca(p: ParametrosMarca): Promise<{ face: HTMLCanvasElement; limpa: HTMLCanvasElement }> {
  const acabamento = p.acabamento as Acabamento;
  const base = { acabamento, fundo: "transparente" as const, altura: 240 as const, misto: true };
  const comb = await renderizarWordmarkPax([{ texto: "PAX", fonte: "pax" }, { texto: p.complemento, fonte: "cursiva" }], base);
  const pax = await renderizarWordmarkPax([{ texto: "PAX", fonte: "pax" }], base);
  const pb = bbox(pax);
  const wP = pb.x1 - pb.x0;
  const bb = bbox(comb);
  const w = recorte(comb, bb.x0, bb.y0, bb.x1, bb.y1);
  const cut = wP + 2;
  const dados = w.getContext("2d")!.getImageData(0, 0, w.width, w.height).data;
  const solido = (x: number, y: number) => dados[(y * w.width + x) * 4 + 3] > 40;
  let baseLinha = 0;
  for (let y = 0; y < w.height; y++) for (let x = 0; x < Math.min(wP, w.width); x++) if (solido(x, y)) { baseLinha = y + 1; break; }
  let gapIni = w.width;
  for (let x = cut; x < w.width; x++) { let ok = false; for (let y = 0; y < w.height; y++) if (solido(x, y)) { ok = true; break; } if (ok) { gapIni = x; break; } }
  const gap0 = gapIni - cut + (cut - wP);
  const P = recorte(w, 0, 0, cut, w.height), O = recorte(w, cut, 0, w.width, w.height);
  let f = 1;
  let Ps = escalar(P, p.escalaPrefixo), Os = escalar(O, p.escalaComplemento);
  let pbb = bbox(Ps), obb = bbox(Os);
  let gap = Math.floor(gap0 * (p.escalaPrefixo + p.escalaComplemento) / 2);
  let tot = (pbb.x1 - pbb.x0) + gap + (obb.x1 - obb.x0);
  if (tot > p.larguraMaxima) {
    f = p.larguraMaxima / tot;
    Ps = escalar(Ps, f); Os = escalar(Os, f); gap = Math.floor(gap * f);
    pbb = bbox(Ps); obb = bbox(Os);
    tot = (pbb.x1 - pbb.x0) + gap + (obb.x1 - obb.x0);
  }
  const x0 = Math.floor((W - tot) / 2);
  const bs = Math.floor(baseLinha * p.escalaPrefixo * f), bo = Math.floor(baseLinha * p.escalaComplemento * f);
  const asc = Math.max(bs - pbb.y0, bo - obb.y0);
  const yBase = Math.floor(195 / 2) + Math.floor(asc / 2) + 2;
  const sub = await carregar(subtituloUrl);
  const face = document.createElement("canvas"); face.width = W; face.height = H;
  const g = face.getContext("2d")!;
  g.drawImage(Ps, x0 - pbb.x0, yBase - bs);
  g.drawImage(Os, x0 + (pbb.x1 - pbb.x0) + gap - obb.x0, yBase - bo);
  g.drawImage(sub, 0, 200, W, H - 200, 0, 200, W, H - 200);
  const limpa = document.createElement("canvas"); limpa.width = W; limpa.height = H;
  const lg = limpa.getContext("2d")!; lg.drawImage(face, 0, 0);
  const im = lg.getImageData(0, 0, W, H);
  for (let i = 3; i < im.data.length; i += 4) im.data[i] = im.data[i] > 128 ? 255 : 0;
  lg.putImageData(im, 0, 0);
  return { face, limpa };
}
