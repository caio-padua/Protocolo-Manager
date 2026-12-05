import { describe, it, expect } from "vitest";
import { selectClinicalDocuments } from "../lib/clinical-document-selection";
import { combinarCamadas, montarMenuNumerado, montarTecladoTelegram, resolverOpcaoNumerada, resolverCallbackTelegram, resolverPorAlias, type AcaoMenu } from "../lib/atendimento-acoes";
import { normalizarDataNota, descreverSelecao } from "../lib/atendimento-catalogo-documental";

const d = (documentType: string, documentId: number, issuedAt: string, label = "x") => ({ documentType, documentId, issuedAt, label });
const docs = [
  d("prescricao", 3, "2026-11-20"), d("prescricao", 2, "2026-10-10"), d("prescricao", 1, "2026-09-01"),
  d("protocolo", 9, "2026-11-01"), d("protocolo", 8, "2026-08-01"), d("nota_fiscal", 5, "2026-11-25", "NFS-e nº 77"),
];

describe("seleção documental: último, penúltimo, antepenúltimo, intervalo, nota fiscal", () => {
  it("último / penúltimo / antepenúltimo por tipo", () => {
    expect(selectClinicalDocuments(docs, "segunda via da última receita").map((x) => x.documentId)).toEqual([3]);
    expect(selectClinicalDocuments(docs, "minha penúltima receita").map((x) => x.documentId)).toEqual([2]);
    expect(selectClinicalDocuments(docs, "a antepenúltima fórmula").map((x) => x.documentId)).toEqual([1]);
    expect(selectClinicalDocuments(docs, "penúltimo protocolo").map((x) => x.documentId)).toEqual([8]);
  });
  it("posição inexistente não inventa documento", () => {
    expect(selectClinicalDocuments(docs, "antepenúltimo protocolo")).toEqual([]);
  });
  it("intervalo de datas", () => {
    expect(selectClinicalDocuments(docs, "receitas entre 01/10/2026 e 30/11/2026").map((x) => x.documentId).sort()).toEqual([2, 3]);
  });
  it("data exata continua funcionando", () => {
    expect(selectClinicalDocuments(docs, "receita de 10/10/2026").map((x) => x.documentId)).toEqual([2]);
  });
  it("nota fiscal é reconhecida", () => {
    expect(selectClinicalDocuments(docs, "preciso da nota fiscal").map((x) => x.documentId)).toEqual([5]);
  });
  it("descrição esperada não inventa arquivo quando nada corresponde", () => {
    expect(descreverSelecao([], "última receita").descricao).toContain("encaminhar para a equipe");
    expect(descreverSelecao(docs as never, "última receita").descricao).toContain("20/11/2026");
  });
  it("datas de nota em formatos distintos", () => {
    expect(normalizarDataNota("2026-11-25T10:00:00Z")).toBe("2026-11-25");
    expect(normalizarDataNota("25/11/2026")).toBe("2026-11-25");
    expect(normalizarDataNota("ontem")).toBeNull();
  });
});

const a = (codigo: string, escopo: AcaoMenu["escopo"], extra: Partial<AcaoMenu> = {}): AcaoMenu => ({
  codigo, rotulo: codigo, aliases: [], tipoAcao: "texto", parametros: {}, ordem: 10, ativo: true, escopo, ...extra });

describe("menu de ações: herança e resolução", () => {
  it("clínica vence segmento que vence global; inativa remove a herdada", () => {
    const r = combinarCamadas([a("x", "global", { rotulo: "G" }), a("x", "segmento", { rotulo: "S" }), a("x", "clinica", { rotulo: "C" }),
      a("y", "global"), a("y", "clinica", { ativo: false }), a("z", "segmento", { rotulo: "Z", ordem: 5 })]);
    expect(r.map((x) => [x.codigo, x.rotulo])).toEqual([["z", "Z"], ["x", "C"]]);
  });
  it("Telegram: callback estável; WhatsApp: opção numerada resolve a ação exata", () => {
    const acoes = [a("segunda_via", "global", { rotulo: "Segunda via" }), a("endereco", "global", { rotulo: "Endereço" })];
    expect(montarTecladoTelegram(acoes).inline_keyboard[1][0].callback_data).toBe("ac:endereco");
    expect(resolverCallbackTelegram("ac:endereco", acoes)?.codigo).toBe("endereco");
    expect(resolverCallbackTelegram("ac:inexistente", acoes)).toBeNull();
    expect(montarMenuNumerado(acoes, "Menu")).toContain("2. Endereço");
    expect(resolverOpcaoNumerada("2", acoes)?.codigo).toBe("endereco");
    expect(resolverOpcaoNumerada("opção 1.", acoes)?.codigo).toBe("segunda_via");
    expect(resolverOpcaoNumerada("7", acoes)).toBeNull();
    expect(resolverOpcaoNumerada("quero 2 receitas", acoes)).toBeNull();
  });
  it("alias exato resolve; sem correspondência vai para humano (null)", () => {
    const acoes = [a("nf", "global", { rotulo: "Nota fiscal", aliases: ["nfse"] })];
    expect(resolverPorAlias("NFSE!", acoes)?.codigo).toBe("nf");
    expect(resolverPorAlias("blablabla", acoes)).toBeNull();
  });
});

import { filtrarPorHabilitacao, resolverExecucaoAcao } from "../lib/atendimento-acoes";
describe("biblioteca por herança e isolamento de segmento", () => {
  const lib = [a("endereco", "global"), a("odonto_x", "segmento", { escopoRef: "odontologia" }), a("fisio_x", "segmento", { escopoRef: "fisioterapia" }),
    a("fisio_pelve", "especialidade", { escopoRef: "fisioterapia/pelvica" }), a("minha", "clinica", { escopoRef: "5" })];
  it("odontologia não aparece para clínica só de fisioterapia", () => {
    const r = filtrarPorHabilitacao(lib, { segmentos: ["fisioterapia"], especialidades: [] }).map((x) => x.codigo);
    expect(r).toEqual(["endereco", "fisio_x", "minha"]);
  });
  it("clínica multidisciplinar usa os dois segmentos e a especialidade habilitada", () => {
    const r = filtrarPorHabilitacao(lib, { segmentos: ["odontologia", "fisioterapia"], especialidades: ["fisioterapia/pelvica"] }).map((x) => x.codigo);
    expect(r).toEqual(["endereco", "odonto_x", "fisio_x", "fisio_pelve", "minha"]);
  });
  it("módulo não implementado (PAXCARE Nutrition/Fit) nunca finge resposta", () => {
    expect(resolverExecucaoAcao(a("n", "segmento", { tipoAcao: "modulo", parametros: { modulo: "paxcare_inexistente" } }))).toEqual({ executavel: false, motivo: "modulo_paxcare_inexistente_nao_implementado" });
    expect(resolverExecucaoAcao(a("d", "global")).executavel).toBe(true);
  });
});

import { ROTULO_SEGMENTO, ROTULO_MODULO, INTEGRACAO_SEGMENTO } from "../lib/atendimento-acoes";
describe("nomes comerciais x identificadores técnicos", () => {
  it("rótulos aprovados e ids técnicos preservados", () => {
    expect(ROTULO_SEGMENTO.nutricao).toBe("PAXCARE – Nutrição");
    expect(ROTULO_SEGMENTO.personal_trainer).toBe("PAXCARE Personal Trainer");
    expect(ROTULO_MODULO[INTEGRACAO_SEGMENTO.nutricao!.modulo]).toBe("PAXCARE – Nutrição");
    expect(ROTULO_MODULO[INTEGRACAO_SEGMENTO.personal_trainer!.modulo]).toBe("PAXCARE Personal Trainer");
    expect(JSON.stringify(ROTULO_MODULO)).not.toMatch(/Nutrition|Fit/);
  });
});

import forge from "node-forge";
import { PDFDocument } from "pdf-lib";
import { runWithDoctorCertificate } from "../lib/cert-source";
import { assinarPdfBytes } from "../lib/plano-prescricao-pdf";
describe("assinatura do plano com certificado do médico (sintético)", () => {
  it("assina com o certificado do contexto e deixa a marca de assinatura no PDF", async () => {
    const par = forge.pki.rsa.generateKeyPair(2048);
    const c = forge.pki.createCertificate();
    c.publicKey = par.publicKey; c.serialNumber = "1";
    c.validity.notBefore = new Date("2020-01-01"); c.validity.notAfter = new Date("2040-01-01");
    c.setSubject([{ name: "commonName", value: "MEDICO SINTETICO" }]); c.setIssuer(c.subject.attributes);
    c.sign(par.privateKey, forge.md.sha256.create());
    const senha = "sintetica-somente-teste";
    const buffer = Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(par.privateKey, [c], senha, { algorithm: "3des" })).getBytes(), "binary");
    const d = await PDFDocument.create(); d.addPage([300, 300]);
    const original = Buffer.from(await d.save());
    const assinado = await runWithDoctorCertificate({ buffer, password: senha }, () => assinarPdfBytes(original, "MEDICO SINTETICO", "teste"));
    expect(assinado.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(assinado.toString("latin1")).toContain("/ByteRange");
    expect(assinado.length).toBeGreaterThan(original.length);
  }, 60000);
});
