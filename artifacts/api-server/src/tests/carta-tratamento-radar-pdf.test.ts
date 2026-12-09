/**
 * Regressão visual automatizada do polígono radar na Carta de Tratamento PDF.
 *
 * O preenchimento do radar em `drawRadar` usa `page.drawSvgPath(...)` dentro de
 * um `try/catch` silencioso e depende da ancoragem `y: pageH` (coordenadas SVG
 * com Y invertido — ver `.agents/memory/pdflib-drawsvgpath-y-flip.md`).
 *
 * Este teste renderiza a página de dossiê via `pdftoppm` e analisa os pixels
 * PNG com `pngjs` para garantir que:
 *   1. O preenchimento azul-marinho translúcido (RGB ~190–230 com B > R e B > G)
 *      esteja realmente presente na faixa do radar (>= 500 pixels).
 *   2. Se `drawSvgPath` falhar silenciosamente ou desenhar fora da página (`y: 0`),
 *      a contagem desabe abaixo do limiar e o teste falhe de forma explícita.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PDFDocument, PDFPage } from "pdf-lib";
import { PNG } from "pngjs";

vi.mock("../lib/professional-photo", () => ({
  carregarFotoProfissional: vi.fn(async () => null),
}));

import {
  buildCartaTratamentoDto,
  buildCartaTratamentoLayout,
} from "../lib/pdf-carta-tratamento.js";

const MIN_RADAR_FILL_PIXELS = 500;

/**
 * Classifica um pixel como preenchimento translúcido do radar:
 * NAVY (#16284A) com opacidade 0.20 sobre PAPER (#FFFEFA) produz RGB ~(208, 211, 215),
 * caracterizado por faixa ~190–230 com canal azul estritamente dominante (B > R e B > G).
 * Demais elementos da página (PAPER, MARBLE, LINE_CLR, GOLD) têm R > G > B,
 * e o contorno NAVY sólido tem RGB < 100.
 */
function isTranslucentNavyFillPixel(r: number, g: number, b: number): boolean {
  return (
    r >= 190 && r <= 230 &&
    g >= 190 && g <= 230 &&
    b >= 190 && b <= 230 &&
    b > r &&
    b > g
  );
}

/**
 * Renderiza a página `pageNum` (1-based) do PDF em PNG via `pdftoppm` e conta
 * pixels de preenchimento azul-marinho translúcido na região do radar (FAIXA 3,
 * metade direita da página de dossiê: ~49–105 mm do topo, ~109–196 mm da esquerda).
 */
function countRadarFillPixels(pdfBytes: Uint8Array, pageNum: number, dpi = 150): {
  radarBandPixels: number;
  width: number;
  height: number;
} {
  const dir = mkdtempSync(join(tmpdir(), "carta-radar-check-"));
  try {
    const pdfPath = join(dir, "carta.pdf");
    writeFileSync(pdfPath, pdfBytes);

    const pngBuffer = execFileSync(
      "pdftoppm",
      ["-f", String(pageNum), "-l", String(pageNum), "-r", String(dpi), "-png", pdfPath],
      { maxBuffer: 20_000_000 },
    );

    const png = PNG.sync.read(pngBuffer);
    const { width, height, data } = png;

    // Faixa do radar na página de dossiê A4 (210 × 297 mm):
    //   vertical:   49–105 mm do topo   → ~16% a 36% da altura
    //   horizontal: 109–196 mm esquerda → ~52% a 94% da largura
    const yStart = Math.floor(height * 0.16);
    const yEnd   = Math.ceil(height * 0.36);
    const xStart = Math.floor(width * 0.52);
    const xEnd   = Math.ceil(width * 0.94);

    let radarBandPixels = 0;
    for (let y = yStart; y < yEnd; y++) {
      for (let x = xStart; x < xEnd; x++) {
        const idx = (y * width + x) * 4;
        if (isTranslucentNavyFillPixel(data[idx], data[idx + 1], data[idx + 2])) {
          radarBandPixels++;
        }
      }
    }

    return { radarBandPixels, width, height };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function makeProtocolDto(bodySystemEffects: Record<string, number>) {
  return buildCartaTratamentoDto({
    protocolId: 19,
    protocolTitle: "Protocolo Longevidade — Referência Radar",
    clientName: "Paciente Referência",
    clientCpf: "000.000.000-00",
    professionalId: null,
    professionalName: "Dr. Teste",
    professionalCrm: "CRM/SP 000001",
    unit: "Instituto Pádua",
    startDate: "2026-08-15",
    substances: [
      {
        name: "Coenzima Q10",
        dose: "100mg",
        color: "blue",
        procedureType: "im",
        totalSessions: 6,
        completedSessions: 2,
        intervalDays: 7,
        startDate: "2026-08-15",
        timeToEffect: "2 a 4 semanas",
        starRating: 5,
        bodySystemEffects,
        description: "Cofator mitocondrial essencial para produção de ATP e proteção antioxidante.",
        mainFunction: "Suporte energético celular e proteção cardiovascular.",
        perceivedEffects: "Melhora de disposição e recuperação muscular.",
      },
    ],
  });
}

async function renderCartaPdfBytes(bodySystemEffects: Record<string, number>): Promise<Uint8Array> {
  const dto = makeProtocolDto(bodySystemEffects);
  const pdfDoc = await PDFDocument.create();
  await buildCartaTratamentoLayout(pdfDoc, dto);
  return pdfDoc.save();
}

describe("Carta de Tratamento PDF — verificação de pixels do polígono radar", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renderiza o preenchimento azul-marinho translúcido do radar (>= 500 pixels) na página de dossiê", async () => {
    const pdfBytes = await renderCartaPdfBytes({
      longevidade: 5,
      cardiovascular: 4,
      muscular: 4,
      metabolismo: 5,
      neurologico: 4,
      ossos: 3,
    });

    // Página 1 = Capa, Página 2 = Mapa de Ênfases, Página 3 = Dossiê da 1ª substância (com radar)
    const { radarBandPixels } = countRadarFillPixels(pdfBytes, 3);

    expect(
      radarBandPixels,
      `Preenchimento translúcido do radar ausente ou reduzido na página 3: esperado >= ${MIN_RADAR_FILL_PIXELS} pixels, encontrado ${radarBandPixels}`,
    ).toBeGreaterThanOrEqual(MIN_RADAR_FILL_PIXELS);
  });

  it("detecta quando drawSvgPath falha silenciosamente dentro do try/catch (preenchimento some)", async () => {
    vi.spyOn(PDFPage.prototype, "drawSvgPath").mockImplementation(() => {
      throw new Error("simulated drawSvgPath failure");
    });

    const pdfBytes = await renderCartaPdfBytes({
      longevidade: 5,
      cardiovascular: 4,
      muscular: 4,
      metabolismo: 5,
      neurologico: 4,
      ossos: 3,
    });

    const { radarBandPixels } = countRadarFillPixels(pdfBytes, 3);

    // Sem preenchimento, apenas pixels anti-aliased do contorno NAVY aparecem (~239),
    // ficando estritamente abaixo do limiar de 500 pixels.
    expect(radarBandPixels).toBeLessThan(MIN_RADAR_FILL_PIXELS);
  });

  it("detecta a regressão de eixo Y invertido (y: 0 joga o polígono para fora da página)", async () => {
    const originalDrawSvgPath = PDFPage.prototype.drawSvgPath;
    vi.spyOn(PDFPage.prototype, "drawSvgPath").mockImplementation(function (
      this: PDFPage,
      path: string,
      opts?: Parameters<PDFPage["drawSvgPath"]>[1],
    ) {
      return originalDrawSvgPath.call(this, path, { ...opts, y: 0 });
    });

    const pdfBytes = await renderCartaPdfBytes({
      longevidade: 5,
      cardiovascular: 4,
      muscular: 4,
      metabolismo: 5,
      neurologico: 4,
      ossos: 3,
    });

    const { radarBandPixels } = countRadarFillPixels(pdfBytes, 3);

    expect(radarBandPixels).toBeLessThan(MIN_RADAR_FILL_PIXELS);
  });

  it("não gera falso positivo quando a substância tem menos de 3 sistemas (sem radar)", async () => {
    const pdfBytes = await renderCartaPdfBytes({
      longevidade: 5,
      cardiovascular: 4,
    });

    const { radarBandPixels } = countRadarFillPixels(pdfBytes, 3);

    expect(radarBandPixels).toBeLessThan(MIN_RADAR_FILL_PIXELS);
  });
});
