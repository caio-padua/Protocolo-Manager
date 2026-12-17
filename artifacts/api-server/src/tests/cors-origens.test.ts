import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { corsMiddleware, recusarOrigemNaoPermitida, allowedOrigins } from "../middleware/securityConfig";

let server: Server; let base = "";
beforeAll(async () => {
  const app = express(); app.use(recusarOrigemNaoPermitida); app.use(corsMiddleware);
  app.get("/api/x", (_q, r) => { r.json({ ok: true }); });
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as any).port}/api/x`;
});
afterAll(() => { server.close(); });
const pre = (origin: string) => fetch(base, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,x-empresa-id,content-type" } });

describe("CORS: ecossistema do CEO aceito, terceiros bloqueados", () => {
  it.each([
    ["https://paxcare.com.br", true],
    ["https://paxmed.lovable.app", true],
    ["https://dea1937b-ef36-4d07-a9ed-bba601c30494.lovableproject.com", false],
    ["https://id-preview--qualquer.lovable.app", false],
    ["https://www.paxmed.com.br", false],
  ])("origem %s: preflight liberado", async (o, comCredenciais) => {
    const r = await pre(o);
    expect(r.status).toBeLessThan(300);
    expect(r.headers.get("access-control-allow-origin")).toBe(o);
    expect(r.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("authorization");
    // Origens por padrão nunca recebem credenciais (cookies); só as da lista exata.
    if (o === "https://paxcare.com.br") expect(r.headers.get("access-control-allow-credentials")).toBe(comCredenciais ? "true" : null);
    if (o.endsWith("lovableproject.com")) expect(r.headers.get("access-control-allow-credentials")).toBeNull();
  });
  it.each([
    "https://evil.example", "https://lovable.app.evil.example", "https://evillovable.app", "https://lovableproject.com.evil.io",
    "http://x.lovable.app", "https://paxcare.com.br.evil.com", "https://notpaxcare.com.br", "https://x.lovable.app:8443",
  ])("origem de terceiro %s: 403 claro, sem cabeçalho CORS", async (o) => {
    for (const r of [await pre(o), await fetch(base, { headers: { Origin: o } })]) {
      expect(r.status).toBe(403);
      expect(r.headers.get("access-control-allow-origin")).toBeNull();
      expect(await r.json()).toEqual({ error: "Origem não permitida." });
    }
  });
  it("sem Origin (servidor a servidor): segue para a rota", async () => {
    expect((await fetch(base)).status).toBe(200);
  });
  it("a lista exata continua sem curinga", () => {
    expect(allowedOrigins.some((o) => o.includes("*"))).toBe(false);
  });
});
