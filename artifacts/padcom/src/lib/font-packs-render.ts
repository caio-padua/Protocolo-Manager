// Motor de renderizacao do Font Packs: escreve um texto numa fonte (PAX geometrica ou cursiva)
// com um dos acabamentos e um fundo. Tudo em canvas: o PNG exportado tem bordas suaves (anti-serrilhado)
// e, no fundo transparente, canal alfa real.
export type FontePack = "pax" | "cursiva";
export type Acabamento = "original" | "preto" | "cor" | "aco-suave" | "aco-realce" | "aco-polido";
export type FundoPack = "branco" | "preto" | "transparente";

export interface OpcoesRender {
  texto: string;
  fonte: FontePack;
  acabamento: Acabamento;
  cor: string;
  fundo: FundoPack;
  /** altura base da letra em pixels (multiplicada por escala). */
  tamanho?: number;
  escala?: number;
}

export const FAMILIAS: Record<FontePack, { css: string; peso: string; espaco: number }> = {
  pax: { css: "Michroma", peso: "700", espaco: 0.06 },
  cursiva: { css: "Pinyon Script", peso: "400", espaco: 0.01 },
};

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

export function renderizarFont(o: OpcoesRender): HTMLCanvasElement {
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
const cachePaco = new Map<FontePack, Promise<{ meta: PacoMeta; imgs: Map<string, HTMLImageElement> }>>();

function carregarPaco(fonte: FontePack) {
  let p = cachePaco.get(fonte);
  if (!p) {
    const base = `${import.meta.env.BASE_URL}font-packs/${fonte}/`;
    p = fetch(`${base}meta.json`).then(async (r) => {
      if (!r.ok) throw new Error(`Font Packs: falha ao ler ${fonte}/meta.json (${r.status})`);
      const meta = (await r.json()) as PacoMeta;
      const imgs = new Map<string, HTMLImageElement>();
      await Promise.all(Object.entries(meta.glifos).map(([ch, g]) => new Promise<void>((ok, err) => {
        const im = new Image();
        im.onload = () => { imgs.set(ch, im); ok(); };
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

/** Letras que existem no pacote (o pacote PAX so tem maiusculas). */
export function normalizarTexto(texto: string, fonte: FontePack): string {
  const t = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return fonte === "pax" ? t.toUpperCase() : t;
}

export async function renderizarOriginal(o: { texto: string; fonte: FontePack; fundo: FundoPack }): Promise<HTMLCanvasElement> {
  const { meta, imgs } = await carregarPaco(o.fonte);
  const escala = o.fonte === "pax" ? 1.4 : 3;
  const gap = (o.fonte === "pax" ? 14 : -4) * escala;
  const espaco = (o.fonte === "pax" ? 70 : 22) * escala;
  const pad = meta.pad;
  const itens: Array<{ im: HTMLImageElement; g: GlifoMeta; x: number }> = [];
  let x = 0;
  for (const ch of normalizarTexto(o.texto, o.fonte)) {
    if (ch === " ") { x += espaco; continue; }
    const g = meta.glifos[ch];
    const im = imgs.get(ch);
    if (!g || !im) continue; // sem letra no pacote: ignora (a tela avisa)
    itens.push({ im, g, x: x - pad * escala });
    x += (g.w - 2 * pad) * escala + gap;
  }
  const margem = 60 * escala;
  const base = 230 * escala + margem; // linha de base; letras sobem acima, descidas vao abaixo
  const W = Math.max(40, Math.ceil(x - gap + margem * 2));
  const H = Math.ceil(base + 140 * escala + margem);
  const c = novoCanvas(W, H);
  const ctx = c.getContext("2d")!;
  if (o.fundo !== "transparente") { ctx.fillStyle = o.fundo === "branco" ? "#ffffff" : "#000000"; ctx.fillRect(0, 0, W, H); }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  for (const { im, g, x: gx } of itens) {
    const topo = base + (g.dy + pad - g.h) * escala;
    ctx.drawImage(im, margem + gx, topo, g.w * escala, g.h * escala);
  }
  return c;
}
