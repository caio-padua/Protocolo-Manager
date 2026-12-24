// PX-E1-24H: passo ENTRE a IA 2 (projeto) e a IA 3 (auditoria).
// A receita da IA 2 é validada dente a dente; a peça é RECONSTRUÍDA de verdade (STL4 e GLB4, camada da peça), os dois arquivos são REABERTOS pelo leitor do servidor,
// e só então saem as medidas, o mapa de profundidade e o corte com escala e pose comuns. A entrada da IA 3 nasce destas evidências ATUAIS.
// Nada aqui lê banco (exceto as duas funções marcadas) nem chama rede. A grade de caixa sintética é só fixture de teste: nunca é anatomia clínica.
import { sql } from "drizzle-orm";
import { PNG } from "pngjs";
import { CAMPO_POR_REGIAO } from "../odonto-4d/ajuste";
import { hashDe } from "../odonto/manifesto-tipos";
import type { Executor } from "../odonto/odonto-servico";
import { anexo, arquivosSinteticosDoDente, dxDe, medirDenteSintetico, metricaValida, reprojecao, type Anexo, type ArquivosDente, type ContagemArquivos, type MetricaDente, type PacoteVisual, type VarianteVisual } from "./canal-visual-e1";

/** Único campo da receita que a fixture sintética sabe materializar na malha (altura da lente). Qualquer outro campo = sem cobertura mensurável = bloqueio. */
export const CAMPO_RECONSTRUIDO = "espessuraIncisalMm";
const LIMITES = new Map(Object.values(CAMPO_POR_REGIAO).filter((d): d is NonNullable<typeof d> => d !== null).map((d) => [d.campo, d]));
const TOL_PEDIDO_MM = 0.01, TOL_GLB_STL_MM = 0.01, MIN_PIXELS_PEDACO = 1;

export class ErroReconstrucao extends Error {}

export interface ReceitaDente { fdi: number; espessuraIncisalMm: number; receita: Array<{ campo: string; valorMm: number }>; propostaSha256: string }
export type ResultadoReceitas = { ok: true; receitas: ReceitaDente[] } | { ok: false; motivo: string };

/** Valida a saída da IA 2 contra o vocabulário e os limites do motor. Divergência, dente fora da ordem, campo repetido ou campo que a malha não materializa = recusa. */
export function validarReceitasIA2(saida: unknown, fdisOrdem: readonly number[]): ResultadoReceitas {
  const props = (saida as { propostas?: unknown } | null)?.propostas;
  if (!Array.isArray(props) || props.length < 1) return { ok: false, motivo: "A saída da IA 2 não traz propostas: não há receita para reconstruir a peça." };
  const vistos = new Set<number>(), receitas: ReceitaDente[] = [];
  for (const [i, x] of props.entries()) {
    const o = x as { fdi?: unknown; receita?: unknown };
    if (typeof o?.fdi !== "number" || !Number.isInteger(o.fdi) || !fdisOrdem.includes(o.fdi)) return { ok: false, motivo: `Proposta ${i + 1}: dente ${String(o?.fdi)} fora da ordem (dentes da ordem: ${fdisOrdem.join(", ")}).` };
    if (vistos.has(o.fdi)) return { ok: false, motivo: `Dente ${o.fdi} aparece em mais de uma proposta: a receita seria ambígua.` };
    vistos.add(o.fdi);
    if (!Array.isArray(o.receita) || o.receita.length < 1) return { ok: false, motivo: `Dente ${o.fdi}: receita vazia.` };
    const campos = new Map<string, number>();
    for (const r of o.receita as Array<{ campo?: unknown; valorMm?: unknown; unidade?: unknown }>) {
      const lim = typeof r?.campo === "string" ? LIMITES.get(r.campo) : undefined;
      if (!lim) return { ok: false, motivo: `Dente ${o.fdi}: campo "${String(r?.campo)}" fora do vocabulário do motor.` };
      if (r.unidade !== "mm") return { ok: false, motivo: `Dente ${o.fdi}: ${lim.campo} sem unidade mm.` };
      if (typeof r.valorMm !== "number" || !Number.isFinite(r.valorMm) || r.valorMm < lim.minMm || r.valorMm > lim.maxMm) return { ok: false, motivo: `Dente ${o.fdi}: ${lim.campo} = ${String(r.valorMm)} mm fora do intervalo ${lim.minMm} a ${lim.maxMm} mm.` };
      if (campos.has(lim.campo)) return { ok: false, motivo: `Dente ${o.fdi}: campo ${lim.campo} repetido na receita.` };
      campos.set(lim.campo, r.valorMm);
    }
    const naoMaterializa = [...campos.keys()].filter((c) => c !== CAMPO_RECONSTRUIDO);
    if (naoMaterializa.length) return { ok: false, motivo: `Dente ${o.fdi}: o campo ${naoMaterializa.join(", ")} não é materializado na malha desta fixture: sem cobertura mensurável, a peça não pode ser conferida e a rodada é bloqueada.` };
    if (!campos.has(CAMPO_RECONSTRUIDO)) return { ok: false, motivo: `Dente ${o.fdi}: a receita não traz ${CAMPO_RECONSTRUIDO}: sem cobertura mensurável.` };
    const receita = [...campos.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([campo, valorMm]) => ({ campo, valorMm }));
    receitas.push({ fdi: o.fdi, espessuraIncisalMm: campos.get(CAMPO_RECONSTRUIDO)!, receita, propostaSha256: hashDe({ fdi: o.fdi, receita }) });
  }
  return { ok: true, receitas: receitas.sort((a, b) => a.fdi - b.fdi) };
}

// ---------- medidas geométricas sobre a peça REABERTA ----------
/** Altura (topo e fundo) da malha no ponto (x, y) do plano: todos os triângulos que cobrem o ponto. Nulo = o ponto não cai sobre a peça. */
function zNoPonto(tris: Float64Array, x: number, y: number): { top: number; bottom: number } | null {
  let top = -Infinity, bottom = Infinity, n = 0;
  for (let i = 0; i + 8 < tris.length; i += 9) {
    const ax = tris[i]!, ay = tris[i + 1]!, az = tris[i + 2]!, bx = tris[i + 3]!, by = tris[i + 4]!, bz = tris[i + 5]!, cx = tris[i + 6]!, cy = tris[i + 7]!, cz = tris[i + 8]!;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-12) continue;
    const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den, l3 = 1 - l1 - l2;
    if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
    const z = l1 * az + l2 * bz + l3 * cz; top = Math.max(top, z); bottom = Math.min(bottom, z); n++;
  }
  return n >= 2 ? { top, bottom } : null;
}
function caixaXY(tris: Float64Array) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i + 2 < tris.length; i += 3) { x0 = Math.min(x0, tris[i]!); x1 = Math.max(x1, tris[i]!); y0 = Math.min(y0, tris[i + 1]!); y1 = Math.max(y1, tris[i + 1]!); z0 = Math.min(z0, tris[i + 2]!); z1 = Math.max(z1, tris[i + 2]!); }
  return { x0, x1, y0, y1, z0, z1 };
}
export interface EspessuraMedida { minMm: number; mediaMm: number; maxMm: number; centroMm: number | null; amostras: number; grade: number[] }
const FRACOES = [0.1, 0.3, 0.5, 0.7, 0.9];
/** Espessura (topo menos fundo) numa grade 5 x 5 do retângulo da peça. É daqui, e não do texto da receita, que sai a medida entregue ao auditor. */
export function medirEspessura(tris: Float64Array): EspessuraMedida {
  const c = caixaXY(tris), v: number[] = []; let centro: number | null = null;
  for (const fy of FRACOES) for (const fx of FRACOES) {
    const z = zNoPonto(tris, c.x0 + fx * (c.x1 - c.x0), c.y0 + fy * (c.y1 - c.y0));
    const e = z ? Math.round((z.top - z.bottom) * 1e6) / 1e6 : Number.NaN;
    v.push(e); if (fx === 0.5 && fy === 0.5) centro = Number.isFinite(e) ? e : null;
  }
  const ok = v.filter((x) => Number.isFinite(x));
  return { minMm: ok.length ? Math.min(...ok) : Number.NaN, mediaMm: ok.length ? Math.round((ok.reduce((a, b) => a + b, 0) / ok.length) * 1e6) / 1e6 : Number.NaN, maxMm: ok.length ? Math.max(...ok) : Number.NaN, centroMm: centro, amostras: ok.length, grade: v };
}

const LP = 96, AP = 72, LC = 96, AC = 64, JANELA_Z = 4;
const nominal = (fdi: number) => { const dx = dxDe(fdi); return { x0: 25.2 + dx, x1: 33.2 + dx, y0: 15, y1: 21 }; };
const aplicar = (m: number[], x: number, y: number, z: number): [number, number, number] => [m[0]! * x + m[1]! * y + m[2]! * z + m[3]!, m[4]! * x + m[5]! * y + m[6]! * z + m[7]!, m[8]! * x + m[9]! * y + m[10]! * z + m[11]!];
/** Mapa de profundidade: vista de cima com a POSE comum aplicada; janela x/y fixa a partir do retângulo NOMINAL do dente (não da peça medida) e janela z fixa de 4 mm: 0 = vazio, 255 = topo da janela. */
export function mapaProfundidade(tris: Float64Array, fdi: number, matriz: number[]): { png: Buffer; pixelsCobertos: number } {
  const n = nominal(fdi), cantos = [[n.x0, n.y0], [n.x1, n.y0], [n.x0, n.y1], [n.x1, n.y1]].map(([x, y]) => aplicar(matriz, x!, y!, 3));
  const xs = cantos.map((c) => c[0]), ys = cantos.map((c) => c[1]), minx = Math.min(...xs) - 1, maxx = Math.max(...xs) + 1, miny = Math.min(...ys) - 1, maxy = Math.max(...ys) + 1;
  const z0 = matriz[11]! + 2.5, esc = Math.min((LP - 1) / (maxx - minx), (AP - 1) / (maxy - miny));
  const zb = new Float32Array(LP * AP).fill(-Infinity), png = new PNG({ width: LP, height: AP }); png.data.fill(0); for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
  const px = (p: [number, number, number]): [number, number, number] => [(p[0] - minx) * esc, (p[1] - miny) * esc, p[2]];
  for (let i = 0; i + 8 < tris.length; i += 9) {
    const a = px(aplicar(matriz, tris[i]!, tris[i + 1]!, tris[i + 2]!)), b = px(aplicar(matriz, tris[i + 3]!, tris[i + 4]!, tris[i + 5]!)), c = px(aplicar(matriz, tris[i + 6]!, tris[i + 7]!, tris[i + 8]!));
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); y <= Math.min(AP - 1, Math.ceil(Math.max(a[1], b[1], c[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); x <= Math.min(LP - 1, Math.ceil(Math.max(a[0], b[0], c[0]))); x++) {
      const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den, l3 = 1 - l1 - l2;
      if (l1 < -0.001 || l2 < -0.001 || l3 < -0.001) continue;
      const z = l1 * a[2] + l2 * b[2] + l3 * c[2]; if (z > zb[y * LP + x]!) zb[y * LP + x] = z;
    }
  }
  let cobertos = 0;
  for (let k = 0; k < LP * AP; k++) { const z = zb[k]!; if (z === -Infinity) continue; cobertos++; const v = Math.max(1, Math.min(255, Math.round((255 * (z - z0)) / JANELA_Z))); png.data[k * 4] = png.data[k * 4 + 1] = png.data[k * 4 + 2] = v; }
  return { png: PNG.sync.write(png), pixelsCobertos: cobertos };
}
/** Corte no meio da peça (plano y = centro do retângulo nominal, no referencial do arquivo): preenche entre fundo e topo; janela fixa de 4 mm. */
export function mapaCorte(tris: Float64Array, fdi: number): { png: Buffer; perfilTopoMm: number[]; pixelsCobertos: number } {
  const n = nominal(fdi), y = (n.y0 + n.y1) / 2, xa = n.x0 - 1, xb = n.x1 + 1, za = 2.5, png = new PNG({ width: LC, height: AC });
  png.data.fill(0); for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
  let cobertos = 0; const perfil: number[] = [];
  for (let col = 0; col < LC; col++) {
    const x = xa + ((col + 0.5) / LC) * (xb - xa), z = zNoPonto(tris, x, y);
    if (col % 6 === 0) perfil.push(z ? Math.round(z.top * 1e4) / 1e4 : Number.NaN);
    if (!z) continue;
    const r0 = Math.round(((za + JANELA_Z - z.top) / JANELA_Z) * (AC - 1)), r1 = Math.round(((za + JANELA_Z - z.bottom) / JANELA_Z) * (AC - 1));
    for (let r = Math.max(0, r0); r <= Math.min(AC - 1, r1); r++) { const k = (r * LC + col) * 4; png.data[k] = png.data[k + 1] = png.data[k + 2] = 255; cobertos++; }
  }
  return { png: PNG.sync.write(png), perfilTopoMm: perfil, pixelsCobertos: cobertos };
}

// ---------- reconstrução ----------
export interface ParametrosReconstrucao { variante: VarianteVisual; espessuraMm: number; matriz: number[] }
export interface PecaReconstruida {
  fdi: number; origem: "receita" | "baseline"; propostaSha256: string | null; espessuraPedidaMm: number; parametros: ParametrosReconstrucao;
  stl4Sha256: string; glb4Sha256: string; metricas: MetricaDente; medidasDoDente: Record<string, unknown>; espessura: EspessuraMedida; perfilCorteMm: number[];
  arquivosSha256: Record<string, string>; anexos: { profundidade: Anexo; corte: Anexo; reprojecao: Anexo }; medidasSha256: string; mapasSha256: { profundidade: string; corte: string; reprojecao: string };
  xMinMm: number; xMaxMm: number; contagem: ContagemArquivos;
}
type Gerador = (c: string, f: number, v: VarianteVisual) => ArquivosDente;

/** Reconstrói UMA peça: gera STL4 e GLB4, reabre os dois, confere que o servido é o pedido e extrai medidas e mapas. Qualquer divergência lança ErroReconstrucao. */
export function reconstruirPeca(casoChave: string, fdi: number, variante: VarianteVisual, pedidaMm: number | null, propostaSha256: string | null, matriz: number[], gerador: Gerador = arquivosSinteticosDoDente): PecaReconstruida {
  const espessuraMm = pedidaMm ?? variante.espessuraMm ?? 0.6, v: VarianteVisual = { ...variante, espessuraMm };
  const contagem: ContagemArquivos = { stlGerados: 0, stlReabertos: 0, glbGerados: 0, glbReabertos: 0 };
  let m; try { m = medirDenteSintetico(casoChave, fdi, v, matriz, contagem, gerador); } catch (e) { throw new ErroReconstrucao(`Dente ${fdi}: a peça reconstruída não reabre ou não passa nas conferências do servidor (${(e as Error).message}).`); }
  if (contagem.stlReabertos !== 4 || contagem.glbReabertos !== 4) throw new ErroReconstrucao(`Dente ${fdi}: reabertura incompleta (${contagem.stlReabertos} STL e ${contagem.glbReabertos} GLB de 4 e 4).`);
  const stl4 = m.tris.stl4!, glb4 = m.tris.glb4!, c4 = caixaXY(stl4), g4 = caixaXY(glb4);
  const altura = c4.z1 - c4.z0, alturaGlb = g4.z1 - g4.z0;
  if (Math.abs(altura - espessuraMm) > TOL_PEDIDO_MM) throw new ErroReconstrucao(`Dente ${fdi}: a receita pede ${espessuraMm.toFixed(2)} mm, mas o STL4 reaberto tem ${altura.toFixed(2)} mm. A peça servida não é a pedida.`);
  if (Math.abs(alturaGlb - altura) > TOL_GLB_STL_MM) throw new ErroReconstrucao(`Dente ${fdi}: o GLB4 reaberto tem ${alturaGlb.toFixed(2)} mm e o STL4 tem ${altura.toFixed(2)} mm: GLB de outra revisão.`);
  const sf = (m.medidas.glb4PecaVsStl4 as { maximoMm?: number; medido?: boolean });
  if (sf.medido === false || typeof sf.maximoMm !== "number" || sf.maximoMm > TOL_GLB_STL_MM) throw new ErroReconstrucao(`Dente ${fdi}: o GLB4 (camada da peça) não coincide com o STL4 reaberto (distância máxima ${String(sf.maximoMm)} mm, limite ${TOL_GLB_STL_MM}): arquivos de revisões diferentes.`);
  if (!metricaValida(m.metricas)) throw new ErroReconstrucao(`Dente ${fdi}: sem cobertura mensurável (métrica inválida, NaN ou fora de faixa).`);
  const prof = mapaProfundidade(stl4, fdi, matriz), corte = mapaCorte(stl4, fdi), espessura = medirEspessura(stl4);
  if (prof.pixelsCobertos < MIN_PIXELS_PEDACO || corte.pixelsCobertos < MIN_PIXELS_PEDACO || espessura.amostras < 5) throw new ErroReconstrucao(`Dente ${fdi}: sem cobertura mensurável (mapas ou espessura vazios).`);
  const anexos = { profundidade: anexo(`profundidade-${fdi}`, prof.png), corte: anexo(`corte-${fdi}`, corte.png), reprojecao: anexo(`reprojecao-${fdi}`, reprojecao(glb4, matriz)) };
  const medidasDoDente = { ...m.medidas, espessura, alturaGlb4Mm: alturaGlb, perfilCorteTopoMm: corte.perfilTopoMm };
  return {
    fdi, origem: pedidaMm === null ? "baseline" : "receita", propostaSha256, espessuraPedidaMm: espessuraMm, parametros: { variante: v, espessuraMm, matriz },
    stl4Sha256: m.arquivosSha256[`${fdi}:stl4`]!, glb4Sha256: m.arquivosSha256[`${fdi}:glb4`]!, metricas: m.metricas, medidasDoDente, espessura, perfilCorteMm: corte.perfilTopoMm,
    arquivosSha256: m.arquivosSha256, anexos, medidasSha256: hashDe(medidasDoDente), mapasSha256: { profundidade: anexos.profundidade.sha256, corte: anexos.corte.sha256, reprojecao: anexos.reprojecao.sha256 },
    xMinMm: c4.x0, xMaxMm: c4.x1, contagem,
  };
}

export interface InterfaceConferida { ok: boolean; pares: Array<{ de: number; para: number; folgaMm: number; folgaNominalMm: number }>; detalhe: string }
/** Interface compartilhada entre dentes vizinhos: a folga entre as peças reabertas não pode encostar nem mudar em relação à nominal (a receita só mexe na altura). */
export function conferirInterfaceCompartilhada(pecas: PecaReconstruida[]): InterfaceConferida {
  const ord = [...pecas].sort((a, b) => a.xMinMm - b.xMinMm), pares: InterfaceConferida["pares"] = [];
  for (let i = 0; i + 1 < ord.length; i++) { const a = ord[i]!, b = ord[i + 1]!; pares.push({ de: a.fdi, para: b.fdi, folgaMm: Math.round((b.xMinMm - a.xMaxMm) * 1e6) / 1e6, folgaNominalMm: Math.round((nominal(b.fdi).x0 - nominal(a.fdi).x1) * 1e6) / 1e6 }); }
  const bad = pares.filter((p) => !(p.folgaMm > 0) || Math.abs(p.folgaMm - p.folgaNominalMm) > 1e-3);
  return { ok: bad.length === 0, pares, detalhe: bad.length ? `Interface compartilhada alterada ou com contato: ${bad.map((p) => `${p.de}-${p.para} folga ${p.folgaMm} mm (nominal ${p.folgaNominalMm})`).join("; ")}.` : "Interface compartilhada preservada em todos os pares." };
}

export interface Reconstrucao { pacote: PacoteVisual; pecas: PecaReconstruida[]; interface: InterfaceConferida; receitas: ReceitaDente[]; projetoSaidaSha256: string }
export type ResultadoReconstrucao = ({ ok: true } & Reconstrucao) | { ok: false; motivo: string };

/** Monta o pacote que a IA 3 recebe: peças, medidas, reprojeções e mapas ATUAIS. Dente sem proposta é reconstruído na linha de base, para o auditor ver todos com o mesmo critério. */
export function reconstruirParaAuditoria(pacote: PacoteVisual, saidaProjeto: unknown, gerador?: Gerador): ResultadoReconstrucao {
  const v = validarReceitasIA2(saidaProjeto, pacote.dentes);
  if (!v.ok) return { ok: false, motivo: v.motivo };
  const matriz = pacote.pose.matriz, pecas: PecaReconstruida[] = [];
  try {
    for (const d of pacote.dentes) {
      const r = v.receitas.find((x) => x.fdi === d);
      const p = reconstruirPeca(pacote.casoChave, d, pacote.variante, r ? r.espessuraIncisalMm : null, r ? r.propostaSha256 : null, matriz, gerador);
      // dente sem proposta: a peça NÃO pode mudar em relação à linha de base do pacote (preservação do vizinho)
      if (!r && (p.stl4Sha256 !== pacote.arquivosSha256[`${d}:stl4`] || p.glb4Sha256 !== pacote.arquivosSha256[`${d}:glb4`])) return { ok: false, motivo: `Dente ${d}: sem proposta, mas a peça reconstruída difere da linha de base. O vizinho não foi preservado.` };
      pecas.push(p);
    }
  } catch (e) { if (e instanceof ErroReconstrucao) return { ok: false, motivo: e.message }; throw e; }
  const itf = conferirInterfaceCompartilhada(pecas);
  if (!itf.ok) return { ok: false, motivo: itf.detalhe };
  const arquivosSha256: Record<string, string> = { ...pacote.arquivosSha256 }, medidas: Record<string, unknown> = { ...pacote.medidas }, metricas: Record<number, MetricaDente> = {};
  for (const p of pecas) { Object.assign(arquivosSha256, p.arquivosSha256); medidas[`dente${p.fdi}`] = p.medidasDoDente; metricas[p.fdi] = p.metricas; }
  medidas.interfaceCompartilhada = itf.pares;
  const novo: PacoteVisual = { ...pacote, medidas, metricasPorDente: metricas, arquivosSha256, reprojecoes: pecas.map((p) => p.anexos.reprojecao), mapas: pecas.flatMap((p) => [p.anexos.profundidade, p.anexos.corte]) };
  return { ok: true, pacote: novo, pecas, interface: itf, receitas: v.receitas, projetoSaidaSha256: hashDe(saidaProjeto) };
}

// ---------- vínculo imutável (banco) ----------
export interface VinculoCalculado {
  fdi: number; origem: "receita" | "baseline"; propostaSha256: string | null; espessuraPedidaMm: number; stl4Sha256: string; glb4Sha256: string; medidasSha256: string; mapasSha256: { profundidade: string; corte: string; reprojecao: string }; parametros: ParametrosReconstrucao;
}
export const vinculosDe = (r: Reconstrucao): VinculoCalculado[] => r.pecas.map((p) => ({ fdi: p.fdi, origem: p.origem, propostaSha256: p.propostaSha256, espessuraPedidaMm: p.espessuraPedidaMm, stl4Sha256: p.stl4Sha256, glb4Sha256: p.glb4Sha256, medidasSha256: p.medidasSha256, mapasSha256: p.mapasSha256, parametros: p.parametros }));
const IGUAIS: Array<[string, (a: VinculoCalculado, b: any) => boolean]> = [
  ["origem", (a, b) => a.origem === b.origem], ["proposta", (a, b) => (a.propostaSha256 ?? null) === (b.proposta_sha256 ?? null)], ["espessura", (a, b) => Math.abs(a.espessuraPedidaMm - Number(b.espessura_pedida_mm)) < 1e-9],
  ["STL4", (a, b) => a.stl4Sha256 === b.stl4_sha256], ["GLB4", (a, b) => a.glb4Sha256 === b.glb4_sha256], ["medidas", (a, b) => a.medidasSha256 === b.medidas_sha256], ["mapas", (a, b) => hashDe(a.mapasSha256) === hashDe(b.mapas_sha256)],
];
/** Grava o vínculo (empresa, ordem, rodada, revisão, dente) ligando proposta, STL4, GLB4, medidas e mapas. Gravar de novo o mesmo conteúdo é inofensivo; conteúdo diferente do já gravado = divergência. */
export async function gravarVinculos(exec: Executor, o: { empresaId: number; casoChave: string; rodadaId: number; revisao: number; projetoSaidaSha256: string; vinculos: VinculoCalculado[] }): Promise<{ ok: true } | { ok: false; motivo: string }> {
  for (const v of o.vinculos) {
    await exec(sql`INSERT INTO odonto_ia_vinculos_peca (empresa_id, caso_chave, rodada_id, revisao, fdi, origem, proposta_sha256, espessura_pedida_mm, stl4_sha256, glb4_sha256, medidas_sha256, mapas_sha256, parametros, projeto_saida_sha256)
      VALUES (${o.empresaId}, ${o.casoChave}, ${o.rodadaId}, ${o.revisao}, ${v.fdi}, ${v.origem}, ${v.propostaSha256}, ${v.espessuraPedidaMm}, ${v.stl4Sha256}, ${v.glb4Sha256}, ${v.medidasSha256}, ${JSON.stringify(v.mapasSha256)}::jsonb, ${JSON.stringify(v.parametros)}::jsonb, ${o.projetoSaidaSha256})
      ON CONFLICT (rodada_id, fdi) DO NOTHING`);
  }
  const lidos = (await exec(sql`SELECT * FROM odonto_ia_vinculos_peca WHERE rodada_id = ${o.rodadaId} AND empresa_id = ${o.empresaId} AND caso_chave = ${o.casoChave} AND revisao = ${o.revisao}`)).rows;
  for (const v of o.vinculos) {
    const b = lidos.find((x) => Number(x.fdi) === v.fdi);
    if (!b) return { ok: false, motivo: `Vínculo do dente ${v.fdi} não gravado.` };
    if (b.projeto_saida_sha256 !== o.projetoSaidaSha256) return { ok: false, motivo: `Dente ${v.fdi}: o vínculo gravado aponta para outra saída da IA 2.` };
    const falha = IGUAIS.find(([, f]) => !f(v, b));
    if (falha) return { ok: false, motivo: `Dente ${v.fdi}: o vínculo gravado diverge do reconstruído agora (${falha[0]}).` };
  }
  return { ok: true };
}

export interface PecaVinculada { fdi: number; origem: "receita" | "baseline"; stl4Sha256: string; glb4Sha256: string }
export type EstadoVinculo = { estado: "sem_rodada" } | { estado: "ok" | "falha"; detalhe: string; resumoSha256: string | null; fdi?: number; rodadaId?: number; revisao?: number; pecas?: PecaVinculada[] };

/** Qual rodada CONSOLIDADA vale para o dente `fdi` desta ordem (PX-E1-24H, L10).
 *  Vale a rodada em que o dente é o PRINCIPAL ou em que ele tem proposta EXPLÍCITA da IA 2 (origem receita). Dente que só participou como vizinho na linha de base NUNCA escolhe rodada.
 *  Por dente principal vale a revisão mais recente; revisão velha nunca é reaproveitada se a nova falha. Duas rodadas de principais diferentes disputando o mesmo dente = ambiguidade = bloqueio. */
export type RodadaResolvida = { estado: "sem_rodada" } | { estado: "ambigua"; detalhe: string } | { estado: "ok"; rodadaId: number; revisao: number; principal: number; participacao: "principal" | "receita" };
export async function resolverRodadaConsolidada(exec: Executor, empresaId: number, casoChave: string, fdi: number): Promise<RodadaResolvida> {
  if ((await exec(sql`SELECT to_regclass('odonto_ia_rodadas') IS NOT NULL AS tem`)).rows[0]?.tem !== true) return { estado: "sem_rodada" }; // ambiente sem a migração 24F
  const temVinculos = (await exec(sql`SELECT to_regclass('odonto_ia_vinculos_peca') IS NOT NULL AS tem`)).rows[0]?.tem === true;
  const rows = (temVinculos
    ? await exec(sql`SELECT r.id, r.revisao, r.fdi AS principal FROM odonto_ia_rodadas r WHERE r.empresa_id = ${empresaId} AND r.caso_chave = ${casoChave} AND r.estado = 'consolidada'
        AND (r.fdi = ${fdi} OR EXISTS (SELECT 1 FROM odonto_ia_vinculos_peca v WHERE v.rodada_id = r.id AND v.empresa_id = r.empresa_id AND v.caso_chave = r.caso_chave AND v.revisao = r.revisao AND v.fdi = ${fdi} AND v.origem = 'receita')) ORDER BY r.fdi, r.revisao DESC`)
    : await exec(sql`SELECT r.id, r.revisao, r.fdi AS principal FROM odonto_ia_rodadas r WHERE r.empresa_id = ${empresaId} AND r.caso_chave = ${casoChave} AND r.estado = 'consolidada' AND r.fdi = ${fdi} ORDER BY r.fdi, r.revisao DESC`)).rows;
  if (!rows.length) return { estado: "sem_rodada" };
  const ultimaPorPrincipal = new Map<number, { id: number; revisao: number }>();
  for (const r of rows) { const k = Number(r.principal); if (!ultimaPorPrincipal.has(k)) ultimaPorPrincipal.set(k, { id: Number(r.id), revisao: Number(r.revisao) }); }
  if (ultimaPorPrincipal.size > 1) return { estado: "ambigua", detalhe: `Mais de uma rodada consolidada disputa o dente ${fdi} (dentes principais ${[...ultimaPorPrincipal.keys()].sort((a, b) => a - b).join(" e ")}): sem uma única rodada vigente, a saída fica bloqueada até a revisão humana.` };
  const [principal, x] = [...ultimaPorPrincipal.entries()][0]!;
  return { estado: "ok", rodadaId: x.id, revisao: x.revisao, principal, participacao: principal === fdi ? "principal" : "receita" };
}
/** Revalidação (manifesto EXP): resolve a rodada vigente do dente (principal ou proposta explícita), relê o vínculo e a saída gravada da IA 2 e RECONSTRÓI cada peça; tudo precisa bater byte a byte. */
export async function revalidarVinculos(exec: Executor, empresaId: number, casoChave: string, fdi: number): Promise<EstadoVinculo> {
  const res = await resolverRodadaConsolidada(exec, empresaId, casoChave, fdi);
  if (res.estado === "sem_rodada") return { estado: "sem_rodada" };
  const falha = (detalhe: string): EstadoVinculo => ({ estado: "falha", detalhe, resumoSha256: null });
  if (res.estado === "ambigua") return falha(res.detalhe);
  const rod = { id: res.rodadaId, revisao: res.revisao };
  if ((await exec(sql`SELECT to_regclass('odonto_ia_vinculos_peca') IS NOT NULL AS tem`)).rows[0]?.tem !== true) return falha("A migração do vínculo da peça (24H) não foi aplicada neste ambiente: a rodada consolidada não pode ser revalidada.");
  const rows = (await exec(sql`SELECT * FROM odonto_ia_vinculos_peca WHERE empresa_id = ${empresaId} AND rodada_id = ${rod.id} AND caso_chave = ${casoChave} ORDER BY fdi`)).rows;
  if (!rows.length) return falha(`A rodada consolidada (revisão ${rod.revisao}) não tem vínculo entre a proposta da IA 2, a peça reaberta e as medidas do auditor.`);
  if (rows.some((r) => Number(r.revisao) !== Number(rod.revisao))) return falha("Há vínculo de outra revisão misturado com a revisão consolidada vigente.");
  const meu = rows.find((r) => Number(r.fdi) === fdi);
  if (!meu) return falha(`O dente ${fdi} não tem vínculo na rodada vigente (revisão ${rod.revisao}).`);
  if (res.participacao === "receita" && meu.origem !== "receita") return falha(`O dente ${fdi} só participou da rodada do dente ${res.principal} como vizinho na linha de base: não é origem da receita.`);
  const ordem = (await exec(sql`SELECT DISTINCT p.fdi FROM protetico_casos c JOIN protetico_caso_pecas p ON p.caso_id = c.id WHERE c.clinica_empresa_id = ${empresaId} AND c.ordem_ref = ${casoChave} ORDER BY p.fdi`)).rows.map((x) => Number(x.fdi));
  if (JSON.stringify(ordem) !== JSON.stringify(rows.map((r) => Number(r.fdi)))) return falha(`Os dentes vinculados (${rows.map((r) => r.fdi).join(", ")}) não são os dentes da ordem (${ordem.join(", ")}).`);
  const saida = (await exec(sql`SELECT saida FROM odonto_ia_saidas WHERE empresa_id = ${empresaId} AND rodada_id = ${rod.id} AND papel = 'projeto' LIMIT 1`)).rows[0]?.saida;
  if (!saida) return falha("A saída gravada da IA 2 desta rodada não foi encontrada.");
  const saidaSha = hashDe(saida);
  if (rows.some((r) => r.projeto_saida_sha256 !== saidaSha)) return falha("A saída da IA 2 gravada hoje não é a que foi vinculada às peças.");
  const v = validarReceitasIA2(saida, ordem);
  if (!v.ok) return falha(`A receita da IA 2 gravada não passa mais na validação: ${v.motivo}`);
  const calc: VinculoCalculado[] = [];
  try {
    for (const r of rows) {
      const par = r.parametros as ParametrosReconstrucao, rec = v.receitas.find((x) => x.fdi === Number(r.fdi));
      if ((r.origem === "receita") !== !!rec) return falha(`Dente ${r.fdi}: a origem gravada (${r.origem}) não corresponde à proposta atual da IA 2.`);
      const base = { ...par.variante }; delete (base as { espessuraMm?: number }).espessuraMm; // a espessura vem da receita (ou da linha de base gravada)
      const p = reconstruirPeca(casoChave, Number(r.fdi), r.origem === "receita" ? base : { ...base, espessuraMm: par.espessuraMm }, rec ? rec.espessuraIncisalMm : null, rec ? rec.propostaSha256 : null, par.matriz);
      calc.push(...vinculosDe({ pecas: [p] } as Reconstrucao));
      const f = IGUAIS.find(([, g]) => !g(calc[calc.length - 1]!, r));
      if (f) return falha(`Dente ${r.fdi}: ao reconstruir a peça agora, ${f[0]} diverge do vínculo gravado.`);
    }
  } catch (e) { if (e instanceof ErroReconstrucao) return falha(e.message); throw e; }
  return {
    estado: "ok", fdi, rodadaId: rod.id, revisao: Number(rod.revisao),
    pecas: calc.map((c) => ({ fdi: c.fdi, origem: c.origem, stl4Sha256: c.stl4Sha256, glb4Sha256: c.glb4Sha256 })),
    detalhe: `Vínculo da rodada ${rod.id} (revisão ${rod.revisao}, dente ${fdi} como ${res.participacao === "principal" ? "principal" : `proposta explícita da rodada do dente ${res.principal}`}) conferido: ${rows.length} dente(s), proposta da IA 2, STL4, GLB4, medidas e mapas reconstruídos e idênticos aos gravados.`,
    resumoSha256: hashDe(calc.map((c) => [c.fdi, c.propostaSha256, c.stl4Sha256, c.glb4Sha256, c.medidasSha256, c.mapasSha256])),
  };
}
