// PAX PINTURA DA ARCADA (25/12/2026) — passo 1: renderizar vistas do STL REAL com um "buffer de identidade" (cada pixel sabe qual triângulo o gerou).
// Porta a ideia do Lovable (ArchPaint + scan-capture): a IA recebe a foto-render e o mapa por dente; depois a cor pintada volta para os triângulos pelo buffer de identidade.
// Puro: sem rede, sem banco, sem IA. A malha original nunca é alterada.
import { PNG } from "pngjs";
import type { MalhaLida } from "../odonto/segmentacao-arcada";

/** Tamanho em que o modelo de imagem trabalha (mesmo valor do Lovable: paint-frame.ts). */
export const TAMANHO_PINTURA = { largura: 1536, altura: 1024 } as const;
type V3 = [number, number, number];

export interface VistaDef { id: string; rotulo: string; yawGraus: number; oclusal: boolean }
/** Vistas nominais: a lateralidade (direita/esquerda do paciente) NÃO é determinável pelo STL, por isso os rótulos são "a" e "b". */
export const VISTAS_PINTURA: readonly VistaDef[] = [
  { id: "frente", rotulo: "Frente", yawGraus: 0, oclusal: false },
  { id: "obliqua-a", rotulo: "Oblíqua 45 graus (lado A)", yawGraus: 45, oclusal: false },
  { id: "obliqua-b", rotulo: "Oblíqua 45 graus (lado B)", yawGraus: -45, oclusal: false },
  { id: "oclusal", rotulo: "Oclusal (vista por baixo da arcada superior)", yawGraus: 0, oclusal: true },
];

export interface VistaRenderizada {
  vista: VistaDef; largura: number; altura: number;
  /** triângulo+1 por pixel (0 = fundo) */ ids: Int32Array;
  fotoPng: Buffer; mapaPng: Buffer;
  /** quantos pixels têm triângulo */ pixelsCobertos: number;
}

const FUNDO: [number, number, number] = [10, 22, 52];
const CINZA_GENGIVA: [number, number, number] = [128, 128, 128];
/** Cores planas e bem separadas, uma por dente do separador automático (índice 1..N). */
const PALETA: Array<[number, number, number]> = [[230, 60, 60], [60, 180, 75], [255, 225, 25], [0, 130, 200], [245, 130, 48], [145, 30, 180], [70, 240, 240], [240, 50, 230], [210, 245, 60], [250, 190, 212], [0, 128, 128], [220, 190, 255], [170, 110, 40], [255, 250, 200], [128, 0, 0], [170, 255, 195]];

function base(v: VistaDef): { direita: V3; cima: V3; frente: V3 } {
  if (v.oclusal) return { frente: [0, 0, 1], cima: [0, 1, 0], direita: [-1, 0, 0] };
  const t = (v.yawGraus * Math.PI) / 180;
  return { frente: [Math.sin(t), Math.cos(t), 0], direita: [Math.cos(t), -Math.sin(t), 0], cima: [0, 0, 1] };
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Renderiza uma vista ortográfica do STL.
 * @param dentePorTriangulo índice do dente do separador automático por triângulo (0 = gengiva/nenhum); só colore o mapa por dente.
 */
export function renderizarVista(m: MalhaLida, vista: VistaDef, dentePorTriangulo: Uint8Array | null): VistaRenderizada {
  const W = TAMANHO_PINTURA.largura, H = TAMANHO_PINTURA.altura, { direita, cima, frente } = base(vista);
  const n = m.n, p = m.pos;
  let cx = 0, cy = 0, cz = 0; const nv = n * 3;
  for (let i = 0; i < nv; i++) { cx += p[i * 3]!; cy += p[i * 3 + 1]!; cz += p[i * 3 + 2]!; }
  const c: V3 = [cx / nv, cy / nv, cz / nv];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < nv; i++) { const q: V3 = [p[i * 3]! - c[0], p[i * 3 + 1]! - c[1], p[i * 3 + 2]! - c[2]], sx = dot(q, direita), sy = dot(q, cima); if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy; }
  const escala = Math.min((W * 0.92) / (x1 - x0), (H * 0.92) / (y1 - y0)), ox = W / 2 - ((x0 + x1) / 2) * escala, oy = H / 2 + ((y0 + y1) / 2) * escala;
  const ids = new Int32Array(W * H), prof = new Float32Array(W * H).fill(Infinity), claro = new Float32Array(W * H);
  const sx = new Float64Array(3), sy = new Float64Array(3), sz = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    const o = i * 9;
    for (let k = 0; k < 3; k++) { const q: V3 = [p[o + k * 3]! - c[0], p[o + k * 3 + 1]! - c[1], p[o + k * 3 + 2]! - c[2]]; sx[k] = dot(q, direita) * escala + ox; sy[k] = oy - dot(q, cima) * escala; sz[k] = dot(q, frente); }
    const ux = p[o + 3]! - p[o]!, uy = p[o + 4]! - p[o + 1]!, uz = p[o + 5]! - p[o + 2]!, vx = p[o + 6]! - p[o]!, vy = p[o + 7]! - p[o + 1]!, vz = p[o + 8]! - p[o + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-12) continue; nx /= l; ny /= l; nz /= l;
    const face = nx * frente[0] + ny * frente[1] + nz * frente[2]; if (face > 0.02) continue; // de costas para a câmera
    const luz = 0.35 + 0.65 * Math.min(1, -face);
    const minx = Math.max(0, Math.floor(Math.min(sx[0]!, sx[1]!, sx[2]!))), maxx = Math.min(W - 1, Math.ceil(Math.max(sx[0]!, sx[1]!, sx[2]!)));
    const miny = Math.max(0, Math.floor(Math.min(sy[0]!, sy[1]!, sy[2]!))), maxy = Math.min(H - 1, Math.ceil(Math.max(sy[0]!, sy[1]!, sy[2]!)));
    const den = (sy[1]! - sy[2]!) * (sx[0]! - sx[2]!) + (sx[2]! - sx[1]!) * (sy[0]! - sy[2]!); if (Math.abs(den) < 1e-9) continue;
    for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
      const px = x + 0.5, py = y + 0.5;
      const a = ((sy[1]! - sy[2]!) * (px - sx[2]!) + (sx[2]! - sx[1]!) * (py - sy[2]!)) / den, b = ((sy[2]! - sy[0]!) * (px - sx[2]!) + (sx[0]! - sx[2]!) * (py - sy[2]!)) / den, g = 1 - a - b;
      if (a < -1e-4 || b < -1e-4 || g < -1e-4) continue;
      const z = a * sz[0]! + b * sz[1]! + g * sz[2]!, q = y * W + x;
      if (z < prof[q]!) { prof[q] = z; ids[q] = i + 1; claro[q] = luz; }
    }
  }
  const foto = new PNG({ width: W, height: H }), mapa = new PNG({ width: W, height: H }); let cobertos = 0;
  for (let q = 0; q < W * H; q++) {
    const id = ids[q]!, o = q * 4;
    if (id === 0) { foto.data[o] = FUNDO[0]; foto.data[o + 1] = FUNDO[1]; foto.data[o + 2] = FUNDO[2]; mapa.data[o] = FUNDO[0]; mapa.data[o + 1] = FUNDO[1]; mapa.data[o + 2] = FUNDO[2]; foto.data[o + 3] = 255; mapa.data[o + 3] = 255; continue; }
    cobertos++; const L = claro[q]!, tom = Math.round(60 + 175 * L);
    foto.data[o] = tom; foto.data[o + 1] = tom; foto.data[o + 2] = Math.round(tom * 0.97); foto.data[o + 3] = 255;
    const d = dentePorTriangulo ? dentePorTriangulo[id - 1]! : 0, cor = d === 0 ? CINZA_GENGIVA : PALETA[(d - 1) % PALETA.length]!;
    mapa.data[o] = cor[0]; mapa.data[o + 1] = cor[1]; mapa.data[o + 2] = cor[2]; mapa.data[o + 3] = 255;
  }
  return { vista, largura: W, altura: H, ids, fotoPng: PNG.sync.write(foto), mapaPng: PNG.sync.write(mapa), pixelsCobertos: cobertos };
}
