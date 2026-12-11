import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";

const state = vi.hoisted(() => ({
  row: null as null | Record<string, any>,
}));

const storageSpies = vi.hoisted(() => ({
  saveUploadObject: vi.fn(async () => undefined),
  readPrivateObject: vi.fn(),
  deletePrivateObject: vi.fn(async () => undefined),
}));

vi.mock("../lib/objectStorage", () => ({
  ObjectStorageService: class {
    saveUploadObject = storageSpies.saveUploadObject;
    readPrivateObject = storageSpies.readPrivateObject;
    deletePrivateObject = storageSpies.deletePrivateObject;
  },
}));

vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.header("x-test-session") !== "active") {
      res.status(401).json({ error: "Acesso restrito" });
      return;
    }
    req.collaborator = { professionalId: 1, role: "synthetic", credentialVersion: 0 };
    next();
  },
}));

vi.mock("@workspace/db", () => {
  const substancesTable = { id: "substance-id", cardImageUrl: "card-image-url" };
  const substanceBlendComponentsTable = { substanceId: "component-substance-id" };
  const db = {
    select: () => ({
      from: (table: unknown) => {
        const result = table === substancesTable && state.row ? [{ ...state.row }] : [];
        return {
          where: async () => result,
          then: (resolve: (value: unknown[]) => unknown, reject: (error: unknown) => unknown) =>
            Promise.resolve(result).then(resolve, reject),
        };
      },
    }),
    update: () => ({
      set: (data: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            if (!state.row) return [];
            Object.assign(state.row, data);
            return [state.row];
          },
        }),
      }),
    }),
  };
  return { db, substancesTable, substanceBlendComponentsTable };
});

import substancesRouter from "../routes/substances";
import {
  SubstanceCardImageError,
  carregarImagemCardSubstancia,
  extrairCaminhoRelativoImagemCard,
  prepararImagemCardSubstancia,
} from "../lib/substance-card-image";

function makePng(width: number, height: number): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 20;
    png.data[i + 1] = 80;
    png.data[i + 2] = 160;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

function makeJpeg(width: number, height: number, injectExif = false): Buffer {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 180;
    data[i + 1] = 120;
    data[i + 2] = 40;
    data[i + 3] = 255;
  }
  const encoded = Buffer.from(jpeg.encode({ data, width, height }, 85).data);
  if (!injectExif) return encoded;
  // Injeta segmento APP1 com payload EXIF/iPhone logo após SOI (FFD8)
  const payload = Buffer.from("Exif\0\0iPhone GPS 23.5505S 46.6333W", "latin1");
  const segLen = Buffer.alloc(2);
  segLen.writeUInt16BE(payload.length + 2, 0);
  return Buffer.concat([encoded.subarray(0, 2), Buffer.from([0xff, 0xe1]), segLen, payload, encoded.subarray(2)]);
}

const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.tenantContext = {
    authenticated: req.header("x-test-session") === "active",
    professionalId: 1,
    isPlatformOwner: req.header("x-test-owner") === "yes",
    empresaId: 1,
    perfilPlataforma: "platform_owner",
  };
  next();
});
app.use(substancesRouter);

const owner = { "x-test-session": "active", "x-test-owner": "yes" };
const nonOwner = { "x-test-session": "active", "x-test-owner": "no" };

beforeEach(() => {
  vi.clearAllMocks();
  state.row = {
    id: 42,
    name: "Vitamina C",
    category: "Antioxidante",
    color: "#2563eb",
    stockQuantity: 10,
    pricePerUnit: 50,
    procedureType: "iv",
    durationMinutes: 30,
    preciseDurationSeconds: 1800,
    cardImageUrl: null,
    createdAt: new Date("2026-01-01T12:00:00Z"),
  };
});

describe("prepararImagemCardSubstancia", () => {
  it("aceita PNG e JPEG válidos, remove EXIF/GPS e redimensiona imagens acima de 512px", () => {
    const pngRes = prepararImagemCardSubstancia(makePng(800, 400));
    expect(pngRes.formato).toBe("png");
    expect(pngRes.contentType).toBe("image/png");
    expect(pngRes.width).toBe(512);
    expect(pngRes.height).toBe(256);

    const jpgComExif = makeJpeg(120, 120, true);
    expect(jpgComExif.includes(Buffer.from("Exif"))).toBe(true);
    expect(jpgComExif.includes(Buffer.from("iPhone"))).toBe(true);

    const jpgRes = prepararImagemCardSubstancia(jpgComExif);
    expect(jpgRes.formato).toBe("jpg");
    expect(jpgRes.contentType).toBe("image/jpeg");
    expect(jpgRes.buffer.includes(Buffer.from("Exif"))).toBe(false);
    expect(jpgRes.buffer.includes(Buffer.from("iPhone"))).toBe(false);
    expect(jpgRes.buffer.includes(Buffer.from("GPS"))).toBe(false);
  });

  it("rejeita arquivo vazio, formato falso, PNG truncado, JPEG truncado e imagem muito pequena", () => {
    expect(() => prepararImagemCardSubstancia(Buffer.alloc(0))).toThrow(SubstanceCardImageError);
    expect(() => prepararImagemCardSubstancia(Buffer.from("<svg><script>alert(1)</script></svg>"))).toThrow(SubstanceCardImageError);
    expect(() => prepararImagemCardSubstancia(makePng(8, 8))).toThrow(SubstanceCardImageError);

    const fullPng = makePng(64, 64);
    expect(() => prepararImagemCardSubstancia(fullPng.subarray(0, fullPng.length - 16))).toThrow(SubstanceCardImageError);

    const fullJpg = makeJpeg(64, 64);
    expect(() => prepararImagemCardSubstancia(fullJpg.subarray(0, Math.floor(fullJpg.length / 2)))).toThrow(SubstanceCardImageError);
  });
});

describe("extrairCaminhoRelativoImagemCard e carregarImagemCardSubstancia", () => {
  it("aceita apenas uploads/substances e bloqueia traversal ou outros prefixos", async () => {
    expect(extrairCaminhoRelativoImagemCard("/api/storage/objects/uploads/substances/42-abc.png")).toBe("uploads/substances/42-abc.png");
    expect(extrairCaminhoRelativoImagemCard("/api/storage/objects/uploads/substances/../certs/a.pfx")).toBeNull();
    expect(extrairCaminhoRelativoImagemCard("/api/storage/objects/uploads/photos/7-abc.jpg")).toBeNull();
    expect(extrairCaminhoRelativoImagemCard("https://evil.example/img.png")).toBeNull();
    expect(extrairCaminhoRelativoImagemCard(null)).toBeNull();

    storageSpies.readPrivateObject.mockResolvedValueOnce(makePng(32, 32));
    const ok = await carregarImagemCardSubstancia("/api/storage/objects/uploads/substances/42-abc.png");
    expect(ok?.formato).toBe("png");
    expect(storageSpies.readPrivateObject).toHaveBeenCalledWith("uploads/substances/42-abc.png");

    storageSpies.readPrivateObject.mockRejectedValueOnce(new Error("missing"));
    expect(await carregarImagemCardSubstancia("/api/storage/objects/uploads/substances/42-missing.png")).toBeNull();
  });
});

describe("Rotas POST e DELETE /substances/:id/card-image", () => {
  it("exige autenticação e permissão de proprietário do catálogo", async () => {
    const png = makePng(64, 64);
    expect((await request(app).post("/substances/42/card-image").attach("file", png, "card.png")).status).toBe(401);
    expect((await request(app).post("/substances/42/card-image").set(nonOwner).attach("file", png, "card.png")).status).toBe(403);
    expect((await request(app).delete("/substances/42/card-image").set(nonOwner)).status).toBe(403);
  });

  it("envia, substitui e remove a imagem vinculada à substância limpando o objeto antigo", async () => {
    const first = await request(app)
      .post("/substances/42/card-image")
      .set(owner)
      .attach("file", makePng(64, 64), "card.png");

    expect(first.status).toBe(200);
    expect(first.body.cardImageUrl).toMatch(/^\/api\/storage\/objects\/uploads\/substances\/42-[a-f0-9-]+\.png$/);
    expect(storageSpies.saveUploadObject).toHaveBeenCalledTimes(1);
    expect(storageSpies.deletePrivateObject).not.toHaveBeenCalled();

    const firstRelative = extrairCaminhoRelativoImagemCard(first.body.cardImageUrl);

    const replaced = await request(app)
      .post("/substances/42/card-image")
      .set(owner)
      .attach("file", makeJpeg(64, 64, true), "card.jpg");

    expect(replaced.status).toBe(200);
    expect(replaced.body.cardImageUrl).toMatch(/^\/api\/storage\/objects\/uploads\/substances\/42-[a-f0-9-]+\.jpg$/);
    expect(replaced.body.cardImageUrl).not.toBe(first.body.cardImageUrl);
    expect(storageSpies.deletePrivateObject).toHaveBeenCalledWith(firstRelative);

    const secondRelative = extrairCaminhoRelativoImagemCard(replaced.body.cardImageUrl);

    const removed = await request(app)
      .delete("/substances/42/card-image")
      .set(owner);

    expect(removed.status).toBe(200);
    expect(removed.body.cardImageUrl).toBeNull();
    expect(storageSpies.deletePrivateObject).toHaveBeenCalledWith(secondRelative);
  });

  it("rejeita arquivo inválido (400) e substância inexistente (404) sem gravar no storage", async () => {
    const bad = await request(app)
      .post("/substances/42/card-image")
      .set(owner)
      .attach("file", Buffer.from("not an image"), "fake.png");
    expect(bad.status).toBe(400);
    expect(storageSpies.saveUploadObject).not.toHaveBeenCalled();

    state.row = null;
    const notFound = await request(app)
      .post("/substances/999/card-image")
      .set(owner)
      .attach("file", makePng(64, 64), "card.png");
    expect(notFound.status).toBe(404);
    expect(storageSpies.saveUploadObject).not.toHaveBeenCalled();
  });
});
