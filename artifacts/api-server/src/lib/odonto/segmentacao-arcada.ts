// PAXMED Odonto 4D — segmentação GEOMÉTRICA da superfície escaneada (sem cor, sem IA, sem provedor externo).
// Distingue dente, gengiva, linha cervical estimada e região incerta a partir da própria malha medida.
// NÃO altera a geometria: devolve só rótulos por triângulo. Não inventa raiz, osso nem cor capturada.
// FDI é ESTIMADO (contagem a partir da linha média do arco); lateralidade (direita/esquerda) NÃO é determinável pelo STL.

export const VERSAO_ALGORITMO = "geo-cervical-v1";
export const ROTULO = { GENGIVA: 0, DENTE: 1, CERVICAL: 2, INCERTO: 3 } as const;
export type Arcada = "superior" | "inferior";

export interface MalhaLida { n: number; pos: Float32Array } // 9 floats por triângulo
export interface DenteSeg {
  indice: number; fdi: number | null; confianca: "alta" | "media" | "baixa"; confiancaNum: number;
  triangulos: number; larguraMm: number; alturaCoroaMm: number; centro: [number, number, number]; estado: "estimado" | "incerto";
}
export interface ResultadoSeg {
  arcada: Arcada; versao: string; triangulos: number; rotulos: Uint8Array; dente: Uint8Array; // dente: 0 = nenhum, senão indice (1..N)
  dentes: DenteSeg[]; fracoes: { dente: number; gengiva: number; cervical: number; incerto: number };
  orientacao: { confianca: number; coroaParaCima: boolean }; lateralidade: "nao_determinada";
  avisos: string[]; valida: boolean; motivoInvalida: string | null;
}

export function lerStlBinario(b: Buffer): MalhaLida {
  if (b.length < 84) throw new Error("STL curto demais.");
  const n = b.readUInt32LE(80);
  if (84 + n * 50 !== b.length) throw new Error("STL binário inconsistente (tamanho não bate com a contagem de triângulos).");
  const pos = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; for (let k = 0; k < 9; k++) pos[i * 9 + k] = b.readFloatLE(o + k * 4); }
  for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i]!)) throw new Error("STL com coordenada inválida.");
  return { n, pos };
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Autovetores de matriz simétrica 3x3 (Jacobi). Retorna vetores por ordem decrescente de autovalor. */
function pca(c: number[][]): { vet: V3[]; val: number[] } {
  const a = c.map((r) => r.slice()); const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) {
    let p = 0, q = 1, m = Math.abs(a[0]![1]!);
    if (Math.abs(a[0]![2]!) > m) { p = 0; q = 2; m = Math.abs(a[0]![2]!); }
    if (Math.abs(a[1]![2]!) > m) { p = 1; q = 2; m = Math.abs(a[1]![2]!); }
    if (m < 1e-12) break;
    const th = 0.5 * Math.atan2(2 * a[p]![q]!, a[q]![q]! - a[p]![p]!), cs = Math.cos(th), sn = Math.sin(th);
    for (let k = 0; k < 3; k++) { const akp = a[k]![p]!, akq = a[k]![q]!; a[k]![p] = cs * akp - sn * akq; a[k]![q] = sn * akp + cs * akq; }
    for (let k = 0; k < 3; k++) { const apk = a[p]![k]!, aqk = a[q]![k]!; a[p]![k] = cs * apk - sn * aqk; a[q]![k] = sn * apk + cs * aqk; }
    for (let k = 0; k < 3; k++) { const vkp = v[k]![p]!, vkq = v[k]![q]!; v[k]![p] = cs * vkp - sn * vkq; v[k]![q] = sn * vkp + cs * vkq; }
  }
  const val = [a[0]![0]!, a[1]![1]!, a[2]![2]!];
  const ord = [0, 1, 2].sort((x, y) => val[y]! - val[x]!);
  return { val: ord.map((i) => val[i]!), vet: ord.map((i) => [v[0]![i]!, v[1]![i]!, v[2]![i]!] as V3) };
}

const quantil = (xs: ArrayLike<number>, q: number): number => { const a = Array.from(xs).sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.max(0, Math.floor(q * (a.length - 1))))] ?? 0; };

/** Posições (por contagem a partir da linha média) para FDI: dentes de um lado 1..8, do outro 1..8. */
export function fdiPorPosicao(arcada: Arcada, ladoA: number, ladoB: number, trocar: boolean): (number | null)[] {
  // ladoA = dentes contados a partir da linha média no sentido t crescente; ladoB no decrescente.
  const quadA = arcada === "superior" ? (trocar ? 2 : 1) : (trocar ? 3 : 4);
  const quadB = arcada === "superior" ? (trocar ? 1 : 2) : (trocar ? 4 : 3);
  const out: (number | null)[] = [];
  for (let i = ladoB; i >= 1; i--) out.push(i <= 8 ? quadB * 10 + i : null);
  for (let i = 1; i <= ladoA; i++) out.push(i <= 8 ? quadA * 10 + i : null);
  return out;
}

export function segmentarArcada(m: MalhaLida, arcada: Arcada, opcoes: { trocarLados?: boolean; /** sinal de z para onde apontam as coroas (-1 superior, +1 inferior, no eixo comum das duas arcadas do mesmo escaneamento); sem isso a orientação vem só da rugosidade */ coroaParaZ?: 1 | -1; /** profundidade mínima (mm) do vale entre dentes; padrão 0,5. Menor = separa dentes pequenos e rasos (incisivos inferiores), com mais risco de cortar um dente em dois */ profMinValeMm?: number; progresso?: (etapa: string, pct: number) => void } = {}): ResultadoSeg {
  const { n, pos } = m; const prog = opcoes.progresso ?? (() => {});
  const avisos: string[] = [];
  prog("Soldando vértices e calculando normais", 5);
  const idx = new Map<string, number>(); const vx: number[] = [];
  const tri = new Int32Array(n * 3);
  const chave = (x: number, y: number, z: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const x = pos[i * 9 + k * 3]!, y = pos[i * 9 + k * 3 + 1]!, z = pos[i * 9 + k * 3 + 2]!; const ky = chave(x, y, z);
    let id = idx.get(ky); if (id === undefined) { id = vx.length / 3; idx.set(ky, id); vx.push(x, y, z); } tri[i * 3 + k] = id;
  }
  const P = (i: number): V3 => [vx[i * 3]!, vx[i * 3 + 1]!, vx[i * 3 + 2]!];
  const nrm: V3[] = new Array(n), cen: V3[] = new Array(n), area = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = P(tri[i * 3]!), b = P(tri[i * 3 + 1]!), c = P(tri[i * 3 + 2]!); const cr = cross(sub(b, a), sub(c, a));
    area[i] = Math.hypot(...cr) / 2; nrm[i] = norm(cr); cen[i] = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
  }
  // adjacência por aresta
  const arestas = new Map<number, number>(); const adj: number[][] = Array.from({ length: n }, () => []);
  const nv = vx.length / 3;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const a = tri[i * 3 + k]!, b = tri[i * 3 + ((k + 1) % 3)]!; const key = Math.min(a, b) * nv + Math.max(a, b);
    const o = arestas.get(key); if (o === undefined) arestas.set(key, i); else { adj[i]!.push(o); adj[o]!.push(i); }
  }
  prog("Calculando eixos do arco", 15);
  let at = 0; const mean: V3 = [0, 0, 0];
  for (let i = 0; i < n; i++) { at += area[i]!; for (let k = 0; k < 3; k++) mean[k]! += cen[i]![k]! * area[i]!; }
  for (let k = 0; k < 3; k++) mean[k]! /= at;
  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) { const d = sub(cen[i]!, mean); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov[r]![c]! += d[r]! * d[c]! * area[i]!; }
  const { vet } = pca(cov.map((r) => r.map((x) => x / at)));
  const e1 = vet[0]!, e2 = vet[1]!; let e3 = vet[2]!;
  // rugosidade por triângulo (1 - média do cosseno entre normais vizinhas)
  const rug = new Float32Array(n);
  for (let i = 0; i < n; i++) { const A = adj[i]!; if (!A.length) continue; let s = 0; for (const j of A) s += 1 - dot(nrm[i]!, nrm[j]!); rug[i] = s / A.length; }
  const h0 = new Float32Array(n); for (let i = 0; i < n; i++) h0[i] = dot(sub(cen[i]!, mean), e3);
  const hLo = quantil(h0, 0.25), hHi = quantil(h0, 0.75);
  let rTop = 0, nTop = 0, rBot = 0, nBot = 0;
  for (let i = 0; i < n; i++) { if (h0[i]! >= hHi) { rTop += rug[i]!; nTop++; } else if (h0[i]! <= hLo) { rBot += rug[i]!; nBot++; } }
  rTop /= Math.max(1, nTop); rBot /= Math.max(1, nBot);
  let coroaParaCima = rTop >= rBot;
  if (opcoes.coroaParaZ) { coroaParaCima = opcoes.coroaParaZ * e3[2] >= 0; avisos.push(`Orientação coroa/gengiva imposta pelo eixo z comum das duas arcadas (coroas para ${opcoes.coroaParaZ > 0 ? "+z" : "-z"}); a medida por rugosidade ${rTop >= rBot ? "concordou" : "discordou"} em relação ao eixo escolhido.`); }
  if (!coroaParaCima) e3 = [-e3[0], -e3[1], -e3[2]];
  const confOri = Math.min(1, Math.abs(rTop - rBot) / (Math.max(rTop, rBot) || 1) * 2);
  if (confOri < 0.15) avisos.push("Orientação coroa/gengiva pouco segura (rugosidade parecida nos dois lados).");
  const u = new Float32Array(n), v = new Float32Array(n), h = new Float32Array(n);
  for (let i = 0; i < n; i++) { const d = sub(cen[i]!, mean); u[i] = dot(d, e1); v[i] = dot(d, e2); h[i] = dot(d, e3); }
  prog("Localizando a abertura do arco", 25);
  // centro do arco no plano e ângulo em torno dele
  let cu = 0, cv = 0, cw = 0; for (let i = 0; i < n; i++) { cu += u[i]! * area[i]!; cv += v[i]! * area[i]!; cw += area[i]!; } cu /= cw; cv /= cw;
  const ang = new Float32Array(n); for (let i = 0; i < n; i++) ang[i] = Math.atan2(v[i]! - cv, u[i]! - cu);
  const NB = 72; const hist = new Float64Array(NB);
  for (let i = 0; i < n; i++) hist[Math.min(NB - 1, Math.floor(((ang[i]! + Math.PI) / (2 * Math.PI)) * NB))]! += area[i]!;
  // abertura = janela angular (30 graus) de menor área, suavizada
  let melhor = 0, menor = Infinity; const J = 6;
  for (let s = 0; s < NB; s++) { let t = 0; for (let k = 0; k < J; k++) t += hist[(s + k) % NB]!; if (t < menor) { menor = t; melhor = s; } }
  const angAbertura = -Math.PI + ((melhor + J / 2) / NB) * 2 * Math.PI;
  const t = new Float32Array(n); // 0..2pi a partir da abertura
  for (let i = 0; i < n; i++) { let d = ang[i]! - angAbertura; while (d < 0) d += 2 * Math.PI; while (d >= 2 * Math.PI) d -= 2 * Math.PI; t[i] = d; }
  // raio no plano: descarta triângulos muito dentro do arco (língua/palato) — mantêm-se, mas só fatia por t
  prog("Estimando a linha cervical por região", 40);
  const NS = 120; const sector = new Int16Array(n); for (let i = 0; i < n; i++) sector[i] = Math.min(NS - 1, Math.floor((t[i]! / (2 * Math.PI)) * NS));
  // concavidade: aresta côncava com ângulo relevante
  const cervH: number[] = new Array(NS).fill(NaN), cervConf: number[] = new Array(NS).fill(0);
  const hMin = quantil(h, 0.01), hMax = quantil(h, 0.995);
  const NH = 48; const faixa = (hMax - hMin) / NH || 1;
  const dens = Array.from({ length: NS }, () => new Float64Array(NH));
  for (let i = 0; i < n; i++) for (const j of adj[i]!) {
    if (j < i) continue;
    const ang2 = Math.acos(Math.max(-1, Math.min(1, dot(nrm[i]!, nrm[j]!))));
    if (ang2 < 0.35) continue;
    const concavo = dot(sub(cen[j]!, cen[i]!), nrm[i]!) > 1e-5; if (!concavo) continue;
    const b = Math.min(NH - 1, Math.max(0, Math.floor((h[i]! - hMin) / faixa))); dens[sector[i]!]![b]! += ang2 * (area[i]! + area[j]!);
  }
  for (let s = 0; s < NS; s++) {
    const d = dens[s]!; let tot = 0; for (let b = 0; b < NH; b++) tot += d[b]!;
    if (tot <= 0) continue;
    // faixa plausível: entre 30% e 85% da altura total
    let bm = -1, vm = 0; for (let b = Math.floor(NH * 0.3); b < Math.floor(NH * 0.85); b++) { const w = d[b - 1]! + d[b]! * 2 + d[b + 1]!; if (w > vm) { vm = w; bm = b; } }
    if (bm < 0) continue; const media = tot / NH * 4; cervH[s] = hMin + (bm + 0.5) * faixa; cervConf[s] = media > 0 ? vm / media : 0;
  }
  // suaviza a linha cervical entre setores vizinhos (mediana móvel), mantendo a confiança local
  const cervS = cervH.slice();
  for (let s = 0; s < NS; s++) { const w: number[] = []; for (let k = -3; k <= 3; k++) { const x = cervH[(s + k + NS) % NS]!; if (!Number.isNaN(x)) w.push(x); } if (w.length) { w.sort((a, b) => a - b); cervS[s] = w[Math.floor(w.length / 2)]!; } }
  prog("Rotulando dente, gengiva e região incerta", 60);
  const rotulos = new Uint8Array(n);
  const faixaCerv = 0.45; // mm: metade da largura da faixa de linha cervical
  const confOk = 2.0, confBaixa = 1.2;
  for (let i = 0; i < n; i++) {
    const s = sector[i]!; const ch = cervS[s]!;
    if (Number.isNaN(ch)) { rotulos[i] = ROTULO.INCERTO; continue; }
    const c = cervConf[s]!;
    if (c < confBaixa) { rotulos[i] = Math.abs(h[i]! - ch) < 2.0 ? ROTULO.INCERTO : (h[i]! > ch ? ROTULO.DENTE : ROTULO.GENGIVA); continue; }
    const d = h[i]! - ch;
    if (Math.abs(d) <= faixaCerv) rotulos[i] = ROTULO.CERVICAL;
    else if (d > 0) rotulos[i] = c >= confOk || d > 1.2 ? ROTULO.DENTE : ROTULO.INCERTO;
    else rotulos[i] = ROTULO.GENGIVA;
  }
  prog("Separando os dentes ao longo do arco", 75);
  // perfil de altura da coroa por posição no arco; vales = espaços interproximais
  const NF = 360; const topo = new Float32Array(NF).fill(-Infinity); const cont = new Int32Array(NF);
  for (let i = 0; i < n; i++) if (rotulos[i] === ROTULO.DENTE) { const f = Math.min(NF - 1, Math.floor((t[i]! / (2 * Math.PI)) * NF)); if (h[i]! > topo[f]!) topo[f] = h[i]!; cont[f]!++; }
  const ocupado: boolean[] = Array.from(cont, (c) => c > 3);
  // intervalo contíguo ocupado maior = fita de coroas
  let ini = -1, fim = -1, bi = 0, bl = 0; for (let f = 0; f <= NF; f++) { if (f < NF && ocupado[f]) { if (ini < 0) ini = f; } else if (ini >= 0) { if (f - ini > bl) { bl = f - ini; bi = ini; } ini = -1; } }
  const dentesSeg: DenteSeg[] = []; const dente = new Uint8Array(n);
  let valida = true, motivo: string | null = null;
  if (bl < NF * 0.2) { valida = false; motivo = "Não foi possível identificar uma fita contínua de coroas no arco."; }
  let corte: number[] = [];
  if (valida) {
    const f0 = bi, f1 = bi + bl; const raw: number[] = []; for (let f = f0; f < f1; f++) raw.push(Number.isFinite(topo[f]!) ? topo[f]! : NaN);
    const sm = raw.map((_, i) => { let s = 0, c = 0; for (let k = -3; k <= 3; k++) { const x = raw[i + k]; if (x !== undefined && !Number.isNaN(x)) { s += x; c++; } } return c ? s / c : NaN; });
    const vales: { i: number; prof: number }[] = [];
    for (let i = 4; i < sm.length - 4; i++) {
      const x = sm[i]!; if (Number.isNaN(x)) continue; let ehMin = true; for (let k = -4; k <= 4; k++) if (k !== 0 && !(sm[i + k]! >= x)) { ehMin = false; break; }
      if (!ehMin) continue;
      const esq = Math.max(...sm.slice(Math.max(0, i - 25), i).filter((q) => !Number.isNaN(q)), x), dir = Math.max(...sm.slice(i + 1, Math.min(sm.length, i + 26)).filter((q) => !Number.isNaN(q)), x);
      const prof = Math.min(esq, dir) - x; if (prof >= (opcoes.profMinValeMm ?? 0.5)) vales.push({ i: i + f0, prof });
    }
    vales.sort((a, b) => b.prof - a.prof);
    const escolhidos = vales.slice(0, 15).sort((a, b) => a.i - b.i);
    // junta vales a menos de 6 fatias (≈6 graus)
    const fin: number[] = []; for (const vv of escolhidos) if (!fin.length || vv.i - fin[fin.length - 1]! >= 6) fin.push(vv.i);
    corte = fin;
    const limites = [f0, ...fin, f1]; const nDentes = limites.length - 1;
    if (nDentes < 6 || nDentes > 16) { valida = false; motivo = `Número de dentes estimado (${nDentes}) fora do plausível (6 a 16); a separação não é confiável.`; }
    else {
      const meio = (Math.PI / (2 * Math.PI)) * NF; // t = pi (oposto à abertura)
      let linhaMedia = 0, menorD = Infinity; for (let k = 1; k < limites.length - 1; k++) { const d = Math.abs(limites[k]! - meio); if (d < menorD) { menorD = d; linhaMedia = k; } }
      const ladoB = linhaMedia, ladoA = nDentes - linhaMedia; // ladoB: índices < linhaMedia (t menor)
      if (Math.abs(ladoA - ladoB) > 3) avisos.push(`Arco assimétrico na contagem (${ladoB} de um lado, ${ladoA} do outro): confira ausências antes de aceitar a numeração FDI.`);
      const fdis = fdiPorPosicao(arcada, ladoA, ladoB, !!opcoes.trocarLados);
      // atribui cada triângulo de dente à fatia
      const ciclos = limites.slice(1, -1);
      const dentesInfo = Array.from({ length: nDentes }, () => ({ n: 0, u0: Infinity, u1: -Infinity, hMax: -Infinity, hMin: Infinity, c: [0, 0, 0] as V3, conf: 0, cn: 0 }));
      for (let i = 0; i < n; i++) {
        if (rotulos[i] !== ROTULO.DENTE && rotulos[i] !== ROTULO.CERVICAL && rotulos[i] !== ROTULO.INCERTO) continue;
        const f = (t[i]! / (2 * Math.PI)) * NF; if (f < f0 || f >= f1) continue;
        let k = 0; while (k < ciclos.length && f >= ciclos[k]!) k++;
        if (rotulos[i] === ROTULO.DENTE || rotulos[i] === ROTULO.CERVICAL) dente[i] = k + 1;
        if (rotulos[i] === ROTULO.DENTE) { const d = dentesInfo[k]!; d.n++; d.hMax = Math.max(d.hMax, h[i]!); d.hMin = Math.min(d.hMin, h[i]!); d.u0 = Math.min(d.u0, t[i]!); d.u1 = Math.max(d.u1, t[i]!); for (let q = 0; q < 3; q++) d.c[q]! += cen[i]![q]!; }
      }
      for (let k = 0; k < nDentes; k++) {
        const d = dentesInfo[k]!; if (d.n === 0) continue;
        const centro: V3 = [d.c[0]! / d.n, d.c[1]! / d.n, d.c[2]! / d.n];
        // largura = comprimento de arco aproximado pelo raio médio * amplitude angular
        let rm = 0, rc = 0; for (let i = 0; i < n; i += 7) if (dente[i] === k + 1 && rotulos[i] === ROTULO.DENTE) { rm += Math.hypot(u[i]! - cu, v[i]! - cv); rc++; }
        const larg = (d.u1 - d.u0) * (rm / Math.max(1, rc)); const alt = d.hMax - d.hMin;
        // confiança: profundidade dos vales vizinhos + confiança cervical local
        const sc: number[] = []; for (let s = 0; s < NS; s++) { const f = (s / NS) * NF; if (f >= limites[k]! && f < limites[k + 1]!) sc.push(Math.min(1, cervConf[s]! / 4)); }
        const cc = sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : 0;
        const larguraOk = larg >= 4 && larg <= 14; const conf = Math.round((0.55 * cc + 0.45 * (larguraOk ? 1 : 0.3)) * 100) / 100;
        dentesSeg.push({ indice: k + 1, fdi: fdis[k] ?? null, confianca: conf >= 0.7 ? "alta" : conf >= 0.45 ? "media" : "baixa", confiancaNum: conf, triangulos: d.n, larguraMm: Math.round(larg * 10) / 10, alturaCoroaMm: Math.round(alt * 10) / 10, centro, estado: larguraOk && conf >= 0.3 ? "estimado" : "incerto" });
      }
    }
  }
  let fd = 0, fg = 0, fc = 0, fi = 0, tot = 0;
  for (let i = 0; i < n; i++) { tot += area[i]!; const r = rotulos[i]; if (r === ROTULO.DENTE) fd += area[i]!; else if (r === ROTULO.GENGIVA) fg += area[i]!; else if (r === ROTULO.CERVICAL) fc += area[i]!; else fi += area[i]!; }
  const fr = { dente: fd / tot, gengiva: fg / tot, cervical: fc / tot, incerto: fi / tot };
  if (valida && (fr.dente < 0.04 || fr.gengiva < 0.04)) { valida = false; motivo = "Quase toda a superfície recebeu um único rótulo: segmentação rejeitada em vez de pintar cor uniforme."; }
  if (valida && fr.incerto > 0.6) { valida = false; motivo = "Mais de 60% da superfície ficou incerta; resultado não confiável."; }
  if (valida && fr.incerto > 0.25) avisos.push("Parte relevante da superfície ficou como região incerta; veja o mapa de confiança.");
  prog("Segmentação concluída", 95);
  return { arcada, versao: VERSAO_ALGORITMO, triangulos: n, rotulos, dente, dentes: dentesSeg, fracoes: fr, orientacao: { confianca: Math.round(confOri * 100) / 100, coroaParaCima }, lateralidade: "nao_determinada", avisos, valida, motivoInvalida: motivo };
}
