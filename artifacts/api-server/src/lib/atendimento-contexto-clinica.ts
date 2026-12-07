import { escolherClinica, clinicasMencionadas, montarPerguntaClinica, type OpcaoClinicaAtendimento } from "./atendimento-escolha-clinica";

const PRAZO_PADRAO_MINUTOS = 30;
export type ContextoClinica =
  | { etapa: "escolha"; pedido: string; opcoes: OpcaoClinicaAtendimento[]; ultimaAtividade: number }
  | { etapa: "confirmacao"; pedido: string; empresaId: number; ultimaAtividade: number }
  | { etapa: "ativo"; empresaId: number; ultimaAtividade: number };

export type ResultadoContexto =
  | { tipo: "responder"; texto: string; estado: ContextoClinica }
  | { tipo: "continuar"; pedido: string; empresaId: number; estado: ContextoClinica }
  | { tipo: "sem_clinica" };

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function confirmar(clinica: OpcaoClinicaAtendimento): string {
  return `Entendi. Suas próximas perguntas nesta conversa serão sobre ${clinica.nome}. Está correto? Responda sim ou não.`;
}

function pedir(pedido: string, opcoes: OpcaoClinicaAtendimento[], agora: number): ResultadoContexto {
  if (!opcoes.length) return { tipo: "sem_clinica" };
  return { tipo: "responder", texto: montarPerguntaClinica(opcoes),
    estado: { etapa: "escolha", pedido, opcoes: opcoes.map(x => ({ ...x, aliases: [...x.aliases] })), ultimaAtividade: agora } };
}

/**
 * Máquina pura; o chamador deve serializar eventos por conversa, persistir o estado e revalidar
 * identidade e vínculo antes de consultar dados. A lista numérica precisa ter sido realmente enviada.
 */
export function processarContextoClinica(
  estado: ContextoClinica | null,
  texto: string,
  opcoesAtuais: OpcaoClinicaAtendimento[],
  agora: number,
  listaEntregue: boolean,
  prazoMinutos = PRAZO_PADRAO_MINUTOS,
): ResultadoContexto {
  if (!Number.isSafeInteger(prazoMinutos) || prazoMinutos < 1 || !Number.isSafeInteger(prazoMinutos * 60 * 1000)) {
    throw new Error("prazo_de_conversa_invalido");
  }
  if (!Number.isFinite(agora) || (estado && agora < estado.ultimaAtividade)) {
    throw new Error("tempo_de_conversa_invalido");
  }
  if (!opcoesAtuais.length) return { tipo: "sem_clinica" };
  if (opcoesAtuais.length === 1 &&
      (!estado || (estado.etapa === "ativo" && estado.empresaId === opcoesAtuais[0].empresaId))) {
    return { tipo: "continuar", pedido: texto, empresaId: opcoesAtuais[0].empresaId,
      estado: { etapa: "ativo", empresaId: opcoesAtuais[0].empresaId, ultimaAtividade: agora } };
  }
  if (!estado || agora - estado.ultimaAtividade >= prazoMinutos * 60 * 1000) {
    const escolha = escolherClinica(texto, opcoesAtuais, false);
    const clinica = escolha.tipo === "escolhida" ? opcoesAtuais.find(c => c.empresaId === escolha.empresaId) : undefined;
    return clinica
      ? { tipo: "responder", texto: confirmar(clinica),
          estado: { etapa: "confirmacao", pedido: texto, empresaId: clinica.empresaId, ultimaAtividade: agora } }
      : pedir(texto, opcoesAtuais, agora);
  }
  if (estado.etapa === "escolha") {
    const escolha = escolherClinica(texto, estado.opcoes, listaEntregue);
    const clinica = escolha.tipo === "escolhida"
      ? opcoesAtuais.find(c => c.empresaId === escolha.empresaId) : undefined;
    if (!clinica) return pedir(estado.pedido, opcoesAtuais, agora);
    return { tipo: "responder", texto: confirmar(clinica),
      estado: { etapa: "confirmacao", pedido: estado.pedido, empresaId: clinica.empresaId, ultimaAtividade: agora } };
  }
  if (estado.etapa === "confirmacao") {
    const clinica = opcoesAtuais.find(c => c.empresaId === estado.empresaId);
    if (!clinica) return pedir(estado.pedido, opcoesAtuais, agora);
    // Nunca interpretar "sim" se a pergunta ainda não foi aceita para envio.
    if (!listaEntregue) return { tipo: "responder", texto: confirmar(clinica),
      estado: { ...estado, ultimaAtividade: agora } };
    const resposta = normalizar(texto);
    if (["sim", "s", "correto", "confirmo"].includes(resposta)) {
      return { tipo: "continuar", pedido: estado.pedido, empresaId: clinica.empresaId,
        estado: { etapa: "ativo", empresaId: clinica.empresaId, ultimaAtividade: agora } };
    }
    if (["nao", "n"].includes(resposta)) return pedir(estado.pedido, opcoesAtuais, agora);
    return { tipo: "responder", texto: confirmar(clinica), estado: { ...estado, ultimaAtividade: agora } };
  }
  const clinicaAtual = opcoesAtuais.find(c => c.empresaId === estado.empresaId);
  if (!clinicaAtual) return pedir(texto, opcoesAtuais, agora);
  if (clinicasMencionadas(texto, opcoesAtuais).length > 1) return pedir(texto, opcoesAtuais, agora);
  const mencionada = escolherClinica(texto, opcoesAtuais, false);
  if (mencionada.tipo === "escolhida" && mencionada.empresaId !== estado.empresaId) {
    const nova = opcoesAtuais.find(c => c.empresaId === mencionada.empresaId)!;
    return { tipo: "responder", texto: confirmar(nova),
      estado: { etapa: "confirmacao", pedido: texto, empresaId: nova.empresaId, ultimaAtividade: agora } };
  }
  return { tipo: "continuar", pedido: texto, empresaId: estado.empresaId,
    estado: { ...estado, ultimaAtividade: agora } };
}

/** Registrar somente mensagens recebidas ou respostas efetivamente aceitas para envio. */
export function registrarAtividadeContexto(estado: ContextoClinica, momento: number): ContextoClinica {
  if (!Number.isFinite(momento) || momento < estado.ultimaAtividade) throw new Error("tempo_de_conversa_invalido");
  return { ...estado, ultimaAtividade: momento };
}
