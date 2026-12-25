/** Prova de renderização das vistas do STL real (só leitura; grava PNG em generated-artifacts/pintura). */
import { db, pool } from "@workspace/db"; import { sql } from "drizzle-orm"; import { writeFileSync } from "node:fs";
import { armazenamentoPadrao } from "../../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../../lib/odonto/odonto-servico";
import { lerStlBinario } from "../../lib/odonto/segmentacao-arcada";
import { renderizarVista, VISTAS_PINTURA } from "../../lib/odonto-ia/pintura-render";
const exec = (q: any) => db.execute(q) as any;
try {
  const e = (await exec(sql`SELECT e.entradas FROM odonto_estudos_reais e WHERE e.id = 10`)).rows[0];
  const stl = await lerArquivoExame(exec, armazenamentoPadrao(), 5, e.entradas.stl.exameId);
  const mal = lerStlBinario(stl.bytes); console.log("triangulos", mal.n);
  for (const v of VISTAS_PINTURA) { const t0 = Date.now(), r = renderizarVista(mal, v, null); writeFileSync(`../../generated-artifacts/pintura/${v.id}-foto.png`, r.fotoPng); console.log(v.id, "ms", Date.now() - t0, "pixels", r.pixelsCobertos); }
} finally { await pool.end(); }
