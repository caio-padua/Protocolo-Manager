/** Rotas de estudos reais: isolamento entre clínicas contra o banco de desenvolvimento (somente leitura). Sessão sintética injetada no lugar do tenantContext. */
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import express from "express";
import type { Server } from "node:http";
import router from "../routes/odonto-estudos-reais";

let srv: Server, base = "";
const app = express();
app.use((req, _res, next) => { const e = Number(req.header("x-empresa-teste")); (req as any).tenantContext = e ? { authenticated: true, empresaId: e } : { authenticated: false }; next(); });
app.use(router);
beforeAll(async () => { await new Promise<void>((r) => { srv = app.listen(0, () => r()); }); base = `http://127.0.0.1:${(srv.address() as any).port}`; });
afterAll(() => { srv.close(); });
const get = async (p: string, emp?: number) => { const r = await fetch(base + p, { headers: emp ? { "x-empresa-teste": String(emp) } : {} }); return { status: r.status, body: await r.json() as any }; };

describe("determinístico: isolamento das rotas de estudos reais", () => {
  it("sem sessão: 401", async () => { expect((await get("/odonto/clientes/1924/estudos-reais")).status).toBe(401); });
  it("clínica dona (5) vê o estudo 2 consolidado, com data e arquivos", async () => {
    const r = await get("/odonto/clientes/1924/estudos-reais", 5); expect(r.status).toBe(200);
    const e = r.body.estudos.find((x: any) => x.numero === 2); expect(e.estado).toBe("consolidado"); expect(e.data_estudo).toMatch(/^\d{4}-\d{2}-\d{2}$/); expect(Object.keys(e.arquivos)).toContain("relatorioPdf"); expect(e.ia3.parecer).toBeTruthy();
  });
  it("Odontologia Esteves (15) vê, pois o cliente liberou odontologia/exame e o vínculo está ativo", async () => { const r = await get("/odonto/clientes/1924/estudos-reais", 15); expect(r.body.estudos.length).toBeGreaterThan(0); });
  it("clínica sem vínculo não vê nada e recebe 404 no detalhe", async () => {
    const r = await get("/odonto/clientes/1924/estudos-reais", 2); expect(r.body.estudos).toEqual([]);
    const id = (await get("/odonto/clientes/1924/estudos-reais", 5)).body.estudos[0].id; expect((await get(`/odonto/estudos-reais/${id}`, 2)).status).toBe(404); expect((await get(`/odonto/estudos-reais/${id}`, 5)).status).toBe(200);
  });
  it("identificador inválido: 400", async () => { expect((await get("/odonto/estudos-reais/abc", 5)).status).toBe(400); });
});
