import { describe, it, expect } from "vitest";
import { calcularExtrato, calcularEstorno, ExtratoPorOrdem, regraVigente, type RegraMonetizacao } from "../lib/odonto-4d/monetizacao";
import { CasoOdonto, ConflitoDeVersao } from "../lib/odonto-4d/versoes";
import { conceder, revogar, pode } from "../lib/odonto-4d/acesso-laboratorio";
import { analisar, paraStlAscii, deStlAscii, validacaoTecnicaAutomatica, type Tri } from "../lib/odonto-4d/malha";
import { metricas } from "../lib/odonto-4d/metricas";
import { interpretar } from "../lib/odonto-4d/pedido";

const regra: RegraMonetizacao = { taxaClinicaBp: 300, retencaoLabBp: 500, vigenciaInicio: "2026-12-01", vigenciaFim: null, cancelamentoRetemTaxaBp: 0 };
const tetra: Tri[] = [[[0,0,0],[0,1,0],[1,0,0]],[[0,0,0],[1,0,0],[0,0,1]],[[0,0,0],[0,0,1],[0,1,0]],[[1,0,0],[0,1,0],[0,0,1]]];

describe("monetização bilateral", () => {
  it("duas lentes de R$ 600: clínica R$ 1.236, laboratório R$ 1.140, plataforma R$ 96", () => {
    const e = calcularExtrato([60000, 60000], regra);
    expect([e.clinicaPagaCentavos, e.laboratorioRecebeCentavos, e.plataformaBrutoCentavos]).toEqual([123600, 114000, 9600]);
  });
  it("percentuais independentes e validação", () => {
    expect(calcularExtrato([60000], { ...regra, taxaClinicaBp: 0, retencaoLabBp: 1000 }).laboratorioRecebeCentavos).toBe(54000);
    expect(() => calcularExtrato([60000], { ...regra, taxaClinicaBp: -1 })).toThrow();
    expect(() => calcularExtrato([0], regra)).toThrow();
  });
  it("vigência", () => { expect(regraVigente(regra, "2026-11-30")).toBe(false); expect(regraVigente(regra, "2026-12-18")).toBe(true); });
  it("repetição e falha não duplicam; estorno limitado ao cobrado; refação não cobra", () => {
    const l = new ExtratoPorOrdem();
    expect(l.lancar({ chave: "ord1:cobranca", ordemId: 1, tipo: "cobranca", valorCentavos: 123600 }).gravado).toBe(true);
    expect(l.lancar({ chave: "ord1:cobranca", ordemId: 1, tipo: "cobranca", valorCentavos: 123600 }).gravado).toBe(false);
    expect(l.saldo(1)).toBe(123600);
    expect(() => l.lancar({ chave: "ord1:est", ordemId: 1, tipo: "estorno", valorCentavos: 999999 })).toThrow();
    const ext = calcularExtrato([60000, 60000], regra);
    expect(calcularEstorno(ext, regra, "cancelamento").devolveClinicaCentavos).toBe(123600);
    expect(calcularEstorno(ext, { ...regra, cancelamentoRetemTaxaBp: 5000 }, "cancelamento").devolveClinicaCentavos).toBe(123600 - 4800);
    expect(calcularEstorno(ext, regra, "refacao").cobrancaNovaCentavos).toBe(0);
  });
});

describe("versões, aprovações e concorrência (11 e 21)", () => {
  const novo = () => { const c = new CasoOdonto(5, 1); c.adicionar(11, "lente", { margemDistalMm: 0.2 }, "dentista", "t0"); c.adicionar(21, "lente", { margemDistalMm: 0.2 }, "dentista", "t0"); return c; };
  it("editar o 11 cria versão nova, preserva a anterior e mantém o 21 intacto", () => {
    const c = novo(); for (const t of ["estetica", "clinica", "tecnica"] as const) { c.aprovar(11, t, "x", "t1"); c.aprovar(21, t, "x", "t1"); }
    const antes = JSON.stringify(c.atual(11));
    c.editar(11, 1, { margemDistalMm: 0.3 }, "anderson", "t2");
    expect(c.peca(11).versoes).toHaveLength(2);
    expect(JSON.stringify(c.peca(11).versoes[0])).toBe(antes);
    expect(c.liberadaParaFabricacao(11).ok).toBe(false);
    expect(c.liberadaParaFabricacao(21).ok).toBe(true);
    expect(c.peca(21).versoes).toHaveLength(1);
  });
  it("mudança invalida peças dependentes (pôntico depende do pilar)", () => {
    const c = new CasoOdonto(5, 1); c.adicionar(14, "implante", {}, "d", "t"); c.adicionar(15, "ponteiro", {}, "d", "t", [14]);
    for (const t of ["estetica", "clinica", "tecnica"] as const) c.aprovar(15, t, "x", "t");
    c.editar(14, 1, { eixo: 2 }, "d", "t2");
    expect(c.liberadaParaFabricacao(15).faltam).toHaveLength(3);
  });
  it("aprovações separadas: só uma não libera", () => {
    const c = novo(); c.aprovar(11, "estetica", "p", "t"); expect(c.liberadaParaFabricacao(11)).toEqual({ ok: false, faltam: ["clinica", "tecnica"] });
  });
  it("versões concorrentes: segunda edição da mesma base é recusada", () => {
    const c = novo(); c.editar(11, 1, { a: 1 }, "anderson", "t"); expect(() => c.editar(11, 1, { a: 2 }, "dentista", "t")).toThrow(ConflitoDeVersao);
  });
});

describe("acesso do laboratório", () => {
  it("só a ordem concedida; expira; revoga na hora; histórico", () => {
    const c = conceder(10, 5, 77, 1000, 5000);
    expect(pode(c, { ordemId: 10, laboratorioId: 77 }, 2000)).toBe(true);
    expect(pode(c, { ordemId: 11, laboratorioId: 77 }, 2000)).toBe(false);
    expect(pode(c, { ordemId: 10, laboratorioId: 88 }, 2000)).toBe(false);
    expect(pode(c, { ordemId: 10, laboratorioId: 77 }, 6000)).toBe(false);
    const d = conceder(10, 5, 77, 1000, 5000); revogar(d, 1500);
    expect(pode(d, { ordemId: 10, laboratorioId: 77 }, 1600)).toBe(false);
    expect(d.historico.map((h) => h.evento)).toEqual(["concedida", "revogada", "negado"]);
  });
});

describe("geometria e pacote", () => {
  it("tetraedro fechado, volume 1/6, orientação externa; STL reabre idêntico", () => {
    const r = analisar(tetra);
    expect(r.fechada).toBe(true); expect(Math.abs(r.volumeMm3)).toBeCloseTo(1 / 6, 6);
    const volta = deStlAscii(paraStlAscii("p11", tetra)); expect(analisar(volta)).toEqual(r);
    expect(r.caixa).toEqual({ x: 1, y: 1, z: 1 });
  });
  it("malha aberta é detectada e bloqueia", () => {
    const r = analisar(tetra.slice(0, 3)); expect(r.fechada).toBe(false);
    expect(validacaoTecnicaAutomatica(r).ok).toBe(false);
  });
  it("medidas não verificadas nunca viram aprovação automática", () => {
    const v = validacaoTecnicaAutomatica(analisar(tetra)); expect(v.ok).toBe(false);
    expect(v.pendencias.some((p) => p.startsWith("espessuraMinima"))).toBe(true);
  });
  it("STL ilegível é recusado", () => { expect(() => deStlAscii("lixo")).toThrow(); });
});

describe("métricas e pedido", () => {
  it("tempo por peça, devoluções, primeira revisão; sem dado = null", () => {
    const m = metricas([{ fdi: 11, tipo: "inicio", em: 0 }, { fdi: 11, tipo: "fim", em: 25 * 60000 }, { fdi: 11, tipo: "devolucao", em: 1 }, { fdi: 11, tipo: "aprovacao", em: 2 },
      { fdi: 21, tipo: "inicio", em: 0 }, { fdi: 21, tipo: "fim", em: 10 * 60000 }, { fdi: 21, tipo: "aprovacao", em: 3 }, { fdi: 31, tipo: "devolucao", em: 1 }]);
    expect(m.find((x) => x.fdi === 11)).toMatchObject({ minutos: 25, devolucoes: 1, aprovadaNaPrimeiraRevisao: false });
    expect(m.find((x) => x.fdi === 21)).toMatchObject({ minutos: 10, aprovadaNaPrimeiraRevisao: true });
    expect(m.find((x) => x.fdi === 31)).toMatchObject({ minutos: null, aprovadaNaPrimeiraRevisao: null });
  });
  it("semântico: 'ajuste só a distal do 11, mantenha o 21'", () => {
    expect(interpretar("ajuste só a distal do 11, mantenha o 21")).toEqual({ tipo: "ajuste", fdi: 11, regiao: "distal", manter: [21], medidaMm: null });
  });
  it("semântico: pedido ambíguo pede esclarecimento e não inventa medida", () => {
    const r = interpretar("deixa o sorriso um pouco mais natural");
    expect(r.tipo).toBe("esclarecer");
    const q = interpretar("diminui a lente um pouco");
    expect(q.tipo).toBe("esclarecer");
    expect(interpretar("ajuste a distal do 11 em 0,3 mm")).toMatchObject({ tipo: "ajuste", medidaMm: 0.3 });
  });
});

import { paraGlb } from "../lib/odonto-4d/glb";
import { malhaDaPeca } from "../lib/odonto-4d/servico";
describe("GLB do pacote", () => {
  const par = { larguraMm: 8.6, comprimentoMm: 10.4, espessuraIncisalMm: 0.5, espessuraMeioMm: 0.4, espessuraCervicalMm: 0.3, margemDistalMm: 0 };
  it("cabeçalho, tamanhos alinhados e limites coerentes", () => {
    const g = paraGlb(malhaDaPeca(par), "lente_11");
    expect(g.subarray(0, 4).toString("ascii")).toBe("glTF");
    expect(g.readUInt32LE(8)).toBe(g.length); expect(g.length % 4).toBe(0);
    const jl = g.readUInt32LE(12); expect(g.subarray(16, 20).toString("ascii")).toBe("JSON");
    const j = JSON.parse(g.subarray(20, 20 + jl).toString());
    expect(j.accessors[0].count).toBe(36); expect(j.accessors[0].max[0]).toBeCloseTo(8.6, 4);
    expect(g.subarray(20 + jl + 4, 20 + jl + 8).toString("latin1")).toBe("BIN\0");
  });
  it("malha vazia ou com vértice inválido é recusada", () => {
    expect(() => paraGlb([], "x")).toThrow();
    expect(() => paraGlb([[[0, 0, 0], [NaN, 0, 0], [0, 1, 0]]], "x")).toThrow();
  });
});
