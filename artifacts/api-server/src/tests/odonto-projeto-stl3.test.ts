/** STL3/GLB3 = mapa de revisão do protético (escaneamento real, sem IA nova). Puro + leitura da revisão do estudo 4 (pula sem o estudo). */
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { lerGlb } from "../lib/odonto/glb-leitura";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { glbEmCamadas } from "../lib/odonto-ia/glb-camadas";
import { marcador, zonaDoTriangulo } from "../lib/odonto-ia/projeto-stl3";
import { triangulosDoStl } from "../lib/odonto/espessura-stl";
import { derivarRevisaoEstudoReal } from "../lib/odonto-ia/estudo-real-revisao";

const exec = (q: any) => db.execute(q) as any;
let tem = false;
try { tem = Number((await exec(sql`SELECT count(*)::int AS n FROM odonto_estudos_reais_revisoes WHERE estudo_id = 4 AND empresa_id = 5`)).rows[0].n) > 0; } catch { tem = false; }
afterAll(async () => { await pool.end(); });

describe("projeto STL3 - funções puras", () => {
  it("determinístico: terço pela altura da coroa (topo = incisal, base = cervical)", () => {
    const g = { zMin: 0, zMax: 12 }, tri = (z: number) => [[0, 0, z], [1, 0, z], [0, 1, z]] as any;
    expect(zonaDoTriangulo(tri(11.5), g)).toBe("cervical"); expect(zonaDoTriangulo(tri(6), g)).toBe("meio"); expect(zonaDoTriangulo(tri(0.5), g)).toBe("incisal");
  });
  it("determinístico: marcador tem 8 faces e GLB em camadas reabre válido com 2 malhas", () => {
    const m = marcador(1, 2, 3, 0.3); expect(m).toHaveLength(8);
    const glb = glbEmCamadas([{ nome: "a", cor: [1, 0, 0, 1], tris: m }, { nome: "b", cor: [0, 1, 0, 1], tris: marcador(5, 5, 5, 0.3) }, { nome: "vazia", cor: [0, 0, 1, 1], tris: [] }], "t");
    const g = lerGlb(glb); expect(g.valido).toBe(true); expect(g.triangulos).toBe(16);
  });
  it("determinístico: sem nenhuma camada com triângulos o GLB é recusado", () => { expect(() => glbEmCamadas([{ nome: "x", cor: [1, 1, 1, 1], tris: [] }], "t")).toThrow(); });
});

describe.skipIf(!tem)("revisão do estudo 4 (dados reais, leitura)", () => {
  it("determinístico: 8 posições presentes, STL3 e GLB3 reabrem, 12 marcadores, nenhuma IA nova (custo 0)", async () => {
    const r = (await exec(sql`SELECT slots, evidencias, ia3_vinculo, custo_ia_usd::float8 AS c FROM odonto_estudos_reais_revisoes WHERE estudo_id = 4`)).rows[0];
    for (const k of ["stl1", "glb1", "stl2", "glb2", "stl3", "glb3"]) expect(r.slots[k].estado).toBe("presente");
    for (const d of ["11", "21"]) { expect(r.slots.stl4[d].estado).toBe("presente"); expect(r.slots.glb4[d].reaberto).toBe(true); }
    expect(r.slots.glb3.reaberto).toBe(true); expect(r.evidencias.stl3.marcadores).toHaveLength(12); expect(r.c).toBe(0);
    const stl = triangulosDoStl(await armazenamentoPadrao().ler((await exec(sql`SELECT storage_path FROM odonto_exames WHERE id = ${r.slots.stl3.exameId}`)).rows[0].storage_path));
    expect(stl).not.toBeNull(); expect(stl!.length / 9).toBe(r.slots.stl3.triangulos);
    const glb = lerGlb(await armazenamentoPadrao().ler((await exec(sql`SELECT storage_path FROM odonto_resultados_3d WHERE id = ${r.slots.glb3.resultadoId}`)).rows[0].storage_path));
    expect(glb.valido).toBe(true);
  });
  it("determinístico: os extremos do 21 ficam agrupados (borda incisal fina e pico no terço médio), não espalhados", async () => {
    const m = (await exec(sql`SELECT evidencias->'stl3'->'marcadores' AS m FROM odonto_estudos_reais_revisoes WHERE estudo_id = 4`)).rows[0].m as Array<{ fdi: number; tipo: string; regiao: string; mm: number; x: number; z: number }>;
    const menores = m.filter((x) => x.fdi === 21 && x.tipo === "menor"); expect(menores.every((x) => x.regiao === "incisal" && x.mm < 0.1)).toBe(true);
    expect(Math.max(...menores.map((x) => x.x)) - Math.min(...menores.map((x) => x.x))).toBeLessThan(1.5);
    expect(m.filter((x) => x.fdi === 21 && x.tipo === "maior").every((x) => x.regiao === "meio" && x.mm > 2)).toBe(true);
  });
  it("determinístico: repetir a derivação é sem efeito e outra clínica recebe 404", async () => {
    const antes = (await exec(sql`SELECT (SELECT count(*)::int FROM odonto_exames WHERE client_id = 1924) AS ex, (SELECT count(*)::int FROM odonto_resultados_3d) AS glb`)).rows[0];
    const arm = { gravar: async () => { throw new Error("gravação proibida"); }, ler: async () => { throw new Error("leitura proibida"); } };
    expect((await derivarRevisaoEstudoReal({ exec, armazenamento: arm }, { empresaId: 5, estudoId: 4, criadoPor: "teste" })).repetido).toBe(true);
    await expect(derivarRevisaoEstudoReal({ exec, armazenamento: arm }, { empresaId: 15, estudoId: 4, criadoPor: "teste" })).rejects.toMatchObject({ status: 404 });
    expect((await exec(sql`SELECT (SELECT count(*)::int FROM odonto_exames WHERE client_id = 1924) AS ex, (SELECT count(*)::int FROM odonto_resultados_3d) AS glb`)).rows[0]).toEqual(antes);
  });
  it("semântico: a revisão diz que STL3/GLB3/extremos NÃO foram auditados por IA e não vale como auditoria", async () => {
    const v = (await exec(sql`SELECT ia3_vinculo FROM odonto_estudos_reais_revisoes WHERE estudo_id = 4`)).rows[0].ia3_vinculo;
    expect(v.valeComoAuditoriaDestaRevisao).toBe(false); expect(String(v.novaAuditoria)).toMatch(/nao foram auditados por IA/i);
  });
});
