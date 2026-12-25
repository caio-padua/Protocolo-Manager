import { describe, expect, it } from "vitest";
import { extrairJson, repararFechamentosSobrando } from "../lib/odonto-ia/estudo-real-e1";
describe("reparo sintático de fechamento sobrando", () => {
  it("determinístico: remove o } a mais e preserva todos os valores", () => {
    const ruim = '{"a":[{"x":1,"j":{"c":"texto } com chave"}}},{"x":2}],"b":"ok"}';
    expect(() => extrairJson(ruim)).toThrow();
    const r = repararFechamentosSobrando(ruim); expect(r.removidos).toBe(1);
    expect(extrairJson(r.texto)).toEqual({ a: [{ x: 1, j: { c: "texto } com chave" } }, { x: 2 }], b: "ok" });
  });
  it("determinístico: JSON já válido não muda e chaves dentro de texto não contam", () => {
    const ok = '{"a":"}{]","b":[1,2]}'; const r = repararFechamentosSobrando(ok); expect(r.removidos).toBe(0); expect(r.texto).toBe(ok);
  });
  it("determinístico: aspas escapadas dentro de texto não quebram o leitor", () => {
    const t = '{"a":"diz \\"}\\" aqui","b":{"c":1}}}'; const r = repararFechamentosSobrando(t); expect(r.removidos).toBe(1); expect(extrairJson(r.texto)).toEqual({ a: 'diz "}" aqui', b: { c: 1 } });
  });
  it("semântico: sem fechamento sobrando o texto truncado continua inválido (nada é inventado)", () => {
    const r = repararFechamentosSobrando('{"a":[1,2'); expect(r.removidos).toBe(0); expect(() => extrairJson(r.texto)).toThrow();
  });
});
