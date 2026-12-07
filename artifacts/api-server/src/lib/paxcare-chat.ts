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
  const r = await pool.query(`SELECT c.email, e.nome FROM clients c JOIN empresas e ON e.id=c.empresa_id WHERE c.id=$1 AND c.empresa_id=$2`, [clienteId, empresaId]);
  return enviarAviso(empresaId, msgId, r.rows[0]?.email, r.rows[0]?.nome, enviar);
}

/** Mesmo aviso para a conta global quando a clínica não tem cadastro local: o e-mail é o da própria conta do paciente. */
export async function avisarPorEmailConta(empresaId: number, contaId: number, msgId: number, enviar: EnviadorEmail = sendGmailMessage): Promise<AvisoEmail> {
  const r = await pool.query(`SELECT c.email, (SELECT nome FROM empresas WHERE id=$2) AS nome FROM paxcare_contas pc JOIN clients c ON c.id=pc.client_origem_id WHERE pc.id=$1`, [contaId, empresaId]);
  return enviarAviso(empresaId, msgId, r.rows[0]?.email, r.rows[0]?.nome, enviar);
}

async function enviarAviso(empresaId: number, msgId: number, emailBruto: unknown, nomeClinica: unknown, enviar: EnviadorEmail): Promise<AvisoEmail> {
  const cfg = await pool.query(`SELECT value FROM app_settings WHERE key=$1`, [chaveAvisoEmail(empresaId)]);
  let estado: AvisoEmail;
  if (cfg.rows[0]?.value === "false") estado = "desligado";
  else {
    const email = String(emailBruto ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) estado = "sem_email";
    else {
      const clinica = esc(String(nomeClinica ?? "Sua clínica"));
      try {
        const ok = await enviar({ to: email, subject: `${String(nomeClinica ?? "Sua clínica")}: você tem uma resposta no aplicativo`,
          html: `<p>Olá.</p><p>A equipe da <b>${clinica}</b> respondeu a sua mensagem. Abra o aplicativo, aba Comunicação, quadro Conversa, para ler.</p><p>Por segurança, não escrevemos o conteúdo por e-mail.</p>` });
        estado = ok.success ? "enviado" : "falhou";
      } catch { estado = "falhou"; }
    }
  }
  await pool.query(`UPDATE paxcare_chat_mensagens SET aviso_email=$2 WHERE id=$1`, [msgId, estado]);
  return estado;
}

export class ChatInvalido extends Error {}
/** Vínculo ausente ou revogado: nenhuma leitura nem escrita. O código distingue o caso para o paciente; a equipe recebe resposta uniforme. */
export class VinculoBloqueado extends ChatInvalido {}

export const AVISO_SEPARACAO = "As mensagens de cada clínica ficam separadas. Nada que você escreve aqui é compartilhado automaticamente com outra clínica.";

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
    // Identidade global PAXCARE (conta) separada dos cadastros clínicos locais. Tudo aditivo; nada é apagado.
    await pool.query(`CREATE TABLE IF NOT EXISTS paxcare_contas (
      id SERIAL PRIMARY KEY, client_origem_id INTEGER NOT NULL UNIQUE, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS paxcare_conta_clientes (
      id SERIAL PRIMARY KEY, conta_id INTEGER NOT NULL, empresa_id INTEGER NOT NULL, client_id INTEGER NOT NULL,
      origem TEXT NOT NULL DEFAULT 'cadastro_local', criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (conta_id, empresa_id), UNIQUE (client_id))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS paxcare_chat_auditoria (
      id BIGSERIAL PRIMARY KEY, conta_id INTEGER NOT NULL, empresa_id INTEGER NOT NULL, evento TEXT NOT NULL,
      detalhe TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`ALTER TABLE paxcare_chat_mensagens ADD COLUMN IF NOT EXISTS conta_id INTEGER`);
    await pool.query(`ALTER TABLE paxcare_chat_mensagens ADD COLUMN IF NOT EXISTS chave_cliente TEXT`);
    await pool.query(`ALTER TABLE paxcare_chat_mensagens ADD COLUMN IF NOT EXISTS ref_id BIGINT`);
    await pool.query(`ALTER TABLE paxcare_chat_mensagens ALTER COLUMN cliente_id DROP NOT NULL`);
    await pool.query(`CREATE INDEX IF NOT EXISTS paxcare_chat_conta_idx ON paxcare_chat_mensagens (empresa_id, conta_id, id)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS paxcare_chat_dedup_ux ON paxcare_chat_mensagens (empresa_id, conta_id, chave_cliente) WHERE chave_cliente IS NOT NULL`);
    // Mensagens antigas (clínica de origem) passam a pertencer à conta, sem perder nenhuma.
    await pool.query(`UPDATE paxcare_chat_mensagens m SET conta_id=a.conta_id FROM paxcare_conta_clientes a WHERE m.conta_id IS NULL AND a.empresa_id=m.empresa_id AND a.client_id=m.cliente_id`);
    await pool.query(`INSERT INTO paxcare_contas (client_origem_id) SELECT DISTINCT cliente_id FROM paxcare_chat_mensagens WHERE conta_id IS NULL AND cliente_id IS NOT NULL ON CONFLICT DO NOTHING`);
    await pool.query(`INSERT INTO paxcare_conta_clientes (conta_id, empresa_id, client_id, origem)
      SELECT c.id, m.empresa_id, m.cliente_id, 'legado' FROM (SELECT DISTINCT empresa_id, cliente_id FROM paxcare_chat_mensagens WHERE conta_id IS NULL AND cliente_id IS NOT NULL) m
      JOIN paxcare_contas c ON c.client_origem_id=m.cliente_id ON CONFLICT DO NOTHING`);
    await pool.query(`UPDATE paxcare_chat_mensagens m SET conta_id=a.conta_id FROM paxcare_conta_clientes a WHERE m.conta_id IS NULL AND a.empresa_id=m.empresa_id AND a.client_id=m.cliente_id`);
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

export interface ContextoConversa {
  contaId: number; origemClienteId: number; empresaId: number; clinicaNome: string;
  /** Cadastro local da conta nesta clínica (null = conta vinculada sem cadastro local; nenhum prontuário é copiado). */
  clienteLocalId: number | null; locationId: number | null; nome: string;
}
export type EstadoVinculo = "ativo" | "revogado" | "inexistente";

/** Conta global do usuário autenticado (token → cadastro → conta). Cria a conta na primeira vez; nunca troca de conta sozinha. */
async function contaDoCliente(clienteId: number): Promise<{ contaId: number; origemClienteId: number; empresaOrigemId: number; nome: string }> {
  const c = await clienteDaClinica(clienteId);
  const ja = await pool.query(`SELECT a.conta_id, p.client_origem_id FROM paxcare_conta_clientes a JOIN paxcare_contas p ON p.id=a.conta_id WHERE a.client_id=$1`, [clienteId]);
  if (ja.rows[0]) return { contaId: Number(ja.rows[0].conta_id), origemClienteId: Number(ja.rows[0].client_origem_id), empresaOrigemId: c.empresaId, nome: c.nome };
  const conta = await pool.query(`INSERT INTO paxcare_contas (client_origem_id) VALUES ($1) ON CONFLICT (client_origem_id) DO UPDATE SET client_origem_id=EXCLUDED.client_origem_id RETURNING id`, [clienteId]);
  const contaId = Number(conta.rows[0].id);
  await pool.query(`INSERT INTO paxcare_conta_clientes (conta_id, empresa_id, client_id, origem) VALUES ($1,$2,$3,'origem') ON CONFLICT DO NOTHING`, [contaId, c.empresaId, clienteId]);
  return { contaId, origemClienteId: clienteId, empresaOrigemId: c.empresaId, nome: c.nome };
}

async function vinculosDaConta(contaId: number): Promise<Array<{ empresa_id: number; status: string }>> {
  try {
    const r = await pool.query(`SELECT v.empresa_id, v.status FROM paxcare_vinculos v
      WHERE v.client_id IN (SELECT client_origem_id FROM paxcare_contas WHERE id=$1 UNION SELECT client_id FROM paxcare_conta_clientes WHERE conta_id=$1)`, [contaId]);
    return r.rows.map((x) => ({ empresa_id: Number(x.empresa_id), status: String(x.status) }));
  } catch (e) {
    if ((e as { code?: string }).code === "42P01") return []; // PaxCare ainda sem a tabela de vínculos: vale só o cadastro local
    throw e;
  }
}

/** Regra única: linha de vínculo manda (revogado bloqueia); sem linha, vale o cadastro local verificado (clínica de origem). */
async function estadoDoVinculo(contaId: number, empresaId: number): Promise<{ estado: EstadoVinculo; clienteLocalId: number | null }> {
  const [assoc, vinc] = await Promise.all([
    pool.query(`SELECT client_id FROM paxcare_conta_clientes WHERE conta_id=$1 AND empresa_id=$2`, [contaId, empresaId]),
    vinculosDaConta(contaId),
  ]);
  const doEmpresa = vinc.filter((v) => v.empresa_id === empresaId);
  const clienteLocalId = assoc.rows[0] ? Number(assoc.rows[0].client_id) : null;
  if (doEmpresa.some((v) => v.status !== "ativo")) return { estado: "revogado", clienteLocalId };
  if (doEmpresa.length) return { estado: "ativo", clienteLocalId };
  return { estado: clienteLocalId !== null ? "ativo" : "inexistente", clienteLocalId };
}

async function auditar(contaId: number, empresaId: number, evento: string, detalhe?: string): Promise<void> {
  try { await pool.query(`INSERT INTO paxcare_chat_auditoria (conta_id, empresa_id, evento, detalhe) VALUES ($1,$2,$3,$4)`, [contaId, empresaId, evento, detalhe ?? null]); }
  catch { /* auditoria nunca derruba a conversa */ }
}

/** Registro documental estrito: se não puder registrar a autorização, não liberar o arquivo. */
export async function registrarAcessoOriginalCam(
  c: ContextoConversa, ref: { tipo: string; id: number }, evento: "original_autorizado" | "original_resposta_concluida",
) {
  const r = await pool.query(`INSERT INTO paxcare_chat_auditoria (conta_id,empresa_id,evento,detalhe)
    VALUES ($1,$2,$3,$4) RETURNING id`,
    [c.contaId,c.empresaId,evento,JSON.stringify({clienteId:c.clienteLocalId,tipo:ref.tipo,documentoId:ref.id,canal:"paxcare"})]);
  return String(r.rows[0].id);
}

/** A conversa legada não concede, por associação implícita, acesso a documentos. */
export async function validarVinculoDocumental(c: ContextoConversa, banco: Pick<typeof pool,"query">=pool): Promise<void> {
  const [vinculos, associacoes] = await Promise.all([
    banco.query(`SELECT v.status FROM paxcare_vinculos v WHERE v.empresa_id=$2 AND v.client_id IN
      (SELECT client_origem_id FROM paxcare_contas WHERE id=$1 UNION SELECT client_id FROM paxcare_conta_clientes WHERE conta_id=$1)`,[c.contaId,c.empresaId]),
    banco.query(`SELECT client_id FROM paxcare_conta_clientes WHERE conta_id=$1 AND empresa_id=$2`,[c.contaId,c.empresaId]),
  ]).catch(e=>{if((e as {code?:string}).code==="42P01")throw new VinculoBloqueado("vinculo_documental_nao_configurado");throw e;});
  if (vinculos.rows.length!==1 || vinculos.rows[0].status!=="ativo" || associacoes.rows.length!==1 ||
    Number(associacoes.rows[0].client_id)!==c.clienteLocalId) {
    throw new VinculoBloqueado("vinculo_documental_ativo_inequivoco_necessario");
  }
}

/** Resolve conta + clínica escolhida e VALIDA o vínculo no servidor. empresaSolicitada vem do cliente e nunca é confiada sem esta checagem. */
export async function resolverContexto(clienteId: number, empresaSolicitada?: number | null, auditarSelecao = false): Promise<ContextoConversa> {
  const conta = await contaDoCliente(clienteId);
  const empresaId = empresaSolicitada ?? conta.empresaOrigemId;
  if (!Number.isSafeInteger(empresaId) || empresaId < 1) throw new ChatInvalido("clinica_invalida");
  const st = await estadoDoVinculo(conta.contaId, empresaId);
  if (st.estado !== "ativo") {
    await auditar(conta.contaId, empresaId, st.estado === "revogado" ? "bloqueio_vinculo_revogado" : "bloqueio_sem_vinculo");
    throw new VinculoBloqueado(st.estado === "revogado" ? "vinculo_revogado" : "sem_vinculo");
  }
  const emp = await pool.query(`SELECT nome FROM empresas WHERE id=$1`, [empresaId]);
  let locationId: number | null = null;
  if (st.clienteLocalId !== null) {
    const l = await pool.query(`SELECT location_id FROM clients WHERE id=$1 AND empresa_id=$2 AND status='active' AND deleted_at IS NULL`, [st.clienteLocalId, empresaId]);
    if (l.rows[0]) locationId = l.rows[0].location_id == null ? null : Number(l.rows[0].location_id);
  }
  if (auditarSelecao && empresaSolicitada) await auditar(conta.contaId, empresaId, "selecao_clinica");
  return { contaId: conta.contaId, origemClienteId: conta.origemClienteId, empresaId, clinicaNome: String(emp.rows[0]?.nome ?? ""),
    clienteLocalId: st.clienteLocalId, locationId, nome: conta.nome };
}

/** Clínicas da conta para o seletor do paciente: vínculo ativo, revogado (bloqueio explícito) ou cadastro de origem. */
export async function listarClinicasDaConversa(clienteId: number): Promise<{ padraoEmpresaId: number; clinicas: Array<{ empresaId: number; nome: string; estado: "ativo" | "revogado"; origem: boolean }>; aviso: string }> {
  await garantirChat();
  const conta = await contaDoCliente(clienteId);
  const [assoc, vinc] = await Promise.all([
    pool.query(`SELECT empresa_id FROM paxcare_conta_clientes WHERE conta_id=$1`, [conta.contaId]), vinculosDaConta(conta.contaId)]);
  const ids = [...new Set<number>([...assoc.rows.map((x) => Number(x.empresa_id)), ...vinc.map((v) => v.empresa_id)])];
  const nomes = ids.length ? await pool.query(`SELECT id, nome FROM empresas WHERE id = ANY($1::int[])`, [ids]) : { rows: [] as Array<{ id: number; nome: string }> };
  const nome = new Map(nomes.rows.map((x) => [Number(x.id), String(x.nome)]));
  const clinicas = ids.map((empresaId) => {
    const doEmpresa = vinc.filter((v) => v.empresa_id === empresaId);
    const temAssoc = assoc.rows.some((x) => Number(x.empresa_id) === empresaId);
    const ativo = doEmpresa.some((v) => v.status === "ativo") || (!doEmpresa.length && temAssoc);
    return { empresaId, nome: nome.get(empresaId) ?? `Clínica ${empresaId}`, estado: (ativo ? "ativo" : "revogado") as "ativo" | "revogado", origem: empresaId === conta.empresaOrigemId };
  }).sort((x, y) => Number(y.origem) - Number(x.origem) || x.nome.localeCompare(y.nome));
  return { padraoEmpresaId: conta.empresaOrigemId, clinicas, aviso: AVISO_SEPARACAO };
}

/** Abre a conversa da clínica escolhida (padrão: clínica de origem): histórico persistente + menu da clínica. */
export async function abrirConversa(clienteId: number, empresaId?: number | null): Promise<{ mensagens: MensagemChat[]; menu: OpcaoMenuChat[]; segmentos: string[]; clinica: { empresaId: number; nome: string }; aviso: string }> {
  await garantirChat();
  const c = await resolverContexto(clienteId, empresaId, true);
  const [h, m] = await Promise.all([
    pool.query(`SELECT * FROM (SELECT * FROM paxcare_chat_mensagens WHERE empresa_id=$1 AND conta_id=$2 ORDER BY id DESC LIMIT 100) t ORDER BY id`, [c.empresaId, c.contaId]),
    menuDaClinica(c.empresaId),
  ]);
  return { mensagens: h.rows.map(linha), menu: opcoes(m.acoes), segmentos: m.segmentos, clinica: { empresaId: c.empresaId, nome: c.clinicaNome }, aviso: AVISO_SEPARACAO };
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

async function gravar(empresaId: number, contaId: number, clienteId: number | null, autor: AutorChat, texto: string, o: { acao?: string | null; encaminhada?: boolean; documentos?: DocumentoRef[]; por?: number | null; chave?: string | null; refId?: number | null } = {}): Promise<MensagemChat | null> {
  const r = await pool.query(
    `INSERT INTO paxcare_chat_mensagens (empresa_id,conta_id,cliente_id,autor,texto,acao_codigo,encaminhada,documentos,respondida_por,chave_cliente,ref_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) ON CONFLICT (empresa_id,conta_id,chave_cliente) WHERE chave_cliente IS NOT NULL DO NOTHING RETURNING *`,
    [empresaId, contaId, clienteId, autor, texto, o.acao ?? null, o.encaminhada ?? false, JSON.stringify(o.documentos ?? []), o.por ?? null, o.chave ?? null, o.refId ?? null]);
  return r.rows[0] ? linha(r.rows[0]) : null;
}

/** Medição por uso da clínica (sem cobrança real aqui: o extrato e a tarifa são da clínica). Falha de medição nunca derruba a conversa. */
async function medir(empresaId: number, tipo: "recebida" | "enviada" | "solucionada", msgId: number): Promise<void> {
  try { await registrarEvento({ empresaId, tipo, chave: `paxcare-chat:${msgId}:${tipo}`, conversaRef: `paxcare:${empresaId}`, descricao: "Conversa PaxCare" }); }
  catch { /* registrado no log de erro pela infraestrutura; a medição pode ser reconciliada pelo extrato */ }
}

/** Mensagem do cliente (texto livre, número do menu ou botão do menu) para a clínica escolhida. `chave` torna o envio idempotente. */
export async function enviarDoCliente(clienteId: number, p: { texto?: string; acaoCodigo?: string; empresaId?: number | null; chave?: string | null }): Promise<{ mensagens: MensagemChat[]; duplicada?: boolean }> {
  await garantirChat();
  const chave = p.chave == null || p.chave === "" ? null : String(p.chave);
  if (chave !== null && !/^[A-Za-z0-9_-]{8,80}$/.test(chave)) throw new ChatInvalido("chave_invalida");
  const c = await resolverContexto(clienteId, p.empresaId);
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
  const entrada = await gravar(c.empresaId, c.contaId, c.clienteLocalId, "cliente", texto, { acao: acao?.codigo ?? null, chave });
  if (!entrada) {
    // Reenvio da mesma mensagem (duplo toque, nova tentativa de rede): devolve o que já existe, sem processar de novo.
    const ja = await pool.query(`SELECT * FROM paxcare_chat_mensagens WHERE empresa_id=$1 AND conta_id=$2 AND chave_cliente=$3`, [c.empresaId, c.contaId, chave]);
    const resp = ja.rows[0] ? await pool.query(`SELECT * FROM paxcare_chat_mensagens WHERE empresa_id=$1 AND conta_id=$2 AND ref_id=$3 ORDER BY id`, [c.empresaId, c.contaId, ja.rows[0].id]) : { rows: [] };
    return { mensagens: [...ja.rows, ...resp.rows].map(linha), duplicada: true };
  }
  await medir(c.empresaId, "recebida", entrada.id);

  const credito = await podeAtenderAutomatico(c.empresaId).catch(() => ({ pode: false }));
  let documentosAutorizados=true;
  if(acao?.tipoAcao==="documento"){
    try{await validarVinculoDocumental(c);}catch{documentosAutorizados=false;}
  }
  // Sem cadastro local nesta clínica não há prontuário a consultar: documentos e retorno vão para a equipe.
  const r = !documentosAutorizados ? {texto:frase.equipe,encaminhar:true} : credito.pode ? await decidir(acao, { empresaId: c.empresaId, locationId: c.locationId }, c.clienteLocalId ?? 0).catch(() => ({ texto: frase.equipe, encaminhar: true } as Resposta))
    : { texto: frase.semCredito, encaminhar: true };
  const saida = (await gravar(c.empresaId, c.contaId, c.clienteLocalId, "sistema", r.texto, { acao: acao?.codigo ?? null, encaminhada: r.encaminhar, documentos: r.documentos, refId: entrada.id }))!;
  await medir(c.empresaId, "enviada", saida.id);
  if (r.resolvida) await medir(c.empresaId, "solucionada", saida.id);
  return { mensagens: [entrada, saida] };
}

/* ---------------------------- Lado da equipe (clínica da sessão) ---------------------------- */

/** Conta de um cadastro local DA CLÍNICA da sessão. Cadastro de outra clínica nunca resolve; sem conta ainda, cria a partir do cadastro verificado. */
async function contaDoCadastroLocal(empresaId: number, clienteId: number, criar: boolean): Promise<number | null> {
  const a = await pool.query(`SELECT conta_id FROM paxcare_conta_clientes WHERE empresa_id=$1 AND client_id=$2`, [empresaId, clienteId]);
  if (a.rows[0]) return Number(a.rows[0].conta_id);
  if (!criar) return null;
  const ok = await pool.query(`SELECT 1 FROM clients WHERE id=$1 AND empresa_id=$2`, [clienteId, empresaId]);
  if (!ok.rows.length) return null;
  return (await contaDoCliente(clienteId)).contaId;
}

/** Cadastro local de uma clínica pode ser associado à conta global SOMENTE com verificação feita pelo servidor (a clínica e o cadastro conferem). */
export async function associarCadastroLocal(contaId: number, empresaId: number, clienteId: number): Promise<void> {
  await garantirChat();
  const ok = await pool.query(`SELECT 1 FROM clients WHERE id=$1 AND empresa_id=$2 AND status='active' AND deleted_at IS NULL`, [clienteId, empresaId]);
  if (!ok.rows.length) throw new ChatInvalido("cliente_de_outra_clinica");
  const r = await pool.query(`INSERT INTO paxcare_conta_clientes (conta_id, empresa_id, client_id, origem) VALUES ($1,$2,$3,'associacao_verificada') ON CONFLICT DO NOTHING RETURNING id`, [contaId, empresaId, clienteId]);
  if (!r.rows[0]) throw new ChatInvalido("associacao_conflitante");
  await auditar(contaId, empresaId, "associacao_cadastro_local", `cliente ${clienteId}`);
}

async function exigirVinculoAtivo(contaId: number, empresaId: number): Promise<{ clienteLocalId: number | null }> {
  const st = await estadoDoVinculo(contaId, empresaId);
  if (st.estado !== "ativo") throw new VinculoBloqueado(st.estado === "revogado" ? "vinculo_revogado" : "sem_vinculo");
  return { clienteLocalId: st.clienteLocalId };
}

export async function pendentesDaEquipe(empresaId: number) {
  await garantirChat();
  const r = await pool.query(`SELECT m.conta_id, a.client_id AS cliente_id, COALESCE(lc.name, oc.name) AS cliente_nome, COUNT(*)::int AS pendentes, MAX(m.criado_em) AS ultima
    FROM paxcare_chat_mensagens m
    JOIN paxcare_contas pc ON pc.id=m.conta_id
    JOIN clients oc ON oc.id=pc.client_origem_id
    LEFT JOIN paxcare_conta_clientes a ON a.conta_id=m.conta_id AND a.empresa_id=m.empresa_id
    LEFT JOIN clients lc ON lc.id=a.client_id
    WHERE m.empresa_id=$1 AND m.encaminhada AND m.lida_pela_equipe_em IS NULL
    GROUP BY m.conta_id, a.client_id, lc.name, oc.name ORDER BY MAX(m.criado_em) DESC LIMIT 100`, [empresaId]);
  const itens = [];
  for (const x of r.rows) {
    // Vínculo revogado: a clínica deixa de ver a conversa imediatamente (registros ficam retidos).
    if ((await estadoDoVinculo(Number(x.conta_id), empresaId)).estado !== "ativo") continue;
    itens.push({ contaId: Number(x.conta_id), clienteId: x.cliente_id == null ? null : Number(x.cliente_id), clienteNome: String(x.cliente_nome),
      pendentes: Number(x.pendentes), ultima: new Date(x.ultima).toISOString() });
  }
  return itens;
}

export async function conversaParaEquipePorConta(empresaId: number, contaId: number): Promise<MensagemChat[]> {
  await garantirChat();
  await exigirVinculoAtivo(contaId, empresaId);
  const r = await pool.query(`SELECT * FROM (SELECT * FROM paxcare_chat_mensagens WHERE empresa_id=$1 AND conta_id=$2 ORDER BY id DESC LIMIT 200) t ORDER BY id`, [empresaId, contaId]);
  return r.rows.map(linha);
}

export async function conversaParaEquipe(empresaId: number, clienteId: number): Promise<MensagemChat[]> {
  await garantirChat();
  const conta = await contaDoCadastroLocal(empresaId, clienteId, false);
  return conta === null ? [] : conversaParaEquipePorConta(empresaId, conta);
}

export async function responderPelaEquipePorConta(empresaId: number, contaId: number, texto: string, usuarioId: number | null): Promise<MensagemChat> {
  await garantirChat();
  const t = texto.trim();
  if (!t || t.length > 2000) throw new ChatInvalido("texto_invalido");
  const { clienteLocalId } = await exigirVinculoAtivo(contaId, empresaId);
  const m = (await gravar(empresaId, contaId, clienteLocalId, "equipe", t, { por: usuarioId }))!;
  await pool.query(`UPDATE paxcare_chat_mensagens SET lida_pela_equipe_em=NOW() WHERE empresa_id=$1 AND conta_id=$2 AND encaminhada AND lida_pela_equipe_em IS NULL AND id<$3`, [empresaId, contaId, m.id]);
  await medir(empresaId, "enviada", m.id);
  await (clienteLocalId !== null ? avisarPorEmail(empresaId, clienteLocalId, m.id) : avisarPorEmailConta(empresaId, contaId, m.id)).catch(() => undefined);
  return m;
}

export async function responderPelaEquipe(empresaId: number, clienteId: number, texto: string, usuarioId: number | null): Promise<MensagemChat> {
  await garantirChat();
  const t = texto.trim();
  if (!t || t.length > 2000) throw new ChatInvalido("texto_invalido");
  const conta = await contaDoCadastroLocal(empresaId, clienteId, true);
  if (conta === null) throw new ChatInvalido("cliente_de_outra_clinica");
  return responderPelaEquipePorConta(empresaId, conta, t, usuarioId);
}
