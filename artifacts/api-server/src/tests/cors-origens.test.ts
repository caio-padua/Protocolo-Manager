import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { corsMiddleware, recusarOrigemNaoPermitida, allowedOrigins } from "../middleware/securityConfig";

let server: Server; let base = "";
const PREVIA_PAXMKT = "https://id-preview--dd5c69b0-eb7e-410a-bc05-525f1847a2a4.lovable.app";
beforeAll(async () => {
  const app = express(); app.use(recusarOrigemNaoPermitida); app.use(corsMiddleware);
  app.get("/api/x", (_q, r) => { r.json({ ok: true }); });
  await new Promise<void>((ok) => { server = app.listen(0, () => ok()); });
  base = `http://127.0.0.1:${(server.address() as any).port}/api/x`;
});
afterAll(() => { server.close(); });
const pre = (origin: string) => fetch(base, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization,x-empresa-id" } });

describe("CORS: só origens verificadas, recusa clara", () => {
  it("prévia do Lovable PAXMKT: preflight liberado com Authorization e x-empresa-id", async () => {
    const r = await pre(PREVIA_PAXMKT);
    expect(r.status).toBeLessThan(300);
    expect(r.headers.get("access-control-allow-origin")).toBe(PREVIA_PAXMKT);
    expect(r.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("x-empresa-id");
  });
  it.each(["https://qualquer.lovable.app", "https://id-preview--outro.lovable.app", "https://evil.example", "https://paxmkt.lovable.app"])("origem não listada %s: 403 claro, sem cabeçalho CORS", async (o) => {
    for (const r of [await pre(o), await fetch(base, { headers: { Origin: o } })]) {
      expect(r.status).toBe(403);
      expect(r.headers.get("access-control-allow-origin")).toBeNull();
      expect(await r.json()).toEqual({ error: "Origem não permitida." });
    }
  });
  it("sem Origin (servidor a servidor): segue para a rota", async () => {
    expect((await fetch(base)).status).toBe(200);
  });
  it("lista nunca tem curinga", () => {
    expect(allowedOrigins.some((o) => o.includes("*"))).toBe(false);
  });
});
