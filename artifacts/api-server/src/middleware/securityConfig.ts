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

// Decisão do CEO (17/12/2026): todos os projetos Lovable e os domínios oficiais do ecossistema
// (ECOSYSTEM_MAP.json) conversam com o motor. Padrões por SUFIXO exato de host, só https.
// Origens por padrão NÃO recebem credenciais (cookies): só autenticação por cabeçalho Authorization.
const DOMINIOS_OFICIAIS = [
  "paxcare.com.br", "paxmed.com.br", "drbrunoesteves.com.br", "padcon.com.br",
  // Informados pelo CEO; sem domínio comprovado no catálogo (campo "domain" nulo):
  "paxinvest.com.br", "paxmkt.com.br",
];
const SUFIXOS_LOVABLE = ["lovable.app", "lovableproject.com"];

function hostValido(h: string): boolean {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(h);
}

/** "exata" = lista fechada (com credenciais); "padrao" = regra por sufixo (sem credenciais); null = recusada. */
export function classificarOrigem(origin: string): "exata" | "padrao" | null {
  if (allowedOrigins.includes(origin)) return "exata";
  let u: URL;
  try { u = new URL(origin); } catch { return null; }
  if (u.protocol !== "https:" || u.origin !== origin || u.port !== "" || !hostValido(u.hostname)) return null;
  const h = u.hostname;
  if (SUFIXOS_LOVABLE.some((s) => h.endsWith("." + s))) return "padrao";
  if (DOMINIOS_OFICIAIS.some((d) => h === d || h === "www." + d || h.endsWith("." + d))) return "padrao";
  return null;
}

/** Recusa clara (403 JSON) para origem de navegador não permitida, inclusive no preflight. Sem Origin (servidor a servidor) passa. */
export function recusarOrigemNaoPermitida(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && !classificarOrigem(origin)) {
    res.status(403).json({ error: "Origem não permitida." });
    return;
  }
  next();
}

export const corsMiddleware = cors((req, callback) => {
  const origin = req.headers.origin;
  const tipo = origin ? classificarOrigem(origin) : "exata";
  callback(null, {
    origin: origin ? tipo !== null : true,
    credentials: tipo === "exata",
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-scheduling-token", "x-fin-company", "x-request-id", "x-empresa-id"],
    exposedHeaders: ["x-request-id"],
  });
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
