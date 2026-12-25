/**
 * Estudo real com 3 IAs (24/12/2026). Determinístico: geometria da lente sobre o STL real da ficha 1924 (se o ZIP existir no disco), validação de receita,
 * contratos de saída (dentes só 11/21, evidência obrigatória, parecer coerente), PDF do relatório. Semântico: texto das IAs recusado quando inventa dente/medida.
 * Sem rede e sem custo.
 */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { PNG } from "pngjs";
import { validarSaida, extrairJson, montarRelatorioPdf, FORMATO, INSTRUCOES } from "../lib/odonto-ia/estudo-real-e1";
import { validarReceita, separarDentes, medirDente, construirLente, conferirLente, espessuraEm } from "../lib/odonto-ia/lente-real";
import { lerStlBinario } from "../lib/odonto/segmentacao-arcada";
import { execFileSync } from "node:child_process";

const ZIP = "/home/runner/workspace/attached_assets/19555_1795810357523_CAIO_HENRIQUE_FERNANDES_STL_(1)_(2)_1798149606566.zip";
const rec = { espessuraCervicalMm: 0.3, espessuraMeioMm: 0.5, espessuraIncisalMm: 0.7 };
const ia2 = () => ({ versaoContrato: 1, papel: "projeto", propostas: [11, 21].map((fdi) => ({ fdi, confiancaDeclarada: 60, receita: { ...rec }, justificativa: "Largura 8,8 mm; lente fina conservadora." })), ressalvas: ["Fotos oblíquas"] });
const ia3 = (o: object = {}) => ({ versaoContrato: 1, papel: "auditoria", parecer: "com_ressalva", achados: [{ fdi: 11, severidade: "atencao", descricao: "Margem gengival aproximada.", evidencia: ["corte-11 mostra parede fina na região cervical"] }], recomendacaoAoDentista: "Conferir clinicamente.", ...o });
const ia1 = () => ({ versaoContrato: 1, papel: "visao", fotos: [1, 2, 3, 4].map((n) => ({ id: `foto-${n}`, angulo: "obliqua", qualidade: "regular", dentesVisiveis: [11, 21, 12], obstrucoes: ["dedo"], observacao: "Foto oblíqua." })),
  incisivosCentrais: { "11": { fotosOndeAparece: ["foto-1"], visivelParcial: true, descricao: "Parcial." }, "21": { fotosOndeAparece: ["foto-2"], visivelParcial: true, descricao: "Parcial." } },
  lateralidade: { conclusao: "nao_confirmada", justificativa: "Sem vista frontal." }, alinhamentoFotoModelo: { possivel: "nao", justificativa: "Oblíquas." }, achadosRelevantes: ["Dentes aparentemente restaurados"], naoVisto: [48] });

describe("determinístico: contratos e receita", () => {
  it("aceita saídas válidas dos 3 papéis", () => { expect(validarSaida("visao", ia1())).toEqual([]); expect(validarSaida("projeto", ia2())).toEqual([]); expect(validarSaida("auditoria", ia3())).toEqual([]); });
  it("recusa receita fora de 0,2 a 1,2 mm e campo inventado", () => {
    const x: any = ia2(); x.propostas[0].receita.espessuraMeioMm = 2.5; expect(validarSaida("projeto", x).join()).toMatch(/fora de/);
    const y: any = ia2(); y.propostas[0].extra = 1; expect(validarSaida("projeto", y).join()).toMatch(/não existe no contrato/);
    expect(validarReceita({ espessuraCervicalMm: 0.1, espessuraMeioMm: 0.5, espessuraIncisalMm: 0.5 }).ok).toBe(false);
  });
  it("auditoria: dente 48, achado sem evidência, bloqueio com parecer errado, sem_ressalva com atenção", () => {
    const a: any = ia3(); a.achados[0].fdi = 48; expect(validarSaida("auditoria", a).join()).toMatch(/fdi deve ser 11 ou 21/);
    const b: any = ia3(); b.achados[0].evidencia = []; expect(validarSaida("auditoria", b).join()).toMatch(/evidência/);
    const c: any = ia3(); c.achados[0].severidade = "bloqueio"; expect(validarSaida("auditoria", c).join()).toMatch(/recomenda_nao_seguir/);
    expect(validarSaida("auditoria", ia3({ parecer: "sem_ressalva" })).join()).toMatch(/sem_ressalva/);
    expect(validarSaida("auditoria", ia3({ liberarFabricacao: true })).join()).toMatch(/não existe no contrato/);
  });
  it("espessura interpolada cervical->meio->incisal", () => { expect(espessuraEm(0, rec)).toBe(0.3); expect(espessuraEm(0.5, rec)).toBe(0.5); expect(espessuraEm(1, rec)).toBe(0.7); expect(espessuraEm(0.25, rec)).toBeCloseTo(0.4, 9); });
  it("extrai JSON mesmo dentro de markdown", () => { expect(extrairJson("```json\n{\"a\":1}\n```")).toEqual({ a: 1 }); expect(() => extrairJson("sem json")).toThrow(); });
  it("instrução do modo real não contém frase-pista nem libera fabricação", () => { for (const t of Object.values(INSTRUCOES)) { expect(t).not.toMatch(/aponte o dente correto/i); } expect(INSTRUCOES.auditoria).toMatch(/nunca libera fabricação/); expect(FORMATO.projeto).toContain("0,2"); });
});
describe("semântico: saída que inventa é recusada", () => {
  it("visão com FDI inexistente (19, 49) é recusada", () => { const x: any = ia1(); x.fotos[0].dentesVisiveis = [11, 19]; expect(validarSaida("visao", x).join()).toMatch(/FDI inválida/); const y: any = ia1(); y.naoVisto = [49]; expect(validarSaida("visao", y).join()).toMatch(/FDI inválida/); });
  it("visão citando foto inexistente é recusada", () => { const x: any = ia1(); x.incisivosCentrais["11"].fotosOndeAparece = ["foto-9"]; expect(validarSaida("visao", x).join()).toMatch(/fotosOndeAparece/); });
  it("papel trocado é recusado", () => { expect(validarSaida("projeto", ia1()).join()).toMatch(/papel/); });
});
const temZip = existsSync(ZIP);
describe.skipIf(!temZip)("determinístico: geometria no STL real", () => {
  const m = lerStlBinario(execFileSync("unzip", ["-p", ZIP, "upper.stl"], { maxBuffer: 64 * 1024 * 1024 }));
  const r = separarDentes(m);
  it("mede largura e altura plausíveis de incisivo central", () => { for (const f of [11, 21] as const) { const d = medirDente(r[f]); expect(d.larguraMm).toBeGreaterThan(7); expect(d.larguraMm).toBeLessThan(10.5); expect(d.alturaCoroaVisivelMm).toBeGreaterThan(9); expect(d.alturaCoroaVisivelMm).toBeLessThan(14); } });
  it("lente fecha, reabre e o volume bate com a receita; espessura 0,5 gera mais volume que 0,3", () => {
    const a = conferirLente(construirLente(r[11], rec, "t")), b = conferirLente(construirLente(r[11], { espessuraCervicalMm: 0.3, espessuraMeioMm: 0.3, espessuraIncisalMm: 0.3 }, "t"));
    expect(a.fechada).toBe(true); expect(a.coerenteComReceita).toBe(true); expect(a.volumeMm3).toBeGreaterThan(b.volumeMm3); expect(b.espessuraMediaProjetadaMm).toBeCloseTo(0.3, 1);
  });
  it("PDF do relatório é gerado com texto acentuado", async () => {
    const conf = { 11: conferirLente(construirLente(r[11], rec, "t")), 21: conferirLente(construirLente(r[21], rec, "t")) };
    const png = new PNG({ width: 4, height: 4 }); const img = PNG.sync.write(png);
    const pdf = await montarRelatorioPdf({ numero: 1, dataHora: "24/12/2026 10:00", clienteNome: "Teste", clinica: "Clínica", medidas: [medirDente(r[11]), medirDente(r[21])], conferencias: conf, ia1: ia1(), ia2: ia2(), ia3: ia3(), recibos: [], custoUsd: 0, entradas: [{ nome: "a.jpg", sha256: "a".repeat(64) }], imagens: [img], legendas: ["x"] });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF"); expect(pdf.length).toBeGreaterThan(3000);
  });
});
