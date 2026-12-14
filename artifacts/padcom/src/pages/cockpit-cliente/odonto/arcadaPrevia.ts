// Prévia privada da Minha Arcada: leitura de STL/GLB e exportação GLB, tudo no navegador.
// Nada é enviado ao servidor. Cor só existe se vier no arquivo; STL puro nunca vira "GLB colorido".
import { BufferGeometry, Mesh, MeshStandardMaterial, Scene, type Object3D } from "three";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { validBinaryStl } from "./exam-catalog";

export type Arcada = "superior" | "inferior";
export interface EstatisticaMalha { triangulos: number; largura: number; profundidade: number; altura: number; unidade: "unidades do arquivo" }
export interface StlLido { geometria: BufferGeometry; estatistica: EstatisticaMalha; formato: "binário" | "texto"; bytes: number }

export const LIMITE_BYTES = 50 * 1024 * 1024;

const ehTextoStl = (b: ArrayBuffer): boolean => {
  const cab = new TextDecoder("latin1").decode(b.slice(0, 5)).toLowerCase();
  if (cab !== "solid") return false;
  const fim = new TextDecoder("latin1").decode(b.slice(Math.max(0, b.byteLength - 200))).toLowerCase();
  return fim.includes("endsolid");
};

export function estatistica(g: BufferGeometry): EstatisticaMalha {
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const pos = g.getAttribute("position");
  return {
    triangulos: g.index ? g.index.count / 3 : pos.count / 3,
    largura: box.max.x - box.min.x, profundidade: box.max.y - box.min.y, altura: box.max.z - box.min.z,
    unidade: "unidades do arquivo",
  };
}

/** Lê um STL real. Recusa arquivo vazio, grande, truncado ou sem triângulos. */
export function lerStl(bytes: ArrayBuffer): StlLido {
  if (bytes.byteLength === 0) throw new Error("Arquivo vazio.");
  if (bytes.byteLength > LIMITE_BYTES) throw new Error("Arquivo acima de 50 MB.");
  const texto = ehTextoStl(bytes);
  if (!texto && !validBinaryStl(bytes)) throw new Error("STL incompleto ou corrompido: o tamanho não bate com o número de triângulos.");
  const geometria = new STLLoader().parse(bytes);
  geometria.computeVertexNormals();
  const est = estatistica(geometria);
  if (est.triangulos < 4) throw new Error("STL com triângulos insuficientes.");
  return { geometria, estatistica: est, formato: texto ? "texto" : "binário", bytes: bytes.byteLength };
}

export interface GlbLido { geometrias: BufferGeometry[]; temCor: boolean; estatistica: EstatisticaMalha }

/** Abre um GLB real. Informa se há cor de vértice ou textura de verdade no arquivo. */
export async function lerGlb(bytes: ArrayBuffer): Promise<{ cena: Object3D; info: GlbLido }> {
  const gltf = await new GLTFLoader().parseAsync(bytes, "");
  const geometrias: BufferGeometry[] = [];
  let temCor = false;
  gltf.scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    geometrias.push(m.geometry);
    if (m.geometry.getAttribute("color")) temCor = true;
    const mat = m.material as MeshStandardMaterial;
    if (mat?.map) temCor = true;
  });
  if (geometrias.length === 0) throw new Error("GLB sem malha.");
  const tri = geometrias.reduce((s, g) => s + estatistica(g).triangulos, 0);
  const primeira = estatistica(geometrias[0]!);
  return { cena: gltf.scene, info: { geometrias, temCor, estatistica: { ...primeira, triangulos: tri } } };
}

/** Exporta as malhas lidas como GLB binário. Sem acabamento: só geometria e material neutro. */
export async function exportarGlb(geometrias: ReadonlyArray<BufferGeometry>): Promise<ArrayBuffer> {
  const cena = new Scene();
  for (const g of geometrias) cena.add(new Mesh(g, new MeshStandardMaterial({ color: "#d9d4c7", roughness: 0.6 })));
  const r = await new GLTFExporter().parseAsync(cena, { binary: true });
  if (!(r instanceof ArrayBuffer)) throw new Error("Exportação não devolveu GLB binário.");
  return r;
}

/** Prova de ida e volta: reabre o GLB exportado e compara o total de triângulos. */
export async function provarIdaEVolta(geometrias: ReadonlyArray<BufferGeometry>): Promise<{ glb: ArrayBuffer; ok: boolean; esperado: number; obtido: number; temCor: boolean }> {
  const glb = await exportarGlb(geometrias);
  const { info } = await lerGlb(glb.slice(0));
  const esperado = geometrias.reduce((s, g) => s + estatistica(g).triangulos, 0);
  return { glb, ok: info.estatistica.triangulos === esperado, esperado, obtido: info.estatistica.triangulos, temCor: info.temCor };
}
