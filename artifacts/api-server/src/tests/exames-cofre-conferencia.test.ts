import { describe, expect, it } from "vitest";
import { conferirIdentidade } from "../lib/exames-cofre/conferencia-identidade";
import { resolverRegra, criarSelo, lerSelo } from "../lib/exames-cofre/rigor";

const cli = { clienteNome: "Caio Henrique Fernandes Pádua", clienteCpf: "529.982.247-25", clienteNascimento: "1988-03-07" };
const stl = { nome: "ARCADA SUPERIOR CAIO HENRIQUE FERNANDES PÁDUA.STL" };

describe("conferência no servidor", () => {
  it("rigor nome: confirma só pelo nome do arquivo", () => {
    expect(conferirIdentidade({ ...cli, rigor: "nome", fontes: [stl] }).status).toBe("confirmado");
  });
  it("rigor nome: CPF divergente no PDF reprova", () => {
    const r = conferirIdentidade({ ...cli, rigor: "nome", fontes: [stl, { nome: "pedido.pdf", texto: "CPF 111.444.777-35" }] });
    expect(r.status).toBe("nao_confirmado");
  });
  it("rigor completo: sem CPF e nascimento nos arquivos não confirma", () => {
    const r = conferirIdentidade({ ...cli, rigor: "completo", fontes: [stl] });
    expect(r.status).toBe("nao_confirmado");
    expect(r.motivos.join(" ")).toContain("COMPLETO");
  });
  it("rigor completo: PDF com nome, CPF e nascimento confirma", () => {
    const r = conferirIdentidade({ ...cli, rigor: "completo", fontes: [{ nome: "pedido.pdf", texto: "Paciente: CAIO HENRIQUE FERNANDES PADUA CPF 52998224725 Nasc.: 07/03/88" }] });
    expect(r.status).toBe("confirmado");
    expect(r.nascimentoNoArquivo).toBe("07/03/1988");
    expect(r.cpfNoArquivo).toBe("529.982.247-25");
  });
  it("aceita nascimento por extenso e com ano de 4 dígitos", () => {
    const t = "Caio Henrique Fernandes Pádua, nascido em 7 de março de 1988, CPF 529.982.247-25";
    expect(conferirIdentidade({ ...cli, rigor: "completo", fontes: [{ nome: "x.pdf", texto: t }] }).status).toBe("confirmado");
  });
  it("só o ano vira evidência parcial e não satisfaz o rigor completo", () => {
    const r = conferirIdentidade({ ...cli, rigor: "completo", fontes: [{ nome: "x.pdf", texto: "Caio Henrique Fernandes Pádua 529.982.247-25 nascido em 1988" }] });
    expect(r.status).toBe("nao_confirmado");
    expect(r.nascimentoParcial).toBe("ano 1988 (parcial)");
  });
  it("nome incompleto não confirma", () => {
    expect(conferirIdentidade({ ...cli, rigor: "nome", fontes: [{ nome: "CAIO_HENRIQUE_FERNANDES.zip" }] }).status).toBe("nao_confirmado");
  });
});

describe("regra e selo", () => {
  const g = (rigor: "nome" | "completo", forcado: boolean) => ({ escopo: "global", empresa_id: null, rigor, forcado });
  const e = (rigor: "nome" | "completo") => ({ escopo: "empresa", empresa_id: 5, rigor, forcado: false });
  it("CEO forçado vence a clínica", () => expect(resolverRegra([g("completo", true), e("nome")])).toEqual({ rigor: "completo", origem: "ceo" }));
  it("sem forçar, vale a clínica", () => expect(resolverRegra([g("completo", false), e("nome")])).toEqual({ rigor: "nome", origem: "empresa" }));
  it("sem clínica, vale o padrão do CEO", () => expect(resolverRegra([g("completo", false)]).origem).toBe("padrao_ceo"));
  it("sem nada, rigor nome", () => expect(resolverRegra([])).toEqual({ rigor: "nome", origem: "padrao" }));
  it("selo adulterado ou vencido é recusado", () => {
    const base = { clientId: 1, perfil: "odontologico" as const, grupo: "g", status: "confirmado" as const, rigor: "nome" as const, consentimentoId: 3 };
    const ok = criarSelo({ ...base, exp: Date.now() + 60000 });
    expect(lerSelo(ok)?.clientId).toBe(1);
    expect(lerSelo(criarSelo({ ...base, exp: Date.now() - 1 }))).toBeNull();
    expect(lerSelo(Buffer.from(Buffer.from(ok, "base64url").toString().replace("|confirmado|", "|nao_confirmado|")).toString("base64url"))).toBeNull();
  });
});
