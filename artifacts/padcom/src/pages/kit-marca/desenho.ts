// Desenho em canvas do Kit de Marca: símbolo em acabamentos e medalhão de vidro.
// O medalhão reproduz, camada por camada, o CSS de PaxterSymbolGlass.css / PaxterSymbolGlass.tsx.
import SYMBOL_URL from "@/assets/brand/paxter-symbol-cut.png";
import { renderizarMaterialMetalico, type AcabamentoMetalico } from "@/lib/font-packs-material";

export type FundoKit = "transparente" | "branco" | "preto";
export type TomMedalhao = "escuro" | "claro-pastel" | "espresso";

export const FUNDOS_KIT: FundoKit[] = ["transparente", "branco", "preto"];
export const ACABAMENTOS_SIMBOLO: Array<{ id: string; rotulo: string; material: AcabamentoMetalico | null }> = [
  { id: "ouro-original", rotulo: "Ouro original", material: null },
  { id: "ouro-escovado-sem-realce", rotulo: "Ouro escovado sem realce", material: "ouro-escovado-sem-realce" },
  { id: "ouro-escovado-com-realce", rotulo: "Ouro escovado com realce", material: "ouro-escovado-com-realce" },
  { id: "ouro-escovado", rotulo: "Ouro escovado", material: "ouro-escovado" },
  { id: "ouro-polido", rotulo: "Ouro polido", material: "ouro-polido" },
  { id: "aco-suave", rotulo: "Aço suave", material: "aco-suave" },
  { id: "aco-realce", rotulo: "Aço com realce", material: "aco-realce" },
  { id: "aco-polido", rotulo: "Aço polido", material: "aco-polido" },
];

let cacheImagem: Promise<HTMLImageElement> | null = null;
export function carregarSimbolo(): Promise<HTMLImageElement> {
  if (!cacheImagem) {
    cacheImagem = new Promise((ok, err) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => { cacheImagem = null; err(new Error("Kit de Marca: não consegui ler paxter-symbol-cut.png")); };
      im.src = SYMBOL_URL;
    });
  }
  return cacheImagem;
}

function novoCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function canvasParaPng(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((ok, err) => c.toBlob((b) => (b ? ok(b) : err(new Error("Kit de Marca: o navegador não gerou a imagem"))), "image/png"));
}

function pintarFundo(ctx: CanvasRenderingContext2D, w: number, h: number, fundo: FundoKit) {
  if (fundo === "transparente") return;
  ctx.fillStyle = fundo === "branco" ? "#ffffff" : "#000000";
  ctx.fillRect(0, 0, w, h);
}

/** Símbolo cru (arte original) já com acabamento, em canvas do tamanho da arte. */
export async function simboloComAcabamento(material: AcabamentoMetalico | null, brilho = 1): Promise<HTMLCanvasElement> {
  const im = await carregarSimbolo();
  const base = novoCanvas(im.naturalWidth, im.naturalHeight);
  base.getContext("2d")!.drawImage(im, 0, 0);
  const comMaterial = material ? renderizarMaterialMetalico(base, material) : base;
  if (brilho === 1) return comMaterial;
  const ctx = comMaterial.getContext("2d")!;
  const dados = ctx.getImageData(0, 0, comMaterial.width, comMaterial.height);
  for (let i = 0; i < dados.data.length; i += 4) {
    if (dados.data[i + 3] === 0) continue;
    dados.data[i] = Math.min(255, dados.data[i] * brilho);
    dados.data[i + 1] = Math.min(255, dados.data[i + 1] * brilho);
    dados.data[i + 2] = Math.min(255, dados.data[i + 2] * brilho);
  }
  ctx.putImageData(dados, 0, 0);
  return comMaterial;
}

/** Quadrado `lado` x `lado`, símbolo contido e centralizado, sobre o fundo escolhido. */
export function simboloQuadrado(fonte: HTMLCanvasElement, lado: number, fundo: FundoKit): HTMLCanvasElement {
  const c = novoCanvas(lado, lado);
  const ctx = c.getContext("2d")!;
  pintarFundo(ctx, lado, lado, fundo);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const escala = Math.min(lado / fonte.width, lado / fonte.height);
  const w = fonte.width * escala;
  const h = fonte.height * escala;
  ctx.drawImage(fonte, (lado - w) / 2, (lado - h) / 2, w, h);
  return c;
}

function caminhoArredondado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
}

const MOLDURA: Array<[number, string]> = [
  [0, "#6f5421"], [0.16, "#f6e6a8"], [0.38, "#c9a24e"], [0.56, "#8a6d2f"], [0.76, "#f1dd9a"], [1, "#927235"],
];
const MIOLO: Record<TomMedalhao, [string, string]> = {
  escuro: ["#102140", "#070f22"],
  espresso: ["#2a2113", "#160f06"],
  "claro-pastel": ["#f8f2e3", "#eadfc4"],
};

/**
 * Medalhão de vidro. `tamanho` = tamanho do símbolo (mesma medida do componente);
 * `respiro` = folga extra entre símbolo e moldura (fração do tamanho; 0 = original);
 * `fator` = ampliação do desenho (qualidade).
 */
export async function desenharMedalhao(opcoes: {
  tamanho: number;
  tom: TomMedalhao;
  respiro: number;
  fundo: FundoKit;
  fator?: number;
}): Promise<HTMLCanvasElement> {
  const { tamanho, tom, respiro, fundo } = opcoes;
  const k = opcoes.fator ?? 3;
  const outerR = Math.max(9, Math.round(tamanho * 0.3));
  const innerR = Math.max(7, outerR - 2);
  const innerPad = Math.max(2, Math.round(tamanho * (0.07 + respiro)));
  const total = tamanho + 2 * innerPad + 4;
  const margem = fundo === "transparente" ? 0 : Math.round(total * 0.2);
  const lado = total + 2 * margem;

  const c = novoCanvas(lado * k, lado * k);
  const ctx = c.getContext("2d")!;
  ctx.scale(k, k);
  ctx.imageSmoothingQuality = "high";
  pintarFundo(ctx, lado, lado, fundo);
  ctx.translate(margem, margem);

  // 1. Moldura dourada (135 graus) com a sombra do componente quando há fundo.
  ctx.save();
  if (fundo !== "transparente") {
    ctx.shadowColor = fundo === "preto" ? "rgba(194,160,90,0.45)" : "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = fundo === "preto" ? 0 : 10;
  }
  const grad = ctx.createLinearGradient(0, 0, total, total);
  for (const [p, cor] of MOLDURA) grad.addColorStop(p, cor);
  ctx.fillStyle = grad;
  caminhoArredondado(ctx, 0, 0, total, total, outerR);
  ctx.fill();
  ctx.restore();

  // 2. Miolo (recorta tudo o que vem depois)
  ctx.save();
  caminhoArredondado(ctx, 2, 2, total - 4, total - 4, innerR);
  ctx.clip();
  const [topo, base] = MIOLO[tom];
  const gMiolo = ctx.createLinearGradient(0, 2, 0, total - 2);
  gMiolo.addColorStop(0, topo);
  gMiolo.addColorStop(1, base);
  ctx.fillStyle = gMiolo;
  ctx.fillRect(2, 2, total - 4, total - 4);

  // 3. Aura dourada (só no escuro: usa screen) + metal 3D
  const im = await carregarSimbolo();
  const sx = 2 + innerPad;
  const claro = tom === "claro-pastel";
  if (!claro) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    const cx = sx + tamanho / 2;
    const cy = sx + tamanho / 2;
    const raio = (tamanho * 1.36) / 2;
    const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, raio);
    aura.addColorStop(0, "rgba(255,201,112,0.40)");
    aura.addColorStop(0.5, "rgba(255,201,112,0.10)");
    aura.addColorStop(0.7, "rgba(255,201,112,0)");
    ctx.fillStyle = aura;
    ctx.fillRect(cx - raio, cy - raio, raio * 2, raio * 2);
    ctx.restore();
  }
  ctx.save();
  const escala = Math.min(tamanho / im.naturalWidth, tamanho / im.naturalHeight);
  const w = im.naturalWidth * escala;
  const h = im.naturalHeight * escala;
  if (claro) {
    ctx.shadowColor = "rgba(60,40,10,0.35)";
    ctx.shadowBlur = 1.5;
    ctx.shadowOffsetY = 1;
  } else {
    ctx.globalCompositeOperation = "screen";
  }
  ctx.drawImage(im, sx + (tamanho - w) / 2, sx + (tamanho - h) / 2, w, h);
  ctx.restore();
  ctx.restore();

  // 4. Cúpula de vidro perolado (screen) sobre a moldura inteira
  ctx.save();
  caminhoArredondado(ctx, 0, 0, total, total, outerR);
  ctx.clip();
  ctx.globalCompositeOperation = "screen";
  const vidro = ctx.createLinearGradient(0, 0, 0, total);
  vidro.addColorStop(0, "rgba(255,255,255,0.6)");
  vidro.addColorStop(0.1, "rgba(255,255,255,0.18)");
  vidro.addColorStop(0.22, "rgba(255,255,255,0.04)");
  vidro.addColorStop(0.32, "rgba(255,255,255,0)");
  ctx.fillStyle = vidro;
  ctx.fillRect(0, 0, total, total);
  // elipse: 80% x 30% centrada em 50% 2%
  ctx.save();
  ctx.translate(total * 0.5, total * 0.02);
  ctx.scale(total * 0.8, total * 0.3);
  const brilho = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  brilho.addColorStop(0, "rgba(255,255,255,0.55)");
  brilho.addColorStop(0.7, "rgba(255,255,255,0)");
  ctx.fillStyle = brilho;
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
  ctx.restore();

  return c;
}
