import { describe, expect, it } from "vitest";
import { avaliarPoliticaVoice, type EvidenciasVoice } from "../lib/cam-voice-politica";

const autorizado = (): EvidenciasVoice => ({
  empresaId: 1, clienteId: 2, ambiente: "teste", instanteMs: 1000, licencaUnicaConfirmada: true,
  operacaoVoz: "transcricao",
  provedorVoz: "groq", provedorExpressividade: "hume",
  licenca: { empresaId: 1, ambiente: "teste", nivel: "voice_plus", status: "ativa", inicioMs: 900, fimMs: 1100 },
  vozAtiva: true, expressividadeAtiva: true, privacidadeVozAprovada: true, privacidadeExpressividadeAprovada: true,
  consentimentos: [
    { empresaId: 1, clienteId: 2, ambiente: "teste", provedor: "groq", finalidade: "transcricao", status: "ativo", inicioMs: 900, fimMs: null },
    { empresaId: 1, clienteId: 2, ambiente: "teste", provedor: "hume", finalidade: "expressividade", status: "ativo", inicioMs: 900, fimMs: 1100 },
  ],
});

describe("política isolada de CAM Voice", () => {
  it("Voice Plus exige todas as evidências e inclui voz", () => {
    expect(avaliarPoliticaVoice("voz", autorizado())).toEqual({ permitido: true });
    expect(avaliarPoliticaVoice("expressividade", autorizado())).toEqual({ permitido: true });
  });
  it("voz básica nunca habilita expressividade", () => {
    const e = autorizado(); e.licenca!.nivel = "voice";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: true });
    expect(avaliarPoliticaVoice("expressividade", e)).toEqual({ permitido: false, motivo: "LICENCA_INDISPONIVEL" });
  });
  it.each(["texto", "suspensa", "cancelada", "outra", "futura", "expirada", "ausente"] as const)
  ("recusa licença %s", caso => {
    const e = autorizado();
    if (caso === "texto") e.licenca!.nivel = "texto";
    if (caso === "suspensa" || caso === "cancelada") e.licenca!.status = caso;
    if (caso === "outra") e.licenca!.empresaId = 9;
    if (caso === "futura") e.licenca!.inicioMs = 1001;
    if (caso === "expirada") e.licenca!.fimMs = 1000;
    if (caso === "ausente") e.licenca = null;
    expect(avaliarPoliticaVoice("expressividade", e)).toEqual({ permitido: false, motivo: "LICENCA_INDISPONIVEL" });
  });
  it.each(["voz", "expressividade"] as const)("recusa interruptor %s desligado", qual => {
    const e = autorizado();
    if (qual === "voz") e.vozAtiva = false; else e.expressividadeAtiva = false;
    expect(avaliarPoliticaVoice("expressividade", e)).toEqual({ permitido: false, motivo: "RECURSO_DESATIVADO" });
  });
  it.each(["voz", "expressividade"] as const)("recusa privacidade de %s não aprovada", qual => {
    const e = autorizado();
    if (qual === "voz") e.privacidadeVozAprovada = false; else e.privacidadeExpressividadeAprovada = false;
    expect(avaliarPoliticaVoice("expressividade", e)).toEqual({ permitido: false, motivo: "PRIVACIDADE_NAO_APROVADA" });
  });
  it.each(["revogado", "outra-clinica", "outro-cliente", "expirado", "futuro", "ausente"] as const)
  ("recusa consentimento de expressividade %s", caso => {
    const e = autorizado(); const c = e.consentimentos[1]!;
    if (caso === "revogado") c.status = "revogado";
    if (caso === "outra-clinica") c.empresaId = 8;
    if (caso === "outro-cliente") c.clienteId = 8;
    if (caso === "expirado") c.fimMs = 1000;
    if (caso === "futuro") c.inicioMs = 1001;
    if (caso === "ausente") e.consentimentos.pop();
    expect(avaliarPoliticaVoice("expressividade", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
  });
  it("consentimento de voz é necessário mesmo quando o Plus tem consentimento", () => {
    const e = autorizado(); e.consentimentos[0]!.status = "revogado";
    expect(avaliarPoliticaVoice("expressividade", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
  });
  it("não ignora revogação diante de consentimentos ambíguos", () => {
    const e = autorizado();
    e.consentimentos.push({ ...e.consentimentos[1]!, status: "revogado" });
    expect(avaliarPoliticaVoice("expressividade", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
  });
  it("recusa identidades e datas inválidas", () => {
    const e = autorizado(); e.clienteId = 0;
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "EVIDENCIA_INVALIDA" });
    e.clienteId = 2; e.instanteMs = NaN;
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "EVIDENCIA_INVALIDA" });
  });
  it("recusa licenças ambíguas, ambiente real e licença de outro ambiente", () => {
    const e = autorizado(); e.licencaUnicaConfirmada = false;
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "LICENCA_INDISPONIVEL" });
    e.licencaUnicaConfirmada = true; e.licenca!.ambiente = "real";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "LICENCA_INDISPONIVEL" });
    e.ambiente = "real";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "AMBIENTE_REAL_BLOQUEADO" });
  });
  it("não transfere consentimento entre fornecedores ou ambientes", () => {
    const e = autorizado(); e.consentimentos[0]!.provedor = "outro";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
    e.consentimentos[0]!.provedor = "groq"; e.consentimentos[0]!.ambiente = "real";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
  });
  it("não transfere consentimento de transcrição para síntese", () => {
    const e = autorizado(); e.operacaoVoz = "sintese";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
  });
  it("voz básica também exige licença, interruptor, privacidade e consentimento", () => {
    const e = autorizado(); e.licenca!.nivel = "voice";
    e.vozAtiva = false;
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "RECURSO_DESATIVADO" });
    e.vozAtiva = true; e.privacidadeVozAprovada = false;
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "PRIVACIDADE_NAO_APROVADA" });
    e.privacidadeVozAprovada = true; e.consentimentos[0]!.status = "revogado";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
    e.licenca!.status = "suspensa";
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "LICENCA_INDISPONIVEL" });
  });
  it("recusa janelas invertidas, consentimentos duplicados e função inválida", () => {
    const e = autorizado(); e.licenca!.fimMs = e.licenca!.inicioMs;
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "LICENCA_INDISPONIVEL" });
    e.licenca!.fimMs = 1100; e.consentimentos.push({ ...e.consentimentos[0]! });
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "CONSENTIMENTO_AUSENTE" });
    expect(avaliarPoliticaVoice("invalida" as never, e)).toEqual({ permitido: false, motivo: "EVIDENCIA_INVALIDA" });
    e.empresaId = 0;
    expect(avaliarPoliticaVoice("voz", e)).toEqual({ permitido: false, motivo: "EVIDENCIA_INVALIDA" });
  });
});
