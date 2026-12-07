import { describe, it, expect } from "vitest";
import { montarHidratacao, placeholdersAusentes, separarRegistro } from "../lib/cadernos-hidratacao";

const base = {
  protocolo: { titulo: "P", startDate: "2026-01-10", totalSessions: 4, totalValue: 1500, empresaId: 1 },
  cliente: { name: "Fulana Teste", cpf: "000", email: "a@b.c", phone: "1", birthDate: "1990-01-01", empresaId: 1 },
  profissional: { name: "Dr Teste", crm: null, registrationNumber: "123456/SP" },
  empresa: { nome: "Emp", nomeFantasia: "Fantasia", endereco: "Rua A", numero: "1", bairro: "B", cidade: "C", estado: "SP", emailGeral: "x@emp.test" },
  local: null,
  substanciasTexto: "S", viasTexto: "V",
};

describe("montarHidratacao", () => {
  it("usa dados reais e separa CRM/UF", () => {
    const r = montarHidratacao(base);
    expect(r.dados["medico.crm"]).toBe("123456");
    expect(r.dados["medico.uf"]).toBe("SP");
    expect(r.dados["clinica.email"]).toBe("x@emp.test");
    expect(r.dados["clinica.nome"]).toBe("Fantasia");
  });
  it("nunca inventa pagamento, CRM ou UF", () => {
    const r = montarHidratacao({ ...base, profissional: { name: "Dr", crm: null, registrationNumber: null } });
    expect(r.dados["pagamento.metodo"]).toBe("");
    expect(r.dados["medico.crm"]).toBe("");
    expect(r.ausentes).toEqual(expect.arrayContaining(["medico.crm", "medico.uf", "pagamento.metodo"]));
    expect(Object.values(r.dados)).not.toContain("XXXXX");
  });
  it("bloqueia cliente de outra empresa", () => {
    const r = montarHidratacao({ ...base, cliente: { ...base.cliente, empresaId: 2 } });
    expect(r.bloqueios).toContain("cliente_de_outra_empresa");
  });
  it("detecta placeholders sem valor no corpo", () => {
    expect(placeholdersAusentes("{{medico.crm}} {{cliente.nome}}", { "cliente.nome": "A", "medico.crm": "" })).toEqual(["medico.crm"]);
  });
  it("separarRegistro não presume UF", () => {
    expect(separarRegistro("123456")).toEqual({ numero: "123456", uf: "" });
  });
});
