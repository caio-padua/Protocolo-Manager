// Provas determinísticas de malha (Etapa 0): STL binário, SHA-256 e comparação de DISTÂNCIAS de vértices.
// Diferente de `provarIdaEVolta` (arcadaPrevia.ts), que só compara a contagem de triângulos.
import { BufferGeometry, BufferAttribute, Mesh, MeshStandardMaterial, Scene, Matrix4, Vector3, type Object3D } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { lerStl } from "../arcadaPrevia";

const CABECALHO = "PAXMED FIXTURE SINTETICA - NAO E ARCADA DE CLIENTE";

/** STL binário: 80 bytes de cabeçalho fixo, contagem, e por triângulo normal + 3 vértices + 2 bytes zerados. */
export function serializarStlBinario(posicoes: Float32Array): ArrayBuffer {
  const n = posicoes.length / 9;
  if (!Number.isInteger(n)) throw new Error("Malha inválida: o total de coordenadas não é múltiplo de nove.");
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  for (let i = 0; i < CABECALHO.length; i++) dv.setUint8(i, CABECALHO.charCodeAt(i));
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const b = t * 9;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => posicoes[b + k]!) as [number, number, number, number, number, number, number, number, number];
    const ux = bx - ax; const uy = by - ay; const uz = bz - az;
    const vx = cx - ax; const vy = cy - ay; const vz = cz - az;
    let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx;
    const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
    [nx, ny, nz, ax, ay, az, bx, by, bz, cx, cy, cz].forEach((val, k) => dv.setFloat32(o + k * 4, val, true));
    o += 50;
  }
  return buf;
}

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const entrada = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest("SHA-256", entrada.slice().buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface Comparacao { vertices: number; distanciaMaxima: number; distanciaMedia: number }

/** Distância euclidiana entre vértices correspondentes (mesma ordem). Contagem diferente = erro. */
export function compararVertices(esperado: ArrayLike<number>, obtido: ArrayLike<number>): Comparacao {
  if (esperado.length !== obtido.length) throw new Error(`Contagem de coordenadas diferente: ${esperado.length} x ${obtido.length}.`);
  const n = esperado.length / 3;
  let max = 0; let soma = 0;
  for (let i = 0; i < n; i++) {
    const d = Math.hypot(esperado[3 * i]! - obtido[3 * i]!, esperado[3 * i + 1]! - obtido[3 * i + 1]!, esperado[3 * i + 2]! - obtido[3 * i + 2]!);
    if (d > max) max = d; soma += d;
  }
  return { vertices: n, distanciaMaxima: max, distanciaMedia: n ? soma / n : 0 };
}

const posicoesDe = (g: BufferGeometry): Float32Array => {
  const a = g.getAttribute("position");
  if (!g.index) return Float32Array.from(a.array as ArrayLike<number>);
  const out = new Float32Array(g.index.count * 3);
  for (let i = 0; i < g.index.count; i++) { const v = g.index.getX(i); out[3 * i] = a.getX(v); out[3 * i + 1] = a.getY(v); out[3 * i + 2] = a.getZ(v); }
  return out;
};

export interface IdaEVoltaStl extends Comparacao { bytes: number; hashOriginal: string; hashReexportado: string; triangulos: number }

/** Serializa, REABRE com o leitor de STL do produto (`lerStl`), compara vértice a vértice e reexporta para conferir o hash. */
export async function provarIdaEVoltaStl(posicoes: Float32Array): Promise<IdaEVoltaStl> {
  const bytes = serializarStlBinario(posicoes);
  const hashOriginal = await sha256Hex(bytes);
  const lido = lerStl(bytes.slice(0));
  const cmp = compararVertices(posicoes, posicoesDe(lido.geometria));
  const hashReexportado = await sha256Hex(serializarStlBinario(posicoesDe(lido.geometria)));
  return { ...cmp, bytes: bytes.byteLength, hashOriginal, hashReexportado, triangulos: lido.estatistica.triangulos };
}

export interface ObjetoNomeado { nome: string; posicoes: Float32Array }
export interface IdaEVoltaGlb { objetosEsperados: number; objetosEncontrados: number; nomesPreservados: boolean; distanciaMaxima: number; vertices: number; bytes: number }

/** GLB com UM nó por objeto, nomeado (ex.: "FDI-11"). Reabre, aplica a matriz do mundo de cada nó e compara as distâncias. */
export async function provarIdaEVoltaGlb(objetos: ReadonlyArray<ObjetoNomeado>): Promise<IdaEVoltaGlb> {
  const cena = new Scene();
  for (const o of objetos) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(o.posicoes, 3));
    g.computeVertexNormals();
    const m = new Mesh(g, new MeshStandardMaterial({ color: "#d9d4c7" }));
    m.name = o.nome;
    cena.add(m);
  }
  const r = await new GLTFExporter().parseAsync(cena, { binary: true });
  if (!(r instanceof ArrayBuffer)) throw new Error("Exportação não devolveu GLB binário.");
  const gltf = await new GLTFLoader().parseAsync(r.slice(0), "");
  gltf.scene.updateMatrixWorld(true);
  const achados = new Map<string, Float32Array>();
  gltf.scene.traverse((n: Object3D) => {
    const m = n as Mesh;
    if (!m.isMesh) return;
    const p = posicoesDe(m.geometry);
    const mat: Matrix4 = m.matrixWorld;
    const v = new Vector3();
    for (let i = 0; i < p.length; i += 3) { v.set(p[i]!, p[i + 1]!, p[i + 2]!).applyMatrix4(mat); p[i] = v.x; p[i + 1] = v.y; p[i + 2] = v.z; }
    achados.set(m.name, p);
  });
  let max = 0; let vertices = 0; let nomes = true;
  for (const o of objetos) {
    const got = achados.get(o.nome);
    if (!got) { nomes = false; continue; }
    const c = compararVertices(o.posicoes, got);
    max = Math.max(max, c.distanciaMaxima); vertices += c.vertices;
  }
  return { objetosEsperados: objetos.length, objetosEncontrados: achados.size, nomesPreservados: nomes && achados.size === objetos.length, distanciaMaxima: max, vertices, bytes: r.byteLength };
}
