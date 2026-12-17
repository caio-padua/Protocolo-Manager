/**
 * Ligação PAXCARE -> Manager: POST /api/area-paciente/pedidos-medicos.
 * Dados 100% sintéticos; banco e Asaas simulados. Cobre envio de "receita" e "pedido_exames"
 * e o isolamento por clínica (tenant): a clínica vem SEMPRE do cadastro do cliente do token.
 */
import { vi, describe, it, expect, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const exec = vi.fn();
const selectClient = vi.fn();

vi.mock("@workspace/db", () => {
  const tx = { execute: (q: unknown) => exec(q) };
  return {
    db: {
      execute: (q: unknown) => exec(q),
      transaction: async (cb: (t: typeof tx) => unknown) => cb(tx),
      select: () => ({ from: () => ({ where: () => ({ limit: () => selectClient() }) }) }),
    },
    clientsTable: { __n: "clients", id: "id" },
  };
});
vi.mock("drizzle-orm", async (orig) => ({ ...(await orig<typeof import("drizzle-orm")>()), eq: vi.fn() }));
vi.mock("../lib/portal-token", () => ({
  verifyPortalToken: (t: string) => ({ "tok-10": 10, "tok-20": 20, "tok-prev-10": 10 } as Record<string, number>)[t] ?? null,
  verifyPatientToken: (t: string) => ({ "tok-10": 10, "tok-20": 20 } as Record<string, number>)[t] ?? null,
}));
vi.mock("../lib/asaas", () => ({
  asaasCreateCustomer: vi.fn(), asaasCreateCharge: vi.fn(), asaasGetCharge: vi.fn(), asaasGetPixQrCode: vi.fn(),
}));
vi.mock("../lib/member-beneficios", () => ({ beneficioAtivo: vi.fn(async () => null) }));
vi.mock("../lib/solicitacao-aviso", () => ({ avisarPedidoRecebido: vi.fn() }));
vi.mock("../lib/secure-settings", () => ({ getSetting: vi.fn(async () => null) }));
vi.mock("../lib/pedido-medico", () => ({
  PEDIDO_LABEL: { receita: "Receita médica", pedido_exames: "Pedido de exames" },
  isPedidoKind: (v: unknown) => v === "receita" || v === "pedido_exames",
  resolvePedidoAmount: vi.fn(async () => 80),
  markPedidoPaid: vi.fn(),
  resolveAssignee: vi.fn(async () => ({ professionalId: 7, reason: "habitual" })),
}));

import router from "../routes/area-paciente-pedidos";

function app() {
  const a = express();
  a.use(express.json());
  a.use((req, _res, next) => { (req as any).log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }; next(); });
  a.use("/api", router);
  return a;
}
// Separa texto e parâmetros de uma consulta drizzle sql``.
function partes(q: any): { texto: string; params: unknown[] } {
  let texto = ""; const params: unknown[] = [];
  for (const c of q.queryChunks ?? []) {
    if (c && Array.isArray(c.value) && typeof c.value[0] === "string") texto += c.value.join("");
    else params.push(c);
  }
  return { texto, params };
}
const clienteA = { id: 10, empresaId: 5, locationId: 8 };   // clínica A
const clienteB = { id: 20, empresaId: 6, locationId: 9 };   // clínica B
const linha = (o: Record<string, unknown>) => ({
  id: 1, client_id: 10, kind: "receita", details: "x", status: "aguardando_pagamento", amount: "80.00",
  asaas_charge_id: null, asaas_invoice_url: null, created_at: "2026-12-17", paid_at: null, decision_note: null, ...o,
});
function prepararCriacao(cliente: typeof clienteA, kind: string) {
  selectClient.mockResolvedValue([cliente]);
  exec.mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [{ n: 0 }] })
    .mockResolvedValueOnce({ rows: [linha({ client_id: cliente.id, kind })] });
}
const insercao = () => exec.mock.calls.map((c) => partes(c[0])).find((p) => /INSERT INTO client_medical_requests/.test(p.texto));

beforeEach(() => { exec.mockReset(); selectClient.mockReset(); });

describe("PAXCARE -> Manager: pedido médico", () => {
  it("D1 receita: 201 e a clínica gravada é a do cadastro do cliente A (5/8)", async () => {
    prepararCriacao(clienteA, "receita");
    const r = await request(app()).post("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-10").send({ kind: "receita", details: "renovar minha receita" });
    expect(r.status).toBe(201);
    expect(r.body.kind).toBe("receita");
    const ins = insercao()!;
    expect(ins.params.slice(0, 4)).toEqual([10, 5, 8, "receita"]);
  });

  it("D2 pedido_exames: 201 e tipo gravado corretamente", async () => {
    prepararCriacao(clienteA, "pedido_exames");
    const r = await request(app()).post("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-10").send({ kind: "pedido_exames", details: "check-up completo" });
    expect(r.status).toBe(201);
    expect(r.body.kind).toBe("pedido_exames");
    expect(insercao()!.params[3]).toBe("pedido_exames");
  });

  it("D3 tenant: cliente da clínica B grava na clínica B (6/9), nunca na A", async () => {
    prepararCriacao(clienteB, "receita");
    const r = await request(app()).post("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-20").send({ kind: "receita", details: "renovar minha receita" });
    expect(r.status).toBe(201);
    expect(insercao()!.params.slice(0, 3)).toEqual([20, 6, 9]);
  });

  it("D4 tenant: empresaId/tenant_id/clientId no corpo são recusados (400) e nada é gravado", async () => {
    for (const extra of [{ empresaId: 6 }, { tenant_id: 6 }, { clientId: 20 }]) {
      exec.mockReset(); selectClient.mockReset();
      const r = await request(app()).post("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-10").send({ kind: "receita", details: "renovar minha receita", ...extra });
      expect(r.status).toBe(400);
      expect(exec).not.toHaveBeenCalled();
    }
  });

  it("D5 tenant: cabeçalho x-empresa-id é ignorado; vale a clínica do cadastro", async () => {
    prepararCriacao(clienteA, "receita");
    const r = await request(app()).post("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-10").set("x-empresa-id", "6").send({ kind: "receita", details: "renovar minha receita" });
    expect(r.status).toBe(201);
    expect(insercao()!.params[1]).toBe(5);
  });

  it("D6 tenant: cliente B não lê pedido do cliente A (consulta filtrada por client_id=20; vazio -> 404)", async () => {
    exec.mockResolvedValueOnce({ rows: [] });
    const r = await request(app()).get("/api/area-paciente/pedidos-medicos/1").set("Authorization", "Bearer tok-20");
    expect(r.status).toBe(404);
    const p = partes(exec.mock.calls[0][0]);
    expect(p.texto).toMatch(/client_id = /);
    expect(p.params).toEqual([1, 20]);
  });

  it("D7 tenant: listagem do cliente B filtra por client_id=20", async () => {
    exec.mockResolvedValueOnce({ rows: [] });
    const r = await request(app()).get("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-20");
    expect(r.status).toBe(200);
    expect(r.body).toEqual([]);
    expect(partes(exec.mock.calls[0][0]).params).toEqual([20]);
  });

  it("D8 prévia do administrador NÃO cria pedido (401, nada gravado); sem token também 401", async () => {
    let r = await request(app()).post("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-prev-10").send({ kind: "receita", details: "renovar minha receita" });
    expect(r.status).toBe(401);
    r = await request(app()).post("/api/area-paciente/pedidos-medicos").send({ kind: "receita", details: "renovar minha receita" });
    expect(r.status).toBe(401);
    expect(exec).not.toHaveBeenCalled();
  });

  it("D9 tipo inválido: 400 e nada gravado", async () => {
    const r = await request(app()).post("/api/area-paciente/pedidos-medicos").set("Authorization", "Bearer tok-10").send({ kind: "atestado", details: "renovar minha receita" });
    expect(r.status).toBe(400);
    expect(exec).not.toHaveBeenCalled();
  });
});
