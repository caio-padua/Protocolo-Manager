/**
 * Atendimento por IA no Telegram — "Dúvidas e Orientações" (Etapas 7 e 8).
 *
 * Princípios (ordem do CEO):
 *  - A resposta ao paciente é SEMPRE um texto de `orientacoes_aprovadas` com status "aprovada",
 *    palavra por palavra. A IA só ESCOLHE qual orientação aprovada responde; nunca redige.
 *  - Sem orientação aprovada que sirva (ou ambiguidade) = encaminha para pessoa. Nada é inventado.
 *  - Queixa clínica nunca recebe resposta de IA: vai para pessoa com prioridade. O texto automático de
 *    orientação de emergência existe apenas como RASCUNHO e só é enviado depois de revisão do Dr. Caio.
 *  - Profissional assumiu a conversa = respostas automáticas pausadas (até alguém devolver).
 *  - Desligado por padrão. Uma resposta por mensagem recebida (nunca repete).
 */

import { casarOrientacao, dividirPerguntas, renderizarVariaveis, type OrientacaoCadastrada } from "./atendimento-deterministico";

export type ModoAtendimentoIA = "desligado" | "lista" | "ligado";

export interface ConfigAtendimentoIA {
  modo: ModoAtendimentoIA;
  permitidos: Set<number>;
  /** Dr. Caio revisou os textos de queixa clínica? Enquanto false, não sai nenhum texto automático de queixa. */
  queixaRevisada: boolean;
}

export interface OrientacaoAprovada {
  id: number;
  tema: string;
  perguntasExemplo: string;
  resposta: string;
  /** Cadastro canônico (opcionais; ausentes em dados antigos). */
  aliases?: string[];
  exemplos?: string[];
  assunto?: string | null;
  tipoIntencao?: string | null;
  prioridade?: number;
  /** Documentos/anexos autorizados para esta resposta (referências cadastradas, nunca arquivo livre). */
  anexos?: { tipo: string; referencia: string }[];
}

/** Auditoria da decisão determinística (qual regra/alias respondeu e se houve IA). */
export interface DecisaoAtendimento {
  regra: "exata" | "alias" | "aproximada" | "palavras" | "prioridade" | "contexto" | "faq" | "documento" | "ia_interprete" | "ia_conferente" | "equipe";
  aliasUsado: string | null;
  orientacaoIds: number[];
  perguntas: number;
  assunto: string | null;
  iaUsada: boolean;
  motivo?: string;
}

/**
 * RASCUNHOS para revisão clínica do Dr. Caio. Não são enviados enquanto `queixaRevisada` for false.
 * Nenhum deles diagnostica, ajusta dose ou diz que um sintoma é normal.
 */
export const TEXTOS_QUEIXA_PARA_REVISAO = {
  emergencia:
    "Sua mensagem pode indicar uma situação urgente. Procure agora o pronto-socorro mais próximo ou ligue 192 (SAMU). Não espere a resposta da clínica. Sua mensagem fica registrada para a equipe.",
  queixa:
    "Sinto muito que você não esteja bem. Sua mensagem fica registrada para a equipe. Se piorar ou surgir falta de ar, dor no peito, desmaio ou inchaço no rosto, procure o pronto-socorro ou ligue 192 (SAMU).",
} as const;

// ─────────────────────────── texto ───────────────────────────

export function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

const EMERGENCIA = [
  /falta de ar/, /nao consigo respirar/, /dor no peito/, /aperto no peito/, /desmai/, /convuls/,
  /inchac\w* (no|na|do|da) (rosto|garganta|lingua|labio|boca)/, /sangramento (forte|intenso)/, /reacao alergica/,
  /perdi os sentidos/, /muito mal/,
];
const QUEIXA = [
  /mal[- ]?estar/, /passei mal/, /me sinto mal/, /estou mal/, /enjoo/, /nausea/, /vomit/, /tontura/, /\bdor\b/, /dores/,
  /palpitac/, /coracao/, /coceira/, /vermelhid/, /manchas?/, /inchac/, /inchad/, /febre/, /reacao/, /tremor/, /formigamento/,
  /pressao/, /sangramento/, /diarreia/, /dor de cabeca/, /\bpiorei\b/, /efeitos? colatera(?:l|is)/, /nao estou bem/,
];

export function classificarQueixa(texto: string): "emergencia" | "queixa" | null {
  const n = normalizar(texto);
  if (EMERGENCIA.some((r) => r.test(n))) return "emergencia";
  // General education is not a report of symptoms. Any other symptom or
  // first-person symptom report retains the existing human safety path.
  const informativa = /\b(?:quais|qual|quero saber|gostaria de saber|informacoes sobre)\b/.test(n) &&
    /\befeitos? colatera(?:l|is)\b/.test(n) &&
    !/\b(?:estou|sinto|senti|tive|tenho|apresento|apresentei|sofri|sentindo|sentir|aconteceu|causou|deu|ocorreu)\b/.test(n);
  if (informativa && !QUEIXA.filter(r => r.source !== "efeitos? colatera(?:l|is)").some(r => r.test(n))) return null;
  if (QUEIXA.some((r) => r.test(n))) return "queixa";
  return null;
}

/** Pedidos de decisão clínica sempre ficam com a equipe, mesmo que exista orientação aprovada genérica. */
export function pedidoClinicoExigeEquipe(texto: string): boolean {
  const n = normalizar(texto);
  return /\b(dose|posologia|quantidade|aplicar|administrar|aumentar|reduzir|suspender|interromper|trocar|substituir|renovar|renovacao|diagnostico|interacao|misturar|combinar)\b/.test(n);
}

/** Whole-message match: a greeting must never swallow a clinical/document request. */
export function ehPedidoApresentacao(texto: string): boolean {
  let n = normalizar(texto);
  if (!n) return false;
  const abertura = /^(?:ola|oi+|oie+|opa|bom dia|boa tarde|boa noite|tudo bem|tudo bom|tudo certo|como vai)(?:\s+|$)/;
  let cumprimentou = false;
  while (abertura.test(n)) {
    cumprimentou = true;
    n = n.replace(abertura, "").trim();
  }
  if (!n) return cumprimentou;
  n = n.replace(/^(?:por favor |gostaria de saber |quero saber )/, "").replace(/ por favor$/, "");
  return /^(?:com quem (?:eu )?(?:estou|to) (?:falando|conversando)|com quem (?:eu )?(?:falo|converso)|estou (?:falando|conversando) com quem|quem (?:e|eh) (?:voce|vc)|quem fala|quem esta falando|quem (?:me atende|me responde|esta me atendendo|esta me respondendo)|como (?:(?:voce|vc) )?se chama|qual (?:e )?(?:o )?(?:seu|teu) nome|(?:voce|vc) (?:e|eh) quem|(?:voce|vc) (?:e|eh) (?:a )?helena|(?:e|eh) (?:a )?helena)$/.test(n);
}

const STOP = new Set(["para", "como", "qual", "quais", "quando", "onde", "porque", "pelo", "pela", "uma", "uns", "umas", "isso", "esse", "essa", "este", "esta", "meu", "minha", "tenho", "estou", "fazer", "posso", "preciso", "gostaria", "saber", "sobre", "voce", "voces", "nao", "mais", "muito", "tem", "ser", "que", "com", "dos", "das", "por", "ola", "bom", "dia", "tarde", "noite"]);

function tokens(t: string): Set<string> {
  /* Radical simples: tira plural e corta em 6 letras, para "receita/receitas" e "atrasar/atrasado" se encontrarem. */
  const radical = (w: string) => (w.length > 6 ? w.slice(0, 6) : w.replace(/s$/, ""));
  return new Set(normalizar(t).split(" ").filter((w) => w.length >= 4 && !STOP.has(w)).map(radical));
}

export interface Candidata { orientacao: OrientacaoAprovada; pontos: number; }

/** Candidatas por sobreposição de palavras (tema + perguntas de exemplo). Maior pontuação primeiro. */
export function candidatas(texto: string, orientacoes: OrientacaoAprovada[], max = 5): Candidata[] {
  const msg = tokens(texto);
  if (msg.size === 0) return [];
  const alvos = orientacoes.map((o) => tokens(`${o.tema} ${o.perguntasExemplo}`));
  const pergunta = normalizar(texto);
  const exata = (o: OrientacaoAprovada) => pergunta.length >= 6 && o.perguntasExemplo.split(/[,|\n]/).some((x) => normalizar(x) === pergunta);
  return orientacoes
    .map((o, i) => {
      let pontos = 0;
      for (const w of msg) if (alvos[i].has(w)) pontos++;
      /* Pergunta idêntica a um exemplo ou apelido (alias) já aceito: casamento exato vence empates. */
      if (exata(o)) pontos += 100;
      return { orientacao: o, pontos };
    })
    .filter((c) => c.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || a.orientacao.id - b.orientacao.id)
    .slice(0, max);
}

/** Escolha determinística (sem IA): só quando é forte (>= 2 palavras) e o 1º lugar é único. */
export function escolhaDeterministica(c: Candidata[]): OrientacaoAprovada | null {
  if (c.length === 0) return null;
  if (c[0].pontos < 2) return null;
  if (c[1] && c[1].pontos === c[0].pontos) return null;
  return c[0].orientacao;
}

// ─────────────────────────── orquestração ───────────────────────────

export type Desfecho =
  | "desligado" | "fora_da_lista" | "pausado_humano" | "ja_tratado"
  | "orientacao_enviada" | "encaminhado_humano" | "queixa_encaminhada" | "queixa_texto_enviado"
  | "falha_envio" | "falha_alerta" | "agendamento_conduzido"
  | "apresentacao_enviada"
  | "menu_enviado" | "operacional_enviada" | "sem_conteudo_textual"
  | "clarificacao_documento"
  | "reenvio_receita_ofertado" | "reenvio_receita_confirmado" | "reenvio_receita_cancelado"
  | "reenvio_documento_ofertado" | "reenvio_documento_confirmado" | "reenvio_documento_cancelado";

export interface DocumentoAtendimento {
  acao: "ofertar_reenvio" | "confirmar_reenvio" | "cancelar_reenvio";
  documentType?: "prescricao" | "pedido_exames" | "atestado" | "encaminhamento" |
    "protocolo" | "ras_fap" | "carta_tratamento" | "documento_assinado";
  documentId?: number;
  reissueRequestId?: string;
  humanReviewRequired?: boolean;
  receitaId?: number;
  prescricaoId?: number;
  ofertaId?: number;
  titulo?: string;
}

export type RespostaDocumento =
  | {
      tipo: "resposta";
      texto: string;
      desfecho: Extract<Desfecho, "orientacao_enviada" | "clarificacao_documento" |
        "reenvio_receita_ofertado" | "reenvio_receita_confirmado" | "reenvio_receita_cancelado" |
        "reenvio_documento_ofertado" | "reenvio_documento_confirmado" | "reenvio_documento_cancelado">;
      orientacaoId?: number | null;
      documento?: DocumentoAtendimento;
    }
  | { tipo: "encaminhar"; motivo: string; texto?: string };

export interface DepsAtendimento {
  lerConfig: () => Promise<ConfigAtendimentoIA>;
  modoDoCliente: (clienteId: number) => Promise<"ia" | "humano">;
  /** Reivindica a mensagem (uma resposta por mensagem). false = já tratada antes. */
  reivindicar: (inboxMessageId: number) => Promise<boolean>;
  carregarOrientacoes: (empresaId: number) => Promise<OrientacaoAprovada[]>;
  /** Texto operacional aprovado da própria clínica, separado da orientação clínica. */
  textoApresentacao?: (empresaId: number) => Promise<string | null>;
  /** Consulta somente dados próprios já vinculados e conteúdo clínico aprovado. */
  responderDocumento?: (e: EntradaAtendimento) => Promise<RespostaDocumento | null>;
  buscarFaq?: (texto: string, empresaId: number) => Promise<{ id: number; resposta: string } | null>;
  /** IA escolhe um id entre as candidatas (ou null). Pode lançar: então vale a regra determinística. */
  escolherComIA?: (texto: string, c: Candidata[]) => Promise<number | null>;
  /** Confere a leitura do Intérprete quando a regra local não foi suficiente. */
  conferirComIA?: (texto: string, c: Candidata[], idProposto: number) => Promise<boolean>;
  /** Variáveis institucionais ({{medico_titular}}, {{endereco}}...) lidas do cadastro DA clínica. */
  variaveisClinica?: (empresaId: number) => Promise<Record<string, string | null>>;
  /** Assunto da última resposta à mesma pessoa numa janela curta (contexto de perguntas curtas). */
  contextoAnterior?: (e: EntradaAtendimento) => Promise<{ assunto: string | null } | null>;
  /** Log de regra/alias selecionado, uso de IA e deduplicação. Nunca altera a decisão. */
  registrarDecisao?: (e: EntradaAtendimento, d: DecisaoAtendimento) => Promise<void>;
  enviarAoPaciente: (chatId: string, texto: string) => Promise<boolean>;
  registrarSaida: (p: { empresaId: number; clienteId: number; chatId: string; texto: string }) => Promise<void>;
  passarParaHumano: (clienteId: number, motivo: string) => Promise<void>;
  alertarEquipe: (texto: string) => Promise<boolean>;
  /** Texto de encaminhamento carregado do banco editável da clínica. */
  textoEncaminhado: (empresaId: number, clienteNome: string, motivo?: "sem_orientacao_aprovada") => Promise<string>;
  registrarDesfecho: (inboxMessageId: number, d: Desfecho, orientacaoId: number | null, meta?: {
    caminho: "cardapio" | "regra" | "interprete" | "conferente" | "documento" | "equipe";
    faqId: number | null; interpreteChamado: boolean; conferenteChamado: boolean; aprendizChamado: boolean;
    orientacoesUsadas?: { id: number; modelo: string }[];
  }) => Promise<void>;
}

export interface EntradaAtendimento {
  inboxMessageId: number;
  empresaId: number;
  clienteId: number;
  clienteNome: string;
  chatId: string;
  texto: string;
  /** Canal autenticado da conversa. O valor antigo permanece Telegram. */
  canal?: "telegram" | "whatsapp";
  /** Plano supervisionado: nunca cria entrada, reserva, cobrança ou entrega. */
  simulacao?: boolean;
}

export async function processarAtendimento(deps: DepsAtendimento, e: EntradaAtendimento): Promise<Desfecho> {
  let caminhoResolucao: NonNullable<PlanoAtendimento["caminhoResolucao"]> = "equipe";
  let faqId: number | null = null;
  let interpreteChamado = false;
  let conferenteChamado = false;
  let aprendizChamado = false;
  let orientacoesUsadas: { id: number; modelo: string }[] | undefined;
  const cfg = await deps.lerConfig();
  if (cfg.modo === "desligado") return "desligado";
  if (cfg.modo === "lista" && !cfg.permitidos.has(e.clienteId)) return "fora_da_lista";

  if ((await deps.modoDoCliente(e.clienteId)) === "humano") {
    if (await deps.reivindicar(e.inboxMessageId)) await deps.registrarDesfecho(e.inboxMessageId, "pausado_humano", null);
    return "pausado_humano";
  }
  if (!(await deps.reivindicar(e.inboxMessageId))) return "ja_tratado";

  const fechar = async (d: Desfecho, orientacaoId: number | null = null): Promise<Desfecho> => {
    await deps.registrarDesfecho(e.inboxMessageId, d, orientacaoId, {
      caminho: caminhoResolucao, faqId, interpreteChamado, conferenteChamado, aprendizChamado, orientacoesUsadas,
    });
    return d;
  };

  // Etapa 8: queixa clínica vence tudo. Nunca resposta de IA; pessoa assume com prioridade.
  const queixa = classificarQueixa(e.texto);
  if (queixa) {
    await deps.passarParaHumano(e.clienteId, queixa === "emergencia" ? "possivel_emergencia" : "queixa_clinica");
    const alertou = await deps.alertarEquipe(
      `${queixa === "emergencia" ? "URGENTE" : "PRIORIDADE"} — atendimento #${e.inboxMessageId}, cliente #${e.clienteId}. Abra a conversa no Cockpit protegido.`,
    );
    if (!alertou) return fechar("falha_alerta");
    if (cfg.queixaRevisada) {
      const ok = await deps.enviarAoPaciente(e.chatId, TEXTOS_QUEIXA_PARA_REVISAO[queixa]);
      if (ok) {
        await deps.registrarSaida({ empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto: TEXTOS_QUEIXA_PARA_REVISAO[queixa] });
        return fechar("queixa_texto_enviado");
      }
      return fechar("falha_envio");
    }
    return fechar("queixa_encaminhada");
  }

  if (pedidoClinicoExigeEquipe(e.texto)) {
    caminhoResolucao = "equipe";
    await deps.passarParaHumano(e.clienteId, "pedido_de_decisao_clinica");
    if (!await deps.alertarEquipe(
      `Atendimento #${e.inboxMessageId}, cliente #${e.clienteId}, pede avaliação clínica. Abra a conversa no Cockpit protegido.`,
    )) return fechar("falha_alerta");
    const texto = await deps.textoEncaminhado(e.empresaId, e.clienteNome);
    const ok = await deps.enviarAoPaciente(e.chatId, texto);
    if (ok) await deps.registrarSaida({ empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto });
    return fechar(ok ? "encaminhado_humano" : "falha_envio");
  }

  if ((e.canal === "whatsapp" || e.canal === "telegram") && ehPedidoApresentacao(e.texto) && deps.textoApresentacao) {
    const texto = await deps.textoApresentacao(e.empresaId);
    if (texto) {
      caminhoResolucao = "regra";
      const ok = await deps.enviarAoPaciente(e.chatId, texto);
      if (ok) await deps.registrarSaida({
        empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto,
      });
      return fechar(ok ? "apresentacao_enviada" : "falha_envio");
    }
  }

  const respostaDocumento = await deps.responderDocumento?.(e);
  if (respostaDocumento?.tipo === "encaminhar") {
    caminhoResolucao = "equipe";
    await deps.passarParaHumano(e.clienteId, respostaDocumento.motivo);
    const alertou = await deps.alertarEquipe(
      `Atendimento #${e.inboxMessageId}, cliente #${e.clienteId}, requer equipe. Abra a conversa no Cockpit protegido.`,
    );
    if (!alertou) return fechar("falha_alerta");
    const resposta = respostaDocumento.texto ?? await deps.textoEncaminhado(e.empresaId, e.clienteNome);
    const ok = await deps.enviarAoPaciente(e.chatId, resposta);
    if (ok) await deps.registrarSaida({ empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto: resposta });
    return fechar(ok ? "encaminhado_humano" : "falha_envio");
  }
  if (respostaDocumento?.tipo === "resposta") {
    caminhoResolucao = "documento";
    const ok = await deps.enviarAoPaciente(e.chatId, respostaDocumento.texto);
    if (!ok) return fechar("falha_envio", respostaDocumento.orientacaoId ?? null);
    await deps.registrarSaida({ empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto: respostaDocumento.texto });
    return fechar(respostaDocumento.desfecho, respostaDocumento.orientacaoId ?? null);
  }

  const faq = await deps.buscarFaq?.(e.texto, e.empresaId);
  if (faq) {
    caminhoResolucao = "cardapio";
    faqId = faq.id;
    const ok = await deps.enviarAoPaciente(e.chatId, faq.resposta);
    if (!ok) return fechar("falha_envio");
    await deps.registrarSaida({ empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto: faq.resposta });
    return fechar("orientacao_enviada");
  }

  const orientacoes = await deps.carregarOrientacoes(e.empresaId);
  const ctx = await deps.contextoAnterior?.(e).catch(() => null);
  const assuntoContexto = ctx?.assunto ?? null;
  type Usada = { o: OrientacaoCadastrada; regra: DecisaoAtendimento["regra"]; alias: string | null };
  let usadas: Usada[] = [];
  let totalPerguntas = 1;

  // Duas ou mais perguntas na mesma mensagem: só responde se TODAS casarem com orientações aprovadas distintas.
  const segmentos = dividirPerguntas(e.texto);
  if (segmentos.length >= 2) {
    const rs = segmentos.map((sg) => casarOrientacao(sg, orientacoes, { assuntoContexto }));
    const achadas = rs.flatMap((r) => (r.tipo === "achou" ? [r] : []));
    if (achadas.length === rs.length && new Set(achadas.map((r) => r.orientacao.id)).size === achadas.length) {
      usadas = achadas.map((r) => ({ o: r.orientacao, regra: r.regra, alias: r.aliasUsado }));
      totalPerguntas = segmentos.length;
    }
  }
  if (usadas.length === 0) {
    const r = casarOrientacao(e.texto, orientacoes, { assuntoContexto });
    if (r.tipo === "achou") usadas = [{ o: r.orientacao, regra: r.regra, alias: r.aliasUsado }];
  }
  if (usadas.length) caminhoResolucao = "regra";

  // IA só entra se NENHUMA regra/alias deu resultado confiável e o recurso está habilitado pela clínica.
  if (usadas.length === 0) {
    const cand = candidatas(e.texto, orientacoes);
    if (cand.length > 0 && deps.escolherComIA) {
      try {
        const id = await deps.escolherComIA(e.texto, cand);
        if (id != null) {
          interpreteChamado = true;
          caminhoResolucao = "interprete";
          const proposta = cand.find((c) => c.orientacao.id === id)?.orientacao ?? null;
          if (proposta && deps.conferirComIA && await deps.conferirComIA(e.texto, cand, id)) {
            usadas = [{ o: proposta, regra: "ia_conferente", alias: null }];
            conferenteChamado = true;
            caminhoResolucao = "conferente";
          } else if (proposta && deps.conferirComIA) {
            conferenteChamado = true;
          }
        }
      } catch {
        caminhoResolucao = "equipe";
      }
    }
  }

  let motivoPausa = "sem_orientacao_aprovada";
  if (usadas.length) {
    const vars = await deps.variaveisClinica?.(e.empresaId).catch(() => ({} as Record<string, string | null>)) ?? {};
    const renderizadas = usadas.map((u) => renderizarVariaveis(u.o.resposta, vars));
    const faltando = [...new Set(renderizadas.flatMap((r) => r.faltando))];
    if (faltando.length === 0) {
      const texto = renderizadas.map((r) => r.texto).join("\n\n");
      const ok = await deps.enviarAoPaciente(e.chatId, texto);
      const idUnico = usadas.length === 1 ? usadas[0].o.id : null;
      orientacoesUsadas = usadas.map((u) => ({ id: u.o.id, modelo: u.o.resposta }));
      await deps.registrarDecisao?.(e, {
        regra: usadas[0].regra, aliasUsado: usadas[0].alias, orientacaoIds: usadas.map((u) => u.o.id),
        perguntas: totalPerguntas, assunto: usadas[0].o.assunto ?? null, iaUsada: interpreteChamado || conferenteChamado,
      }).catch(() => undefined);
      if (!ok) return fechar("falha_envio", idUnico);
      await deps.registrarSaida({ empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto });
      return fechar("orientacao_enviada", idUnico);
    }
    // Variável institucional sem valor no cadastro da clínica: nunca envia texto incompleto.
    motivoPausa = `variavel_ausente:${faltando.join(",")}`;
  }

  // Sem orientação aprovada que sirva: encaminha para pessoa (nada inventado) e pausa a IA nesta conversa.
  caminhoResolucao = "equipe";
  await deps.registrarDecisao?.(e, {
    regra: "equipe", aliasUsado: null, orientacaoIds: [], perguntas: totalPerguntas, assunto: null,
    iaUsada: interpreteChamado || conferenteChamado, motivo: motivoPausa,
  }).catch(() => undefined);
  await deps.passarParaHumano(e.clienteId, motivoPausa);
  if (!await deps.alertarEquipe(`Atendimento #${e.inboxMessageId}, cliente #${e.clienteId}, requer equipe. Abra a conversa no Cockpit protegido.`)) return fechar("falha_alerta");
  const textoEnc = await deps.textoEncaminhado(e.empresaId, e.clienteNome, "sem_orientacao_aprovada");
  const ok = await deps.enviarAoPaciente(e.chatId, textoEnc);
  if (ok) await deps.registrarSaida({ empresaId: e.empresaId, clienteId: e.clienteId, chatId: e.chatId, texto: textoEnc });
  return fechar(ok ? "encaminhado_humano" : "falha_envio");
}

export interface PlanoAtendimento {
  intencao?: string;
  /** Intenção reconhecida antes de o plano virar menu/equipe (ex.: "ambigua"). Só para auditoria. */
  intencaoDetectada?: string;
  /** Quem escolheu a intenção: regra determinística ou IA (apenas classifica). */
  origemIntencao?: "regra" | "ia";
  /** Todas as intenções reconhecidas na mensagem (a principal primeiro). Nenhuma é descartada sem registro. */
  intencoes?: string[];
  /** Tempos medidos no planejamento, em milissegundos (auditoria). */
  medicoes?: { classificacaoMs: number; planejamentoMs: number };
  encaminhamento?: "registrado" | "alerta_aceito" | "falha_alerta";
  fonteOperacional?: { chave: string; variaveis?: Record<string,string> };
  pausa: string | null;
  alerta: string | null;
  resposta: string | null;
  orientacaoId: number | null;
  faqId?: number | null;
  desfecho: Desfecho;
  caminhoResolucao?: "cardapio" | "regra" | "interprete" | "conferente" | "documento" | "equipe";
  documento?: DocumentoAtendimento;
  interpreteChamado?: boolean;
  conferenteChamado?: boolean;
  aprendizChamado?: boolean;
  /** Modelos aprovados (antes das variáveis) que compõem a resposta; usados na revalidação antes do envio. */
  orientacoesUsadas?: { id: number; modelo: string }[];
}

/** Usa a MESMA decisão sem executar efeitos. O worker persiste este plano antes da rede. */
export async function planejarAtendimento(deps: DepsAtendimento, e: EntradaAtendimento): Promise<PlanoAtendimento> {
  const plano: PlanoAtendimento = {
    pausa: null, alerta: null, resposta: null, orientacaoId: null, faqId: null, desfecho: "desligado",
    caminhoResolucao: "equipe", interpreteChamado: false, conferenteChamado: false, aprendizChamado: false,
  };
  // Simulação supervisionada pode testar a classificação sem devolver ao vivo
  // uma conversa que a equipe assumiu. Nenhuma alteração de estado é persistida.
  const depsDoPlano = e.simulacao
    ? { ...deps, modoDoCliente: async () => "ia" as const }
    : deps;
  plano.desfecho = await processarAtendimento({
    ...depsDoPlano,
    responderDocumento: deps.responderDocumento ? async (entrada) => {
      const resposta = await deps.responderDocumento!(entrada);
      if (resposta?.tipo === "resposta" && resposta.documento) plano.documento = resposta.documento;
      return resposta;
    } : undefined,
    reivindicar: async () => true,
    passarParaHumano: async (_cid, motivo) => { plano.pausa = motivo; },
    alertarEquipe: async texto => { plano.alerta = texto; return true; },
    enviarAoPaciente: async (_chat, texto) => { plano.resposta = texto; return true; },
    registrarSaida: async () => {},
    registrarDesfecho: async (_id, _d, orientacaoId, meta) => {
      plano.orientacaoId = orientacaoId;
      plano.faqId = meta?.faqId ?? null;
      plano.caminhoResolucao = meta?.caminho ?? "equipe";
      plano.interpreteChamado = meta?.interpreteChamado ?? false;
      plano.conferenteChamado = meta?.conferenteChamado ?? false;
      plano.aprendizChamado = meta?.aprendizChamado ?? false;
      plano.orientacoesUsadas = meta?.orientacoesUsadas;
    },
  }, e);
  return plano;
}
