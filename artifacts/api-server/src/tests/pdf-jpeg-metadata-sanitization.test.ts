import fs from "node:fs";
import path from "node:path";
import jpeg from "jpeg-js";
import { PDFDocument } from "pdf-lib";
import { PNG } from "pngjs";
import { describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  dirtyJpeg: new Uint8Array(0) as Uint8Array,
  anthropicCreate: vi.fn(),
}));

vi.mock("@workspace/integrations-anthropic-ai", () => ({
  anthropic: {
    messages: {
      create: hoisted.anthropicCreate,
    },
  },
}));

vi.mock("../lib/professional-photo", () => ({
  carregarFotoProfissional: vi.fn(async () => ({
    bytes: hoisted.dirtyJpeg,
    formato: "jpg" as const,
  })),
}));

vi.mock("../lib/substance-card-image", () => ({
  carregarImagemCardSubstancia: vi.fn(async () => ({
    bytes: hoisted.dirtyJpeg,
    formato: "jpg" as const,
  })),
}));

import {
  assertPdfHasNoJpegMetadata,
  embedSanitizedJpg,
  inspectJpegPrivateMetadata,
  inspectPdfJpegMetadata,
  stripJpegMetadata,
} from "../lib/jpeg-metadata";
import { buildProtocolDocumentLayout, stripJpegMetadata as stripFromPdfSigner } from "../lib/pdf-signer";
import { buildCartaTratamentoDto, buildCartaTratamentoLayout } from "../lib/pdf-carta-tratamento";
import { gerarDietaPdf } from "../lib/dieta-pdf";
import { generateReceituarioPdfV2, type ReceituarioDataV2 } from "../lib/receituario-pdf";
import {
  GRAND_FINALE,
  desenharPaginaGrandFinale,
  prepararArteGrandFinale,
} from "../lib/documentos/receituario-grand-finale";

const SECRET_MARKERS = {
  exifGps: "GPS-23.550520-46.633308-iPhone-15-Pro",
  xmpAuthor: "XMP-AUTHOR-LOCALIZACAO-PRIVADA",
  iptcCredit: "IPTC-CREDIT-CLINICA-SECRETA",
  commentText: "COM-APARELHO-AUTORIA-CONFIDENCIAL",
} as const;

function makeSegment(marker: number, payload: Buffer): Buffer {
  const len = Buffer.alloc(2);
  len.writeUInt16BE(payload.length + 2, 0);
  return Buffer.concat([Buffer.from([0xff, marker]), len, payload]);
}

function createCleanJpeg(width = 16, height = 16): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 30;
    data[i + 1] = 60;
    data[i + 2] = 110;
    data[i + 3] = 255;
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 85).data);
}

function createDirtyJpeg(opts: {
  exif?: boolean;
  xmp?: boolean;
  iptc?: boolean;
  comment?: boolean;
} = { exif: true, xmp: true, iptc: true, comment: true }): Buffer {
  const clean = createCleanJpeg();
  const segments: Buffer[] = [];
  if (opts.exif) {
    segments.push(makeSegment(0xe1, Buffer.from(`Exif\0\0${SECRET_MARKERS.exifGps}`, "ascii")));
  }
  if (opts.xmp) {
    segments.push(
      makeSegment(
        0xe1,
        Buffer.from(
          `http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description>${SECRET_MARKERS.xmpAuthor}</rdf:Description></x:xmpmeta>`,
          "ascii",
        ),
      ),
    );
  }
  if (opts.iptc) {
    segments.push(makeSegment(0xed, Buffer.from(`Photoshop 3.0\x008BIM${SECRET_MARKERS.iptcCredit}`, "ascii")));
  }
  if (opts.comment) {
    segments.push(makeSegment(0xfe, Buffer.from(SECRET_MARKERS.commentText, "ascii")));
  }
  return Buffer.concat([clean.subarray(0, 2), ...segments, clean.subarray(2)]);
}

function assertNoSecretStringsInPdf(pdfBytes: Uint8Array) {
  const latin1 = Buffer.from(pdfBytes).toString("latin1");
  for (const secret of Object.values(SECRET_MARKERS)) {
    expect(latin1).not.toContain(secret);
  }
}

function createSymbolPng(): Uint8Array {
  const png = new PNG({ width: 4, height: 4 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 210;
    png.data[i + 1] = 170;
    png.data[i + 2] = 70;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

function listTsFilesRecursive(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "tests" || entry.name === "node_modules" || entry.name === "dist") continue;
      listTsFilesRecursive(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("Sanitização e verificação de metadados JPEG em PDFs finais", () => {
  it("reexporta stripJpegMetadata em pdf-signer como a mesma função compartilhada", () => {
    expect(stripFromPdfSigner).toBe(stripJpegMetadata);
  });

  it("stripJpegMetadata remove EXIF, XMP, IPTC e comentários preservando imagem decodificável", () => {
    const dirty = createDirtyJpeg();
    const before = inspectJpegPrivateMetadata(dirty);
    expect(before.map((f) => f.kind)).toEqual(["EXIF", "XMP", "IPTC", "COMMENT"]);

    const clean = stripJpegMetadata(dirty);
    expect(inspectJpegPrivateMetadata(clean)).toEqual([]);

    const decoded = jpeg.decode(clean, { useTArray: true });
    expect(decoded.width).toBe(16);
    expect(decoded.height).toBe(16);
  });

  it.each([
    { label: "EXIF", opts: { exif: true }, expectedKind: "EXIF" },
    { label: "XMP", opts: { xmp: true }, expectedKind: "XMP" },
    { label: "IPTC", opts: { iptc: true }, expectedKind: "IPTC" },
    { label: "COM (comentário)", opts: { comment: true }, expectedKind: "COMMENT" },
  ])("rejeita PDF final que contenha segmento $label não sanitizado", async ({ opts, expectedKind }) => {
    const dirty = createDirtyJpeg(opts);
    const pdfDoc = await PDFDocument.create();
    const img = await pdfDoc.embedJpg(new Uint8Array(dirty));
    const page = pdfDoc.addPage([200, 200]);
    page.drawImage(img, { x: 10, y: 10, width: 50, height: 50 });
    const rawPdf = await pdfDoc.save();

    const findings = await inspectPdfJpegMetadata(rawPdf);
    expect(findings.length).toBe(1);
    expect(findings[0].kind).toBe(expectedKind);
    await expect(assertPdfHasNoJpegMetadata(rawPdf)).rejects.toThrow(/metadados privados em imagem JPEG/i);
  });

  it("aceita PDF final quando o JPEG passa por embedSanitizedJpg", async () => {
    const dirty = createDirtyJpeg();
    const pdfDoc = await PDFDocument.create();
    const img = await embedSanitizedJpg(pdfDoc, dirty);
    const page = pdfDoc.addPage([200, 200]);
    page.drawImage(img, { x: 10, y: 10, width: 50, height: 50 });
    const cleanPdf = await pdfDoc.save();

    await expect(assertPdfHasNoJpegMetadata(cleanPdf)).resolves.toBeUndefined();
    assertNoSecretStringsInPdf(cleanPdf);
  });

  it("Dieta PDF sanitiza assinatura médica em JPEG antes de incorporar", async () => {
    hoisted.anthropicCreate.mockResolvedValueOnce({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            estrategiaTexto: "Estratégia sintética de teste.",
            apresentacaoInstitucional: "Apresentação sintética.",
            instrucoesPrincipais: ["Seguir plano alimentar."],
            notaClinica: "Nota sintética.",
            metas: {
              proteinaFaixa: "140 g",
              carboidratoFaixa: "180 g",
              gorduraFaixa: "60 g",
              fibraFaixa: "30 g",
            },
            regrasHipertrofia: ["Hidratar bem."],
            guiaTreino: [{ situacao: "Manhã", conduta: "Água e proteína." }],
            refeicoes: [
              {
                id: "almoco",
                nome: "ALMOÇO",
                horario: "12:30",
                subtitulo: "Principal",
                faixaKcal: "550 kcal",
                proteinaFaixa: "40 g",
                funcaoClinica: "Aporte proteico",
                opcoes: [
                  {
                    numero: 1,
                    totalKcal: 550,
                    proteinaG: 42,
                    carboidratoG: 50,
                    gorduraG: 16,
                    itens: [
                      { nome: "Frango grelhado", medidaCaseira: "1 filé", pesoG: 150, kcal: 240, proteinaG: 42 },
                    ],
                  },
                ],
              },
            ],
            suplementos: [],
            guiaEscolhas: {
              priorizar: ["Proteínas magras"],
              evitar: ["Ultraprocessados"],
            },
            criteriosReavaliacao: ["Acompanhar evolução mensal."],
          }),
        },
      ],
    });

    const dirtySignature = createDirtyJpeg();
    const result = await gerarDietaPdf({
      nomePaciente: "Paciente Sintético",
      sexo: "M",
      idade: 38,
      pesoKg: 80,
      alturaCm: 178,
      nivelAtividade: "moderado",
      objetivo: "hipertrofia",
      estiloAlimentar: "equilibrada",
      caloriasAlvo: 2000,
      tmb: 1750,
      tdee: 2400,
      medico: {
        nome: "Dr. Teste",
        crm: "12345-SP",
        registrationCouncil: "CRM",
        signatureImageBytes: dirtySignature,
        signatureMime: "image/jpeg",
      },
    });

    expect(result.signatureImageEmbedded).toBe(true);
    await expect(assertPdfHasNoJpegMetadata(result.pdfBytes)).resolves.toBeUndefined();
    assertNoSecretStringsInPdf(result.pdfBytes);
  });

  it("Receituário PDF V2 sanitiza imagens JPEG do designer (logo, faixa personalizada e rodapé)", async () => {
    const dirtyDataUrl = `data:image/jpeg;base64,${createDirtyJpeg().toString("base64")}`;
    const data: ReceituarioDataV2 = {
      medicoName: "Dr. Teste",
      medicoCrm: "CRM/SP 12345",
      clinicaNome: "Clínica Teste",
      clinicaEndereco: "Rua Teste, 100",
      clinicaTelefone: "(11) 99999-0000",
      pacienteNome: "Paciente Sintético",
      pacienteCpf: "123.456.789-00",
      tipoReceita: "simples",
      assinaturaDigitalEstado: "sem_certificado_vencido",
      homologacao: true,
      formulas: [
        {
          nome: "Fórmula Teste",
          ativos: "Magnésio 200mg",
          posologia: "Tomar 1 cápsula à noite",
        },
      ],
      designerConfig: {
        bandModelId: "custom-band-dirty",
        customBands: [{ id: "custom-band-dirty", dataUrl: dirtyDataUrl }],
        cabecalhoLogoDataUrl: dirtyDataUrl,
        rodapeSistemaModo: "imagem",
        rodapeSistemaImagemDataUrl: dirtyDataUrl,
      },
    };

    const pdfBytes = await generateReceituarioPdfV2(data);
    await expect(assertPdfHasNoJpegMetadata(pdfBytes)).resolves.toBeUndefined();
    assertNoSecretStringsInPdf(pdfBytes);
  });

  it("Receituário Grand Finale produz PDF sem metadados privados no JPEG de fundo", async () => {
    const doc = await PDFDocument.create();
    const arte = await prepararArteGrandFinale(doc, {
      textos: {
        nomeCabecalho: "Clínica Teste",
        rodapeLinha1: "Clínica Teste",
        rodapeLinha2: "Rua Teste, 10",
        rodapeLinha3: "São Paulo - SP",
      },
      simboloDourado: createSymbolPng(),
    });
    const page = doc.addPage([GRAND_FINALE.largura, GRAND_FINALE.altura]);
    const font = await doc.embedFont("Helvetica");
    desenharPaginaGrandFinale(page, arte, { titulo: font, texto: font }, "simples");
    const pdfBytes = await doc.save();

    await expect(assertPdfHasNoJpegMetadata(pdfBytes)).resolves.toBeUndefined();
  });

  it("Protocolo PDF sanitiza foto do profissional e imagem de card de substância em JPEG", async () => {
    hoisted.dirtyJpeg = createDirtyJpeg();
    const pdfDoc = await PDFDocument.create();
    await buildProtocolDocumentLayout(pdfDoc, {
      protocolId: 1,
      protocolTitle: "Protocolo Sintético",
      clientName: "Paciente Sintético",
      clientCpf: "123.456.789-00",
      clientEmail: "paciente@exemplo.test",
      professionalId: 7,
      professionalName: "Dr. Teste",
      professionalCrm: "CRM/SP 12345",
      unit: "São Paulo",
      serviceType: "Consultório",
      startDate: "2026-12-11",
      totalValue: 1500,
      substances: [
        {
          name: "Vitamina C",
          dose: "1 g",
          color: "#D4AF37",
          procedureType: "iv",
          totalSessions: 4,
          intervalDays: 7,
          startDate: "2026-12-11",
          cardImageUrl: "/api/storage/objects/uploads/substance-cards/teste.jpg",
          description: "Antioxidante.",
        },
      ],
      sessions: [],
      payments: [],
    });
    const pdfBytes = await pdfDoc.save();

    await expect(assertPdfHasNoJpegMetadata(pdfBytes)).resolves.toBeUndefined();
    assertNoSecretStringsInPdf(pdfBytes);
  });

  it("Carta de Tratamento PDF sanitiza foto do profissional em JPEG", async () => {
    hoisted.dirtyJpeg = createDirtyJpeg();
    const dto = buildCartaTratamentoDto({
      protocolId: 1,
      protocolTitle: "Protocolo Sintético",
      clientName: "Paciente Sintético",
      clientCpf: "123.456.789-00",
      professionalId: 7,
      professionalName: "Dr. Teste",
      professionalCrm: "CRM/SP 12345",
      unit: "São Paulo",
      startDate: "2026-12-11",
      substances: [
        {
          name: "Vitamina C",
          dose: "1 g",
          color: "#D4AF37",
          totalSessions: 4,
          intervalDays: 7,
          procedureType: "iv",
        },
      ],
    });
    const pdfDoc = await PDFDocument.create();
    await buildCartaTratamentoLayout(pdfDoc, dto);
    const pdfBytes = await pdfDoc.save();

    await expect(assertPdfHasNoJpegMetadata(pdfBytes)).resolves.toBeUndefined();
    assertNoSecretStringsInPdf(pdfBytes);
  });

  it("guarda estática: nenhum arquivo de produção chama .embedJpg diretamente fora de jpeg-metadata.ts", () => {
    const srcRoot = path.resolve(import.meta.dirname, "..");
    const allowedFile = path.resolve(srcRoot, "lib/jpeg-metadata.ts");
    const offenders: string[] = [];

    for (const filePath of listTsFilesRecursive(srcRoot)) {
      if (path.resolve(filePath) === allowedFile) continue;
      const content = fs.readFileSync(filePath, "utf8");
      if (/\.embedJpg\s*\(/.test(content)) {
        offenders.push(path.relative(srcRoot, filePath));
      }
    }

    expect(offenders).toEqual([]);
  });
});
