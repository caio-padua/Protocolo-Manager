import { describe, expect, it } from "vitest";
import { MODULOS_PAXMKT, decidirCentral } from "./paxmkt-acesso";

const ok = (json: unknown) => ({ status: 200, json });
const entrada = (contratados: string[]) => ok({
  produto: "PAXMKT",
  submodulos: MODULOS_PAXMKT.map((m) => ({ id: m.id, nome: m.nome, contratado: contratados.includes(m.id), estado: "em_construcao" })),
});

describe("Central PAXMKT: decisão a partir da resposta do servidor (falha fechada)", () => {
  it("os quatro módulos oficiais, nesta ordem", () => {
    expect(MODULOS_PAXMKT.map((m) => m.nome)).toEqual(["PAXTRAFFIC", "PAXLEAD", "PAXCRM", "PAXBRAND"]);
  });
  it("sem licença: bloqueado", () => {
    expect(decidirCentral(ok({ contratado: false, submodulos: [] }), null)).toEqual({ tipo: "bloqueado" });
  });
  it.each([[401], [403], [404], [500], [503]])("licença respondeu %i: erro, nunca liberado", (status) => {
    expect(decidirCentral({ status, json: { contratado: true } }, entrada([])).tipo).toBe("erro");
  });
  it("falha de rede: erro", () => { expect(decidirCentral(null, null).tipo).toBe("erro"); });
  it("corpo malformado ou campo ausente: erro", () => {
    expect(decidirCentral(ok(null), null).tipo).toBe("erro");
    expect(decidirCentral(ok({}), null).tipo).toBe("erro");
    expect(decidirCentral(ok({ contratado: "sim" }), null).tipo).toBe("erro");
  });
  it("contratado mas entrada falhou ou veio inválida: erro", () => {
    expect(decidirCentral(ok({ contratado: true }), null).tipo).toBe("erro");
    expect(decidirCentral({ status: 500, json: null }, null).tipo).toBe("erro");
    expect(decidirCentral(ok({ contratado: true }), ok({ produto: "OUTRO", submodulos: [] })).tipo).toBe("erro");
    expect(decidirCentral(ok({ contratado: true }), ok({ produto: "PAXMKT" })).tipo).toBe("erro");
  });
  it("licença revogada entre as duas chamadas (403 na entrada): volta a bloquear", () => {
    expect(decidirCentral(ok({ contratado: true }), { status: 403, json: null })).toEqual({ tipo: "bloqueado" });
  });
  it("liberado: sempre os quatro; só os da licença marcados; nada além de nome/função/contratado", () => {
    const r = decidirCentral(ok({ contratado: true }), entrada(["paxlead", "paxcrm"]));
    expect(r.tipo).toBe("liberado");
    if (r.tipo !== "liberado") return;
    expect(r.modulos.map((m) => [m.nome, m.contratado])).toEqual([["PAXTRAFFIC", false], ["PAXLEAD", true], ["PAXCRM", true], ["PAXBRAND", false]]);
    expect(Object.keys(r.modulos[0]).sort()).toEqual(["contratado", "funcao", "id", "nome"]);
  });
  it("módulo desconhecido vindo do servidor é ignorado", () => {
    const r = decidirCentral(ok({ contratado: true }), ok({ produto: "PAXMKT", submodulos: [{ id: "inventado", contratado: true }] }));
    expect(r.tipo === "liberado" && r.modulos.every((m) => !m.contratado)).toBe(true);
  });
});
