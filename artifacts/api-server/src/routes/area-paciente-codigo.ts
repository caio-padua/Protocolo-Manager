// Recuperar senha do cliente por código numérico (público, anti-enumeração).
// POST /area-paciente/codigo/solicitar  { cpf }          -> sempre 200 com a mesma mensagem
// POST /area-paciente/codigo/confirmar  { cpf, codigo }  -> { token } para a tela "definir senha"
import { Router, type IRouter, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import { enviarTextoEvolution } from "../lib/evolution.js";
import { sendTelegram } from "../lib/telegram.js";
import { sendGmailMessage } from "../lib/google-gmail.js";
import { generateAccessToken } from "../lib/patient-auth.js";
import { criarTabelaCodigos, solicitarCodigo, confirmarCodigo, type Entrega } from "../lib/codigo-acesso-cliente.js";

const router: IRouter = Router();
let pronta: Promise<void> | null = null;
const garantir = () => (pronta ??= criarTabelaCodigos(pool).catch((e) => { pronta = null; throw e; }));

const janelas = new Map<string, { n: number; fim: number }>();
function estourou(chave: string, max: number, ms: number): boolean {
  const agora = Date.now();
  const h = janelas.get(chave);
  if (!h || agora > h.fim) {
    janelas.set(chave, { n: 1, fim: agora + ms });
    if (janelas.size > 5000) for (const [k, v] of janelas) if (agora > v.fim) janelas.delete(k);
    return false;
  }
  h.n += 1;
  return h.n > max;
}
export function zerarLimitesCodigo(): void { janelas.clear(); }
const ipDe = (req: Request) => req.ip || req.socket.remoteAddress || "desconhecido";

/** Tenta todos os canais que o cliente tem (WhatsApp, Telegram, e-mail); falha de um não impede os outros. */
export const entregarPorCanais: Entrega = async (dest, mensagem, clientId, codigo) => {
  const out: Record<string, { ok: boolean; motivo?: string }> = {};
  const tentar = async (canal: string, f: () => Promise<{ ok: boolean; motivo?: string }>) => {
    out[canal] = await f().catch((e) => ({ ok: false, motivo: String(e?.message ?? e).slice(0, 40) }));
  };
  const tarefas: Promise<void>[] = [];
  if (dest.telefone) tarefas.push(tentar("whatsapp", async () => {
    // WhatsApp pela Evolution API, da conta da PRÓPRIA clínica do cliente (isolamento multiclínica).
    // A Evolution respeita a lista de homologação: contato fora dela é recusado ("contato_nao_autorizado").
    if (!dest.empresaId) return { ok: false, motivo: "sem_clinica" };
    const r = await enviarTextoEvolution(dest.empresaId, dest.telefone!, mensagem, "codigo_acesso_cliente", null);
    // O código vale 10 minutos, mas não fica legível no histórico de conversa da clínica.
    if (r.id) await pool.query("UPDATE evolution_mensagens SET corpo = replace(corpo, $3, '******') WHERE id = $1 AND empresa_id = $2", [r.id, dest.empresaId, codigo]).catch(() => undefined);
    return { ok: r.accepted, motivo: r.accepted ? undefined : (r.error ?? "recusado") };
  }));
  if (dest.telegramChatId) tarefas.push(tentar("telegram", async () => {
    const r = await sendTelegram(dest.telegramChatId!, mensagem);
    return { ok: !!r.sent && !r.mock, motivo: r.mock ? "sem_token" : r.sent ? undefined : r.error };
  }));
  if (dest.email) tarefas.push(tentar("email", async () => {
    const html = `<p style="font-family:Arial,sans-serif;font-size:16px">${mensagem.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`;
    const r = await sendGmailMessage({ to: dest.email!, subject: dest.clinicaNome ? `${dest.clinicaNome} — seu código de acesso` : "Seu código de acesso", html });
    return { ok: !!r.success, motivo: r.success ? undefined : r.error };
  }));
  await Promise.all(tarefas);
  return out;
};

const MSG = "Se o CPF estiver cadastrado, enviamos um código pelos canais do cadastro (WhatsApp, Telegram e e-mail).";
let entrega: Entrega = entregarPorCanais;
/** Só para testes: troca o envio por um simulado. */
export function trocarEntregaCodigo(e: Entrega): void { entrega = e; }

router.post("/area-paciente/codigo/solicitar", async (req: Request, res: Response): Promise<void> => {
  try {
    if (estourou(`sol:${ipDe(req)}`, 10, 10 * 60_000)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." }); return; }
    await garantir();
    await solicitarCodigo(pool, String(req.body?.cpf ?? ""), entrega);
    res.json({ ok: true, mensagem: MSG });
  } catch (err) {
    req.log?.error({ err: String(err) }, "codigo_solicitar_erro");
    res.status(500).json({ error: "Não foi possível enviar agora. Tente novamente." });
  }
});

router.post("/area-paciente/codigo/confirmar", async (req: Request, res: Response): Promise<void> => {
  try {
    if (estourou(`conf:${ipDe(req)}`, 20, 10 * 60_000)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." }); return; }
    await garantir();
    const r = await confirmarCodigo(pool, String(req.body?.cpf ?? ""), String(req.body?.codigo ?? ""), generateAccessToken);
    if (!r.ok) { res.status(400).json({ error: "Código inválido ou expirado." }); return; }
    res.json({ ok: true, token: r.token });
  } catch (err) {
    req.log?.error({ err: String(err) }, "codigo_confirmar_erro");
    res.status(500).json({ error: "Não foi possível conferir agora. Tente novamente." });
  }
});

export default router;
