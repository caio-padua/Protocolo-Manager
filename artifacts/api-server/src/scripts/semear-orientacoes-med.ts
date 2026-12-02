/** Cria as orientações de medicações/vitaminas, ensina apelidos e as deixa ativas para os testes (sem assinatura de médico). */
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { aplicarMigracaoAliases, adicionarAlias, avaliarPergunta, carregarParaBusca } from "../lib/orientacoes-aprendizado";
import { marcadoresPendentes } from "../lib/orientacao-texto";
import { ORIENTACOES_MED } from "./dados/orientacoes-medicacoes-vitaminas";
import { PERGUNTAS_MED } from "./dados/perguntas-medicacoes";

const empresaId = 5;
const lote = "med-" + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
await aplicarMigracaoAliases(db);
for (const o of ORIENTACOES_MED) {
  if (marcadoresPendentes(o.resposta).length) throw new Error("marcador pendente em " + o.tema);
  await db.execute(sql`INSERT INTO orientacoes_aprovadas (empresa_id, tema, perguntas_exemplo, resposta, categoria, subcategoria)
    SELECT ${empresaId}, ${o.tema}, ${o.exemplos}, ${o.resposta}, ${o.categoria}, ${o.subcategoria}
    WHERE NOT EXISTS (SELECT 1 FROM orientacoes_aprovadas WHERE empresa_id=${empresaId} AND tema=${o.tema})`);
}
const ids = new Map<string, number>();
for (const o of ORIENTACOES_MED) {
  const r = await db.execute(sql`SELECT id FROM orientacoes_aprovadas WHERE empresa_id=${empresaId} AND tema=${o.tema}`);
  ids.set(o.tema, Number((r.rows[0] as { id: number | string }).id));
}
const base0 = await carregarParaBusca(empresaId, true);
const antes = { ok: 0, t: 0 };
for (const [tema, qs] of Object.entries(PERGUNTAS_MED)) for (const q of qs.slice(-2)) { antes.t++; if (avaliarPergunta(q, base0).achada?.id === ids.get(tema)) antes.ok++; }
for (const [tema, qs] of Object.entries(PERGUNTAS_MED)) for (const q of qs.slice(0, -2)) await adicionarAlias(empresaId, ids.get(tema)!, q, "simulacao", lote);
const base1 = await carregarParaBusca(empresaId, true);
const dep = { ok: 0, t: 0 }; const falhas: string[] = [];
for (const [tema, qs] of Object.entries(PERGUNTAS_MED)) for (const q of qs.slice(-2)) {
  dep.t++; const s = avaliarPergunta(q, base1);
  const ok = s.achada?.id === ids.get(tema); if (ok) dep.ok++; else falhas.push(`"${q}" -> ${s.achada?.tema ?? (s.ambigua ? "ambígua" : "sem resposta")}`);
  await db.execute(sql`INSERT INTO orientacoes_simulacoes (empresa_id, lote, rodada, pergunta, orientacao_esperada_id, orientacao_achada_id, pontos, resultado)
    VALUES (${empresaId}, ${lote}, 2, ${q}, ${ids.get(tema)!}, ${s.achada?.id ?? null}, ${s.achada?.pontos ?? 0}, ${ok ? "acerto" : s.achada ? "erro" : s.ambigua ? "ambigua" : "sem_resposta"})`);
}
// Ativa para os testes: sem assinatura de médico (aprovado_por vazio), para o Dr. Caio revisar e assinar na tela.
await db.execute(sql`UPDATE orientacoes_aprovadas SET status='aprovada', aprovado_em=NOW() WHERE empresa_id=${empresaId} AND status='rascunho' AND id IN (SELECT jsonb_array_elements_text(${JSON.stringify([...ids.values()])}::jsonb)::int)`);
console.log(JSON.stringify({ antes, depois: dep, falhas }, null, 1));
await pool.end();
