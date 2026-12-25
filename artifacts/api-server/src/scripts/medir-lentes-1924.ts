/** Mede por raio as lentes gravadas do estudo real (somente leitura; "gravar" acrescenta evidencias.medicaoRaioV2 na revisão). Uso: pnpm exec tsx src/scripts/medir-lentes-1924.ts <estudoId> [gravar <revisao>] */
import { db, pool } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { gravarMedicaoNaRevisao, medirLentesSalvas } from "../lib/odonto-ia/medicao-lentes-salvas";
const exec = (q: any) => db.execute(q) as any;
try {
  const estudo = Number(process.argv[2]), m = await medirLentesSalvas(exec, armazenamentoPadrao(), 5, estudo);
  if (process.argv[3] === "gravar") await gravarMedicaoNaRevisao(exec, estudo, Number(process.argv[4]), m, new Date().toISOString());
  const q = (x: any) => x && { n: x.amostras, abst: x.abstencoes, cobAmostral: +x.coberturaAmostral.toFixed(3), cobArea: +x.coberturaArea.toFixed(3), minAmostralMm: x.minMm && +x.minMm.toFixed(3), medianaMm: x.medianaMm && +x.medianaMm.toFixed(3), p95Mm: x.p95Mm && +x.p95Mm.toFixed(3), maxMm: x.maxMm && +x.maxMm.toFixed(3) };
  console.log(JSON.stringify({ estudo, stl: m.stlOriginal, lentes: m.lentes.map((l) => ({ fdi: l.fdi, exame: l.exameId, hashConfere: l.hashConfere, igualReconstruido: l.stlReconstruidoIgualAoGravado, motivo: l.motivo, corresp: l.medicao?.correspondenciaValidada, global: q(l.medicao?.global), regioes: l.medicao && Object.fromEntries(Object.entries(l.medicao.porRegiao).map(([k, v]) => [k, q(v)])) })), gravado: process.argv[3] === "gravar" }, null, 1));
} catch (e) { console.log(JSON.stringify({ erro: String((e as Error)?.message ?? e) })); process.exitCode = 1; } finally { await pool.end(); }
