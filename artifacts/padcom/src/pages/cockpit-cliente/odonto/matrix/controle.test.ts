import { describe, expect, it } from "vitest";
import { regioesReveladas, COLUNAS_VARREDURA } from "./varredura";
import { descreverBotao, ESTADO_INICIAL, ROTULO_BOTAO_PRINCIPAL } from "./MatrixControle";

describe("MATRIX • varredura (determinístico, sem tela)", () => {
  it("0% não revela nada; 100% revela tudo", () => {
    expect(regioesReveladas(0, 480, 240)).toEqual([]);
    expect(regioesReveladas(100, 480, 240)).toEqual([{ x: 0, y: 0, w: 480, h: 240 }]);
    expect(regioesReveladas(250, 480, 240)).toEqual([{ x: 0, y: 0, w: 480, h: 240 }]);
    expect(regioesReveladas(-5, 480, 240)).toEqual([]);
  });
  it("revela da esquerda para a direita e, dentro da coluna atual, de cima para baixo", () => {
    const L = 480 / COLUNAS_VARREDURA;
    // 50% = 12 colunas cheias, sem coluna parcial
    expect(regioesReveladas(50, 480, 240)).toEqual([{ x: 0, y: 0, w: 12 * L, h: 240 }]);
    // 50% + meia coluna: coluna 12 preenchida até a metade da altura
    const p = ((12.5) / COLUNAS_VARREDURA) * 100;
    const r = regioesReveladas(p, 480, 240);
    expect(r).toHaveLength(2);
    expect(r[0]).toEqual({ x: 0, y: 0, w: 12 * L, h: 240 });
    expect(r[1]!.x).toBeCloseTo(12 * L); expect(r[1]!.y).toBe(0); expect(r[1]!.h).toBeCloseTo(120);
  });
  it("é monotônica: mais trabalho nunca revela menos área", () => {
    const area = (p: number) => regioesReveladas(p, 480, 240).reduce((s, r) => s + r.w * r.h, 0);
    let ant = -1;
    for (let p = 0; p <= 100; p += 0.7) { const a = area(p); expect(a).toBeGreaterThanOrEqual(ant); ant = a; }
  });
});

describe("MATRIX • três estados do botão principal (semântico)", () => {
  it("texto oficial exato", () => {
    expect(ROTULO_BOTAO_PRINCIPAL).toBe("RECONSTRUIR MINHA ARCADA • PAX MATRIX 6D");
  });
  it("sem exame: desabilitado e explica por quê", () => {
    const d = descreverBotao(false, ESTADO_INICIAL);
    expect(d.estado).toBe("sem_exame"); expect(d.habilitado).toBe(false); expect(d.dica).toMatch(/Abra um exame/);
  });
  it("com exame e nada feito: EXECUTAR", () => {
    const d = descreverBotao(true, ESTADO_INICIAL);
    expect(d.estado).toBe("executar"); expect(d.habilitado).toBe(true); expect(d.rotulo).toBe(ROTULO_BOTAO_PRINCIPAL);
  });
  it("executando: não permite disparar de novo", () => {
    const d = descreverBotao(true, { ligado: true, exibindo: true, fase: "executando", reverToken: 0 });
    expect(d.estado).toBe("executando"); expect(d.habilitado).toBe(false);
  });
  it("resultado guardado mas escondido: ABRIR RESULTADO EXISTENTE, sem nova execução", () => {
    const d = descreverBotao(true, { ligado: true, exibindo: false, fase: "pronto", reverToken: 0 });
    expect(d.estado).toBe("existente"); expect(d.rotulo).toMatch(/EXISTENTE/); expect(d.dica).toMatch(/sem executar de novo/);
  });
  it("resultado exibido: botão principal não refaz o trabalho", () => {
    const d = descreverBotao(true, { ligado: true, exibindo: true, fase: "pronto", reverToken: 2 });
    expect(d.estado).toBe("pronto_exibindo"); expect(d.habilitado).toBe(false);
  });
});
