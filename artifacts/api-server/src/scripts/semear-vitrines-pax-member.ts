// Execução manual, SOMENTE desenvolvimento: publica vitrines demonstrativas (marcadas sintético) em clínicas já cadastradas.
// Uso: NODE_ENV=development pnpm --filter @workspace/api-server exec tsx src/scripts/semear-vitrines-pax-member.ts
// Idempotente: repetir não duplica nem sobrescreve nada. Não cria empresa, não cobra, não envia mensagem.
import { semearVitrinesDemonstracao } from "../lib/pax-member/vitrine-demonstracao";

async function main() {
  if (process.env["NODE_ENV"] !== "development") throw new Error("Demonstração permitida apenas em desenvolvimento (NODE_ENV=development).");
  const r = await semearVitrinesDemonstracao();
  console.log(JSON.stringify(r));
}
main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
