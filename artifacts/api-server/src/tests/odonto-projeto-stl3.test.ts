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

let tem9 = false;
try { tem9 = Number((await exec(sql`SELECT count(*)::int AS n FROM odonto_estudos_reais_revisoes WHERE estudo_id = 9 AND empresa_id = 5`)).rows[0].n) > 0; } catch { tem9 = false; }
describe.skipIf(!tem9)("estudo 9: as 3 IAs viram os extremos localizados e o STL3 os mostra", () => {
  it("determinístico: 8 posições presentes e os 12 marcadores do STL3 são idênticos aos extremos recebidos pela IA 3", async () => {
    const r = (await exec(sql`SELECT v.slots, v.evidencias, v.ia3_vinculo, e.medidas, e.ia1, e.ia2, e.ia3, e.estado FROM odonto_estudos_reais_revisoes v JOIN odonto_estudos_reais e ON e.id = v.estudo_id WHERE v.estudo_id = 9`)).rows[0];
    expect(r.estado).toBe("consolidado");
    for (const k of ["stl1", "glb1", "stl2", "glb2", "stl3", "glb3"]) expect(r.slots[k].estado).toBe("presente");
    for (const d of ["11", "21"]) { expect(r.slots.stl4[d].estado).toBe("presente"); expect(r.slots.glb4[d].reaberto).toBe(true); }
    expect(r.evidencias.stl3.marcadores).toHaveLength(12);
    for (const d of [11, 21]) { const e = r.medidas.medicaoRaioV2[String(d)].extremos, mk = r.evidencias.stl3.marcadores.filter((x: any) => x.fdi === d);
      mk.filter((x: any) => x.tipo === "menor").forEach((x: any, i: number) => { expect(x.x).toBe(e.menores[i].x); expect(x.z).toBe(e.menores[i].z); });
      mk.filter((x: any) => x.tipo === "maior").forEach((x: any, i: number) => { expect(x.x).toBe(e.maiores[i].x); expect(x.z).toBe(e.maiores[i].z); }); }
    expect(r.ia3_vinculo.extremosAuditadosPelaIa3).toBe(true); expect(r.ia1).toBeTruthy(); expect(r.ia2).toBeTruthy(); expect(r.ia3).toBeTruthy();
  });
  it("semântico: a IA 3 localiza os extremos do 21 com coordenadas que existem de fato nos dados medidos (sem coordenada inventada)", async () => {
    const r = (await exec(sql`SELECT ia3, medidas FROM odonto_estudos_reais WHERE id = 9`)).rows[0];
    const texto = JSON.stringify(r.ia3.achados), e = r.medidas.medicaoRaioV2["21"].extremos;
    const fmt = (n: number) => n.toFixed(2).replace(".", ",");
    expect(texto).toContain(fmt(e.menores[0].x)); expect(texto).toContain(fmt(e.maiores[0].z));
    expect(r.ia3.achados.some((a: any) => a.fdi === 21 && ["atencao", "bloqueio"].includes(a.severidade))).toBe(true);
  });
  it("determinístico: custo do estudo 9 é só IA 2 e IA 3 (IA 1 reaproveitada, custo zero) e a revisão custa zero", async () => {
    const r = (await exec(sql`SELECT e.custo_usd::float8 AS c, v.custo_ia_usd::float8 AS rc, (SELECT count(*)::int FROM jsonb_array_elements(e.chamadas) x WHERE x->>'papel'='visao' AND (x->>'custoUsd')::float8 = 0) AS ia1zero FROM odonto_estudos_reais e JOIN odonto_estudos_reais_revisoes v ON v.estudo_id = e.id WHERE e.id = 9`)).rows[0];
    expect(r.c).toBeGreaterThan(0); expect(r.rc).toBe(0); expect(r.ia1zero).toBe(1);
  });
});
