/**
 * basicAuth — Porta de entrada única para o sistema PADAXOR
 *
 * Operador único: Dr. Caio. Uma senha. Fail-closed no boot.
 * Comparação em tempo constante (timingSafeEqual) para evitar ataque de tempo.
 *
 * EXCEÇÕES (sem Basic Auth — trava própria ou provedor externo):
 *
 *  Health check:
 *    /api/health, /api/healthz
 *
 *  Portal do paciente (token HMAC próprio):
 *    /api/area-paciente, /api/client-portal, /api/anamnese-portal,
 *    /api/anamnese-v2, /api/client-photo, /api/client-registration,
 *    /api/scheduling, /api/ical
 *
 *  Webhooks externos (assinatura do provedor):
 *    /api/brand            — imagens públicas para Twilio/Telegram
 *    /api/webhooks         — ZapSign (/webhooks/assinatura) + Telegram
 *    /api/whatsapp/inbound — Twilio InboundRequestUrl
 *    /api/whatsapp/status  — Twilio StatusCallback
 *    /api/asaas            — webhook + cobranças (requireCollaborator interno)
 *
 *  Onboarding do paciente (público — navegador do paciente sem auth):
 *    /api/onboarding/evento  — registro de evento de analytics do Guia Digital
 *    /api/onboarding/config  — config de UI por tenant (slug), sem dado sensível
 *    (rotas protegidas /api/onboarding/stats e /api/onboarding/minha-config
 *     mantêm o basicAuth; passam via Bearer do colaborador)
 *
 *  Compartilhamento de receita (token aleatório com validade e hash do PDF):
 *    /api/recipes/share/:token
 *
 * ATENÇÃO: este middleware deve vir DEPOIS do cors() em app.ts.
 * O preflight OPTIONS do navegador não carrega credencial; se o Basic Auth
 * vier antes do CORS, o padcom leva 401 no preflight e não fala com a API.
 */

import type { Request, Response, NextFunction } from "express";
import { timingSafeEqual, createHash } from "crypto";
import { logger } from "../lib/logger";
import { verifyCollaboratorToken } from "../lib/collaborator-auth.js";

const BYPASS_PREFIXES = [
  "/api/health",
  "/api/paxmkt/v1",        // contrato v1 do PAXMKT: credencial de servico + sessao propria na rota (nao usa Basic)
  "/api/healthz",
  "/api/area-paciente",
  "/api/client-portal",
  "/api/anamnese-portal",
  "/api/anamnese-v2",
  "/api/client-photo",
  "/api/client-registration",
  "/api/scheduling",
  "/api/ical",
  "/api/brand",
  "/api/webhooks",
  "/api/whatsapp/inbound",
  "/api/whatsapp/status",
  "/api/instagram/webhook",         // Meta: autenticidade pela assinatura X-Hub-Signature-256
  "/api/instagram/oauth/callback",  // retorno do OAuth; state assinado com validade
  "/api/instagram/formulario",      // formulário público por token único com validade
  "/api/asaas",
  "/api/vitrine-leads",    // POST público (captação); GET/PATCH com requireCollaborator interno
  "/api/vitrine-convites", // POST público (pedido de convite PAXMED e consulta de status); GET/PATCH com requireCollaborator + titular
  "/api/vitrine-contatos", // POST público (formulário de contato da homepage Parxis/Lovable); GET/PATCH com requireCollaborator interno
  "/api/collaborator/login", // login de médicos licenciados (site Lovable chama sem Basic Auth; rota tem hash próprio)
  "/api/collaborator/first-password", // troca da senha provisoria (sem sessao ainda; rota confere a senha)
  "/api/collaborator/me",    // revalidação da sessão pelo navegador; exige Bearer via requireCollaborator
  "/api/collaborator/google/session", // sessão Clerk validada pela rota; emite token de colaborador somente após vínculo
  "/api/collaborator/google/link",    // exige simultaneamente sessão Clerk e token atual do colaborador
  // Onboarding do paciente — público (Guia Digital abre no browser do paciente sem auth):
  "/api/onboarding/evento",  // POST analytics — paciente dispara ao abrir seção
  "/api/onboarding/config",  // GET config de UI por ?tenant=slug — sem dado sensível
  "/api/recipes/share",      // QR impresso abre a cópia exata da receita sem login
  "/api/avatares/audio-temp", // Twilio busca áudio por chave aleatória com validade de cinco minutos
];

const BYPASS_EXACT_PATHS = new Set([
  // GET usado ao abrir a tela de login; resposta fixa, sem dados pessoais.
  "/api/collaborator/bootstrap-status",
  "/api/collaborator/password-recovery/request",
  "/api/collaborator/password-recovery/complete",
  // Callbacks Trello autenticam a origem por assinatura própria do provedor.
  "/api/agentes-trello/webhook",
  "/api/agentes-trello/webhook-externo",
  "/api/dominios-comercial/webhook-pago",
]);

function isPublicPath(path: string): boolean {
  return BYPASS_EXACT_PATHS.has(path) || BYPASS_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(prefix + "/")
  );
}

function toFixedBuffer(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function buildMiddleware() {
  // O CEO ja cadastrou o par de perimetro no cofre do Replit com o prefixo RAILWAY_
  // (RAILWAY_ADMIN_USERNAME/PASSWORD). Os nomes ADMIN_* continuam mandando; o prefixo
  // RAILWAY_ so vale quando ADMIN_* nao existe. Nenhuma credencial e logada.
  // So em producao: no desenvolvimento o bypass continua como sempre foi.
  const isProd = process.env.NODE_ENV === "production";
  const user = process.env.ADMIN_USERNAME || (isProd ? process.env.RAILWAY_ADMIN_USERNAME : undefined);
  const pass = process.env.ADMIN_PASSWORD || (isProd ? process.env.RAILWAY_ADMIN_PASSWORD : undefined);

  // Produção: fail-closed — o servidor não sobe sem credenciais.
  // Desenvolvimento: warn + bypass (API não é pública no Replit).
  if (!user || !pass) {
    if (isProd) {
      logger.fatal(
        "FATAL: ADMIN_USERNAME/ADMIN_PASSWORD (ou RAILWAY_ADMIN_USERNAME/RAILWAY_ADMIN_PASSWORD) não definidas em produção. " +
        "O servidor não pode subir sem porta travada. " +
        "Defina as variáveis de ambiente e reinicie."
      );
      process.exit(1);
    }
    logger.warn(
      "ADMIN_USERNAME e/ou ADMIN_PASSWORD não definidas. " +
      "Basic Auth DESATIVADO (modo desenvolvimento). " +
      "Em produção (NODE_ENV=production), defina essas variáveis."
    );
    // Bypass completo em desenvolvimento: qualquer rota passa.
    return function basicAuthBypass(
      _req: Request,
      _res: Response,
      next: NextFunction
    ): void {
      next();
    };
  }

  const expectedUserBuf = toFixedBuffer(user);
  const expectedPassBuf = toFixedBuffer(pass);

  return function basicAuthMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): void {
    // Somente leitura do PDF por token próprio. Não liberar o prefixo
    // /exam-requests: emissão, gestão e revogação continuam autenticadas.
    const examDownload = (req.method === "GET" || req.method === "HEAD")
      && /^\/api\/exam-requests\/(?:file\/[^/]+|arquivo)\/?$/i.test(req.path);
    if (examDownload || isPublicPath(req.path)) {
      next();
      return;
    }

    const authHeader = req.headers["authorization"];

    // Token de colaborador vale como credencial de perimetro.
    //
    // Motivo: o Basic Auth e uma senha unica compartilhada — nao diz quem
    // entrou, nao expira e nao se revoga por pessoa. O token de colaborador
    // e assinado (HMAC com SESSION_SECRET), dura 12 horas, carrega
    // professionalId e papel, e cada login fica na auditoria com IP. Para um
    // produto com clinicas licenciadas, senha compartilhada nao escala: nao
    // se pode entregar a mesma ADMIN_PASSWORD a cada licenciado.
    //
    // Aceitar o Bearer aqui nao afrouxa o perimetro — troca uma credencial
    // anonima e eterna por uma nominal e temporaria.
    if (authHeader?.startsWith("Bearer ")) {
      const claims = verifyCollaboratorToken(authHeader.slice("Bearer ".length).trim());
      if (claims) {
        next();
        return;
      }
      // Bearer presente e invalido (expirado ou adulterado): NAO desafiar com
      // Basic. Se desafiarmos, o navegador abre a caixa nativa de senha em cima
      // de uma aplicacao que fala JSON — foi exatamente o que aconteceu com o
      // padcom. Responde 401 limpo para o aplicativo redirecionar ao login.
      res.status(401).json({ error: "Sessão expirada. Faça login novamente." });
      return;
    }

    if (!authHeader || !authHeader.startsWith("Basic ")) {
      res.setHeader("WWW-Authenticate", 'Basic realm="Padaxor"');
      res.status(401).json({ error: "Autenticação necessária." });
      return;
    }

    let decoded: string;
    try {
      decoded = Buffer.from(authHeader.slice(6), "base64").toString("utf8");
    } catch {
      res.setHeader("WWW-Authenticate", 'Basic realm="Padaxor"');
      res.status(401).json({ error: "Credenciais inválidas." });
      return;
    }

    const colonIdx = decoded.indexOf(":");
    if (colonIdx === -1) {
      res.setHeader("WWW-Authenticate", 'Basic realm="Padaxor"');
      res.status(401).json({ error: "Credenciais inválidas." });
      return;
    }

    const sentUser = decoded.slice(0, colonIdx);
    const sentPass = decoded.slice(colonIdx + 1);

    const sentUserBuf = toFixedBuffer(sentUser);
    const sentPassBuf = toFixedBuffer(sentPass);

    const userMatch = timingSafeEqual(expectedUserBuf, sentUserBuf);
    const passMatch = timingSafeEqual(expectedPassBuf, sentPassBuf);

    if (!userMatch || !passMatch) {
      res.setHeader("WWW-Authenticate", 'Basic realm="Padaxor"');
      res.status(401).json({ error: !userMatch ? "Usuário errado." : "Senha errada." });
      return;
    }

    next();
  };
}

export const basicAuthMiddleware = buildMiddleware();
