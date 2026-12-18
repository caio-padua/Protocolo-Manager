// Carrega o atlas anatômico original (DRESTEVES) do servidor, sem paciente, sem exame e sem crédito.
import { Group, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { collabAuthHeaders } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const memoria = new Map<string, Promise<ArrayBuffer>>();

export function baixarModelo(arquivo: string): Promise<ArrayBuffer> {
  let p = memoria.get(arquivo);
  if (!p) {
    p = fetch(`${BASE}/api/odonto/atlas/modelo/${arquivo}`, { headers: collabAuthHeaders() }).then(async (r) => {
      if (!r.ok) throw new Error(`Atlas: ${arquivo} indisponível (erro ${r.status}). ${r.status === 401 ? "Entre com sua sessão de colaborador." : ""}`.trim());
      return r.arrayBuffer();
    });
    p.catch(() => memoria.delete(arquivo));
    memoria.set(arquivo, p);
  }
  return p;
}

/** Cada chamada devolve uma cena NOVA (para comparar Original x PAX sem compartilhar materiais). */
export async function lerModelo(arquivo: string): Promise<Object3D> {
  const buf = (await baixarModelo(arquivo)).slice(0);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, "");
  const raiz = new Group(); raiz.add(gltf.scene); return raiz;
}

export async function lerManifesto(): Promise<{ arquivos: Array<{ arquivo: string; sha256: string; bytes: number }>; projeto: string; commit: string; licenca: string }> {
  const r = await fetch(`${BASE}/api/odonto/atlas/manifesto`, { headers: collabAuthHeaders() });
  if (!r.ok) throw new Error(`Manifesto do atlas indisponível (erro ${r.status}).`);
  return r.json();
}
