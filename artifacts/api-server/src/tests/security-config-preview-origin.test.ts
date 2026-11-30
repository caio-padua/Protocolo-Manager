import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

afterEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
});

async function appWithCors(environment: "development" | "production") {
  vi.stubEnv("NODE_ENV", environment);
  vi.stubEnv("ALLOWED_ORIGINS", "https://paxmed.com.br");
  vi.stubEnv("REPLIT_DOMAINS", "");
  vi.resetModules();

  const { corsMiddleware } = await import("../middleware/securityConfig");
  return express()
    .use(corsMiddleware)
    .get("/api/collaborator/bootstrap-status", (_req, res) => {
      res.json({ needsBootstrap: false, staff: [] });
    });
}

describe("origem da prévia do Replit no CORS", () => {
  it("aceita somente a origem local exata em desenvolvimento", async () => {
    const app = await appWithCors("development");

    const preview = await request(app)
      .get("/api/collaborator/bootstrap-status")
      .set("Origin", "http://127.0.0.1");
    expect(preview.status).toBe(200);
    expect(preview.headers["access-control-allow-origin"]).toBe("http://127.0.0.1");

    const untrusted = await request(app)
      .get("/api/collaborator/bootstrap-status")
      .set("Origin", "http://127.0.0.1.attacker.invalid");
    expect(untrusted.status).toBe(500);
    expect(untrusted.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("não permite a origem local em produção e preserva o domínio oficial", async () => {
    const app = await appWithCors("production");

    const loopback = await request(app)
      .get("/api/collaborator/bootstrap-status")
      .set("Origin", "http://127.0.0.1");
    expect(loopback.status).toBe(500);
    expect(loopback.headers["access-control-allow-origin"]).toBeUndefined();

    const official = await request(app)
      .get("/api/collaborator/bootstrap-status")
      .set("Origin", "https://paxmed.com.br");
    expect(official.status).toBe(200);
    expect(official.headers["access-control-allow-origin"]).toBe("https://paxmed.com.br");
  });
});
