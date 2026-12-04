/**
 * Treino das orientações (retroalimentação): cria orientações novas em rascunho, simula perguntas de clientes,
 * ensina apelidos (aliases) com as perguntas de treino e mede se acerta perguntas reservadas.
 * Uso: pnpm exec tsx src/scripts/treinar-orientacoes.ts [empresaId] [documentos]
 * Com o segundo argumento "documentos", treina só as perguntas sobre documentos emitidos e entrega.
 * Nunca aprova nem altera texto de resposta; só acrescenta apelidos e grava as simulações.
 */
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { aplicarMigracaoAliases, avaliarPergunta, carregarParaBusca, adicionarAlias } from "../lib/orientacoes-aprendizado";
import { ORIENTACOES_NOVAS } from "./dados/orientacoes-novas-simuladas";
import { PERGUNTAS_SIMULADAS } from "./dados/perguntas-simuladas";
import { PERGUNTAS_SIMULADAS_DOCUMENTOS } from "./dados/perguntas-simuladas-documentos";

const empresaId = Number(process.argv[2] ?? 5);
const lote = `sim-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;

await aplicarMigracaoAliases(db);

let criadas = 0;
for (const o of ORIENTACOES_NOVAS) {
  const r = await db.execute(sql`INSERT INTO orientacoes_aprovadas (empresa_id, tema, perguntas_exemplo, resposta, categoria, subcategoria)
    SELECT ${empresaId}, ${o.tema}, ${o.exemplos}, ${o.resposta}, ${o.categoria}, ${o.subcategoria}
    WHERE NOT EXISTS (SELECT 1 FROM orientacoes_aprovadas WHERE empresa_id=${empresaId} AND tema=${o.tema}) RETURNING id`);
  criadas += r.rows.length;
}

type Linha = { pergunta: string; tema: string; treino: boolean };
const linhas: Linha[] = [];
const SO_DOCUMENTOS = process.argv[3] === "documentos";
for (const [tema, qs] of Object.entries(SO_DOCUMENTOS ? PERGUNTAS_SIMULADAS_DOCUMENTOS : { ...PERGUNTAS_SIMULADAS, ...PERGUNTAS_SIMULADAS_DOCUMENTOS })) qs.forEach((pergunta, i) => linhas.push({ pergunta, tema, treino: i < qs.length - 2 }));

async function ids(): Promise<Map<string, number>> {
  const r = await db.execute(sql`SELECT id, tema FROM orientacoes_aprovadas WHERE empresa_id=${empresaId} AND status IN ('aprovada','rascunho')`);
  return new Map((r.rows as { id: number | string; tema: string }[]).map((x) => [x.tema, Number(x.id)]));
}

async function rodar(rodada: number, filtro: (l: Linha) => boolean) {
  const base = await carregarParaBusca(empresaId, true);
  const mapa = await ids();
  let acerto = 0, erro = 0, sem = 0, amb = 0, total = 0;
  const falhas: string[] = [];
  for (const l of linhas.filter(filtro)) {
    const esperado = mapa.get(l.tema) ?? null;
    const s = avaliarPergunta(l.pergunta, base);
    const resultado = s.achada ? (s.achada.id === esperado ? "acerto" : "erro") : s.ambigua ? "ambigua" : "sem_resposta";
    if (resultado === "acerto") acerto++; else if (resultado === "erro") erro++; else if (resultado === "ambigua") amb++; else sem++;
    if (resultado !== "acerto") falhas.push(`[${resultado}] "${l.pergunta}" -> esperado "${l.tema}"${s.achada ? ` / achou "${s.achada.tema}"` : ""}`);
    total++;
    await db.execute(sql`INSERT INTO orientacoes_simulacoes (empresa_id, lote, rodada, pergunta, orientacao_esperada_id, orientacao_achada_id, pontos, resultado)
      VALUES (${empresaId}, ${lote}, ${rodada}, ${l.pergunta}, ${esperado}, ${s.achada?.id ?? null}, ${s.achada?.pontos ?? 0}, ${resultado})`);
  }
  return { acerto, erro, sem, amb, total, falhas };
}
const pct = (a: number, t: number) => `${((a / t) * 100).toFixed(1).replace(".", ",")}%`;

const antesReservadas = await rodar(1, (l) => !l.treino);
const antesTreino = await rodar(1, (l) => l.treino);

let ensinados = 0;
const mapa = await ids();
for (const l of linhas.filter((x) => x.treino)) {
  const id = mapa.get(l.tema);
  if (id && await adicionarAlias(empresaId, id, l.pergunta, "simulacao", lote)) ensinados++;
}

const depoisReservadas = await rodar(2, (l) => !l.treino);
const depoisTreino = await rodar(2, (l) => l.treino);

console.log(JSON.stringify({
  lote, orientacoesNovasCriadas: criadas, apelidosEnsinados: ensinados,
  reservadas: { antes: pct(antesReservadas.acerto, antesReservadas.total), depois: pct(depoisReservadas.acerto, depoisReservadas.total), total: depoisReservadas.total },
  treino: { antes: pct(antesTreino.acerto, antesTreino.total), depois: pct(depoisTreino.acerto, depoisTreino.total), total: depoisTreino.total },
}, null, 1));
console.log("FALHAS DAS PERGUNTAS RESERVADAS (depois do aprendizado):");
for (const f of depoisReservadas.falhas) console.log(" ", f);
await pool.end();
