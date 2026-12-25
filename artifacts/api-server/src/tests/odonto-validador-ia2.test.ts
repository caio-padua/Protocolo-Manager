// Testes do validador da justificativa da IA 2 e do recibo de uso (módulos de Claude; testes reexecutados aqui no vitest). Só dados inventados.
import { test } from "vitest";
import assert from "node:assert/strict";
import { avaliarPropostas, referenciasParaIA, validarJustificativa, type ContextoJustificativa, type MedidaPersistida } from "../lib/odonto-ia/justificativa-projeto";
import { avaliarRecibo, liquidarReserva, type UsoBruto } from "../lib/odonto-ia/recibo-uso";

const medidas: MedidaPersistida[] = [
  { id: "m-11-larg", fdi: 11, grandeza: "largura", regiao: null, valorMm: 8.5 },
  { id: "m-11-inc", fdi: 11, grandeza: "largura", regiao: "incisal", valorMm: 8.1 },
  { id: "m-21-larg", fdi: 21, grandeza: "largura", regiao: null, valorMm: 8.5 },
];
const ctx = (x: Partial<ContextoJustificativa> = {}): ContextoJustificativa => ({ fdi: 11, receita: { espessuraCervicalMm: 0.3, espessuraMeioMm: 0.35, espessuraIncisalMm: 0.4 }, medidas, limitesMm: { min: 0.2, max: 1.5 }, ...x });
const boa = (): any => ({ versao: 1, criterios: ["dentro_dos_limites", "aumenta_para_incisal"], citacoes: [
  { ref: "receita:11:cervical", fdi: 11, regiao: "cervical", valorMm: 0.3 }, { ref: "receita:11:meio", fdi: 11, regiao: "meio", valorMm: 0.35 },
  { ref: "receita:11:incisal", fdi: 11, regiao: "incisal", valorMm: 0.4 }, { ref: "medida:m-11-larg", fdi: 11, regiao: null, valorMm: 8.5 } ] });
const recusa = (j: unknown, codigo: string, c = ctx()) => {
  const r = validarJustificativa(j, c);
  assert.equal(r.estado, "incoerente"); assert.ok(r.problemas.some((p) => p.codigo === codigo), JSON.stringify(r.problemas));
  assert.equal(r.textoVerificado, null); assert.deepEqual(r.citacoes, []);
};
const com = (i: number, m: object) => { const j = boa(); Object.assign(j.citacoes[i], m); return j; };

test("coerente: gera texto só com valores do servidor", () => {
  const r = validarJustificativa(boa(), ctx());
  assert.equal(r.estado, "coerente", JSON.stringify(r.problemas));
  assert.equal(r.textoVerificado, "Dente 11: espessura pedida cervical 0,3 mm; espessura pedida meio 0,35 mm; espessura pedida incisal 0,4 mm; largura 8,5 mm. Critérios conferidos: as três espessuras estão dentro dos limites configurados; a espessura aumenta da cervical para a incisal.");
});
test("REGRESSÃO: receita 0,4 e texto 0,9 / 0.9 / por extenso nunca são aceitos como prova", () => {
  for (const t of ["Incisal de 0,9 mm.", "Incisal de 0.9 mm.", "Incisal de nove décimos de milímetro."]) recusa(t, "texto_no_lugar_da_estrutura");
  recusa(com(2, { valorMm: 0.9 }), "valor_divergente");
});
test("comentário contraditório é guardado, mas nunca entra no texto verificado", () => {
  const j = boa(); j.comentario = "Usei nove décimos (0,9 mm) na incisal.";
  const r = validarJustificativa(j, ctx());
  assert.equal(r.estado, "coerente"); assert.equal(r.textoNaoVerificado, j.comentario); assert.ok(!r.textoVerificado!.includes("0,9") && !r.textoVerificado!.includes("nove"));
});
test("registro antigo: preservado byte a byte e não vira prova", () => {
  const t = "  Incisal 0,4 mm, coerente.  ", r = validarJustificativa(t, ctx(), "registro_antigo");
  assert.equal(r.estado, "nao_verificavel"); assert.equal(r.textoNaoVerificado, t); assert.equal(r.textoVerificado, null);
});
test("referência inventada, inclusive nomes do protótipo e variação de caixa ou espaço", () => {
  for (const ref of ["medida:nao-existe", "constructor", "__proto__", "Medida:m-11-larg", "medida:m-11-larg ", "receita:11:apical", "receita::meio"]) recusa(com(3, { ref }), "referencia_inventada");
});
test("FDI cruzado: medida, receita e campo fdi de outro dente, mesmo com valor igual", () => {
  recusa(com(3, { ref: "medida:m-21-larg" }), "fdi_cruzado"); recusa(com(3, { ref: "medida:m-21-larg", fdi: 21 }), "fdi_cruzado");
  recusa(com(2, { ref: "receita:21:incisal" }), "fdi_cruzado"); recusa(com(2, { fdi: 21 }), "fdi_cruzado"); recusa(com(2, { fdi: "11" }), "fdi_cruzado");
});
test("números não finitos, em texto ou ausentes", () => {
  for (const v of [NaN, Infinity, -Infinity, JSON.parse("1e999"), "0.4", "0,4", null, undefined]) recusa(com(2, { valorMm: v }), "numero_invalido");
});
test("valor divergente pequeno, sinal trocado e unidade trocada", () => { for (const v of [0.41, 0.4001, -0.4, 400, 0.04]) recusa(com(2, { valorMm: v }), "valor_divergente"); });
test("ruído binário não reprova valor igual", () => {
  const c = ctx({ receita: { espessuraCervicalMm: 0.1 + 0.2, espessuraMeioMm: 0.35, espessuraIncisalMm: 0.4 } });
  assert.equal(validarJustificativa(boa(), c).estado, "coerente");
});
test("medida longa: a IA copia as 3 casas que recebeu", () => {
  const longas = medidas.map((m) => (m.id === "m-11-larg" ? { ...m, valorMm: 8.4973621 } : m));
  assert.equal(referenciasParaIA(11, longas).medidas[0]!.valorMm, 8.497);
  assert.equal(validarJustificativa(com(3, { valorMm: 8.497 }), ctx({ medidas: longas })).estado, "coerente");
  recusa(com(3, { valorMm: 8.5 }), "valor_divergente", ctx({ medidas: longas }));
});
test("referência ambígua: id duplicado, com valores diferentes ou iguais", () => {
  for (const valorMm of [8.9, 8.5]) recusa(boa(), "referencia_ambigua", ctx({ medidas: [...medidas, { ...medidas[0]!, valorMm }] }));
});
test("referência repetida, região trocada e região faltando", () => {
  const j = boa(); j.citacoes.push({ ...j.citacoes[2] }); recusa(j, "referencia_repetida");
  recusa(com(2, { regiao: "meio" }), "regiao_divergente"); recusa(com(3, { regiao: "incisal" }), "regiao_divergente");
  const k = boa(); k.citacoes.splice(1, 1); recusa(k, "regiao_sem_citacao");
  const m = boa(); m.citacoes.pop(); recusa(m, "medida_sem_citacao");
});
test("critério falso, inexistente ou repetido", () => {
  recusa({ ...boa(), criterios: ["diminui_para_incisal"] }, "criterio_falso"); recusa({ ...boa(), criterios: ["espessura_uniforme"] }, "criterio_falso");
  recusa({ ...boa(), criterios: ["dentro_dos_limites"] }, "criterio_falso", ctx({ limitesMm: { min: 0.35, max: 1.5 } }));
  recusa({ ...boa(), criterios: ["fica_bonito"] }, "criterio_invalido"); recusa({ ...boa(), criterios: ["dentro_dos_limites", "dentro_dos_limites"] }, "formato_invalido");
});
test("formato: tipos errados e campo extra", () => {
  for (const j of [null, undefined, 1, [], true]) recusa(j, "formato_invalido");
  for (const m of [{ versao: 2 }, { versao: "1" }, { citacoes: [] }, { citacoes: "x" }, { criterios: [] }, { comentario: 9 }]) recusa({ ...boa(), ...m }, "formato_invalido");
  recusa({ ...boa(), aprovado: true }, "campo_desconhecido"); recusa(com(0, { aprovado: true }), "campo_desconhecido");
});
test("erro do servidor não é culpado na IA; dente sem medida fica não verificável", () => {
  assert.equal(validarJustificativa(boa(), ctx({ receita: { espessuraCervicalMm: NaN, espessuraMeioMm: 1, espessuraIncisalMm: 1 } })).estado, "contexto_invalido");
  assert.equal(validarJustificativa(boa(), ctx({ medidas: [{ ...medidas[0]!, valorMm: Infinity }] })).estado, "contexto_invalido");
  const j = boa(); j.citacoes.pop(); assert.equal(validarJustificativa(j, ctx({ medidas: [] })).estado, "nao_verificavel");
});
test("não altera a entrada e é determinístico", () => {
  const congelar = (o: any): any => { Object.values(o).forEach((v) => { if (v && typeof v === "object") congelar(v); }); return Object.freeze(o); };
  const j = congelar(boa()), c = congelar(ctx({ medidas: medidas.map((m) => ({ ...m })) }));
  assert.deepEqual(validarJustificativa(j, c), validarJustificativa(j, c));
});
const base = { fdisEsperados: [11, 21], medidas, limitesMm: { min: 0.2, max: 1.5 } };
const proposta = (fdi: number) => ({ fdi, receita: ctx().receita, justificativa: { ...boa(), citacoes: boa().citacoes.map((c: any) => ({ ...c, fdi, ref: c.ref.replace("11", String(fdi)) })) } });
test("caso inteiro: 11 e 21 verificados; um dente ruim deixa inconclusivo sem perder o outro", () => {
  assert.equal(avaliarPropostas([proposta(11), proposta(21)], base).estado, "verificada");
  const ruim: any = proposta(21); ruim.justificativa.citacoes[2].valorMm = 0.9;
  const r = avaliarPropostas([proposta(11), ruim], base);
  assert.equal(r.estado, "inconclusiva"); assert.equal(r.porDente[0]!.resultado.estado, "coerente"); assert.equal(r.porDente[1]!.resultado.estado, "incoerente");
});
test("caso inteiro: dente repetido, extra, ausente ou lista vazia", () => {
  for (const l of [[proposta(11), proposta(11)], [proposta(11), proposta(21), proposta(12)], [proposta(11)], [], null]) assert.equal(avaliarPropostas(l, base).estado, "inconclusiva");
  assert.equal(avaliarPropostas([], { ...base, fdisEsperados: [] }).estado, "inconclusiva");
});
test("referências enviadas à IA: só do dente pedido", () => {
  const r = referenciasParaIA(11, medidas); assert.deepEqual(r.medidas.map((m) => m.ref), ["medida:m-11-larg", "medida:m-11-inc"]); assert.equal(r.receita.length, 3);
});

const preco = { entradaUsdMtok: 1, saidaUsdMtok: 10 };
const uso = (x: Partial<UsoBruto> = {}): UsoBruto => ({ reciboId: "r1", tokensEntrada: 1000, tokensSaida: 200, tokensRaciocinio: 300, tokensTotal: 1500, tokensCachePrecoProprio: null, ...x });
const perto = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-12, `${a} != ${b}`);
test("Gemini: raciocínio é somado; omitido só vale zero se o total fechar", () => {
  perto(avaliarRecibo("gemini", uso(), preco).custoUsd, 0.006);
  const parcial = avaliarRecibo("gemini", uso({ tokensRaciocinio: null }), preco);
  assert.equal(parcial.estado, "incompleto"); assert.equal(parcial.custoUsd, null); perto(parcial.custoMinimoUsd, 0.003);
  assert.equal(avaliarRecibo("gemini", uso({ tokensRaciocinio: null, tokensTotal: 1200 }), preco).estado, "completo");
  assert.equal(avaliarRecibo("gemini", uso({ tokensTotal: null }), preco).estado, "incompleto");
});
test("OpenAI: raciocínio já está na saída e não é cobrado duas vezes", () => {
  perto(avaliarRecibo("openai", uso({ tokensSaida: 500, tokensTotal: 1500 }), preco).custoUsd, 0.006);
  assert.equal(avaliarRecibo("openai", uso({ tokensSaida: 200, tokensRaciocinio: 300, tokensTotal: 1200 }), preco).estado, "incompleto");
  assert.equal(avaliarRecibo("openai", uso({ tokensSaida: 500, tokensCachePrecoProprio: 40 }), preco).estado, "incompleto");
});
test("Anthropic: cache fora da entrada não pode sumir", () => {
  const a = (tokensCachePrecoProprio?: number | null) => avaliarRecibo("anthropic", { reciboId: "r", tokensEntrada: 1000, tokensSaida: 500, tokensRaciocinio: null, tokensTotal: null, ...(tokensCachePrecoProprio === undefined ? {} : { tokensCachePrecoProprio }) }, preco);
  perto(a(null).custoUsd, 0.006); assert.equal(a(0).estado, "completo"); assert.equal(a(50).estado, "incompleto"); assert.equal(a().estado, "incompleto");
});
test("recibo ausente, sem id, contagem ou preço inválidos: incompleto", () => {
  assert.equal(avaliarRecibo("openai", null, preco).estado, "incompleto");
  for (const x of [{ reciboId: null }, { tokensEntrada: null }, { tokensSaida: NaN }, { tokensEntrada: -1 }, { tokensSaida: 1.5 }]) assert.equal(avaliarRecibo("gemini", uso(x), preco).estado, "incompleto");
  assert.equal(avaliarRecibo("gemini", uso(), { entradaUsdMtok: NaN, saidaUsdMtok: 1 }).estado, "incompleto");
});
test("liquidação: completo paga o real; incompleto mantém a reserva; excedente aparece e bloqueia", () => {
  const ok = liquidarReserva(0.01, avaliarRecibo("gemini", uso(), preco)); perto(ok.pagoUsd, 0.006); perto(ok.liberarUsd, 0.004); assert.equal(ok.manterReservadoUsd, 0);
  assert.deepEqual(liquidarReserva(0.01, avaliarRecibo("gemini", uso({ tokensRaciocinio: null }), preco)), { pagoUsd: 0, manterReservadoUsd: 0.01, liberarUsd: 0, excedenteUsd: 0, bloquearNovasChamadas: false });
  const estouro = liquidarReserva(0.004, avaliarRecibo("gemini", uso(), preco)); perto(estouro.pagoUsd, 0.006); assert.equal(estouro.bloquearNovasChamadas, true);
  assert.equal(liquidarReserva(0.001, avaliarRecibo("gemini", uso({ tokensRaciocinio: null }), preco)).manterReservadoUsd, 0.003);
  assert.throws(() => liquidarReserva(NaN, avaliarRecibo("gemini", uso(), preco)));
});

