import { describe, expect, it } from "vitest";
import { processarContextoClinica, registrarAtividadeContexto, type ContextoClinica } from "../lib/atendimento-contexto-clinica";
import type { OpcaoClinicaAtendimento } from "../lib/atendimento-escolha-clinica";

const opcoes: OpcaoClinicaAtendimento[] = [
  { empresaId: 1, nome: "Instituto Alvorada", cnpj: null, aliases: ["Alvorada"] },
  { empresaId: 2, nome: "Instituto Horizonte", cnpj: null, aliases: ["Horizonte"] },
];

describe("contexto de clínica na conversa", () => {
  it("preserva o pedido original até escolher e confirmar", () => {
    const inicio = processarContextoClinica(null, "Minha última nota", opcoes, 0, false);
    expect(inicio.tipo).toBe("responder");
    if (inicio.tipo !== "responder") throw new Error();
    const escolha = processarContextoClinica(inicio.estado, "2", opcoes, 1000, true);
    expect(escolha.tipo).toBe("responder");
    if (escolha.tipo !== "responder") throw new Error();
    const confirmacao = processarContextoClinica(escolha.estado, "sim", opcoes, 2000, true);
    expect(confirmacao).toMatchObject({ tipo: "continuar", pedido: "Minha última nota", empresaId: 2 });
  });
  it("reinicia os trinta minutos após resposta do sistema e depois expira", () => {
    const ativo: ContextoClinica = { etapa: "ativo", empresaId: 2, ultimaAtividade: 0 };
    const pergunta = processarContextoClinica(ativo, "Último protocolo", opcoes, 20 * 60000, false);
    expect(pergunta.tipo).toBe("continuar");
    if (pergunta.tipo !== "continuar") throw new Error();
    const respondida = registrarAtividadeContexto(pergunta.estado, 21 * 60000);
    expect(processarContextoClinica(respondida, "Outro pedido", opcoes, 50 * 60000, false).tipo).toBe("continuar");
    expect(processarContextoClinica(respondida, "Outro pedido", opcoes, 51 * 60000, false).tipo).toBe("responder");
  });
  it("pede confirmação de mudança e preserva o novo pedido", () => {
    const ativo: ContextoClinica = { etapa: "ativo", empresaId: 2, ultimaAtividade: 0 };
    const troca = processarContextoClinica(ativo, "Nota da Alvorada", opcoes, 1000, false);
    expect(troca).toMatchObject({ tipo: "responder", estado: { etapa: "confirmacao", empresaId: 1, pedido: "Nota da Alvorada" } });
  });
  it("não usa o contexto anterior quando a pessoa cita duas clínicas", () => {
    const ativo: ContextoClinica = { etapa: "ativo", empresaId: 2, ultimaAtividade: 0 };
    expect(processarContextoClinica(ativo, "Alvorada ou Horizonte?", opcoes, 1000, false))
      .toMatchObject({ tipo: "responder", estado: { etapa: "escolha" } });
  });
  it("não aceita escolha de clínica revogada depois da lista", () => {
    const espera: ContextoClinica = { etapa: "escolha", pedido: "nota", opcoes, ultimaAtividade: 0 };
    expect(processarContextoClinica(espera, "2", [opcoes[0]], 1000, true)).toMatchObject({ tipo: "responder", estado: { etapa: "escolha" } });
  });
  it("não libera consulta se a clínica for revogada antes da confirmação", () => {
    const espera: ContextoClinica = { etapa: "confirmacao", pedido: "nota", empresaId: 2, ultimaAtividade: 0 };
    expect(processarContextoClinica(espera, "sim", [opcoes[0]], 1000, true)).toMatchObject({ tipo: "responder", estado: { etapa: "escolha" } });
  });
  it("não aceita confirmação antes de a pergunta ser enviada", () => {
    const espera: ContextoClinica = { etapa: "confirmacao", pedido: "nota", empresaId: 2, ultimaAtividade: 0 };
    expect(processarContextoClinica(espera, "sim", opcoes, 1000, false))
      .toMatchObject({ tipo: "responder", estado: { etapa: "confirmacao" } });
  });
  it("uma única clínica escolhida dispensa a pergunta", () => {
    expect(processarContextoClinica(null, "minha nota", [opcoes[0]], 0, false))
      .toMatchObject({ tipo: "continuar", pedido: "minha nota", empresaId: 1 });
  });
  it("nenhuma clínica escolhida impede prosseguimento", () => {
    expect(processarContextoClinica(null, "minha nota", [], 0, false)).toEqual({ tipo: "sem_clinica" });
  });
  it("respeita o prazo individual em minutos", () => {
    const ativo: ContextoClinica = { etapa: "ativo", empresaId: 2, ultimaAtividade: 0 };
    expect(processarContextoClinica(ativo, "nota", opcoes, 59 * 60000, false, 60).tipo).toBe("continuar");
    expect(processarContextoClinica(ativo, "nota", opcoes, 60 * 60000, false, 60).tipo).toBe("responder");
    expect(() => processarContextoClinica(ativo, "nota", opcoes, 0, false, 0)).toThrow("prazo_de_conversa_invalido");
  });
});
