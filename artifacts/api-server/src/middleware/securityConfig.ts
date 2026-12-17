/**
 * securityConfig — CORS fechado + Helmet + Rate Limit
 *
 * CORS: lista de origens permitidas via ALLOWED_ORIGINS (env, vírgula-separado).
 *       Fallback para localhost em desenvolvimento.
 *
 * Helmet: cabeçalhos HTTP de segurança padrão (X-Frame-Options, HSTS, etc.)
 *         CSP desabilitado — o proxy Railway não precisa e pode interferir.
 *
 * Rate Limit: 200 requisições por minuto por IP.
 *             Aplicado apenas nas rotas protegidas por Basic Auth.
 *             Rotas de operação interna (Cockpit, etc.) disparam dezenas de
 *             requisições por tela — 200/min é o piso seguro para operação real.
 *
 * Nota: este arquivo exporta três middlewares separados para que app.ts
 * possa ordenar corretamente: cors → helmet → basicAuth → rateLimit → rotas.
 */

import cors from "cors";
import type { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { logger } from "../lib/logger";

function buildAllowedOrigins(): string[] {
  // Lê ALLOWED_ORIGINS (lista manual do operador, separada por vírgula).
  const fromManual = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  // Lê REPLIT_DOMAINS (injetada automaticamente pela plataforma Replit em
  // todos os ambientes — dev e deploy). Adiciona automaticamente sem precisar
  // que o operador copie o valor para ALLOWED_ORIGINS.
  const fromReplit = (process.env.REPLIT_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim())
    .filter((d) => d.length > 0)
    .map((d) => (d.startsWith("http") ? d : `https://${d}`));

  // Portas de entrada oficiais (lista fechada, nunca curinga *.lovable.app:
  // qualquer pessoa pode publicar um site em lovable.app).
  const fromOfficial = [
    "https://paxmed.com.br",
    "https://www.paxmed.com.br",
    "https://paxcare.com.br",
    "https://www.paxcare.com.br",
    "https://lovable.app",
    "https://paxmed.lovable.app",
    "https://padaxor.lovable.app",
    // Prévia oficial do Lovable (endereço exato; nunca curinga).
    "https://id-preview--eb745d14-e232-4648-83f2-896318deef79.lovable.app",
    // Prévia do projeto Lovable PAXMKT (endereço exato). A origem publicada só entra após confirmação do proprietário,
    // via ALLOWED_ORIGINS. Nunca curinga.
    "https://id-preview--dd5c69b0-eb7e-410a-bc05-525f1847a2a4.lovable.app",
    // Prévia do projeto Lovable PAXCARE (homologação; endereço exato, nunca curinga).
    "https://dea1937b-ef36-4d07-a9ed-bba601c30494.lovableproject.com",
  ];

  // A prévia do Replit é encaminhada pelo proxy local com esta origem exata.
  // Liberar somente em desenvolvimento; jamais usar curingas nem abrir localhost em produção.
  const fromLocalPreview =
    process.env.NODE_ENV === "development" ? ["http://127.0.0.1"] : [];

  // União sem duplicatas.
  const merged = Array.from(new Set([...fromManual, ...fromReplit, ...fromOfficial, ...fromLocalPreview]));

  if (merged.length === 0) {
    logger.warn(
      "ALLOWED_ORIGINS e REPLIT_DOMAINS não definidas. Usando fallback de " +
      "desenvolvimento (localhost:5173 e localhost:4173). Em produção, defina " +
      "ALLOWED_ORIGINS com o domínio do frontend."
    );
    return ["http://localhost:5173", "http://localhost:4173"];
  }

  logger.info({ origens: merged }, "CORS: origens permitidas carregadas");
  return merged;
}

export const allowedOrigins = buildAllowedOrigins();

/** Recusa clara (403 JSON) para origem de navegador não listada, inclusive no preflight. Sem Origin (servidor a servidor) passa. */
export function recusarOrigemNaoPermitida(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.includes(origin)) {
    res.status(403).json({ error: "Origem não permitida." });
    return;
  }
  next();
}

export const corsMiddleware = cors({
  origin: (origin, callback) => {
    if (!origin) {
      callback(null, true);
      return;
    }
    // Origem fora da lista: sem cabeçalhos CORS (o navegador bloqueia). A resposta 403 clara vem de recusarOrigemNaoPermitida.
    callback(null, allowedOrigins.includes(origin));
  },
  credentials: true,
  methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "x-scheduling-token", "x-fin-company", "x-request-id", "x-empresa-id"],
  exposedHeaders: ["x-request-id"],
});

export const helmetMiddleware = helmet({
  contentSecurityPolicy: false,
});

export const rateLimitMiddleware = rateLimit({
  windowMs: 60 * 1000,
  limit: 200,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Muitas requisições. Aguarde um momento e tente novamente." },
  skip: (req) => {
    const p = req.path;
    return (
      p === "/api/healthz" ||
      p === "/api/health" ||
      p.startsWith("/api/health/") ||
      p.startsWith("/api/whatsapp/inbound") ||
      p.startsWith("/api/webhooks")
    );
  },
});
