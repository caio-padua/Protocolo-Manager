// Motor de renderizacao do Font Packs: escreve um texto numa fonte (PAX geometrica ou cursiva)
// com um dos acabamentos e um fundo. Tudo em canvas: o PNG exportado tem bordas suaves (anti-serrilhado)
// e, no fundo transparente, canal alfa real.
export type FontePack = "pax" | "cursiva";
export type Acabamento = "preto" | "cor" | "aco-suave" | "aco-realce" | "aco-polido";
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
