import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import { ObjectStorageService } from "./objectStorage";

/**
 * Imagem própria do card de substância no PDF do protocolo.
 *
 * Segurança: toda imagem recebida é validada pelos bytes (não pelo MIME declarado),
 * decodificada integralmente com decoders em JavaScript puro (pngjs / jpeg-js),
 * redimensionada quando maior que 512px e regravada do zero — eliminando EXIF, GPS,
 * miniaturas e chunks de metadados antes da persistência no Object Storage.
 */

export const SUBSTANCE_CARD_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const MAX_MEGAPIXELS = 12;
const MIN_LADO = 16;
const MAX_LADO = 8_000;
const SAIDA_MAX_LADO = 512;

export const SUBSTANCE_CARD_IMAGE_PREFIX = "/api/storage/objects/";
export const SUBSTANCE_CARD_IMAGE_PATH_RE = /^uploads\/substances\/[A-Za-z0-9._-]+$/;

const ASSINATURA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export class SubstanceCardImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SubstanceCardImageError";
  }
}

export interface ImagemCardSubstanciaPronta {
  buffer: Buffer;
  formato: "png" | "jpg";
  contentType: "image/png" | "image/jpeg";
  width: number;
  height: number;
}

export interface ImagemCardSubstanciaCarregada {
  bytes: Buffer;
  formato: "png" | "jpg";
}

function tipoPelosBytes(buffer: Buffer): "image/png" | "image/jpeg" | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(ASSINATURA_PNG)) return "image/png";
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  return null;
}

function conferirDimensoes(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < MIN_LADO || height < MIN_LADO) {
    throw new SubstanceCardImageError("A imagem é pequena demais. Envie uma imagem PNG ou JPEG válida.");
  }
  if (width > MAX_LADO || height > MAX_LADO || (width * height) / 1_000_000 > MAX_MEGAPIXELS) {
    throw new SubstanceCardImageError("A imagem é grande demais. Envie uma imagem menor.");
  }
}

function conferirPngCompleto(buffer: Buffer): void {
  let pos = 8;
  let temDados = false;
  while (pos + 12 <= buffer.length) {
    const tamanho = buffer.readUInt32BE(pos);
    const tipo = buffer.toString("latin1", pos + 4, pos + 8);
    if (tamanho > buffer.length - pos - 12) throw new Error("chunk PNG truncado");
    if (tipo === "IDAT") temDados = true;
    if (tipo === "IEND") {
      if (!temDados) throw new Error("PNG sem dados de imagem");
      return;
    }
    pos += 12 + tamanho;
  }
  throw new Error("PNG sem marcador final IEND");
}

function redimensionarRgba(
  data: Uint8Array,
  width: number,
  height: number,
  maxLado: number,
): { data: Uint8Array; width: number; height: number } {
  const maior = Math.max(width, height);
  if (maior <= maxLado) return { data, width, height };
  const escala = maxLado / maior;
  const novaW = Math.max(1, Math.round(width * escala));
  const novaH = Math.max(1, Math.round(height * escala));
  const saida = new Uint8Array(novaW * novaH * 4);

  for (let oy = 0; oy < novaH; oy++) {
    const y0 = Math.floor((oy * height) / novaH);
    const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * height) / novaH));
    for (let ox = 0; ox < novaW; ox++) {
      const x0 = Math.floor((ox * width) / novaW);
      const x1 = Math.max(x0 + 1, Math.floor(((ox + 1) * width) / novaW));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * width + x) * 4;
          r += data[idx]!;
          g += data[idx + 1]!;
          b += data[idx + 2]!;
          a += data[idx + 3]!;
          n++;
        }
      }
      const outIdx = (oy * novaW + ox) * 4;
      saida[outIdx] = Math.round(r / n);
      saida[outIdx + 1] = Math.round(g / n);
      saida[outIdx + 2] = Math.round(b / n);
      saida[outIdx + 3] = Math.round(a / n);
    }
  }
  return { data: saida, width: novaW, height: novaH };
}

export function prepararImagemCardSubstancia(buffer: Buffer): ImagemCardSubstanciaPronta {
  if (!buffer || buffer.length === 0) {
    throw new SubstanceCardImageError("Arquivo vazio. Envie uma imagem PNG ou JPEG.");
  }
  if (buffer.length > SUBSTANCE_CARD_IMAGE_MAX_BYTES) {
    throw new SubstanceCardImageError("Imagem maior que 4 MB. Envie um arquivo menor.");
  }
  const tipo = tipoPelosBytes(buffer);
  if (!tipo) {
    throw new SubstanceCardImageError("Formato inválido. Envie uma imagem PNG ou JPEG.");
  }

  if (tipo === "image/png") {
    let raw: { data: Uint8Array; width: number; height: number };
    try {
      if (buffer.length < 33 || buffer.toString("latin1", 12, 16) !== "IHDR") {
        throw new Error("PNG sem cabeçalho IHDR");
      }
      conferirDimensoes(buffer.readUInt32BE(16), buffer.readUInt32BE(20));
      if (buffer[28] !== 0) {
        throw new SubstanceCardImageError("PNG entrelaçado não é aceito. Salve como PNG comum ou envie em JPEG.");
      }
      conferirPngCompleto(buffer);
      const decoded = PNG.sync.read(buffer);
      raw = { data: decoded.data, width: decoded.width, height: decoded.height };
    } catch (error) {
      if (error instanceof SubstanceCardImageError) throw error;
      throw new SubstanceCardImageError("O arquivo não contém uma imagem PNG válida e completa.");
    }

    conferirDimensoes(raw.width, raw.height);
    const resized = redimensionarRgba(raw.data, raw.width, raw.height, SAIDA_MAX_LADO);
    const saida = new PNG({ width: resized.width, height: resized.height });
    saida.data = Buffer.from(resized.data);
    const pngBuf = PNG.sync.write(saida, { colorType: 6 });
    return {
      buffer: pngBuf,
      formato: "png",
      contentType: "image/png",
      width: resized.width,
      height: resized.height,
    };
  }

  let raw: { data: Uint8Array; width: number; height: number };
  try {
    const decoded = jpeg.decode(buffer, {
      useTArray: true,
      formatAsRGBA: true,
      maxMemoryUsageInMB: 128,
      maxResolutionInMP: MAX_MEGAPIXELS,
    });
    raw = { data: decoded.data, width: decoded.width, height: decoded.height };
  } catch {
    throw new SubstanceCardImageError("O arquivo não contém uma imagem JPEG válida e completa.");
  }

  conferirDimensoes(raw.width, raw.height);
  const resized = redimensionarRgba(raw.data, raw.width, raw.height, SAIDA_MAX_LADO);
  const encoded = jpeg.encode({ data: resized.data, width: resized.width, height: resized.height }, 88);
  return {
    buffer: Buffer.from(encoded.data),
    formato: "jpg",
    contentType: "image/jpeg",
    width: resized.width,
    height: resized.height,
  };
}

export function extrairCaminhoRelativoImagemCard(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(SUBSTANCE_CARD_IMAGE_PREFIX)) return null;
  const relativo = url.slice(SUBSTANCE_CARD_IMAGE_PREFIX.length);
  if (!SUBSTANCE_CARD_IMAGE_PATH_RE.test(relativo)) return null;
  return relativo;
}

export async function carregarImagemCardSubstancia(
  url: string | null | undefined,
): Promise<ImagemCardSubstanciaCarregada | null> {
  const relativo = extrairCaminhoRelativoImagemCard(url);
  if (!relativo) return null;
  try {
    const bytes = await new ObjectStorageService().readPrivateObject(relativo);
    const tipo = tipoPelosBytes(bytes);
    if (tipo === "image/jpeg") return { bytes, formato: "jpg" };
    if (tipo === "image/png") return { bytes, formato: "png" };
    return null;
  } catch {
    return null;
  }
}
