import { Router, type IRouter, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { drizzle } from "drizzle-orm/node-postgres";
import { pool } from "@workspace/db";
import { hashPassword } from "../lib/patient-auth.js";
import { createClientSafe } from "../lib/create-client-safe.js";
import { registrarAceiteCadastro } from "../lib/pax-member/servico.js";
import { garantirPaxMember } from "../lib/pax-member/schema.js";
import { TERMO_VERSAO } from "../lib/pax-member/termo.js";
import { enviarTextoEvolution } from "../lib/evolution.js";
import { sendGmailMessage } from "../lib/google-gmail.js";
import {
  MENSAGEM_CODIGO_ENVIADO, MENSAGEM_CONTA_CRIADA, criarTabelasCriarConta, confirmarCriacao, solicitarConfirmacao, validarCriarConta,
  type BancoComTransacao, type CriarClienteFn, type Entrega, type RegistrarAceiteFn,
} from "../lib/criar-conta.js";

/**
 * Criar conta em duas etapas (pública):
 *   1. POST /area-paciente/criar-conta            valida, guarda o pedido e envia um código de 6 dígitos (vale 1 hora)
 *   2. POST /area-paciente/criar-conta/confirmar  com o código certo, cria o cliente e registra o aceite do termo
 * Respostas não revelam se um CPF já está cadastrado. A conta só existe depois da etapa 2.
 *
 * Envio: CRIAR_CONTA_ENVIO = "real" (e-mail + WhatsApp reais, só com ordem escrita do CEO) | "simulado" (nada sai; só em desenvolvimento).
 * Sem a variável: desenvolvimento = simulado; produção = indisponível (falha explícita, nunca envio escondido).
 */
export type ModoEnvio = "real" | "simulado" | "indisponivel";
export function modoDeEnvio(env: NodeJS.ProcessEnv = process.env): ModoEnvio {
  const v = (env["CRIAR_CONTA_ENVIO"] ?? "").trim().toLowerCase();
  const producao = env["NODE_ENV"] === "production";
  if (v === "real") return "real";
  if (v === "simulado") return producao ? "indisponivel" : "simulado";
  return producao ? "indisponivel" : "simulado";
}

const simulados = new Map<string, { codigo: string; em: number }>();
export const entregaSimulada: Entrega = async (d, _msg, codigo) => {
  simulados.set(d.email, { codigo, em: Date.now() });
  if (simulados.size > 200) for (const k of [...simulados.keys()].slice(0, 100)) simulados.delete(k);
  return { email: { ok: true, motivo: "simulado" }, whatsapp: { ok: true, motivo: "simulado" } };
};

const EMPRESA_PADRAO = 5;
export const entregaReal: Entrega = async (d, mensagem) => {
  const out: Record<string, { ok: boolean; motivo?: string }> = {};
  const html = `<p style="font-family:Arial,sans-serif;font-size:16px">${mensagem.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`;
  await Promise.all([
    sendGmailMessage({ to: d.email, subject: "Código para confirmar o seu cadastro", html })
      .then((r) => { out["email"] = { ok: !!r.success, motivo: r.success ? undefined : r.error }; })
      .catch((e) => { out["email"] = { ok: false, motivo: String(e?.message ?? e).slice(0, 30) }; }),
    // WhatsApp pela Evolution da clínica padrão; contato fora da lista de homologação é recusado pelo próprio provedor.
    enviarTextoEvolution(EMPRESA_PADRAO, d.telefone, mensagem, "codigo_criar_conta", null)
      .then((r) => { out["whatsapp"] = { ok: r.accepted, motivo: r.accepted ? undefined : (r.error ?? "recusado") }; })
      .catch((e) => { out["whatsapp"] = { ok: false, motivo: String(e?.message ?? e).slice(0, 30) }; }),
  ]);
  return out;
};

const criarClienteReal: CriarClienteFn = async (tx, v) => {
  const dbTx = drizzle(tx as never);
  const c = await createClientSafe({
    name: v.nome, cpf: v.cpf, email: v.email, phone: v.telefone, birthDate: v.nascimentoIso, passwordHash: v.senhaHash, mustChangePassword: false,
  }, dbTx as never);
  return { id: c.id };
};
const aceiteReal: RegistrarAceiteFn = async (tx, p) => {
  await registrarAceiteCadastro({ ...p, canal: "app_criar_conta", exec: drizzle(tx as never) as never });
};

export type Dependencias = { banco?: BancoComTransacao; entrega?: Entrega; modo?: () => ModoEnvio; criarCliente?: CriarClienteFn; aceite?: RegistrarAceiteFn; agora?: () => Date; garantir?: () => Promise<void>; clinicaNome?: string | null };

export function montarRouterCriarConta(opts: { porIp?: number; global?: number; confirmarPorIp?: number } = {}, dep: Dependencias = {}): IRouter {
  const router: IRouter = Router();
  const banco = dep.banco ?? (pool as unknown as BancoComTransacao);
  const modo = dep.modo ?? (() => modoDeEnvio());
  const agora = dep.agora ?? (() => new Date());
  const entrega = (): Entrega => dep.entrega ?? (modo() === "real" ? entregaReal : entregaSimulada);
  let pronta: Promise<void> | null = null;
  const garantir = dep.garantir ?? (() => (pronta ??= (async () => { await criarTabelasCriarConta(banco); await garantirPaxMember(); })().catch((e) => { pronta = null; throw e; })));

  const msg = { error: "Muitas tentativas. Aguarde e tente novamente mais tarde." };
  // Tentativa com erro de digitação (400) não gasta o limite: pessoa real errando campos não pode ficar bloqueada.
  const porIp = rateLimit({ windowMs: 60 * 60_000, limit: opts.porIp ?? 8, skipFailedRequests: true, standardHeaders: "draft-7", legacyHeaders: false, message: msg });
  const global = rateLimit({ windowMs: 60 * 60_000, limit: opts.global ?? 300, keyGenerator: () => "global", skipFailedRequests: true, standardHeaders: "draft-7", legacyHeaders: false, message: msg, validate: false });
  // Conferência de código: erro de código TAMBÉM conta (é assim que se freia quem adivinha).
  const confIp = rateLimit({ windowMs: 60 * 60_000, limit: opts.confirmarPorIp ?? 30, standardHeaders: "draft-7", legacyHeaders: false, message: msg });

  router.get("/area-paciente/criar-conta/disponivel", (_req: Request, res: Response): void => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ disponivel: modo() !== "indisponivel" });
  });

  router.post("/area-paciente/criar-conta", porIp, global, async (req: Request, res: Response): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (modo() === "indisponivel") { res.status(503).json({ error: "A criação de conta ainda não está disponível." }); return; }
    const corpo = req.body as Record<string, unknown> | undefined;
    const r = validarCriarConta(corpo, agora());
    if (!r.ok) { res.status(400).json({ error: r.erro }); return; }
    const resposta = { ok: true, etapa: "confirmar", mensagem: MENSAGEM_CODIGO_ENVIADO };
    // Campo-isca: invisível para pessoas; se vier preenchido, finge sucesso sem gravar nem enviar.
    if (typeof corpo?.["website"] === "string" && corpo["website"].trim() !== "") { res.json(resposta); return; }
    try {
      await garantir();
      const ip = req.ip ?? null;
      const dispositivo = String(req.headers["user-agent"] ?? "").slice(0, 300) || null;
      const out = await solicitarConfirmacao(banco, r.v, hashPassword, TERMO_VERSAO, { ip, dispositivo }, entrega(), dep.clinicaNome ?? null, agora());
      req.log?.info({ resultado: out }, "criar-conta solicitado");
      res.json(resposta);
    } catch (err) {
      req.log?.error({ err: String(err) }, "criar-conta falhou");
      res.status(500).json({ error: "Não foi possível enviar o código agora. Tente novamente." });
    }
  });

  router.post("/area-paciente/criar-conta/confirmar", confIp, async (req: Request, res: Response): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (modo() === "indisponivel") { res.status(503).json({ error: "A criação de conta ainda não está disponível." }); return; }
    try {
      await garantir();
      const ip = req.ip ?? null;
      const dispositivo = String(req.headers["user-agent"] ?? "").slice(0, 300) || null;
      const out = await confirmarCriacao(banco, String(req.body?.cpf ?? ""), String(req.body?.codigo ?? ""), { ip, dispositivo }, TERMO_VERSAO,
        dep.criarCliente ?? criarClienteReal, dep.aceite ?? aceiteReal, agora());
      if (!out.ok) { res.status(400).json({ error: "Código inválido ou expirado." }); return; }
      req.log?.info({ clientId: out.clientId }, "criar-conta confirmado");
      res.json({ ok: true, mensagem: MENSAGEM_CONTA_CRIADA });
    } catch (err) {
      req.log?.error({ err: String(err) }, "criar-conta confirmar falhou");
      res.status(500).json({ error: "Não foi possível conferir agora. Tente novamente." });
    }
  });

  // Só desenvolvimento + envio simulado + pedido de teste sintético: devolve o código "enviado" para o teste de ponta a ponta.
  router.get("/area-paciente/criar-conta/simulado", async (req: Request, res: Response): Promise<void> => {
    if (process.env["NODE_ENV"] === "production" || modo() !== "simulado") { res.status(404).json({ error: "Não encontrado." }); return; }
    const email = String(req.query["email"] ?? "").toLowerCase();
    const achado = simulados.get(email);
    const sint = await banco.query(`SELECT 1 FROM cadastro_pendente WHERE email = $1 AND nome LIKE 'TESTE SINTETICO%' AND usado_em IS NULL LIMIT 1`, [email]).catch(() => ({ rows: [] as unknown[] }));
    if (!achado || sint.rows.length === 0) { res.status(404).json({ error: "Não encontrado." }); return; }
    res.json({ codigo: achado.codigo });
  });
  return router;
}

export default montarRouterCriarConta();
