// MASTERMIND 25/12: Gemini v2 + ChatGPT v2.1. Candidato para o STL real reaberto.
// Métricas amostrais, não validação clínica. Integrar como campo adicional; não alterar receitas históricas.
import { createHash } from "node:crypto";
import type { ConferenciaLente, Lente, Receita, Regiao } from "./lente-real";
import {
  medirEspessuraPorRaio,
  type OpcoesRaioEspessura,
  type ResultadoEspessuraRaio,
  type Tri3,
  type V3,
} from "./espessura-raio-3d";

export type PapelFaceCasca = "externa" | "interna" | "parede";
export type RegiaoLente = "cervical" | "meio" | "incisal";

export interface QuantisRay {
  readonly amostras: number;
  readonly abstencoes: number;
  readonly obstrucoes: number;
  readonly coberturaAmostral: number; // 0..1 (por contagem)
  readonly coberturaArea: number; // fração de área das faces internas cuja amostra no centróide foi medida; não cobertura contínua
  readonly minMm: number | null;
  readonly p25Mm: number | null;
  readonly medianaMm: number | null;
  readonly p75Mm: number | null;
  readonly p95Mm: number | null;
  readonly maxMm: number | null;
  readonly motivosAbstencao: Record<string, number>;
}

/** Ponto da superfície do dente (lado interno da casca) onde uma amostra deu valor extremo. Localização aditiva; amostral. */
export interface PontoExtremo { readonly x: number; readonly y: number; readonly z: number; readonly mm: number; readonly regiao: RegiaoLente; /** Distância aproximada (até o vértice mais próximo) da face ao CONTORNO da superfície medida. Ausente em registros antigos. */ readonly distanciaContornoMm?: number }
/** Medição só com faces a mais de `guardaMm` do contorno: perto do contorno o raio escapa pela borda ou atravessa a dobra da casca e dá valor que não é espessura. */
export interface MedicaoInterior { readonly guardaMm: number; readonly faces: number; readonly global: QuantisRay; readonly extremos: { readonly menores: readonly PontoExtremo[]; readonly maiores: readonly PontoExtremo[] }; readonly facesMedidasNaFaixaDeGuarda: number }
export const GUARDA_CONTORNO_MM = 1.0;
export interface MedicaoRealLenteV2 {
  /** Até 5 menores e 5 maiores amostras válidas, com coordenada. Ausente em registros antigos. */
  readonly extremos?: { readonly menores: readonly PontoExtremo[]; readonly maiores: readonly PontoExtremo[] };
  /** Medição restrita ao interior da superfície (fora da faixa de guarda do contorno). Ausente em registros antigos. */
  readonly interior?: MedicaoInterior;
  readonly assinaturaReabertaSha256: string;
  readonly correspondenciaValidada: boolean;
  readonly motivoFalhaCorrespondencia: string | null;
  readonly receitaPedido: Receita;
  readonly global: QuantisRay;
  readonly porRegiao: Readonly<Record<RegiaoLente, QuantisRay>>;
}

export interface ConferenciaLenteV2 extends ConferenciaLente {
  readonly medicaoRaio: MedicaoRealLenteV2;
  readonly rayPorRegiao: Readonly<Record<RegiaoLente, QuantisRay>>;
  readonly espessuraSolicitadaMinMm: number;
  readonly espessuraSolicitadaMaxMm: number;
  readonly espessuraMedidaMinMm: number | null;
  readonly espessuraMedidaMaxMm: number | null;
}

interface FaceClassificada {
  readonly tri: Tri3;
  readonly papel: PapelFaceCasca;
  readonly area: number;
  readonly centro: V3;
}

interface Aabb {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
}

interface NoBvh {
  box: Aabb;
  indices: number[];
  esq?: NoBvh;
  dir?: NoBvh;
}

const f32 = (x: number): number => Math.fround(x);
const triF32 = (t: Tri3): Tri3 => [
  [f32(t[0][0]), f32(t[0][1]), f32(t[0][2])],
  [f32(t[1][0]), f32(t[1][1]), f32(t[1][2])],
  [f32(t[2][0]), f32(t[2][1]), f32(t[2][2])],
];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const areaTri3 = (t: Tri3): number => norm(cruz(sub(t[1], t[0]), sub(t[2], t[0]))) * 0.5;

function chaveVerticesOrdenados(t: Tri3): string {
  const vs = t.map((v) => `${f32(v[0])},${f32(v[1])},${f32(v[2])}`).sort();
  return vs.join("|");
}

function rotacoesCiclicas(t: Tri3): [string, string, string] {
  const s = (v: V3) => `${f32(v[0])},${f32(v[1])},${f32(v[2])}`;
  const a = s(t[0]), b = s(t[1]), c = s(t[2]);
  return [`${a}>${b}>${c}`, `${b}>${c}>${a}`, `${c}>${a}>${b}`];
}

function assinaturaFloat32(tris: readonly Tri3[]): string {
  const h = createHash("sha256");
  const chaves = tris.map((t) => rotacoesCiclicas(t).sort()[0]!).sort();
  for (const k of chaves) h.update(k).update("\n");
  return h.digest("hex");
}

function extrairTrisDoFloat64(buf: Float64Array): Tri3[] {
  if (buf.length % 9 !== 0) {
    throw new Error(`Float64Array do STL inválido: tamanho ${buf.length} não é múltiplo de 9.`);
  }
  const out: Tri3[] = [];
  for (let i = 0; i < buf.length; i += 9) {
    out.push(
      triF32([
        [buf[i]!, buf[i + 1]!, buf[i + 2]!],
        [buf[i + 3]!, buf[i + 4]!, buf[i + 5]!],
        [buf[i + 6]!, buf[i + 7]!, buf[i + 8]!],
      ]),
    );
  }
  return out;
}

function classificarCascaReaberta(
  reabertos: readonly Tri3[],
  externaRef: readonly Tri3[],
  internaRef: readonly Tri3[],
  cascaRef: readonly Tri3[],
): { ok: true; faces: FaceClassificada[]; sha: string } | { ok: false; motivo: string } {
  const falha = (motivo: string) => ({ ok: false as const, motivo });
  const chaveOrientada = (t: Tri3) => rotacoesCiclicas(t).sort()[0]!;
  const finito = (t: Tri3) => t.every(v => v.every(Number.isFinite));
  if (!externaRef.length || !internaRef.length || cascaRef.length < externaRef.length + internaRef.length ||
      reabertos.length !== cascaRef.length || !reabertos.length) {
    return falha("Contagem da casca reaberta incompatível com a referência.");
  }
  // O produtor construirLente monta [...externa, ...interna, ...paredes].
  // Verificamos essa convenção e mapeamos todo o multiconjunto, inclusive paredes.
  const refs = new Map<string, { papel: PapelFaceCasca; orientada: string }>();
  for (let i = 0; i < cascaRef.length; i++) {
    const t = triF32(cascaRef[i]!);
    if (!finito(t)) return falha("Coordenada não finita na referência.");
    const papel: PapelFaceCasca = i < externaRef.length ? "externa" :
      i < externaRef.length + internaRef.length ? "interna" : "parede";
    const explicita = papel === "externa" ? externaRef[i] :
      papel === "interna" ? internaRef[i-externaRef.length] : undefined;
    if (explicita && chaveOrientada(t) !== chaveOrientada(triF32(explicita))) {
      return falha("Convenção da casca incompatível com suas superfícies explícitas.");
    }
    const key = chaveVerticesOrdenados(t);
    // Duplicata em qualquer classe deixa a atribuição ambígua; não presumir.
    if (refs.has(key)) return falha("Face duplicada na referência (atribuição ambígua).");
    refs.set(key, { papel, orientada: chaveOrientada(t) });
  }
  const faces: FaceClassificada[] = [];
  for (const t of reabertos) {
    if (!finito(t)) return falha("Coordenada não finita no STL reaberto.");
    const key = chaveVerticesOrdenados(t), ref = refs.get(key);
    if (!ref) return falha("Face ausente na referência ou duplicada no STL reaberto.");
    if (ref.orientada !== chaveOrientada(t)) return falha("Winding divergente no STL reaberto.");
    refs.delete(key);
    const centro: V3 = [
      (t[0][0] + t[1][0] + t[2][0]) / 3,
      (t[0][1] + t[1][1] + t[2][1]) / 3,
      (t[0][2] + t[1][2] + t[2][2]) / 3,
    ];
    faces.push({ tri: t, papel: ref.papel, area: areaTri3(t), centro });
  }
  if (refs.size) return falha("Nem todas as faces referenciadas reapareceram no STL.");
  return { ok: true, faces, sha: assinaturaFloat32(reabertos) };
}

function boxTri(t: Tri3, pad: number): Aabb {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const v of t) {
    if (v[0] < minX) minX = v[0]; if (v[0] > maxX) maxX = v[0];
    if (v[1] < minY) minY = v[1]; if (v[1] > maxY) maxY = v[1];
    if (v[2] < minZ) minZ = v[2]; if (v[2] > maxZ) maxZ = v[2];
  }
  return {
    minX: minX - pad, minY: minY - pad, minZ: minZ - pad,
    maxX: maxX + pad, maxY: maxY + pad, maxZ: maxZ + pad,
  };
}

function unirBox(a: Aabb, b: Aabb): Aabb {
  return {
    minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), minZ: Math.min(a.minZ, b.minZ),
    maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY), maxZ: Math.max(a.maxZ, b.maxZ),
  };
}

function construirBvh(faces: readonly FaceClassificada[], indices: number[], pad: number, prof = 0): NoBvh {
  let box = boxTri(faces[indices[0]!]!.tri, pad);
  for (let i = 1; i < indices.length; i++) box = unirBox(box, boxTri(faces[indices[i]!]!.tri, pad));
  if (indices.length <= 16 || prof >= 24) return { box, indices };
  const dx = box.maxX - box.minX, dy = box.maxY - box.minY, dz = box.maxZ - box.minZ;
  const eixo = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
  const ord = [...indices].sort((ia, ib) => faces[ia]!.centro[eixo] - faces[ib]!.centro[eixo]);
  const mid = Math.floor(ord.length / 2);
  return {
    box,
    indices: [],
    esq: construirBvh(faces, ord.slice(0, mid), pad, prof + 1),
    dir: construirBvh(faces, ord.slice(mid), pad, prof + 1),
  };
}

function raioHitBox(orig: V3, dir: V3, box: Aabb, tMax: number): boolean {
  let tmin = 0, tmax = tMax;
  const origs = [orig[0], orig[1], orig[2]];
  const dirs = [dir[0], dir[1], dir[2]];
  const mins = [box.minX, box.minY, box.minZ];
  const maxs = [box.maxX, box.maxY, box.maxZ];
  for (let i = 0; i < 3; i++) {
    const o = origs[i]!, d = dirs[i]!, mn = mins[i]!, mx = maxs[i]!;
    if (Math.abs(d) < 1e-12) {
      if (o < mn || o > mx) return false;
    } else {
      const inv = 1 / d;
      let t1 = (mn - o) * inv, t2 = (mx - o) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
  }
  return true;
}

function consultarBvh(no: NoBvh, orig: V3, dir: V3, tMax: number, out: number[]): void {
  if (!raioHitBox(orig, dir, no.box, tMax)) return;
  if (no.indices.length) { out.push(...no.indices); return; }
  if (no.esq) consultarBvh(no.esq, orig, dir, tMax, out);
  if (no.dir) consultarBvh(no.dir, orig, dir, tMax, out);
}

function quantisVazios(motivos: Record<string, number>): QuantisRay {
  return {
    amostras: 0, abstencoes: 0, obstrucoes: 0, coberturaAmostral: 0, coberturaArea: 0,
    minMm: null, p25Mm: null, medianaMm: null, p75Mm: null, p95Mm: null, maxMm: null,
    motivosAbstencao: motivos,
  };
}

function montarQuantis(
  vals: number[],
  abstencoes: number,
  obstrucoes: number,
  areaMedida: number,
  areaTotal: number,
  motivos: Record<string, number>,
): QuantisRay {
  const total = vals.length + abstencoes;
  const coberturaAmostral = total > 0 ? vals.length / total : 0;
  const coberturaArea = areaTotal > 0 ? areaMedida / areaTotal : 0;
  if (!vals.length) {
    return {
      amostras: 0, abstencoes, obstrucoes, coberturaAmostral, coberturaArea,
      minMm: null, p25Mm: null, medianaMm: null, p75Mm: null, p95Mm: null, maxMm: null,
      motivosAbstencao: motivos,
    };
  }
  const s = [...vals].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]!;
  return {
    amostras: s.length, abstencoes, obstrucoes, coberturaAmostral, coberturaArea,
    minMm: s[0]!, p25Mm: q(0.25), medianaMm: q(0.5), p75Mm: q(0.75), p95Mm: q(0.95), maxMm: s[s.length - 1]!,
    motivosAbstencao: motivos,
  };
}

function regiaoPorRegiao(z: number, regiao: Regiao): RegiaoLente {
  const alt = regiao.zMax - regiao.zMin;
  if (!Number.isFinite(alt) || Math.abs(alt) <= 1e-9) return "meio";
  const u = (regiao.zMax - z) / alt;
  if (u < 0.33) return "cervical";
  if (u < 0.67) return "meio";
  return "incisal";
}

export function medirEspessuraRealLenteV2(
  lente: Pick<Lente, "interna" | "externa" | "casca" | "receita">,
  triangulosReabertosFloat64: Float64Array,
  regiao: Regiao,
  opcoesRaio: OpcoesRaioEspessura = { tMin: 1e-4, tMax: 10 },
  modo: "completo" | "bvh" = "completo",
): MedicaoRealLenteV2 {
  let reabertos: Tri3[];
  try {
    reabertos = extrairTrisDoFloat64(triangulosReabertosFloat64);
  } catch (e) {
    const motivo = `FALHA_REABERTURA: ${(e as Error).message}`;
    const vazio = quantisVazios({ [motivo]: 1 });
    return {
      assinaturaReabertaSha256: "",
      correspondenciaValidada: false,
      motivoFalhaCorrespondencia: motivo,
      receitaPedido: lente.receita,
      global: vazio,
      porRegiao: { cervical: vazio, meio: vazio, incisal: vazio },
    };
  }

  const classif = classificarCascaReaberta(reabertos, lente.externa, lente.interna, lente.casca);
  if (!classif.ok) {
    const vazio = quantisVazios({ [classif.motivo]: 1 });
    return {
      assinaturaReabertaSha256: assinaturaFloat32(reabertos),
      correspondenciaValidada: false,
      motivoFalhaCorrespondencia: classif.motivo,
      receitaPedido: lente.receita,
      global: vazio,
      porRegiao: { cervical: vazio, meio: vazio, incisal: vazio },
    };
  }

  const { faces, sha } = classif;
  const alt = regiao.zMax - regiao.zMin;
  if (!Number.isFinite(alt) || alt <= 1e-9) {
    const motivo = "REGIAO_INVALIDA";
    const vazio = quantisVazios({ [motivo]: 1 });
    return { assinaturaReabertaSha256: sha, correspondenciaValidada: false, motivoFalhaCorrespondencia: motivo,
      receitaPedido: lente.receita, global: vazio, porRegiao: { cervical: vazio, meio: vazio, incisal: vazio } };
  }
  const tMax = opcoesRaio.tMax ?? 10;
  const todosIndices = faces.map((_, i) => i);
  // Varredura integral é referência inicial: o BVH é opcional e só após comparação
  // com a referência no mesmo STL real, incluindo casos quase paralelos/coplanares.
  let diamMax = 0;
  for (const { tri } of faces) diamMax = Math.max(diamMax,
    norm(sub(tri[0], tri[1])), norm(sub(tri[1], tri[2])), norm(sub(tri[2], tri[0])));
  const pad = Math.max(opcoesRaio.epsAgrupamentoMm ?? 1e-3, 1e-2,
    Math.sqrt(opcoesRaio.epsArea ?? 1e-12) + 1e-4 * tMax + 3 * (opcoesRaio.epsBorda ?? 1e-6) * diamMax);
  const bvh = modo === "bvh" ? construirBvh(faces, todosIndices, pad) : null;

  const acc = {
    cervical: { vals: [] as number[], abs: 0, obs: 0, areaMed: 0, areaTot: 0, motivos: {} as Record<string, number> },
    meio: { vals: [] as number[], abs: 0, obs: 0, areaMed: 0, areaTot: 0, motivos: {} as Record<string, number> },
    incisal: { vals: [] as number[], abs: 0, obs: 0, areaMed: 0, areaTot: 0, motivos: {} as Record<string, number> },
  };
  const allVals: number[] = [];
  const pontos: PontoExtremo[] = [];
  // contorno da superfície medida = arestas das faces internas sem aresta gêmea (vértices idênticos, pois vêm do mesmo STL reaberto)
  const kv = (q: readonly number[]) => `${q[0]},${q[1]},${q[2]}`;
  const ares = new Map<string, boolean>();
  for (const f of faces) if (f.papel === "interna") for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const k = `${kv(f.tri[a]!)}>${kv(f.tri[b]!)}`, r = `${kv(f.tri[b]!)}>${kv(f.tri[a]!)}`; ares.set(k, false); if (ares.has(r)) { ares.set(r, true); ares.set(k, true); } }
  const bordaPts: V3[] = []; const vistos = new Set<string>();
  for (const f of faces) if (f.papel === "interna") for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) if (ares.get(`${kv(f.tri[a]!)}>${kv(f.tri[b]!)}`) === false) for (const v of [f.tri[a]!, f.tri[b]!]) { const k = kv(v); if (!vistos.has(k)) { vistos.add(k); bordaPts.push([v[0], v[1], v[2]] as V3); } }
  const distContorno = (c: V3) => { let m = Infinity; for (const q of bordaPts) { const dx = c[0] - q[0], dy = c[1] - q[1], dz = c[2] - q[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 < m) m = d2; } return Math.sqrt(m); };
  const intVals: number[] = [], intPontos: PontoExtremo[] = []; let intAbs = 0, intObs = 0, intAreaMed = 0, intAreaTot = 0, intFaces = 0; const intMotivos: Record<string, number> = {};
  let allAbs = 0, allObs = 0, allAreaMed = 0, allAreaTot = 0;
  const allMotivos: Record<string, number> = {};

  const incMotivo = (b: (typeof acc)[RegiaoLente], m: string) => {
    allMotivos[m] = (allMotivos[m] ?? 0) + 1;
    b.motivos[m] = (b.motivos[m] ?? 0) + 1;
  };

  for (let i = 0; i < faces.length; i++) {
    const f = faces[i]!;
    if (f.papel !== "interna") continue;

    const reg = regiaoPorRegiao(f.centro[2], regiao);
    const b = acc[reg];
    const dC = bordaPts.length ? distContorno(f.centro) : Infinity, dentro = dC > GUARDA_CONTORNO_MM;
    if (dentro) { intFaces++; intAreaTot += f.area; }
    allAreaTot += f.area;
    b.areaTot += f.area;

    const nRaw = cruz(sub(f.tri[1], f.tri[0]), sub(f.tri[2], f.tri[0]));
    const len = norm(nRaw);
    if (!Number.isFinite(len) || len <= 1e-12) {
      allAbs++; b.abs++; if (dentro) intAbs++;
      incMotivo(b, "NORMAL_INVALIDA");
      continue;
    }

    // Interna tem winding invertido em relação à externa; direção para fora é -n/len
    const dir: V3 = [-nRaw[0] / len, -nRaw[1] / len, -nRaw[2] / len];
    const candIdx: number[] = bvh ? [] : todosIndices;
    if (bvh) consultarBvh(bvh, f.centro, dir, tMax, candIdx);

    const uniao: Tri3[] = [];
    const mapaPapel: PapelFaceCasca[] = [];
    for (const ci of candIdx) {
      if (ci === i) continue; // exclui apenas a própria face de origem
      uniao.push(faces[ci]!.tri);
      mapaPapel.push(faces[ci]!.papel);
    }

    const res: ResultadoEspessuraRaio = medirEspessuraPorRaio(f.centro, dir, uniao, opcoesRaio);
    if (res.status === "abster") {
      allAbs++; b.abs++; if (dentro) { intAbs++; intMotivos[res.motivo] = (intMotivos[res.motivo] ?? 0) + 1; }
      incMotivo(b, res.motivo);
      continue;
    }

    const papelHit = mapaPapel[res.indiceTriangulo];
    if (papelHit !== "externa") {
      allAbs++; b.abs++;
      allObs++; b.obs++; if (dentro) { intAbs++; intObs++; const m = papelHit === "parede" ? "OBSTRUCAO_PAREDE" : "OBSTRUCAO_INTERNA"; intMotivos[m] = (intMotivos[m] ?? 0) + 1; }
      incMotivo(b, papelHit === "parede" ? "OBSTRUCAO_PAREDE" : "OBSTRUCAO_INTERNA");
      continue;
    }

    allVals.push(res.distanciaMm);
    const pto: PontoExtremo = { x: f.centro[0], y: f.centro[1], z: f.centro[2], mm: res.distanciaMm, regiao: reg, ...(Number.isFinite(dC) ? { distanciaContornoMm: Math.round(dC * 1000) / 1000 } : {}) };
    pontos.push(pto);
    if (dentro) { intVals.push(res.distanciaMm); intPontos.push(pto); intAreaMed += f.area; }
    b.vals.push(res.distanciaMm);
    allAreaMed += f.area;
    b.areaMed += f.area;
  }

  return {
    assinaturaReabertaSha256: sha,
    correspondenciaValidada: true,
    motivoFalhaCorrespondencia: null,
    receitaPedido: lente.receita,
    extremos: { menores: [...pontos].sort((a, b) => a.mm - b.mm).slice(0, 5), maiores: [...pontos].sort((a, b) => b.mm - a.mm).slice(0, 5) },
    ...(bordaPts.length ? { interior: { guardaMm: GUARDA_CONTORNO_MM, faces: intFaces, global: montarQuantis(intVals, intAbs, intObs, intAreaMed, intAreaTot, intMotivos),
      extremos: { menores: [...intPontos].sort((a, b) => a.mm - b.mm).slice(0, 5), maiores: [...intPontos].sort((a, b) => b.mm - a.mm).slice(0, 5) },
      facesMedidasNaFaixaDeGuarda: pontos.length - intPontos.length } } : {}),
    global: montarQuantis(allVals, allAbs, allObs, allAreaMed, allAreaTot, allMotivos),
    porRegiao: {
      cervical: montarQuantis(acc.cervical.vals, acc.cervical.abs, acc.cervical.obs, acc.cervical.areaMed, acc.cervical.areaTot, acc.cervical.motivos),
      meio: montarQuantis(acc.meio.vals, acc.meio.abs, acc.meio.obs, acc.meio.areaMed, acc.meio.areaTot, acc.meio.motivos),
      incisal: montarQuantis(acc.incisal.vals, acc.incisal.abs, acc.incisal.obs, acc.incisal.areaMed, acc.incisal.areaTot, acc.incisal.motivos),
    },
  };
}
