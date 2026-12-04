import { beforeEach, describe, expect, it, vi } from "vitest";
import { casarOrientacao, dividirPerguntas, renderizarVariaveis, variaveisDesconhecidas, type OrientacaoCadastrada } from "../lib/atendimento-deterministico";
import { planejarAtendimento, type DepsAtendimento, type EntradaAtendimento } from "../lib/atendimento-telegram";
import { marcadoresPendentes } from "../lib/orientacao-texto";
import { formatarSaidaHelenaDoBanco } from "../lib/helena-formatador";

const O = (id: number, tema: string, ex: string, resposta: string, extra: Partial<OrientacaoCadastrada> = {}): OrientacaoCadastrada =>
  ({ id, tema, perguntasExemplo: ex, exemplos: ex.split("|").map((s) => s.trim()), resposta, ...extra });
const endereco = O(1, "Endereço", "Qual o endereço da clínica", "Ficamos em:\n{{endereco}}", { aliases: ["onde fica a clinica"], assunto: "local" });
const preco = O(2, "Valor da consulta", "Quanto custa a consulta", "O valor é informado pela equipe.", { assunto: "valor" });
const cartao = O(3, "Cartão", "Aceitam cartão de crédito", "Aceitamos cartão.", { assunto: "valor", anexos: [{ tipo: "documento", referencia: "tabela-pagamento" }] });
const lista = [endereco, preco, cartao];

describe("casamento determinístico", () => {
  it("exata com acento e maiúscula", () => {
    const r = casarOrientacao("QUAL O ENDEREÇO DA CLÍNICA?", lista);
    expect(r.tipo === "achou" && r.regra).toBe("exata");
  });
  it("alias", () => {
    const r = casarOrientacao("Onde fica a clínica", lista);
    expect(r.tipo === "achou" && r.regra).toBe("alias");
  });
  it("erro comum de digitação", () => {
    const r = casarOrientacao("quanto custa a consuta", lista);
    expect(r.tipo === "achou" && r.orientacao.id).toBe(2);
  });
  it("ambiguidade devolve ambigua, nunca escolhe", () => {
    const a = O(10, "Parcelamento", "Parcelamento de pagamento", "A"); const b = O(11, "Pagamento", "Parcelamento de pagamento", "B");
    expect(casarOrientacao("parcelamento de pagamento", [a, b]).tipo).toBe("ambigua");
  });
  it("prioridade desempata", () => {
    const a = O(10, "X", "Parcelamento de pagamento", "A", { prioridade: 5 }); const b = O(11, "Y", "Parcelamento de pagamento", "B");
    const r = casarOrientacao("parcelamento de pagamento", [a, b]);
    expect(r.tipo === "achou" && r.orientacao.id).toBe(10);
  });
  it("nada casa", () => expect(casarOrientacao("zzz qqq www", lista).tipo).toBe("nenhuma"));
  it("divide duas perguntas", () => expect(dividirPerguntas("Qual o endereço da clínica? Quanto custa a consulta?")).toHaveLength(2));
});

describe("variáveis", () => {
  it("renderiza e acusa faltando", () => {
    expect(renderizarVariaveis("Em {{endereco}} com {{medico_titular}}", { endereco: "Rua A" })).toEqual({ texto: "Em Rua A com ", faltando: ["medico_titular"] });
  });
  it("desconhecida", () => expect(variaveisDesconhecidas("{{foo}} {{clinica}}")).toEqual(["foo"]));
  it("variável oficial não bloqueia aprovação; marcador livre bloqueia", () => {
    expect(marcadoresPendentes("{{endereco}}")).toEqual([]);
    expect(marcadoresPendentes("[nome] {{foo}}").length).toBe(2);
  });
});

const entrada = (texto: string, canal: "telegram" | "whatsapp" = "telegram", empresaId = 5): EntradaAtendimento =>
  ({ inboxMessageId: 1, empresaId, clienteId: 9, clienteNome: "Cliente", chatId: "c", texto, canal });
let d: DepsAtendimento; let ia: ReturnType<typeof vi.fn>; let decisoes: unknown[];
beforeEach(() => {
  ia = vi.fn(async () => { throw Error("IA proibida"); }); decisoes = [];
  d = {
    lerConfig: async () => ({ modo: "ligado", permitidos: new Set(), queixaRevisada: false }),
    modoDoCliente: async () => "ia", reivindicar: async () => true,
    carregarOrientacoes: async (eid) => (eid === 5 ? lista : []),
    variaveisClinica: async (eid): Promise<Record<string, string | null>> => (eid === 5 ? { endereco: "Rua Teste, 1" } : {}),
    responderDocumento: async () => null, buscarFaq: async () => null,
    escolherComIA: ia as never, conferirComIA: ia as never,
    registrarDecisao: async (_e, x) => { decisoes.push(x); },
    enviarAoPaciente: async () => true, registrarSaida: async () => {}, passarParaHumano: async () => {},
    alertarEquipe: async () => true, textoEncaminhado: async () => "encaminhado", registrarDesfecho: async () => {},
  };
});
describe.each(["telegram", "whatsapp"] as const)("fluxo completo (%s)", (canal) => {
  it("acerto determinístico: texto aprovado + variável, IA nunca chamada", async () => {
    const p = await planejarAtendimento(d, entrada("Qual o endereço da clínica?", canal));
    expect(p.resposta).toBe("Ficamos em:\nRua Teste, 1");
    expect(p.desfecho).toBe("orientacao_enviada");
    expect(p.orientacoesUsadas?.[0].modelo).toBe(endereco.resposta);
    expect(ia).not.toHaveBeenCalled();
  });
  it("duas perguntas respondidas juntas", async () => {
    const p = await planejarAtendimento(d, entrada("Qual o endereço da clínica? Quanto custa a consulta?", canal));
    expect(p.resposta).toContain("Rua Teste, 1"); expect(p.resposta).toContain("O valor é informado pela equipe.");
    expect(p.orientacoesUsadas).toHaveLength(2);
  });
  it("sem correspondência e IA desabilitada: equipe, IA não chamada", async () => {
    d.escolherComIA = async () => null; d.conferirComIA = async () => false;
    const p = await planejarAtendimento(d, entrada("assunto totalmente diferente xyz", canal));
    expect(p.desfecho).toBe("encaminhado_humano"); expect(p.pausa).toBe("sem_orientacao_aprovada");
  });
  it("tenant isolado: outra clínica não enxerga orientações", async () => {
    const p = await planejarAtendimento(d, entrada("Qual o endereço da clínica?", canal, 6));
    expect(p.desfecho).toBe("encaminhado_humano");
  });
  it("variável ausente no cadastro: nunca envia incompleto", async () => {
    d.variaveisClinica = async () => ({});
    const p = await planejarAtendimento(d, entrada("Qual o endereço da clínica?", canal));
    expect(p.pausa).toBe("variavel_ausente:endereco"); expect(p.desfecho).toBe("encaminhado_humano");
  });
});
describe("registro e anexos", () => {
  it("registra regra e alias usados", async () => {
    await planejarAtendimento(d, entrada("onde fica a clinica"));
    expect(decisoes[0]).toMatchObject({ regra: "alias", orientacaoIds: [1], iaUsada: false });
  });
  it("anexo autorizado fica no cadastro da orientação respondida", () => {
    const r = casarOrientacao("Aceitam cartão de crédito", lista);
    expect(r.tipo === "achou" && r.orientacao.anexos).toEqual([{ tipo: "documento", referencia: "tabela-pagamento" }]);
  });
});
describe("formatador preserva texto ratificado", () => {
  it("sem reflow nem rodapé global; assinatura só da clínica", async () => {
    const t = "Linha um. Linha dois. Linha três. Linha quatro.";
    const plano = { desfecho: "orientacao_enviada", orientacaoId: 1, orientacoesUsadas: [{}] };
    expect(await formatarSaidaHelenaDoBanco(t, plano)).toBe(t);
    expect(await formatarSaidaHelenaDoBanco(t, plano, { assinaturaClinica: "Clínica X" })).toBe(`${t}\n\nClínica X`);
  });
});
