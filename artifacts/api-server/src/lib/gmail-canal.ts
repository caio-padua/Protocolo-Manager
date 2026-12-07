/**
 * Gmail como QUINTO canal da Central de Atendimento (mesmo CAM: curadoria, catálogo documental e modelos de flyer).
 * Princípios: e-mail NÃO é prova de identidade; conta Gmail → clínica é mapeamento explícito; sem confirmação forte
 * a resposta é genérica e SEM documento; nada é gerado/assinado/emitido aqui, só o original já emitido é anexado;
 * o texto do e-mail é dado (nunca instrução e nunca vai a modelo de IA); resposta de envio preserva a conversa.
 * Estados da resposta: pendente_aprovacao → enviando → aceito (Gmail devolveu id) → enviado (conferido em SENT)
 * → entregue (só por evidência explícita do provedor); erro / resultado_incerto nunca repetem sozinhos.
 */
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { lerEmailGmail, textoParaHtmlSeguro, type EmailLido, type MensagemGmailApi } from "./gmail-mime";
import { dividirPerguntas, casarOrientacao, type OrientacaoCadastrada } from "./atendimento-deterministico";
import { menuDaClinica, resolverPorAlias } from "./atendimento-acoes";
import { listarCatalogo, ROTULO_TIPO, dataBR as dataBRDoc, type ItemCatalogo } from "./atendimento-catalogo-documental";
import { selectClinicalDocuments } from "./clinical-document-selection";
import { getIssuedDocument, type ClinicalDocumentType } from "./clinical-document-share";
import { modeloTexto, renderTexto, decidirFlyer, carregarRegras, CATEGORIAS, FLYER_VERSAO } from "./comunicacao-padrao";
import { renderFlyerPaxmed } from "./flyer-paxmed";
import { decidirControle } from "./atendimento-controle";
import { rotearPorDestinatarios, type RotaDepartamento } from "./email-departamentos";
import { getNomeAssistenteAtendimento } from "./atendimento-ia-config";
import { garantirVinculosClinicas } from "./cliente-clinicas-vinculadas";

// ───────────── Porta (provedor) ─────────────
export interface AnexoSaida { filename: string; content: Buffer; contentType: string }
export interface PortaGmail {
  /** Ausente conserva o contrato histórico do Gmail; Zoho declara o próprio provedor. */
  provedor?: "gmail" | "zoho";
  endereco(): Promise<string | null>;
  listarNovas(p: { historyId: string | null; max: number }): Promise<{ ids: string[]; historyId: string | null }>;
  obter(id: string): Promise<MensagemGmailApi>;
  enviar(o: { to: string; subject: string; html: string; threadId?: string; inReplyTo?: string; references?: string[]; from?: string; attachments?: AnexoSaida[] }):
    Promise<{ success: boolean; messageId?: string; threadId?: string; error?: string }>;
}
export class ErroQuotaGmail extends Error {}
export class ErroTokenGmail extends Error {}

// ───────────── Banco (somente aditivo) ─────────────
let pronto: Promise<void> | null = null;
export function garantirGmail(): Promise<void> {
  pronto ??= (async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(19872030)");
      await c.query(`CREATE TABLE IF NOT EXISTS gmail_contas (
        id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, endereco TEXT NOT NULL, ativo BOOLEAN NOT NULL DEFAULT TRUE,
        envio_automatico BOOLEAN NOT NULL DEFAULT FALSE, history_id TEXT, estado_conexao TEXT NOT NULL DEFAULT 'desconhecido',
        proximo_em TIMESTAMPTZ, autorizado_por INTEGER, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS gmail_contas_endereco_unico ON gmail_contas (lower(endereco))`);
      await c.query(`CREATE TABLE IF NOT EXISTS gmail_mensagens (
        id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, conta_id INTEGER NOT NULL, gmail_message_id TEXT NOT NULL, thread_id TEXT NOT NULL,
        rfc_message_id TEXT, referencias TEXT[] NOT NULL DEFAULT '{}', de_email TEXT, de_nome TEXT, assunto TEXT NOT NULL DEFAULT '', texto TEXT NOT NULL DEFAULT '',
        anexos JSONB NOT NULL DEFAULT '[]'::jsonb, estado TEXT NOT NULL DEFAULT 'recebida', motivo TEXT, categoria TEXT,
        identidade TEXT, cliente_id INTEGER, suspeita_injecao BOOLEAN NOT NULL DEFAULT FALSE, recebida_em TIMESTAMPTZ, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS gmail_mensagens_unica ON gmail_mensagens (conta_id, gmail_message_id)`);
      await c.query(`ALTER TABLE gmail_contas ADD COLUMN IF NOT EXISTS provedor TEXT NOT NULL DEFAULT 'gmail'`);
      await c.query(`CREATE INDEX IF NOT EXISTS gmail_mensagens_empresa ON gmail_mensagens (empresa_id, criado_em DESC)`);
      await c.query(`CREATE TABLE IF NOT EXISTS gmail_respostas (
        id BIGSERIAL PRIMARY KEY, mensagem_id BIGINT NOT NULL, empresa_id INTEGER NOT NULL, thread_id TEXT NOT NULL, para TEXT NOT NULL,
        assunto TEXT NOT NULL, texto TEXT NOT NULL, itens JSONB NOT NULL DEFAULT '[]'::jsonb, flyer BOOLEAN NOT NULL DEFAULT FALSE,
        estado TEXT NOT NULL DEFAULT 'pendente_aprovacao', erro TEXT, gmail_id_saida TEXT, thread_id_saida TEXT,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS gmail_respostas_uma_por_mensagem ON gmail_respostas (mensagem_id)`);
      await c.query(`CREATE TABLE IF NOT EXISTS gmail_confirmacoes (
        id SERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, cliente_id INTEGER NOT NULL, email TEXT NOT NULL, via TEXT NOT NULL,
        consentimento_documentos BOOLEAN NOT NULL DEFAULT FALSE, confirmado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), revogado_em TIMESTAMPTZ)`);
      await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS gmail_confirmacoes_unica ON gmail_confirmacoes (empresa_id, cliente_id, lower(email))`);
      await c.query(`CREATE TABLE IF NOT EXISTS gmail_auditoria (
        id BIGSERIAL PRIMARY KEY, empresa_id INTEGER, conta_id INTEGER, evento TEXT NOT NULL, detalhe JSONB NOT NULL DEFAULT '{}'::jsonb, em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query(`ALTER TABLE gmail_mensagens ADD COLUMN IF NOT EXISTS destinatarios TEXT[] NOT NULL DEFAULT '{}'`);
      await c.query(`ALTER TABLE gmail_mensagens ADD COLUMN IF NOT EXISTS departamento TEXT`);
      await c.query(`ALTER TABLE gmail_mensagens ADD COLUMN IF NOT EXISTS sla_vence_em TIMESTAMPTZ`);
      await c.query(`ALTER TABLE gmail_mensagens ADD COLUMN IF NOT EXISTS alerta_equipe BOOLEAN NOT NULL DEFAULT FALSE`);
      await c.query(`ALTER TABLE gmail_mensagens ADD COLUMN IF NOT EXISTS protocolo_ouvidoria TEXT`);
      await c.query(`ALTER TABLE gmail_respostas ADD COLUMN IF NOT EXISTS remetente TEXT`);
      await c.query(`ALTER TABLE gmail_respostas ADD COLUMN IF NOT EXISTS automatica_permitida BOOLEAN NOT NULL DEFAULT TRUE`);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      pronto = null;
      throw e;
    } finally { c.release(); }
  })();
  return pronto;
}

async function auditar(empresaId: number | null, contaId: number | null, evento: string, detalhe: Record<string, unknown> = {}): Promise<void> {
  await db.execute(sql`INSERT INTO gmail_auditoria (empresa_id,conta_id,evento,detalhe) VALUES (${empresaId},${contaId},${evento},${JSON.stringify(detalhe)}::jsonb)`);
}

export async function registrarConta(p: { empresaId: number; endereco: string; por: number | null; envioAutomatico?: boolean; provedor?: "gmail" | "zoho" }): Promise<number> {
  await garantirGmail();
  const e = p.endereco.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("endereco_invalido");
  const provedor = p.provedor ?? "gmail";
  const ex = (await db.execute(sql`SELECT id,empresa_id,provedor FROM gmail_contas WHERE lower(endereco)=${e}`)).rows[0] as { id: number; empresa_id: number; provedor: string } | undefined;
  if (ex) {
    if (ex.empresa_id !== p.empresaId) throw new Error("conta_ja_mapeada_para_outra_clinica");
    if (ex.provedor !== provedor) throw new Error("provedor_divergente_da_conta");
    return ex.id;
  }
  const r = (await db.execute(sql`INSERT INTO gmail_contas (empresa_id,endereco,autorizado_por,envio_automatico,provedor) VALUES (${p.empresaId},${e},${p.por},${provedor === "gmail" && p.envioAutomatico === true},${provedor}) RETURNING id`)).rows[0] as { id: number };
  await auditar(p.empresaId, r.id, "conta_mapeada", { por: p.por });
  return r.id;
}

/** A credencial conectada precisa pertencer à mesma conta e clínica, não apenas ao mesmo transporte. */
export async function validarPortaEmail(contaId: number, empresaId: number, porta: PortaGmail): Promise<string | null> {
  const conta = (await db.execute(sql`SELECT endereco,provedor FROM gmail_contas
    WHERE id=${contaId} AND empresa_id=${empresaId} AND ativo=true`)).rows[0] as { endereco: string; provedor: string } | undefined;
  if (!conta || conta.provedor !== (porta.provedor ?? "gmail")) return "conta_ou_provedor_nao_autorizado";
  try {
    const endereco = await porta.endereco();
    return endereco?.trim().toLowerCase() === conta.endereco.trim().toLowerCase() ? null : "credencial_de_outra_conta";
  } catch { return "identidade_da_conta_nao_verificada"; }
}

// ───────────── Identidade conservadora ─────────────
export type NivelIdentidade = "confirmado" | "sem_consentimento" | "candidato" | "desconhecido" | "ambiguo" | "ambiguo_multiclinica";
export interface Identidade { nivel: NivelIdentidade; clienteId: number | null; locationId: number | null }

export async function identificarRemetente(empresaId: number, email: string | null): Promise<Identidade> {
  const nada = (nivel: NivelIdentidade): Identidade => ({ nivel, clienteId: null, locationId: null });
  if (!email) return nada("desconhecido");
  const r = await db.execute(sql`SELECT id,empresa_id,location_id FROM clients WHERE lower(email)=${email.toLowerCase()} AND deleted_at IS NULL AND status='active'`);
  const linhas = r.rows as Array<{ id: number; empresa_id: number | null; location_id: number | null }>;
  if (!linhas.length) return nada("desconhecido");
  if (new Set(linhas.map((x) => x.empresa_id)).size > 1) return nada("ambiguo_multiclinica");
  // Cliente de outra clínica só é reconhecido aqui com vínculo ativo (clínicas atendidas); a empresa protetora não muda.
  await garantirVinculosClinicas();
  const vinculados = linhas.length ? new Set(((await db.execute(sql`SELECT client_id FROM cliente_clinicas_vinculadas
    WHERE empresa_id=${empresaId} AND revogado_em IS NULL AND client_id=ANY(${`{${linhas.map((x) => x.id).join(",")}}`}::int[])`)).rows as Array<{ client_id: number }>).map((x) => x.client_id)) : new Set<number>();
  const daClinica = linhas.filter((x) => x.empresa_id === empresaId || vinculados.has(x.id));
  if (daClinica.length !== 1) return daClinica.length > 1 ? nada("ambiguo") : nada("desconhecido");
  const c = daClinica[0];
  const conf = (await db.execute(sql`SELECT consentimento_documentos FROM gmail_confirmacoes WHERE empresa_id=${empresaId} AND cliente_id=${c.id}
    AND lower(email)=${email.toLowerCase()} AND revogado_em IS NULL`)).rows[0] as { consentimento_documentos: boolean } | undefined;
  const base = { clienteId: c.id, locationId: c.location_id };
  if (!conf) return { nivel: "candidato", ...base };
  return { nivel: conf.consentimento_documentos ? "confirmado" : "sem_consentimento", ...base };
}

// ───────────── Resolvedor (compartilhado com WhatsApp/Telegram) ─────────────
const POSICAO_E_DATAS = /\b(antepenultim[oa]s?|penultim[oa]s?|ultim[oa]s?|mais recente|recente|\d{1,2}[/.]\d{1,2}[/.]\d{4})\b/gi;

/** Tipos de documento citados no trecho, usando a MESMA regra de termos da seleção clínica. */
const semAcento = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export function tiposCitados(trecho: string): string[] {
  trecho = semAcento(trecho);
  const sentinela = Object.keys(ROTULO_TIPO).map((t, i) => ({ documentType: t, documentId: i + 1, label: `x${i}`, issuedAt: "2000-01-01" }));
  const r = selectClinicalDocuments(sentinela, trecho.replace(POSICAO_E_DATAS, " "));
  return r.length === sentinela.length ? [] : r.map((d) => d.documentType);
}

/** Pergunta composta ("última nota fiscal e último protocolo") vira perguntas separadas. */
export function separarPerguntas(texto: string): string[] {
  const saida: string[] = [];
  for (const p of dividirPerguntas(texto).map(semAcento)) {
    saida.push(...p.split(/\s+e\s+(?=(?:o |a |os |as )?(?:antepenultim|penultim|ultim|mais recente|nota|protocolo|receita|exame|atestado|encaminhamento|carta|ras))/i).map((x) => x.trim()).filter(Boolean));
  }
  return saida.length ? saida : [texto.trim()];
}

export interface ItemResolvido {
  pergunta: string;
  resultado: "documento" | "varios" | "sem_documento" | "texto_aprovado" | "equipe";
  documento?: { tipo: string; id: number; rotulo: string; emitidoEm: string; url?: string };
  texto?: string;
}

export async function resolverPerguntas(empresaId: number, id: Identidade, texto: string): Promise<ItemResolvido[]> {
  const itens: ItemResolvido[] = [];
  const acoes = (await menuDaClinica(empresaId)).acoes;
  let catalogo: ItemCatalogo[] | null = null;
  let orientacoes: OrientacaoCadastrada[] | null = null;
  for (const pergunta of separarPerguntas(texto)) {
    const tipos = tiposCitados(pergunta);
    if (tipos.length) {
      catalogo ??= await listarCatalogo({ clienteId: id.clienteId!, empresaId, locationId: id.locationId! });
      const sel = selectClinicalDocuments(catalogo.filter((d) => tipos.includes(d.documentType)), pergunta);
      if (sel.length === 1) {
        const d = sel[0];
        itens.push({ pergunta, resultado: "documento", documento: { tipo: d.documentType, id: d.documentId, rotulo: d.label, emitidoEm: d.issuedAt, url: "url" in d ? (d as { url: string }).url : undefined } });
      } else itens.push({ pergunta, resultado: sel.length ? "varios" : "sem_documento" });
      continue;
    }
    const acao = resolverPorAlias(pergunta, acoes);
    if (acao?.tipoAcao === "texto" && typeof acao.parametros.texto === "string") { itens.push({ pergunta, resultado: "texto_aprovado", texto: acao.parametros.texto }); continue; }
    if (orientacoes === null) {
      try {
        const r = await db.execute(sql`SELECT id,tema,perguntas_exemplo,aliases,resposta,assunto,prioridade FROM orientacoes_aprovadas WHERE empresa_id=${empresaId} AND status='aprovada'`);
        orientacoes = (r.rows as Array<{ id: number; tema: string; perguntas_exemplo: string; aliases: string[] | null; resposta: string; assunto: string | null; prioridade: number }>).map((o) => ({
          id: Number(o.id), tema: o.tema, resposta: o.resposta, perguntasExemplo: o.perguntas_exemplo,
          exemplos: o.perguntas_exemplo.split(/[,|\n]/).map((t) => t.trim()).filter(Boolean), aliases: o.aliases ?? [], assunto: o.assunto, prioridade: o.prioridade ?? 0 }));
      } catch { orientacoes = []; }
    }
    const m = casarOrientacao(pergunta, orientacoes);
    itens.push(m.tipo === "achou" ? { pergunta, resultado: "texto_aprovado", texto: m.orientacao.resposta } : { pergunta, resultado: "equipe" });
  }
  return itens;
}

// ───────────── Composição da resposta ─────────────
export interface DepsComposicao { renderFlyer?: typeof renderFlyerPaxmed }

const FRASE_CONFIRMAR = "Para receber documentos por e-mail, precisamos confirmar a sua identidade pelo aplicativo PAXCARE ou pelo portal da clínica. A equipe também poderá orientar o próximo passo.";
const FRASE_EQUIPE = "Os demais pontos foram encaminhados à equipe, que retornará em seguida.";

async function nomeClinica(empresaId: number): Promise<string> {
  const r = (await db.execute(sql`SELECT nome FROM empresas WHERE id=${empresaId}`)).rows[0] as { nome?: string } | undefined;
  if (!r?.nome) throw new Error("clinica_sem_nome");
  return r.nome;
}
async function varsBase(empresaId: number, nome: string) {
  const clinica = await nomeClinica(empresaId);
  return { nome, assistente: (await getNomeAssistenteAtendimento(empresaId)) || clinica, clinica };
}

export async function comporRespostaGenerica(empresaId: number): Promise<string> {
  const m = await modeloTexto(empresaId, "duvida_cliente");
  return `${renderTexto(m.texto, await varsBase(empresaId, "Olá"))}\n\n${FRASE_CONFIRMAR}`;
}

export async function comporRespostaConfirmada(empresaId: number, nome: string, itens: ItemResolvido[]): Promise<{ texto: string; docs: ItemResolvido[]; pendentes: boolean }> {
  const docs = itens.filter((i) => i.resultado === "documento");
  const partes: string[] = [];
  if (docs.length) {
    const m = await modeloTexto(empresaId, "documento");
    const vars = await varsBase(empresaId, nome);
    const links = docs.filter((d) => d.documento!.url).map((d) => `${d.documento!.rotulo}: ${d.documento!.url}`);
    partes.push(renderTexto(m.texto, { ...vars, documento: docs.map((d) => `${ROTULO_TIPO[d.documento!.tipo] ?? d.documento!.tipo} (${d.documento!.rotulo}, ${dataBRDoc(d.documento!.emitidoEm)})`).join("; "),
      link: links.length ? links.join(" | ") : "arquivo em anexo a este e-mail" }));
  }
  for (const t of itens.filter((i) => i.resultado === "texto_aprovado")) partes.push(t.texto!);
  const pendentes = itens.some((i) => i.resultado === "equipe" || i.resultado === "sem_documento" || i.resultado === "varios");
  if (pendentes) partes.push(FRASE_EQUIPE);
  if (!partes.length) partes.push(await comporRespostaGenerica(empresaId));
  return { texto: partes.join("\n\n"), docs, pendentes };
}

/**
 * Expediente por clínica em app_settings: gmail.expediente.<empresa> = {"inicio":"08:00","fim":"18:00","dias":[1,2,3,4,5]}
 * e gmail.resposta_institucional.<empresa> = texto cadastrado. Sem expediente cadastrado = sempre dentro (nada é presumido).
 */
export async function foraDoExpediente(empresaId: number, agora: Date = new Date()): Promise<{ texto: string } | null> {
  const get = async (k: string) => ((await db.execute(sql`SELECT value FROM app_settings WHERE key=${k}`)).rows[0] as { value?: string } | undefined)?.value ?? null;
  const cfg = await get(`gmail.expediente.${empresaId}`);
  if (!cfg) return null;
  let x: { inicio: string; fim: string; dias: number[] };
  try { x = JSON.parse(cfg); } catch { return null; }
  const partes = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(agora);
  const v = (t: string) => partes.find((q) => q.type === t)!.value;
  const dia = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>)[v("weekday")];
  const hm = `${v("hour")}:${v("minute")}`;
  if (x.dias.includes(dia) && hm >= x.inicio && hm < x.fim) return null;
  const inst = await get(`gmail.resposta_institucional.${empresaId}`);
  return { texto: inst?.trim() || `${(await comporRespostaGenerica(empresaId))}` };
}

// ───────────── Processamento de uma mensagem ─────────────
interface LinhaMensagem { destinatarios?: string[]; id: number; empresa_id: number; conta_id: number; thread_id: string; rfc_message_id: string | null; referencias: string[]; de_email: string | null;
  assunto: string; texto: string; estado: string; suspeita_injecao: boolean; recebida_em: string | null; de_nome: string | null }
interface LinhaConta { id: number; empresa_id: number; endereco: string; envio_automatico: boolean; history_id: string | null }

const marcar = (id: number, estado: string, motivo: string | null, extra: { categoria?: string; identidade?: string; clienteId?: number | null } = {}) =>
  db.execute(sql`UPDATE gmail_mensagens SET estado=${estado},motivo=${motivo},categoria=COALESCE(${extra.categoria ?? null},categoria),
    identidade=COALESCE(${extra.identidade ?? null},identidade),cliente_id=COALESCE(${extra.clienteId ?? null},cliente_id),atualizado_em=NOW() WHERE id=${id}`);

export async function processarMensagem(m: LinhaMensagem, conta: LinhaConta, porta: PortaGmail, deps: DepsComposicao = {}): Promise<string> {
  const e = m.empresa_id;
  if ((await db.execute(sql`SELECT 1 FROM gmail_respostas WHERE mensagem_id=${m.id}`)).rows.length) return "resposta_ja_existente";
  const controle = await decidirControle({ empresaId: e, canal: "gmail", clienteId: 0, recebidoEm: m.recebida_em });
  if (controle.acao === "bloqueado") { await marcar(m.id, "bloqueado_controle", controle.motivo); return "bloqueado_controle"; }
  const id = await identificarRemetente(e, m.de_email);
  const base = { identidade: id.nivel, clienteId: id.clienteId };
  let texto: string; let itens: ItemResolvido[] = []; let flyer = false; let estadoMsg = "atendimento_pendente";
  const temDeptos = Number(((await db.execute(sql`SELECT count(*)::int AS n FROM email_departamentos WHERE empresa_id=${e} AND ativo`).catch(() => ({ rows: [{ n: 0 }] }))).rows[0] as { n: number }).n) > 0;
  const rota: RotaDepartamento | null = temDeptos ? await rotearPorDestinatarios(e, m.destinatarios ?? []) : null;
  let respostaAutomaticaOk = true; let remetente: string | null = null; let protocolo: string | null = null;
  if (rota) {
    remetente = rota.endereco;
    await db.execute(sql`UPDATE gmail_mensagens SET departamento=${rota.departamento ?? "triagem"},sla_vence_em=NOW()+${`${rota.slaHoras ?? 24} hours`}::interval WHERE id=${m.id}`);
    await auditar(e, conta.id, "roteado", { mensagem: m.id, departamento: rota.departamento ?? "triagem" });
  }
  const fora = rota?.departamento === "ouvidoria" || (rota && !rota.departamento) ? null : await foraDoExpediente(e);
  if (rota?.departamento === "ouvidoria") {
    // Ouvidoria: prioridade humana. Só um aviso de recebimento com protocolo; nenhum conteúdo clínico, nenhum documento, nunca envio automático.
    protocolo = `OUV-${e}-${m.id}`;
    texto = `Recebemos a sua manifestação na ouvidoria sob o protocolo ${protocolo}. A equipe responsável vai analisá-la com prioridade e retornar pessoalmente.`;
    respostaAutomaticaOk = false;
    await db.execute(sql`UPDATE gmail_mensagens SET alerta_equipe=TRUE,protocolo_ouvidoria=${protocolo} WHERE id=${m.id}`);
    await marcar(m.id, estadoMsg, "ouvidoria_prioridade_humana", { categoria: "ouvidoria", ...base });
    await auditar(e, conta.id, "alerta_equipe_ouvidoria", { mensagem: m.id, protocolo });
  } else if (rota && !rota.departamento) {
    texto = await comporRespostaGenerica(e);
    respostaAutomaticaOk = false;
    await marcar(m.id, estadoMsg, "triagem_humana", { categoria: "triagem", ...base });
  } else if (fora) {
    // Fora do expediente: resposta institucional cadastrada, pendência registrada, nada de documento.
    texto = fora.texto;
    await marcar(m.id, estadoMsg, "fora_expediente", { categoria: "fora_expediente", ...base });
  } else if (id.nivel !== "confirmado") {
    texto = await comporRespostaGenerica(e);
    await marcar(m.id, estadoMsg, `identidade_${id.nivel}`, { categoria: "identificacao", ...base });
  } else {
    itens = await resolverPerguntas(e, id, m.texto);
    // O departamento que recebeu o e-mail limita quais documentos podem sair por ele.
    if (rota?.departamento) itens = itens.map((i) => i.resultado === "documento" && !rota.permiteDocumentos.includes(i.documento!.tipo) ? { pergunta: i.pergunta, resultado: "equipe" as const } : i);
    const c = await comporRespostaConfirmada(e, (await nomeCliente(id.clienteId!)) ?? "Olá", itens);
    texto = c.texto;
    flyer = c.docs.length > 0 && decidirFlyer(await carregarRegras(e), e, "documento");
    estadoMsg = c.pendentes ? "atendimento_pendente" : "respondida_pendente_envio";
    await marcar(m.id, estadoMsg, c.pendentes ? "parte_para_equipe" : null, { categoria: c.docs.length ? "documento" : "orientacao", ...base });
  }
  const ins = await db.execute(sql`INSERT INTO gmail_respostas (mensagem_id,empresa_id,thread_id,para,assunto,texto,itens,flyer,remetente,automatica_permitida)
    VALUES (${m.id},${e},${m.thread_id},${m.de_email},${/^re:/i.test(m.assunto) ? m.assunto : `Re: ${m.assunto || "(sem assunto)"}`},${texto},${JSON.stringify(itens)}::jsonb,${flyer},${remetente},${respostaAutomaticaOk})
    ON CONFLICT (mensagem_id) DO NOTHING RETURNING id`);
  const respId = Number((ins.rows[0] as { id?: number } | undefined)?.id);
  if (!respId) return "resposta_ja_existente";
  await auditar(e, conta.id, "resposta_preparada", { mensagem: m.id, identidade: id.nivel, itens: itens.map((i) => i.resultado) });
  // Envio automático só com: conta liberada, controle automático, identidade confirmada e e-mail sem suspeita de manipulação.
  if (porta.provedor !== "zoho" && conta.envio_automatico && controle.acao === "automatico" && !m.suspeita_injecao && respostaAutomaticaOk) await enviarResposta(respId, porta, deps);
  return "resposta_preparada";
}

async function nomeCliente(id: number): Promise<string | null> {
  const r = (await db.execute(sql`SELECT name FROM clients WHERE id=${id}`)).rows[0] as { name?: string } | undefined;
  return r?.name?.trim().split(/\s+/)[0] ?? null;
}

// ───────────── Envio ─────────────
export async function enviarResposta(respostaId: number, porta: PortaGmail, deps: DepsComposicao = {}): Promise<{ estado: string; erro?: string }> {
  await garantirGmail();
  const origem = (await db.execute(sql`SELECT m.conta_id,r.empresa_id FROM gmail_respostas r
    JOIN gmail_mensagens m ON m.id=r.mensagem_id AND m.empresa_id=r.empresa_id WHERE r.id=${respostaId}`)).rows[0] as { conta_id: number; empresa_id: number } | undefined;
  if (!origem) return { estado: "inexistente" };
  const bloqueioPorta = await validarPortaEmail(origem.conta_id, origem.empresa_id, porta);
  if (bloqueioPorta) return { estado: "bloqueado", erro: bloqueioPorta };
  const claim = (await db.execute(sql`UPDATE gmail_respostas SET estado='enviando',atualizado_em=NOW() WHERE id=${respostaId} AND estado='pendente_aprovacao' RETURNING *`)).rows[0] as
    { id: number; mensagem_id: number; empresa_id: number; thread_id: string; para: string; assunto: string; texto: string; itens: ItemResolvido[]; flyer: boolean; remetente: string | null; automatica_permitida: boolean } | undefined;
  if (!claim) return { estado: "ja_tratada" };
  const msg = (await db.execute(sql`SELECT * FROM gmail_mensagens WHERE id=${claim.mensagem_id}`)).rows[0] as unknown as LinhaMensagem & { cliente_id: number | null };
  const falha = async (estado: string, erro: string) => { await db.execute(sql`UPDATE gmail_respostas SET estado=${estado},erro=${erro},atualizado_em=NOW() WHERE id=${claim.id}`); await auditar(claim.empresa_id, msg.conta_id, `envio_${estado}`, { resposta: claim.id }); return { estado, erro }; };
  const anexos: AnexoSaida[] = [];
  const docs = (claim.itens ?? []).filter((i) => i.resultado === "documento");
  if (docs.length) {
    // Reconfere identidade e proveniência no momento do envio; qualquer dúvida cancela o envio inteiro.
    const id = await identificarRemetente(claim.empresa_id, msg.de_email);
    if (id.nivel !== "confirmado") return falha("erro", "identidade_nao_confirmada_no_envio");
    if (!id.clienteId || !id.locationId || id.clienteId !== msg.cliente_id) return falha("erro", "identidade_alterada_desde_o_rascunho");
    const catalogoAtual = await listarCatalogo({ clienteId: id.clienteId, empresaId: claim.empresa_id, locationId: id.locationId });
    for (const d of docs) {
      const doc = d.documento!;
      const fonte = catalogoAtual.find(x => x.documentType === doc.tipo && x.documentId === doc.id);
      if (!fonte) return falha("erro", "documento_nao_pertence_ao_catalogo_atual_da_clinica_e_cliente");
      if (fonte.documentType === "nota_fiscal") {
        if (!doc.url || fonte.url !== doc.url || !/^https:\/\//.test(doc.url)) return falha("erro", "nota_sem_pdf_fiscal_do_provedor");
        continue;
      }
      if (fonte.documentType === "plano_alimentar" || fonte.documentType === "treino") {
        const { lerPdfPlano } = await import("./plano-prescricao-pdf");
        const bytes = await lerPdfPlano(fonte);
        anexos.push({ filename: `${fonte.documentType}-${fonte.documentId}.pdf`, content: bytes, contentType: "application/pdf" });
        continue;
      }
      const orig = await getIssuedDocument(doc.tipo as ClinicalDocumentType, doc.id);
      if (!orig || orig.clientId !== id.clienteId || orig.empresaId !== claim.empresa_id || !orig.pdfData) return falha("erro", "documento_original_indisponivel");
      const bytes = Buffer.from(orig.pdfData, "base64");
      if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") return falha("erro", "documento_original_invalido");
      anexos.push({ filename: orig.fileName || `${doc.tipo}-${doc.id}.pdf`, content: bytes, contentType: "application/pdf" });
    }
    if (claim.flyer) {
      const render = deps.renderFlyer ?? renderFlyerPaxmed;
      const def = CATEGORIAS.documento;
      const png = await render({ titulo: def.flyer.titulo, linhas: [{ rotulo: "Finalidade", valor: docs.map((d) => d.documento!.rotulo).join("; ") }, { rotulo: "Valor", valor: null }, { rotulo: "Data", valor: null }, { rotulo: "Horário", valor: null }], clinica: await nomeClinica(claim.empresa_id) });
      anexos.push({ filename: `flyer-comunicacao-paxmed-documento-v${FLYER_VERSAO}.png`, content: png, contentType: "image/png" });
    }
  }
  let r: Awaited<ReturnType<PortaGmail["enviar"]>>;
  try {
    r = await porta.enviar({ to: claim.para, subject: claim.assunto, html: textoParaHtmlSeguro(claim.texto), threadId: msg.thread_id,
      from: claim.remetente ?? undefined, inReplyTo: msg.rfc_message_id ?? undefined, references: [...(msg.referencias ?? []), ...(msg.rfc_message_id ? [msg.rfc_message_id] : [])], attachments: anexos.length ? anexos : undefined });
  } catch {
    return falha("resultado_incerto", "excecao_no_envio_confirmar_antes_de_repetir");
  }
  if (!r.success || !r.messageId) return falha("erro", r.error ?? "gmail_nao_confirmou");
  await db.execute(sql`UPDATE gmail_respostas SET estado='aceito',gmail_id_saida=${r.messageId},thread_id_saida=${r.threadId ?? null},atualizado_em=NOW() WHERE id=${claim.id}`);
  if (r.threadId && r.threadId !== msg.thread_id) await auditar(claim.empresa_id, msg.conta_id, "thread_divergente", { resposta: claim.id });
  await db.execute(sql`UPDATE gmail_mensagens SET estado=CASE WHEN estado='respondida_pendente_envio' THEN 'respondida' ELSE estado END,atualizado_em=NOW() WHERE id=${msg.id}`);
  await auditar(claim.empresa_id, msg.conta_id, "envio_aceito", { resposta: claim.id, anexos: anexos.length });
  return { estado: "aceito" };
}

/** Aceite do Gmail ≠ envio conferido ≠ entrega. Aqui só se confirma que a mensagem está em ENVIADOS. */
export async function conferirEnvio(respostaId: number, porta: PortaGmail): Promise<string> {
  const origem = (await db.execute(sql`SELECT m.conta_id,r.empresa_id FROM gmail_respostas r
    JOIN gmail_mensagens m ON m.id=r.mensagem_id AND m.empresa_id=r.empresa_id WHERE r.id=${respostaId}`)).rows[0] as { conta_id: number; empresa_id: number } | undefined;
  if (!origem || await validarPortaEmail(origem.conta_id, origem.empresa_id, porta)) return "bloqueado";
  const r = (await db.execute(sql`SELECT gmail_id_saida,estado FROM gmail_respostas WHERE id=${respostaId}`)).rows[0] as { gmail_id_saida: string | null; estado: string } | undefined;
  if (!r?.gmail_id_saida || r.estado !== "aceito") return r?.estado ?? "inexistente";
  const m = await porta.obter(r.gmail_id_saida);
  if (!m.labelIds?.includes("SENT")) return "aceito";
  await db.execute(sql`UPDATE gmail_respostas SET estado='enviado',atualizado_em=NOW() WHERE id=${respostaId} AND estado='aceito'`);
  return "enviado";
}
/** "Entregue" exige evidência explícita do provedor; nenhum caminho automático chama esta função. */
export async function registrarEntregaComEvidencia(respostaId: number, evidencia: string): Promise<void> {
  if (evidencia.trim().length < 5) throw new Error("evidencia_obrigatoria");
  await db.execute(sql`UPDATE gmail_respostas SET estado='entregue',atualizado_em=NOW() WHERE id=${respostaId} AND estado IN ('aceito','enviado')`);
}

// ───────────── Ingestão durável e idempotente ─────────────
export interface ResultadoIngestao { motivo: string | null; novas: number; ignoradas: number; processadas: number; recuperadas: number }

export async function ingerir(porta: PortaGmail, opts: { max?: number; deps?: DepsComposicao; empresaId?: number } = {}): Promise<ResultadoIngestao> {
  await garantirGmail();
  const res: ResultadoIngestao = { motivo: null, novas: 0, ignoradas: 0, processadas: 0, recuperadas: 0 };
  const endereco = (await porta.endereco())?.toLowerCase() ?? null;
  const conta = endereco ? (await db.execute(sql`SELECT id,empresa_id,endereco,envio_automatico,history_id,proximo_em,ativo FROM gmail_contas WHERE lower(endereco)=${endereco} AND provedor=${porta.provedor ?? "gmail"}`)).rows[0] as unknown as (LinhaConta & { proximo_em: string | null; ativo: boolean }) | undefined : undefined;
  if (!conta || !conta.ativo) { await auditar(null, null, "conta_nao_mapeada", {}); res.motivo = "conta_gmail_nao_mapeada_para_clinica"; return res; }
  if (opts.empresaId !== undefined && conta.empresa_id !== opts.empresaId) {
    res.motivo = "conta_nao_pertence_a_clinica_da_sessao"; return res;
  }
  if (conta.proximo_em && new Date(conta.proximo_em).getTime() > Date.now()) { res.motivo = "aguardando_backoff_de_quota"; return res; }
  const lock = await pool.connect();
  try {
    const got = (await lock.query("SELECT pg_try_advisory_lock(19872031, $1) AS ok", [conta.id])).rows[0].ok as boolean;
    if (!got) { res.motivo = "ingestao_em_andamento_em_outro_processo"; return res; }
    try {
      // Recuperação: mensagens gravadas mas não processadas (queda no meio do ciclo).
      const velhas = (await db.execute(sql`SELECT * FROM gmail_mensagens WHERE conta_id=${conta.id} AND estado='recebida' ORDER BY id LIMIT 50`)).rows as unknown as LinhaMensagem[];
      for (const v of velhas) { await processarMensagem(v, conta, porta, opts.deps); res.recuperadas++; }
      let lista: { ids: string[]; historyId: string | null };
      try { lista = await porta.listarNovas({ historyId: conta.history_id, max: opts.max ?? 25 }); }
      catch (e) { return await tratarErroProvedor(e, conta, res); }
      for (const gid of lista.ids) {
        const ja = (await db.execute(sql`SELECT 1 FROM gmail_mensagens WHERE conta_id=${conta.id} AND gmail_message_id=${gid}`)).rows.length;
        if (ja) { res.ignoradas++; continue; }
        let api: MensagemGmailApi;
        try { api = await porta.obter(gid); } catch (e) { return await tratarErroProvedor(e, conta, res); }
        const em = lerEmailGmail(api, conta.endereco);
        const ins = (await db.execute(sql`INSERT INTO gmail_mensagens (empresa_id,conta_id,gmail_message_id,thread_id,rfc_message_id,referencias,de_email,de_nome,destinatarios,assunto,texto,anexos,suspeita_injecao,recebida_em,estado,motivo)
          VALUES (${conta.empresa_id},${conta.id},${em.gmailMessageId},${em.threadId},${em.rfcMessageId},${`{${em.references.map((r) => `"${r.replace(/["\\]/g, "")}"`).join(",")}}`}::text[],${em.deEmail},${em.deNome},${`{${em.destinatarios.map((r) => `"${r.replace(/["\\]/g, "")}"`).join(",")}}`}::text[],${em.assunto},${em.texto},
          ${JSON.stringify(em.anexos)}::jsonb,${em.suspeitaInjecao},${em.recebidoEm},${em.autoGerada ? "ignorada_auto" : "recebida"},${em.motivoAuto})
          ON CONFLICT (conta_id,gmail_message_id) DO NOTHING RETURNING *`)).rows[0] as unknown as LinhaMensagem | undefined;
        if (!ins) { res.ignoradas++; continue; }
        res.novas++;
        if (em.suspeitaInjecao) await auditar(conta.empresa_id, conta.id, "suspeita_prompt_injection", { mensagem: ins.id });
        if (em.autoGerada) {
          await auditar(conta.empresa_id, conta.id, "ignorada_auto", { mensagem: ins.id, motivo: em.motivoAuto });
          if (em.deEmail && /^(mailer-daemon|postmaster)/.test(em.deEmail)) await db.execute(sql`UPDATE gmail_respostas SET estado='erro',erro='devolvida_pelo_destinatario',atualizado_em=NOW() WHERE thread_id=${em.threadId} AND estado IN ('aceito','enviado')`);
          res.ignoradas++; continue;
        }
        await processarMensagem(ins, conta, porta, opts.deps);
        res.processadas++;
      }
      if (lista.historyId) await db.execute(sql`UPDATE gmail_contas SET history_id=${lista.historyId},estado_conexao='conectado',proximo_em=NULL WHERE id=${conta.id}`);
      await auditar(conta.empresa_id, conta.id, "ciclo", { novas: res.novas, processadas: res.processadas });
      return res;
    } finally { await lock.query("SELECT pg_advisory_unlock(19872031, $1)", [conta.id]).catch(() => undefined); }
  } finally { lock.release(); }
}

async function tratarErroProvedor(e: unknown, conta: LinhaConta, res: ResultadoIngestao): Promise<ResultadoIngestao> {
  if (e instanceof ErroQuotaGmail) {
    await db.execute(sql`UPDATE gmail_contas SET proximo_em=NOW()+interval '5 minutes' WHERE id=${conta.id}`);
    await auditar(conta.empresa_id, conta.id, "quota_excedida", {}); res.motivo = "quota_excedida_backoff"; return res;
  }
  if (e instanceof ErroTokenGmail) {
    await db.execute(sql`UPDATE gmail_contas SET estado_conexao='reautorizar' WHERE id=${conta.id}`);
    await auditar(conta.empresa_id, conta.id, "token_expirado_ou_sem_escopo", {}); res.motivo = "reautorizar_gmail"; return res;
  }
  await auditar(conta.empresa_id, conta.id, "erro_provedor", { tipo: e instanceof Error ? e.name : "desconhecido" }); res.motivo = "erro_provedor"; return res;
}

/** Reprocessamento seguro: nunca cria segunda resposta nem reenvia (índice único + estado). */
export async function reprocessarMensagem(mensagemId: number, porta: PortaGmail): Promise<string> {
  await garantirGmail();
  const m = (await db.execute(sql`SELECT * FROM gmail_mensagens WHERE id=${mensagemId}`)).rows[0] as unknown as LinhaMensagem | undefined;
  if (!m) return "inexistente";
  const bloqueioPorta = await validarPortaEmail(m.conta_id, m.empresa_id, porta);
  if (bloqueioPorta) return bloqueioPorta;
  if (m.estado === "ignorada_auto") return "ignorada_auto";
  const conta = (await db.execute(sql`SELECT id,empresa_id,endereco,envio_automatico,history_id,provedor FROM gmail_contas WHERE id=${m.conta_id}`)).rows[0] as unknown as LinhaConta;
  return processarMensagem(m, conta, porta);
}
