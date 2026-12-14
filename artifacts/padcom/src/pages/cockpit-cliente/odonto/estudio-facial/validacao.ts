// Conferência do CONTEÚDO real dos arquivos (não só da extensão). Funções puras, testáveis.
export const LIMITE_IMAGEM = 25 * 1024 * 1024;
export const LIMITE_VIDEO = 100 * 1024 * 1024;
export const LIMITE_3D = 50 * 1024 * 1024;

const ascii = (b: Uint8Array, de: number, ate: number) => String.fromCharCode(...b.subarray(de, ate));

export function tipoImagem(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG") return "image/png";
  if (b.length > 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  return null;
}
/** MP4/ISO base media: a caixa "ftyp" começa no byte 4. */
export function ehMp4(b: Uint8Array): boolean { return b.length > 12 && ascii(b, 4, 8) === "ftyp"; }

export type Formato3d = "glb" | "stl" | "obj";
export function formato3d(b: Uint8Array, nome: string): Formato3d | null {
  const ext = nome.toLowerCase().split(".").pop();
  if (ext === "glb") return b.length > 12 && ascii(b, 0, 4) === "glTF" ? "glb" : null;
  if (ext === "stl") return b.length > 84 || ascii(b, 0, 5) === "solid" ? "stl" : null;
  if (ext === "obj") {
    const t = new TextDecoder().decode(b.subarray(0, 4000));
    return /^v\s+-?[\d.]/m.test(t) ? "obj" : null;
  }
  return null;
}
