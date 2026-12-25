/** Diagnóstico (leitura): baixa a imagem pintada e desenha comparação pintura x corte manual na vista frontal. */
import { db, pool } from "@workspace/db"; import { sql } from "drizzle-orm"; import { writeFileSync } from "node:fs"; import { PNG } from "pngjs";
import { armazenamentoPadrao } from "../../lib/odonto/armazenamento-padrao"; import { lerArquivoExame } from "../../lib/odonto/odonto-servico"; import { lerStlBinario } from "../../lib/odonto/segmentacao-arcada";
import { renderizarVista, VISTAS_PINTURA } from "../../lib/odonto-ia/pintura-render"; import { separarDentes } from "../../lib/odonto-ia/lente-real"; import { separarDentesPintados } from "../../lib/odonto-ia/pintura-separacao";
const exec = (q: any) => db.execute(q) as any; const id = Number(process.argv[2] ?? 1), vid = process.argv[3] ?? "frente";
try {
  const arm = armazenamentoPadrao(), pr = (await exec(sql`SELECT empresa_id, exame_stl_id, vistas FROM odonto_pinturas_arcada WHERE id=${id}`)).rows[0];
  const mal = lerStlBinario((await lerArquivoExame(exec, arm, pr.empresa_id, pr.exame_stl_id)).bytes), tec = new Uint8Array(await arm.ler(`odonto/pinturas/${pr.empresa_id}/${id}/tecido.bin`));
  const v = pr.vistas.find((x: any) => x.vista === vid); writeFileSync(`../../generated-artifacts/pintura/p${id}-${vid}-ia.png`, await arm.ler(v.pintadaPath));
  const man = separarDentes(mal), pin = separarDentesPintados(mal, tec).regioes;
  const chave = (t: number[][]) => t.map((q) => q.map((x) => Math.round(x * 1000)).join(",")).join("|");
  const sm = new Set<string>(), sp = new Set<string>(); for (const d of [11, 21] as const) { man[d].tris.forEach((t) => sm.add(chave(t))); pin[d].tris.forEach((t) => sp.add(chave(t))); }
  const rd = renderizarVista(mal, VISTAS_PINTURA.find((x) => x.id === vid)!, null), img = new PNG({ width: rd.largura, height: rd.altura }), p = mal.pos;
  const foto = PNG.sync.read(rd.fotoPng);
  for (let q = 0; q < rd.largura * rd.altura; q++) {
    const t = rd.ids[q]!, o = q * 4; let c: number[] = [foto.data[o]!, foto.data[o + 1]!, foto.data[o + 2]!];
    if (t) { const k = (t - 1) * 9, key = chave([[p[k]!, p[k + 1]!, p[k + 2]!], [p[k + 3]!, p[k + 4]!, p[k + 5]!], [p[k + 6]!, p[k + 7]!, p[k + 8]!]]), a = sm.has(key), b = sp.has(key), tc = tec[t - 1]!;
      if (a && b) c = [250, 250, 250]; else if (a) c = [60, 120, 255]; else if (b) c = [255, 60, 60]; else c = tc === 1 ? [200, 120, 130] : tc === 2 ? [150, 170, 150] : c.map((x) => x * 0.6); }
    img.data[o] = c[0]!; img.data[o + 1] = c[1]!; img.data[o + 2] = c[2]!; img.data[o + 3] = 255;
  }
  writeFileSync(`../../generated-artifacts/pintura/p${id}-${vid}-comparacao.png`, PNG.sync.write(img));
} finally { await pool.end(); }
