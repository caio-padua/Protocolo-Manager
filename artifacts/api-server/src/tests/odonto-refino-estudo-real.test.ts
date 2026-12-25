/** Refino do estudo real: recusa antes de gastar se as entradas divergem; resumo da medição por raio entregue às IAs (dados reais do estudo 2, só leitura). Pula sem o estudo. */
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { executarEstudoReal, resumoMedicaoParaIa, usuarioVisao, INSTRUCOES } from "../lib/odonto-ia/estudo-real-e1";
import { medirLentesSalvas } from "../lib/odonto-ia/medicao-lentes-salvas";

const exec = (q: any) => db.execute(q) as any;
let tem = false;
try { tem = Number((await exec(sql`SELECT count(*)::int AS n FROM odonto_estudos_reais WHERE id = 2 AND empresa_id = 5 AND estado = 'consolidado'`)).rows[0].n) > 0; } catch { tem = false; }
afterAll(async () => { await pool.end(); });
const caixa = async () => (await exec(sql`SELECT pago_usd::float8 AS p, reservado_usd::float8 AS r, chamadas_reservadas AS c FROM odonto_ia_campanhas WHERE chave = 'px-real-1924-20261224'`)).rows[0];

describe.skipIf(!tem)("refino do estudo real (sem gastar)", () => {
  it("determinístico: entradas diferentes recusam com 409 e o livro-caixa não muda", async () => {
    const antes = await caixa();
    const arm = armazenamentoPadrao();
    await expect(executarEstudoReal({ exec, armazenamento: arm }, { empresaId: 5, clientId: 1924, fotosExameIds: [10, 11, 12, 14], vistaStlExameId: 14, stlExameId: 5, refinarDeEstudoId: 2, criadoPor: "teste" })).rejects.toBeTruthy();
    expect(await caixa()).toEqual(antes);
  });
  it("determinístico: outra clínica não refina estudo alheio", async () => {
    await expect(executarEstudoReal({ exec, armazenamento: armazenamentoPadrao() }, { empresaId: 15, clientId: 1924, fotosExameIds: [10, 11, 12, 13], vistaStlExameId: 14, stlExameId: 5, refinarDeEstudoId: 2, criadoPor: "teste" })).rejects.toBeTruthy();
  });
  it("determinístico: o prompt atual da IA 1 é idêntico ao da tentativa 1 do estudo 2 (reaproveitamento válido)", async () => {
    const ch = (await exec(sql`SELECT chamadas FROM odonto_estudos_reais WHERE id = 2`)).rows[0].chamadas as Array<{ papel: string; tentativa: number; promptSha256: string }>;
    const h = createHash("sha256").update(INSTRUCOES.visao + usuarioVisao()).digest("hex");
    expect(ch.find((c) => c.papel === "visao" && c.tentativa === 1)!.promptSha256).toBe(h);
  });
  it("determinístico: resumo da medição traz esperado por terço, cobertura e nenhum mínimo contínuo", async () => {
    const m = await medirLentesSalvas(exec, armazenamentoPadrao(), 5, 2);
    expect(m.stlOriginal.confere).toBe(true);
    const r = resumoMedicaoParaIa(m.lentes.map((l) => ({ fdi: l.fdi, medicao: l.medicao })));
    expect(r).toHaveLength(2);
    for (const d of r as any[]) {
      expect(d.correspondenciaValidada).toBe(true);
      for (const reg of ["cervical", "meio", "incisal"]) { const q = d.regioes[reg]; expect(q.esperadoNoMeioDoTercoMm).toBeGreaterThan(0); expect(q.coberturaAmostralPct).toBeGreaterThan(50); expect(q.minAmostralMm).not.toBeNull(); expect(Object.keys(q)).not.toContain("minimoContinuo"); }
      expect(d.regioes.cervical.esperadoNoMeioDoTercoMm).toBeLessThan(d.regioes.incisal.esperadoNoMeioDoTercoMm + 1);
    }
  }, 60_000);
});

import { somaCusto, somaReservadoNaoLiquidado, type ReciboChamada } from "../lib/odonto-ia/estudo-real-e1";
describe("custo pago x reservado (determinístico)", () => {
  const r = (custoUsd: number, custoEstado?: "liquidado" | "estimativa_reserva_mantida") => ({ custoUsd, custoEstado } as unknown as ReciboChamada);
  it("estimativa com reserva mantida não entra no custo pago; legado sem estado entra", () => {
    const l = [r(0.05, "liquidado"), r(0.1744, "estimativa_reserva_mantida"), r(0.02)];
    expect(somaCusto(l)).toBeCloseTo(0.07, 6); expect(somaReservadoNaoLiquidado(l)).toBeCloseTo(0.1744, 6);
  });
});
