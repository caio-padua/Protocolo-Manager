// Leitura local de modelos 3D (GLB, OBJ, STL) e do modelo público de demonstração. Nada sai do navegador.
import { Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from "three";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { lerGlb, lerStl } from "../arcadaPrevia";
import { formato3d, LIMITE_3D } from "./validacao";
import type { Modelo3d } from "./tipos";

const MATERIAL = () => new MeshStandardMaterial({ color: "#d9d2c4", roughness: 0.6, metalness: 0.05, side: 2 });

function contarTriangulos(o: Object3D): number {
  let n = 0;
  o.traverse((x) => {
    const g = (x as Mesh).geometry as BufferGeometry | undefined;
    if (g) n += g.index ? g.index.count / 3 : (g.getAttribute("position")?.count ?? 0) / 3;
  });
  return Math.round(n);
}
function garantirNormais(o: Object3D) {
  o.traverse((x) => {
    const m = x as Mesh;
    if (m.isMesh) { if (!m.geometry.getAttribute("normal")) m.geometry.computeVertexNormals(); m.material = MATERIAL(); }
  });
}

export async function carregarModelo(bytes: ArrayBuffer, nome: string, origem: Modelo3d["origem"]): Promise<Modelo3d> {
  if (bytes.byteLength === 0) throw new Error(`${nome}: arquivo vazio.`);
  if (bytes.byteLength > LIMITE_3D) throw new Error(`${nome}: acima de 50 MB.`);
  const fmt = formato3d(new Uint8Array(bytes), nome);
  if (!fmt) throw new Error(`${nome}: o conteúdo não é um GLB, OBJ ou STL válido (a extensão sozinha não basta).`);
  let objeto: Object3D;
  if (fmt === "glb") objeto = (await lerGlb(bytes)).cena;
  else if (fmt === "stl") objeto = new Mesh(lerStl(bytes).geometria, MATERIAL());
  else { objeto = new OBJLoader().parse(new TextDecoder().decode(bytes)); garantirNormais(objeto); }
  const triangulos = contarTriangulos(objeto);
  if (triangulos < 4) throw new Error(`${nome}: sem malha suficiente.`);
  return { nome, objeto, formato: fmt.toUpperCase(), triangulos, origem };
}

/** SHA-256 conhecido do arquivo público (conferido contra o repositório de origem em 14/12/2026). */
export const SHA_DEMO = "8bac80443397e113f41a8b565ea72c59390bc031d9defab289dba7bc0c54e618";

export async function carregarDemonstracao(): Promise<Modelo3d> {
  const r = await fetch(`${import.meta.env.BASE_URL}demo/canonical_face_model.obj`);
  if (!r.ok) throw new Error(`Não consegui abrir o modelo de demonstração (HTTP ${r.status}).`);
  const bytes = await r.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hash !== SHA_DEMO) throw new Error("O arquivo de demonstração não confere com o original (impressão digital diferente). Não foi aberto.");
  const m = await carregarModelo(bytes, "canonical_face_model.obj", "demonstracao");
  return { ...m, detalhe: `Impressão digital SHA-256 conferida (${hash.slice(0, 8)}…). Fonte: google-ai-edge/mediapipe, licença Apache 2.0.` };
}
