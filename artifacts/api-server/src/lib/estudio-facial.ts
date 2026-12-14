// Validação no SERVIDOR do conteúdo real dos arquivos do Estúdio Facial (nunca confia na extensão nem no mime enviado).
export const SLOTS = ["antes", "depois", "cenario", "exame", "referencia", "modelo", "implante"] as const;
export type Slot = (typeof SLOTS)[number];
export const VISTAS = ["frente", "perfil_dir", "perfil_esq", "unica"] as const;
export type Vista = (typeof VISTAS)[number];
export const MAX_IMAGEM = 25 * 1024 * 1024;
export const MAX_VIDEO = 100 * 1024 * 1024;
export const MAX_3D = 50 * 1024 * 1024;
export const MAX_UPLOAD = MAX_VIDEO;

export const ehSlot = (v: unknown): v is Slot => typeof v === "string" && (SLOTS as readonly string[]).includes(v);
export const ehVista = (v: unknown): v is Vista => typeof v === "string" && (VISTAS as readonly string[]).includes(v);

export class EstudioFacialError extends Error {}

const ascii = (b: Buffer, de: number, ate: number) => b.subarray(de, ate).toString("latin1");

export interface Conferido { tipo: "imagem" | "video" | "modelo3d"; mime: string }

export function conferirArquivo(slot: Slot, vista: Vista, nome: string, b: Buffer): Conferido {
  if (b.length === 0) throw new EstudioFacialError("Arquivo vazio.");
  const fotoPorVista = ["antes", "depois", "cenario", "exame"].includes(slot);
  if (fotoPorVista && vista === "unica") throw new EstudioFacialError("Informe a vista: frente, perfil direito ou perfil esquerdo.");
  if (!fotoPorVista && vista !== "unica") throw new EstudioFacialError("Este tipo de arquivo não tem vista.");
  const imagem = (): Conferido | null => {
    if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { tipo: "imagem", mime: "image/jpeg" };
    if (b.length > 12 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG") return { tipo: "imagem", mime: "image/png" };
    if (b.length > 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return { tipo: "imagem", mime: "image/webp" };
    return null;
  };
  if (fotoPorVista) {
    const i = imagem();
    if (!i) throw new EstudioFacialError("O conteúdo não é JPG, PNG ou WEBP.");
    if (b.length > MAX_IMAGEM) throw new EstudioFacialError("Foto acima de 25 MB.");
    return i;
  }
  if (slot === "referencia") {
    const i = imagem();
    if (i) { if (b.length > MAX_IMAGEM) throw new EstudioFacialError("Foto acima de 25 MB."); return i; }
    if (b.length > 12 && ascii(b, 4, 8) === "ftyp") {
      if (b.length > MAX_VIDEO) throw new EstudioFacialError("Vídeo acima de 100 MB.");
      return { tipo: "video", mime: "video/mp4" };
    }
    throw new EstudioFacialError("O conteúdo não é foto (JPG, PNG, WEBP) nem vídeo MP4.");
  }
  // modelo | implante
  if (b.length > MAX_3D) throw new EstudioFacialError("Arquivo 3D acima de 50 MB.");
  const ext = nome.toLowerCase().split(".").pop();
  if (ext === "glb" && b.length > 12 && ascii(b, 0, 4) === "glTF") return { tipo: "modelo3d", mime: "model/gltf-binary" };
  if (ext === "stl" && (b.length > 84 || ascii(b, 0, 5) === "solid")) return { tipo: "modelo3d", mime: "model/stl" };
  if (ext === "obj" && /^v\s+-?[\d.]/m.test(b.subarray(0, 4000).toString("utf8"))) return { tipo: "modelo3d", mime: "model/obj" };
  throw new EstudioFacialError("O conteúdo não é um GLB, OBJ ou STL válido.");
}
