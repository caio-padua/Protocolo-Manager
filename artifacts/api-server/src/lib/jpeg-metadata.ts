import { PDFArray, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

export type JpegPrivateMetadataKind = "EXIF" | "XMP" | "APP1" | "IPTC" | "COMMENT";

export interface JpegMetadataFinding {
  marker: number;
  markerHex: string;
  kind: JpegPrivateMetadataKind;
  length: number;
}

export interface PdfJpegMetadataFinding extends JpegMetadataFinding {
  objectRef: string;
}

const PRIVATE_JPEG_MARKERS = new Set([0xe1, 0xed, 0xfe]);

function classifyPrivateMarker(marker: number, payload: Buffer): JpegPrivateMetadataKind {
  if (marker === 0xed) return "IPTC";
  if (marker === 0xfe) return "COMMENT";
  if (payload.subarray(0, 6).equals(Buffer.from("Exif\0\0", "ascii"))) return "EXIF";
  if (payload.subarray(0, 29).toString("ascii") === "http://ns.adobe.com/xap/1.0/\0") return "XMP";
  return "APP1";
}

function concatUnpooled(chunks: Buffer[]): Buffer {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return Buffer.from(out.buffer, 0, total);
}

/**
 * Remove EXIF/XMP (APP1), IPTC (APP13) e comentários (COM) antes de incorporar
 * JPEGs em documentos entregues a pacientes. Os pixels comprimidos permanecem
 * intactos; somente os segmentos de metadados privados são descartados.
 *
 * Retorna um Buffer com byteOffset === 0 para compatibilidade com pdf-lib@1.17.1
 * (JpegEmbedder cria DataView(buf.buffer) sem respeitar byteOffset).
 */
export function stripJpegMetadata(input: Uint8Array): Buffer {
  const source = Buffer.from(input);
  if (source.length < 4 || source[0] !== 0xff || source[1] !== 0xd8) {
    throw new Error("Imagem JPEG inválida: marcador SOI ausente.");
  }

  const chunks: Buffer[] = [source.subarray(0, 2)];
  let offset = 2;

  while (offset < source.length) {
    if (source[offset] !== 0xff) {
      throw new Error("Imagem JPEG inválida: marcador esperado antes dos dados.");
    }

    const markerStart = offset;
    while (offset < source.length && source[offset] === 0xff) offset++;
    if (offset >= source.length) throw new Error("Imagem JPEG inválida: marcador incompleto.");

    const marker = source[offset++];
    if (marker === 0xda) {
      chunks.push(source.subarray(markerStart));
      return concatUnpooled(chunks);
    }
    if (marker === 0xd9) {
      chunks.push(source.subarray(markerStart, offset));
      return concatUnpooled(chunks);
    }

    const standalone = marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
    if (standalone) {
      chunks.push(source.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > source.length) throw new Error("Imagem JPEG inválida: tamanho de segmento ausente.");
    const segmentLength = source.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > source.length) {
      throw new Error("Imagem JPEG inválida: tamanho de segmento fora do arquivo.");
    }

    const segmentEnd = offset + segmentLength;
    if (!PRIVATE_JPEG_MARKERS.has(marker)) {
      chunks.push(source.subarray(markerStart, segmentEnd));
    }
    offset = segmentEnd;
  }

  throw new Error("Imagem JPEG inválida: marcador SOS ausente.");
}

/**
 * Sanitiza um JPEG removendo EXIF, XMP, IPTC e comentários antes de incorporá-lo no PDF.
 */
export async function embedSanitizedJpg(pdfDoc: PDFDocument, input: Uint8Array) {
  return pdfDoc.embedJpg(new Uint8Array(stripJpegMetadata(input)));
}

/**
 * Inspeciona um JPEG e lista quaisquer segmentos privados (EXIF, XMP, APP1, IPTC, COM).
 */
export function inspectJpegPrivateMetadata(input: Uint8Array): JpegMetadataFinding[] {
  const source = Buffer.from(input);
  if (source.length < 4 || source[0] !== 0xff || source[1] !== 0xd8) {
    throw new Error("Imagem JPEG inválida: marcador SOI ausente.");
  }

  const findings: JpegMetadataFinding[] = [];
  let offset = 2;

  while (offset < source.length) {
    if (source[offset] !== 0xff) {
      throw new Error("Imagem JPEG inválida: marcador esperado antes dos dados.");
    }

    while (offset < source.length && source[offset] === 0xff) offset++;
    if (offset >= source.length) throw new Error("Imagem JPEG inválida: marcador incompleto.");

    const marker = source[offset++];
    if (marker === 0xda || marker === 0xd9) {
      return findings;
    }

    const standalone = marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
    if (standalone) continue;

    if (offset + 2 > source.length) throw new Error("Imagem JPEG inválida: tamanho de segmento ausente.");
    const segmentLength = source.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > source.length) {
      throw new Error("Imagem JPEG inválida: tamanho de segmento fora do arquivo.");
    }

    const payload = source.subarray(offset + 2, offset + segmentLength);
    if (PRIVATE_JPEG_MARKERS.has(marker)) {
      findings.push({
        marker,
        markerHex: `0x${marker.toString(16).toUpperCase().padStart(2, "0")}`,
        kind: classifyPrivateMarker(marker, payload),
        length: segmentLength,
      });
    }
    offset += segmentLength;
  }

  throw new Error("Imagem JPEG inválida: marcador SOS ausente.");
}

function streamUsesDctDecode(stream: PDFRawStream): boolean {
  const filter = stream.dict.get(PDFName.of("Filter"));
  const dctName = PDFName.of("DCTDecode");
  if (filter === dctName) return true;
  if (filter instanceof PDFArray) {
    for (let i = 0; i < filter.size(); i++) {
      if (filter.get(i) === dctName) return true;
    }
  }
  const subtype = stream.dict.get(PDFName.of("Subtype"));
  if (subtype === PDFName.of("Image") && stream.contents.length >= 2 && stream.contents[0] === 0xff && stream.contents[1] === 0xd8) {
    return true;
  }
  return false;
}

/**
 * Inspeciona todos os streams JPEG embutidos em um PDF final e retorna
 * qualquer segmento privado encontrado (EXIF, XMP, APP1, IPTC ou comentário).
 */
export async function inspectPdfJpegMetadata(pdfBytes: Uint8Array): Promise<PdfJpegMetadataFinding[]> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const findings: PdfJpegMetadataFinding[] = [];

  for (const [ref, obj] of pdfDoc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    if (!streamUsesDctDecode(obj)) continue;
    for (const finding of inspectJpegPrivateMetadata(obj.contents)) {
      findings.push({ ...finding, objectRef: ref.toString() });
    }
  }

  return findings;
}

/**
 * Rejeita um PDF final se qualquer imagem JPEG embutida ainda contiver
 * EXIF, XMP, IPTC ou comentários.
 */
export async function assertPdfHasNoJpegMetadata(pdfBytes: Uint8Array): Promise<void> {
  const findings = await inspectPdfJpegMetadata(pdfBytes);
  if (findings.length > 0) {
    const details = findings
      .map((f) => `${f.kind} (${f.markerHex}, ${f.length}B) em ${f.objectRef}`)
      .join("; ");
    throw new Error(`PDF final contém metadados privados em imagem JPEG: ${details}.`);
  }
}
