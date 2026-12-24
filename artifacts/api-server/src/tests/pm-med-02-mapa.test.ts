/** PM-MED-02 — Mapa PAX: fonte canônica íntegra, exportação sincronizada e acesso restrito ao titular (API). */
import { describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { readFileSync } from "node:fs";
import { MAPA_PAX, validarMapa } from "../lib/pax-mapa/fonte";

vi.mock("../routes/collaborator.js", () => ({ requireCollaborator: (req: any, res: any, n: any) => {
  const p = req.headers["x-prof"]; if (!p) { res.status(401).json({ error: "sem sessão" }); return; } req.collaborator = { professionalId: Number(p) }; n(); } }));
vi.mock("../lib/clinical-access", () => ({ isPlatformOwner: async (id: number) => id === 1 }));

const app = express(); const montar = async () => { app.use("/api", (await import("../routes/pax-mapa")).default); };

describe("fonte canônica", () => {
  it("é íntegra: raiz única, sem ciclo, status com legenda, versão com histórico", () => { expect(validarMapa(MAPA_PAX)).toEqual([]); });
  it("detecta defeitos (ciclo, pai inexistente, id repetido)", () => {
    const m = structuredClone(MAPA_PAX); m.nos.push({ ...m.nos[1]!, pai: "nao-existe" }); expect(validarMapa(m).join()).toMatch(/id repetido/); expect(validarMapa(m).join()).toMatch(/pai inexistente/);
    const c = structuredClone(MAPA_PAX); c.nos.find((x) => x.id === "member")!.pai = "care"; expect(validarMapa(c).join()).toMatch(/ciclo|raiz/);
  });
  it("conteúdo exigido: valores do piloto, reserva, próxima prioridade e nada de dinheiro ativo", () => {
    const t = JSON.stringify(MAPA_PAX);
    for (const x of ["R$ 480,00", "R$ 50,00", "R$ 430,00", "R$ 90,00", "R$ 10,00", "Invest Academy", "Invest Connect", "Invest Capital", "Open Finance", "split", "PAX Odonto", "DentalWorks", "4 STL + 4 GLB", "Papila 11/21", "3 IAs"]) expect(t).toContain(x);
    for (const id of ["finance", "invest", "academy", "connect", "capital", "talents"]) expect(MAPA_PAX.nos.find((n) => n.id === id)!.status).toBe("planejado");
    expect(MAPA_PAX.legenda.map((l) => l.status)).toEqual(["existente", "em_teste", "planejado"]);
  });
  it("docs/arquitetura/pax-mapa.v1.json está sincronizado com a fonte", () => {
    const json = JSON.parse(readFileSync(new URL("../../../../docs/arquitetura/pax-mapa.v1.json", import.meta.url), "utf8"));
    expect(json).toEqual(JSON.parse(JSON.stringify(MAPA_PAX)));
  });
});

describe("acesso à API", () => {
  it("sem sessão 401; usuário comum 403 (sem vazar conteúdo); titular 200 com versão", async () => {
    await montar();
    expect((await request(app).get("/api/ceo/pax-mapa")).status).toBe(401);
    const comum = await request(app).get("/api/ceo/pax-mapa").set("x-prof", "7"); expect(comum.status).toBe(403); expect(JSON.stringify(comum.body)).not.toContain("PAX Member");
    const t = await request(app).get("/api/ceo/pax-mapa").set("x-prof", "1"); expect(t.status).toBe(200); expect(t.body.versao).toBe("1.0.0"); expect(t.headers["cache-control"]).toMatch(/no-store/);
  });
});
