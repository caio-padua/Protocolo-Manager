// ETAPA 3 — LEITURA DAS FOTOS REAIS do cliente (grupo "Dentes e gengiva"). Nada é inventado: foto sem vista confirmada NÃO é lida; foto ilegível é contada como não lida, com o motivo.
// Daqui sai a PALETA REAL (cor mediana do esmalte e da gengiva ao redor dos dentes, nas fotos) que passa a pedir a cor à pintura no lugar das cores fixas do código.
// Limite declarado: a foto não está alinhada ao STL (não existe registro foto->STL), então a foto dá COR e proporção de tecido, nunca a posição de cada triângulo.
import { createHash } from "node:crypto";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { sql } from "drizzle-orm";
import { formatoDaImagem, GRUPOS_FOTOS } from "../odonto/fotos-clinicas";
import type { ArmazenamentoOdonto, Executor } from "../odonto/odonto-servico";
import { CORES_PINTURA } from "./pintura-ia";
import { classificarPixel, saturacaoDoTom, TECIDO } from "./pintura-classificar";

export const VISTAS_DENTES_GENGIVA: readonly string[] = GRUPOS_FOTOS.find((g) => g.id === "dentes-gengiva")!.vistas.map((v) => v.id);
/** Vistas que entram na PALETA: intraorais (lateral e oclusal), onde o pixel de cor gengival é gengiva. A frontal com lábios e dedos é lida e listada, mas fica fora da paleta:
 *  nas 6 fotos reais de lábio rebaixado a "gengiva" medida deu #7D5250 a #946A65 (lábio na sombra) contra #E0877E a #EF9A8B nas fotos intraorais. */
export const VISTAS_NA_PALETA: readonly string[] = ["lateral-direita", "lateral-esquerda", "oclusal-superior", "oclusal-inferior"];
const RAIO_ANEL_GENGIVA_PX = 24; // gengiva = pixel de cor gengival a até 24 px de esmalte (a 1600 px de largura)
const hex = (c: [number, number, number]) => `#${c.map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
const mediana = (v: number[]) => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };

export interface FotoLida {
  exameId: number; vista: string; caminho: string; lida: boolean; motivo: string | null; sha256: string | null; formato: string | null; largura: number | null; altura: number | null;
  pixelsEsmalte: number; pixelsGengivaPerto: number; corEsmalte: string | null; corGengiva: string | null; naPaleta?: boolean; motivoForaPaleta?: string | null;
}
export interface PaletaReal { toothColor: string; gumColor: string; fotosUsadas: number; pixelsEsmalte: number; pixelsGengiva: number; aviso: string }
export interface FotosReais { /** até 3 fotos lidas, em bytes, para servir de referência de cor à pintura (nunca gravadas nem devolvidas à tela) */ referencias: Array<{ bytes: Buffer; mime: string }>; fotos: FotoLida[]; lidas: number; naoLidas: number; semVistaNaoUsadas: number[]; paleta: PaletaReal | null }

export function analisarPixels(rgba: Uint8Array, w: number, h: number, sat = saturacaoDoTom(CORES_PINTURA.toothColor)): { pixelsEsmalte: number; pixelsGengivaPerto: number; esmalte: [number, number, number][]; gengiva: [number, number, number][] } {
  const cls = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) cls[i] = classificarPixel(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!, sat);
  // distância ao esmalte por duas passadas (aproximação em "caixa" de 1 px por passo, suficiente para um anel de 24 px)
  const INF = 1e6, dist = new Float32Array(w * h).fill(INF);
  for (let i = 0; i < w * h; i++) if (cls[i] === TECIDO.esmalte) dist[i] = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let d = dist[i]!; if (x > 0) d = Math.min(d, dist[i - 1]! + 1); if (y > 0) d = Math.min(d, dist[i - w]! + 1); dist[i] = d; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let d = dist[i]!; if (x < w - 1) d = Math.min(d, dist[i + 1]! + 1); if (y < h - 1) d = Math.min(d, dist[i + w]! + 1); dist[i] = d; }
  const esmalte: [number, number, number][] = [], gengiva: [number, number, number][] = []; let ne = 0, ng = 0;
  const passo = 3; // amostra 1 em cada 3x3 pixels: a mediana não muda e a memória fica pequena
  for (let y = 0; y < h; y += passo) for (let x = 0; x < w; x += passo) {
    const i = y * w + x, c: [number, number, number] = [rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!];
    if (cls[i] === TECIDO.esmalte) { ne++; esmalte.push(c); } else if (cls[i] === TECIDO.gengiva && dist[i]! <= RAIO_ANEL_GENGIVA_PX) { ng++; gengiva.push(c); }
  }
  return { pixelsEsmalte: ne, pixelsGengivaPerto: ng, esmalte, gengiva };
}
const corMediana = (px: [number, number, number][]): [number, number, number] | null => px.length ? [mediana(px.map((p) => p[0])), mediana(px.map((p) => p[1])), mediana(px.map((p) => p[2]))] : null;

export async function lerFotosDentesGengiva(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, clientId: number): Promise<FotosReais> {
  const r = await exec(sql`SELECT x.id, x.subtipo, x.storage_path FROM odonto_exames x WHERE x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo'
    AND x.subtipo IN (${sql.join(VISTAS_DENTES_GENGIVA.map((v) => sql`${v}`), sql`, `)}) ORDER BY x.id`);
  const sem = await exec(sql`SELECT x.id FROM odonto_exames x WHERE x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo' AND x.subtipo IS NULL ORDER BY x.id`);
  const referencias: Array<{ bytes: Buffer; mime: string }> = [];
  const fotos: FotoLida[] = [], todosE: [number, number, number][] = [], todosG: [number, number, number][] = [];
  for (const row of r.rows as Array<{ id: number; subtipo: string; storage_path: string }>) {
    const base: FotoLida = { exameId: Number(row.id), vista: row.subtipo, caminho: row.storage_path, lida: false, motivo: null, sha256: null, formato: null, largura: null, altura: null, pixelsEsmalte: 0, pixelsGengivaPerto: 0, corEsmalte: null, corGengiva: null };
    try {
      const bytes = await arm.ler(row.storage_path); base.sha256 = createHash("sha256").update(bytes).digest("hex");
      const fmt = formatoDaImagem(bytes); base.formato = fmt;
      let w: number, h: number, data: Uint8Array;
      if (fmt === "jpg") { const d = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 512 }); w = d.width; h = d.height; data = d.data; }
      else if (fmt === "png") { const d = PNG.sync.read(bytes); w = d.width; h = d.height; data = d.data; }
      else { fotos.push({ ...base, motivo: fmt === "webp" ? "WebP: sem leitor neste servidor" : "formato de imagem não reconhecido" }); continue; }
      const a = analisarPixels(data, w, h), ce = corMediana(a.esmalte), cg = corMediana(a.gengiva);
      const naPaleta = VISTAS_NA_PALETA.includes(row.subtipo);
      if (naPaleta) { if (referencias.length < 3) referencias.push({ bytes, mime: fmt === "png" ? "image/png" : "image/jpeg" }); todosE.push(...a.esmalte); todosG.push(...a.gengiva); }
      fotos.push({ ...base, naPaleta, motivoForaPaleta: naPaleta ? null : "vista com lábios e dedos: o medidor de gengiva pega lábio na sombra", lida: true, largura: w, altura: h, pixelsEsmalte: a.pixelsEsmalte, pixelsGengivaPerto: a.pixelsGengivaPerto, corEsmalte: ce ? hex(ce) : null, corGengiva: cg ? hex(cg) : null });
    } catch (e) { fotos.push({ ...base, motivo: `falha ao ler: ${String((e as Error)?.message ?? e).slice(0, 120)}` }); }
  }
  const ce = corMediana(todosE), cg = corMediana(todosG), lidasPaleta = fotos.filter((f) => f.lida && f.naPaleta), lidas = fotos.filter((f) => f.lida);
  const paleta: PaletaReal | null = ce && cg && lidasPaleta.length ? { toothColor: hex(ce), gumColor: hex(cg), fotosUsadas: lidasPaleta.length, pixelsEsmalte: lidasPaleta.reduce((s, f) => s + f.pixelsEsmalte, 0), pixelsGengiva: lidasPaleta.reduce((s, f) => s + f.pixelsGengivaPerto, 0),
    aviso: "Cor mediana das fotos reais; a gengiva é estimada pelos pixels de cor gengival a até 24 px de esmalte e pode incluir parte do lábio. As fotos não estão alinhadas ao STL: dão cor, não posição." } : null;
  return { referencias, fotos, lidas: lidas.length, naoLidas: fotos.length - lidas.length, semVistaNaoUsadas: (sem.rows as Array<{ id: number }>).map((x) => Number(x.id)), paleta };
}

/** Fotos SEM vista (ex.: pacote do WhatsApp de 19/12/2026): medidas por caminho só para INFORMAR (cor do esmalte e da gengiva por foto). Nunca entram na paleta nem na pintura: a vista não foi confirmada por humano. */
export async function medirFotosSemVista(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, clientId: number): Promise<FotoLida[]> {
  const r = await exec(sql`SELECT x.id, x.storage_path FROM odonto_exames x WHERE x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND x.categoria = 'photo' AND x.subtipo IS NULL ORDER BY x.id`);
  const fotos: FotoLida[] = [];
  for (const row of r.rows as Array<{ id: number; storage_path: string }>) {
    const base: FotoLida = { exameId: Number(row.id), vista: "sem vista confirmada", caminho: row.storage_path, lida: false, motivo: null, sha256: null, formato: null, largura: null, altura: null, pixelsEsmalte: 0, pixelsGengivaPerto: 0, corEsmalte: null, corGengiva: null };
    try {
      const bytes = await arm.ler(row.storage_path); base.sha256 = createHash("sha256").update(bytes).digest("hex");
      const fmt = formatoDaImagem(bytes); base.formato = fmt;
      if (fmt !== "jpg") { fotos.push({ ...base, motivo: "formato sem leitor neste servidor" }); continue; }
      const d = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 512 });
      const a = analisarPixels(d.data, d.width, d.height), ce = corMediana(a.esmalte), cg = corMediana(a.gengiva);
      fotos.push({ ...base, lida: true, largura: d.width, altura: d.height, pixelsEsmalte: a.pixelsEsmalte, pixelsGengivaPerto: a.pixelsGengivaPerto, corEsmalte: ce ? hex(ce) : null, corGengiva: cg ? hex(cg) : null });
    } catch (e) { fotos.push({ ...base, motivo: `falha ao ler: ${String((e as Error)?.message ?? e).slice(0, 120)}` }); }
  }
  return fotos;
}
