/**
 * Integração gradual da justificativa estruturada da IA 2 ao contrato real. Sem IA, sem custo. Leitura do banco de desenvolvimento (estudo 2 real, se existir).
 * Determinístico: contrato aceita objeto e texto antigo; medidas persistidas só em mm. Semântico: texto antigo nunca vira prova; objeto honesto confere, objeto com número inventado não.
 */
import { afterAll, describe, expect, it } from "vitest";
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { validarSaida, FORMATO } from "../lib/odonto-ia/estudo-real-e1";
import { medidasPersistidas } from "../lib/odonto-ia/justificativa-medidas";
import { avaliarPropostas, referenciasParaIA } from "../lib/odonto-ia/justificativa-projeto";
import { LIMITES_RECEITA } from "../lib/odonto-ia/lente-real";

const exec = (q: any) => db.execute(q) as any;
let linha: any = null;
try { linha = (await exec(sql`SELECT ia2, medidas FROM odonto_estudos_reais WHERE id = 2 AND empresa_id = 5`)).rows[0] ?? null; } catch { linha = null; }
afterAll(async () => { await pool.end(); });
const rec = { espessuraCervicalMm: 0.3, espessuraMeioMm: 0.5, espessuraIncisalMm: 0.6 };
const proposta = (fdi: number, justificativa: unknown) => ({ fdi, confiancaDeclarada: 60, receita: { ...rec }, justificativa });
const ia2 = (j: unknown) => ({ versaoContrato: 1, papel: "projeto", propostas: [proposta(11, j), proposta(21, j)], ressalvas: [] });
const LIM = { min: LIMITES_RECEITA.min, max: LIMITES_RECEITA.max };

describe("determinístico: contrato da IA 2", () => {
  it("validarSaida aceita justificativa objeto (novo) e texto (registro antigo), recusa número", () => {
    expect(validarSaida("projeto", ia2("Lente fina conservadora."))).toEqual([]);
    expect(validarSaida("projeto", ia2({ versao: 1 }))).toEqual([]);
    expect(validarSaida("projeto", ia2(42)).join()).toMatch(/justificativa inválida/);
    expect(validarSaida("projeto", ia2("")).join()).toMatch(/justificativa inválida/);
  });
  it("o pedido futuro pede objeto estruturado e cópia de REFERENCIAS", () => { expect(FORMATO.projeto).toMatch(/OBJETO ESTRUTURADO/); expect(FORMATO.projeto).toMatch(/REFERENCIAS/); expect(FORMATO.projeto).toMatch(/texto livre não é prova/); });
  it("medidas persistidas: só milímetros, ids únicos, área e razão ficam de fora, não finito não entra", () => {
    const m = medidasPersistidas([{ fdi: 11, larguraMm: 8.8, alturaCoroaVisivelMm: 10.5, profundidadeLabialMm: 3.2, areaLabialMm2: 90, razaoLarguraAltura: 0.8 } as any, { fdi: 21, larguraMm: NaN, alturaCoroaVisivelMm: 10 }]);
    expect(m.map((x) => x.id)).toEqual(["11-largura", "11-altura-coroa", "11-profundidade-labial", "21-altura-coroa"]);
    expect(new Set(m.map((x) => x.id)).size).toBe(m.length); expect(medidasPersistidas(null)).toEqual([]);
  });
});

describe.skipIf(!linha)("semântico: estudo 2 real (legado) e objeto novo sobre as mesmas medidas", () => {
  const base = () => ({ fdisEsperados: [11, 21], medidas: medidasPersistidas(linha.medidas.dentes), limitesMm: LIM });
  it("legado em texto: não verificado, texto preservado byte a byte, nunca prova", () => {
    const r = avaliarPropostas(linha.ia2.propostas, base(), "registro_antigo");
    expect(r.estado).toBe("inconclusiva");
    for (const d of r.porDente) { expect(d.resultado.estado).toBe("nao_verificavel"); expect(d.resultado.textoVerificado).toBeNull(); expect(d.resultado.textoNaoVerificado).toBe(linha.ia2.propostas.find((p: any) => p.fdi === d.fdi).justificativa); }
  });
  it("objeto honesto (valores copiados de referenciasParaIA) confere; número inventado não confere", () => {
    const b = base(), receita = linha.medidas.receitas;
    const montar = (fdi: number, incisal: number) => { const ref = referenciasParaIA(fdi, b.medidas), r = receita[String(fdi)];
      return { fdi, confiancaDeclarada: 60, receita: r, justificativa: { versao: 1, criterios: ["dentro_dos_limites", "aumenta_para_incisal"], citacoes: [
        { ref: `receita:${fdi}:cervical`, fdi, regiao: "cervical", valorMm: r.espessuraCervicalMm }, { ref: `receita:${fdi}:meio`, fdi, regiao: "meio", valorMm: r.espessuraMeioMm },
        { ref: `receita:${fdi}:incisal`, fdi, regiao: "incisal", valorMm: incisal }, { ref: ref.medidas[0]!.ref, fdi, regiao: null, valorMm: ref.medidas[0]!.valorMm }] } }; };
    const ok = avaliarPropostas([montar(11, receita["11"].espessuraIncisalMm), montar(21, receita["21"].espessuraIncisalMm)], b, "nova");
    expect(ok.estado, JSON.stringify(ok.porDente.map((d) => d.resultado.problemas))).toBe("verificada");
    expect(ok.porDente[0]!.resultado.textoVerificado).toContain("Dente 11");
    const ruim = avaliarPropostas([montar(11, 0.9), montar(21, receita["21"].espessuraIncisalMm)], b, "nova");
    expect(ruim.estado).toBe("inconclusiva"); expect(ruim.porDente[0]!.resultado.problemas.map((p) => p.codigo)).toContain("valor_divergente"); expect(ruim.porDente[1]!.resultado.estado).toBe("coerente");
  });
  it("a avaliação na leitura não altera a resposta paga gravada", async () => {
    const antes = JSON.stringify(linha.ia2); avaliarPropostas(linha.ia2.propostas, base(), "registro_antigo");
    const depois = (await exec(sql`SELECT ia2 FROM odonto_estudos_reais WHERE id = 2`)).rows[0].ia2; expect(JSON.stringify(depois)).toBe(antes);
  });
});
