// Identificação ANATÔMICA (por posição, não por contagem linear) dos grupos do STL REAL do cliente 1924 (superior = exame 5, inferior = exame 6).
// Rodar de artifacts/api-server: npx tsx etapa3-arcada-real/identificar-arcadas-reais.ts
// Mostra o resultado e confere invariantes (PASS/FAIL): determinísticos (regras exatas) e semânticos (texto sem afirmar o que não foi medido).
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../src/lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../src/lib/odonto/odonto-servico";
import { lerStlBinario } from "../src/lib/odonto/segmentacao-arcada";
import { lerArcadaReal } from "../src/lib/odonto-ia/arcada-real";
import { identificarDentes, type GrupoEntrada } from "../src/lib/odonto-ia/identificador-anatomico";
const exec = (q: any) => db.execute(q) as any; void sql;
const arm = armazenamentoPadrao();
let pass = 0, fail = 0;
const confere = (tipo: "DETERMINISTICO" | "SEMANTICO", nome: string, ok: boolean, detalhe = ""): void => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"} [${tipo}] ${nome}${detalhe ? " — " + detalhe : ""}`); };
for (const [nome, exame, arcada] of [["SUPERIOR", 5, "superior"], ["INFERIOR", 6, "inferior"]] as const) {
  const stl = await lerArquivoExame(exec, arm, 5, exame), mal = lerStlBinario(stl.bytes), arc = lerArcadaReal(mal, arcada);
  const grupos: GrupoEntrada[] = arc.seg.dentes.map((d) => ({ indice: d.indice, larguraMm: d.larguraMm, centro: d.centro, incerto: d.estado === "incerto" }));
  console.log(`\n===== ARCADA ${nome}: exame ${exame}, ${grupos.length} grupos do separador =====`);
  console.log("GRUPOS DE ENTRADA (indice, largura mm, estado):", grupos.map((g) => `${g.indice}:${g.larguraMm}${g.incerto ? "?" : ""}`).join("  "));
  const r = identificarDentes(arcada, grupos);
  console.log(`valido=${r.valido} escala=${r.escala} custo=${r.custoTotal} linhaMedia(s)=${r.linhaMediaMm} mm`);
  for (const a of r.atribuicoes) console.log(`  grupos ${a.grupos.join("+").padEnd(5)} ${a.papel.padEnd(9)} ${String(a.larguraMm).padStart(5)} mm (esperado ${a.larguraEsperadaMm}, razao ${a.razaoLargura}) -> ${a.posicoes.map((p) => `${p.tipo} [pos ${p.posicao}, lado ${p.lado}, x obs ${p.xObservadoMm} esp ${p.xEsperadoMm}]`).join(" ; ") || "sem posicao"} | ${a.confianca} margem=${a.margem}${a.numeroDecidido ? "" : " SEM NUMERO"}${a.alternativas[0] ? " | alternativa: " + a.alternativas[0].descricao : ""}${a.observacao ? " | " + a.observacao : ""}`);
  console.log(`  AUSENTES (${r.ausentes.length}): ${r.ausentes.map((x) => `${x.tipo} pos ${x.posicao} lado ${x.lado} (${x.local})`).join(" ; ") || "nenhum"}`);
  console.log(`  AVISOS: ${r.avisos.join(" | ")}`);
  // invariantes determinísticos
  confere("DETERMINISTICO", `${nome}: resultado válido`, r.valido);
  const cobertos = r.atribuicoes.flatMap((a) => a.grupos).sort((a, b) => a - b);
  confere("DETERMINISTICO", `${nome}: todo grupo do separador aparece em exatamente uma decisão`, JSON.stringify(cobertos) === JSON.stringify(grupos.map((g) => g.indice).sort((a, b) => a - b)));
  const casas = r.atribuicoes.flatMap((a) => a.posicoes.map((p) => `${p.lado}${p.posicao}`));
  confere("DETERMINISTICO", `${nome}: nenhuma posição do arco recebe dois grupos`, new Set(casas).size === casas.length);
  const ordem = r.atribuicoes.flatMap((a) => a.posicoes).map((p) => (p.lado === "baixo" ? 8 - p.posicao : 7 + p.posicao));
  confere("DETERMINISTICO", `${nome}: a ordem das posições segue a ordem do arco (sem cruzar)`, ordem.every((v, i) => i === 0 || v > ordem[i - 1]!));
  confere("DETERMINISTICO", `${nome}: posição ambígua nunca carrega número FDI`, r.atribuicoes.every((a) => a.numeroDecidido || a.posicoes.every((p) => p.fdi === null)));
  confere("DETERMINISTICO", `${nome}: sem lado informado por humano, nenhum FDI é gravado`, r.atribuicoes.every((a) => a.posicoes.every((p) => p.fdi === null)));
  confere("DETERMINISTICO", `${nome}: grupo unido/fragmento nunca sai com confiança alta`, r.atribuicoes.every((a) => a.papel === "dente" || a.papel === "sobrando" || a.confianca !== "alta"));
  const dupl = identificarDentes(arcada, grupos); confere("DETERMINISTICO", `${nome}: repetir a conta dá o mesmo resultado`, JSON.stringify(dupl) === JSON.stringify(r));
  // prova independente (só arcada superior): os cortes MANUAIS do Dr. Caio nos dentes 11 e 21 caem no(s) grupo(s) que o identificador pôs na posição 1 (incisivo central)?
  if (arcada === "superior") {
    for (const f of ["11", "21"]) {
      const m = arc.dentes.find((d) => d.id === f); if (!m) { confere("DETERMINISTICO", `SUPERIOR: corte manual ${f} existe`, false); continue; }
      const pts = m.regiao.tris.map((t) => [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3]); const cx = pts.reduce((a, p) => a + p[0]!, 0) / pts.length, cy = pts.reduce((a, p) => a + p[1]!, 0) / pts.length;
      const perto = [...grupos].sort((a, b) => Math.hypot(a.centro[0] - cx, a.centro[1] - cy) - Math.hypot(b.centro[0] - cx, b.centro[1] - cy))[0]!;
      const a = r.atribuicoes.find((x) => x.grupos.includes(perto.indice))!;
      confere("DETERMINISTICO", `SUPERIOR: corte manual do ${f} (marcação humana) cai no grupo ${perto.indice}, que o identificador pôs na posição de incisivo central`, a.posicoes.some((p) => p.posicao === 1), `grupo ${perto.indice} cobre ${a.posicoes.map((p) => `${p.tipo} pos ${p.posicao}`).join(" + ")}`);
    }
  }
  // semânticos
  const texto = [...r.atribuicoes.map((a) => a.observacao ?? ""), ...r.ausentes.map((x) => x.leitura), ...r.avisos].join(" ");
  confere("SEMANTICO", `${nome}: avisa que lateralidade não vem do STL`, /Lateralidade/.test(texto));
  confere("SEMANTICO", `${nome}: não afirma diagnóstico nem causa (fratura, doença) como fato`, !/\b(tem|sofre de|diagnóstico de|doença)\b/i.test(texto));
}
console.log(`\nRESULTADO: ${pass} PASS, ${fail} FAIL. Chamada a IA paga: NENHUMA. FDI confirmado: NENHUM.`);
process.exit(fail ? 1 : 0);
