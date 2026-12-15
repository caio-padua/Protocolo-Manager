// FIXTURE SINTÉTICA do protótipo de interface (Etapa 0). NÃO é arcada de cliente, NÃO vem de exame
// e NÃO representa anatomia: as medidas abaixo são arbitrárias, escolhidas só para a tela ter 32
// objetos distintos com número FDI (padrão internacional de numeração dos dentes) para clicar.
// Função pura e determinística: sem sorteio, sem relógio. A mesma entrada gera sempre os mesmos bytes.

export type ArcadaSintetica = "superior" | "inferior";

/** Quadrantes FDI: 1 = superior direito, 2 = superior esquerdo, 3 = inferior esquerdo, 4 = inferior direito. */
export const FDI_POR_QUADRANTE: Readonly<Record<1 | 2 | 3 | 4, readonly number[]>> = {
  1: [18, 17, 16, 15, 14, 13, 12, 11],
  2: [21, 22, 23, 24, 25, 26, 27, 28],
  3: [31, 32, 33, 34, 35, 36, 37, 38],
  4: [48, 47, 46, 45, 44, 43, 42, 41],
};
export const QUADRANTE_ROTULO: Readonly<Record<1 | 2 | 3 | 4, string>> = {
  1: "Superior direito", 2: "Superior esquerdo", 3: "Inferior esquerdo", 4: "Inferior direito",
};
export const FDI_TODOS: readonly number[] = [
  ...FDI_POR_QUADRANTE[1], ...FDI_POR_QUADRANTE[2], ...FDI_POR_QUADRANTE[3], ...FDI_POR_QUADRANTE[4],
];

export const fdiValido = (n: number): boolean => FDI_TODOS.includes(n);
export const arcadaDoFdi = (fdi: number): ArcadaSintetica => (Math.floor(fdi / 10) <= 2 ? "superior" : "inferior");

export interface DenteSintetico { fdi: number; arcada: ArcadaSintetica; posicoes: Float32Array }
export interface ArcadaSinteticaCompleta {
  dentes: DenteSintetico[];
  gengiva: Record<ArcadaSintetica, Float32Array>;
}

/** Largura ilustrativa (mm da fixture, sem valor anatômico) pela posição 1 a 8 dentro do quadrante. */
const LARGURA_POR_POSICAO = [8, 6.5, 7.5, 7, 7, 10, 9.5, 9] as const;
const ALTURA_COROA = 9;
const FOLGA_ENTRE_ARCADAS = 2;
const CURVATURA = 34; // y = x² / CURVATURA - FUNDO
const FUNDO = 22;
const LONGITUDE_SEGMENTOS = 14;
const LATITUDE_ANEIS = 8;
const GENGIVA_SEGMENTOS = 64;

type V3 = readonly [number, number, number];

const yDaCurva = (x: number): number => (x * x) / CURVATURA - FUNDO;
const inclinacao = (x: number): number => (2 * x) / CURVATURA;

/** Tabela comprimento de arco -> x, por soma numérica (passo 0,01), para posicionar cada dente pela largura. */
function tabelaArco(): { s: Float64Array; passo: number } {
  const passo = 0.01;
  const n = Math.round(70 / passo);
  const s = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const x = (i - 0.5) * passo;
    s[i] = s[i - 1]! + passo * Math.sqrt(1 + inclinacao(x) ** 2);
  }
  return { s, passo };
}
const TABELA = tabelaArco();
function xDoArco(arco: number): number {
  const { s, passo } = TABELA;
  let lo = 0; let hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m]! < arco) lo = m; else hi = m; }
  const frac = (arco - s[lo]!) / Math.max(1e-12, s[hi]! - s[lo]!);
  return (lo + frac) * passo;
}

function orientarParaFora(tri: number[]): Float32Array {
  // volume com sinal pela soma dos tetraedros com a origem; negativo = faces viradas para dentro.
  let v = 0;
  for (let i = 0; i < tri.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = tri.slice(i, i + 9) as [number, number, number, number, number, number, number, number, number];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  const out = new Float32Array(tri.length);
  for (let i = 0; i < tri.length; i += 9) {
    const t = tri.slice(i, i + 9);
    const ordem = v < 0 ? [0, 1, 2, 6, 7, 8, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6, 7, 8];
    ordem.forEach((k, j) => { out[i + j] = t[k]!; });
  }
  return out;
}

function esferoide(centro: V3, tangente: readonly [number, number], largura: number, profundidade: number, altura: number): Float32Array {
  const [tx, ty] = tangente;
  const nx = -ty; const ny = tx; // normal no plano (+90 graus): proprio, sem espelhamento
  const ponto = (lon: number, lat: number): V3 => {
    const phi = (lat / LATITUDE_ANEIS) * Math.PI; // 0 = polo de cima, pi = polo de baixo
    const th = (lon / LONGITUDE_SEGMENTOS) * 2 * Math.PI;
    const lx = (largura / 2) * Math.sin(phi) * Math.cos(th);
    const ly = (profundidade / 2) * Math.sin(phi) * Math.sin(th);
    const lz = (altura / 2) * Math.cos(phi);
    return [centro[0] + lx * tx + ly * nx, centro[1] + lx * ty + ly * ny, centro[2] + lz];
  };
  const tri: number[] = [];
  const poe = (a: V3, b: V3, c: V3) => tri.push(...a, ...b, ...c);
  for (let lat = 0; lat < LATITUDE_ANEIS; lat++) {
    for (let lon = 0; lon < LONGITUDE_SEGMENTOS; lon++) {
      const a = ponto(lon, lat); const b = ponto(lon + 1, lat); const c = ponto(lon + 1, lat + 1); const d = ponto(lon, lat + 1);
      if (lat === 0) poe(a, c, d);
      else if (lat === LATITUDE_ANEIS - 1) poe(a, b, c);
      else { poe(a, b, c); poe(a, c, d); }
    }
  }
  return orientarParaFora(tri);
}

function gengivaDaArcada(arcada: ArcadaSintetica, xMax: number): Float32Array {
  const sinal = arcada === "superior" ? 1 : -1;
  const zBase = sinal * (FOLGA_ENTRE_ARCADAS / 2 + ALTURA_COROA * 0.55);
  const zTopo = sinal * (FOLGA_ENTRE_ARCADAS / 2 + ALTURA_COROA + 5);
  const meia = 4.4;
  const secao = (i: number): { fora: [V3, V3]; dentro: [V3, V3] } => {
    const x = -xMax + (2 * xMax * i) / GENGIVA_SEGMENTOS;
    const y = yDaCurva(x);
    const m = Math.hypot(1, inclinacao(x));
    const tx = 1 / m; const ty = inclinacao(x) / m;
    const nx = -ty; const ny = tx;
    return {
      fora: [[x - nx * meia, y - ny * meia, zBase], [x - nx * meia, y - ny * meia, zTopo]],
      dentro: [[x + nx * meia, y + ny * meia, zBase], [x + nx * meia, y + ny * meia, zTopo]],
    };
  };
  const tri: number[] = [];
  const poe = (a: V3, b: V3, c: V3) => tri.push(...a, ...b, ...c);
  const quad = (a: V3, b: V3, c: V3, d: V3) => { poe(a, b, c); poe(a, c, d); };
  for (let i = 0; i < GENGIVA_SEGMENTOS; i++) {
    const p = secao(i); const q = secao(i + 1);
    quad(p.fora[0], q.fora[0], q.fora[1], p.fora[1]);
    quad(p.dentro[0], p.dentro[1], q.dentro[1], q.dentro[0]);
    quad(p.fora[1], q.fora[1], q.dentro[1], p.dentro[1]);
    quad(p.fora[0], p.dentro[0], q.dentro[0], q.fora[0]);
  }
  const ini = secao(0); const fim = secao(GENGIVA_SEGMENTOS);
  quad(ini.fora[0], ini.fora[1], ini.dentro[1], ini.dentro[0]);
  quad(fim.fora[0], fim.dentro[0], fim.dentro[1], fim.fora[1]);
  return orientarParaFora(tri);
}

/** Gera as 32 posições FDI e as duas gengivas. Determinístico. */
export function gerarArcadaSintetica(): ArcadaSinteticaCompleta {
  const dentes: DenteSintetico[] = [];
  let xMaxSup = 0; let xMaxInf = 0;
  for (const quadrante of [1, 2, 3, 4] as const) {
    const lado = quadrante === 1 || quadrante === 4 ? -1 : 1;
    const arcada: ArcadaSintetica = quadrante <= 2 ? "superior" : "inferior";
    const sinal = arcada === "superior" ? 1 : -1;
    let acumulado = 0;
    for (let pos = 1; pos <= 8; pos++) {
      const largura = LARGURA_POR_POSICAO[pos - 1]!;
      const meio = acumulado + largura / 2;
      acumulado += largura;
      const xAbs = xDoArco(meio);
      const x = lado * xAbs;
      const y = yDaCurva(x);
      const m = Math.hypot(1, inclinacao(x));
      const tangente: [number, number] = [1 / m, inclinacao(x) / m];
      const profundidade = Math.min(10, Math.max(6.5, largura * 0.85));
      const zc = sinal * (FOLGA_ENTRE_ARCADAS / 2 + ALTURA_COROA / 2);
      const fdi = quadrante * 10 + pos;
      dentes.push({ fdi, arcada, posicoes: esferoide([x, y, zc], tangente, largura, profundidade, ALTURA_COROA) });
      if (arcada === "superior") xMaxSup = Math.max(xMaxSup, xAbs + largura / 2); else xMaxInf = Math.max(xMaxInf, xAbs + largura / 2);
    }
  }
  dentes.sort((a, b) => FDI_TODOS.indexOf(a.fdi) - FDI_TODOS.indexOf(b.fdi));
  return { dentes, gengiva: { superior: gengivaDaArcada("superior", xMaxSup), inferior: gengivaDaArcada("inferior", xMaxInf) } };
}

/** Une várias malhas (cada uma já em triângulos soltos) numa só, na ordem dada. */
export function unirMalhas(partes: ReadonlyArray<Float32Array>): Float32Array {
  const total = partes.reduce((s, p) => s + p.length, 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

/** Malha completa de uma arcada: gengiva primeiro, depois os dentes na ordem FDI. É o que vira o STL. */
export function malhaDaArcada(a: ArcadaSinteticaCompleta, arcada: ArcadaSintetica): Float32Array {
  return unirMalhas([a.gengiva[arcada], ...a.dentes.filter((d) => d.arcada === arcada).map((d) => d.posicoes)]);
}
