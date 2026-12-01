import { describe, it, expect } from "vitest";
import { senhaProvisoriaProfissional, senhaProvisoriaCliente } from "@workspace/password-policy";

describe("senhas provisorias", () => {
  it("profissional: ultimo sobrenome + 1234@", () => {
    expect(senhaProvisoriaProfissional("Caio Henrique Fernandes Pádua")).toBe("Padua1234@");
    expect(senhaProvisoriaProfissional("  maria  da SILVA ")).toBe("Silva1234@");
    expect(senhaProvisoriaProfissional("")).toBeNull();
    expect(senhaProvisoriaProfissional(null)).toBeNull();
  });
  it("cliente: seis primeiros digitos do CPF", () => {
    expect(senhaProvisoriaCliente("123.456.789-09")).toBe("123456");
    expect(senhaProvisoriaCliente("1234")).toBeNull();
    expect(senhaProvisoriaCliente(undefined)).toBeNull();
  });
});
