/**
 * Revisão derivada do estudo real 2 (ficha 1924). Só LEITURA no banco de desenvolvimento: a revisão já foi gerada uma vez por script; aqui se prova
 * repetição sem efeito (nada novo gravado), recusa de outra clínica, custo de IA zero, estudo original intacto e vínculo honesto da IA 3.
 * Pula sozinho se o ambiente não tiver o estudo (banco descartável).
 */
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { derivarRevisaoEstudoReal } from "../lib/odonto-ia/estudo-real-revisao";
import { lerGlb } from "../lib/odonto/glb-leitura";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";

const exec = (q: any) => db.execute(q) as any;
let tem = false;
try { tem = Number((await exec(sql`SELECT count(*)::int AS n FROM odonto_estudos_reais_revisoes WHERE estudo_id = 2 AND empresa_id = 5`)).rows[0].n) > 0; } catch { tem = false; }
afterAll(async () => { await pool.end(); });
const arm = { gravar: async () => { throw new Error("gravação proibida neste teste"); }, ler: async () => { throw new Error("leitura proibida neste teste"); } };

describe.skipIf(!tem)("revisão derivada sem IA paga", () => {
  it("determinístico: repetir não grava nada e devolve a mesma revisão", async () => {
    const antes = (await exec(sql`SELECT (SELECT count(*)::int FROM odonto_exames WHERE client_id = 1924) AS ex, (SELECT count(*)::int FROM odonto_resultados_3d) AS glb, (SELECT count(*)::int FROM paxcare_cofre_itens WHERE client_id = 1924) AS cofre`)).rows[0];
    const r = await derivarRevisaoEstudoReal({ exec, armazenamento: arm }, { empresaId: 5, estudoId: 2, criadoPor: "teste" });
    expect(r.repetido).toBe(true); expect(r.revisao).toBe(2);
    const depois = (await exec(sql`SELECT (SELECT count(*)::int FROM odonto_exames WHERE client_id = 1924) AS ex, (SELECT count(*)::int FROM odonto_resultados_3d) AS glb, (SELECT count(*)::int FROM paxcare_cofre_itens WHERE client_id = 1924) AS cofre`)).rows[0];
    expect(depois).toEqual(antes);
  });
  it("tenant: outra clínica não deriva nem enxerga o estudo", async () => {
    for (const emp of [15, 99]) await expect(derivarRevisaoEstudoReal({ exec, armazenamento: arm }, { empresaId: emp, estudoId: 2, criadoPor: "teste" })).rejects.toMatchObject({ status: 404 });
  });
  it("estudo falhado (nº 1) não recebe revisão", async () => { await expect(derivarRevisaoEstudoReal({ exec, armazenamento: arm }, { empresaId: 5, estudoId: 1, criadoPor: "teste" })).rejects.toMatchObject({ status: 409 }); });
  it("custo de IA da revisão é zero e o custo do estudo original não mudou (1,111667 no total)", async () => {
    const r = (await exec(sql`SELECT (SELECT custo_ia_usd::float8 FROM odonto_estudos_reais_revisoes WHERE estudo_id = 2) AS rev, (SELECT sum(custo_usd)::float8 FROM odonto_estudos_reais WHERE id IN (1, 2)) AS total, (SELECT jsonb_array_length(chamadas) FROM odonto_estudos_reais WHERE id = 2) AS chamadas`)).rows[0];
    expect(r.rev).toBe(0); expect(r.total).toBeCloseTo(1.111667, 6); expect(r.chamadas).toBe(4); // 3 papéis + 1 nova tentativa, como gravado
  });
  it("IA 3 anterior fica vinculada à evidência da revisão 1 e NÃO vale como auditoria da revisão 2", async () => {
    const r = (await exec(sql`SELECT ia3_vinculo, evidencias, arquivos FROM odonto_estudos_reais_revisoes WHERE estudo_id = 2`)).rows[0];
    expect(r.ia3_vinculo.revisaoDaEvidenciaAuditada).toBe(1); expect(r.ia3_vinculo.valeComoAuditoriaDestaRevisao).toBe(false); expect(r.ia3_vinculo.mapaAuditadoExameId).toBe(17);
    expect(r.arquivos.mapaVisibilidade).not.toBe(17);
    expect(r.evidencias.corRepresenta).toBeUndefined(); expect(r.evidencias.mapaNovo.corRepresenta).toMatch(/SOLICITADA/);
    expect(r.evidencias.lateralidade).toMatch(/NAO confirmada/);
  });
  it("mapa antigo e relatório original continuam gravados e intactos (exames 17 e 20)", async () => {
    const r = (await exec(sql`SELECT id, sha256 FROM odonto_exames WHERE id IN (17, 20) ORDER BY id`)).rows;
    expect(r.map((x: any) => x.id)).toEqual([17, 20]); expect(r[0].sha256).toBe("9cc546fe6e0071b880d11f8d164210cfd0bb7100bb846e61122b9f0b2e0ca10f");
  });
  it("GLB1/GLB2/GLB4 persistidos reabrem como válidos e STL3/GLB3 estão declarados ausentes", async () => {
    const rev = (await exec(sql`SELECT slots FROM odonto_estudos_reais_revisoes WHERE estudo_id = 2`)).rows[0];
    expect(rev.slots.stl3.estado).toBe("ausente"); expect(rev.slots.glb3.estado).toBe("ausente");
    const a = armazenamentoPadrao();
    for (const res of (await exec(sql`SELECT id, storage_path, finalidade FROM odonto_resultados_3d WHERE id IN (1,2,3,4) ORDER BY id`)).rows) { const g = lerGlb(await a.ler(res.storage_path)); expect(g.valido).toBe(true); expect(g.triangulos).toBeGreaterThan(1000); }
    expect(rev.slots.stl4["11"].exameId).toBe(15); expect(rev.slots.stl4["21"].exameId).toBe(16); // lentes originais, sem duplicar
    expect(rev.slots.stl1.exameId).toBe(5);
  });
});
