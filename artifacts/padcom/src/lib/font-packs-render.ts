// Motor de renderizacao do Font Packs: escreve um texto numa fonte (PAX geometrica ou cursiva)
// com um dos acabamentos e um fundo. Tudo em canvas: o PNG exportado tem bordas suaves (anti-serrilhado)
// e, no fundo transparente, canal alfa real.
import { renderizarMaterialMetalico, type AcabamentoMetalico } from "./font-packs-material";
import { repararVaziosCursiva } from "./font-packs-reparar-cursiva";
import { decomporLetra, desenharMarca, type Marca } from "./font-packs-acentos";
import { criarSimboloPax, eSimboloPax } from "./font-packs-simbolos";

export type FontePack = "pax" | "cursiva";
export type Acabamento =
  | "original"
  | "preto"
  | "cor"
  | "aco-suave"
  | "aco-realce"
  | "aco-polido"
  | "ouro-escovado-sem-realce"
  | "ouro-escovado-com-realce"
  | "ouro-acetinado"
  | "ouro-escovado"
  | "ouro-polido";
export type FundoPack = "branco" | "preto" | "transparente";
export type AlturaWordmark = 120 | 160 | 240;

export interface TrechoWordmark {
  texto: string;
  fonte: FontePack;
}

interface OpcoesRender {
  texto: string;
  fonte: FontePack;
  acabamento: Acabamento;
  cor: string;
  fundo: FundoPack;
  /** altura base da letra em pixels (multiplicada por escala). */
  tamanho?: number;
  escala?: number;
}

const FAMILIAS: Record<FontePack, { css: string; peso: string; espaco: number }> = {
  pax: { css: "Michroma", peso: "700", espaco: 0.06 },
  cursiva: { css: "Pinyon Script", peso: "400", espaco: 0.01 },
};

export const ACABAMENTOS_OURO: Array<[Acabamento, string]> = [
  ["ouro-polido", "OURO POLIDO · REFLEXO ALTO"],
  ["ouro-escovado", "OURO ESCOVADO · REFLEXO MODERADO"],
  ["ouro-escovado-sem-realce", "OURO ESCOVADO · SEM REALCE"],
  ["ouro-escovado-com-realce", "OURO ESCOVADO · COM REALCE"],
];

export const ACABAMENTOS_ACO: Array<[Acabamento, string]> = [
  ["aco-suave", "AÇO ESCOVADO · SUAVE"],
  ["aco-realce", "AÇO ESCOVADO · COM REALCE"],
  ["aco-polido", "AÇO POLIDO"],
];

export const ACABAMENTOS_METALICOS: Array<[Acabamento, string]> = [
  ...ACABAMENTOS_OURO,
  ...ACABAMENTOS_ACO,
];

const ALTURA_CURSIVA_MISTA = 0.62;
const PROFUNDIDADE_EXTRUSAO = 0.05;
const ESPESSURA_CHANFRO = 0.015;

export function normalizarAcabamento(tipo: Acabamento): Acabamento {
  return tipo === "ouro-acetinado" ? "ouro-escovado-sem-realce" : tipo;
}

function ehOuro(tipo: Acabamento): tipo is "ouro-acetinado" | "ouro-escovado" | "ouro-polido" | "ouro-escovado-sem-realce" | "ouro-escovado-com-realce" {
  return tipo.startsWith("ouro-");
}

function ehMetal(tipo: Acabamento): tipo is AcabamentoMetalico {
  return tipo.startsWith("aco-") || tipo.startsWith("ouro-");
}

function colorirMascaraOuro(mascara: HTMLCanvasElement, tipo: Acabamento, alturaRef: number): HTMLCanvasElement {
  if (!ehOuro(tipo)) return mascara;
  const resultado = novoCanvas(mascara.width, mascara.height);
  const ctx = resultado.getContext("2d")!;
  const profundidade = Math.max(1, Math.round(alturaRef * PROFUNDIDADE_EXTRUSAO));
  const chanfro = Math.max(1, Math.round(alturaRef * ESPESSURA_CHANFRO));

  // A extrusão usa a silhueta do alfabeto; não cria outro contorno nem altera o PNG de origem.
  for (let deslocamento = profundidade; deslocamento >= 1; deslocamento--) {
    const lateral = novoCanvas(mascara.width, mascara.height);
    const lc = lateral.getContext("2d")!;
    lc.drawImage(mascara, 0, deslocamento);
    lc.globalCompositeOperation = "source-in";
    const pertoDaFace = 1 - deslocamento / (profundidade + 1);
    lc.fillStyle = pertoDaFace > 0.5 ? "#765020" : "#4f3519";
    lc.fillRect(0, 0, lateral.width, lateral.height);
    lc.globalCompositeOperation = "source-over";
    ctx.drawImage(lateral, 0, 0);
  }

  // Sombra curta de contato: dá separação do fundo sem o halo largo das referências ruidosas.
  ctx.save();
  ctx.shadowColor = "rgba(32, 20, 8, 0.38)";
  ctx.shadowBlur = alturaRef * 0.045;
  ctx.shadowOffsetY = alturaRef * 0.025;
  ctx.drawImage(mascara, 0, 0);
  ctx.restore();

  const face = novoCanvas(mascara.width, mascara.height);
  const fc = face.getContext("2d")!;
  const gradiente = fc.createLinearGradient(0, 0, 0, mascara.height);
  const paradas: Parada[] = tipo === "ouro-acetinado"
    ? [[0, "#7a5420"], [0.22, "#a07539"], [0.5, "#bc9051"], [0.76, "#d6ac6e"], [1, "#a07539"]]
    : tipo === "ouro-escovado"
      ? [[0, "#633f18"], [0.18, "#a07539"], [0.39, "#e0ba7e"], [0.53, "#bc9051"], [0.69, "#f0d28b"], [0.84, "#98672a"], [1, "#d6ac6e"]]
      : [[0, "#4e3215"], [0.16, "#d6ac6e"], [0.28, "#fff0b7"], [0.46, "#a07539"], [0.55, "#fff6d4"], [0.68, "#bc9051"], [0.82, "#f3d78f"], [1, "#704817"]];
  for (const [posicao, cor] of paradas) gradiente.addColorStop(posicao, cor);
  fc.fillStyle = gradiente;
  fc.fillRect(0, 0, face.width, face.height);
  fc.globalCompositeOperation = "destination-in";
  fc.drawImage(mascara, 0, 0);

  // Escovado horizontal e determinístico; o acetinado recebe a textura mais discreta.
  if (tipo !== "ouro-polido") {
    fc.globalCompositeOperation = "source-atop";
    const espacamento = Math.max(3, Math.round(alturaRef * 0.035));
    const opacidade = tipo === "ouro-acetinado" ? 0.045 : 0.09;
    for (let y = 0, linha = 0; y < face.height; y += espacamento, linha++) {
      fc.fillStyle = linha % 2 === 0
        ? `rgba(255, 241, 198, ${opacidade})`
        : `rgba(52, 32, 12, ${opacidade * 0.65})`;
      fc.fillRect(0, y, face.width, 1);
    }
  }
  fc.globalCompositeOperation = "source-over";
  ctx.drawImage(face, 0, 0);

  const brilho = tipo === "ouro-acetinado" ? 0.22 : tipo === "ouro-escovado" ? 0.42 : 0.72;
  const aro = (dx: number, dy: number, cor: string, alpha: number) => {
    const filete = novoCanvas(mascara.width, mascara.height);
    const ac = filete.getContext("2d")!;
    ac.drawImage(mascara, 0, 0);
    ac.globalCompositeOperation = "destination-out";
    ac.drawImage(mascara, dx, dy);
    ac.globalCompositeOperation = "source-in";
    ac.fillStyle = cor;
    ac.globalAlpha = alpha;
    ac.fillRect(0, 0, filete.width, filete.height);
    ac.globalAlpha = 1;
    ac.globalCompositeOperation = "source-over";
    ctx.drawImage(filete, 0, 0);
  };
  aro(chanfro, chanfro, "#fff0bd", brilho);
  aro(-chanfro, -chanfro, "#4d3115", tipo === "ouro-acetinado" ? 0.24 : 0.44);
  return resultado;
}

type Parada = [number, string];

function novoCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function gradienteAco(ctx: CanvasRenderingContext2D, y0: number, y1: number, tipo: Acabamento): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  const paradas: Parada[] =
    tipo === "aco-suave"
      ? [[0, "#b9bec4"], [0.5, "#9ea4ab"], [1, "#7d838a"]]
      : tipo === "aco-realce"
        ? [[0, "#ffffff"], [0.35, "#aeb4bb"], [0.5, "#5d636a"], [0.62, "#c9ced4"], [1, "#6b7178"]]
        : [[0, "#ffffff"], [0.3, "#c8d2dc"], [0.48, "#2a3138"], [0.52, "#e9eef3"], [0.75, "#8e99a4"], [1, "#f5f8fb"]];
  for (const [p, c] of paradas) g.addColorStop(p, c);
  return g;
}

function renderizarFont(o: OpcoesRender): HTMLCanvasElement {
  const escala = o.escala ?? 2;
  const tam = (o.tamanho ?? 160) * escala;
  const fam = FAMILIAS[o.fonte];
  const fonte = `${fam.peso} ${tam}px "${fam.css}"`;
  const espaco = `${fam.espaco * tam}px`;
  const texto = o.texto || " ";

  const medir = novoCanvas(10, 10).getContext("2d")!;
  medir.font = fonte;
  (medir as unknown as { letterSpacing: string }).letterSpacing = espaco;
  const largura = Math.ceil(medir.measureText(texto).width);
  const pad = Math.ceil(tam * 0.45);
  const W = largura + pad * 2;
  const H = Math.ceil(tam * 1.6) + pad;
  const base = Math.round(pad / 2 + tam * 1.05);

  const desenhaTexto = (ctx: CanvasRenderingContext2D, dx = 0, dy = 0) => {
    ctx.font = fonte;
    ctx.textBaseline = "alphabetic";
    (ctx as unknown as { letterSpacing: string }).letterSpacing = espaco;
    ctx.fillText(texto, pad + dx, base + dy);
  };

  // camada da letra
  const letra = novoCanvas(W, H);
  const lc = letra.getContext("2d")!;
  if (ehOuro(o.acabamento)) {
    lc.fillStyle = "#ffffff";
    desenhaTexto(lc);
    const ouro = colorirMascaraOuro(letra, o.acabamento, tam);
    const saida = novoCanvas(W, H);
    const sc = saida.getContext("2d")!;
    if (o.fundo !== "transparente") {
      sc.fillStyle = o.fundo === "branco" ? "#ffffff" : "#000000";
      sc.fillRect(0, 0, W, H);
    }
    sc.drawImage(ouro, 0, 0);
    return saida;
  }
  if (o.acabamento === "preto") lc.fillStyle = "#000000";
  else if (o.acabamento === "cor") lc.fillStyle = o.cor;
  else lc.fillStyle = gradienteAco(lc, base - tam * 0.9, base + tam * 0.2, o.acabamento);
  desenhaTexto(lc);

  // escovado: riscos horizontais finos dentro da letra
  if (o.acabamento === "aco-suave" || o.acabamento === "aco-realce") {
    lc.globalCompositeOperation = "source-atop";
    const forca = o.acabamento === "aco-suave" ? 0.1 : 0.22;
    let semente = 12345;
    const rnd = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < H; y += Math.max(1, escala * 0.6)) {
      const claro = rnd() > 0.5;
      lc.fillStyle = claro ? `rgba(255,255,255,${forca * rnd()})` : `rgba(0,0,0,${forca * rnd()})`;
      lc.fillRect(0, y, W, Math.max(1, escala * 0.5));
    }
    lc.globalCompositeOperation = "source-over";
  }

  // bisel: aro claro em cima/esquerda e escuro embaixo/direita (so nos acabamentos de aco)
  if (o.acabamento.startsWith("aco")) {
    const esp = Math.max(2, tam * (o.acabamento === "aco-suave" ? 0.012 : 0.022));
    const aro = (dx: number, dy: number, cor: string) => {
      const a = novoCanvas(W, H);
      const c = a.getContext("2d")!;
      c.fillStyle = "#000";
      desenhaTexto(c);
      c.globalCompositeOperation = "destination-out";
      desenhaTexto(c, dx, dy);
      c.globalCompositeOperation = "source-in";
      c.fillStyle = cor;
      c.fillRect(0, 0, W, H);
      lc.drawImage(a, 0, 0);
    };
    const f = o.acabamento === "aco-suave" ? 0.45 : o.acabamento === "aco-realce" ? 0.8 : 1;
    aro(esp, esp, `rgba(255,255,255,${f})`);
    aro(-esp, -esp, `rgba(0,0,0,${0.5 * f})`);
  }

  // saida: fundo + sombra de contato + letra
  const saida = novoCanvas(W, H);
  const sc = saida.getContext("2d")!;
  if (o.fundo !== "transparente") {
    sc.fillStyle = o.fundo === "branco" ? "#ffffff" : "#000000";
    sc.fillRect(0, 0, W, H);
  }
  if (o.acabamento.startsWith("aco")) {
    sc.shadowColor = o.fundo === "preto" ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.45)";
    sc.shadowBlur = tam * 0.04;
    sc.shadowOffsetY = tam * 0.02;
  }
  sc.drawImage(letra, 0, 0);
  return saida;
}

// ---------- Padrao "original": letras extraidas dos dois prints do CEO (PNG com transparencia) ----------
interface GlifoMeta { file: string; w: number; h: number; dy: number }
interface PacoMeta { pad: number; glifos: Record<string, GlifoMeta> }
type ImagemGlifo = HTMLImageElement | HTMLCanvasElement;
const cachePaco = new Map<FontePack, Promise<{ meta: PacoMeta; imgs: Map<string, ImagemGlifo> }>>();
const cacheContornos = new WeakMap<ImagemGlifo, Map<number, [number, number]>>();
const cacheSimbolos = new Map<string, { meta: GlifoMeta; imagem: HTMLCanvasElement }>();

/** Perfis horizontais na coordenada de linha de base, sem modificar o glifo. */
function contornosPorLinha(imagem: ImagemGlifo, g: GlifoMeta, pad: number): Map<number, [number, number]> {
  const salvo = cacheContornos.get(imagem);
  if (salvo) return salvo;
  const c = novoCanvas(imagem instanceof HTMLImageElement ? imagem.naturalWidth : imagem.width, imagem instanceof HTMLImageElement ? imagem.naturalHeight : imagem.height);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(imagem, 0, 0);
  const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
  const linhas = new Map<number, [number, number]>();
  for (let y = 0; y < c.height; y++) {
    let esquerda = c.width;
    let direita = -1;
    for (let x = 0; x < c.width; x++) {
      if (pixels[(y * c.width + x) * 4 + 3] >= 128) {
        esquerda = Math.min(esquerda, x - pad);
        direita = Math.max(direita, x - pad);
      }
    }
    if (direita >= 0) linhas.set(y + g.dy + pad - g.h, [esquerda, direita]);
  }
  cacheContornos.set(imagem, linhas);
  return linhas;
}

function aproximacaoCursiva(
  anterior: { im: ImagemGlifo; g: GlifoMeta },
  atual: { im: ImagemGlifo; g: GlifoMeta },
  pad: number,
  escala: number,
): number {
  const linhasAnteriores = contornosPorLinha(anterior.im, anterior.g, pad);
  const linhasAtuais = contornosPorLinha(atual.im, atual.g, pad);
  let avancoMinimo = -Infinity;
  for (const [linha, [, direita]] of linhasAnteriores) {
    const proxima = linhasAtuais.get(linha);
    if (proxima) avancoMinimo = Math.max(avancoMinimo, direita - proxima[0] + 1);
  }
  if (!Number.isFinite(avancoMinimo)) return 0;
  const avancoAtual = anterior.g.w - pad * 2;
  // Permite contato delicado entre filetes, sem sobrepor os corpos das letras.
  return (avancoAtual - avancoMinimo + 0.5) * escala;
}

/**
 * REGRA DO "P" (decisão do Dr. Caio, 13/12/2026): o P tem a barriga só em cima, então a letra seguinte
 * pode encaixar embaixo dela quando a sua borda esquerda recua no alto (A, J...). Calcula, linha a linha na
 * escala real, o menor avanço que mantém a folga normal; só aproxima, nunca afasta nem sobrepõe.
 * Letras de borda reta (E, D, R...) não encaixam: o resultado é o avanço padrão, sem mudança.
 */
const LETRAS_COM_ENCAIXE_DO_P = new Set(["P"]);
/** Só A e J encaixam (decisão do Dr. Caio); as demais mantêm o espaçamento normal. */
const LETRAS_QUE_ENCAIXAM_NO_P = new Set(["A", "J"]);
function avancoComEncaixe(
  anterior: { im: ImagemGlifo; g: GlifoMeta; escala: number },
  atual: { im: ImagemGlifo; g: GlifoMeta; escala: number },
  pad: number,
  folga: number,
  avancoPadrao: number,
  maximoAproximar: number,
): number {
  const a = contornosPorLinha(anterior.im, anterior.g, pad);
  const b = contornosPorLinha(atual.im, atual.g, pad);
  let minimo = -Infinity;
  for (const [linha, [, direita]] of a) {
    const y = linha * anterior.escala;
    const linhaAtual = Math.round(y / atual.escala);
    const proxima = b.get(linhaAtual) ?? b.get(linhaAtual - 1) ?? b.get(linhaAtual + 1);
    if (!proxima) continue;
    minimo = Math.max(minimo, direita * anterior.escala - proxima[0] * atual.escala + folga);
  }
  if (!Number.isFinite(minimo)) return avancoPadrao;
  return Math.min(avancoPadrao, Math.max(minimo, avancoPadrao - maximoAproximar, 0));
}

function carregarPaco(fonte: FontePack) {
  let p = cachePaco.get(fonte);
  if (!p) {
    const base = `${import.meta.env.BASE_URL}font-packs/${fonte}/`;
    p = fetch(`${base}meta.json`).then(async (r) => {
      if (!r.ok) throw new Error(`Font Packs: falha ao ler ${fonte}/meta.json (${r.status})`);
      const meta = (await r.json()) as PacoMeta;
      const imgs = new Map<string, ImagemGlifo>();
      await Promise.all(Object.entries(meta.glifos).map(([ch, g]) => new Promise<void>((ok, err) => {
        const im = new Image();
        im.onload = () => {
          if (fonte === "cursiva") {
            const restaurada = novoCanvas(im.naturalWidth, im.naturalHeight);
            const ctx = restaurada.getContext("2d")!;
            ctx.drawImage(im, 0, 0);
            const pixels = ctx.getImageData(0, 0, restaurada.width, restaurada.height);
            repararVaziosCursiva(pixels);
            ctx.putImageData(pixels, 0, 0);
            imgs.set(ch, restaurada);
          } else {
            imgs.set(ch, im);
          }
          ok();
        };
        im.onerror = () => err(new Error(`Font Packs: falha ao ler a letra ${ch}`));
        im.src = base + g.file;
      })));
      return { meta, imgs };
    });
    p.catch(() => cachePaco.delete(fonte));
    cachePaco.set(fonte, p);
  }
  return p;
}

/** Conserva acentos em entradas compostas ou decompostas. */
export function normalizarTexto(texto: string, fonte: FontePack): string {
  const t = texto.normalize("NFC");
  return fonte === "pax" ? t.toUpperCase() : t;
}

export function caracteresNaoSuportados(texto: string): string[] {
  return Array.from(texto.normalize("NFC")).filter((ch) => ch !== " " && !decomporLetra(ch));
}

const cacheSemPonto = new WeakMap<ImagemGlifo, HTMLCanvasElement>();
/** Nos acentos de i minúsculo, a marca substitui o ponto original. */
function removerPontoDoI(im: ImagemGlifo): HTMLCanvasElement {
  const anterior = cacheSemPonto.get(im);
  if (anterior) return anterior;
  const largura = im instanceof HTMLImageElement ? im.naturalWidth : im.width;
  const altura = im instanceof HTMLImageElement ? im.naturalHeight : im.height;
  const c = novoCanvas(largura, altura);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(im, 0, 0);
  const pixels = ctx.getImageData(0, 0, largura, altura).data;
  let encontrouPonto = false;
  for (let y = 0; y < Math.floor(altura / 2); y++) {
    let ocupado = false;
    for (let x = 0; x < largura; x++) if (pixels[(y * largura + x) * 4 + 3] > 0) ocupado = true;
    if (ocupado) encontrouPonto = true;
    else if (encontrouPonto) {
      ctx.clearRect(0, 0, largura, y);
      break;
    }
  }
  cacheSemPonto.set(im, c);
  return c;
}

async function renderizarOriginal(o: { texto: string; fonte: FontePack; fundo: FundoPack }): Promise<HTMLCanvasElement> {
  const { meta, imgs } = await carregarPaco(o.fonte);
  const escala = o.fonte === "pax" ? 1.4 : 3;
  const espacamento = (anterior: string, atual: string) => {
    if (o.fonte === "pax") return 10 * escala;
    if (/\d/.test(anterior) || /\d/.test(atual)) return 4 * escala;
    if (/[A-Z]/.test(anterior) || /[A-Z]/.test(atual)) return -2 * escala;
    return -8 * escala;
  };
  const espaco = (o.fonte === "pax" ? 56 : 34) * escala;
  const pad = meta.pad;
  const itens: Array<{ im: ImagemGlifo; g: GlifoMeta; x: number }> = [];
  let cursor = 0;
  let larguraUtil = 0;
  let anterior = "";
  for (const ch of normalizarTexto(o.texto, o.fonte)) {
    if (ch === " ") {
      cursor += espaco;
      anterior = "";
      continue;
    }
    const g = meta.glifos[ch];
    const im = imgs.get(ch);
    if (!g || !im) continue; // sem letra no pacote: ignora (a tela avisa)
    if (anterior) cursor += espacamento(anterior, ch);
    const larguraLetra = (g.w - 2 * pad) * escala;
    itens.push({ im, g, x: cursor });
    larguraUtil = Math.max(larguraUtil, cursor + larguraLetra);
    cursor += larguraLetra;
    anterior = ch;
  }
  const margem = 24 * escala;
  const topoRelativo = itens.map(({ g }) => g.dy + pad - g.h);
  const baseRelativa = itens.map(({ g }) => g.dy + pad);
  const topoMinimo = topoRelativo.length ? Math.min(...topoRelativo) : -1;
  const baseMaxima = baseRelativa.length ? Math.max(...baseRelativa) : 1;
  const base = margem - topoMinimo * escala;
  const W = Math.max(40, Math.ceil(larguraUtil + margem * 2));
  const H = Math.max(40, Math.ceil(base + baseMaxima * escala + margem));
  const c = novoCanvas(W, H);
  const ctx = c.getContext("2d")!;
  if (o.fundo !== "transparente") { ctx.fillStyle = o.fundo === "branco" ? "#ffffff" : "#000000"; ctx.fillRect(0, 0, W, H); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  for (const { im, g, x } of itens) {
    const topo = base + (g.dy + pad - g.h) * escala;
    ctx.drawImage(im, margem + x - pad * escala, topo, g.w * escala, g.h * escala);
  }
  return c;
}

/**
 * Monta trechos de alfabetos raster PAX em uma única linha.
 * No modo misto, as maiúsculas cursivas ficam a 62% da altura geométrica.
 */
export async function renderizarWordmarkPax(
  trechos: TrechoWordmark[],
  o: { acabamento: Acabamento; fundo: FundoPack; altura: AlturaWordmark; misto: boolean; cor?: string },
): Promise<HTMLCanvasElement> {
  const fontes = [...new Set(trechos.map((trecho) => trecho.fonte))];
  const pacotes = new Map<FontePack, Awaited<ReturnType<typeof carregarPaco>>>();
  await Promise.all(fontes.map(async (fonte) => pacotes.set(fonte, await carregarPaco(fonte))));

  const alturaDeReferencia = (fonte: FontePack) => {
    const meta = pacotes.get(fonte)!.meta;
    const medidas = Object.entries(meta.glifos)
      .filter(([ch]) => /^[A-Z]$/.test(ch))
      .map(([, glifo]) => Math.max(1, glifo.h - meta.pad * 2))
      .sort((a, b) => a - b);
    return medidas[Math.floor(medidas.length / 2)] || 1;
  };

  const itens: Array<{ im: ImagemGlifo; fonte: FontePack; meta: PacoMeta; g: GlifoMeta; x: number; escala: number; marca?: Marca; alturaLetra: number; iAcentuado: boolean; baseLetra: string }> = [];
  const altura = o.altura;
  const distanciaEntreTrechos = altura * 0.06;
  let cursor = 0;
  let temTrechoAnterior = false;

  for (const trecho of trechos) {
    const texto = normalizarTexto(trecho.texto.trim(), trecho.fonte);
    if (!texto) continue;
    const pacote = pacotes.get(trecho.fonte);
    if (!pacote) continue;
    const { meta, imgs } = pacote;
    const alturaMaiuscula = altura * (o.misto && trecho.fonte === "cursiva" ? ALTURA_CURSIVA_MISTA : 1);
    const escala = alturaMaiuscula / alturaDeReferencia(trecho.fonte);
    const alturasDigitos = Object.entries(meta.glifos).filter(([ch]) => /^\d$/.test(ch))
      .map(([, g]) => g.h - meta.pad * 2).sort((a, b) => a - b);
    const alturaDigito = alturasDigitos[Math.floor(alturasDigitos.length / 2)] || 1;
    let anterior = "";
    let glifoAnterior: { im: ImagemGlifo; g: GlifoMeta } | null = null;
    let anteriorBase = "";
    let inicioAnterior = 0;
    let escalaAnterior = 1;
    let temGlifoNesteTrecho = false;

    for (const ch of texto) {
      if (ch === " ") {
        cursor += altura * 0.34;
        anterior = "";
        anteriorBase = "";
        glifoAnterior = null;
        continue;
      }
      const letra = decomporLetra(ch);
      if (!letra) continue;
      const simbolo = eSimboloPax(letra.base);
      const chaveSimbolo = `${trecho.fonte}:${letra.base}`;
      let sintetico = simbolo ? cacheSimbolos.get(chaveSimbolo) : undefined;
      if (simbolo && !sintetico) {
        sintetico = criarSimboloPax(letra.base, trecho.fonte, alturaDeReferencia(trecho.fonte), meta.pad);
        cacheSimbolos.set(chaveSimbolo, sintetico);
      }
      const original = sintetico?.meta ?? meta.glifos[letra.base];
      const imagem = sintetico?.imagem ?? imgs.get(letra.base);
      if (!original || !imagem) continue;
      // Os recortes geométricos têm alturas ligeiramente diferentes por origem.
      // Cada letra é ampliada proporcionalmente, sem esticar nenhum eixo.
      const cauda = trecho.fonte === "pax" && letra.base === "Q" ? Math.max(0, original.dy) : 0;
      const g = trecho.fonte === "pax" && !simbolo ? { ...original, dy: cauda } : original;
      const alvo = /^\d$/.test(letra.base) ? alturaDigito : alturaDeReferencia(trecho.fonte);
      const escalaGlifo = trecho.fonte === "pax" && !simbolo
        ? escala * alvo / Math.max(1, original.h - meta.pad * 2 - cauda)
        : escala;
      const iAcentuado = trecho.fonte === "cursiva" && letra.base === "i" && !!letra.marca;
      const im = iAcentuado ? removerPontoDoI(imagem) : imagem;
      if (!g || !im) continue;

      if (!temGlifoNesteTrecho && temTrechoAnterior) cursor += distanciaEntreTrechos;
      if (anterior) {
        if (trecho.fonte === "pax" && glifoAnterior && LETRAS_COM_ENCAIXE_DO_P.has(anteriorBase) && LETRAS_QUE_ENCAIXAM_NO_P.has(letra.base) && !simbolo && !eSimboloPax(anterior)) {
          const folga = altura * 0.025;
          const padrao = cursor + folga - inicioAnterior;
          const avanco = avancoComEncaixe({ ...glifoAnterior, escala: escalaAnterior }, { im, g, escala: escalaGlifo }, meta.pad, altura * 0.05, padrao, altura * 0.085);
          cursor = inicioAnterior + avanco;
        } else
        cursor += trecho.fonte === "pax"
          ? altura * 0.025
          : simbolo || eSimboloPax(anterior)
            ? alturaMaiuscula * 0.035
            : -(glifoAnterior ? aproximacaoCursiva(glifoAnterior, { im, g }, meta.pad, escalaGlifo) : 0);
      }
      const larguraVisivel = Math.max(1, (g.w - meta.pad * 2) * escalaGlifo);
      itens.push({ im, fonte: trecho.fonte, meta, g, x: cursor, escala: escalaGlifo, marca: letra.marca, alturaLetra: alturaMaiuscula, iAcentuado, baseLetra: letra.base });
      inicioAnterior = cursor;
      escalaAnterior = escalaGlifo;
      anteriorBase = letra.base;
      cursor += larguraVisivel;
      anterior = ch;
      glifoAnterior = { im, g };
      temGlifoNesteTrecho = true;
      temTrechoAnterior = true;
    }
  }

  if (!itens.length) return novoCanvas(1, 1);
  const topoMinimo = Math.min(...itens.map(({ meta, g, escala, marca, alturaLetra, iAcentuado }) =>
    (g.dy + meta.pad - g.h) * escala - (marca && marca !== "\u0327" && !iAcentuado ? alturaLetra * 0.55 : 0)));
  const baseMaxima = Math.max(...itens.map(({ meta, g, escala, marca, alturaLetra }) =>
    (g.dy + meta.pad) * escala + (marca === "\u0327" ? alturaLetra * 0.19 : 0)));
  const margem = Math.ceil(altura * 0.12 + altura * PROFUNDIDADE_EXTRUSAO);
  const base = margem - topoMinimo;
  const W = Math.max(1, Math.ceil(cursor + margem * 2));
  const H = Math.max(1, Math.ceil(base + baseMaxima + margem));
  const desenhoOriginal = novoCanvas(W, H);
  const originalCtx = desenhoOriginal.getContext("2d")!;
  originalCtx.imageSmoothingEnabled = true;
  originalCtx.imageSmoothingQuality = "high";
  const desenhosPorFonte = new Map<FontePack, HTMLCanvasElement>();
  for (const fonte of new Set(itens.map((item) => item.fonte))) {
    const desenho = novoCanvas(W, H);
    const ctx = desenho.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    desenhosPorFonte.set(fonte, desenho);
  }
  for (const { im, fonte, meta, g, x, escala } of itens) {
    const esquerda = margem + x - meta.pad * escala;
    const topo = base + (g.dy + meta.pad - g.h) * escala;
    const destino = desenhosPorFonte.get(fonte)!.getContext("2d")!;
    destino.drawImage(im, esquerda, topo, g.w * escala, g.h * escala);
  }
  // Desenhar as marcas por último evita que um floreio vizinho as esconda.
  for (const { fonte, meta, g, x, escala, marca, alturaLetra, iAcentuado, baseLetra } of itens) {
    if (marca) {
      const destino = desenhosPorFonte.get(fonte)!.getContext("2d")!;
      const topo = base + (g.dy + meta.pad - g.h) * escala;
      const gA = meta.glifos["A"];
      const inclina = fonte === "pax" && gA ? (gA.w - 2 * meta.pad) / 2 / Math.max(1, gA.h - 2 * meta.pad - Math.max(0, gA.dy)) : 0.68;
      const acentoPax = fonte === "pax" && (marca === "\u0301" || marca === "\u0300");
      const hMarca = alturaLetra * (marca === "\u0327" ? 0.16 : acentoPax ? 0.2394 : 0.13);
      const espessuraH = acentoPax ? alturaLetra * 0.19 : 0;
      const largura = acentoPax ? inclina * hMarca * 0.92 + espessuraH + 2 : Math.min((g.w - 2 * meta.pad) * escala * 0.55, alturaLetra * 0.27);
      const centroBase = margem + x + (g.w - meta.pad * 2) * escala * (fonte === "pax" ? 0.5 : 0.74);
      // Acento na linha contígua à perna do A (mesma angulação), um pouco afastado do vértice.
      const folga = alturaLetra * 0.056;
      const ehA = false; void baseLetra;
      const deslocaPax = acentoPax && ehA ? (marca === "\u0301" ? 1 : -1) * (inclina * hMarca * 0.92 + espessuraH) / 2 : 0;
      const centro = centroBase + deslocaPax;
      let y = marca === "\u0327"
        ? base + (g.dy + meta.pad) * escala - alturaLetra * 0.01
        : iAcentuado ? topo + meta.pad * escala : acentoPax ? topo - folga - hMarca : topo - alturaLetra * 0.21;
      if (marca !== "\u0327" && !acentoPax) {
        const mw = Math.max(8, Math.ceil(largura + 8));
        const mh = Math.max(8, Math.ceil(hMarca + 8));
        const amostra = novoCanvas(mw, mh);
        const ac = amostra.getContext("2d")!;
        desenharMarca(ac, marca, fonte, mw / 2, 4, largura, hMarca);
        const alfaMarca = ac.getImageData(0, 0, mw, mh).data;
        const esquerda = Math.round(centro - mw / 2);
        for (let tentativa = 0; tentativa < 25; tentativa++) {
          const cima = Math.round(y - 4);
          if (esquerda < 0 || cima < 0 || esquerda + mw > W || cima + mh > H) break;
          const alfaLetras = destino.getImageData(esquerda, cima, mw, mh).data;
          let colide = false;
          for (let py = 2; py < mh - 2 && !colide; py++) {
            for (let px = 2; px < mw - 2 && !colide; px++) {
              if (alfaMarca[(py * mw + px) * 4 + 3] <= 64) continue;
              for (let dy = -2; dy <= 2 && !colide; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                  if (alfaLetras[((py + dy) * mw + px + dx) * 4 + 3] > 64) { colide = true; break; }
                }
              }
            }
          }
          if (!colide) break;
          y -= Math.max(1, alturaLetra * 0.018);
        }
      }
      desenharMarca(destino, marca, fonte, centro, y, largura, hMarca, inclina, espessuraH, !ehA);
    }
  }
  for (const desenho of desenhosPorFonte.values()) originalCtx.drawImage(desenho, 0, 0);

  const acabamento = normalizarAcabamento(o.acabamento);
  let arte: HTMLCanvasElement;
  if (acabamento === "original") {
    arte = desenhoOriginal;
  } else if (acabamento === "preto" || acabamento === "cor") {
    arte = preencherMascaraPlana(
      [...desenhosPorFonte.values()],
      acabamento === "preto" ? "#111111" : (o.cor ?? "#b8860b"),
      W,
      H,
    );
  } else if (ehMetal(acabamento)) {
    arte = renderizarMaterialMetalico(desenhoOriginal, acabamento);
  } else {
    throw new Error(`Font Packs: acabamento não suportado (${acabamento})`);
  }
  const saida = novoCanvas(W, H);
  const sc = saida.getContext("2d")!;
  if (o.fundo !== "transparente") {
    sc.fillStyle = o.fundo === "branco" ? "#ffffff" : "#000000";
    sc.fillRect(0, 0, W, H);
  }
  const cursiva = desenhosPorFonte.get("cursiva");
  if (cursiva && acabamento !== "preto" && acabamento !== "cor") {
    // Realce claro no escuro e sombra curta no claro; transparente leva ambos.
    if (o.fundo !== "branco") {
      sc.save();
      sc.globalAlpha = o.fundo === "preto" ? 0.22 : 0.13;
      sc.shadowColor = "#fff1c8";
      sc.shadowBlur = altura * 0.025;
      sc.drawImage(cursiva, -altura * 0.006, -altura * 0.006);
      sc.restore();
    }
    if (o.fundo !== "preto") {
      sc.save();
      sc.shadowColor = "rgba(35, 22, 10, 0.40)";
      sc.shadowBlur = altura * 0.025;
      sc.shadowOffsetX = altura * 0.012;
      sc.shadowOffsetY = altura * 0.014;
      sc.drawImage(cursiva, 0, 0);
      sc.restore();
    }
  }
  sc.drawImage(arte, 0, 0);
  return saida;
}

function preencherMascaraPlana(
  desenhos: HTMLCanvasElement[],
  cor: string,
  largura: number,
  altura: number,
): HTMLCanvasElement {
  const mascara = novoCanvas(largura, altura);
  const mascaraCtx = mascara.getContext("2d")!;
  for (const desenho of desenhos) mascaraCtx.drawImage(desenho, 0, 0);
  const resultado = novoCanvas(largura, altura);
  const ctx = resultado.getContext("2d")!;
  ctx.fillStyle = cor;
  ctx.fillRect(0, 0, largura, altura);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(mascara, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  return resultado;
}
