// Relatório da ETAPA 3 (revisão: AS DUAS ARCADAS) sobre os dados REAIS do cliente 1924 (STL superior exame 5, STL inferior exame 6, mordidas 7 a 9, fotos do grupo Dentes e gengiva, receitas do estudo consolidado).
// Rodar de artifacts/api-server: npx tsx etapa3-arcada-real/gerar-relatorio.ts
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../src/lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../src/lib/odonto/odonto-servico";
import { lerStlBinario } from "../src/lib/odonto/segmentacao-arcada";
import { lerArcadaReal } from "../src/lib/odonto-ia/arcada-real";
import { lerFotosDentesGengiva, medirFotosSemVista } from "../src/lib/odonto-ia/fotos-reais";
import { validarReceita } from "../src/lib/odonto-ia/lente-real";
import { medirDenteReal } from "./regua-dente-real";
const exec = (q: any) => db.execute(q) as any;
const arm = armazenamentoPadrao();
const est = (await exec(sql`SELECT id, medidas FROM odonto_estudos_reais WHERE client_id=1924 AND estado='consolidado' ORDER BY data_estudo DESC, numero DESC LIMIT 1`)).rows[0];
console.log(`Estudo consolidado ${est.id}: receitas gravadas para: ${Object.keys(est.medidas.receitas ?? {}).join(", ")}`);
let totalSep = 0, totalNao = 0, totalMedidos = 0;
for (const [nome, exame, arcada] of [["SUPERIOR", 5, "superior"], ["INFERIOR", 6, "inferior"]] as const) {
  const stl = await lerArquivoExame(exec, arm, 5, exame), mal = lerStlBinario(stl.bytes);
  const arc = lerArcadaReal(mal, arcada);
  console.log(`\n===== ARCADA ${nome}: exame ${exame} (${stl.nome}), ${mal.n} triangulos, separacao valida=${arc.seg.valida}${arc.seg.motivoInvalida ? " (" + arc.seg.motivoInvalida + ")" : ""} =====`);
  console.log(`DENTES SEPARADOS (${arc.dentes.length}):`);
  for (const d of arc.dentes) console.log(`  ${d.id.padEnd(3)} origem=${d.origem.padEnd(10)} fdi_provisorio=${d.fdiProvisorio} triangulos=${d.triangulos} largura=${d.larguraMm} mm confianca=${d.confianca}`);
  console.log(`NAO SEPARADOS (${arc.naoSeparados.length}):`);
  for (const n of arc.naoSeparados) console.log(`  ${n.id.padEnd(3)} triangulos=${n.triangulos} largura=${n.larguraMm} mm -> ${n.motivo}`);
  console.log(`AVISOS: ${arc.avisos.join(" | ")}`);
  console.log(`REGUA (ponte 2B, medirEncaixe) por dente:`);
  for (const d of arc.dentes) {
    const v = validarReceita(est.medidas.receitas?.[d.id]), r = medirDenteReal(d.id, d.regiao, v.ok ? v.receita : null, "");
    totalSep++; if (r.temLente) totalMedidos++;
    console.log(`  dente ${d.id}: status geral=${r.status}${r.motivoGeral ? " (" + r.motivoGeral + ")" : ""}`);
    if (r.temLente) for (const m of r.medidores) console.log(`    ${m.nome.padEnd(8)} ${m.status.padEnd(12)} motivo=${m.motivo}${m.numero ? " | numero: " + m.numero : ""}`);
  }
  totalNao += arc.naoSeparados.length;
}
console.log(`\nTOTAL: dentes separados nas duas arcadas=${totalSep}, nao separados=${totalNao}, com numero de regua (tem receita)=${totalMedidos}`);
console.log(`\nMORDIDAS (exames 7, 8, 9): o separador de dentes nao encontra fita continua de coroas nas tres (malhas pequenas de contato); nao usadas para separar dente.`);
const f = await lerFotosDentesGengiva(exec, arm, 5, 1924);
console.log(`\nFOTOS COM VISTA (grupo Dentes e gengiva): lidas=${f.lidas} nao_lidas=${f.naoLidas} sem_vista_nao_usadas=${f.semVistaNaoUsadas.length}`);
for (const x of f.fotos) console.log(`  exame ${x.exameId} vista=${x.vista} caminho=${x.caminho} lida=${x.lida} ${x.largura}x${x.altura} ${x.formato} esmalte_px=${x.pixelsEsmalte} gengiva_px=${x.pixelsGengivaPerto} cor_esmalte=${x.corEsmalte} cor_gengiva=${x.corGengiva} sha256=${x.sha256?.slice(0, 12)}`);
console.log(`PALETA REAL: dente=${f.paleta?.toothColor} gengiva=${f.paleta?.gumColor}`);
const sv = await medirFotosSemVista(exec, arm, 5, 1924);
console.log(`\nFOTOS GRAVADAS SEM VISTA (${sv.length}) — medidas so para informar, FORA da paleta (o classificador de pixel e feito para foto intraoral e, em foto de rosto, pega parede e pele):`);
for (const x of sv) console.log(`  exame ${x.exameId} ${x.largura}x${x.altura} lida=${x.lida} esmalte_px=${x.pixelsEsmalte} gengiva_px=${x.pixelsGengivaPerto} caminho=${x.caminho}`);
console.log(`\nChamada a IA paga nesta etapa: NENHUMA (sem gasto de creditos).`);
process.exit(0);
