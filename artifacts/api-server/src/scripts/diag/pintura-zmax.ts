/** Diagnóstico (leitura): quantos triângulos do dente 11 pintado passam acima da margem do corte manual. */
import { db, pool } from "@workspace/db"; import { sql } from "drizzle-orm";
import { armazenamentoPadrao } from "../../lib/odonto/armazenamento-padrao"; import { lerArquivoExame } from "../../lib/odonto/odonto-servico"; import { lerStlBinario } from "../../lib/odonto/segmentacao-arcada";
import { separarDentes } from "../../lib/odonto-ia/lente-real"; import { separarDentesPintados } from "../../lib/odonto-ia/pintura-separacao";
const exec = (q: any) => db.execute(q) as any;
try {
  const arm = armazenamentoPadrao(), pr = (await exec(sql`SELECT empresa_id, exame_stl_id FROM odonto_pinturas_arcada WHERE id=2`)).rows[0];
  const mal = lerStlBinario((await lerArquivoExame(exec, arm, pr.empresa_id, pr.exame_stl_id)).bytes), tec = new Uint8Array(await arm.ler("odonto/pinturas/5/2/tecido.bin"));
  const man = separarDentes(mal), pin = separarDentesPintados(mal, tec).regioes;
  for (const d of [11, 21] as const) {
    const zs = pin[d].tris.map((t) => Math.max(...t.map((v) => v[2]))).sort((a, b) => a - b), n = zs.length, lim = man[d].zMax;
    console.log(d, "manual zMax", lim.toFixed(2), "pintado zMax", zs[n - 1]!.toFixed(2), "p99", zs[Math.floor(n * 0.99)]!.toFixed(2), "p99,9", zs[Math.floor(n * 0.999)]!.toFixed(2), "acima do manual+0,5:", zs.filter((z) => z > lim + 0.5).length, "de", n);
  }
} finally { await pool.end(); }
