/**
 * Proteção contra troca indevida da foto oficial.
 *
 * Contexto histórico: a rota legada /api/settings/doctor-photo foi removida em
 * 18/11/2026 após a decisão do CEO de usar a foto do profissional na capa e a
 * foto oficial do CEO em /api/ceo/identidade/foto. Este teste garante que:
 * 1. A rota legada /api/settings/doctor-photo permanece desativada (404) e não
 *    altera o arquivo preservado assets/dr-caio-photo.jpg.
 * 2. A rota ativa da foto oficial do CEO (/api/ceo/identidade/foto) exige
 *    sessão (401) e perfil platform_owner (403), rejeita arquivo vazio, MIME/conteúdo
 *    inválido e arquivo acima do limite (400), preserva o hash da foto anterior
 *    em qualquer falha (inclusive 503 de armazenamento) e entrega a nova foto no GET
 *    após um upload válido (200).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import jpeg from "jpeg-js";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const INITIAL_PHOTO_ID = "11111111-1111-4111-8111-111111111111";

type SessionSpec = {
  professionalId: number;
  role: string;
  isPlatformOwner: boolean;
  perfilPlataforma: "platform_owner" | "admin" | "medico" | "enfermeira" | "recepcionista";
  empresaId: number;
};

const state = vi.hoisted(() => ({
  session: null as SessionSpec | null,
  fotoPath: "11111111-1111-4111-8111-111111111111" as string | null,
  medicoAtivo: false,
  medicoProfessionalId: 6 as number | null,
  storageObjects: new Map<string, Buffer>(),
  failNextSave: false,
  auditEvents: [] as Array<{ campo: string; antes: string | null; depois: string | null; por: number }>,
}));

vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!state.session) {
      res.status(401).json({ error: "Acesso restrito: faça login de colaborador" });
      return;
    }
    req.collaborator = {
      professionalId: state.session.professionalId,
      role: state.session.role,
      credentialVersion: 0,
    };
    req.tenantContext = {
      authenticated: true,
      empresaId: state.session.empresaId,
      isPlatformOwner: state.session.isPlatformOwner,
      perfilPlataforma: state.session.perfilPlataforma,
      professionalId: state.session.professionalId,
    };
    next();
  },
}));

const storageSpies = vi.hoisted(() => ({
  savePrivateObject: vi.fn(async (key: string, bytes: Buffer) => {
    if (state.failNextSave) {
      state.failNextSave = false;
      throw new Error("storage offline");
    }
    state.storageObjects.set(key, Buffer.from(bytes));
  }),
  readPrivateObject: vi.fn(async (key: string) => {
    const found = state.storageObjects.get(key);
    if (!found) throw new Error("not found");
    return Buffer.from(found);
  }),
}));

vi.mock("../lib/objectStorage", () => ({
  ObjectStorageService: class {
    savePrivateObject = storageSpies.savePrivateObject;
    readPrivateObject = storageSpies.readPrivateObject;
  },
}));

vi.mock("@workspace/db", () => ({
  professionalsTable: { id: "id" },
  empresasTable: { id: "id" },
  pool: {},
  db: {
    execute: vi.fn(async (query: { queryChunks?: unknown[] }) => {
      const chunks = query?.queryChunks ?? [];
      const text = chunks
        .map((c) => (typeof c === "object" && c !== null && "value" in c ? String((c as { value: unknown }).value) : ""))
        .join(" ");
      const params = chunks.filter((c) => !(typeof c === "object" && c !== null && "value" in c));

      if (text.includes("SELECT foto_path")) {
        return {
          rows: [
            {
              foto_path: state.fotoPath,
              medico_ativo: state.medicoAtivo,
              medico_professional_id: state.medicoProfessionalId,
            },
          ],
        };
      }
      if (text.includes("UPDATE ceo_identidade SET foto_path")) {
        state.fotoPath = String(params[0]);
        return { rows: [] };
      }
      if (text.includes("INSERT INTO ceo_identidade_auditoria")) {
        state.auditEvents.push({
          campo: String(params[0]),
          antes: params[1] == null ? null : String(params[1]),
          depois: params[2] == null ? null : String(params[2]),
          por: Number(params[3]),
        });
        return { rows: [] };
      }
      return { rows: [] };
    }),
  },
}));

import settingsRouter from "../routes/settings";
import ceoIdentidadeRouter from "../routes/ceo-identidade";

function sha256(bytes: Buffer): string {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function makeCleanJpeg(width: number, height: number, rgb: [number, number, number]): Buffer {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
    data[i + 3] = 255;
  }
  return Buffer.from(jpeg.encode({ data, width, height }, 85).data);
}

const CEO_SESSION: SessionSpec = {
  professionalId: 1,
  role: "admin",
  isPlatformOwner: true,
  perfilPlataforma: "platform_owner",
  empresaId: 5,
};

const OTHER_DOCTOR_SESSION: SessionSpec = {
  professionalId: 42,
  role: "medico",
  isPlatformOwner: false,
  perfilPlataforma: "medico",
  empresaId: 5,
};

const STAFF_SESSION: SessionSpec = {
  professionalId: 77,
  role: "recepcao",
  isPlatformOwner: false,
  perfilPlataforma: "recepcionista",
  empresaId: 5,
};

const INITIAL_PHOTO_BYTES = makeCleanJpeg(16, 16, [25, 45, 90]);
const NEW_PHOTO_BYTES = makeCleanJpeg(24, 24, [180, 140, 40]);

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use("/api", settingsRouter);
  app.use("/api", ceoIdentidadeRouter);
  return app;
}

describe("Proteção da foto oficial contra troca indevida", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.session = null;
    state.fotoPath = INITIAL_PHOTO_ID;
    state.medicoAtivo = false;
    state.medicoProfessionalId = 6;
    state.failNextSave = false;
    state.auditEvents = [];
    state.storageObjects.clear();
    state.storageObjects.set(`ceo-identidade/${INITIAL_PHOTO_ID}`, Buffer.from(INITIAL_PHOTO_BYTES));
  });

  it("rota legada /api/settings/doctor-photo permanece removida (404) e não altera o arquivo preservado em disco", async () => {
    const assetPath = path.resolve(import.meta.dirname, "../../assets/dr-caio-photo.jpg");
    const hashBefore = sha256(fs.readFileSync(assetPath));
    const app = buildApp();

    state.session = CEO_SESSION;
    const getRes = await request(app).get("/api/settings/doctor-photo");
    expect(getRes.status).toBe(404);

    const postRes = await request(app)
      .post("/api/settings/doctor-photo")
      .attach("file", NEW_PHOTO_BYTES, { filename: "nova.jpg", contentType: "image/jpeg" });
    expect(postRes.status).toBe(404);

    const hashAfter = sha256(fs.readFileSync(assetPath));
    expect(hashAfter).toBe(hashBefore);
  });

  it("retorna 401 sem sessão em PUT e GET /api/ceo/identidade/foto-ceo e preserva a foto anterior", async () => {
    const app = buildApp();
    const initialHash = sha256(state.storageObjects.get(`ceo-identidade/${INITIAL_PHOTO_ID}`)!);

    const putRes = await request(app)
      .put("/api/ceo/identidade/foto")
      .attach("file", NEW_PHOTO_BYTES, { filename: "nova.jpg", contentType: "image/jpeg" });
    expect(putRes.status).toBe(401);

    const getRes = await request(app).get("/api/ceo/identidade/foto-ceo");
    expect(getRes.status).toBe(401);

    expect(storageSpies.savePrivateObject).not.toHaveBeenCalled();
    expect(state.fotoPath).toBe(INITIAL_PHOTO_ID);
    expect(sha256(state.storageObjects.get(`ceo-identidade/${INITIAL_PHOTO_ID}`)!)).toBe(initialHash);
  });

  it.each([
    { label: "outro médico", session: OTHER_DOCTOR_SESSION },
    { label: "colaborador de recepção", session: STAFF_SESSION },
  ])("retorna 403 para $label que não é o CEO e preserva a foto anterior", async ({ session }) => {
    const app = buildApp();
    const initialHash = sha256(state.storageObjects.get(`ceo-identidade/${INITIAL_PHOTO_ID}`)!);
    state.session = session;

    const putRes = await request(app)
      .put("/api/ceo/identidade/foto")
      .attach("file", NEW_PHOTO_BYTES, { filename: "nova.jpg", contentType: "image/jpeg" });
    expect(putRes.status).toBe(403);

    expect(storageSpies.savePrivateObject).not.toHaveBeenCalled();
    expect(state.fotoPath).toBe(INITIAL_PHOTO_ID);
    expect(sha256(state.storageObjects.get(`ceo-identidade/${INITIAL_PHOTO_ID}`)!)).toBe(initialHash);
  });

  it("retorna 400 para arquivo vazio, conteúdo não-imagem e arquivo acima de 2 MB sem alterar o hash da foto anterior", async () => {
    const app = buildApp();
    const initialHash = sha256(state.storageObjects.get(`ceo-identidade/${INITIAL_PHOTO_ID}`)!);
    state.session = CEO_SESSION;

    const emptyRes = await request(app)
      .put("/api/ceo/identidade/foto")
      .attach("file", Buffer.alloc(0), { filename: "vazio.jpg", contentType: "image/jpeg" });
    expect(emptyRes.status).toBe(400);

    const wrongMimeRes = await request(app)
      .put("/api/ceo/identidade/foto")
      .attach("file", Buffer.from("<html>nao e imagem</html>", "utf8"), {
        filename: "falso.jpg",
        contentType: "text/html",
      });
    expect(wrongMimeRes.status).toBe(400);

    const oversizedRes = await request(app)
      .put("/api/ceo/identidade/foto")
      .attach("file", Buffer.alloc(2 * 1024 * 1024 + 128, 0xff), {
        filename: "gigante.jpg",
        contentType: "image/jpeg",
      });
    expect(oversizedRes.status).toBe(400);

    expect(storageSpies.savePrivateObject).not.toHaveBeenCalled();
    expect(state.fotoPath).toBe(INITIAL_PHOTO_ID);

    const getRes = await request(app).get("/api/ceo/identidade/foto-ceo");
    expect(getRes.status).toBe(200);
    expect(sha256(Buffer.from(getRes.body))).toBe(initialHash);
  });

  it("preserva a foto anterior quando o armazenamento falha (503)", async () => {
    const app = buildApp();
    const initialHash = sha256(state.storageObjects.get(`ceo-identidade/${INITIAL_PHOTO_ID}`)!);
    state.session = CEO_SESSION;
    state.failNextSave = true;

    const putRes = await request(app)
      .put("/api/ceo/identidade/foto")
      .attach("file", NEW_PHOTO_BYTES, { filename: "nova.jpg", contentType: "image/jpeg" });
    expect(putRes.status).toBe(503);
    expect(state.fotoPath).toBe(INITIAL_PHOTO_ID);

    const getRes = await request(app).get("/api/ceo/identidade/foto-ceo");
    expect(getRes.status).toBe(200);
    expect(sha256(Buffer.from(getRes.body))).toBe(initialHash);
  });

  it("upload válido pelo CEO retorna 200 e GET devolve a nova foto", async () => {
    const app = buildApp();
    const initialHash = sha256(INITIAL_PHOTO_BYTES);
    const expectedNewHash = sha256(NEW_PHOTO_BYTES);
    expect(expectedNewHash).not.toBe(initialHash);

    state.session = CEO_SESSION;
    const putRes = await request(app)
      .put("/api/ceo/identidade/foto")
      .attach("file", NEW_PHOTO_BYTES, { filename: "oficial.jpg", contentType: "image/jpeg" });
    expect(putRes.status).toBe(200);
    expect(putRes.body).toEqual({ ok: true });
    expect(state.fotoPath).not.toBe(INITIAL_PHOTO_ID);
    expect(state.auditEvents).toHaveLength(1);
    expect(state.auditEvents[0]).toMatchObject({
      campo: "foto",
      antes: INITIAL_PHOTO_ID,
      depois: state.fotoPath,
      por: CEO_SESSION.professionalId,
    });

    const getRes = await request(app).get("/api/ceo/identidade/foto-ceo");
    expect(getRes.status).toBe(200);
    expect(getRes.headers["content-type"]).toMatch(/image\/jpeg/);
    expect(sha256(Buffer.from(getRes.body))).toBe(expectedNewHash);
  });
});
