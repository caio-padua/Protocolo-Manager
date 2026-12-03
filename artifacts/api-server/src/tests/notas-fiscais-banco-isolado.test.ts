/** Notas fiscais: grava, atualiza sem duplicar e isola por cliente, em PostgreSQL descartável (sem Asaas). */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
let n: typeof import("../lib/notas-fiscais");
let pool: any;
beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  n = await import("../lib/notas-fiscais");
  await n.criarTabelaNotasFiscais(pool);
  await n.criarTabelaNotasFiscais(pool); // idempotente
}, 60_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

const base = { clientId: 1, empresaId: 5, paymentId: null, asaasInvoiceId: "inv_1", status: "SCHEDULED", valor: 5, dataEmissao: "2026-12-03", descricao: "Teste", numero: null, pdfUrl: null, xmlUrl: null };

describe("notas fiscais", () => {
  it("grava em centavos inteiros e atualiza a situação sem duplicar", async () => {
    await n.gravarNotaFiscal(pool, base);
    await n.gravarNotaFiscal(pool, { ...base, status: "AUTHORIZED", numero: "123", pdfUrl: "https://x/p.pdf" });
    const l = await n.notasDoCliente(pool, 1);
    expect(l).toHaveLength(1);
    expect(l[0].valor_centavos).toBe(500);
    expect(l[0].status).toBe("AUTHORIZED");
    expect(l[0].pdf_url).toBe("https://x/p.pdf");
  });
  it("não mostra a nota de um cliente para outro", async () => {
    await n.gravarNotaFiscal(pool, { ...base, clientId: 2, asaasInvoiceId: "inv_2" });
    expect((await n.notasDoCliente(pool, 1)).map((x: any) => x.asaas_invoice_id)).toEqual(["inv_1"]);
  });
  it("recusa nota sem código do Asaas", async () => {
    await expect(n.gravarNotaFiscal(pool, { ...base, asaasInvoiceId: "" })).rejects.toThrow();
  });
});
