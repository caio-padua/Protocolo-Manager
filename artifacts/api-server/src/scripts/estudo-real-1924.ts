/**
 * ESTUDO REAL COM AS 3 IAs na ficha 1924 (Dr. Caio, empresa 5). Uso: pnpm exec tsx src/scripts/estudo-real-1924.ts [estado|rodar|refinar <estudoAnteriorId> [reaproveitarIa2DoEstudoId]|conferir-refino <estudoAnteriorId>]
 * Lê as fotos e o STL REAIS da ficha (exames 10 a 13, 14 e 5), liga a campanha px-real-1924-20261224 (teto US$ 25), chama as 3 IAs REAIS, grava tudo com data e DESLIGA a campanha no fim.
 */
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { ObjectStorageService } from "../lib/objectStorage";
import { executarEstudoReal } from "../lib/odonto-ia/estudo-real-e1";
import { randomUUID } from "node:crypto";

const exec = (q: any) => db.execute(q) as any;
const modo = process.argv[2] ?? "estado";
try {
  if (modo === "estado") {
    console.log(JSON.stringify({ campanha: (await exec(sql`SELECT chave, ativo, teto_total_usd, pago_usd, reservado_usd, chamadas_reservadas, cota_desconhecida_max_chamadas FROM odonto_ia_campanhas WHERE chave = 'px-real-1924-20261224'`)).rows[0], estudos: (await exec(sql`SELECT id, numero, data_estudo, estado, parecer, custo_usd FROM odonto_estudos_reais ORDER BY id`)).rows }, null, 2));
  } else if (modo === "rodar") {
    const storage = new ObjectStorageService();
    const r = await executarEstudoReal({ exec, armazenamento: armazenamentoPadrao(), salvarCofre: async (clientId, nome, bytes) => { const c = `paxcare/${clientId}/${randomUUID()}.pdf`; await storage.savePrivateObject(c, bytes, "application/pdf"); void nome; return c; } },
      { empresaId: 5, clientId: 1924, fotosExameIds: [10, 11, 12, 13], vistaStlExameId: 14, stlExameId: 5, criadoPor: "Dr. Caio (titular) via estudo-real-1924" });
    console.log(JSON.stringify({ ...r, recibos: r.recibos.map((x) => ({ papel: x.papel, tentativa: x.tentativa, estado: x.estado, servico: x.servico, modelo: x.modeloResolvido ?? x.modeloPedido, tokensIn: x.tokensEntrada, tokensOut: x.tokensSaida, ms: x.latenciaMs, fim: x.finalizacao, raciocinio: x.tokensRaciocinio, usd: x.custoUsd, motivo: x.motivo })) }, null, 2));
  } else if (modo === "refinar" || modo === "conferir-refino") {
    // sem IDs fixos: as entradas vêm do estudo anterior (mesmas fotos, mesma vista, mesmo STL); IA 1 só é reaproveitada se tudo for idêntico
    const ant = Number(process.argv[3]), e = (await exec(sql`SELECT client_id, entradas FROM odonto_estudos_reais WHERE id = ${ant} AND empresa_id = 5`)).rows[0];
    if (!e) throw new Error("estudo anterior não encontrado");
    const ent = e.entradas as { fotos: Array<{ exameId: number }>; vistaStl: { exameId: number }; stl: { exameId: number } };
    const pedido = { empresaId: 5, clientId: Number(e.client_id), fotosExameIds: ent.fotos.map((f) => f.exameId), vistaStlExameId: ent.vistaStl.exameId, stlExameId: ent.stl.exameId, refinarDeEstudoId: ant, ...(process.env.IA1_DE ? { reaproveitarIa1DeEstudoId: Number(process.env.IA1_DE) } : {}), ...(process.argv[4] ? { reaproveitarIa2DeEstudoId: Number(process.argv[4]) } : {}), criadoPor: "Dr. Caio (titular) via estudo-real-1924 refinar" };
    if (modo === "conferir-refino") { console.log(JSON.stringify({ pedido, campanha: (await exec(sql`SELECT ativo, teto_total_usd, pago_usd, reservado_usd, chamadas_reservadas, cota_desconhecida_max_chamadas FROM odonto_ia_campanhas WHERE chave = 'px-real-1924-20261224'`)).rows[0] }, null, 1)); }
    else {
      const storage = new ObjectStorageService();
      const r = await executarEstudoReal({ exec, armazenamento: armazenamentoPadrao(), salvarCofre: async (clientId, nome, bytes) => { const c = `paxcare/${clientId}/${randomUUID()}.pdf`; await storage.savePrivateObject(c, bytes, "application/pdf"); void nome; return c; } }, pedido);
      console.log(JSON.stringify({ ...r, recibos: r.recibos.map((x) => ({ papel: x.papel, tentativa: x.tentativa, estado: x.estado, servico: x.servico, modelo: x.modeloResolvido ?? x.modeloPedido, recibo: x.recibo, tokensIn: x.tokensEntrada, tokensOut: x.tokensSaida, ms: x.latenciaMs, fim: x.finalizacao, raciocinio: x.tokensRaciocinio, usd: x.custoUsd, custoEstado: x.custoEstado, motivo: x.motivo })) }, null, 1));
    }
  } else throw new Error(`modo desconhecido: ${modo}`);
} catch (e) { console.log(JSON.stringify({ erro: String((e as Error)?.message ?? e) })); process.exitCode = 1; } finally { await pool.end(); }
