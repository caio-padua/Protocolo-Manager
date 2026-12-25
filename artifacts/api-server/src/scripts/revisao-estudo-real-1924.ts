/** Revisão derivada do estudo real 2 (ficha 1924), SEM chamada de IA. Uso: pnpm exec tsx src/scripts/revisao-estudo-real-1924.ts [estudoId] */
import { db, pool } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { ObjectStorageService } from "../lib/objectStorage";
import { derivarRevisaoEstudoReal } from "../lib/odonto-ia/estudo-real-revisao";
import { randomUUID } from "node:crypto";

const exec = (q: any) => db.execute(q) as any;
try {
  const storage = new ObjectStorageService();
  const r = await derivarRevisaoEstudoReal({ exec, armazenamento: armazenamentoPadrao(), salvarCofre: async (clientId, _nome, bytes) => { const c = `paxcare/${clientId}/${randomUUID()}.pdf`; await storage.savePrivateObject(c, bytes, "application/pdf"); return c; } },
    { empresaId: 5, estudoId: Number(process.argv[2] ?? 2), criadoPor: "Dr. Caio (titular) via revisao-estudo-real-1924" });
  console.log(JSON.stringify(r, null, 2));
} catch (e) { console.log(JSON.stringify({ erro: String((e as Error)?.message ?? e) })); process.exitCode = 1; } finally { await pool.end(); }
