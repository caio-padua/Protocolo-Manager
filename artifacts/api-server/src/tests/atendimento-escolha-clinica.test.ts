import { describe, expect, it } from "vitest";
import { escolherClinica, montarPerguntaClinica, type OpcaoClinicaAtendimento } from "../lib/atendimento-escolha-clinica";

const opcoes: OpcaoClinicaAtendimento[] = [
  { empresaId: 101, nome: "Instituto Alvorada", cnpj: "12345678000195", aliases: ["Clínica Alvorada", "Alvorada"] },
  { empresaId: 102, nome: "Instituto Horizonte", cnpj: "98765432000110", aliases: ["Clínica Horizonte", "Horizonte"] },
];

describe("escolha determinística da clínica", () => {
  it("lista as clínicas com números, símbolo e cadastro de cada uma", () => {
    const mensagem = montarPerguntaClinica(opcoes);
    expect(mensagem).toContain("🏥 1. Instituto Alvorada — CNPJ: 12.345.678/0001-95");
    expect(mensagem).toContain("🏥 2. Instituto Horizonte — CNPJ: 98.765.432/0001-10");
    expect(mensagem.indexOf("1. Instituto")).toBeLessThan(mensagem.indexOf("2. Instituto"));
  });
  it("não inventa cadastro ausente", () => {
    expect(montarPerguntaClinica([{ ...opcoes[0], cnpj: null }])).toContain("CNPJ: não informado");
  });
  it("reconhece nome ou apelido sem diferenciar acento e maiúscula", () => {
    expect(escolherClinica("da clínica alvorada, por favor", opcoes, false)).toEqual({ tipo: "escolhida", empresaId: 101 });
    expect(escolherClinica("Instituto HORIZONTE", opcoes, false)).toEqual({ tipo: "escolhida", empresaId: 102 });
  });
  it("só interpreta número se a lista foi entregue na conversa", () => {
    expect(escolherClinica("2", opcoes, true)).toEqual({ tipo: "escolhida", empresaId: 102 });
    expect(escolherClinica("2", opcoes, false)).toEqual({ tipo: "perguntar" });
    expect(escolherClinica("3", opcoes, true)).toEqual({ tipo: "perguntar" });
  });
  it("pergunta novamente quando dois nomes ou apelidos coincidem", () => {
    const colidindo = [{ ...opcoes[0], aliases: ["central"] }, { ...opcoes[1], aliases: ["central"] }];
    expect(escolherClinica("central", colidindo, true)).toEqual({ tipo: "perguntar" });
    expect(escolherClinica("Alvorada ou Horizonte", opcoes, true)).toEqual({ tipo: "perguntar" });
  });
  it("não confunde trecho de palavra com um apelido", () => {
    expect(escolherClinica("alvoradense", opcoes, false)).toEqual({ tipo: "perguntar" });
  });
});
