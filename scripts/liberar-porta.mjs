// Libera a porta de desenvolvimento antes de subir o servidor.
// Motivo: ao reiniciar o ambiente, um processo antigo pode continuar segurando
// a porta e o servidor novo falha com "porta ja em uso".
// Uso: node scripts/liberar-porta.mjs  (le a porta de PORT)
// Somente em desenvolvimento: nunca roda quando NODE_ENV=production.
import { execFileSync } from "node:child_process";

const porta = Number(process.env.PORT);
if (process.env.NODE_ENV === "production" || !Number.isInteger(porta) || porta <= 0) {
  process.exit(0);
}

let pids = [];
try {
  const saida = execFileSync("lsof", ["-t", `-iTCP:${porta}`, "-sTCP:LISTEN"], {
    encoding: "utf8",
  });
  pids = saida.split("\n").map((p) => Number(p.trim())).filter(Boolean);
} catch {
  // lsof sai com erro quando nao ha ninguem na porta: nada a liberar.
  process.exit(0);
}

const proprios = new Set([process.pid, process.ppid]);
for (const pid of pids) {
  if (proprios.has(pid)) continue;
  try {
    process.kill(pid, "SIGTERM");
    console.log(`[liberar-porta] processo antigo ${pid} encerrado na porta ${porta}`);
  } catch (erro) {
    console.error(`[liberar-porta] nao foi possivel encerrar ${pid}: ${erro.message}`);
  }
}

// Aguarda a porta ficar livre (ate 5 segundos).
const limite = Date.now() + 5000;
while (Date.now() < limite) {
  try {
    execFileSync("lsof", ["-t", `-iTCP:${porta}`, "-sTCP:LISTEN"], { encoding: "utf8" });
    await new Promise((r) => setTimeout(r, 250));
  } catch {
    break;
  }
}
