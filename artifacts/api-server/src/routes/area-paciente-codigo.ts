// Recuperar senha do cliente por código numérico (público, anti-enumeração).
// POST /area-paciente/codigo/solicitar  { cpf }          -> sempre 200 com a mesma mensagem
// POST /area-paciente/codigo/confirmar  { cpf, codigo }  -> { token } para a tela "definir senha"
import { Router, type IRouter, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import { sendWhatsapp } from "../lib/whatsapp.js";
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

export const entregarPorWhatsapp: Entrega = async (telefone, mensagem, clientId) => {
  const r = await sendWhatsapp(telefone, mensagem, { contexto: "codigo_acesso_cliente", clienteId: clientId, corpoParaLog: "[código de acesso omitido]" });
  return { ok: !!r.sent, motivo: r.sent ? undefined : r.error };
};

const MSG = "Se o CPF estiver cadastrado, enviamos um código para o telefone do cadastro.";
let entrega: Entrega = entregarPorWhatsapp;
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
