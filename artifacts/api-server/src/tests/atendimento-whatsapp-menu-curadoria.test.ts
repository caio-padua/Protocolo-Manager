/** WhatsApp real: o menu e as opções vêm da curadoria (menuClinica), não de lista fixa. Alterar a curadoria muda o atendimento. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { planejarAtendimentoWhatsapp, type DepsOperacionaisWhatsapp } from "../lib/atendimento-whatsapp";
import { versaoDoMenu } from "../lib/atendimento-whatsapp-store";
import type { DepsAtendimento, EntradaAtendimento } from "../lib/atendimento-telegram";
import type { AcaoMenu } from "../lib/atendimento-acoes";

const acao = (codigo: string, rotulo: string, tipoAcao: AcaoMenu["tipoAcao"], parametros: Record<string, unknown> = {}, aliases: string[] = [], ordem = 1): AcaoMenu =>
  ({ codigo, rotulo, tipoAcao, parametros, aliases, ordem, ativo: true, escopo: "clinica" });
let acoes: AcaoMenu[];
let menuEntregue: string | null;
let d: DepsAtendimento; let ops: DepsOperacionaisWhatsapp;
const entrada = (texto: string): EntradaAtendimento => ({ inboxMessageId: 1_000_000_000_010, empresaId: 5, clienteId: 111, clienteNome: "Sintético", chatId: "5511000000001", texto, canal: "whatsapp" });

beforeEach(() => {
  acoes = [acao("horario", "Horário de atendimento", "texto", { texto: "Atendemos de segunda a sexta." }, ["horarios"], 1),
    acao("endereco", "Endereço", "orientacao", { assunto: "endereco" }, [], 2),
    acao("nutri", "Meu plano alimentar", "modulo", { modulo: "paxcare_nutrition" }, [], 3)];
  menuEntregue = null;
  d = {
    lerConfig: vi.fn(async () => ({ modo: "ligado" as const, permitidos: new Set<number>(), queixaRevisada: false })),
    modoDoCliente: vi.fn(async () => "ia" as const), reivindicar: vi.fn(async () => true),
    carregarOrientacoes: vi.fn(async () => []), textoApresentacao: vi.fn(async () => "Olá"),
    responderDocumento: vi.fn(async () => null), buscarFaq: vi.fn(async () => null),
    escolherComIA: vi.fn(async () => { throw Error("IA proibida"); }), conferirComIA: vi.fn(async () => { throw Error("IA proibida"); }),
    enviarAoPaciente: vi.fn(async () => true), registrarSaida: vi.fn(async () => {}), passarParaHumano: vi.fn(async () => {}),
    alertarEquipe: vi.fn(async () => true), textoEncaminhado: vi.fn(async () => "Encaminhado"), registrarDesfecho: vi.fn(async () => {}),
  };
  ops = {
    menuAtivo: vi.fn(async () => true),
    menuClinica: async () => ({ acoes, versao: versaoDoMenu(acoes) }),
    menuEntregueVersao: async () => menuEntregue,
    frase: vi.fn(async (k, v) => `${k}|${JSON.stringify(v ?? {})}`),
    consultarRetorno: vi.fn(async () => null), agendar: vi.fn(async () => null), endereco: vi.fn(async () => "Rua A, 1"),
  };
});

describe("menu do WhatsApp vem da curadoria", () => {
  it("o plano do menu aponta a fonte viva e a versão", async () => {
    const p = await planejarAtendimentoWhatsapp(d, entrada("menu"), ops);
    expect(p.desfecho).toBe("menu_enviado");
    expect(p.fonteOperacional?.chave).toBe("atendimento_menu_clinica");
    expect(p.fonteOperacional?.variaveis?.versao).toBe(versaoDoMenu(acoes));
  });
  it("número 1 executa a ação 1 da curadoria (texto aprovado), não a opção fixa 'agendar'", async () => {
    const p = await planejarAtendimentoWhatsapp(d, entrada("1"), ops);
    expect(p.fonteOperacional?.chave).toBe("atendimento_acao_texto");
    expect(p.fonteOperacional?.variaveis?.codigo).toBe("horario");
  });
  it("alterar o alias na curadoria muda o atendimento imediatamente", async () => {
    const antes = await planejarAtendimentoWhatsapp(d, entrada("expediente"), ops);
    expect(antes.fonteOperacional?.chave).not.toBe("atendimento_acao_texto");
    acoes[0] = { ...acoes[0], aliases: ["horarios", "expediente"] };
    const depois = await planejarAtendimentoWhatsapp(d, entrada("expediente"), ops);
    expect(depois.fonteOperacional?.chave).toBe("atendimento_acao_texto");
  });
  it("reordenar a curadoria muda o que o número significa (número 1 vira endereço)", async () => {
    acoes = [acoes[1], acoes[0], acoes[2]];
    const p = await planejarAtendimentoWhatsapp(d, entrada("1"), ops);
    expect(p.intencao).toBe("endereco");
  });
  it("snapshot: número respondido a um menu antigo não é adivinhado; reenvia o menu atual", async () => {
    menuEntregue = "versao-antiga";
    const p = await planejarAtendimentoWhatsapp(d, entrada("1"), ops);
    expect(p.desfecho).toBe("menu_enviado");
    expect(p.fonteOperacional?.chave).toBe("atendimento_menu_clinica");
  });
  it("número fora da lista reenvia o menu (a opção 4 fixa antiga não existe mais)", async () => {
    const p = await planejarAtendimentoWhatsapp(d, entrada("4"), ops);
    expect(p.desfecho).toBe("menu_enviado");
  });
  it("ação de módulo sem entrega vai para a equipe", async () => {
    const p = await planejarAtendimentoWhatsapp(d, entrada("3"), ops);
    expect(p.desfecho).toBe("encaminhado_humano");
    expect(p.pausa).toBe("acao_modulo_paxcare_nutrition");
  });
  it("menu vazio nunca inventa opções: equipe", async () => {
    acoes = [];
    const p = await planejarAtendimentoWhatsapp(d, entrada("menu"), ops);
    expect(p.pausa).toBe("menu_da_clinica_vazio");
  });
  it("IA nunca é chamada", async () => {
    await planejarAtendimentoWhatsapp(d, entrada("1"), ops);
    expect(d.escolherComIA).not.toHaveBeenCalled(); expect(d.conferirComIA).not.toHaveBeenCalled();
  });
});
