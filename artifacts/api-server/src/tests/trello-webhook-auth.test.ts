import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { validarAssinaturaWebhookTrello } from "../lib/trello-webhook-auth.js";
import express from "express";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  dbExecute: vi.fn().mockResolvedValue({ rows: [] }),
  anthropicCreate: vi.fn(),
  addComment: vi.fn(),
}));

vi.mock("@workspace/db", () => ({
  db: { execute: mocks.dbExecute },
}));
vi.mock("@workspace/integrations-anthropic-ai", () => ({
  anthropic: { messages: { create: mocks.anthropicCreate } },
}));
vi.mock("../lib/trello", () => ({
  createCard: vi.fn(),
  addComment: mocks.addComment,
  listLists: vi.fn(),
  getCard: vi.fn(),
}));
vi.mock("../routes/agentes-integracoes", () => ({ logIntegracao: vi.fn() }));
vi.mock("../lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import trelloRouter from "../routes/agentes-trello";

const CALLBACK_URL = "https://example.test/api/agentes-trello/webhook";
const SECRET = "segredo-sintetico-de-teste";
const BODY = {
  action: { type: "commentCard", data: { text: "comentário sintético" } },
};

function assinatura(body: unknown, callbackUrl = CALLBACK_URL, secret = SECRET): string {
  return createHmac("sha1", secret)
    .update(JSON.stringify(body) + callbackUrl, "utf8")
    .digest("base64");
}

const app = express();
app.use(express.json(), trelloRouter);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("assinatura de callback Trello", () => {
  it("aceita assinatura válida calculada com conteúdo e URL exatos", () => {
    expect(
      validarAssinaturaWebhookTrello(BODY, CALLBACK_URL, SECRET, assinatura(BODY)),
    ).toBe(true);
  });

  it("recusa ausência de segredo ou assinatura", () => {
    expect(validarAssinaturaWebhookTrello(BODY, CALLBACK_URL, "", assinatura(BODY))).toBe(false);
    expect(validarAssinaturaWebhookTrello(BODY, CALLBACK_URL, SECRET, "")).toBe(false);
  });

  it("recusa segredo, URL ou conteúdo alterado", () => {
    const validSignature = assinatura(BODY);
    expect(
      validarAssinaturaWebhookTrello(BODY, CALLBACK_URL, "outro-segredo", validSignature),
    ).toBe(false);
    expect(
      validarAssinaturaWebhookTrello(BODY, `${CALLBACK_URL}/alterada`, SECRET, validSignature),
    ).toBe(false);
    expect(
      validarAssinaturaWebhookTrello({ action: { type: "deleteCard" } }, CALLBACK_URL, SECRET, validSignature),
    ).toBe(false);
  });

  it("recusa assinatura malformada", () => {
    expect(validarAssinaturaWebhookTrello(BODY, CALLBACK_URL, SECRET, "não-é-base64")).toBe(false);
  });

  it("recusa callback sem segredo antes de consultar dados ou chamar serviços", async () => {
    vi.stubEnv("TRELLO_API_SECRET", "");
    vi.stubEnv("REPLIT_DOMAINS", "example.test");

    const response = await request(app)
      .post("/agentes-trello/webhook")
      .send(BODY);

    expect(response.status).toBe(503);
    expect(mocks.dbExecute).not.toHaveBeenCalled();
    expect(mocks.anthropicCreate).not.toHaveBeenCalled();
    expect(mocks.addComment).not.toHaveBeenCalled();
  });

  it("recusa callback adulterado antes de consultar dados ou chamar serviços", async () => {
    vi.stubEnv("TRELLO_API_SECRET", SECRET);
    vi.stubEnv("REPLIT_DOMAINS", "example.test");

    const response = await request(app)
      .post("/agentes-trello/webhook")
      .set("x-trello-webhook", "assinatura-inválida")
      .send(BODY);

    expect(response.status).toBe(401);
    expect(mocks.dbExecute).not.toHaveBeenCalled();
    expect(mocks.anthropicCreate).not.toHaveBeenCalled();
    expect(mocks.addComment).not.toHaveBeenCalled();
  });

  it("aceita assinatura sintética válida e mantém público o HEAD de cadastro", async () => {
    vi.stubEnv("TRELLO_API_SECRET", SECRET);
    vi.stubEnv("REPLIT_DOMAINS", "example.test");
    const body = { action: { type: "createCard" } };
    const signature = assinatura(body, CALLBACK_URL);

    const response = await request(app)
      .post("/agentes-trello/webhook")
      .set("x-trello-webhook", signature)
      .send(body);
    const head = await request(app).head("/agentes-trello/webhook");

    expect(response.status).toBe(200);
    expect(head.status).toBe(200);
    expect(mocks.dbExecute).not.toHaveBeenCalled();
    expect(mocks.anthropicCreate).not.toHaveBeenCalled();
    expect(mocks.addComment).not.toHaveBeenCalled();
  });
});
