/**
 * Conversa interna do PaxCare (Área do Cliente > Comunicação > Conversa).
 * NÃO é um motor novo: reutiliza o menu e os resolvedores da Central de Atendimento
 * (menuDaClinica, resolverOpcaoNumerada, resolverPorAlias), o catálogo documental e a curadoria aprovada.
 * Regras: isolamento por clínica; nenhuma IA escreve texto; documento só é localizado (nunca se gera segunda via);
 * o que não tem resposta aprovada vai para a equipe; cada troca é medida no crédito de mensageria da própria clínica.
 * Migração aditiva: tabela própria, nada existente é alterado.
 */
import { pool } from "@workspace/db";
import {
  menuDaClinica, resolverOpcaoNumerada, resolverPorAlias, resolverExecucaoAcao, norm, type AcaoMenu,
} from "./atendimento-acoes";
import { listarCatalogo, ROTULO_TIPO, dataBR, type ItemCatalogo } from "./atendimento-catalogo-documental";
import { sendGmailMessage } from "./google-gmail";
import { podeAtenderAutomatico, registrarEvento } from "./mensageria-credito";

export type AutorChat = "cliente" | "sistema" | "equipe";
export interface DocumentoRef { documentType: string; documentId: number; rotulo: string; emitidoEm: string }
export interface MensagemChat {
  id: number; autor: AutorChat; texto: string; acaoCodigo: string | null; encaminhada: boolean;
  documentos: DocumentoRef[]; criadoEm: string;
}
export interface OpcaoMenuChat { numero: number; codigo: string; rotulo: string }

export type AvisoEmail = "enviado" | "sem_email" | "falhou" | "desligado";
export const chaveAvisoEmail = (empresaId: number) => `paxcare.chat.aviso_email.ativo.${empresaId}`;
/** Envio injetável (testes usam simulação; produção usa o Gmail conectado). */
export type EnviadorEmail = (p: { to: string; subject: string; html: string }) => Promise<{ success: boolean }>;

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Aviso por e-mail quando a equipe responde no chat. Ligado por padrão para todas as clínicas (decisão do Dr. Caio); só o valor "false" desliga.
 * O e-mail NUNCA leva o conteúdo da resposta (dado clínico): só avisa que há resposta no app.
 * Falha de e-mail não desfaz a resposta; o estado fica gravado na mensagem.
 */
export async function avisarPorEmail(empresaId: number, clienteId: number, msgId: number, enviar: EnviadorEmail = sendGmailMessage): Promise<AvisoEmail> {
  const cfg = await pool.query(`SELECT value FROM app_settings WHERE key=$1`, [chaveAvisoEmail(empresaId)]);
  let estado: AvisoEmail;
  if (cfg.rows[0]?.value === "false") estado = "desligado";
  else {
    const r = await pool.query(`SELECT c.email, e.nome FROM clients c JOIN empresas e ON e.id=c.empresa_id WHERE c.id=$1 AND c.empresa_id=$2`, [clienteId, empresaId]);
    const email = String(r.rows[0]?.email ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) estado = "sem_email";
    else {
      const clinica = esc(String(r.rows[0]?.nome ?? "Sua clínica"));
      try {
        const ok = await enviar({ to: email, subject: `${String(r.rows[0]?.nome ?? "Sua clínica")}: você tem uma resposta no aplicativo`,
          html: `<p>Olá.</p><p>A equipe da <b>${clinica}</b> respondeu a sua mensagem. Abra o aplicativo, aba Comunicação, quadro Conversa, para ler.</p><p>Por segurança, não escrevemos o conteúdo por e-mail.</p>` });
        estado = ok.success ? "enviado" : "falhou";
      } catch { estado = "falhou"; }
    }
  }
  await pool.query(`UPDATE paxcare_chat_mensagens SET aviso_email=$2 WHERE id=$1`, [msgId, estado]);
  return estado;
}

export class ChatInvalido extends Error {}

let pronto: Promise<void> | null = null;
export function garantirChat(): Promise<void> {
  pronto ??= (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS paxcare_chat_mensagens (
      id BIGSERIAL PRIMARY KEY,
      empresa_id INTEGER NOT NULL,
      cliente_id INTEGER NOT NULL,
      autor TEXT NOT NULL CHECK (autor IN ('cliente','sistema','equipe')),
      texto TEXT NOT NULL,
      acao_codigo TEXT,
      encaminhada BOOLEAN NOT NULL DEFAULT FALSE,
      documentos JSONB NOT NULL DEFAULT '[]'::jsonb,
      respondida_por INTEGER,
      lida_pela_equipe_em TIMESTAMPTZ,
      aviso_email TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`ALTER TABLE paxcare_chat_mensagens ADD COLUMN IF NOT EXISTS aviso_email TEXT`);
    await pool.query(`CREATE INDEX IF NOT EXISTS paxcare_chat_conversa_idx ON paxcare_chat_mensagens (empresa_id, cliente_id, id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS paxcare_chat_pendente_idx ON paxcare_chat_mensagens (empresa_id, id) WHERE encaminhada AND lida_pela_equipe_em IS NULL`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

const linha = (x: Record<string, unknown>): MensagemChat => ({
  id: Number(x.id), autor: x.autor as AutorChat, texto: String(x.texto), acaoCodigo: (x.acao_codigo as string | null) ?? null,
  encaminhada: x.encaminhada === true, documentos: (x.documentos as DocumentoRef[]) ?? [], criadoEm: new Date(x.criado_em as string).toISOString(),
});

async function clienteDaClinica(clienteId: number): Promise<{ empresaId: number; locationId: number | null; nome: string }> {
  const r = await pool.query(`SELECT empresa_id, location_id, name FROM clients WHERE id=$1 AND status='active' AND deleted_at IS NULL`, [clienteId]);
  const c = r.rows[0];
  if (!c) throw new ChatInvalido("cliente_nao_encontrado");
  return { empresaId: Number(c.empresa_id), locationId: c.location_id == null ? null : Number(c.location_id), nome: String(c.name) };
}

const opcoes = (acoes: AcaoMenu[]): OpcaoMenuChat[] => acoes.map((a, i) => ({ numero: i + 1, codigo: a.codigo, rotulo: a.rotulo }));

/** Abre a conversa: histórico persistente + menu da clínica (o mesmo dos outros canais). */
export async function abrirConversa(clienteId: number): Promise<{ mensagens: MensagemChat[]; menu: OpcaoMenuChat[]; segmentos: string[] }> {
  await garantirChat();
  const c = await clienteDaClinica(clienteId);
  const [h, m] = await Promise.all([
    pool.query(`SELECT * FROM (SELECT * FROM paxcare_chat_mensagens WHERE empresa_id=$1 AND cliente_id=$2 ORDER BY id DESC LIMIT 100) t ORDER BY id`, [c.empresaId, clienteId]),
    menuDaClinica(c.empresaId),
  ]);
  return { mensagens: h.rows.map(linha), menu: opcoes(m.acoes), segmentos: m.segmentos };
}

const frase = {
  equipe: "Recebemos sua mensagem. Nossa equipe vai responder aqui mesmo, no horário de atendimento da clínica.",
  semCredito: "Recebemos sua mensagem. Nossa equipe vai responder aqui mesmo, no horário de atendimento da clínica.",
  docNenhum: "Não encontrei esse documento emitido no seu cadastro. Avisei a equipe, que vai conferir e responder aqui.",
  moduloIndisponivel: "Esse recurso ainda não está disponível por aqui. Avisei a equipe, que vai responder aqui.",
  orientacaoSem: "Essa informação precisa ser confirmada pela equipe. Avisei a clínica, que vai responder aqui.",
};

interface Resposta { texto: string; encaminhar: boolean; documentos?: DocumentoRef[]; resolvida?: boolean }

function ref(d: ItemCatalogo): DocumentoRef {
  return { documentType: d.documentType, documentId: d.documentId, rotulo: d.label, emitidoEm: d.issuedAt };
}

async function responderDocumento(a: AcaoMenu, c: { empresaId: number; locationId: number | null }, clienteId: number): Promise<Resposta> {
  if (c.locationId === null) return { texto: frase.docNenhum, encaminhar: true };
  const tipo = String((a.parametros as { tipo?: unknown }).tipo ?? "");
  const posicao = String((a.parametros as { posicao?: unknown }).posicao ?? "ultimo");
  const catalogo = (await listarCatalogo({ clienteId, empresaId: c.empresaId, locationId: c.locationId })).filter((d) => d.documentType === tipo);
  const idx = posicao === "penultimo" ? 1 : 0; // catálogo vem do mais recente para o mais antigo
  const d = catalogo[idx];
  if (!d) return { texto: frase.docNenhum, encaminhar: true };
  return {
    texto: `Localizei: ${ROTULO_TIPO[d.documentType] ?? d.documentType} — ${d.label}, emitido em ${dataBR(d.issuedAt)}. Toque em "Abrir meus documentos" para ver o arquivo original. Nenhuma nova via é gerada.`,
    encaminhar: false, documentos: [ref(d)], resolvida: true,
  };
}

async function responderOrientacao(a: AcaoMenu, empresaId: number, clienteId: number): Promise<Resposta> {
  const assunto = String((a.parametros as { assunto?: unknown }).assunto ?? "");
  if (assunto === "endereco") {
    const r = await pool.query(`SELECT nome,endereco,bairro,cidade,estado,cep FROM empresas WHERE id=$1`, [empresaId]);
    const x = r.rows[0];
    if (x?.endereco?.trim()) {
      const cidade = [x.cidade?.trim(), x.estado?.trim()].filter(Boolean).join("/");
      const partes = [x.nome?.trim(), x.endereco.trim(), x.bairro?.trim(), cidade, x.cep?.trim() ? `CEP ${x.cep.trim()}` : ""].filter(Boolean);
      return { texto: partes.join("\n"), encaminhar: false, resolvida: true };
    }
  }
  if (assunto === "retorno") {
    const r = await pool.query(`SELECT scheduled_date, scheduled_time FROM sessions
      WHERE empresa_id=$1 AND client_id=$2 AND status IN ('scheduled','confirmed') AND NOT agenda_archived AND scheduled_date >= to_char(NOW() AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')
      ORDER BY scheduled_date, scheduled_time LIMIT 1`, [empresaId, clienteId]);
    const s = r.rows[0];
    if (s) return { texto: `Seu próximo atendimento está marcado para ${dataBR(String(s.scheduled_date))} às ${String(s.scheduled_time).slice(0, 5)}.`, encaminhar: false, resolvida: true };
  }
  // Curadoria aprovada da clínica: correspondência exata de tema ou pergunta de exemplo; nunca aproximação.
  const alvos = new Set([a.rotulo, ...a.aliases].map(norm));
  const r = await pool.query(`SELECT tema, perguntas_exemplo, resposta FROM orientacoes_aprovadas WHERE empresa_id=$1 AND status='aprovada' ORDER BY id LIMIT 500`, [empresaId]);
  const achadas = (r.rows as Array<{ tema: string; perguntas_exemplo: string | null; resposta: string }>).filter((o) =>
    alvos.has(norm(o.tema)) || String(o.perguntas_exemplo ?? "").split("\n").some((p) => alvos.has(norm(p))));
  if (achadas.length === 1 && achadas[0].resposta.trim()) return { texto: achadas[0].resposta.trim(), encaminhar: false, resolvida: true };
  return { texto: frase.orientacaoSem, encaminhar: true };
}

async function decidir(a: AcaoMenu | null, c: { empresaId: number; locationId: number | null }, clienteId: number): Promise<Resposta> {
  if (!a) return { texto: frase.equipe, encaminhar: true };
  switch (a.tipoAcao) {
    case "texto": {
      const t = (a.parametros as { texto?: unknown }).texto;
      return typeof t === "string" && t.trim() ? { texto: t.trim(), encaminhar: false, resolvida: true } : { texto: frase.equipe, encaminhar: true };
    }
    case "humano": return { texto: frase.equipe, encaminhar: true };
    case "documento": return responderDocumento(a, c, clienteId);
    case "orientacao": return responderOrientacao(a, c.empresaId, clienteId);
    // Módulo ainda sem entrega pelo chat nunca finge resposta: a equipe assume (resolverExecucaoAcao diz o motivo).
    case "modulo": void resolverExecucaoAcao(a); return { texto: frase.moduloIndisponivel, encaminhar: true };
  }
}

async function gravar(empresaId: number, clienteId: number, autor: AutorChat, texto: string, o: { acao?: string | null; encaminhada?: boolean; documentos?: DocumentoRef[]; por?: number | null } = {}): Promise<MensagemChat> {
  const r = await pool.query(
    `INSERT INTO paxcare_chat_mensagens (empresa_id,cliente_id,autor,texto,acao_codigo,encaminhada,documentos,respondida_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING *`,
    [empresaId, clienteId, autor, texto, o.acao ?? null, o.encaminhada ?? false, JSON.stringify(o.documentos ?? []), o.por ?? null]);
  return linha(r.rows[0]);
}

/** Medição por uso da clínica (sem cobrança real aqui: o extrato e a tarifa são da clínica). Falha de medição nunca derruba a conversa. */
async function medir(empresaId: number, tipo: "recebida" | "enviada" | "solucionada", msgId: number): Promise<void> {
  try { await registrarEvento({ empresaId, tipo, chave: `paxcare-chat:${msgId}:${tipo}`, conversaRef: `paxcare:${empresaId}`, descricao: "Conversa PaxCare" }); }
  catch { /* registrado no log de erro pela infraestrutura; a medição pode ser reconciliada pelo extrato */ }
}

/** Mensagem do cliente (texto livre, número do menu ou botão do menu). */
export async function enviarDoCliente(clienteId: number, p: { texto?: string; acaoCodigo?: string }): Promise<{ mensagens: MensagemChat[] }> {
  await garantirChat();
  const c = await clienteDaClinica(clienteId);
  const acoes = (await menuDaClinica(c.empresaId)).acoes;
  let acao: AcaoMenu | null = null;
  let texto = (p.texto ?? "").trim();
  if (p.acaoCodigo) {
    acao = acoes.find((x) => x.codigo === p.acaoCodigo) ?? null;
    if (!acao) throw new ChatInvalido("acao_invalida");
    texto = acao.rotulo;
  } else {
    if (!texto) throw new ChatInvalido("mensagem_vazia");
    if (texto.length > 1000) throw new ChatInvalido("mensagem_longa_demais");
    acao = resolverOpcaoNumerada(texto, acoes) ?? resolverPorAlias(texto, acoes);
  }
  const entrada = await gravar(c.empresaId, clienteId, "cliente", texto, { acao: acao?.codigo ?? null });
  await medir(c.empresaId, "recebida", entrada.id);

  const credito = await podeAtenderAutomatico(c.empresaId).catch(() => ({ pode: false }));
  const r = credito.pode ? await decidir(acao, c, clienteId).catch(() => ({ texto: frase.equipe, encaminhar: true } as Resposta))
    : { texto: frase.semCredito, encaminhar: true };
  const saida = await gravar(c.empresaId, clienteId, "sistema", r.texto, { acao: acao?.codigo ?? null, encaminhada: r.encaminhar, documentos: r.documentos });
  await medir(c.empresaId, "enviada", saida.id);
  if (r.resolvida) await medir(c.empresaId, "solucionada", saida.id);
  return { mensagens: [entrada, saida] };
}

/* ---------------------------- Lado da equipe (clínica da sessão) ---------------------------- */

export async function pendentesDaEquipe(empresaId: number) {
  await garantirChat();
  const r = await pool.query(`SELECT m.cliente_id, c.name AS cliente_nome, COUNT(*)::int AS pendentes, MAX(m.criado_em) AS ultima
    FROM paxcare_chat_mensagens m JOIN clients c ON c.id=m.cliente_id AND c.empresa_id=m.empresa_id
    WHERE m.empresa_id=$1 AND m.encaminhada AND m.lida_pela_equipe_em IS NULL GROUP BY m.cliente_id, c.name ORDER BY MAX(m.criado_em) DESC LIMIT 100`, [empresaId]);
  return r.rows.map((x) => ({ clienteId: Number(x.cliente_id), clienteNome: String(x.cliente_nome), pendentes: Number(x.pendentes), ultima: new Date(x.ultima).toISOString() }));
}

export async function conversaParaEquipe(empresaId: number, clienteId: number): Promise<MensagemChat[]> {
  await garantirChat();
  const r = await pool.query(`SELECT * FROM (SELECT * FROM paxcare_chat_mensagens WHERE empresa_id=$1 AND cliente_id=$2 ORDER BY id DESC LIMIT 200) t ORDER BY id`, [empresaId, clienteId]);
  return r.rows.map(linha);
}

export async function responderPelaEquipe(empresaId: number, clienteId: number, texto: string, usuarioId: number | null): Promise<MensagemChat> {
  await garantirChat();
  const t = texto.trim();
  if (!t || t.length > 2000) throw new ChatInvalido("texto_invalido");
  const ok = await pool.query(`SELECT 1 FROM clients WHERE id=$1 AND empresa_id=$2`, [clienteId, empresaId]);
  if (!ok.rows.length) throw new ChatInvalido("cliente_de_outra_clinica");
  const m = await gravar(empresaId, clienteId, "equipe", t, { por: usuarioId });
  await pool.query(`UPDATE paxcare_chat_mensagens SET lida_pela_equipe_em=NOW() WHERE empresa_id=$1 AND cliente_id=$2 AND encaminhada AND lida_pela_equipe_em IS NULL AND id<$3`, [empresaId, clienteId, m.id]);
  await medir(empresaId, "enviada", m.id);
  await avisarPorEmail(empresaId, clienteId, m.id).catch(() => undefined);
  return m;
}
