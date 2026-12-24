// PAX-MASTER-05 (frente B5) + PX-ODONTO-08 (E1): porta única de leitura do STL. TypeScript puro (sem rede, banco ou navegador).
//
// Duas políticas SEPARADAS, nesta ordem:
//   1) GEOMETRIA: o arquivo precisa ser um STL de verdade (binário com contagem exata, ou ASCII estrito) com ao menos 1 triângulo e só números finitos.
//   2) COR: o STL é geometria pura; cor vai em arquivo separado (PLY ou OBJ). Atributo diferente de zero (ou "COLOR=" no cabeçalho) é recusado.
// O arquivo original nunca é alterado: este módulo só LÊ e mede (caixa em mm e volume com sinal, usados pelo manifesto do caso).
import { maxExamBytes } from "./exam-catalog";

export type CodigoStlInvalido = "tamanho" | "estrutura" | "sem_faces" | "valor_nao_finito" | "contagem_invalida";
export interface GeometriaStl { caixaMm: { min: [number, number, number]; max: [number, number, number] }; dimensoesMm: [number, number, number]; volumeMm3: number }
export interface InspecaoStl {
  formato: "binario" | "ascii" | "invalido"; triangulos: number; temCor: boolean; motivo: string | null;
  /** Só quando a geometria é válida. */ geometria?: GeometriaStl;
  /** Só quando formato = "invalido". */ codigo?: CodigoStlInvalido;
}

/** Tamanho máximo aceito: o mesmo teto do cofre de exames (50 MB). Acima disso nada é lido. */
export const STL_MAX_BYTES = maxExamBytes;

class Medidor {
  min: [number, number, number] = [Infinity, Infinity, Infinity]; max: [number, number, number] = [-Infinity, -Infinity, -Infinity]; volume6 = 0; n = 0;
  ponto(x: number, y: number, z: number) {
    if (x < this.min[0]) this.min[0] = x; if (x > this.max[0]) this.max[0] = x;
    if (y < this.min[1]) this.min[1] = y; if (y > this.max[1]) this.max[1] = y;
    if (z < this.min[2]) this.min[2] = z; if (z > this.max[2]) this.max[2] = z;
  }
  triangulo(a: number[], b: number[], c: number[]) {
    this.n++;
    this.ponto(a[0]!, a[1]!, a[2]!); this.ponto(b[0]!, b[1]!, b[2]!); this.ponto(c[0]!, c[1]!, c[2]!);
    this.volume6 += a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!);
  }
  geometria(): GeometriaStl {
    const d = [this.max[0] - this.min[0], this.max[1] - this.min[1], this.max[2] - this.min[2]] as [number, number, number];
    return { caixaMm: { min: [...this.min], max: [...this.max] }, dimensoesMm: d, volumeMm3: this.volume6 / 6 };
  }
}
const invalido = (codigo: CodigoStlInvalido, motivo: string): InspecaoStl => ({ formato: "invalido", triangulos: 0, temCor: false, motivo, codigo });

/** BINÁRIO: 80 bytes de cabeçalho, uint32 de triângulos, 50 bytes por triângulo. Só é chamado quando o tamanho confere com a contagem. */
function lerBinario(b: Buffer, n: number): InspecaoStl {
  if (n === 0) return invalido("sem_faces", "STL sem nenhum triângulo");
  const m = new Medidor();
  let atributoSuspeito: number | null = null;
  const a = [0, 0, 0], v = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const o = 84 + i * 50;
    for (let k = 0; k < 12; k++) if (!Number.isFinite(b.readFloatLE(o + k * 4))) return invalido("valor_nao_finito", `triângulo ${i + 1} com valor não numérico ou infinito`);
    for (let k = 0; k < 3; k++) { a[k] = b.readFloatLE(o + 12 + k * 4); v[k] = b.readFloatLE(o + 24 + k * 4); c[k] = b.readFloatLE(o + 36 + k * 4); }
    m.triangulo(a, v, c);
    if (atributoSuspeito === null && b.readUInt16LE(o + 48) !== 0) atributoSuspeito = i + 1;
  }
  const corCabecalho = b.subarray(0, 80).toString("latin1").toUpperCase().includes("COLOR=");
  const r: InspecaoStl = { formato: "binario", triangulos: n, temCor: false, motivo: null, geometria: m.geometria() };
  // Política de cor (separada da geometria): o resultado de geometria acima vale com ou sem cor.
  if (corCabecalho) return { ...r, temCor: true, motivo: "cabeçalho com marca de cor (COLOR=)" };
  if (atributoSuspeito !== null) return { ...r, temCor: true, motivo: `triângulo ${atributoSuspeito} com atributo diferente de zero (cor ou dado extra)` };
  return r;
}

const NUMERO = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
/** ASCII ESTRITO por máquina de estados: solid → (facet normal x y z → outer loop → 3 vertex → endloop → endfacet)* → endsolid. Aceita variantes legítimas
 *  (maiúsculas, tabulação, CRLF ou CR, BOM, notação científica, vários "solid", normal zerada, NUL de enchimento no fim); recusa todo o resto. */
function lerAscii(bytes: Buffer): InspecaoStl {
  let t = bytes.toString("latin1");
  if (t.startsWith("\u00ef\u00bb\u00bf")) t = t.slice(3); // BOM UTF-8 lido como latin1
  const N = t.length; let i = 0;
  const prox = (): string | null => {
    while (i < N && t.charCodeAt(i) <= 32) i++;
    if (i >= N) return null;
    const s = i; while (i < N && t.charCodeAt(i) > 32) i++;
    return t.slice(s, i);
  };
  const fimDaLinha = () => { while (i < N && t[i] !== "\n" && t[i] !== "\r") i++; };
  const num = (): number | null => { const k = prox(); if (k === null || !NUMERO.test(k)) return null; const x = Number(k); return Number.isFinite(x) ? x : null; };
  const m = new Medidor();
  let solidos = 0, dentro = false;
  const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  const falha = (msg: string, codigo: CodigoStlInvalido = "estrutura") => invalido(codigo, `${msg} (triângulo ${m.n + 1})`);
  for (;;) {
    const k = prox(); const kw = k === null ? null : k.toLowerCase();
    if (!dentro) {
      if (kw === null) break;
      if (kw !== "solid") return invalido("estrutura", solidos === 0 ? "não é um STL: faltou a palavra solid no início" : `conteúdo inesperado depois de endsolid: "${k!.slice(0, 20)}"`);
      fimDaLinha(); dentro = true; solidos++; continue;
    }
    if (kw === null) return invalido("estrutura", "STL ASCII incompleto: faltou endsolid");
    if (kw === "endsolid") { fimDaLinha(); dentro = false; continue; }
    if (kw !== "facet") return falha(`esperava facet ou endsolid e encontrou "${k!.slice(0, 20)}"`);
    if (prox()?.toLowerCase() !== "normal") return falha("faltou a palavra normal depois de facet");
    for (let q = 0; q < 3; q++) if (num() === null) return falha("normal da face com valor ausente, não numérico ou infinito", "valor_nao_finito");
    if (prox()?.toLowerCase() !== "outer" || prox()?.toLowerCase() !== "loop") return falha("faltou outer loop");
    const vs = [a, b, c];
    for (let q = 0; q < 3; q++) {
      if (prox()?.toLowerCase() !== "vertex") return falha(`face sem os 3 vértices completos (faltou o vértice ${q + 1})`);
      for (let e = 0; e < 3; e++) { const x = num(); if (x === null) return falha(`vértice ${q + 1} com coordenada ausente, não numérica ou infinita`, "valor_nao_finito"); vs[q]![e] = x; }
    }
    if (prox()?.toLowerCase() !== "endloop") return falha("a face tem mais de 3 vértices ou faltou endloop");
    if (prox()?.toLowerCase() !== "endfacet") return falha("faltou endfacet");
    m.triangulo(a, b, c);
  }
  if (m.n === 0) return invalido("sem_faces", "STL sem nenhum triângulo");
  return { formato: "ascii", triangulos: m.n, temCor: false, motivo: null, geometria: m.geometria() };
}

const comecaComSolid = (b: Buffer) => /^(?:\u00ef\u00bb\u00bf)?\s*solid/i.test(b.subarray(0, 64).toString("latin1"));

/** Lê e mede o STL. Nunca grava nada e nunca altera os bytes. Geometria inválida devolve formato "invalido" com o código do motivo. */
export function inspecionarStl(bytes: Buffer): InspecaoStl {
  if (bytes.length === 0) return invalido("estrutura", "arquivo vazio");
  if (bytes.length > STL_MAX_BYTES) return invalido("tamanho", `arquivo com ${bytes.length} bytes acima do limite de ${STL_MAX_BYTES}`);
  if (bytes.length >= 84) {
    const n = bytes.readUInt32LE(80);
    if (bytes.length === 84 + n * 50) return lerBinario(bytes, n); // o tamanho exato prova o binário (vale também para cabeçalho que começa com "solid")
  }
  const contagemInvalida = () => invalido("contagem_invalida", `STL binário com contagem de triângulos (${bytes.readUInt32LE(80)}) que não bate com o tamanho do arquivo`);
  if (!comecaComSolid(bytes)) return bytes.length >= 84 ? contagemInvalida() : invalido("estrutura", "não é um STL completo");
  const r = lerAscii(bytes);
  // Cabeçalho "solid" com corpo binário truncado: o ASCII falha (e o cabeçalho tem bytes NUL); explicar pela contagem, que é a causa real.
  if (r.formato === "invalido" && bytes.length >= 84 && bytes.subarray(0, 84).includes(0)) return contagemInvalida();
  return r;
}

export const MENSAGEM_STL_COM_COR = "Este STL traz cor ou atributo extra e não foi gravado. Envie o STL sem cor (só geometria) e o arquivo colorido separado, em PLY ou OBJ.";
export const MENSAGEM_STL_SEM_GEOMETRIA = "STL sem geometria válida";

export type ValidacaoStl = { ok: true; inspecao: InspecaoStl } | { ok: false; status: 400 | 413 | 422; mensagem: string; inspecao: InspecaoStl };
/** PORTA ÚNICA antes de qualquer gravação de STL: geometria primeiro, cor depois. O erro explica o motivo sem expor conteúdo do arquivo. */
export function validarStlParaGravacao(bytes: Buffer): ValidacaoStl {
  const inspecao = inspecionarStl(bytes);
  if (inspecao.formato === "invalido") {
    if (inspecao.codigo === "tamanho") return { ok: false, status: 413, mensagem: `${MENSAGEM_STL_SEM_GEOMETRIA}: ${inspecao.motivo}.`, inspecao };
    if (inspecao.codigo === "sem_faces") return { ok: false, status: 400, mensagem: `${MENSAGEM_STL_SEM_GEOMETRIA}: ${inspecao.motivo}.`, inspecao };
    return { ok: false, status: 400, mensagem: `Arquivo STL incompleto ou corrompido: ${inspecao.motivo}.`, inspecao };
  }
  if (inspecao.temCor) return { ok: false, status: 422, mensagem: MENSAGEM_STL_COM_COR, inspecao };
  return { ok: true, inspecao };
}
