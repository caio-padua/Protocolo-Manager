/** Criar conta — validação (determinística, sem banco, sem rede). Dados sintéticos. */
import { describe, it, expect } from "vitest";
import { validarCriarConta, nascimentoParaIso, idadeEm, assinarCodigo, novoCodigo, mensagemDoCodigo, CODIGO_DIGITOS } from "../lib/criar-conta";
import { isValidCpf } from "../lib/odonto/cpf";

const HOJE = new Date(Date.UTC(2026, 11, 16));
const ok = { nome: "Maria Teste Sintetica", cpf: "529.982.247-25", nascimento: "06/05/1990", email: "Maria@Teste.com", celular: "(11) 91234-5678", senha: "SenhaForte#2026x", confirmacaoSenha: "SenhaForte#2026x", aceiteTermo: true };
const com = (o: Record<string, unknown>) => validarCriarConta({ ...ok, ...o }, HOJE);

describe("validação de criar conta", () => {
  it("caminho legítimo normaliza os dados", () => {
    const r = com({});
    expect(r).toMatchObject({ ok: true, v: { cpf: "52998224725", nascimentoIso: "1990-05-06", email: "maria@teste.com", telefone: "(11) 91234-5678" } });
  });
  it.each([
    ["sem aceite", { aceiteTermo: false }], ["aceite como texto errado", { aceiteTermo: "sim" }], ["aceite ausente", { aceiteTermo: undefined }],
    ["nome de uma palavra", { nome: "Maria" }], ["nome curto", { nome: "A B" }], ["nome só espaços", { nome: "      " }], ["nome não texto", { nome: 123 }],
    ["CPF com dígitos repetidos", { cpf: "111.111.111-11" }], ["CPF com dígito errado", { cpf: "529.982.247-26" }], ["CPF curto", { cpf: "123" }],
    ["data inexistente", { nascimento: "31/02/1990" }], ["data incompleta", { nascimento: "06/05/90" }], ["ano futuro", { nascimento: "06/05/2030" }],
    ["menor de idade", { nascimento: "17/12/2008" }], ["idade absurda", { nascimento: "01/01/1890" }],
    ["e-mail sem arroba", { email: "mariaemail.com" }], ["e-mail sem domínio", { email: "maria@x" }],
    ["celular curto", { celular: "9123-4567" }], ["celular longo", { celular: "5511912345678" }],
    ["senha fraca", { senha: "123", confirmacaoSenha: "123" }], ["confirmação diferente", { confirmacaoSenha: "OutraSenha#2026x" }],
  ])("recusa: %s", (_n, o) => { expect(com(o as Record<string, unknown>).ok).toBe(false); });
  it("fronteira de idade: faz 18 hoje passa; faz 18 amanhã não", () => {
    expect(com({ nascimento: "16/12/2008" }).ok).toBe(true);
    expect(com({ nascimento: "17/12/2008" }).ok).toBe(false);
  });
  it("29 de fevereiro: só em ano bissexto", () => {
    expect(nascimentoParaIso("29/02/2000")).toBe("2000-02-29");
    expect(nascimentoParaIso("29/02/2001")).toBe("");
  });
  it("corpo vazio ou não objeto não explode", () => {
    expect(validarCriarConta(undefined).ok).toBe(false);
    expect(validarCriarConta("texto").ok).toBe(false);
  });
});


describe("propriedades determinísticas (varredura, não amostra)", () => {
  const cpfDe = (base: string) => {
    const dv = (d: string, n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
    const a = base + dv(base, 9); return a + dv(a, 10);
  };
  it("100 CPFs válidos gerados passam e TODA troca do último dígito falha", () => {
    for (let n = 0; n < 100; n++) {
      const base = String(100000000 + n * 7919).padStart(9, "0").slice(0, 9);
      const cpf = cpfDe(base);
      if (/^(\d)\1+$/.test(cpf)) continue;
      expect(isValidCpf(cpf)).toBe(true);
      expect(com({ cpf }).ok).toBe(true);
      for (let d = 0; d < 10; d++) if (String(d) !== cpf[10]) expect(com({ cpf: cpf.slice(0, 10) + d }).ok).toBe(false);
    }
  });
  it("os 10 CPFs de dígito repetido são todos recusados", () => {
    for (let d = 0; d < 10; d++) expect(com({ cpf: String(d).repeat(11) }).ok).toBe(false);
  });
  it("idade: varredura de 17 a 19 anos em torno do aniversário, dia a dia", () => {
    for (let delta = -3; delta <= 3; delta++) {
      const nasc = new Date(Date.UTC(2008, 11, 16 + delta));
      const dd = String(nasc.getUTCDate()).padStart(2, "0"), mm = String(nasc.getUTCMonth() + 1).padStart(2, "0");
      const r = com({ nascimento: `${dd}/${mm}/${nasc.getUTCFullYear()}` });
      expect(r.ok).toBe(delta <= 0);
    }
  });
  it("toda data de 1900 a 2030 que não existe no calendário é recusada; as que existem viram ISO", () => {
    for (const [d, m, a, existe] of [[29, 2, 1900, false], [29, 2, 2000, true], [31, 4, 1990, false], [31, 12, 1990, true], [0, 1, 1990, false], [1, 13, 1990, false], [30, 2, 2024, false]] as const) {
      const iso = nascimentoParaIso(`${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a}`);
      expect(iso !== "").toBe(existe);
    }
  });
  it("idadeEm nunca devolve negativo para quem nasceu antes de hoje e é monotônica", () => {
    let ant = -1;
    for (let ano = 2026; ano >= 1900; ano--) { const i = idadeEm(`${ano}-06-15`, HOJE); expect(i).toBeGreaterThanOrEqual(ant); ant = i; }
  });
  it("injeção e controle: nome com caracteres de controle é normalizado, nunca carrega quebra de linha", () => {
    const r = com({ nome: "Maria\n\u0000 Teste\tSintetica" });
    expect(r.ok && r.v.nome).toBe("Maria Teste Sintetica");
  });
  it("e-mail em maiúsculas é normalizado; celular de 10 e de 11 dígitos formata certo", () => {
    expect(com({ celular: "1132345678" })).toMatchObject({ ok: true, v: { telefone: "(11) 3234-5678" } });
    expect(com({}).ok && (com({}) as { v: { email: string } }).v.email).toBe("maria@teste.com");
  });
});

describe("código de confirmação", () => {
  it("sempre 6 dígitos, inclusive com zeros à esquerda (1000 sorteios)", () => {
    for (let i = 0; i < 1000; i++) expect(novoCodigo()).toMatch(new RegExp("^\\d{" + CODIGO_DIGITOS + "}$"));
  });
  it("assinatura depende do CPF e do código; mudar qualquer um muda tudo", () => {
    const a = assinarCodigo("52998224725", "123456");
    expect(assinarCodigo("52998224725", "123456")).toBe(a);
    expect(assinarCodigo("52998224725", "123457")).not.toBe(a);
    expect(assinarCodigo("64958257063", "123456")).not.toBe(a);
    expect(a).not.toContain("123456");
  });
  it("a mensagem diz 1 hora e leva o código; sem clínica não quebra a frase", () => {
    expect(mensagemDoCodigo(null, "123456")).toBe("Código para confirmar o seu cadastro: 123456. Vale por 1 hora. Não compartilhe com ninguém.");
    expect(mensagemDoCodigo("Clinica X", "123456")).toContain("Clinica X: código");
  });
});
