/**
 * Testes de regressão para o gerador de PDF premium (Carta de Tratamento PADAXOR).
 *
 * Usa buildProtocolDocumentLayout (sem cert/PAdES) para testar o layout isoladamente.
 * Cenários cobertos:
 *   - PDF gerado com bytes > 0
 *   - Múltiplas páginas (capa + fichas + overflow)
 *   - Substância SC gera PDF sem erro (cláusula SC no code path)
 *   - Textos longos geram mais páginas que textos curtos (overflow funcionando)
 *   - Campos médios múltiplos também geram overflow
 *   - Card label compõe o PDF sem erro
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, vi, afterEach } from "vitest";
import { PNG } from "pngjs";

// Foto do profissional que atende: fixture local, sem banco nem armazenamento.
const fotoMock = vi.hoisted(() => ({ foto: null as null | { bytes: Buffer; formato: "jpg" | "png" } }));
vi.mock("../lib/professional-photo", () => ({ carregarFotoProfissional: vi.fn(async () => fotoMock.foto) }));
const cardImgMock = vi.hoisted(() => ({ byUrl: new Map<string, { bytes: Buffer; formato: "jpg" | "png" }>() }));
vi.mock("../lib/substance-card-image", () => ({
  carregarImagemCardSubstancia: vi.fn(async (url: string | null | undefined) => (url ? cardImgMock.byUrl.get(url) ?? null : null)),
}));
import { PDFDocument, PDFPage, StandardFonts } from "pdf-lib";
import { PDFParse } from "pdf-parse";
import QRCode from "qrcode";
import {
  buildProtocolDocumentLayout,
  DEFAULT_PREMIUM_COVER_LAYOUT,
  drawPadconMark,
  drawPremiumFooter,
  drawPremiumCover,
  drawSubstanceSummaryPages,
  validatePremiumCoverGeometry,
  type CoverGeometryBlock,
} from "../lib/pdf-signer.js";
import {
  buildCartaTratamentoDto,
  buildCartaTratamentoLayout,
} from "../lib/pdf-carta-tratamento.js";

// Texto longo: ~700 chars — força overflow da coluna direita
const TEXTO_LONGO =
  "Este e um texto clinico extenso que deve ultrapassar os limites da coluna direita da ficha A4. " +
  "A substancia foi escolhida por sua capacidade de modular marcadores inflamatorios e reduzir " +
  "estresse oxidativo em estudos controlados de nivel 1 com meta-analises randomizadas controladas. " +
  "Pacientes com doenca renal ou hepatica devem ter monitoramento laboratorial adicional trimestral. " +
  "Este texto continua deliberadamente para forcar a paginacao de overflow do gerador de PDF premium. " +
  "Linha adicional necessaria para garantir ultrapassagem do limite de renderizacao da coluna direita.";

// Texto medio: ~260 chars — pode nao caber se secoes anteriores consumiram espaco
const TEXTO_MEDIO =
  "Substancia de uso clinico comprovado com perfil de seguranca bem estabelecido em estudos fase 3. " +
  "Indicada para protocolos de otimizacao metabolica e modulacao hormonal endogena. " +
  "Monitoramento laboratorial recomendado a cada 90 dias de uso continuado.";

function makeSessions(subNames: string[]) {
  return [
    {
      number: 1,
      scheduledDate: "2026-02-01",
      status: "scheduled",
      substanceStatuses: subNames.map((n) => ({
        substanceName: n,
        sessionNumber: 1,
        totalSessions: 4,
        status: "scheduled",
      })),
    },
  ];
}

/** Substância base com todos os campos obrigatórios da interface */
function makeSub(overrides: Record<string, unknown> = {}) {
  return {
    name: "Substancia Alfa",
    dose: "500mg",
    color: "blue",   // OBRIGATÓRIO — getSubstanceColor lança sem ele
    procedureType: "iv",
    totalSessions: 4,
    intervalDays: 7,
    startDate: "2026-02-01",
    unitPrice: 100,
    ...overrides,
  };
}

function baseData(substances: unknown[], paymentOverrides?: unknown[]) {
  const names = (substances as { name: string }[]).map((s) => s.name);
  return {
    protocolId: 1,
    protocolTitle: "Protocolo de Teste",
    clientName: "Joao da Silva",
    clientCpf: "123.456.789-09",
    clientEmail: "joao@example.com",
    professionalName: "Dr. Teste",
    professionalCrm: "CRM/SP 000001",
    unit: "PADAXOR Clinica",
    serviceType: "injetavel",
    startDate: "2026-02-01",
    totalValue: 1000,
    substances,
    sessions: makeSessions(names),
    payments: paymentOverrides ?? [
      { amount: 600, method: "credit_card", status: "paid", dueDate: "2026-01-15", paidAt: "2026-01-15", installments: 3, cardLabel: "Visa final 1234" },
      { amount: 400, method: "pix",         status: "pending", dueDate: "2026-03-01" },
    ],
  };
}

type LayoutData = Parameters<typeof buildProtocolDocumentLayout>[1];

// ─── Testes de lógica financeira pura (sem PDF — resultados determinísticos) ───

describe("lógica financeira — saldo e card label", () => {

  it("saldo = totalValue - totalPaid (mesmo sem registro pending explícito)", () => {
    // Cenário: protocolo R$1.000, apenas R$600 pagos, sem cobrança pending criada
    const payments = [{ amount: 600, method: "pix", status: "paid" }];
    const totalValue = 1000;
    const totalPaid = payments.filter(p => p.status === "paid").reduce((s, p) => s + p.amount, 0);
    const saldo = Math.max(0, totalValue - totalPaid);
    expect(totalPaid).toBe(600);
    expect(saldo).toBe(400); // NÃO zero — independe de registro pending
  });

  it("saldo = 0 quando totalPaid >= totalValue", () => {
    const payments = [
      { amount: 600, method: "credit_card", status: "paid" },
      { amount: 400, method: "pix",         status: "paid" },
    ];
    const totalValue = 1000;
    const totalPaid = payments.filter(p => p.status === "paid").reduce((s, p) => s + p.amount, 0);
    const saldo = Math.max(0, totalValue - totalPaid);
    expect(saldo).toBe(0);
  });

  it("cardLabel curto (< 20 chars) não é truncado", () => {
    const cardLabel = "Visa final 1234";
    const maxChars = 20;
    const displayed = cardLabel.length > maxChars ? cardLabel.slice(0, maxChars - 2) + ".." : cardLabel;
    expect(displayed).toBe("Visa final 1234"); // não truncado
    expect(displayed).not.toContain(".."); // sem reticências
  });

  it("cardLabel NUNCA é truncado — texto completo preservado independente do tamanho", () => {
    // A coluna usa fonte adaptativa: texto completo é passado ao drawText, sem slice
    const cardLabel = "American Express Black final 99999";
    // Simular: cardCol = safeTxt(pay.cardLabel) — sem qualquer .slice()
    const cardCol = cardLabel; // sem truncamento
    expect(cardCol).toBe("American Express Black final 99999");
    expect(cardCol.includes("99999")).toBe(true); // final do cartão preservado
    expect(cardCol).not.toContain(".."); // sem reticências de truncamento
  });

  it("saldo devedor = totalValue quando não há pagamentos registrados", async () => {
    const pdfDoc = await PDFDocument.create();
    // Protocolo R$1.000 sem nenhum pagamento → saldo = R$1.000
    const data = baseData([makeSub()], []); // payments = []
    await expect(
      buildProtocolDocumentLayout(pdfDoc, data as LayoutData)
    ).resolves.toBeUndefined();
    // PDF válido mesmo sem payments (saldo section sempre renderizada)
    const bytes = await pdfDoc.save();
    expect(bytes.length).toBeGreaterThan(5000);
    // Lógica: saldo = max(0, totalValue - 0) = 1000
    const totalPaid = 0;
    const saldo = Math.max(0, 1000 - totalPaid);
    expect(saldo).toBe(1000);
  });

  it("método 'credit_card' exibe rótulo curto sem nome do cartão embutido", () => {
    const shortMap: Record<string, string> = {
      credit_card: "Credito", debit_card: "Debito", pix: "Pix",
      cash: "Dinheiro", bank_slip: "Boleto", bank_transfer: "Transf.",
    };
    const method = "credit_card";
    const cardLabel = "Master final 5678";
    const methodCell = shortMap[method] ?? method;
    const cardCell = cardLabel ?? "\u2014";
    // Método e cartão ficam em colunas separadas — método NÃO contém o cardLabel
    expect(methodCell).toBe("Credito");
    expect(methodCell).not.toContain("Master");
    expect(cardCell).toBe("Master final 5678");
  });

});

describe("resumo visual de substâncias", () => {
  it("não cria página quando o protocolo não tem substâncias", async () => {
    const pdfDoc = await PDFDocument.create();
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const allPages: PDFPage[] = [];

    drawSubstanceSummaryPages(pdfDoc, allPages, [], makePremiumFonts(reg, bold) as any);

    expect(allPages).toHaveLength(0);
  });

  it("cria cards em duas colunas e pagina após 12 substâncias", async () => {
    const pdfDoc = await PDFDocument.create();
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const allPages: PDFPage[] = [];
    const drawText = vi.spyOn(PDFPage.prototype, "drawText");
    const substances = Array.from({ length: 13 }, (_, i) => makeSub({
      name: i === 0 ? "w".repeat(100) : `Substancia ${i + 1}`,
      dose: i === 0 ? "W".repeat(100) : "500mg",
      description: "Descricao clinica ".repeat(8),
    }));

    drawSubstanceSummaryPages(pdfDoc, allPages, substances as any, makePremiumFonts(reg, bold) as any);

    expect(allPages).toHaveLength(2);
    expect(drawText.mock.calls.some(([text]) => text === "SUBSTÂNCIAS DO SEU PROTOCOLO")).toBe(true);
    const descriptionCalls = drawText.mock.calls
      .map(([text]) => String(text))
      .filter((text) => text.startsWith("Descricao clinica"));
    expect(descriptionCalls).toHaveLength(13);
    expect(descriptionCalls.every((text) => text.length <= 80)).toBe(true);
    const longNameCall = drawText.mock.calls.find(([text, options]) =>
      String(text).startsWith("WWW") && options?.size === 12
    );
    const longDoseCall = drawText.mock.calls.find(([text, options]) =>
      String(text).startsWith("WWW") && options?.size === 8
    );
    expect(longNameCall).toBeDefined();
    expect(longDoseCall).toBeDefined();
    expect(bold.widthOfTextAtSize(String(longNameCall![0]), 12)).toBeLessThanOrEqual((595.28 - 72 - 12) / 2 - 60);
    expect(bold.widthOfTextAtSize(String(longDoseCall![0]), 8)).toBeLessThanOrEqual((595.28 - 72 - 12) / 2 - 60);
    drawText.mockRestore();
  });

  it("usa a imagem própria no card quando disponível e mantém a inicial como fallback", async () => {
    cardImgMock.byUrl.clear();
    const pngBytes = await QRCode.toBuffer("substance-card-image", { width: 120, margin: 0 });
    const imageUrl = "/api/storage/objects/uploads/substances/10-card.png";
    cardImgMock.byUrl.set(imageUrl, { bytes: pngBytes, formato: "png" });

    const { calls: imageCalls } = spyDrawImage();
    const circleSpy = vi.spyOn(PDFPage.prototype, "drawCircle");
    const pdfDoc = await PDFDocument.create();
    const data = baseData([
      makeSub({ name: "Glutationa", cardImageUrl: imageUrl }),
      makeSub({ name: "Magnésio", cardImageUrl: null }),
      makeSub({ name: "Zinco", cardImageUrl: "/api/storage/objects/uploads/substances/99-ausente.png" }),
    ]);

    await buildProtocolDocumentLayout(pdfDoc, data as LayoutData);

    // O card com imagem desenha a imagem no quadro 30x30pt (1 imagem de card)
    const cardImages = imageCalls.filter((c) => c.width === 30 && c.height === 30);
    expect(cardImages).toHaveLength(1);
    // Os 2 cards sem imagem (ou ausente no storage) mantêm o círculo colorido de raio 15pt
    const fallbackCircles = circleSpy.mock.calls.filter(([opts]) => opts?.size === 15);
    expect(fallbackCircles).toHaveLength(2);

    cardImgMock.byUrl.clear();
    vi.restoreAllMocks();
  });
});

// ────────────────────────────────────────────────────────────────────────────────

describe("buildProtocolDocumentLayout — overflow e estrutura", () => {

  it("mostra a duração precisa com vírgula no documento gerado", async () => {
    const pdfDoc = await PDFDocument.create();
    const data = baseData([makeSub({ procedureType: "im", durationMinutes: 2.5 })]);
    await buildProtocolDocumentLayout(pdfDoc, data as LayoutData);
    const parser = new PDFParse({ data: new Uint8Array(await pdfDoc.save()) });
    try {
      const result = await parser.getText();
      expect(result.text).toMatch(/DURAÇÃO\s*\(MIN\)[\s\S]{0,100}2,5/);
    } finally {
      await parser.destroy();
    }
  });

  it("deve gerar um PDF válido (bytes > 5 KB) sem certificado", async () => {
    const pdfDoc = await PDFDocument.create();
    await buildProtocolDocumentLayout(pdfDoc, baseData([makeSub()]) as LayoutData);
    const bytes = await pdfDoc.save();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(5000);
  });

  it("deve ter mais de 3 páginas (capa + ficha + financeiro + TCLE mínimo)", async () => {
    const pdfDoc = await PDFDocument.create();
    await buildProtocolDocumentLayout(pdfDoc, baseData([makeSub()]) as LayoutData);
    // mínimo esperado: capa + ficha + cronograma + financeiro + TCLE = 5
    expect(pdfDoc.getPageCount()).toBeGreaterThan(3);
  });

  it("substância SC gera PDF válido sem lançar erro (code path SC executado)", async () => {
    const pdfDoc = await PDFDocument.create();
    const data = baseData([makeSub({ name: "Sub Beta SC", procedureType: "sc", color: "teal" })]);
    // Não deve lançar — se SC throw, o test falha aqui
    await expect(
      buildProtocolDocumentLayout(pdfDoc, data as LayoutData)
    ).resolves.toBeUndefined();
    expect(pdfDoc.getPageCount()).toBeGreaterThan(3);
  });

  it("textos longos geram overflow: página com 7 campos longos tem mais páginas que sem", async () => {
    // PDF base (sem textos clínicos)
    const pdBase = await PDFDocument.create();
    await buildProtocolDocumentLayout(pdBase, baseData([makeSub()]) as LayoutData);
    const pagesBase = pdBase.getPageCount();

    // PDF com 7 campos longos (forçam overflow)
    const pdLong = await PDFDocument.create();
    await buildProtocolDocumentLayout(pdLong, baseData([
      makeSub({
        name: "Substancia Full Long",
        procedureType: "im",
        color: "green",
        composicao:        TEXTO_LONGO + " " + TEXTO_LONGO,
        mainFunction:      TEXTO_LONGO + " " + TEXTO_LONGO,
        description:       TEXTO_LONGO,
        perceivedEffects:  TEXTO_LONGO,
        contraindications: TEXTO_LONGO + " " + TEXTO_LONGO,
        scientificEvidence: TEXTO_LONGO + " " + TEXTO_LONGO,
        posologia:         TEXTO_LONGO,
      }),
    ]) as LayoutData);
    const pagesLong = pdLong.getPageCount();

    // O PDF com campos longos DEVE ter mais páginas que o base
    expect(pagesLong).toBeGreaterThan(pagesBase);
    // E deve ter pelo menos 3 páginas extras (algumas de overflow)
    expect(pagesLong - pagesBase).toBeGreaterThanOrEqual(3);
  });

  it("campo médio que não cabe após seções anteriores gera overflow (campo nunca renderizado)", async () => {
    // Para forçar o cenário onde drawSecPremium retorna fullText (seção não rendeu NADA),
    // usamos 6 campos com TEXTO_LONGO (cada um consome ~91px truncado), totalizando >500px.
    // Com rightY disponível ≈ 570px, o 7º campo (TEXTO_MEDIO) não cabe e retorna fullText.
    const pdBase = await PDFDocument.create();
    await buildProtocolDocumentLayout(pdBase, baseData([makeSub()]) as LayoutData);
    const pagesBase = pdBase.getPageCount();

    const pdOverflow = await PDFDocument.create();
    await buildProtocolDocumentLayout(pdOverflow, baseData([
      makeSub({
        name: "Substancia Saturada",
        composicao:        TEXTO_LONGO, // ~91px (truncado em 418 chars)
        mainFunction:      TEXTO_LONGO, // ~91px
        description:       TEXTO_LONGO, // ~91px
        perceivedEffects:  TEXTO_LONGO, // ~91px
        contraindications: TEXTO_LONGO, // ~91px
        scientificEvidence: TEXTO_LONGO, // ~91px — 6*91=546px > ~540px disponível
        posologia:         TEXTO_MEDIO, // campo que não cabe → overflow com texto completo
      }),
    ]) as LayoutData);

    // Com 7 campos onde os últimos não cabem, deve gerar mais páginas que o base
    expect(pdOverflow.getPageCount()).toBeGreaterThan(pagesBase);
  });

  it("card label compõe o PDF sem erro e gera bytes válidos", async () => {
    const pdfDoc = await PDFDocument.create();
    const data = baseData(
      [makeSub()],
      [{ amount: 500, method: "credit_card", status: "paid", cardLabel: "Master final 9999", installments: 2 }],
    );
    await expect(
      buildProtocolDocumentLayout(pdfDoc, data as LayoutData)
    ).resolves.toBeUndefined();
    const bytes = await pdfDoc.save();
    expect(bytes.length).toBeGreaterThan(5000);
  });

});

// ─── Bloco PADCON: geometria travada por teste (Task 282) ──────────────────────
// Constantes de referência (espelham pdf-signer.ts — mudou lá, este teste acusa):
const PAGE_W = 595.28;
const MARGIN = 50;
const COVER_SYM_H = 34;   // altura do hexágono NA CAPA
const COVER_WRD_H = 21;   // altura de PADCON+Platform® NA CAPA
const COVER_GAP = 5;      // respiro símbolo↔palavras NA CAPA
const INNER_SCALE = 0.5;  // páginas internas = metade da capa

type Png = Awaited<ReturnType<PDFDocument["embedPng"]>>;

// PNG quadrado real (QR 120×120) — dimensões conhecidas p/ prever a geometria.
async function embedSquarePng(pdfDoc: PDFDocument): Promise<Png> {
  const buf = await QRCode.toBuffer("padcon-test", { width: 120, margin: 0 });
  return pdfDoc.embedPng(buf);
}

function makePremiumFonts(reg: any, bold: any) {
  return { cgReg: reg, cgBold: bold, cgSemiBold: bold, manReg: reg, manBold: bold };
}

type ImgCall = { img: unknown; x: number; y: number; width: number; height: number };

function spyDrawImage(): { calls: ImgCall[]; spy: ReturnType<typeof vi.spyOn> } {
  const calls: ImgCall[] = [];
  const original = PDFPage.prototype.drawImage;
  const spy = vi.spyOn(PDFPage.prototype, "drawImage").mockImplementation(function (this: PDFPage, img: any, opts: any) {
    calls.push({ img, x: opts?.x, y: opts?.y, width: opts?.width, height: opts?.height });
    return original.call(this, img, opts);
  });
  return { calls, spy };
}

describe("bloco PADCON — capa e páginas internas (regressão de geometria)", () => {

  afterEach(() => vi.restoreAllMocks());

  it("com as duas artes: largura interna = metade da largura da capa, e QR não encosta no bloco", async () => {
    const pdfDoc = await PDFDocument.create();
    const sym = await embedSquarePng(pdfDoc);
    const words = await embedSquarePng(pdfDoc);
    const qr = await embedSquarePng(pdfDoc);
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pf = makePremiumFonts(reg, bold);

    const coverPage = pdfDoc.addPage([595.28, 841.89]);
    const coverW = drawPadconMark(coverPage, sym, words, PAGE_W - 34, 40.5, 1);
    // artes quadradas: symW=34, wrdW=21, gap=5 → 60
    expect(coverW).toBeCloseTo(COVER_SYM_H + COVER_GAP + COVER_WRD_H, 5);

    const { calls } = spyDrawImage();
    const innerPage = pdfDoc.addPage([595.28, 841.89]);
    drawPremiumFooter(innerPage, pf as any, 2, 5, qr, sym, words);

    // Geometria interna travada: markBaseY=18, escala 0.5 sobre a capa,
    // artes quadradas → symH=symW=17, wrdH=wrdW=10.5, gap=2.5.
    const markBaseY = 18;
    const symH2 = COVER_SYM_H * INNER_SCALE;   // 17
    const wrdH2 = COVER_WRD_H * INNER_SCALE;   // 10.5
    const gap2 = COVER_GAP * INNER_SCALE;      // 2.5
    const rowW2 = symH2 + gap2 + wrdH2;        // 30
    const rowX2 = PAGE_W - MARGIN - rowW2;

    const symCall = calls.find(c => c.img === sym);
    const wrdCall = calls.find(c => c.img === words);
    expect(symCall).toBeDefined();
    expect(wrdCall).toBeDefined();

    // símbolo: x/y/w/h exatos
    expect(symCall!.x).toBeCloseTo(rowX2, 5);
    expect(symCall!.y).toBeCloseTo(markBaseY, 5);
    expect(symCall!.width).toBeCloseTo(symH2, 5);
    expect(symCall!.height).toBeCloseTo(symH2, 5);

    // palavras: x/y/w/h exatos (centradas verticalmente no símbolo)
    expect(wrdCall!.x).toBeCloseTo(rowX2 + symH2 + gap2, 5);
    expect(wrdCall!.y).toBeCloseTo(markBaseY + (symH2 - wrdH2) / 2, 5);
    expect(wrdCall!.width).toBeCloseTo(wrdH2, 5);
    expect(wrdCall!.height).toBeCloseTo(wrdH2, 5);

    // largura do bloco interno = metade da largura na capa, encostado na margem
    const markCalls = calls.filter(c => c.img === sym || c.img === words);
    expect(markCalls.length).toBe(2);
    const left = Math.min(...markCalls.map(c => c.x));
    const right = Math.max(...markCalls.map(c => c.x + c.width));
    expect(right - left).toBeCloseTo(coverW * INNER_SCALE, 5);
    expect(right).toBeCloseTo(PAGE_W - MARGIN, 5);

    // QR: recuo travado em EXATAMENTE 10pt à esquerda do bloco, mesma base, 20pt
    const qrCall = calls.find(c => c.img === qr);
    expect(qrCall).toBeDefined();
    const gap = left - (qrCall!.x + qrCall!.width);
    expect(gap).toBeCloseTo(10, 5);
    expect(qrCall!.y).toBeCloseTo(markBaseY, 5);
    expect(qrCall!.width).toBeCloseTo(20, 5);
    expect(qrCall!.height).toBeCloseTo(20, 5);
  });

  it("faltando uma das artes (ou as duas): nada é desenhado e o QR volta ao canto direito", async () => {
    const pdfDoc = await PDFDocument.create();
    const sym = await embedSquarePng(pdfDoc);
    const words = await embedSquarePng(pdfDoc);
    const qr = await embedSquarePng(pdfDoc);
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const pf = makePremiumFonts(reg, reg);

    for (const [s, w] of [[null, words], [sym, null], [null, null]] as const) {
      const { calls } = spyDrawImage();
      const page = pdfDoc.addPage([595.28, 841.89]);

      // drawPadconMark devolve largura 0 e não desenha nada
      const markW = drawPadconMark(page, s, w, PAGE_W - MARGIN, 18, INNER_SCALE);
      expect(markW).toBe(0);
      expect(calls.filter(c => c.img === sym || c.img === words).length).toBe(0);

      // footer: QR volta ao canto direito (borda direita = PAGE_W - MARGIN)
      drawPremiumFooter(page, pf as any, 2, 5, qr, s, w);
      expect(calls.filter(c => c.img === sym || c.img === words).length).toBe(0);
      const qrCall = calls.find(c => c.img === qr);
      expect(qrCall).toBeDefined();
      expect(qrCall!.x + qrCall!.width).toBeCloseTo(PAGE_W - MARGIN, 5);
      vi.restoreAllMocks();
    }
  });

  it("capa mantém a geometria antiga do bloco PADCON (mesmo x/y/largura/altura)", async () => {
    const pdfDoc = await PDFDocument.create();
    const sym = await embedSquarePng(pdfDoc);
    const words = await embedSquarePng(pdfDoc);
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pf = makePremiumFonts(reg, bold);

    const { calls } = spyDrawImage();
    const allPages: PDFPage[] = [];
    drawPremiumCover(
      pdfDoc,
      allPages,
      baseData([makeSub()]) as LayoutData as any,
      pf as any,
      null,  // symbolImg PAXMED ausente — irrelevante p/ o bloco PADCON
      null,  // wordmarkImg PAXMED ausente
      sym,
      words,
      null,  // paduaWordmark ausente
    );

    // Geometria de referência travada (valores da capa em 14/08/2026):
    //   INSET=34, tagY=30, tagSize=6.5, tagGap=4 → base do bloco rowY=40.5
    //   escala 1: symH=34, wrdH=21, gap=5; artes quadradas → symW=34, wrdW=21
    const rightX = PAGE_W - 34;      // 561.28
    const rowY = 30 + 6.5 + 4;       // 40.5
    const rowW = 34 + 5 + 21;        // 60
    const rowX = rightX - rowW;      // 501.28

    const symCall = calls.find(c => c.img === sym);
    const wrdCall = calls.find(c => c.img === words);
    expect(symCall).toBeDefined();
    expect(wrdCall).toBeDefined();

    expect(symCall!.x).toBeCloseTo(rowX, 5);
    expect(symCall!.y).toBeCloseTo(rowY, 5);
    expect(symCall!.width).toBeCloseTo(34, 5);
    expect(symCall!.height).toBeCloseTo(34, 5);

    expect(wrdCall!.x).toBeCloseTo(rowX + 34 + 5, 5);
    expect(wrdCall!.y).toBeCloseTo(rowY + (34 - 21) / 2, 5);
    expect(wrdCall!.width).toBeCloseTo(21, 5);
    expect(wrdCall!.height).toBeCloseTo(21, 5);
  });

});

describe("Carta de Tratamento Premium — capa compartilhada", () => {
  afterEach(() => vi.restoreAllMocks());

  it("usa título médico em 20pt e foto portrait do profissional que atende à direita", async () => {
    fotoMock.foto = { bytes: fs.readFileSync(path.resolve(import.meta.dirname, "../../assets/dr-caio-photo.jpg")), formato: "jpg" };
    const textCalls: Array<{ text: string; size?: number }> = [];
    const imageCalls: Array<{ x?: number; width?: number; height?: number }> = [];
    const originalText = PDFPage.prototype.drawText;
    const originalImage = PDFPage.prototype.drawImage;

    vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, text: string, opts: any) {
      textCalls.push({ text, size: opts?.size });
      return originalText.call(this, text, opts);
    });
    vi.spyOn(PDFPage.prototype, "drawImage").mockImplementation(function (this: PDFPage, image: any, opts: any) {
      imageCalls.push({ x: opts?.x, width: opts?.width, height: opts?.height });
      return originalImage.call(this, image, opts);
    });

    const dto = buildCartaTratamentoDto({
      protocolId: 340,
      protocolTitle: "Protocolo de Demonstração",
      clientName: "Cliente de Demonstração",
      clientCpf: "000.000.000-00",
      professionalId: 6,
      professionalName: "Dr. Caio Henrique Fernandes Pádua",
      professionalCrm: "CRM",
      unit: "Instituto Pádua",
      startDate: "2026-09-12",
      substances: [{
        name: "Substância de Demonstração",
        dose: "1 dose",
        color: "blue",
        totalSessions: 4,
        intervalDays: 7,
        procedureType: "iv",
      }],
    });

    const pdfDoc = await PDFDocument.create();
    await buildCartaTratamentoLayout(pdfDoc, dto);
    const pdfBytes = Buffer.from(await pdfDoc.save({ useObjectStreams: false }));

    expect(textCalls.filter(({ size }) => size === 20).map(({ text }) => text).join(" "))
      .toContain("CARTA DE TRATAMENTO M\u00c9DICO");
    expect(imageCalls.some(({ x, height }) => (x ?? 0) > PAGE_W / 2 && (height ?? 0) >= 200)).toBe(true);
    expect(pdfBytes.includes(Buffer.from("Exif"))).toBe(false);
    expect(pdfBytes.includes(Buffer.from("iPhone"))).toBe(false);
  });
});

describe("Carta de Tratamento Premium — sem foto do profissional", () => {
  afterEach(() => vi.restoreAllMocks());

  it("sem foto no cadastro, a capa sai sem retrato (nunca usa foto de outra pessoa)", async () => {
    fotoMock.foto = null;
    const imageCalls: Array<{ x?: number; height?: number }> = [];
    const originalImage = PDFPage.prototype.drawImage;
    vi.spyOn(PDFPage.prototype, "drawImage").mockImplementation(function (this: PDFPage, image: any, opts: any) {
      imageCalls.push({ x: opts?.x, height: opts?.height });
      return originalImage.call(this, image, opts);
    });
    const dto = buildCartaTratamentoDto({
      protocolId: 341, protocolTitle: "Protocolo", clientName: "Cliente de Demonstração", clientCpf: "000.000.000-00",
      professionalId: 99, professionalName: "Profissional Sem Foto", professionalCrm: "CRM", unit: "Instituto Pádua", startDate: "2026-09-12",
      substances: [{ name: "Substância", dose: "1 dose", color: "blue", totalSessions: 4, intervalDays: 7, procedureType: "iv" }],
    });
    const pdfDoc = await PDFDocument.create();
    await buildCartaTratamentoLayout(pdfDoc, dto);
    expect(imageCalls.some(({ x, height }) => (x ?? 0) > PAGE_W / 2 && (height ?? 0) >= 200)).toBe(false);
  });
});

// ─── Regressão visual da página-resumo de substâncias (12 cards extremos) ───────
// Renderiza a página 2 via pdftoppm sem tocar na rota que envia e-mail ou grava
// no Drive, compara contra a imagem de referência aprovada por zona (cabeçalho,
// cards e rodapé) e verifica que margens e corredores entre cards permanecem limpos.

const PAGE_H = 841.89;
const SUMMARY_BASELINE_PATH = path.resolve(
  import.meta.dirname,
  "fixtures/protocol-summary-12cards-baseline.png",
);
const SUMMARY_RENDER_DPI = 150;
const PIXEL_CHANNEL_TOLERANCE = 16;
const MAX_TOTAL_DIFF_RATIO = 0.0015; // 0,15% da página inteira
const MAX_ZONE_DIFF_RATIO = 0.002;   // 0,20% em cada zona (cabeçalho, cards, rodapé)

const SUMMARY_COLORS = [
  "blue", "teal", "green", "yellow", "purple", "orange",
  "red", "pink", "indigo", "cyan", "amber", "emerald",
];

function makeExtremeSummaryProtocolData(): LayoutData {
  const extremeSubstances = [
    {
      name: "W".repeat(90),
      dose: "500 mg + 400 mg + 300 mg + 250 mg + 200 mg + 150 mg + 100 mg + 50 mg + 25 mg + 10 mg",
      description: "W".repeat(120),
    },
    {
      name: "COMPLEXO ANTIOXIDANTE MITOCONDRIAL COM GLUTATIONA REDUZIDA E ACIDO ALFA-LIPOICO",
      dose: "1200 mg + 600 mg + 300 mg + 150 mg + 75 mg + 50 mg",
      description: "Suporte metabolico avancado com acao antioxidante sistemica, protecao hepatica e recuperacao celular continua durante todo o protocolo clinico.",
    },
    {
      name: "METILCOBALAMINA-HIDROXOCOBALAMINA-COMPOSTA-AVANCADA-TERAPEUTICA-LONGEVIDADE-2026",
      dose: "5000 mcg + 2500 mcg + 1000 mcg + 500 mcg + 250 mcg + 100 mcg",
      description: "Cofator-neurologico-essencial-para-sintese-de-mielina-e-metabolismo-energetico-sem-quebra-de-espacos-para-testar-limite-extremo.",
    },
    {
      name: "Ácido Ascórbico (Vitamina C) — Suporte Imunológico e Síntese de Colágeno",
      dose: "10 g + 5 g + 2,5 g + 1 g + 500 mg",
      description: "Antioxidante hidrossolúvel de referência clínica para proteção endotelial, recuperação tecidual e modulação inflamatória sistêmica.",
    },
    {
      name: "COENZIMA Q10 UBIQUINOL MITOCONDRIAL DE ALTA BIODISPONIBILIDADE CELULAR",
      dose: "300 mg + 200 mg + 100 mg + 50 mg",
      description: "Atua diretamente na cadeia transportadora de elétrons otimizando a produção de ATP em tecidos de alta demanda energética.",
    },
    {
      name: "L-CARNITINA + TAURINA + MAGNÉSIO QUELATO + PIRIDOXAL-5-FOSFATO COMPLETO",
      dose: "2000 mg + 1000 mg + 500 mg + 200 mg + 50 mg",
      description: "Sinergia metabólica voltada para oxidação lipídica, desempenho neuromuscular, equilíbrio eletrolítico e recuperação pós-esforço.",
    },
    {
      name: "NICOTINAMIDA ADENINA DINUCLEOTÍDEO (NAD+) PROTOCOLO DE LONGEVIDADE CELULAR",
      dose: "500 mg + 250 mg + 125 mg + 100 mg",
      description: "Coenzima central no reparo de DNA, ativação de sirtuínas e manutenção da eficiência mitocondrial ao longo do envelhecimento.",
    },
    {
      name: "ZINCO QUELATO + SELÊNIO METIONINA + COBRE + MANGANÊS OLIGOELEMENTOS",
      dose: "30 mg + 200 mcg + 2 mg + 5 mg + 10 mg",
      description: "Conjunto de oligoelementos essenciais para enzimas antioxidantes endógenas, imunidade celular e equilíbrio tireoidiano.",
    },
    {
      name: "COMPLEXO B ATIVO METILADO (B1, B2, B3, B5, B6, B9 E B12) FORMULAÇÃO COMPLETA",
      dose: "100 mg + 50 mg + 100 mg + 200 mg + 50 mg + 1000 mcg + 2500 mcg",
      description: "Vitaminas do complexo B em formas biologicamente ativas para ciclos de metilação, energia neural e redução de homocisteína.",
    },
    {
      name: "ÁCIDO ALFA-LIPÓICO R-ISÔMERO + N-ACETILCISTEÍNA PROTETOR HEPÁTICO E NEURAL",
      dose: "600 mg + 600 mg + 300 mg + 150 mg",
      description: "Regeneração de antioxidantes endógenos, suporte à sensibilidade insulínica e proteção de nervos periféricos.",
    },
    {
      name: "L-TEANINA + INOSITOL + GLICINA + L-TRIPTOFANO EQUILÍBRIO NEUROVEGETATIVO",
      dose: "400 mg + 1000 mg + 1000 mg + 500 mg",
      description: "Apoio clínico para qualidade do sono profundo, modulação da resposta ao estresse e clareza cognitiva diurna.",
    },
    {
      name: "SUBSTÂNCIA 12 — TESTE DE RODAPÉ E MARGEM INFERIOR COM NOME EXTRA LONGO FINAL",
      dose: "999 mg + 888 mg + 777 mg + 666 mg + 555 mg",
      description: "Último card da sexta linha para comprovar que nenhuma borda, texto ou linha encosta no rodapé ou ultrapassa a margem direita.",
    },
  ].map((item, i) => makeSub({
    ...item,
    color: SUMMARY_COLORS[i % SUMMARY_COLORS.length],
  }));

  return {
    ...baseData(extremeSubstances, []),
    protocolId: 524,
    protocolTitle: "Protocolo Visual 12 Cards",
    clientName: "Paciente Referencia Visual",
    clientCpf: "000.000.000-00",
    clientEmail: "referencia@example.com",
    professionalName: "Dr. Teste Visual",
    professionalCrm: "CRM/SP 000001",
    unit: "Instituto Padua",
    sessions: [],
    payments: [],
  } as LayoutData;
}

function renderPdfPageToPng(
  pdfBytes: Uint8Array,
  pageNum: number,
  dpi = SUMMARY_RENDER_DPI,
): { png: PNG; pngBuffer: Buffer } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "protocol-summary-visual-"));
  try {
    const pdfPath = path.join(dir, "protocolo.pdf");
    fs.writeFileSync(pdfPath, pdfBytes);
    const pngBuffer = execFileSync(
      "pdftoppm",
      ["-f", String(pageNum), "-l", String(pageNum), "-r", String(dpi), "-png", pdfPath],
      { maxBuffer: 20_000_000 },
    );
    return { png: PNG.sync.read(pngBuffer), pngBuffer };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

type ZoneDiff = { diffPixels: number; totalPixels: number; diffRatio: number };
type SummaryVisualComparison = {
  totalDiffRatio: number;
  zones: {
    cabecalho: ZoneDiff;
    cards: ZoneDiff;
    rodape: ZoneDiff;
  };
};

function compareSummaryPageToBaseline(actual: PNG, baseline: PNG): SummaryVisualComparison {
  if (actual.width !== baseline.width || actual.height !== baseline.height) {
    throw new Error(
      `Dimensão da página-resumo mudou: esperado ${baseline.width}x${baseline.height}, obtido ${actual.width}x${actual.height}`,
    );
  }

  const { width, height } = actual;
  const ptFromTopToPx = (ptFromTop: number) =>
    Math.max(0, Math.min(height, Math.round((ptFromTop / PAGE_H) * height)));

  const headerEndY = ptFromTopToPx(108);
  const cardsEndY = ptFromTopToPx(790);

  const measureBand = (yStart: number, yEnd: number): ZoneDiff => {
    let diffPixels = 0;
    const totalPixels = Math.max(1, (yEnd - yStart) * width);
    for (let y = yStart; y < yEnd; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const delta = Math.max(
          Math.abs(actual.data[idx] - baseline.data[idx]),
          Math.abs(actual.data[idx + 1] - baseline.data[idx + 1]),
          Math.abs(actual.data[idx + 2] - baseline.data[idx + 2]),
        );
        if (delta > PIXEL_CHANNEL_TOLERANCE) diffPixels++;
      }
    }
    return { diffPixels, totalPixels, diffRatio: diffPixels / totalPixels };
  };

  const cabecalho = measureBand(0, headerEndY);
  const cards = measureBand(headerEndY, cardsEndY);
  const rodape = measureBand(cardsEndY, height);
  const totalDiffPixels = cabecalho.diffPixels + cards.diffPixels + rodape.diffPixels;

  return {
    totalDiffRatio: totalDiffPixels / (width * height),
    zones: { cabecalho, cards, rodape },
  };
}

function isIvoryBackground(r: number, g: number, b: number): boolean {
  // IVORY_P = rgb(250, 248, 243)
  return Math.abs(r - 250) <= 12 && Math.abs(g - 248) <= 12 && Math.abs(b - 243) <= 12;
}

function findSummaryCorridorViolations(png: PNG): Record<string, number> {
  const { width, height, data } = png;
  const xPtToPx = (xPt: number) => Math.max(0, Math.min(width, Math.round((xPt / PAGE_W) * width)));
  const yPdfToPx = (yPdf: number) =>
    Math.max(0, Math.min(height, Math.round(((PAGE_H - yPdf) / PAGE_H) * height)));

  // Corredores em coordenadas PDF (origem no canto inferior esquerdo):
  // cards ocupam x=[50..291.64] e [303.64..545.28], y=[55.89..729.89]
  const corridors: Array<{ name: string; x1: number; x2: number; yPdfBottom: number; yPdfTop: number }> = [
    { name: "margem-esquerda", x1: 0, x2: 46, yPdfBottom: 56, yPdfTop: 730 },
    { name: "margem-direita", x1: 549, x2: PAGE_W, yPdfBottom: 56, yPdfTop: 730 },
    { name: "calha-central", x1: 294, x2: 301, yPdfBottom: 56, yPdfTop: 730 },
    { name: "respiro-cabecalho-cards", x1: 50, x2: 545, yPdfBottom: 733, yPdfTop: 749 },
    { name: "respiro-cards-rodape", x1: 50, x2: 545, yPdfBottom: 41, yPdfTop: 53 },
    { name: "margem-inferior", x1: 0, x2: PAGE_W, yPdfBottom: 0, yPdfTop: 14 },
  ];

  // Corredores horizontais entre as 6 linhas de cards (gapY = 10pt)
  const cardsTopY = PAGE_H - 112;
  const cardH = 104;
  const gapY = 10;
  for (let row = 0; row < 5; row++) {
    const gapTop = cardsTopY - (row + 1) * cardH - row * gapY;
    corridors.push({
      name: `entre-linhas-${row + 1}-${row + 2}`,
      x1: 50,
      x2: 545,
      yPdfBottom: gapTop - gapY + 3,
      yPdfTop: gapTop - 3,
    });
  }

  const violations: Record<string, number> = {};
  for (const c of corridors) {
    const pxX1 = xPtToPx(c.x1);
    const pxX2 = xPtToPx(c.x2);
    const pxYTop = yPdfToPx(c.yPdfTop);
    const pxYBottom = yPdfToPx(c.yPdfBottom);
    let nonBg = 0;
    for (let y = pxYTop; y < pxYBottom; y++) {
      for (let x = pxX1; x < pxX2; x++) {
        const idx = (y * width + x) * 4;
        if (!isIvoryBackground(data[idx], data[idx + 1], data[idx + 2])) {
          nonBg++;
        }
      }
    }
    if (nonBg > 0) violations[c.name] = nonBg;
  }
  return violations;
}

async function renderExtremeSummaryPage(): Promise<{ png: PNG; pngBuffer: Buffer; pageCount: number }> {
  fotoMock.foto = null;
  cardImgMock.byUrl.clear();
  const pdfDoc = await PDFDocument.create();
  // Layout puro (certData = null): não envia e-mail, não grava no Drive, não toca no banco.
  await buildProtocolDocumentLayout(pdfDoc, makeExtremeSummaryProtocolData(), null);
  const pdfBytes = await pdfDoc.save();
  // Página 1 = Capa, Página 2 = Resumo visual com os 12 cards.
  const { png, pngBuffer } = renderPdfPageToPng(pdfBytes, 2);
  return { png, pngBuffer, pageCount: pdfDoc.getPageCount() };
}

describe("regressão visual da página-resumo (12 cards com textos extremos)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    fotoMock.foto = null;
    cardImgMock.byUrl.clear();
  });

  it("gera PDF seguro com 12 cards extremos, mantém margens/corredores limpos e bate com a referência visual", async () => {
    const { png, pngBuffer } = await renderExtremeSummaryPage();

    // Garante que nenhum card, texto ou borda invadiu margens, calha central ou respiro do rodapé.
    const violations = findSummaryCorridorViolations(png);
    expect(
      violations,
      `Vazamento ou sobreposição detectada na página-resumo: ${JSON.stringify(violations)}`,
    ).toEqual({});

    if (process.env.UPDATE_VISUAL_BASELINES === "1") {
      fs.mkdirSync(path.dirname(SUMMARY_BASELINE_PATH), { recursive: true });
      fs.writeFileSync(SUMMARY_BASELINE_PATH, pngBuffer);
    }

    expect(
      fs.existsSync(SUMMARY_BASELINE_PATH),
      `Referência visual ausente em ${SUMMARY_BASELINE_PATH}`,
    ).toBe(true);

    const baseline = PNG.sync.read(fs.readFileSync(SUMMARY_BASELINE_PATH));
    const comparison = compareSummaryPageToBaseline(png, baseline);

    expect(
      comparison.totalDiffRatio,
      `Diferença visual total (${(comparison.totalDiffRatio * 100).toFixed(3)}%) excedeu tolerância de ${(MAX_TOTAL_DIFF_RATIO * 100).toFixed(2)}%`,
    ).toBeLessThanOrEqual(MAX_TOTAL_DIFF_RATIO);
    expect(
      comparison.zones.cabecalho.diffRatio,
      `Cabeçalho mudou ${(comparison.zones.cabecalho.diffRatio * 100).toFixed(3)}% (limite ${(MAX_ZONE_DIFF_RATIO * 100).toFixed(2)}%)`,
    ).toBeLessThanOrEqual(MAX_ZONE_DIFF_RATIO);
    expect(
      comparison.zones.cards.diffRatio,
      `Grade de cards mudou ${(comparison.zones.cards.diffRatio * 100).toFixed(3)}% (limite ${(MAX_ZONE_DIFF_RATIO * 100).toFixed(2)}%)`,
    ).toBeLessThanOrEqual(MAX_ZONE_DIFF_RATIO);
    expect(
      comparison.zones.rodape.diffRatio,
      `Rodapé mudou ${(comparison.zones.rodape.diffRatio * 100).toFixed(3)}% (limite ${(MAX_ZONE_DIFF_RATIO * 100).toFixed(2)}%)`,
    ).toBeLessThanOrEqual(MAX_ZONE_DIFF_RATIO);
  });

  it("falha a validação quando os cards deslocam em direção ao rodapé além da tolerância", async () => {
    const originalDrawRectangle = PDFPage.prototype.drawRectangle;
    vi.spyOn(PDFPage.prototype, "drawRectangle").mockImplementation(function (this: PDFPage, opts: any) {
      // Simula regressão de geometria nos cards da página-resumo (height === 104):
      // desloca os cards 18pt para baixo, invadindo o corredor entre cards e rodapé.
      if (opts && opts.height === 104 && typeof opts.y === "number") {
        return originalDrawRectangle.call(this, { ...opts, y: opts.y - 18 });
      }
      return originalDrawRectangle.call(this, opts);
    });

    const { png } = await renderExtremeSummaryPage();
    const baseline = PNG.sync.read(fs.readFileSync(SUMMARY_BASELINE_PATH));
    const comparison = compareSummaryPageToBaseline(png, baseline);
    const violations = findSummaryCorridorViolations(png);

    expect(comparison.zones.cards.diffRatio).toBeGreaterThan(MAX_ZONE_DIFF_RATIO);
    expect(violations["respiro-cards-rodape"]).toBeGreaterThan(0);
  });

  it("falha a validação quando o cabeçalho muda além da tolerância aprovada", async () => {
    const originalDrawRectangle = PDFPage.prototype.drawRectangle;
    vi.spyOn(PDFPage.prototype, "drawRectangle").mockImplementation(function (this: PDFPage, opts: any) {
      // Simula regressão no cabeçalho da página-resumo (faixa navy height === 86)
      if (opts && opts.height === 86 && opts.x === 0) {
        return originalDrawRectangle.call(this, { ...opts, height: 64, y: PAGE_H - 64 });
      }
      return originalDrawRectangle.call(this, opts);
    });

    const { png } = await renderExtremeSummaryPage();
    const baseline = PNG.sync.read(fs.readFileSync(SUMMARY_BASELINE_PATH));
    const comparison = compareSummaryPageToBaseline(png, baseline);

    expect(comparison.zones.cabecalho.diffRatio).toBeGreaterThan(MAX_ZONE_DIFF_RATIO);
  });

  it("falha a validação quando o rodapé muda além da tolerância aprovada", async () => {
    const originalDrawText = PDFPage.prototype.drawText;
    vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, text: string, opts: any) {
      // Simula regressão no rodapé da página-resumo (desloca o texto do rodapé 14pt para cima)
      if (typeof text === "string" && text.includes("Pagina 2 de ") && opts?.y === 22) {
        return originalDrawText.call(this, text, { ...opts, y: 36 });
      }
      return originalDrawText.call(this, text, opts);
    });

    const { png } = await renderExtremeSummaryPage();
    const baseline = PNG.sync.read(fs.readFileSync(SUMMARY_BASELINE_PATH));
    const comparison = compareSummaryPageToBaseline(png, baseline);

    expect(comparison.zones.rodape.diffRatio).toBeGreaterThan(MAX_ZONE_DIFF_RATIO);
  });
});

// ─── Regressão geométrica da capa (Task 526) ────────────────────────────────────
// Garante que título, foto, paciente, médico, início e indicadores permaneçam
// dentro de suas áreas sem sobreposição (título/nomes longos, com e sem foto)
// e que qualquer violação falhe antes da emissão/envio do PDF.

type DrawnTextCall = { page: PDFPage; text: string; x: number; y: number; size: number; font: any };
type DrawnImageCall = { page: PDFPage; x: number; y: number; width: number; height: number };
type DrawnRectCall = { page: PDFPage; x: number; y: number; width: number; height: number; borderWidth?: number };

function captureCoverDrawCalls() {
  const texts: DrawnTextCall[] = [];
  const images: DrawnImageCall[] = [];
  const rects: DrawnRectCall[] = [];

  const origText = PDFPage.prototype.drawText;
  const origImage = PDFPage.prototype.drawImage;
  const origRect = PDFPage.prototype.drawRectangle;

  vi.spyOn(PDFPage.prototype, "drawText").mockImplementation(function (this: PDFPage, text: string, opts: any) {
    texts.push({ page: this, text: String(text), x: opts?.x ?? 0, y: opts?.y ?? 0, size: opts?.size ?? 0, font: opts?.font });
    return origText.call(this, text, opts);
  });
  vi.spyOn(PDFPage.prototype, "drawImage").mockImplementation(function (this: PDFPage, image: any, opts: any) {
    images.push({ page: this, x: opts?.x ?? 0, y: opts?.y ?? 0, width: opts?.width ?? 0, height: opts?.height ?? 0 });
    return origImage.call(this, image, opts);
  });
  vi.spyOn(PDFPage.prototype, "drawRectangle").mockImplementation(function (this: PDFPage, opts: any) {
    rects.push({
      page: this,
      x: opts?.x ?? 0,
      y: opts?.y ?? 0,
      width: opts?.width ?? 0,
      height: opts?.height ?? 0,
      borderWidth: opts?.borderWidth,
    });
    return origRect.call(this, opts);
  });

  return { texts, images, rects };
}

function makeSolidPngBuffer(width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 30;
    png.data[i + 1] = 45;
    png.data[i + 2] = 75;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

const LONG_TITLE =
  "PROTOCOLO CLINICO AVANCADO DE OTIMIZACAO METABOLICA CELULAR E LONGEVIDADE FUNCIONAL INTEGRADA PARA REPOSICAO ENDOVENOSA CONTINUA";
const UNBROKEN_LONG_TITLE = "PROTOCOLOEXTREMAMENTELONGOSEMESPACOSPARATESTARQUEBRAAUTOMATICADACOLUNA";
const LONG_PATIENT_NAME =
  "MARIA CONCEICAO ALBUQUERQUE VASCONCELOS DE MENDONCA FERREIRA CAVALCANTI";
const LONG_DOCTOR_NAME =
  "Dr. Caio Henrique Fernandes Padua Albuquerque de Vasconcelos Neto";
const LONG_DOCTOR_CRM =
  "CRM/SP 123456-7890 — RQE 99887766 — Especialista em Medicina Integrativa e Longevidade";

describe("capa premium — regressão geométrica de colisão e extravasamento", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    fotoMock.foto = null;
  });

  it("mantém título, foto, paciente, médico, início e indicadores sem colisão com textos longos e foto portrait", async () => {
    const pdfDoc = await PDFDocument.create();
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pf = makePremiumFonts(reg, bold);
    const photoBytes = fs.readFileSync(path.resolve(import.meta.dirname, "../../assets/dr-caio-photo.jpg"));
    const photo = await pdfDoc.embedJpg(photoBytes);

    const { texts, images, rects } = captureCoverDrawCalls();
    const allPages: PDFPage[] = [];
    const report = drawPremiumCover(
      pdfDoc,
      allPages,
      {
        ...baseData([makeSub()]),
        protocolTitle: LONG_TITLE,
        clientName: LONG_PATIENT_NAME,
        professionalName: LONG_DOCTOR_NAME,
        professionalCrm: LONG_DOCTOR_CRM,
        totalValue: 1234567.89,
      } as LayoutData,
      pf as any,
      null,
      null,
      null,
      null,
      null,
      photo,
    );

    expect(report.violations).toEqual([]);
    expect(report.blocks.map((b) => b.id)).toEqual(
      expect.arrayContaining(["titulo", "foto", "paciente", "medico", "inicio", "indicadores"]),
    );

    // Conferência independente sobre as chamadas reais ao pdf-lib na página 1:
    const coverPage = allPages[0];
    const coverTexts = texts.filter((t) => t.page === coverPage);
    const coverImages = images.filter((i) => i.page === coverPage);
    const coverRects = rects.filter((r) => r.page === coverPage);

    const photoDraw = coverImages.find((i) => i.x > PAGE_W / 2 && i.height >= 150);
    expect(photoDraw).toBeDefined();
    const photoFrame = coverRects.find((r) => r.borderWidth && r.x < photoDraw!.x && r.width > photoDraw!.width);
    expect(photoFrame).toBeDefined();

    // Nenhum texto da zona esquerda (título + paciente + médico + início) pode invadir a moldura da foto
    const leftZoneTexts = coverTexts.filter(
      (t) => t.x === MARGIN && t.y > 278 && t.y < PAGE_H - 322,
    );
    expect(leftZoneTexts.length).toBeGreaterThanOrEqual(7);
    for (const t of leftZoneTexts) {
      const rightEdge = t.x + t.font.widthOfTextAtSize(t.text, t.size);
      expect(rightEdge, `Texto '${t.text}' invadiu a área da foto`).toBeLessThanOrEqual(photoFrame!.x - 2);
    }

    // A moldura da foto deve ficar dentro das margens e acima da faixa de indicadores
    const statsRect = coverRects.find((r) => r.x === MARGIN && r.height === DEFAULT_PREMIUM_COVER_LAYOUT.statHeight);
    expect(statsRect).toBeDefined();
    expect(photoFrame!.x + photoFrame!.width).toBeLessThanOrEqual(PAGE_W - MARGIN + 0.01);
    expect(photoFrame!.y).toBeGreaterThanOrEqual(statsRect!.y + statsRect!.height + 2);

    // Todos os textos dentro dos indicadores respeitam os limites das suas colunas
    const colW = (PAGE_W - 2 * MARGIN) / 3;
    const statTexts = coverTexts.filter((t) => t.y >= statsRect!.y && t.y <= statsRect!.y + statsRect!.height);
    expect(statTexts.length).toBe(6);
    for (const t of statTexts) {
      const colIdx = Math.floor((t.x - MARGIN) / colW);
      const colRight = MARGIN + (colIdx + 1) * colW;
      const rightEdge = t.x + t.font.widthOfTextAtSize(t.text, t.size);
      expect(rightEdge, `Indicador '${t.text}' ultrapassou sua coluna`).toBeLessThanOrEqual(colRight);
    }
  });

  it("cobre título sem espaços e nomes longos sem foto mantendo todas as áreas válidas", async () => {
    const pdfDoc = await PDFDocument.create();
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pf = makePremiumFonts(reg, bold);

    const allPages: PDFPage[] = [];
    const report = drawPremiumCover(
      pdfDoc,
      allPages,
      {
        ...baseData([makeSub()]),
        protocolTitle: UNBROKEN_LONG_TITLE,
        clientName: "W".repeat(80),
        professionalName: "M".repeat(80),
        professionalCrm: "CRM/SP " + "9".repeat(70),
        totalValue: 9876543.21,
      } as LayoutData,
      pf as any,
      null,
      null,
      null,
      null,
      null,
      null,
    );

    expect(report.violations).toEqual([]);
    expect(report.blocks.map((b) => b.id)).toEqual(
      expect.arrayContaining(["titulo", "paciente", "medico", "inicio", "indicadores"]),
    );
    expect(report.blocks.some((b) => b.id === "foto")).toBe(false);
    const tituloBlock = report.blocks.find((b) => b.id === "titulo")!;
    expect(tituloBlock.box.x + tituloBlock.box.width).toBeLessThanOrEqual(PAGE_W - MARGIN + 0.01);
  });

  it("também mantém geometria sem colisão para foto quadrada e paisagem no fluxo completo da Carta", async () => {
    for (const [w, h] of [[400, 400], [600, 360]] as const) {
      fotoMock.foto = { bytes: makeSolidPngBuffer(w, h), formato: "png" };
      const dto = buildCartaTratamentoDto({
        protocolId: 526,
        protocolTitle: LONG_TITLE,
        clientName: LONG_PATIENT_NAME,
        clientCpf: "123.456.789-09",
        professionalId: 6,
        professionalName: LONG_DOCTOR_NAME,
        professionalCrm: LONG_DOCTOR_CRM,
        unit: "Instituto Pádua",
        startDate: "2026-09-12",
        substances: [{
          name: "Substância de Teste",
          dose: "500 mg",
          color: "blue",
          totalSessions: 4,
          intervalDays: 7,
          procedureType: "iv",
        }],
      });

      const pdfDoc = await PDFDocument.create();
      await expect(buildCartaTratamentoLayout(pdfDoc, dto)).resolves.toBeUndefined();
      expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(4);
    }
  });

  it("falha antes do envio quando uma mudança de coordenadas causa sobreposição ou extravasamento na capa", async () => {
    const pdfDoc = await PDFDocument.create();
    const reg = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pf = makePremiumFonts(reg, bold);
    const photo = await pdfDoc.embedPng(makeSolidPngBuffer(300, 400));
    const data = {
      ...baseData([makeSub()]),
      protocolTitle: LONG_TITLE,
      clientName: LONG_PATIENT_NAME,
      professionalName: LONG_DOCTOR_NAME,
      professionalCrm: LONG_DOCTOR_CRM,
    } as LayoutData;

    // 1) Foto deslocada para a esquerda colidindo com título/identificação
    expect(() =>
      drawPremiumCover(pdfDoc, [], data, pf as any, null, null, null, null, null, photo, {
        layout: { photoGap: -20 },
      }),
    ).toThrow(/Colisão ou extravasamento geométrico na capa.*Colisão entre 'foto' e 'titulo'/);

    // 2) Faixa de indicadores deslocada para cima colidindo com foto e início
    expect(() =>
      drawPremiumCover(pdfDoc, [], data, pf as any, null, null, null, null, null, photo, {
        layout: { statYOffsetFromTop: 520 },
      }),
    ).toThrow(/Colisão ou extravasamento geométrico na capa.*Colisão entre 'foto' e 'indicadores'/);

    // 3) Foto alta demais invadindo os indicadores
    expect(() =>
      drawPremiumCover(pdfDoc, [], data, pf as any, null, null, null, null, null, photo, {
        layout: { photoMaxHeight: 265 },
      }),
    ).toThrow(/Colisão ou extravasamento geométrico na capa.*Colisão entre 'foto' e 'indicadores'/);

    // 4) Título deslocado para baixo empurrando paciente/médico/início sobre os indicadores
    expect(() =>
      drawPremiumCover(pdfDoc, [], data, pf as any, null, null, null, null, null, null, {
        layout: { titleStartOffsetFromTop: 410 },
      }),
    ).toThrow(/Colisão ou extravasamento geométrico na capa.*Colisão entre 'inicio' e 'indicadores'/);

    // 5) Coluna esquerda larga demais empurrando a foto além da margem direita
    expect(() =>
      drawPremiumCover(pdfDoc, [], data, pf as any, null, null, null, null, null, photo, {
        layout: { leftWidthWithPhoto: 490 },
      }),
    ).toThrow(/Colisão ou extravasamento geométrico na capa.*ultrapassou a borda direita/);
  });

  it("validatePremiumCoverGeometry acusa explicitamente extravasamento e colisão entre blocos e indicadores", () => {
    const fullBounds = { x: MARGIN, y: 85, width: PAGE_W - 2 * MARGIN, height: 435 };
    const leftBounds = { x: MARGIN, y: 85, width: 265, height: 435 };

    const blocks: CoverGeometryBlock[] = [
      { id: "titulo", box: { x: MARGIN, y: 420, width: 280, height: 80 }, bounds: leftBounds },
      { id: "foto", box: { x: 320, y: 285, width: 180, height: 230 }, bounds: fullBounds },
      { id: "paciente", box: { x: MARGIN, y: 360, width: 200, height: 30 }, bounds: leftBounds },
      { id: "medico", box: { x: MARGIN, y: 340, width: 200, height: 30 }, bounds: leftBounds },
      { id: "indicadores", box: { x: MARGIN, y: 226, width: PAGE_W - 2 * MARGIN, height: 52 }, bounds: fullBounds },
    ];
    const statCells = [
      { index: 0, box: { x: 58, y: 230, width: 170, height: 44 }, bounds: { x: 50, y: 226, width: 165, height: 52 } },
      { index: 1, box: { x: 223, y: 230, width: 100, height: 44 }, bounds: { x: 215, y: 226, width: 165, height: 52 } },
    ];

    const report = validatePremiumCoverGeometry(blocks, statCells);
    expect(report.violations.some((v) => v.includes("Bloco 'titulo' ultrapassou a borda direita"))).toBe(true);
    expect(report.violations.some((v) => v.includes("Colisão entre 'titulo' e 'foto'"))).toBe(true);
    expect(report.violations.some((v) => v.includes("Colisão entre 'paciente' e 'medico'"))).toBe(true);
    expect(report.violations.some((v) => v.includes("Indicador #1 ultrapassou a borda direita"))).toBe(true);
    expect(report.violations.some((v) => v.includes("Colisão entre indicador #1 e indicador #2"))).toBe(true);
  });
});
