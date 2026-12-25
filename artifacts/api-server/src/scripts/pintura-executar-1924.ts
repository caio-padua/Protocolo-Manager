/** Executa a PINTURA DA ARCADA no STL real do cliente 1924 (empresa 5, exame STL 5), comparando com o corte manual do estudo de referência. Uso: tsx src/scripts/pintura-executar-1924.ts [vista,vista] */
import { db, pool } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { executarPintura } from "../lib/odonto-ia/pintura-arcada";
const exec = (q: any) => db.execute(q) as any;
try {
  const vistas = process.argv[2] ? process.argv[2].split(",") : undefined;
  const r = await executarPintura(exec, armazenamentoPadrao(), { empresaId: 5, clientId: 1924, exameStlId: 5, estudoReferenciaId: 11, criadoPor: "agente:prova-pintura", vistas });
  console.log(JSON.stringify(r));
} catch (e) { console.error("ERRO", (e as Error).message); process.exitCode = 1; } finally { await pool.end(); }
