/** Faixa de guarda do contorno: os valores extremos do estudo 10 (dentes 11 e 21) estão na borda da superfície; o interior bate com a receita. Dados reais (pula sem o estudo). */
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../lib/odonto/odonto-servico";
import { lerStlBinario } from "../lib/odonto/segmentacao-arcada";
import { triangulosDoStl } from "../lib/odonto/espessura-stl";
import { construirLente, separarDentes, validarReceita, type Dente } from "../lib/odonto-ia/lente-real";
import { GUARDA_CONTORNO_MM, medirEspessuraRealLenteV2 } from "../lib/odonto-ia/medicao-lente-reaberta";
import { achadosAnt } from "../lib/odonto-ia/estudo-real-e1";

const exec = (q: any) => db.execute(q) as any;
let est: any = null;
try { est = (await exec(sql`SELECT entradas, medidas FROM odonto_estudos_reais WHERE id = 10 AND empresa_id = 5 AND estado = 'consolidado'`)).rows[0] ?? null; } catch { est = null; }
afterAll(async () => { await pool.end(); });

describe.skipIf(!est)("medição com faixa de guarda do contorno (estudo 10, dados reais)", () => {
  it("determinístico: o interior da lente bate com a receita 0,3/0,5/0,6 e os extremos de toda a superfície ficam na borda", async () => {
    const stl = await lerArquivoExame(exec, armazenamentoPadrao(), 5, est.entradas.stl.exameId), reg = separarDentes(lerStlBinario(stl.bytes));
    for (const d of [11, 21] as Dente[]) {
      const v = validarReceita(est.medidas.receitas[String(d)]); if (!v.ok) throw new Error("receita");
      const L = construirLente(reg[d], v.receita, `estudo 10 dente ${d}`), t = triangulosDoStl(L.stl)!;
      const m = medirEspessuraRealLenteV2(L, t, reg[d], { tMin: 1e-4, tMax: 10 }, "completo");
      expect(m.correspondenciaValidada).toBe(true); expect(m.interior).toBeTruthy();
      const i = m.interior!; expect(i.guardaMm).toBe(GUARDA_CONTORNO_MM); expect(i.faces).toBeGreaterThan(1000);
      expect(i.global.minMm!).toBeGreaterThan(0.25); expect(i.global.p95Mm!).toBeLessThan(0.65); expect(i.global.medianaMm!).toBeGreaterThan(0.4); expect(i.global.medianaMm!).toBeLessThan(0.6);
      const fora = [...m.extremos!.menores, ...m.extremos!.maiores].filter((q) => q.mm < i.global.minMm! - 1e-9 || q.mm > i.global.maxMm! + 1e-9);
      if (d === 21) expect(fora.length).toBeGreaterThan(0); // o 21 tem valores 0,020 e 3,038 mm fora do interior
      expect(fora.every((q) => (q.distanciaContornoMm ?? 99) <= GUARDA_CONTORNO_MM)).toBe(true); // todo valor fora da faixa do interior nasce na faixa de guarda
    }
  }, 240000);
  it("semântico: o texto entregue à IA 2 traz o parecer e a obrigação de tratar cada achado, sem afirmar causa", () => {
    const t = achadosAnt({ parecer: "recomenda_nao_seguir", achados: [{ fdi: 21, severidade: "bloqueio", descricao: "extremos", evidencia: ["x"] }, { fdi: 11, severidade: "info", descricao: "ok", evidencia: [] }] });
    expect(t).toContain("recomenda_nao_seguir"); expect(t).toContain("OBRIGAÇÃO"); expect(t).toContain('"fdi":21'); expect(t).not.toContain('"fdi":11'); expect(achadosAnt(null)).toBe("");
  });
});
