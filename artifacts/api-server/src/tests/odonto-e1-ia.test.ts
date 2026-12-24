/**
 * PX-ODONTO-08 (E1), item 2: a lista de dentes (FDI) é congelada ANTES do provedor de IA. Provedores abaixo são DUBLÊS de teste, identificados como tal.
 * Determinístico: conjuntos, mutação, troca 11 por 48, versão atrasada, ausência de provedor. Sem rede, sem custo, sem dado real.
 */
import { describe, expect, it } from "vitest";
import { executarIA, type Provedor } from "../lib/odonto-ia/contratos";

const h = (c: string) => c.repeat(64);
const segmentacao = () => ({ versaoContrato: 1, papel: "visao", naoVisto: [22], segmentos: [
  { fdi: 11, tipo: "dente", confianca: 0.93, origem: "observado", vista: "frontal-oclusao", caixa2d: { x: 0.4, y: 0.4, largura: 0.1, altura: 0.2 } },
  { fdi: 21, tipo: "papila", confianca: 0.41, origem: "inferido", vista: "frontal-oclusao", caixa2d: { x: 0.5, y: 0.55, largura: 0.02, altura: 0.04 } }] });
const entradaVisao = () => ({ versaoContrato: 1, casoChave: "caso:sint-e1", sintetico: true, vistas: [{ id: "frontal-oclusao", sha256: h("a"), formato: "jpg" }] });
const entradaProjeto = () => ({ versaoContrato: 1, casoChave: "caso:sint-e1", sintetico: true, dentes: [11, 21], segmentacao: segmentacao() });
const proposta = (fdi: number) => ({ fdi, confiancaDeclarada: 70, justificativa: "Espessura incisal de 0,6 mm.", receita: [{ campo: "espessuraIncisalMm", valorMm: 0.6, unidade: "mm" }] });
const projeto = (fdis = [11, 21]) => ({ versaoContrato: 1, papel: "projeto", propostas: fdis.map(proposta) });
const entradaAuditoria = () => ({ versaoContrato: 1, casoChave: "caso:sint-e1", sintetico: true, projeto: projeto() });
const achado = (fdi: number) => ({ fdi, severidade: "atencao", descricao: "Papila inferida com confiança baixa.", evidencia: ["segmentos[1].origem = inferido"] });
const auditoria = (fdis: number[]) => ({ versaoContrato: 1, papel: "auditoria", parecer: "com_ressalva", achados: fdis.map(achado) });
const duble = (f: (e: any, c: { papel: string }) => Promise<unknown>, id = "duble-e1"): Provedor => Object.assign(async (e: unknown, c: { papel: string }) => f(e, c), { identificacao: id, duble: true });
const problemas = (r: any) => (r.problemas as string[]).join(" | ");

describe("IA: lista de dentes congelada antes do provedor", () => {
  it("11 trocado por 48 na saída: a execução inteira é descartada", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => projeto([48, 21])));
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("dente 48");
  });
  it("provedor que MUTA a entrada (acrescenta 48 e troca o 11) não muda a lista autorizada nem a entrada original", async () => {
    const entrada = entradaProjeto(); const antes = JSON.stringify(entrada);
    const r = await executarIA("projeto", entrada, duble(async (e) => { e.dentes.push(48); e.dentes[0] = 48; return projeto([48, 21]); }));
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("dente 48");
    expect(JSON.stringify(entrada)).toBe(antes);
  });
  it("provedor que apaga a lista de dentes da cópia também não amplia nada", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async (e) => { e.dentes.length = 0; return projeto([11, 21, 22]); }));
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("dente 22");
  });
  it("saída fiel passa e informa quais dentes foram autorizados e quem produziu (dublê identificado)", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => projeto()));
    expect(r).toMatchObject({ estado: "executado", fdiAutorizados: [11, 21], provedor: { identificacao: "duble-e1", duble: true } });
  });
  it("provedor sem identificação é marcado como tal e nunca como dublê nem como IA real", async () => {
    const semId: Provedor = async () => projeto();
    expect(await executarIA("projeto", entradaProjeto(), semId)).toMatchObject({ estado: "executado", provedor: { identificacao: "provedor-sem-identificacao", duble: false } });
  });
  it("proposta repetida para o mesmo dente é ambígua e recusada", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => projeto([11, 11])));
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("repete o dente 11");
  });
  it("lista do servidor restringe ainda mais (interseção): 21 fora da lista do servidor é recusado", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => projeto()), { fdiAutorizados: [11] });
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("dente 21");
  });
  it("lista do servidor NÃO amplia a lista da entrada: 48 na lista do servidor e fora dos dentes da entrada continua recusado", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => projeto([11, 48])), { fdiAutorizados: [11, 21, 48] });
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("dente 48");
  });
  it("interseção vazia: nem chama o provedor", async () => {
    let chamou = 0;
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => { chamou++; return projeto(); }), { fdiAutorizados: [48] });
    expect(r).toMatchObject({ estado: "entrada_invalida" }); expect(chamou).toBe(0);
  });
});

describe("IA: auditoria só fala dos dentes das propostas recebidas", () => {
  it("achado em dente que não estava nas propostas (22) é recusado; achados nos dentes autorizados passam", async () => {
    const ruim = await executarIA("auditoria", entradaAuditoria(), duble(async () => auditoria([21, 22])));
    expect(ruim.estado).toBe("saida_invalida"); expect(problemas(ruim)).toContain("dente 22");
    const bom = await executarIA("auditoria", entradaAuditoria(), duble(async () => auditoria([21])));
    expect(bom).toMatchObject({ estado: "executado", fdiAutorizados: [11, 21] });
  });
  it("provedor que muta o projeto recebido (acrescenta proposta do 48) não amplia a auditoria", async () => {
    const r = await executarIA("auditoria", entradaAuditoria(), duble(async (e) => { e.projeto.propostas.push(proposta(48)); return auditoria([48]); }));
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("dente 48");
  });
});

describe("IA: visão só cita dentes quando o servidor declara a lista", () => {
  it("com lista do servidor [11]: segmento do 21 e 'não visto' 22 são recusados", async () => {
    const r = await executarIA("visao", entradaVisao(), duble(async () => segmentacao()), { fdiAutorizados: [11] });
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toContain("dente 21"); expect(problemas(r)).toContain("dente 22");
  });
  it("sem lista declarada nada é inventado: fdiAutorizados volta nulo (a restrição não existe e isso fica dito)", async () => {
    expect(await executarIA("visao", entradaVisao(), duble(async () => segmentacao()))).toMatchObject({ estado: "executado", fdiAutorizados: null });
  });
});

describe("IA: versão atrasada, ausência de provedor e saída que muda depois", () => {
  it("versão antiga do contrato na entrada: recusada sem chamar o provedor", async () => {
    let chamou = 0;
    const r = await executarIA("projeto", { ...entradaProjeto(), versaoContrato: 0 }, duble(async () => { chamou++; return projeto(); }));
    expect(r.estado).toBe("entrada_invalida"); expect(problemas({ problemas: (r as any).problemas })).toMatch(/não é suportada/); expect(chamou).toBe(0);
  });
  it("provedor que responde na versão antiga: saída descartada inteira", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => ({ ...projeto(), versaoContrato: 0 })));
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toMatch(/não é suportada/);
  });
  it("sem provedor: não executado, sem resultado e sem lista de dentes inventada", async () => {
    for (const p of [null, undefined]) {
      const r = await executarIA("projeto", entradaProjeto(), p);
      expect(r).toMatchObject({ estado: "nao_executado" }); expect(r).not.toHaveProperty("saida"); expect(r).not.toHaveProperty("fdiAutorizados");
    }
  });
  it("provedor que guarda a referência da saída e a muda depois não altera o que foi validado e devolvido", async () => {
    const guardada = projeto();
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => guardada));
    expect(r.estado).toBe("executado");
    (guardada.propostas[0] as any).fdi = 48;
    expect((r as any).saida.propostas[0].fdi).toBe(11);
  });
  it("saída com função ou dado não copiável é recusada", async () => {
    const r = await executarIA("projeto", entradaProjeto(), duble(async () => ({ ...projeto(), x: () => 1 })));
    expect(r.estado).toBe("saida_invalida"); expect(problemas(r)).toMatch(/dado simples/);
  });
  it("provedor que falha vira falha_provedor e continua sem resultado", async () => {
    expect(await executarIA("projeto", entradaProjeto(), duble(async () => { throw new Error("rede caiu"); }))).toEqual({ estado: "falha_provedor", erro: "rede caiu" });
  });
});
