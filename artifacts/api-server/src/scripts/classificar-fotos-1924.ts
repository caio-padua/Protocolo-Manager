/** IA 1 classifica a vista de fotos JÁ gravadas da ficha (paga; usa a campanha real, teto US$ 25 cumulativo). Uso: pnpm exec tsx src/scripts/classificar-fotos-1924.ts <clientId> <exameId,exameId,...> */
import { db, pool } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { classificarFotosComIa1 } from "../lib/odonto-ia/classificacao-fotos-ia1";
const exec = (q: any) => db.execute(q) as any;
try {
  const r = await classificarFotosComIa1({ exec, armazenamento: armazenamentoPadrao() }, { empresaId: 5, clientId: Number(process.argv[2]), exameIds: String(process.argv[3]).split(",").map(Number), criadoPor: "Dr. Caio (titular) via classificar-fotos-1924" });
  console.log(JSON.stringify({ ...r, recibos: r.recibos.map((x) => ({ tentativa: x.tentativa, estado: x.estado, servico: x.servico, modelo: x.modeloResolvido ?? x.modeloPedido, recibo: x.recibo, tokensIn: x.tokensEntrada, tokensOut: x.tokensSaida, raciocinio: x.tokensRaciocinio, fim: x.finalizacao, ms: x.latenciaMs, usd: x.custoUsd, custoEstado: x.custoEstado, motivo: x.motivo })) }, null, 1));
} catch (e) { console.log(JSON.stringify({ erro: String((e as Error)?.message ?? e) })); process.exitCode = 1; } finally { await pool.end(); }
