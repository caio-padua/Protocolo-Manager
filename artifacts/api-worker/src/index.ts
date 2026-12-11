/**
 * api-worker — Worker de jobs agendados do PADAXOR
 *
 * ÚNICO PROCESSO para todos os cron jobs. Sempre 1 réplica (nunca autoscalar).
 * Compartilha o banco com o api-server mas NÃO sobe HTTP (exceto /worker/status).
 *
 * Jobs ativos:
 *   - farmácia 22h BRT     (sendNightlyPharmacyBatch)
 *   - lembrete por minuto  (executarLembretesPeriodo)
 *   - receituário 06h BRT  (processarReceituarioDiario)
 *   - Drive watcher 5min   (processWatchedFolders)
 *   - LLM Slack 08h BRT    (buildLlmReport + postSlackReport → #padaxor-projeto)
 *
 * Para Railway: startCommand = "pnpm --filter @workspace/api-worker run start"
 *               numReplicas  = 1   ← NUNCA alterar
 */

import fs from "node:fs";
import http from "http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  categorizarErroDeWorker,
  parseWorkerProfile,
  resumoErroSeguro,
  startWorkerJobs,
  verificarCargaModulosWorker,
  type WorkerProfile,
} from "./worker";
import pino from "pino";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info" });

const jobsByProfile: Record<WorkerProfile, string[]> = {
  full: [
    "farmacia-22h",
    "lembrete-minuto",
    "receituario-6h",
    "telegram-repasse-1min",
    "drive-watcher-5min",
    "llm-slack-horario",
    "telegram-webhook-guard",
    "device-offer-limits-cleanup-3h",
    "webhook-eventos-purge-mensal",
    "device-verification-purge-315h",
    "cert-expiry-08h",
    "visit-confirmations-10min",
  ],
  "telegram-relay-dev": ["telegram-repasse-1min"],
};

function sendHealthStatus(
  res: http.ServerResponse,
  workerProfile: WorkerProfile,
  telegramWebhook: unknown
): void {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(
    JSON.stringify({
      status: "ok",
      worker: "api-worker",
      profile: workerProfile,
      jobs: jobsByProfile[workerProfile],
      telegramWebhook,
      ts: new Date().toISOString(),
    })
  );
}

/**
 * Cria o servidor HTTP mínimo de saúde/status (/worker/status) do api-worker.
 * Exportado para permitir testes automatizados em porta isolada sem disparar o boot global.
 */
export function createWorkerStatusServer(workerProfile: WorkerProfile = "full"): http.Server {
  return http.createServer((req, res) => {
    if (req.url === "/worker/status" || req.url === "/") {
      if (workerProfile === "telegram-relay-dev") {
        sendHealthStatus(res, workerProfile, null);
        return;
      }
      // Lê o último check do webhook do módulo já carregado pelo Job 6.
      // O import é síncrono depois do primeiro carregamento (ESM cache),
      // mas usamos .then para não bloquear caso o módulo ainda não tenha
      // terminado de carregar (boot recente).
      import("../../api-server/src/lib/telegram-webhook-guard.js" as string)
        .then(({ getLastWebhookCheck }) => {
          sendHealthStatus(res, workerProfile, getLastWebhookCheck());
        })
        .catch(() => {
          // Módulo não carregou ainda — responde sem o campo do webhook
          sendHealthStatus(res, workerProfile, null);
        });
    } else {
      res.writeHead(404);
      res.end();
    }
  });
}

function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return (
      fs.realpathSync(path.resolve(entry)) ===
      fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
  }
}

const isSmokeCheck =
  process.argv.includes("--smoke-check") || process.env.PADAXOR_WORKER_SMOKE_CHECK === "1";

if (isDirectExecution()) {
if (isSmokeCheck) {
  void verificarCargaModulosWorker()
    .then((result) => {
      const payload = JSON.stringify({
        worker: "api-worker",
        mode: "smoke-check",
        node: process.version,
        ...result,
      });
      if (result.ok) {
        process.stdout.write(`${payload}\n`);
        process.exit(0);
      } else {
        process.stderr.write(`${payload}\n`);
        process.exit(1);
      }
    })
    .catch((err) => {
      process.stderr.write(
        `${JSON.stringify({
          worker: "api-worker",
          mode: "smoke-check",
          node: process.version,
          ok: false,
          errorCategory: categorizarErroDeWorker(err),
          error: resumoErroSeguro(err),
        })}\n`
      );
      process.exit(1);
    });
} else {
const workerProfile = parseWorkerProfile(process.env.PADAXOR_WORKER_PROFILE);

// ─── Health endpoint mínimo para Railway verificar o worker ─────────────────
const server = createWorkerStatusServer(workerProfile);

const PORT = process.env.WORKER_PORT ?? "8081";
if (workerProfile === "full") {
  server.listen(PORT, () => {
    logger.info({ port: PORT }, "api-worker: health server ouvindo");
  });
} else {
  logger.info(
    { profile: workerProfile },
    "api-worker: endpoint HTTP desativado no perfil restrito de desenvolvimento"
  );
}

// ─── Inicia os jobs ──────────────────────────────────────────────────────────
// Mesma fonte de configuração da API: o cofre (gravado pela tela) vence o ambiente. Sem isto, o
// worker leria o valor antigo do ambiente (ex.: chat de alerta, token do bot, Twilio).
void (async () => {
  if (workerProfile === "telegram-relay-dev") {
    try {
      const { pool } = await import("@workspace/db");
      await pool.query("SELECT 1");
      logger.info(
        { profile: workerProfile },
        "api-worker: conexão de desenvolvimento com o banco confirmada"
      );
    } catch (err) {
      logger.error(
        {
          profile: workerProfile,
          errorType: err instanceof Error ? err.constructor.name : typeof err,
          errorCategory: categorizarErroDeWorker(err),
          errorSummary: resumoErroSeguro(err),
        },
        "api-worker: perfil restrito interrompido antes de agendar por falha no banco"
      );
      return;
    }
  }

  try {
    const { hydrateEnvFromVault } = await import("../../api-server/src/lib/secure-settings.js" as string);
    const { hidratadas } = await hydrateEnvFromVault();
    logger.info({ total: hidratadas.length }, "api-worker: segredos do cofre hidratados no ambiente");
  } catch (err) {
    logger.error(
      {
        errorType: err instanceof Error ? err.constructor.name : typeof err,
        errorCategory: categorizarErroDeWorker(err),
        errorSummary: resumoErroSeguro(err),
      },
      "api-worker: falha ao hidratar o cofre (jobs seguem com o ambiente)"
    );
  }
  // Cada disparo cron passa pela exclusividade (trava + janela no banco): réplicas ou a API não repetem a tarefa.
  const { agendadorExclusivo } = await import("../../api-server/src/lib/exclusividade-tarefas.js" as string);
  const cron = (await import("node-cron")).default;
  startWorkerJobs(
    logger,
    workerProfile,
    agendadorExclusivo(cron, `worker-${workerProfile}`, { log: (m: string, extra?: object) => logger.info(extra ?? {}, `Worker: ${m}`) }),
    { exclusividadeTemporizadores: true },
  );
})();
}
}
