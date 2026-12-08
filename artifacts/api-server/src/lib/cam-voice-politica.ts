/**
 * Avaliação pura de evidências de licença e consentimento do CAM Voice.
 *
 * NÃO busca evidências, NÃO autoriza por si só, NÃO chama fornecedores e NÃO
 * é usada por rotas ou filas. Integração futura deve ler dados confiáveis no
 * servidor e revalidar também na fronteira de cada chamada externa.
 */
export type FuncaoVoice = "voz" | "expressividade";
type Nivel = "texto" | "voice" | "voice_plus";
type Consentimento = {
  empresaId: number;
  clienteId: number;
  ambiente: "teste" | "real";
  provedor: string;
  finalidade: "transcricao" | "sintese" | "expressividade";
  status: "ativo" | "revogado";
  inicioMs: number;
  fimMs: number | null;
};

export type EvidenciasVoice = {
  empresaId: number;
  clienteId: number;
  ambiente: "teste" | "real";
  instanteMs: number;
  licencaUnicaConfirmada: boolean;
  operacaoVoz: "transcricao" | "sintese";
  provedorVoz: string;
  provedorExpressividade: string;
  licenca: null | {
    empresaId: number;
    ambiente: "teste" | "real";
    nivel: Nivel;
    status: "ativa" | "suspensa" | "cancelada";
    inicioMs: number;
    fimMs: number;
  };
  vozAtiva: boolean;
  expressividadeAtiva: boolean;
  privacidadeVozAprovada: boolean;
  privacidadeExpressividadeAprovada: boolean;
  consentimentos: Consentimento[];
};

export type DecisaoVoice =
  | { permitido: true }
  | { permitido: false; motivo: "EVIDENCIA_INVALIDA" | "AMBIENTE_REAL_BLOQUEADO" | "LICENCA_INDISPONIVEL" | "RECURSO_DESATIVADO" | "PRIVACIDADE_NAO_APROVADA" | "CONSENTIMENTO_AUSENTE" };

const idValido = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const instanteValido = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

function consentimentoValido(e: EvidenciasVoice, finalidade: Consentimento["finalidade"], provedor: string): boolean {
  // A integração deve fornecer somente o estado canônico atual. Duplicidade
  // é ambígua, inclusive quando coexistem um registro antigo e uma revogação.
  const encontrados = e.consentimentos.filter(c =>
    c && c.empresaId === e.empresaId && c.clienteId === e.clienteId && c.ambiente === e.ambiente
    && c.finalidade === finalidade && c.provedor === provedor);
  if (encontrados.length !== 1) return false;
  const c = encontrados[0]!;
  return c.status === "ativo"
    && instanteValido(c.inicioMs) && c.inicioMs <= e.instanteMs
    && (c.fimMs === null || (instanteValido(c.fimMs) && c.fimMs > e.instanteMs && c.fimMs > c.inicioMs));
}

export function avaliarPoliticaVoice(funcao: FuncaoVoice, e: EvidenciasVoice): DecisaoVoice {
  if ((funcao !== "voz" && funcao !== "expressividade") || !e || typeof e !== "object"
      || !idValido(e.empresaId) || !idValido(e.clienteId) || !instanteValido(e.instanteMs)
      || (e.ambiente !== "teste" && e.ambiente !== "real")
      || (e.operacaoVoz !== "transcricao" && e.operacaoVoz !== "sintese")
      || typeof e.provedorVoz !== "string" || !e.provedorVoz.trim()
      || (funcao === "expressividade" && (typeof e.provedorExpressividade !== "string" || !e.provedorExpressividade.trim()))
      || !Array.isArray(e.consentimentos)) return { permitido: false, motivo: "EVIDENCIA_INVALIDA" };
  // Não existe mecanismo aprovado para ativação do atendimento em produção.
  if (e.ambiente === "real") return { permitido: false, motivo: "AMBIENTE_REAL_BLOQUEADO" };
  const l = e.licenca;
  if (e.licencaUnicaConfirmada !== true || !l || l.empresaId !== e.empresaId || l.ambiente !== e.ambiente || l.status !== "ativa"
      || !["voice", "voice_plus"].includes(l.nivel)
      || (funcao === "expressividade" && l.nivel !== "voice_plus")
      || !instanteValido(l.inicioMs) || !instanteValido(l.fimMs)
      || l.inicioMs > e.instanteMs || l.fimMs <= e.instanteMs || l.fimMs <= l.inicioMs)
    return { permitido: false, motivo: "LICENCA_INDISPONIVEL" };
  if (e.vozAtiva !== true || (funcao === "expressividade" && e.expressividadeAtiva !== true))
    return { permitido: false, motivo: "RECURSO_DESATIVADO" };
  if (e.privacidadeVozAprovada !== true || (funcao === "expressividade" && e.privacidadeExpressividadeAprovada !== true))
    return { permitido: false, motivo: "PRIVACIDADE_NAO_APROVADA" };
  if (!consentimentoValido(e, e.operacaoVoz, e.provedorVoz)
      || (funcao === "expressividade" && !consentimentoValido(e, "expressividade", e.provedorExpressividade)))
    return { permitido: false, motivo: "CONSENTIMENTO_AUSENTE" };
  return { permitido: true };
}
