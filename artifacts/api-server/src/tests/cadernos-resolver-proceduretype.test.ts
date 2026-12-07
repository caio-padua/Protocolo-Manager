/**
 * cadernos-resolver-proceduretype.test.ts
 *
 * Confirma que CIMP (implante) e CINC (GLP-1) são detectados corretamente
 * pelo resolverCodigosCadernos mesmo quando procedureType vem de fallback do
 * banco (campo ausente no body da requisição).
 *
 * Este é o teste de regressão para a Task #193:
 *   - A tela de entrega do protocolo nem sempre envia `procedureType` no body.
 *   - O backend busca o valor do banco e passa como fallback ao resolver.
 *   - Sem o fallback, Testosterona pellet não geraria CIMP e o caderno de
 *     implante ficaria de fora.
 */

import { describe, it, expect } from "vitest";
import { resolverCodigosCadernos } from "../lib/cadernos-resolver";

// ---------------------------------------------------------------------------
// CIMP — Implante / Pellet
// ---------------------------------------------------------------------------

describe("resolverCodigosCadernos — CIMP (implante)", () => {
  it("inclui CIMP quando procedureType='implant' está presente (simulando fallback do banco)", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Testosterona Pellet", procedureType: "implant", via: "SC" },
    ]);
    expect(codigos.has("CIMP")).toBe(true);
  });

  it("inclui CIMP quando a via contém 'pellet' mesmo sem procedureType", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Testosterona Pellet", procedureType: null, via: "Pellet subcutâneo" },
    ]);
    expect(codigos.has("CIMP")).toBe(true);
  });

  it("inclui CIMP quando a via contém 'implant' mesmo sem procedureType", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Testosterona Pellet", procedureType: null, via: "Implante SC" },
    ]);
    expect(codigos.has("CIMP")).toBe(true);
  });

  it("inclui CIMP para 'Testosterona Pellet' via SC sem procedureType (nome identifica o implante)", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Testosterona Pellet", procedureType: null, via: "SC" },
    ]);
    expect(codigos.has("CIMP")).toBe(true);
  });

  it("inclui CIMP para mistura onde só uma substância é implante", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Vitamina C",          procedureType: "iv",      via: "IV" },
      { nome: "Testosterona Pellet", procedureType: "implant", via: "SC" },
    ]);
    expect(codigos.has("CIMP")).toBe(true);
    expect(codigos.has("CEND")).toBe(true); // IV também detectado
  });
});

// ---------------------------------------------------------------------------
// CINC — GLP-1 / Incretinas
// ---------------------------------------------------------------------------

describe("resolverCodigosCadernos — CINC (GLP-1)", () => {
  it("inclui CINC para Tirzepatida (detecção por nome, sem procedureType)", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Tirzepatida", procedureType: null, via: "SC" },
    ]);
    expect(codigos.has("CINC")).toBe(true);
    expect(codigos.has("CSUB")).toBe(true); // GLP-1 também exige CSUB
  });

  it("inclui CINC para Semaglutida", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Semaglutida 0,5 mg", procedureType: null, via: "SC" },
    ]);
    expect(codigos.has("CINC")).toBe(true);
  });

  it("inclui CINC para Liraglutida", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Liraglutida", procedureType: null, via: "SC" },
    ]);
    expect(codigos.has("CINC")).toBe(true);
  });

  it("NÃO inclui CINC para Coenzima Q10 (substância comum sem GLP-1)", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Coenzima Q10", procedureType: "iv", via: "IV" },
    ]);
    expect(codigos.has("CINC")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Base obrigatória — sempre presente independente do protocolo
// ---------------------------------------------------------------------------

describe("resolverCodigosCadernos — base obrigatória", () => {
  it("inclui CGLO, TCLE, CLGPD, RAS-JUR para qualquer protocolo", () => {
    const { codigos } = resolverCodigosCadernos([
      { nome: "Coenzima Q10", procedureType: "iv", via: "IV" },
    ]);
    expect(codigos.has("CGLO")).toBe(true);
    expect(codigos.has("TCLE")).toBe(true);
    expect(codigos.has("CLGPD")).toBe(true);
    expect(codigos.has("RAS-JUR")).toBe(true);
  });
});

describe("resolverCodigosCadernos — vias abreviadas e revisão humana", () => {
  it("IV abreviada sem tipo seleciona CEND", () => {
    const r = resolverCodigosCadernos([{ nome: "Vitamina C", via: "IV" }]);
    expect(r.codigos.has("CEND")).toBe(true);
    expect(r.revisao).toEqual([]);
  });
  it("EV e viaCadastro do cadastro também valem", () => {
    expect(resolverCodigosCadernos([{ nome: "X", via: "EV" }]).codigos.has("CEND")).toBe(true);
    expect(resolverCodigosCadernos([{ nome: "X", viaCadastro: "IM" }]).codigos.has("CIMU")).toBe(true);
  });
  it("SC abreviada ativa hasSC e CFOR", () => {
    const r = resolverCodigosCadernos([{ nome: "Fórmula", via: "SC" }]);
    expect(r.hasSC).toBe(true);
    expect(r.codigos.has("CFOR")).toBe(true);
  });
  it("sigla só vale como palavra inteira", () => {
    const r = resolverCodigosCadernos([{ nome: "Y", via: "Misc" }]);
    expect(r.hasSC).toBe(false);
    expect(r.revisao[0]?.motivo).toBe("via_nao_identificada");
  });
  it("sem nenhuma via: não presume consentimento e pede revisão", () => {
    const r = resolverCodigosCadernos([{ nome: "Coenzima Q10" }]);
    expect(r.codigos.has("CEND")).toBe(false);
    expect(r.codigos.has("CIMU")).toBe(false);
    expect(r.revisao).toHaveLength(1);
  });
  it("tipo e via em conflito pedem revisão", () => {
    const r = resolverCodigosCadernos([{ nome: "Z", procedureType: "iv", via: "IM" }]);
    expect(r.revisao[0]?.motivo).toBe("via_divergente");
  });
  it("implante com via SC não é conflito", () => {
    const r = resolverCodigosCadernos([{ nome: "Pellet", procedureType: "implant", via: "SC" }]);
    expect(r.revisao).toEqual([]);
  });
  it("acentos e Tirzepatida sem tipo mantêm CINC/CSUB", () => {
    const r = resolverCodigosCadernos([{ nome: "TIRZEPATÍDA", via: "Subcutânea" }]);
    expect(r.codigos.has("CINC")).toBe(true);
    expect(r.codigos.has("CSUB")).toBe(true);
  });
});
