// Mede a espessura REAL por raio das lentes JÁ GRAVADAS de um estudo: reabre os bytes salvos no armazenamento, confere o hash contra o registro,
// reconstrói a referência (interna/externa/parede) a partir do STL original e da receita gravada, e chama o módulo de medição (v2.1).
// Só LEITURA no armazenamento; nenhuma IA; resultado = amostral, não validação clínica. Grava apenas se pedido (campo aditivo na revisão).
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { lerArquivoExame, type ArmazenamentoOdonto, type Executor } from "../odonto/odonto-servico";
import { triangulosDoStl } from "../odonto/espessura-stl";
import { lerStlBinario } from "../odonto/segmentacao-arcada";
import { construirLente, separarDentes, type Dente, type Receita } from "./lente-real";
import { medirEspessuraRealLenteV2, type MedicaoRealLenteV2 } from "./medicao-lente-reaberta";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
export interface MedicaoLenteSalva { fdi: Dente; exameId: number; hashRegistro: string; hashBytesLidos: string; hashConfere: boolean; stlReconstruidoIgualAoGravado: boolean; medicao: MedicaoRealLenteV2 | null; motivo: string | null }
export interface MedicaoEstudo { estudoId: number; stlOriginal: { exameId: number; hashRegistro: string; hashBytesLidos: string; confere: boolean }; lentes: MedicaoLenteSalva[]; aviso: string }

export async function medirLentesSalvas(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, estudoId: number): Promise<MedicaoEstudo> {
  const e = (await exec(sql`SELECT numero, entradas, arquivos, medidas FROM odonto_estudos_reais WHERE id = ${estudoId} AND empresa_id = ${empresaId}`)).rows[0];
  if (!e) throw new Error(`Estudo ${estudoId} não encontrado nesta clínica.`);
  const stlId = Number(e.entradas?.stl?.exameId), stlHashEntrada = String(e.entradas?.stl?.sha256 ?? "");
  const reg = async (id: number) => String((await exec(sql`SELECT sha256 FROM odonto_exames WHERE id = ${id} AND empresa_id = ${empresaId}`)).rows[0]?.sha256 ?? "");
  const stl = await lerArquivoExame(exec, arm, empresaId, stlId), hStl = sha(stl.bytes), hStlReg = await reg(stlId);
  const stlOriginal = { exameId: stlId, hashRegistro: hStlReg, hashBytesLidos: hStl, confere: hStl === hStlReg && hStl === stlHashEntrada };
  const lentes: MedicaoLenteSalva[] = [];
  const aviso = "Medição amostral por raio (primeira interseção, interno para externo), por região da lente; NÃO é espessura mínima contínua nem validação clínica. Receita é pedido, não medida.";
  if (!stlOriginal.confere) return { estudoId, stlOriginal, lentes, aviso: `${aviso} STL original não confere com o registro: nada foi medido.` };
  const regioes = separarDentes(lerStlBinario(stl.bytes));
  for (const fdi of [11, 21] as const) {
    const exameId = Number(e.arquivos?.[`lente${fdi}Stl`]), receita = e.medidas?.receitas?.[String(fdi)] as Receita | undefined;
    const base = { fdi, exameId, hashRegistro: "", hashBytesLidos: "", hashConfere: false, stlReconstruidoIgualAoGravado: false, medicao: null as MedicaoRealLenteV2 | null };
    if (!Number.isSafeInteger(exameId) || !receita) { lentes.push({ ...base, motivo: "lente ou receita não registrada neste estudo" }); continue; }
    const a = await lerArquivoExame(exec, arm, empresaId, exameId), h = sha(a.bytes), hr = await reg(exameId);
    const l = construirLente(regioes[fdi], receita, `estudo ${e.numero} dente ${fdi}`);
    const iguais = sha(l.stl) === h;
    const t = triangulosDoStl(a.bytes);
    const parcial = { ...base, hashRegistro: hr, hashBytesLidos: h, hashConfere: h === hr, stlReconstruidoIgualAoGravado: iguais };
    if (!parcial.hashConfere || !t) { lentes.push({ ...parcial, motivo: !t ? "STL gravado não reabre" : "hash dos bytes lidos diverge do registro" }); continue; }
    lentes.push({ ...parcial, medicao: medirEspessuraRealLenteV2(l, t, regioes[fdi], { tMin: 1e-4, tMax: 10 }, "completo"), motivo: null });
  }
  return { estudoId, stlOriginal, lentes, aviso };
}

/** Grava como campo ADITIVO na revisão (evidencias.medicaoRaioV2). Não toca receitas, arquivos, recibos nem a linha do estudo original. */
export async function gravarMedicaoNaRevisao(exec: Executor, estudoId: number, revisao: number, m: MedicaoEstudo, agoraIso: string): Promise<void> {
  const r = await exec(sql`UPDATE odonto_estudos_reais_revisoes SET evidencias = evidencias || ${JSON.stringify({ medicaoRaioV2: { ...m, medidoEm: agoraIso } })}::jsonb WHERE estudo_id = ${estudoId} AND revisao = ${revisao} RETURNING id`);
  if (r.rows.length === 0) throw new Error(`Revisão ${revisao} do estudo ${estudoId} não encontrada.`);
}
