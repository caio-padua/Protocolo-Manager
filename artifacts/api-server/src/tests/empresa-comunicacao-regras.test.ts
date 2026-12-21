import { describe, expect, it } from "vitest";
import {
  CANAIS, ErroCanal, ehCanal, estadoDaConexao, normalizarIdentificador, normalizarNumero, normalizarTexto, normalizarUsuario,
  type FatosConexao,
} from "../lib/empresa-comunicacao-regras";

const nenhum: FatosConexao = { waMetaCredenciais: false, evolutionInstancia: false, telegramCredenciais: false, instagramContaConectada: false, twilioCredenciais: false };

describe("canais oficiais da empresa: validação", () => {
  it("são exatamente cinco canais e canal desconhecido é recusado", () => {
    expect([...CANAIS]).toEqual(["whatsapp_meta", "whatsapp_api", "telegram", "instagram", "telefone_voz"]);
    expect(ehCanal("whatsapp_api")).toBe(true);
    expect(ehCanal("sms")).toBe(false);
    expect(ehCanal(undefined)).toBe(false);
  });
  it("número vira só dígitos com 55 na frente, em qualquer máscara", () => {
    for (const entrada of ["(11) 97715-4000", "11977154000", "+55 11 97715-4000", "5511977154000", " 55 (11) 97715 4000 "]) {
      expect(normalizarNumero(entrada)).toBe("5511977154000");
    }
    expect(normalizarNumero("(11) 3105-4025")).toBe("551131054025");
  });
  it("número vazio limpa; número curto, longo ou com letras é recusado com 400", () => {
    expect(normalizarNumero("")).toBe("");
    expect(normalizarNumero(undefined)).toBe("");
    for (const ruim of ["12345", "11977154000123456", "abc11977154000", "+1 415 555 2671", "+351 912 345 678"]) {
      expect(() => normalizarNumero(ruim), ruim).toThrow(ErroCanal);
      try { normalizarNumero(ruim); } catch (e) { expect((e as ErroCanal).http).toBe(400); }
    }
  });
  it("usuário do Telegram e do Instagram guarda com @ e recusa símbolos", () => {
    expect(normalizarUsuario("institutopadua")).toBe("@institutopadua");
    expect(normalizarUsuario("@@Paduaclinica_bot")).toBe("@Paduaclinica_bot");
    expect(normalizarUsuario("")).toBe("");
    for (const ruim of ["ab", "com espaço", "x".repeat(33), "nome!", "@"]) {
      if (ruim === "@") { expect(normalizarUsuario(ruim)).toBe(""); continue; }
      expect(() => normalizarUsuario(ruim)).toThrow(ErroCanal);
    }
  });
  it("o tipo do canal decide a regra do identificador", () => {
    expect(normalizarIdentificador("telefone_voz", "(11) 3105-4025")).toBe("551131054025");
    expect(normalizarIdentificador("instagram", "padua")).toBe("@padua");
    expect(() => normalizarIdentificador("whatsapp_meta", "@padua")).toThrow(ErroCanal);
  });
  it("texto: aparado, espaços colapsados e limite respeitado", () => {
    expect(normalizarTexto("  Instituto   Pádua ", 80, "O nome")).toBe("Instituto Pádua");
    expect(() => normalizarTexto("x".repeat(81), 80, "O nome")).toThrow(/80 caracteres/);
  });
});

describe("canais oficiais da empresa: estado de conexão honesto", () => {
  it("nada configurado: pendente, e telefone sempre em preparação", () => {
    for (const c of ["whatsapp_meta", "whatsapp_api", "telegram", "instagram"] as const) expect(estadoDaConexao(c, nenhum).estado).toBe("pendente");
    expect(estadoDaConexao("telefone_voz", nenhum).estado).toBe("em_preparacao");
  });
  it("credenciais gravadas = configurado, nunca conectado (a conexão real não é testada)", () => {
    expect(estadoDaConexao("whatsapp_meta", { ...nenhum, waMetaCredenciais: true }).estado).toBe("configurado");
    expect(estadoDaConexao("whatsapp_api", { ...nenhum, evolutionInstancia: true }).estado).toBe("configurado");
    expect(estadoDaConexao("telegram", { ...nenhum, telegramCredenciais: true }).estado).toBe("configurado");
  });
  it("só o Instagram com conta conectada prova conexão", () => {
    expect(estadoDaConexao("instagram", { ...nenhum, instagramContaConectada: true }).estado).toBe("conectado");
  });
  it("telefone com credenciais Twilio continua em preparação e o texto não promete ligação", () => {
    const r = estadoDaConexao("telefone_voz", { ...nenhum, twilioCredenciais: true });
    expect(r.estado).toBe("em_preparacao");
    expect(r.detalhe).toMatch(/ainda serão construídas/);
  });
});
