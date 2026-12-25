// REVISÃO DERIVADA de um estudo real (25/12/2026), SEM nenhuma chamada de IA e SEM custo de provedor.
//   - O estudo original (revisão 1) NÃO é tocado: continua com as 3 respostas pagas, os recibos, o PDF e o mapa antigo.
//   - Reconstrói as lentes a partir do STL original da ficha e da receita GRAVADA, e prova que são idênticas às gravadas (hash do STL).
//   - Gera o mapa de visibilidade novo (cor = espessura SOLICITADA na receita, nunca medição) e persiste, pelos mecanismos que já existem,
//     os arquivos das oito posições do manifesto: STL1/GLB1 (arcada), STL2/GLB2 (dentes 11 e 21 segmentados), STL4/GLB4 (lentes). STL3/GLB3 não existem: ficam declarados ausentes.
//   - A auditoria (IA 3) da revisão 1 fica VINCULADA à evidência que ela de fato viu (mapa antigo). Não vale como auditoria desta revisão.
//   - Lateralidade 11/21 continua NÃO confirmada: os números são nominais (pela orientação do arquivo) e nada é renumerado.
import { sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { ErroOdonto, lerArquivoExame, registrarExame, registrarResultado3d, type ArmazenamentoOdonto, type Executor } from "../odonto/odonto-servico";
import { lerStlBinario } from "../odonto/segmentacao-arcada";
import { lerGlb } from "../odonto/glb-leitura";
import { paraGlb } from "../odonto-4d/glb";
import { brtDateTime, brtDisplayDate, brtISODate } from "../brt";
import { triangulosDoStl } from "../odonto/espessura-stl";
import { medirEspessuraRealLenteV2, type MedicaoRealLenteV2 } from "./medicao-lente-reaberta";
import { montarProjetoStl3 } from "./projeto-stl3";
import { conferirLente, construirLente, LEGENDA_MAPA_RECEITA, mapaEspessuraFrontal, separarDentes, stlBinario, validarReceita, type Dente, type Receita } from "./lente-real";

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const DENTES: readonly Dente[] = [11, 21];
const latin = (s: string) => s.replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/→/g, "->").replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "?");

export interface DepsRevisao { exec: Executor; armazenamento: ArmazenamentoOdonto; salvarCofre?: (clientId: number, nome: string, bytes: Buffer) => Promise<string> }
export interface SlotRevisao { estado: "presente" | "ausente"; exameId?: number; resultadoId?: number; sha256?: string; triangulos?: number; reaberto?: boolean; nota: string }
export interface ResultadoRevisao { revisao: number; repetido: boolean; revisaoId: number; arquivos: Record<string, number>; slots: Record<string, SlotRevisao | Record<string, SlotRevisao>>; cofreItemId: number | null }

const NOTA_LATERALIDADE = "Lateralidade 11/21 NAO confirmada: os numeros sao nominais (deduzidos da orientacao do arquivo STL) e nada foi renumerado.";

async function lerResultadoReaberto(deps: DepsRevisao, empresaId: number, resultadoId: number): Promise<{ sha256: string; triangulos: number; valido: boolean; motivo: string | null }> {
  const r = (await deps.exec(sql`SELECT storage_path, sha256 FROM odonto_resultados_3d WHERE id = ${resultadoId} AND empresa_id = ${empresaId}`)).rows[0];
  if (!r) throw new ErroOdonto(500, `GLB ${resultadoId} não encontrado após a gravação.`);
  const bytes = await deps.armazenamento.ler(String(r.storage_path));
  if (sha(bytes) !== String(r.sha256)) throw new ErroOdonto(500, `GLB ${resultadoId}: o arquivo reaberto não confere com o hash gravado.`);
  const g = lerGlb(bytes);
  return { sha256: String(r.sha256), triangulos: g.triangulos, valido: g.valido, motivo: g.motivo };
}

async function pdfAdendo(d: { numero: number; revisao: number; dataHora: string; clienteNome: string; clinica: string; mapa: Buffer; legenda: string; ia3: { parecer?: string }; mapaAntigoSha: string; mapaAntigoExame: number; slots: Array<[string, string]>; lentesIguais: Array<[number, string]>; extremosAuditados?: boolean }): Promise<Buffer> {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 42; let pg = pdf.addPage([W, H]), y = H - M;
  const quebrar = (t: string, tam: number, larg: number, fonte = f) => { const out: string[] = []; for (const par of latin(t).split("\n")) { let l = ""; for (const w of par.split(/\s+/)) { const c = l ? `${l} ${w}` : w; if (fonte.widthOfTextAtSize(c, tam) > larg && l) { out.push(l); l = w; } else l = c; } out.push(l); } return out; };
  const linha = (t: string, o: { bold?: boolean; size?: number; gap?: number } = {}) => { const size = o.size ?? 9.5, fonte = o.bold ? b : f; for (const l of quebrar(t, size, W - 2 * M, fonte)) { if (y < M + 14) { pg = pdf.addPage([W, H]); y = H - M; } pg.drawText(l, { x: M, y, size, font: fonte, color: rgb(0.1, 0.1, 0.1) }); y -= size + 3.5; } y -= o.gap ?? 0; };
  linha(`ADENDO - REVISAO ${d.revisao} DO ESTUDO ${d.numero} COM AS 3 IAs`, { bold: true, size: 14, gap: 2 });
  linha(`${d.dataHora} (horario de Brasilia) | ${d.clienteNome} | ${d.clinica}`, { bold: true, gap: 2 });
  linha("Esta revisao foi derivada SEM nova chamada de IA e SEM custo de provedor (US$ 0,0000). O estudo original, as 3 respostas pagas, os recibos, o PDF e o mapa antigo continuam gravados e intactos. Nada aqui libera fabricacao; a decisao final e do dentista.", { gap: 4 });
  linha("1. O que mudou", { bold: true, size: 11 });
  linha("O mapa de evidencia foi refeito por rasterizacao com profundidade interpolada por pixel e empates explicitos. A COR do mapa representa a espessura SOLICITADA na receita; NAO e medicao de espessura. Amarelo = empate/abster (o servidor nao decide). Cinza = arcada.", {});
  linha(`Legenda gravada: ${d.legenda}`, { size: 8.5, gap: 4 });
  linha("2. Auditoria (IA 3) anterior - vinculo", { bold: true, size: 11 });
  linha(`O parecer "${d.ia3.parecer ?? "?"}" da IA 3 foi dado sobre a evidencia da revisao 1 (mapa antigo, exame ${d.mapaAntigoExame}, SHA-256 ${d.mapaAntigoSha.slice(0, 12)}...). Ele NAO vale como auditoria desta revisao. ${d.extremosAuditados ? "Os pontos de extremo do STL3/GLB3 sao IDENTICOS aos que a IA 3 recebeu e auditou como texto neste estudo; a geometria do STL3/GLB3 em si nao foi mostrada a IA como imagem." : "O mapa, o STL3/GLB3 e os pontos de extremo desta revisao NAO foram auditados por nenhuma IA nesta revisao."}`, { gap: 4 });
  linha("3. Prova de que as lentes sao as mesmas", { bold: true, size: 11 });
  for (const [fdi, h] of d.lentesIguais) linha(`Dente ${fdi} (nominal): STL reconstruido do arquivo original e da receita gravada = STL gravado no estudo (SHA-256 ${h.slice(0, 16)}...).`);
  y -= 4; linha("4. Oito posicoes do manifesto (STL1..4 / GLB1..4)", { bold: true, size: 11 });
  for (const [k, v] of d.slots) linha(`${k}: ${v}`);
  y -= 4; linha(NOTA_LATERALIDADE, { gap: 2 });
  linha("Foto e modelo 3D continuam NAO alinhados; a margem gengival continua aproximada; a espessura por raio 3D ainda e candidato de teste, nao medicao anatomica.", {});
  pg = pdf.addPage([W, H]); y = H - M; linha("Mapa de visibilidade da revisao (cor = receita solicitada, nao medicao)", { bold: true, size: 11 });
  const im = await pdf.embedPng(d.mapa), esc = Math.min((W - 2 * M) / im.width, (y - M) / im.height); pg.drawImage(im, { x: M, y: y - im.height * esc, width: im.width * esc, height: im.height * esc });
  return Buffer.from(await pdf.save());
}

export async function derivarRevisaoEstudoReal(deps: DepsRevisao, p: { empresaId: number; estudoId: number; criadoPor: string }): Promise<ResultadoRevisao> {
  const { exec } = deps;
  const e = (await exec(sql`SELECT e.*, c.name AS cliente_nome, em.nome AS clinica FROM odonto_estudos_reais e JOIN clients c ON c.id = e.client_id LEFT JOIN empresas em ON em.id = e.empresa_id WHERE e.id = ${p.estudoId} AND e.empresa_id = ${p.empresaId}`)).rows[0];
  if (!e) throw new ErroOdonto(404, "Estudo não encontrado nesta clínica.");
  if (e.estado !== "consolidado") throw new ErroOdonto(409, "Só um estudo consolidado recebe revisão derivada.");
  const clientId = Number(e.client_id), arq = e.arquivos as Record<string, number>, ent = e.entradas as { stl: { exameId: number; sha256: string } };
  const ja = (await exec(sql`SELECT * FROM odonto_estudos_reais_revisoes WHERE estudo_id = ${p.estudoId} ORDER BY revisao DESC LIMIT 1`)).rows[0];
  if (ja) return { revisao: Number(ja.revisao), repetido: true, revisaoId: Number(ja.id), arquivos: ja.arquivos, slots: ja.slots, cofreItemId: ja.cofre_item_id === null ? null : Number(ja.cofre_item_id) };

  // 1) entrada original e receita gravada
  const stl1 = await lerArquivoExame(exec, deps.armazenamento, p.empresaId, ent.stl.exameId);
  if (sha(stl1.bytes) !== ent.stl.sha256) throw new ErroOdonto(409, "O STL original da ficha não confere com o hash registrado no estudo. Nada foi gravado.");
  const mal = lerStlBinario(stl1.bytes), regioes = separarDentes(mal);
  const receitas: Record<number, Receita> = {};
  for (const d of DENTES) { const v = validarReceita((e.medidas as { receitas: Record<string, unknown> }).receitas?.[String(d)]); if (!v.ok) throw new ErroOdonto(409, `Receita gravada do dente ${d} inválida: ${v.motivo}`); receitas[d] = v.receita; }
  // 2) lentes reconstruídas = lentes gravadas (prova por hash); se divergirem, a evidência nova não descreve a lente do estudo e nada é gravado
  const lentes = [], lentesIguais: Array<[number, string]> = [], stl4Exame: Record<number, number> = { 11: arq.lente11Stl!, 21: arq.lente21Stl! };
  for (const d of DENTES) {
    const l = construirLente(regioes[d], receitas[d]!, `estudo ${e.numero} dente ${d}`), c = conferirLente(l);
    const gravada = (await exec(sql`SELECT sha256 FROM odonto_exames WHERE id = ${stl4Exame[d]} AND empresa_id = ${p.empresaId} AND client_id = ${clientId}`)).rows[0];
    if (!gravada || String(gravada.sha256) !== c.stlSha256) throw new ErroOdonto(409, `A lente ${d} reconstruída difere da gravada no estudo (hash). A revisão foi recusada para não descrever outra peça.`);
    lentes.push(l); lentesIguais.push([d, c.stlSha256]);
  }
  const mapa = mapaEspessuraFrontal(mal, lentes, regioes);
  const antigo = (await exec(sql`SELECT sha256 FROM odonto_exames WHERE id = ${arq.mapaEspessura} AND empresa_id = ${p.empresaId}`)).rows[0];
  const agora = new Date(), data = brtISODate(agora), numero = Number(e.numero);
  const revisao = 2, sufixo = `estudo-${numero}-rev-${revisao}-${data}`, grupo = `estudo-real-${numero}-rev-${revisao}-${data}`;
  const salvar = async (nome: string, bytes: Buffer, categoria: string, papel: string, notas: string) => (await registrarExame(exec, deps.armazenamento, p.empresaId, { clientId, nomeArquivo: nome, bytes, categoria, nomeOrigem: "estudo-real-revisao", grupoImportacao: grupo, dataExame: data, papel, notas: `${notas} ${NOTA_LATERALDADE_CURTA} Registrado por: ${p.criadoPor}.`, criadoPor: null })).id;
  const arquivos: Record<string, number> = {};
  arquivos.mapaVisibilidade = await salvar(`mapa-visibilidade-receita-${sufixo}.png`, mapa.png, "report", "MAPA DE VISIBILIDADE (RECEITA) REV 2", mapa.legenda);

  // 3) oito posições (nada é gerado fora do que já existe; STL3/GLB3 ficam ausentes e declarados)
  const slots: ResultadoRevisao["slots"] = {};
  const glbDe = async (exameId: number, finalidade: "glb1" | "glb2" | "glb3" | "glb4", bytes: Buffer) => { const { id } = await registrarResultado3d(exec, deps.armazenamento, p.empresaId, exameId, "glb", bytes, { finalidade }); const l = await lerResultadoReaberto(deps, p.empresaId, id); return { id, ...l }; };
  // STL1/GLB1: arcada original (deduplicada: usa o exame original, não grava de novo)
  const triArcada: Array<[[number, number, number], [number, number, number], [number, number, number]]> = [];
  for (let i = 0; i < mal.n; i++) { const o = i * 9, q = mal.pos; triArcada.push([[q[o]!, q[o + 1]!, q[o + 2]!], [q[o + 3]!, q[o + 4]!, q[o + 5]!], [q[o + 6]!, q[o + 7]!, q[o + 8]!]]); }
  const g1 = await glbDe(ent.stl.exameId, "glb1", paraGlb(triArcada, "arcada-superior"));
  slots.stl1 = { estado: "presente", exameId: ent.stl.exameId, sha256: ent.stl.sha256, triangulos: mal.n, nota: "STL original da arcada superior (arquivo original da ficha, nao duplicado)." };
  slots.glb1 = { estado: "presente", exameId: ent.stl.exameId, resultadoId: g1.id, sha256: g1.sha256, triangulos: g1.triangulos, reaberto: g1.valido, nota: g1.valido ? "GLB da arcada gerado do STL1 e reaberto pelo leitor do servidor." : `GLB reaberto, mas invalido: ${g1.motivo}` };
  // STL2/GLB2: superfícies dos dois dentes segmentados (marcação humana)
  const tris2 = [...regioes[11].tris, ...regioes[21].tris];
  const stl2 = await salvar(`segmentacao-dentes-marcados-${sufixo}.stl`, stlBinario(tris2, "PAX segmentacao dentes marcados"), "scan", "SEGMENTACAO DOS DENTES MARCADOS (STL2)", "Triangulos dos dois incisivos centrais marcados a mao na vista labial (nao e segmentacao automatica).");
  arquivos.stl2Segmentacao = stl2;
  const g2 = await glbDe(stl2, "glb2", paraGlb(tris2, "dentes-marcados"));
  slots.stl2 = { estado: "presente", exameId: stl2, sha256: (await exec(sql`SELECT sha256 FROM odonto_exames WHERE id = ${stl2}`)).rows[0]!.sha256 as string, triangulos: tris2.length, nota: "Superficies dos dentes marcados (11 e 21 nominais)." };
  slots.glb2 = { estado: "presente", exameId: stl2, resultadoId: g2.id, sha256: g2.sha256, triangulos: g2.triangulos, reaberto: g2.valido, nota: "GLB da segmentacao, reaberto pelo leitor do servidor." };
  // STL3/GLB3: mapa de revisão do protético (superfície vestibular real + terços + extremos medidos por raio). Só escaneamento real; sem margem nem contato inventados.
  const medicoes: Partial<Record<Dente, MedicaoRealLenteV2 | null>> = {};
  for (const [i, d] of DENTES.entries()) { const t = triangulosDoStl(lentes[i]!.stl); medicoes[d] = t ? medirEspessuraRealLenteV2(lentes[i]!, t, regioes[d], { tMin: 1e-4, tMax: 10 }, "completo") : null; }
  const proj = montarProjetoStl3(regioes, medicoes);
  const stl3 = await salvar(`mapa-revisao-protetico-stl3-${sufixo}.stl`, proj.stl, "scan", "PROJETO STL3 - MAPA DE REVISAO DO PROTETICO", "Superficie vestibular real dos incisivos marcados (malha aberta), sem margem nem contatos inventados.");
  arquivos.stl3Projeto = stl3;
  const g3 = await glbDe(stl3, "glb3", proj.glb);
  arquivos.glb3Resultado = g3.id;
  slots.stl3 = { estado: "presente", exameId: stl3, sha256: (await exec(sql`SELECT sha256 FROM odonto_exames WHERE id = ${stl3}`)).rows[0]!.sha256 as string, triangulos: proj.resumo.triangulosPorDente["11"]! + proj.resumo.triangulosPorDente["21"]!, nota: proj.resumo.definicao };
  slots.glb3 = { estado: "presente", exameId: stl3, resultadoId: g3.id, sha256: g3.sha256, triangulos: g3.triangulos, reaberto: g3.valido, nota: `GLB3 em camadas coloridas (terco da coroa por dente) com ${proj.resumo.marcadores.length} marcadores de extremo; reaberto pelo leitor do servidor.` };
  const stl4: Record<string, SlotRevisao> = {}, glb4: Record<string, SlotRevisao> = {};
  for (const [i, d] of DENTES.entries()) {
    const sh = lentesIguais[i]![1], g4 = await glbDe(stl4Exame[d]!, "glb4", lentes[i]!.glb);
    stl4[String(d)] = { estado: "presente", exameId: stl4Exame[d], sha256: sh, nota: `Lente nominal ${d} (STL gravado no estudo original, nao duplicado).` };
    glb4[String(d)] = { estado: "presente", exameId: stl4Exame[d], resultadoId: g4.id, sha256: g4.sha256, triangulos: g4.triangulos, reaberto: g4.valido, nota: `GLB da lente nominal ${d}, reaberto pelo leitor do servidor.` };
    arquivos[`glb4Lente${d}Resultado`] = g4.id;
  }
  slots.stl4 = stl4; slots.glb4 = glb4;
  arquivos.glb1Resultado = g1.id; arquivos.glb2Resultado = g2.id;
  if (!g1.valido || !g2.valido || !g3.valido || Object.values(glb4).some((x) => x.reaberto === false)) throw new ErroOdonto(500, "Algum GLB não reabriu como válido. A revisão não foi registrada.");

  // 4) adendo em PDF + cofre
  const ia3 = (e.ia3 ?? {}) as { parecer?: string };
  const resumo: Array<[string, string]> = [["STL1", "presente (arquivo original da ficha)"], ["GLB1", `presente, reaberto, ${g1.triangulos} triangulos`], ["STL2", "presente (dentes marcados)"], ["GLB2", `presente, reaberto, ${g2.triangulos} triangulos`], ["STL3", "presente (mapa de revisao do protetico: superficie vestibular real)"], ["GLB3", `presente, reaberto, ${g3.triangulos} triangulos, ${proj.resumo.marcadores.length} marcadores`], ["STL4", "presente x2 (lente nominal 11 e 21)"], ["GLB4", "presente x2, reabertos"]];
  // jsonb do Postgres reordena as chaves: comparar por estrutura (chaves ordenadas), nunca pelo texto cru.
  const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(v);
  const medAud = (e.medidas as { medicaoRaioV2?: Record<string, { extremos?: unknown }> } | null)?.medicaoRaioV2;
  const extremosAuditadosPelaIa3 = !!medAud && DENTES.every((d) => !!medAud[String(d)]?.extremos && !!medicoes[d]?.extremos && canon(medAud[String(d)]!.extremos) === canon(medicoes[d]!.extremos));
  const pdf = await pdfAdendo({ extremosAuditados: extremosAuditadosPelaIa3, numero, revisao, dataHora: brtDateTime(agora), clienteNome: String(e.cliente_nome), clinica: String(e.clinica ?? ""), mapa: mapa.png, legenda: mapa.legenda, ia3, mapaAntigoSha: String(antigo?.sha256 ?? ""), mapaAntigoExame: arq.mapaEspessura!, slots: resumo, lentesIguais });
  arquivos.adendoPdf = await salvar(`adendo-revisao-${revisao}-${sufixo}.pdf`, pdf, "report", "ADENDO REVISAO 2", `Adendo da revisao ${revisao} do estudo ${numero} (${brtDisplayDate(agora)}), sem nova inferencia paga.`);
  let cofreItemId: number | null = null;
  if (deps.salvarCofre) {
    const caminho = await deps.salvarCofre(clientId, `adendo-revisao-${revisao}-${sufixo}.pdf`, pdf);
    cofreItemId = Number((await exec(sql`INSERT INTO paxcare_cofre_itens (client_id, tipo, titulo, data_ref, notas, arquivo, arquivo_tipo, arquivo_nome) VALUES (${clientId}, 'documento', ${`Estudo odontológico com 3 IAs nº ${numero} - adendo da revisão ${revisao} - ${brtDisplayDate(agora)}`}, ${data}::date, ${"Revisão derivada sem nova inferência paga. A auditoria da IA 3 continua vinculada à evidência da revisão 1. Estimativa de engenharia; a decisão final é do dentista."}, ${caminho}, 'application/pdf', ${`adendo-revisao-${revisao}-${sufixo}.pdf`}) RETURNING id`)).rows[0]!.id);
  }
  const evidencias = { stl3: { ...proj.resumo, ligacaoComIAs: { ia1: "vistas e lateralidade lidas nas fotos reais (lateralidade nao confirmada)", ia2: "receita por dente (espessura por terco) que gerou as lentes STL4/GLB4", ia3: ia3.parecer ? { parecer: ia3.parecer, achados: ((e.ia3 as { achados?: Array<{ fdi: number; severidade: string; descricao: string }> } | null)?.achados ?? []).filter((a) => a.severidade !== "info").map((a) => ({ fdi: a.fdi, severidade: a.severidade, descricao: a.descricao })) } : null } }, mapaNovo: { exameId: arquivos.mapaVisibilidade, sha256: sha(mapa.png), legenda: mapa.legenda, corRepresenta: "espessura SOLICITADA na receita (nao medicao)" }, lentesReconstruidasIguaisAsGravadas: Object.fromEntries(lentesIguais.map(([d, h]) => [String(d), { sha256: h, igual: true }])), cortesReaproveitados: { corte11: arq.corte11, corte21: arq.corte21 }, entradaStl1Sha256: ent.stl.sha256, lateralidade: NOTA_LATERALIDADE };
  const vinculo = { revisaoDaEvidenciaAuditada: 1, mapaAuditadoExameId: arq.mapaEspessura, mapaAuditadoSha256: antigo?.sha256 ?? null, parecerAnterior: ia3.parecer ?? null, estado: "vinculada_a_evidencia_anterior", valeComoAuditoriaDestaRevisao: false, mapaNovoIgualAoAuditado: String(antigo?.sha256 ?? "") === sha(mapa.png), extremosAuditadosPelaIa3, novaAuditoria: extremosAuditadosPelaIa3 ? "Os pontos de extremo (coordenadas e valores) desta revisao sao IDENTICOS aos que a IA 3 recebeu e auditou como texto neste estudo; a geometria do STL3/GLB3 em si nao foi mostrada a IA como imagem" : "STL3, GLB3 e pontos de extremo nao foram auditados por IA" };
  const ins = (await exec(sql`INSERT INTO odonto_estudos_reais_revisoes (estudo_id, empresa_id, client_id, revisao, data_ref, motivo, evidencias, slots, ia3_vinculo, arquivos, cofre_item_id, criado_por)
    VALUES (${p.estudoId}, ${p.empresaId}, ${clientId}, ${revisao}, ${data}::date, ${"Correcao da legenda e do raster do mapa (cor = espessura solicitada, nao medicao); GLBs persistidos e reabertos; oito posicoes conectadas. Sem nova inferencia paga."}, ${JSON.stringify(evidencias)}::jsonb, ${JSON.stringify(slots)}::jsonb, ${JSON.stringify(vinculo)}::jsonb, ${JSON.stringify(arquivos)}::jsonb, ${cofreItemId}, ${p.criadoPor}) RETURNING id`)).rows[0]!;
  return { revisao, repetido: false, revisaoId: Number(ins.id), arquivos, slots, cofreItemId };
}
const NOTA_LATERALDADE_CURTA = "Lateralidade 11/21 nao confirmada (numeros nominais).";
