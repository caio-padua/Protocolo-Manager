// Relatório da ETAPA 3 sobre os dados REAIS do cliente 1924 (STL do exame 5, fotos do grupo Dentes e gengiva, receitas do estudo consolidado).
// Rodar de artifacts/api-server: npx tsx etapa3-arcada-real/gerar-relatorio.ts
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../src/lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../src/lib/odonto/odonto-servico";
import { lerStlBinario } from "../src/lib/odonto/segmentacao-arcada";
import { lerArcadaReal } from "../src/lib/odonto-ia/arcada-real";
import { lerFotosDentesGengiva } from "../src/lib/odonto-ia/fotos-reais";
import { validarReceita } from "../src/lib/odonto-ia/lente-real";
import { medirDenteReal } from "./regua-dente-real";
const exec = (q: any) => db.execute(q) as any;
const arm = armazenamentoPadrao();
const stl = await lerArquivoExame(exec, arm, 5, 5), mal = lerStlBinario(stl.bytes);
console.log(`STL real: exame 5, ${mal.n} triangulos`);
const arc = lerArcadaReal(mal);
console.log(`\nDENTES SEPARADOS (${arc.dentes.length}) — saiu do limite fixo [11, 21]:`);
for (const d of arc.dentes) console.log(`  ${d.id.padEnd(3)} origem=${d.origem.padEnd(10)} fdi_provisorio=${d.fdiProvisorio} triangulos=${d.triangulos} largura=${d.larguraMm} mm confianca=${d.confianca}`);
console.log(`\nNAO SEPARADOS (${arc.naoSeparados.length}):`);
for (const n of arc.naoSeparados) console.log(`  ${n.id.padEnd(3)} triangulos=${n.triangulos} largura=${n.larguraMm} mm -> ${n.motivo}`);
console.log(`\nAVISOS: ${arc.avisos.join(" | ")}`);
const f = await lerFotosDentesGengiva(exec, arm, 5, 1924);
console.log(`\nFOTOS REAIS (grupo Dentes e gengiva): lidas=${f.lidas} nao_lidas=${f.naoLidas} sem_vista_nao_usadas=[${f.semVistaNaoUsadas}]`);
for (const x of f.fotos) console.log(`  exame ${x.exameId} vista=${x.vista} caminho=${x.caminho} lida=${x.lida} ${x.largura}x${x.altura} ${x.formato} esmalte_px=${x.pixelsEsmalte} gengiva_px=${x.pixelsGengivaPerto} cor_esmalte=${x.corEsmalte} cor_gengiva=${x.corGengiva} sha256=${x.sha256?.slice(0, 12)}${x.motivo ? " motivo=" + x.motivo : ""}`);
console.log(`PALETA REAL: dente=${f.paleta?.toothColor} gengiva=${f.paleta?.gumColor} (${f.paleta?.aviso})`);
console.log(`Chamada a IA paga nesta etapa: NENHUMA (sem gasto de creditos).`);
const est = (await exec(sql`SELECT id, medidas FROM odonto_estudos_reais WHERE client_id=1924 AND estado='consolidado' ORDER BY data_estudo DESC, numero DESC LIMIT 1`)).rows[0];
console.log(`\nREGUA (ponte 2B, medirEncaixe) por dente — estudo ${est.id}, receitas gravadas para: ${Object.keys(est.medidas.receitas ?? {}).join(", ")}`);
for (const d of arc.dentes) {
  const v = validarReceita(est.medidas.receitas?.[d.id]), r = medirDenteReal(d.id, d.regiao, v.ok ? v.receita : null, "");
  console.log(`  dente ${d.id}: status geral=${r.status}${r.motivoGeral ? " (" + r.motivoGeral + ")" : ""}`);
  for (const m of r.medidores) console.log(`    ${m.nome.padEnd(8)} ${m.status.padEnd(12)} motivo=${m.motivo}${m.numero ? " | numero: " + m.numero : ""}`);
}
console.log(`\nDECLARACOES: ${medirDenteReal("21", arc.dentes[1]!.regiao, null, "").declaracoes.join(" | ")}`);
process.exit(0);
