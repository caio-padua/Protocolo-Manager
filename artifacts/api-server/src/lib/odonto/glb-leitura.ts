// PX-ODONTO-08 (E1 + R3): leitura estrita de GLB (glTF 2.0 binário) para o manifesto. Só LÊ e mede; nunca altera os bytes.
//
// PERFIL ESTÁTICO RESTRITO DE CONFERÊNCIA: GLB autocontido (um bloco JSON + um bloco BIN), posições FLOAT VEC3 estáticas, cena ativa declarada.
// O servidor LÊ os vértices reais do bloco BIN e compara com os limites mínimo e máximo declarados no JSON (a comparação é exata no domínio float32:
// isso é a precisão do formato, NÃO uma tolerância clínica). Só os vértices reais definem a caixa devolvida; o número declarado nunca é confiado.
//
// Três estados, para não regredir a visualização de arquivos antigos:
//   verificado       perfil cumprido e todas as posições conferidas contra os limites declarados            -> valido = true
//   nao_verificavel  GLB legível, mas com recurso fora do perfil (compressão, esparso, animação, buffer externo...) -> valido = false, visualizavel = true
//   invalido         arquivo truncado, incoerente ou com limites declarados que não batem com os vértices      -> valido = false
// O que o perfil não consegue conferir NUNCA vira "valido": fica declarado como não verificável.
export type EstadoGlb = "verificado" | "nao_verificavel" | "invalido";
type V3 = [number, number, number];
export interface CaixaGlb { min: V3; max: V3 }
export interface CamadaGlb { nome: string; nomes: string[]; malha: number; vertices: number; triangulos: number; caixa: CaixaGlb }
export interface MalhaGlb { nome: string; nomes: string[]; malha: number; triangulos: Float64Array }
export interface LeituraGlb {
  valido: boolean; estado: EstadoGlb; motivo: string | null; visualizavel: boolean;
  /** Nomes dos nós alcançáveis na cena ativa (compatível com o E1). Nome NÃO prova camada. */
  camadas: string[];
  /** Camadas REAIS: malhas distintas, alcançáveis na cena ativa, com vértices conferidos. Dois nós apontando para a mesma malha contam uma vez. */
  camadasReais: CamadaGlb[];
  caixa: CaixaGlb | null; temTransformacao: boolean; vertices: number; triangulos: number;
  /** Triângulos por camada real (só quando pedido em `incluirTriangulos`). */
  malhas?: MalhaGlb[];
  /** Nomes das camadas tratadas como guia decorativa (fora da prova) quando `camadasSuperficie` foi informada. */
  guias?: string[];
}
export interface LimitesGlb { maxBytes: number; maxJsonBytes: number; maxNos: number; maxAcessores: number; maxVertices: number }
/** Valores de partida. Em produção de homologação vêm do banco (odonto_manifesto_parametros), editáveis sem mexer no código. */
export const LIMITES_GLB_PADRAO: Readonly<LimitesGlb> = { maxBytes: 200 * 1024 * 1024, maxJsonBytes: 2_000_000, maxNos: 512, maxAcessores: 1024, maxVertices: 4_000_000 };
export interface OpcoesLeituraGlb {
  limites?: Partial<LimitesGlb>; incluirTriangulos?: boolean;
  /** PX-E1-24F: perfil estrito de SUPERFÍCIE. Toda camada de superfície precisa ser só triângulos (modo 4), com área positiva e índices válidos. Sem triângulo na cena = não verificável. */
  exigirSuperficies?: boolean;
  /** PX-E1-24F: nomes das camadas DECLARADAS como superfície. Sem a lista, toda camada é superfície. Camada fora da lista é guia decorativa: o perfil estrito não a julga e ela fica fora da prova (triângulos e caixa). */
  camadasSuperficie?: readonly string[];
}

const nat = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const num3 = (v: unknown): V3 | null => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? [v[0] as number, v[1] as number, v[2] as number] : null);
const IDENT = { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } as const;
const igualA = (v: unknown, ref: readonly number[]) => Array.isArray(v) && v.length === ref.length && v.every((x, i) => x === ref[i]);
/** Nó com matriz, translação, rotação ou escala que NÃO seja a identidade: a posição não pode ser verificada no servidor. */
const nóTransforma = (n: any): boolean => !!n && (["translation", "rotation", "scale", "matrix"] as const).some((k) => n[k] !== undefined && !igualA(n[k], IDENT[k]));

/** Área total (soma de metade do produto vetorial) de triângulos soltos, 9 números por triângulo. */
function areaTotal(t: Float64Array): number {
  let a = 0;
  for (let o = 0; o + 8 < t.length; o += 9) {
    const ux = t[o + 3]! - t[o]!, uy = t[o + 4]! - t[o + 1]!, uz = t[o + 5]! - t[o + 2]!, vx = t[o + 6]! - t[o]!, vy = t[o + 7]! - t[o + 1]!, vz = t[o + 8]! - t[o + 2]!;
    a += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  return a;
}

class Parada extends Error { constructor(public estado: EstadoGlb, message: string) { super(message); } }
const invalido = (m: string): never => { throw new Parada("invalido", m); };
const naoVerificavel = (m: string): never => { throw new Parada("nao_verificavel", m); };
const vazio = (estado: EstadoGlb, motivo: string, extra: Partial<LeituraGlb> = {}): LeituraGlb => ({
  valido: false, estado, motivo, visualizavel: estado === "nao_verificavel", camadas: [], camadasReais: [], caixa: null, temTransformacao: false, vertices: 0, triangulos: 0, ...extra,
});

export function lerGlb(b: Buffer, opcoes: OpcoesLeituraGlb = {}): LeituraGlb {
  const lim: LimitesGlb = { ...LIMITES_GLB_PADRAO, ...(opcoes.limites ?? {}) };
  let camadas: string[] = [], temTransformacao = false;
  try {
    return lerGlbInterno(b, lim, opcoes.incluirTriangulos === true, opcoes.exigirSuperficies === true, opcoes.camadasSuperficie, (c, t) => { camadas = c; temTransformacao = t; });
  } catch (e) {
    if (e instanceof Parada) return vazio(e.estado, e.message, { camadas, temTransformacao });
    throw e;
  }
}

function lerGlbInterno(b: Buffer, lim: LimitesGlb, incluirTri: boolean, exigirSuperficies: boolean, camadasSuperficie: readonly string[] | undefined, marcar: (camadas: string[], transforma: boolean) => void): LeituraGlb {
  // ---------- contêiner ----------
  if (b.length > lim.maxBytes) return naoVerificavel(`arquivo com ${b.length} bytes: acima do limite de ${lim.maxBytes} para conferir`);
  if (b.length < 28) return invalido("arquivo menor que o cabeçalho mínimo de um GLB");
  if (b.toString("ascii", 0, 4) !== "glTF") return invalido("não é um GLB (assinatura glTF ausente)");
  if (b.readUInt32LE(4) !== 2) return invalido(`versão ${b.readUInt32LE(4)} do glTF não é suportada (só 2)`);
  if (b.readUInt32LE(8) !== b.length) return invalido("tamanho declarado no cabeçalho não confere com o arquivo (GLB truncado ou com sobra)");
  const tamJson = b.readUInt32LE(12);
  if (b.toString("ascii", 16, 20) !== "JSON") return invalido("primeiro bloco do GLB não é JSON");
  if (tamJson % 4 !== 0 || 20 + tamJson > b.length) return invalido("bloco JSON maior que o arquivo ou sem alinhamento");
  if (tamJson > lim.maxJsonBytes) return naoVerificavel(`bloco JSON com ${tamJson} bytes: acima do limite de ${lim.maxJsonBytes}`);
  let j: any;
  try { j = JSON.parse(b.toString("utf8", 20, 20 + tamJson)); } catch { return invalido("bloco JSON do GLB ilegível"); }
  if (!j || typeof j !== "object" || Array.isArray(j) || j.asset?.version !== "2.0") return invalido("asset.version precisa ser 2.0");

  // ---------- perfil estático: o que está fora dele é NÃO VERIFICÁVEL, não "válido" ----------
  if (Array.isArray(j.extensionsRequired) && j.extensionsRequired.length) return naoVerificavel(`extensão obrigatória fora do perfil de conferência (${j.extensionsRequired.map(String).join(", ")})`);
  if (Array.isArray(j.animations) && j.animations.length) return naoVerificavel("GLB com animação: posição não estática");
  if (Array.isArray(j.skins) && j.skins.length) return naoVerificavel("GLB com esqueleto (skin): posição não estática");
  if (!Array.isArray(j.buffers) || j.buffers.length === 0) return invalido("GLB sem buffer");
  if (j.buffers.length !== 1) return naoVerificavel("GLB com mais de um buffer");
  if (j.buffers[0]?.uri !== undefined) return naoVerificavel("buffer externo ou embutido por endereço (uri): o perfil só confere GLB autocontido");
  const nos: any[] = Array.isArray(j.nodes) ? j.nodes : [];
  const malhas: any[] = Array.isArray(j.meshes) ? j.meshes : [];
  const acessores: any[] = Array.isArray(j.accessors) ? j.accessors : [];
  const views: any[] = Array.isArray(j.bufferViews) ? j.bufferViews : [];
  if (nos.length > lim.maxNos) return naoVerificavel(`${nos.length} nós: acima do limite de ${lim.maxNos}`);
  if (acessores.length > lim.maxAcessores) return naoVerificavel(`${acessores.length} acessores: acima do limite de ${lim.maxAcessores}`);

  // ---------- cena ativa e nós alcançáveis ----------
  const cenas: any[] = Array.isArray(j.scenes) ? j.scenes : [];
  const cenaAtiva = j.scene;
  if (!nat(cenaAtiva) || cenaAtiva >= cenas.length) return naoVerificavel("sem cena ativa válida (scene): não há como saber o que é exibido");
  const raiz = cenas[cenaAtiva]?.nodes;
  if (!Array.isArray(raiz) || raiz.length === 0 || !raiz.every((i: unknown) => nat(i) && i < nos.length)) return invalido("cena ativa sem nós, ou com índice de nó inexistente");
  const vistos = new Set<number>(), alcancaveis: number[] = [];
  const pilha: Array<[number, number]> = raiz.map((i: number) => [i, 0]);
  while (pilha.length) {
    const [i, prof] = pilha.pop()!;
    if (vistos.has(i)) continue;
    if (prof > 64) return invalido("hierarquia de nós profunda demais ou em ciclo");
    vistos.add(i); alcancaveis.push(i);
    const f = nos[i]?.children;
    if (f !== undefined) {
      if (!Array.isArray(f) || !f.every((c: unknown) => nat(c) && c < nos.length)) return invalido("nó filho inexistente");
      for (const c of f) pilha.push([c, prof + 1]);
    }
  }
  alcancaveis.sort((x, y) => x - y);
  const camadas = alcancaveis.map((i) => (typeof nos[i]?.name === "string" ? nos[i].name as string : "")).filter((n) => n !== "");
  const temTransformacao = alcancaveis.some((i) => nóTransforma(nos[i]));
  marcar(camadas, temTransformacao);
  if (alcancaveis.some((i) => nos[i]?.extensions?.EXT_mesh_gpu_instancing)) return naoVerificavel("instanciamento de malha (EXT_mesh_gpu_instancing): posição não estática");

  // ---------- bloco BIN ----------
  const h = 20 + tamJson;
  const tam = j.buffers[0]?.byteLength;
  if (h + 8 > b.length || b.readUInt32LE(h + 4) !== 0x004e4942) return invalido("bloco BIN ausente");
  const n = b.readUInt32LE(h);
  if (n % 4 !== 0 || h + 8 + n !== b.length || !nat(tam) || tam > n || n - tam > 3) return invalido("bloco BIN inconsistente com o buffer declarado");
  const bin = h + 8;

  // ---------- malhas e primitivas ----------
  if (malhas.length === 0) return invalido("GLB sem atributo POSITION em nenhuma malha");
  const posicoes = new Set<number>();
  for (const m of malhas) {
    if (!Array.isArray(m?.primitives) || m.primitives.length === 0) return invalido("malha sem primitivas");
    for (const p of m.primitives) {
      if (p?.targets?.length) return naoVerificavel("alvos de morfologia (morph targets): posição não estática");
      if (p?.extensions?.KHR_draco_mesh_compression) return naoVerificavel("malha comprimida (KHR_draco_mesh_compression)");
      const i = p?.attributes?.POSITION;
      if (!nat(i) || i >= acessores.length) return invalido("primitiva sem atributo POSITION válido (índice de acessor inexistente)");
      posicoes.add(i);
      if (p.mode !== undefined && (!nat(p.mode) || p.mode > 6)) return invalido("modo de desenho da primitiva inválido");
    }
  }
  let orcamento = Math.floor(tam / 12);
  const cacheVertices = new Map<number, Float32Array | Float64Array | null>();
  const minTotal: V3 = [Infinity, Infinity, Infinity], maxTotal: V3 = [-Infinity, -Infinity, -Infinity];
  const caixaDe = new Map<number, CaixaGlb>(); // caixa REAL por acessor, medida nos vértices
  let vertices = 0;
  for (const i of posicoes) {
    const a = acessores[i];
    if (a?.sparse !== undefined) return naoVerificavel("acessor esparso (sparse): o perfil não confere");
    if (a?.normalized) return naoVerificavel("posições normalizadas: fora do perfil de conferência");
    if (!nat(a?.bufferView) || a.type !== "VEC3" || a.componentType !== 5126) return invalido(`acessor ${i} de POSITION precisa ser VEC3 de ponto flutuante de 32 bits (FLOAT)`);
    if (!nat(a.count) || a.count === 0 || a.count > orcamento) return invalido(`acessor ${i}: contagem de vértices inválida ou maior que o buffer`);
    if (a.count > lim.maxVertices) return naoVerificavel(`acessor ${i}: ${a.count} vértices, acima do limite de ${lim.maxVertices} para conferir`);
    orcamento -= a.count;
    // PX-E1-24F: null explícito NÃO é "ausente". Antes, `?? 0` transformava offset ou passo nulo em zero e o arquivo passava.
    if (views[a.bufferView]?.byteOffset === null || a.byteOffset === null || views[a.bufferView]?.byteStride === null) return invalido(`acessor ${i}: deslocamento ou passo nulo em POSITION`);
    const v = views[a.bufferView], off = v?.byteOffset ?? 0, local = a.byteOffset ?? 0, passo = v?.byteStride ?? 12;
    if (v?.extensions?.EXT_meshopt_compression) return naoVerificavel("visão de buffer comprimida (EXT_meshopt_compression)");
    if (v?.buffer !== 0 || !nat(v.byteLength) || !nat(off) || !nat(local) || !nat(passo) || passo < 12 || passo > 252 || passo % 4 || off % 4 || local % 4
      || off + v.byteLength > tam || local + (a.count - 1) * passo + 12 > v.byteLength) return invalido(`acessor ${i}: POSITION fora dos limites do buffer`);
    const lo = num3(a.min), hi = num3(a.max);
    if (!lo || !hi) return invalido(`acessor ${i} sem limites mínimo e máximo declarados`);
    const real = new Float32Array(a.count * 3);
    const mn: V3 = [Infinity, Infinity, Infinity], mx: V3 = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < a.count; t++) for (let k = 0; k < 3; k++) {
      const x = b.readFloatLE(bin + off + local + t * passo + 4 * k);
      if (!Number.isFinite(x)) return invalido(`acessor ${i}: posição não finita (NaN ou infinito)`);
      real[t * 3 + k] = x; if (x < mn[k]!) mn[k] = x; if (x > mx[k]!) mx[k] = x;
    }
    for (let k = 0; k < 3; k++) if (mn[k] !== Math.fround(lo[k]!) || mx[k] !== Math.fround(hi[k]!)) return invalido(`acessor ${i}: os vértices reais não batem com os limites declarados no eixo ${"XYZ"[k]} (real ${mn[k]} a ${mx[k]}, declarado ${lo[k]} a ${hi[k]})`);
    vertices += a.count;
    cacheVertices.set(i, incluirTri || exigirSuperficies ? real : null);
    caixaDe.set(i, { min: mn, max: mx });
  }

  // ---------- índices e triângulos das malhas alcançáveis ----------
  const malhasVivas = new Map<number, string[]>();
  for (const i of alcancaveis) {
    const m = nos[i]?.mesh;
    if (m === undefined) continue;
    if (!nat(m) || m >= malhas.length) return invalido("nó aponta para malha inexistente");
    const nome = typeof nos[i]?.name === "string" && nos[i].name !== "" ? nos[i].name as string : typeof malhas[m]?.name === "string" ? malhas[m].name as string : `malha-${m}`;
    malhasVivas.set(m, [...(malhasVivas.get(m) ?? []), nome]);
  }
  if (malhasVivas.size === 0) return invalido("a cena ativa não exibe nenhuma malha");
  const camadasReais: CamadaGlb[] = [], saidaMalhas: MalhaGlb[] = [], guias: string[] = [];
  let triangulos = 0;
  for (const [m, nomes] of malhasVivas) {
    // PX-E1-24F: camada fora da lista declarada de superfície é guia decorativa: não é julgada pelo perfil estrito e não entra na prova.
    if (camadasSuperficie && !nomes.some((n) => camadasSuperficie.includes(n))) { guias.push(...nomes); continue; }
    let areaCamada = 0;
    const caixa: CaixaGlb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    let vm = 0, tm = 0; const partes: Float64Array[] = [];
    for (const p of malhas[m].primitives) {
      const pos = p.attributes.POSITION as number, ac = acessores[pos], cx = caixaDe.get(pos)!;
      for (let k = 0; k < 3; k++) { caixa.min[k] = Math.min(caixa.min[k]!, cx.min[k]!); caixa.max[k] = Math.max(caixa.max[k]!, cx.max[k]!); }
      vm += ac.count as number;
      const modo = p.mode ?? 4;
      if (exigirSuperficies && modo !== 4) return naoVerificavel(`camada "${nomes[0]}": o perfil de superfície exige triângulos em cada primitiva (modo ${modo} recusado)`);
      let ordem: Uint32Array | null = null;
      if (p.indices !== undefined) {
        const ai = acessores[p.indices];
        if (!nat(p.indices) || !ai || ai.type !== "SCALAR" || !nat(ai.bufferView) || !nat(ai.count) || ai.count === 0) return invalido("acessor de índices inválido");
        if (ai.sparse !== undefined || ai.normalized) return naoVerificavel("acessor de índices esparso ou normalizado");
        const tamComp = ai.componentType === 5121 ? 1 : ai.componentType === 5123 ? 2 : ai.componentType === 5125 ? 4 : 0;
        if (!tamComp) return invalido("índices precisam ser inteiros sem sinal de 8, 16 ou 32 bits");
        if (views[ai.bufferView]?.byteOffset === null || ai.byteOffset === null) return invalido("deslocamento nulo em índices");
        const v = views[ai.bufferView], off = v?.byteOffset ?? 0, local = ai.byteOffset ?? 0;
        if (v?.extensions?.EXT_meshopt_compression) return naoVerificavel("visão de índices comprimida (EXT_meshopt_compression)");
        if (v?.buffer !== 0 || v.byteStride !== undefined || !nat(v.byteLength) || !nat(off) || !nat(local) || off % tamComp || local % tamComp
          || off + v.byteLength > tam || local + ai.count * tamComp > v.byteLength) return invalido("índices fora dos limites do buffer");
        if (ai.count > lim.maxVertices * 3) return naoVerificavel("contagem de índices acima do limite");
        ordem = new Uint32Array(ai.count);
        for (let t = 0; t < ai.count; t++) {
          const q = bin + off + local + t * tamComp;
          const x = tamComp === 1 ? b.readUInt8(q) : tamComp === 2 ? b.readUInt16LE(q) : b.readUInt32LE(q);
          if (x >= ac.count) return invalido(`índice ${x} fora do intervalo de vértices (0 a ${ac.count - 1})`);
          ordem[t] = x;
        }
      }
      const total = ordem ? ordem.length : (ac.count as number);
      if (modo === 4) {
        if (total % 3 !== 0) return invalido("quantidade de índices não é múltipla de 3 em primitiva de triângulos");
        tm += total / 3;
        if (incluirTri || exigirSuperficies) {
          const v = cacheVertices.get(pos)!; const t = new Float64Array(total * 3);
          for (let q = 0; q < total; q++) { const vi = (ordem ? ordem[q]! : q) * 3; t[q * 3] = v[vi]!; t[q * 3 + 1] = v[vi + 1]!; t[q * 3 + 2] = v[vi + 2]!; }
          if (exigirSuperficies) areaCamada += areaTotal(t);
          if (incluirTri) partes.push(t);
        }
      }
    }
    if (exigirSuperficies && !tm) return naoVerificavel(`camada "${nomes[0]}" sem triângulos: não há superfície para conferir`);
    if (exigirSuperficies && !(areaCamada > 1e-18)) return invalido(`camada "${nomes[0]}" de superfície com área nula (triângulos degenerados)`);
    camadasReais.push({ nome: nomes[0]!, nomes, malha: m, vertices: vm, triangulos: tm, caixa });
    triangulos += tm;
    for (let k = 0; k < 3; k++) { minTotal[k] = Math.min(minTotal[k]!, caixa.min[k]!); maxTotal[k] = Math.max(maxTotal[k]!, caixa.max[k]!); }
    if (incluirTri) {
      const t = new Float64Array(partes.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of partes) { t.set(x, o); o += x.length; }
      saidaMalhas.push({ nome: nomes[0]!, nomes, malha: m, triangulos: t });
    }
  }
  if (exigirSuperficies && !triangulos) return naoVerificavel("cena sem superfície triangular para conferência");
  return {
    valido: true, estado: "verificado", motivo: null, visualizavel: true, camadas, camadasReais, caixa: { min: minTotal, max: maxTotal },
    temTransformacao, vertices, triangulos, ...(incluirTri ? { malhas: saidaMalhas } : {}), ...(guias.length ? { guias } : {}),
  };
}
