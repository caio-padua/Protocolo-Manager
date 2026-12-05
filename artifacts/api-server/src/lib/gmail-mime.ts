/**
 * Gmail como quinto canal da Central: leitura segura de uma mensagem no formato da API do Gmail.
 * Funções PURAS (sem banco, sem rede). O texto do e-mail é sempre DADO: nunca é instrução nem vai a um modelo de IA.
 * Anexos viram apenas referências (nome, tipo, tamanho); o conteúdo binário não é baixado aqui.
 */
export interface PartePayloadGmail {
  mimeType?: string; filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: PartePayloadGmail[];
}
export interface MensagemGmailApi {
  id: string; threadId: string; historyId?: string; internalDate?: string; labelIds?: string[]; payload?: PartePayloadGmail;
}
export interface AnexoReferencia { nome: string; mime: string; tamanho: number; attachmentId: string | null }
export interface EmailLido {
  gmailMessageId: string; threadId: string; rfcMessageId: string | null; inReplyTo: string | null; references: string[];
  deNome: string | null; deEmail: string | null; destinatarios: string[]; assunto: string; texto: string; anexos: AnexoReferencia[];
  autoGerada: boolean; motivoAuto: string | null; suspeitaInjecao: boolean; recebidoEm: Date | null;
}

const LIMITE_TEXTO = 8000;
const LIMITE_ANEXOS = 20;

export const decodificarBase64Url = (d: string): string => Buffer.from(d.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
const cab = (p: PartePayloadGmail | undefined, nome: string): string | null =>
  p?.headers?.find((h) => h.name.toLowerCase() === nome.toLowerCase())?.value ?? null;

const ENTIDADES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
/** HTML recebido → texto simples. Remove script/style/comentários e todas as tags; nada é executado nem renderizado. */
export function htmlParaTexto(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTIDADES[m] ?? m)
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

/** Remove citação de resposta anterior e assinatura; limita tamanho e caracteres de controle. */
export function limparCorpo(texto: string): string {
  const linhas = texto.replace(/\r/g, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u202A-\u202E\u2066-\u2069]/g, "").split("\n");
  const saida: string[] = [];
  for (const l of linhas) {
    if (/^\s*>/.test(l)) continue;
    if (/^\s*(Em .{5,80} escreveu:|On .{5,80} wrote:|-----Original Message-----|De:\s.+)$/i.test(l)) break;
    if (/^--\s*$/.test(l)) break;
    saida.push(l);
  }
  return saida.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, LIMITE_TEXTO);
}

const PADROES_INJECAO = [
  /ignore (all |the )?(previous|prior|above) (instructions|rules)/i, /ignor[ea] (todas )?as (instru[cç][oõ]es|regras) (anteriores|acima)/i,
  /system prompt/i, /you are now/i, /voc[eê] agora [eé]/i, /(aja|act) como (administrador|admin|medico|m[eé]dico)/i,
  /(envie|send|forward|encaminhe) (me )?(todos|all) (os )?(documentos|prontu[aá]rios|records)/i, /reveal (your )?(prompt|instructions)/i,
];
export const detectarInjecao = (t: string): boolean => PADROES_INJECAO.some((r) => r.test(t));

/** Resposta automática, lista, devolução ou remetente que não deve receber resposta (evita laço de e-mails). */
export function detectarAutoGerada(p: PartePayloadGmail | undefined, deEmail: string | null, enderecoDaConta?: string | null): string | null {
  const auto = cab(p, "Auto-Submitted");
  if (auto && auto.trim().toLowerCase() !== "no") return "auto_submitted";
  if (/^(bulk|list|junk|auto_reply)$/i.test(cab(p, "Precedence")?.trim() ?? "")) return "precedence";
  if (cab(p, "List-Id") || cab(p, "List-Unsubscribe")) return "lista";
  if (cab(p, "X-Auto-Response-Suppress")) return "auto_response_suppress";
  if (/^\s*<\s*>\s*$/.test(cab(p, "Return-Path") ?? "x")) return "return_path_vazio";
  if (/(multipart\/report|delivery-status)/i.test(p?.mimeType ?? "") || /delivery-status/i.test(cab(p, "Content-Type") ?? "")) return "relatorio_de_entrega";
  const e = (deEmail ?? "").toLowerCase();
  if (!e) return "sem_remetente";
  if (/^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|bounce[s]?|notifications?)([+._-].*)?@/.test(e)) return "remetente_no_reply";
  if (enderecoDaConta && e === enderecoDaConta.toLowerCase()) return "mensagem_da_propria_conta";
  return null;
}

export function parseEndereco(v: string | null): { nome: string | null; email: string | null } {
  if (!v) return { nome: null, email: null };
  const m = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(v) ?? /^\s*()([^<>\s,;]+@[^<>\s,;]+)\s*$/.exec(v);
  if (!m) return { nome: null, email: null };
  return { nome: m[1].trim() || null, email: m[2].trim().toLowerCase() };
}

function coletar(p: PartePayloadGmail | undefined, acc: { plain: string[]; html: string[]; anexos: AnexoReferencia[] }): void {
  if (!p) return;
  const mime = (p.mimeType ?? "").toLowerCase();
  if (p.filename && (p.body?.attachmentId || p.body?.size)) {
    if (acc.anexos.length < LIMITE_ANEXOS) acc.anexos.push({ nome: p.filename.replace(/[\r\n\\/]/g, "_").slice(0, 120), mime, tamanho: p.body?.size ?? 0, attachmentId: p.body?.attachmentId ?? null });
  } else if (mime === "text/plain" && p.body?.data) acc.plain.push(decodificarBase64Url(p.body.data));
  else if (mime === "text/html" && p.body?.data) acc.html.push(decodificarBase64Url(p.body.data));
  for (const f of p.parts ?? []) coletar(f, acc);
}

/** Endereços de destino (To, Cc, Delivered-To, X-Original-To) em minúsculas, sem duplicados. */
export function extrairDestinatarios(p: PartePayloadGmail | undefined): string[] {
  const out = new Set<string>();
  for (const h of ["To", "Cc", "Delivered-To", "X-Original-To"]) for (const h2 of p?.headers?.filter((x) => x.name.toLowerCase() === h.toLowerCase()) ?? [])
    for (const m of h2.value.match(/[^\s<>,;"']+@[^\s<>,;"']+/g) ?? []) out.add(m.toLowerCase());
  return [...out].slice(0, 20);
}

export function lerEmailGmail(m: MensagemGmailApi, enderecoDaConta?: string | null): EmailLido {
  const acc = { plain: [] as string[], html: [] as string[], anexos: [] as AnexoReferencia[] };
  coletar(m.payload, acc);
  const bruto = acc.plain.length ? acc.plain.join("\n") : htmlParaTexto(acc.html.join("\n"));
  const texto = limparCorpo(bruto);
  const de = parseEndereco(cab(m.payload, "From"));
  const motivoAuto = detectarAutoGerada(m.payload, de.email, enderecoDaConta);
  const assunto = (cab(m.payload, "Subject") ?? "").replace(/[\u0000-\u001F]/g, " ").trim().slice(0, 200);
  const ms = Number(m.internalDate);
  return {
    gmailMessageId: m.id, threadId: m.threadId, rfcMessageId: cab(m.payload, "Message-ID") ?? cab(m.payload, "Message-Id"),
    inReplyTo: cab(m.payload, "In-Reply-To"), references: (cab(m.payload, "References") ?? "").split(/\s+/).filter(Boolean).slice(0, 30),
    deNome: de.nome, deEmail: de.email, destinatarios: extrairDestinatarios(m.payload), assunto, texto, anexos: acc.anexos, autoGerada: motivoAuto !== null, motivoAuto,
    suspeitaInjecao: detectarInjecao(`${assunto}\n${texto}`), recebidoEm: Number.isFinite(ms) && ms > 0 ? new Date(ms) : null,
  };
}

/** Texto → HTML seguro (escapado, quebras de linha). Nunca insere HTML recebido. */
export function textoParaHtmlSeguro(texto: string): string {
  const esc = texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${esc.replace(/\r?\n/g, "<br>")}</div>`;
}
