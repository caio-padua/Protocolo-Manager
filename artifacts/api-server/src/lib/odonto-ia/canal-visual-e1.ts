// PX-E1-24F: canal visual da rodada. TUDO sintético e gerado NO SERVIDOR (nenhum upload, nenhum dado de paciente):
//   1) fotos sintéticas (PNG) com defeito em um dente, ruído e oclusão controlados por semente fixa;
//   2) peça sintética (STL e GLB dos 4 estágios), gravada e REABERTA pelo próprio leitor do servidor antes de qualquer medida;
//   3) o motor mede a peça reaberta (dimensão, volume, fechamento, distância entre superfícies, cobertura por dente, pontos reservados);
//   4) reprojeção da peça reaberta (silhueta, com a pose validada) para o auditor;
//   5) pose rígida validada no servidor (ortonormal, determinante +1, lastro com resíduo calculado aqui; nada de "confirmed" autodeclarado).
// Nada aqui chama IA, banco ou rede. A decisão final é sempre humana; nenhuma rotina daqui libera fabricação.
import { createHash } from "node:crypto";
import { PNG } from "pngjs";
import { paraGlb } from "../odonto-4d/glb";
import { lerGlb } from "../odonto/glb-leitura";
import { inspecionarStl } from "../odonto/stl-sem-cor";
import { triangulosDoStl } from "../odonto/espessura-stl";
import { compararSuperficies, distanciaPontosAoAlvo } from "../odonto/distancia-superficies";
import { analisarIntegridade } from "../odonto/integridade-malha";
import { conferirParticao } from "../odonto/particao-glb2";
import { cascaUnica } from "../odonto/peca-unica";
import { duasCamadas } from "./duas-camadas";
import { conferirLastro, validarPoseRigida } from "../odonto/pose-rigida";
import { hashDe } from "../odonto/manifesto-tipos";

type V3 = [number, number, number];
type Tri = [V3, V3, V3];
export interface Anexo { id: string; mime: "image/png"; bytes: Buffer; sha256: string; formato: "png" }
export interface MetricaDente { mediaMm: number; p95Mm: number; coberturaPct: number; pontosReservados: number; pontosReservadosPerdidos: number }
export interface ContagemArquivos { stlGerados: number; stlReabertos: number; glbGerados: number; glbReabertos: number }
export interface VarianteVisual {
  /** Dente onde o defeito sintético aparece na foto (11 ou 21). */ defeitoFdi: 11 | 21;
  /** 0 a 1: amplitude do ruído por pixel. */ ruido: number;
  /** Bloco cinza de oclusão na foto. */ oclusao: boolean;
  /** Se informado, a alteração vale só para este dente (comparação por dente). */ pecaAlteradaFdi?: number;
  /** Mexe num vértice INTERIOR da peça do STL4 e do GLB4 sem mudar rótulos nem nomes (teste de envelope). */ pecaAlterada?: boolean;
  /** Versão dos parâmetros locais (muda só o que o projeto usa). */ parametrosVersao?: string;
  /** Altura da lente em mm (parâmetro do projeto; muda só STL3/STL4/GLB3/GLB4). */ espessuraMm?: number;
}
export const VARIANTE_BASE: Readonly<VarianteVisual> = { defeitoFdi: 11, ruido: 0, oclusao: false };
export interface PacoteVisual {
  casoChave: string; fdi: number; dentes: number[]; variante: VarianteVisual;
  vistas: Anexo[]; reprojecoes: Anexo[];
  /** PX-E1-24H: mapas de profundidade e de corte da peça REABERTA depois da receita da IA 2 (só no pacote do auditor). */
  mapas?: Anexo[];
  medidas: Record<string, unknown>;
  pose: { matriz: number[]; lastro: { confirmada: boolean; rmsMm: number | null; maximoMm: number | null } };
  parametros: { versao: string; valores: Record<string, number> };
  metricasPorDente: Record<number, MetricaDente>;
  contagem: ContagemArquivos;
  arquivosSha256: Record<string, string>;
  /** Tudo que entra no envelope da rodada: bytes das fotos, das reprojeções e dos 8 arquivos, medidas, pose e parâmetros. */
  envelope: unknown;
}

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
function mulberry32(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const semente = (s: string) => parseInt(createHash("sha256").update(s).digest("hex").slice(0, 8), 16);

// ---------- geometria sintética ----------
export function caixaTris(o: V3, d: V3, n = 1): Tri[] {
  const t: Tri[] = [], [ox, oy, oz] = o, [dx, dy, dz] = d;
  const P = (u: number, v: number, w: number): V3 => [ox + u * dx, oy + v * dy, oz + w * dz];
  const face = (f: (a: number, b: number) => V3, inv: boolean) => {
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = f(i / n, j / n), b = f((i + 1) / n, j / n), c = f((i + 1) / n, (j + 1) / n), e = f(i / n, (j + 1) / n);
      if (inv) t.push([a, c, b], [a, e, c]); else t.push([a, b, c], [a, c, e]);
    }
  };
  face((a, b) => P(a, b, 0), true); face((a, b) => P(a, b, 1), false);
  face((a, b) => P(a, 0, b), false); face((a, b) => P(a, 1, b), true);
  face((a, b) => P(0, a, b), true); face((a, b) => P(1, a, b), false);
  return t;
}
function stlBinarioTris(tris: Tri[], cab: string): Buffer {
  const b = Buffer.alloc(84 + tris.length * 50); b.write(cab.slice(0, 79), 0, "latin1"); b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => { const o = 84 + i * 50; t.forEach((v, j) => v.forEach((c, k) => b.writeFloatLE(c, o + 12 + j * 12 + k * 4))); });
  return b;
}
const flat = (t: Tri[]): Float64Array => Float64Array.from(t.flat(2));
const DX: Record<number, number> = { 11: 0, 21: 12, 46: 30, 48: 40 };
export const dxDe = (fdi: number) => DX[fdi] ?? ((fdi % 100) * 3);

/** SÓ PARA TESTE (reproduz o defeito do 24F): duas malhas apontando para o MESMO buffer de posições. NÃO é partição: cada face aparece nas duas camadas. */
export function glbCamadasDuplicadas(tris: Tri[], nomes: string[]): Buffer {
  const pos = new Float32Array(tris.length * 9), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  tris.forEach((t, i) => t.forEach((v, j) => v.forEach((c, k) => { pos[i * 9 + j * 3 + k] = c; min[k] = Math.min(min[k]!, c); max[k] = Math.max(max[k]!, c); })));
  const bin = Buffer.from(pos.buffer), pad4 = (n: number) => (n + 3) & ~3;
  const json = { asset: { version: "2.0", generator: "PAX sintetico 24F" }, scene: 0, scenes: [{ nodes: nomes.map((_, i) => i) }], nodes: nomes.map((nome, i) => ({ mesh: i, name: nome })), meshes: nomes.map((nome) => ({ name: nome, primitives: [{ attributes: { POSITION: 0 }, mode: 4 }] })),
    buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }], accessors: [{ bufferView: 0, componentType: 5126, count: tris.length * 3, type: "VEC3", min, max }] };
  let j = Buffer.from(JSON.stringify(json)); j = Buffer.concat([j, Buffer.alloc(pad4(j.length) - j.length, 0x20)]);
  const b = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length, 0)]);
  const h = Buffer.alloc(12); h.write("glTF", 0, "ascii"); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(j.length, 0); c1.write("JSON", 4, "ascii"); const c2 = Buffer.alloc(8); c2.writeUInt32LE(b.length, 0); c2.write("BIN\0", 4, "latin1");
  return Buffer.concat([h, c1, j, c2, b]);
}
export interface PapeisCamada { malha: number; papel: "dente" | "gengiva" | "peca" | "contexto" }
export interface ArquivosDente { stl: Record<"stl1" | "stl2" | "stl3" | "stl4", Buffer>; glb: Record<"glb1" | "glb2" | "glb3" | "glb4", Buffer>; papeis: { glb2: PapeisCamada[]; glb4: PapeisCamada[] } }
/** SÓ para o cubo sintético do teste: divide as 12 faces por altura do centroide (6 + 6). NUNCA usar este critério em dente real. */
export function particaoPorCentroide(tris: Tri[], corteZ: number): { dente: Tri[]; gengiva: Tri[] } {
  const dente: Tri[] = [], gengiva: Tri[] = [];
  for (const t of tris) ((t[0][2] + t[1][2] + t[2][2]) / 3 < corteZ ? dente : gengiva).push(t);
  return { dente, gengiva };
}
export function arquivosSinteticosDoDente(casoChave: string, fdi: number, v: VarianteVisual): ArquivosDente {
  const dx = dxDe(fdi), esp = v.espessuraMm ?? 0.6, cab = (x: string) => `PAX sintetico 24F ${casoChave} ${fdi} ${x}`;
  const projeto = caixaTris([25 + dx, 15, 3], [8, 6, esp], 2);
  let peca = caixaTris([25.2 + dx, 15, 3], [8, 6, esp], 2);
  if (v.pecaAlterada && (v.pecaAlteradaFdi === undefined || v.pecaAlteradaFdi === fdi)) { // desloca UM vértice interior da face de cima (grade 2x2: vértice central) em 0,15 mm para dentro; caixa, contagem e rótulos ficam iguais
    const alvo = (p: V3) => Math.abs(p[0] - (25.2 + dx + 4)) < 1e-9 && Math.abs(p[1] - 18) < 1e-9 && Math.abs(p[2] - (3 + esp)) < 1e-9;
    peca = peca.map((t) => t.map((p) => (alvo(p) ? [p[0], p[1], p[2] - 0.15] : p)) as Tri);
  }
  const arcada = caixaTris([0, 0, 0], [60, 40, 15], 3), estudo = caixaTris([10 + dx, 10, 2], [20, 15, 8], 1);
  const part = particaoPorCentroide(estudo, 6); // caixa com z de 2 a 10: 6 faces abaixo e 6 acima do centroide z = 6
  return {
    stl: { stl1: stlBinarioTris(arcada, cab("stl1")), stl2: stlBinarioTris(estudo, cab("stl2")), stl3: stlBinarioTris(projeto, cab("stl3")), stl4: stlBinarioTris(peca, cab("stl4")) },
    glb: { glb1: paraGlb(caixaTris([0, 0, 0], [60, 40, 15], 1), "arcada"), glb2: duasCamadas(part.dente, part.gengiva, ["dente", "gengiva"]), glb3: paraGlb([...projeto, ...caixaTris([34 + dx, 15, 3], [2, 2, esp])], "projeto-margens"), glb4: duasCamadas(peca, caixaTris([20 + dx, 10, 2.5], [30, 16, 1]), ["peca", "contexto"]) },
    papeis: { glb2: [{ malha: 0, papel: "dente" }, { malha: 1, papel: "gengiva" }], glb4: [{ malha: 0, papel: "peca" }, { malha: 1, papel: "contexto" }] },
  };
}

// ---------- fotos sintéticas ----------
const REGIAO_DENTE: Record<number, [number, number]> = { 11: [70, 94], 21: [98, 122] };
const OCLUSAO = { x0: 70, x1: 122, y0: 57, y1: 73 };
/** Pixels que distinguem 11 de 21 (a mancha 10x10 de cada dente) e quantos a oclusão cobre. Usado pelos testes e pelo relatório. */
export function pixelsDiscriminantes(): { total: number; cobertos: number } {
  let total = 0, cobertos = 0;
  for (const [a, b] of Object.values(REGIAO_DENTE)) for (let y = 60; y < 70; y++) for (let x = Math.floor((a + b) / 2) - 5; x < Math.floor((a + b) / 2) + 5; x++) { total++; if (x >= OCLUSAO.x0 && x < OCLUSAO.x1 && y >= OCLUSAO.y0 && y < OCLUSAO.y1) cobertos++; }
  return { total, cobertos };
}
function fotoSintetica(casoChave: string, dentes: number[], v: VarianteVisual): Buffer {
  const L = 192, A = 128, png = new PNG({ width: L, height: A }), rnd = mulberry32(semente(`${casoChave}|${v.ruido}`)); // semente SÓ do caso e do ruído: defeito e oclusão não entram (imagem oculta indistinguível)
  const pixel = (x: number, y: number, c: [number, number, number]) => { const i = (y * L + x) * 4; const r = v.ruido * 120; png.data[i] = c[0]; png.data[i + 1] = c[1]; png.data[i + 2] = c[2]; png.data[i + 3] = 255; if (r > 0) for (let k = 0; k < 3; k++) png.data[i + k] = Math.max(0, Math.min(255, c[k]! + Math.round((rnd() * 2 - 1) * r))); };
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) {
    let c: [number, number, number] = [200, 150, 140];
    for (const f of dentes) { const reg = REGIAO_DENTE[f]; if (reg && x >= reg[0] && x < reg[1] && y >= 40 && y < 90) c = [236, 234, 224]; }
    const reg = REGIAO_DENTE[v.defeitoFdi]; // defeito: mancha escura 10x10 no centro do dente indicado
    if (reg && x >= (reg[0] + reg[1]) / 2 - 5 && x < (reg[0] + reg[1]) / 2 + 5 && y >= 60 && y < 70) c = [30, 20, 20];
    if (v.oclusao && x >= OCLUSAO.x0 && x < OCLUSAO.x1 && y >= OCLUSAO.y0 && y < OCLUSAO.y1) c = [110, 110, 110]; // cobre as DUAS posições de mancha (11 e 21): 200 de 200 pixels discriminantes
    pixel(x, y, c);
  }
  return PNG.sync.write(png);
}
export function reprojecao(tris: Float64Array, matriz: number[]): Buffer {
  const L = 128, A = 96, png = new PNG({ width: L, height: A });
  png.data.fill(0); for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
  // vista FRONTAL (como a foto): horizontal = x' e vertical = z' da pose; a espessura da peça (z) aparece na silhueta
  const proj = (x: number, y: number, z: number): [number, number] => [matriz[0]! * x + matriz[1]! * y + matriz[2]! * z + matriz[3]!, matriz[8]! * x + matriz[9]! * y + matriz[10]! * z + matriz[11]!];
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity; const P: Array<[number, number]> = [];
  for (let i = 0; i < tris.length; i += 3) { const p = proj(tris[i]!, tris[i + 1]!, tris[i + 2]!); P.push(p); minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); }
  const esc = Math.min((L - 8) / Math.max(1e-6, maxx - minx), (A - 8) / Math.max(1e-6, maxy - miny));
  const px = (p: [number, number]): [number, number] => [4 + (p[0] - minx) * esc, 4 + (p[1] - miny) * esc];
  for (let t = 0; t + 2 < P.length; t += 3) {
    const [a, b, c] = [px(P[t]!), px(P[t + 1]!), px(P[t + 2]!)], x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(L - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(A - 1, Math.ceil(Math.max(a[1], b[1], c[1]))), den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den;
      if (l1 >= -0.01 && l2 >= -0.01 && 1 - l1 - l2 >= -0.01) { const i = (y * L + x) * 4; png.data[i] = png.data[i + 1] = png.data[i + 2] = 255; }
    }
  }
  return PNG.sync.write(png);
}
export const anexo = (id: string, bytes: Buffer): Anexo => ({ id, mime: "image/png", bytes, sha256: sha(bytes), formato: "png" });

/** Lê de volta o PNG e devolve o que um observador independente veria: dente com a mancha e ruído estimado. Só o dublê de teste e os testes usam. */
export function lerFotoSintetica(bytes: Buffer): { defeitoFdi: number | null; ruidoEstimado: number } {
  const png = PNG.sync.read(bytes), L = png.width, luma = (x: number, y: number) => { const i = (y * L + x) * 4; return 0.3 * png.data[i]! + 0.59 * png.data[i + 1]! + 0.11 * png.data[i + 2]!; };
  // ruído: desvio-padrão em região de fundo sem dente nem oclusão (x 130..180, y 5..35)
  let s = 0, s2 = 0, n = 0; for (let y = 5; y < 35; y++) for (let x = 130; x < 180; x++) { const l = luma(x, y); s += l; s2 += l * l; n++; }
  const ruidoEstimado = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
  let achado: number | null = null, melhor = 0.4;
  for (const [f, [a, b]] of Object.entries(REGIAO_DENTE)) { let escuros = 0, tot = 0; for (let y = 60; y < 70; y++) for (let x = Math.floor((a + b) / 2) - 5; x < Math.floor((a + b) / 2) + 5; x++) { tot++; if (luma(x, y) < 70) escuros++; } if (escuros / tot > melhor) { melhor = escuros / tot; achado = Number(f); } }
  return { defeitoFdi: achado, ruidoEstimado };
}

// ---------- pacote completo ----------
/** PX-E1-24H: gera, REABRE e mede os 8 arquivos sintéticos de UM dente (extraído do laço de gerarPacoteSintetico sem mudar nenhuma regra). O gerador é injetável só para os testes provarem recusa de arquivo servido diferente do pedido. */
export interface MedicaoDente { arquivosSha256: Record<string, string>; metricas: MetricaDente; medidas: Record<string, unknown>; particaoFaces: number; tris: Record<string, Float64Array>; papeisGlb4: PapeisCamada[] }
export function medirDenteSintetico(casoChave: string, d: number, variante: VarianteVisual, matriz: number[], contagem: ContagemArquivos, gerador: (c: string, f: number, v: VarianteVisual) => ArquivosDente = arquivosSinteticosDoDente): MedicaoDente {
  const arquivosSha256: Record<string, string> = {};
  let particaoFaces = 0;
  const a = gerador(casoChave, d, variante);
  const tris: Record<string, Float64Array> = {};
  for (const [k, b] of Object.entries(a.stl)) {
    contagem.stlGerados++; arquivosSha256[`${d}:${k}`] = sha(b);
    const ins = inspecionarStl(b); // REABERTO: lido de volta pelo leitor do servidor
    if (ins.formato === "invalido" || ins.temCor) throw new Error(`peça sintética ${k} do dente ${d} não reabre: ${ins.motivo}`);
    const t = triangulosDoStl(b); if (!t) throw new Error(`triângulos de ${k} ilegíveis`);
    contagem.stlReabertos++; tris[k] = t;
  }
  for (const [k, b] of Object.entries(a.glb)) {
    contagem.glbGerados++; arquivosSha256[`${d}:${k}`] = sha(b);
    const g = lerGlb(b, { incluirTriangulos: true, exigirSuperficies: true });
    if (!g.valido || !g.malhas) throw new Error(`GLB ${k} do dente ${d} não reabre: ${g.motivo}`);
    contagem.glbReabertos++;
    // camadas por PAPEL declarado (nunca por nome de malha): glb2 = dente + gengiva (partição exata do STL2), glb4 = peça + contexto (mede-se só a peça)
    const papeisGlb = k === "glb2" ? a.papeis.glb2 : k === "glb4" ? a.papeis.glb4 : null;
    if (papeisGlb && (g.temTransformacao || g.malhas.length !== papeisGlb.length)) throw new Error(`GLB ${k} do dente ${d}: camadas inesperadas`);
    const usadas = k === "glb4" ? g.malhas.filter((m) => m.malha === papeisGlb!.find((x) => x.papel === "peca")!.malha) : g.malhas;
    if (k === "glb4" && usadas.length !== 1) throw new Error(`GLB glb4 do dente ${d}: camada da peça ausente`);
    if (k === "glb2") {
      const camadasP = papeisGlb!.map((x) => ({ id: `malha-${x.malha}`, papel: x.papel as "dente" | "gengiva", xyz: g.malhas!.find((m) => m.malha === x.malha)!.triangulos }));
      const pr = conferirParticao(tris.stl2!, camadasP, 1000);
      if (!pr.ok) throw new Error(`GLB2 do dente ${d} não é partição fiel do STL2: ${pr.motivo}`);
      particaoFaces = pr.faces;
    }
    const parts = usadas.map((m) => m.triangulos); const all = new Float64Array(parts.reduce((x, p) => x + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } tris[k] = all;
  }
  const sf = compararSuperficies(tris.glb4!, tris.stl4!, { amostrasMax: 400_000 });
  const casca = cascaUnica(tris.stl4!, 100_000);
  if (!casca.ok) throw new Error(`STL4 do dente ${d} recusado pelo filtro de casca única: ${casca.motivo}`);
  let zmin = Infinity, zmax = -Infinity; for (let i = 2; i < tris.stl4!.length; i += 3) { zmin = Math.min(zmin, tris.stl4![i]!); zmax = Math.max(zmax, tris.stl4![i]!); }
  const ref = tris.stl3!, peca = tris.stl4!, tol = TOLERANCIA_COBERTURA_MM;
  const dv = distanciaPontosAoAlvo(ref, peca), dvt = typeof dv === "string" ? null : dv;
  const pr = distanciaPontosAoAlvo(Float64Array.from(caixaTris([25 + dxDe(d), 15, 3], [8, 6, variante.espessuraMm ?? 0.6], 1).flatMap((t) => t[0]!)), peca); // pontos reservados = cantos do projeto
  const m = compararSuperficies(peca, ref, { amostrasMax: 400_000 });
  const metricas: MetricaDente = {
    mediaMm: m.medido ? m.mediaMm : Number.NaN, p95Mm: m.medido ? m.p95Mm : Number.NaN,
    coberturaPct: dvt ? (100 * dvt.filter((x) => x <= tol).length) / dvt.length : 0,
    pontosReservados: typeof pr === "string" ? 0 : pr.length, pontosReservadosPerdidos: typeof pr === "string" ? 0 : pr.filter((x) => x > tol).length,
  };
  const ig4 = analisarIntegridade(peca), ig1 = analisarIntegridade(tris.stl1!);
  const medidas = {
    stl4: { triangulos: peca.length / 9, fechada: ig4.fechada, arestasAbertas: ig4.arestasAbertas, cascaUnica: true, volumeMm3: casca.volumeMm3, alturaMm: zmax - zmin },
    glb2Particao: { facesDoStl2: particaoFaces, exata: true }, stl1: { triangulos: tris.stl1!.length / 9, arestasAbertasCatalogadas: ig1.arestasAbertas },
    glb4PecaVsStl4: sf.medido ? { maximoMm: sf.maximoMm, p95Mm: sf.p95Mm, mediaMm: sf.mediaMm, interiorMedido: sf.interiorMedido } : { medido: false, motivo: sf.motivo },
    metricas,
  };
  return { arquivosSha256, metricas, medidas, particaoFaces, tris, papeisGlb4: a.papeis.glb4 };
}
const TOLERANCIA_COBERTURA_MM = 0.5;

export function gerarPacoteSintetico(casoChave: string, fdi: number, dentes: number[], variante: VarianteVisual = VARIANTE_BASE, opcoesTeste: { matriz?: number[] } = {}): PacoteVisual {
  const contagem: ContagemArquivos = { stlGerados: 0, stlReabertos: 0, glbGerados: 0, glbReabertos: 0 };
  const arquivosSha256: Record<string, string> = {}, metricasPorDente: Record<number, MetricaDente> = {}, medidas: Record<string, unknown> = {};
  const reproj: Anexo[] = [], particao: Record<number, number> = {};
  const th = 0.0872665, c = Math.cos(th), s = Math.sin(th); // 5 graus
  const matriz = opcoesTeste.matriz ?? [c, -s, 0, 1, s, c, 0, 2, 0, 0, 1, 0.5, 0, 0, 0, 1];
  const validacaoPose = validarPoseRigida({ matriz });
  const parametros = { versao: variante.parametrosVersao ?? "param-local-v1", valores: { espessuraMinMm: 0.3, toleranciaCoberturaMm: 0.5, espessuraProjetoMm: variante.espessuraMm ?? 0.6 } };
  let lastro = { confirmada: false, rmsMm: null as number | null, maximoMm: null as number | null };
  for (const d of dentes) {
    const m = medirDenteSintetico(casoChave, d, variante, matriz, contagem);
    Object.assign(arquivosSha256, m.arquivosSha256); metricasPorDente[d] = m.metricas; medidas[`dente${d}`] = m.medidas; particao[d] = m.particaoFaces;
    reproj.push(anexo(`reprojecao-${d}`, reprojecao(m.tris.glb4!, matriz)));
    if (d === fdi) lastro = conferirLastroDe(matriz, d, variante);
  }
  const vistas = [anexo("vista-1", fotoSintetica(casoChave, dentes, variante))];
  const pose = { matriz, lastro };
  if (!validacaoPose.ok || !lastro.confirmada) throw new Error(`pose não confirmada pelo servidor: ${validacaoPose.motivo ?? "lastro fora da tolerância"}`);
  const envelope = { casoChave, fdi, dentes, vistas: vistas.map((x) => x.sha256), reprojecoes: reproj.map((x) => x.sha256), arquivos: arquivosSha256, medidas, pose, parametros };
  return { casoChave, fdi, dentes, variante, vistas, reprojecoes: reproj, medidas, pose, parametros, metricasPorDente, contagem, arquivosSha256, envelope };
}
/** PX-E1-24G: parâmetros FÍSICOS da pose da fixture (rotação de 5 graus em torno de z e translação). A matriz testada é montada à mão (cos/sin) e o ALVO sai de outro caminho (fórmula de Rodrigues). */
export const POSE_FISICA = { anguloGraus: 5, eixo: [0, 0, 1] as V3, translacaoMm: [1, 2, 0.5] as V3 };
/** Rotação de Rodrigues + translação: caminho de cálculo INDEPENDENTE da matriz 4x4 que está sendo testada. */
export function alvoIndependente(p: V3, f = POSE_FISICA): V3 {
  const th = (f.anguloGraus * Math.PI) / 180, [kx, ky, kz] = f.eixo, c = Math.cos(th), sn = Math.sin(th), d = kx * p[0] + ky * p[1] + kz * p[2];
  const cx = ky * p[2] - kz * p[1], cy = kz * p[0] - kx * p[2], cz = kx * p[1] - ky * p[0];
  return [p[0] * c + cx * sn + kx * d * (1 - c) + f.translacaoMm[0], p[1] * c + cy * sn + ky * d * (1 - c) + f.translacaoMm[1], p[2] * c + cz * sn + kz * d * (1 - c) + f.translacaoMm[2]];
}
function conferirLastroDe(matriz: number[], fdi: number, v: VarianteVisual) {
  const dx = dxDe(fdi), esp = v.espessuraMm ?? 0.6, ref: V3[] = [[25 + dx, 15, 3], [33 + dx, 15, 3], [25 + dx, 21, 3], [25 + dx, 15, 3 + esp]];
  const alvo = ref.map((p) => alvoIndependente(p));
  const r = conferirLastro({ matriz }, ref, alvo, 0.05);
  return { confirmada: r.confirmada, rmsMm: r.rmsMm, maximoMm: r.maximoMm };
}
export const hashDoEnvelope = (p: PacoteVisual): string => hashDe(p.envelope);

// ---------- comparação por dente entre revisões ----------
export interface DecisaoDente { fdi: number; decisao: "aceitar" | "preservar_anterior" | "nao_medido"; motivos: string[] }
const EPS = 1e-6;
/** Métrica utilizável: números finitos nas faixas físicas, cobertura entre 0 e 100, contagens inteiras coerentes. Cobertura NaN ou ausente NÃO é utilizável. */
export function metricaValida(m: MetricaDente | undefined | null): boolean {
  return !!m && [m.mediaMm, m.p95Mm, m.coberturaPct].every((x) => typeof x === "number" && Number.isFinite(x))
    && m.mediaMm >= 0 && m.p95Mm >= 0 && m.coberturaPct >= 0 && m.coberturaPct <= 100
    && Number.isSafeInteger(m.pontosReservados) && m.pontosReservados > 0
    && Number.isSafeInteger(m.pontosReservadosPerdidos) && m.pontosReservadosPerdidos >= 0 && m.pontosReservadosPerdidos <= m.pontosReservados;
}
/** Compara, DENTE A DENTE, as métricas da revisão nova com as da anterior. Piorou em qualquer eixo (média, P95, cobertura, perda de pontos reservados): preserva a anterior daquele dente.
 *  Métrica inválida (NaN, ausente, fora de faixa) ou não comparável: estado TIPADO "nao_medido" SÓ para aquele dente; nenhum outro dente é afetado e nada lança exceção. */
export function compararRevisoesPorDente(anterior: Record<number, MetricaDente>, nova: Record<number, MetricaDente>): DecisaoDente[] {
  return Object.keys(nova).map(Number).sort((a, b) => a - b).map((fdi) => {
    const a = anterior[fdi], n = nova[fdi], motivos: string[] = [];
    if (!metricaValida(n)) return { fdi, decisao: "nao_medido" as const, motivos: ["métrica da revisão nova ausente, NaN ou fora de faixa: não medido (a revisão anterior deste dente é preservada)"] };
    if (!a) return { fdi, decisao: "aceitar" as const, motivos: ["sem revisão anterior para este dente"] };
    if (!metricaValida(a)) return { fdi, decisao: "nao_medido" as const, motivos: ["métrica anterior inválida: não comparável, não medido"] };
    if (n!.pontosReservados !== a.pontosReservados) return { fdi, decisao: "nao_medido" as const, motivos: [`número de pontos reservados diferente (${a.pontosReservados} para ${n!.pontosReservados}): não comparável`] };
    if (n!.mediaMm > a.mediaMm + EPS) motivos.push(`média piorou de ${a.mediaMm.toFixed(4)} para ${n!.mediaMm.toFixed(4)} mm`);
    if (n!.p95Mm > a.p95Mm + EPS) motivos.push(`P95 piorou de ${a.p95Mm.toFixed(4)} para ${n!.p95Mm.toFixed(4)} mm`);
    if (n!.coberturaPct < a.coberturaPct - EPS) motivos.push(`cobertura caiu de ${a.coberturaPct.toFixed(1)}% para ${n!.coberturaPct.toFixed(1)}%`);
    if (n!.pontosReservadosPerdidos > a.pontosReservadosPerdidos) motivos.push(`perdeu pontos reservados (${a.pontosReservadosPerdidos} para ${n!.pontosReservadosPerdidos})`);
    return { fdi, decisao: motivos.length ? "preservar_anterior" as const : "aceitar" as const, motivos };
  });
}

/** PX-E1-24G: vínculo projeto -> medição -> reprojeção. Compara dois pacotes que diferem SÓ no parâmetro de projeto. "A IA desenhou a peça" só pode ser afirmado quando o parâmetro mudou os BYTES da geometria. */
export interface VinculoGeometria { parametroMudou: boolean; bytesStl4Mudaram: boolean; bytesGlb4Mudaram: boolean; medicaoMudou: boolean; reprojecaoMudou: boolean; podeAfirmarQueODesenhoMudou: boolean }
export function provarVinculoGeometria(a: PacoteVisual, b: PacoteVisual): VinculoGeometria {
  const fdi = a.fdi, ma = (a.medidas[`dente${fdi}`] as { stl4: { volumeMm3: number; alturaMm: number } }).stl4, mb = (b.medidas[`dente${fdi}`] as { stl4: { volumeMm3: number; alturaMm: number } }).stl4;
  const parametroMudou = a.parametros.valores.espessuraProjetoMm !== b.parametros.valores.espessuraProjetoMm;
  const bytesStl4Mudaram = a.arquivosSha256[`${fdi}:stl4`] !== b.arquivosSha256[`${fdi}:stl4`], bytesGlb4Mudaram = a.arquivosSha256[`${fdi}:glb4`] !== b.arquivosSha256[`${fdi}:glb4`];
  const medicaoMudou = ma.volumeMm3 !== mb.volumeMm3 || ma.alturaMm !== mb.alturaMm;
  const ra = a.reprojecoes.find((x) => x.id === `reprojecao-${fdi}`)?.sha256, rb = b.reprojecoes.find((x) => x.id === `reprojecao-${fdi}`)?.sha256;
  const reprojecaoMudou = ra !== rb;
  return { parametroMudou, bytesStl4Mudaram, bytesGlb4Mudaram, medicaoMudou, reprojecaoMudou, podeAfirmarQueODesenhoMudou: parametroMudou && bytesStl4Mudaram && bytesGlb4Mudaram && medicaoMudou && reprojecaoMudou };
}
