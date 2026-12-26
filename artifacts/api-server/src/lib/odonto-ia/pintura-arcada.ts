// PAX PINTURA DA ARCADA — orquestrador: STL real -> vistas (id-buffer) -> IA de imagem pinta -> tecido por triângulo -> nova separação -> lente e espessura -> comparação com o corte manual.
// Aditivo: não altera estudos, lentes nem o corte manual; grava em odonto_pinturas_arcada + armazenamento privado. Sem aprovação clínica automática: o resultado é rascunho para revisão do dentista e do protético.
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { ErroOdonto, lerArquivoExame, type ArmazenamentoOdonto, type Executor } from "../odonto/odonto-servico";
import { lerStlBinario } from "../odonto/segmentacao-arcada";
import { triangulosDoStl } from "../odonto/espessura-stl";
import { lerArcadaReal, type DenteReal, type DenteNaoSeparado } from "./arcada-real";
import { lerFotosDentesGengiva } from "./fotos-reais";
import { construirLente, conferirLente, medirDente, separarDentes, validarReceita, type Dente, type Receita, type Regiao } from "./lente-real";
import { medirEspessuraRealLenteV2 } from "./medicao-lente-reaberta";
import { desligarCampanha, ligarCampanha } from "./estudo-real-e1";
import { renderizarVista, VISTAS_PINTURA } from "./pintura-render";
import { CORES_PINTURA, MODELO_IMAGEM, pintarVista, type CoresPintura, type ReciboPintura } from "./pintura-ia";
import { saturacaoDoTom, somarVotos, votosParaTecido } from "./pintura-classificar";
import { separarDentesPintados } from "./pintura-separacao";
import { arcadaDoNomeDoArquivo, resumirDenteMotor, separarArcadaMotor } from "./separador-motor-dresteves";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const j = (v: unknown) => JSON.stringify(v);
export interface PedidoPintura { empresaId: number; clientId: number; exameStlId: number; estudoReferenciaId: number; criadoPor: string; vistas?: string[]; /** testes isolados: não exige fotos reais */ semFotosReais?: boolean; /** testes: substitui a IA por função local */ pintor?: typeof pintarVista; semCampanha?: boolean }

export interface ComparacaoDente {
  fdi: Dente; triangulosManual: number; triangulosPintado: number; emComum: number; somenteManual: number; somentePintado: number; jaccard: number;
  manual: { larguraMm: number; alturaMm: number; zMargemMm: number } ; pintado: { larguraMm: number; alturaMm: number; zMargemMm: number };
  margemGengivalDeslocadaMm: number; fonte: { pintados: number; regraAntigaPorFaltaDeVoto: number; excluidosPorGengivaPintada: number };
  lenteManual: ResumoLente; lentePintada: ResumoLente;
}
export interface ResumoLente { fechada: boolean; triangulos: number; contornoArestas: number; global: { amostras: number; minMm: number | null; medianaMm: number | null; maxMm: number | null }; interior: { faces: number; amostras: number; minMm: number | null; medianaMm: number | null; maxMm: number | null } | null }

function resumirLente(l: ReturnType<typeof construirLente>, r: Regiao): ResumoLente {
  const c = conferirLente(l), t = triangulosDoStl(l.stl);
  let g: ResumoLente["global"] = { amostras: 0, minMm: null, medianaMm: null, maxMm: null }, int: ResumoLente["interior"] = null;
  if (t) {
    const m = medirEspessuraRealLenteV2(l, t, r, { tMin: 1e-4, tMax: 10 }, "completo");
    g = { amostras: m.global.amostras, minMm: m.global.minMm, medianaMm: m.global.medianaMm, maxMm: m.global.maxMm };
    if (m.interior) int = { faces: m.interior.faces, amostras: m.interior.global.amostras, minMm: m.interior.global.minMm, medianaMm: m.interior.global.medianaMm, maxMm: m.interior.global.maxMm };
  }
  return { fechada: c.fechada, triangulos: c.triangulos, contornoArestas: l.contornoArestas, global: g, interior: int };
}
/** Dente da separação automática: o que a pintura enxergou nos triângulos dele. Não há corte manual nem receita para estes dentes: a lente fica NÃO MONTADA, com o motivo escrito. */
export interface DenteAutomaticoResumo { id: string; fdiProvisorio: number | null; fdiConfirmado: false; triangulos: number; larguraMm: number | null; alturaCoroaMm: number | null; pintados: { gengiva: number; esmalte: number; cervical: number; semVoto: number }; lente: { montada: false; motivo: string } }
export function resumirDenteAutomatico(d: DenteReal, tecido: Uint8Array): DenteAutomaticoResumo {
  const c = { gengiva: 0, esmalte: 0, cervical: 0, semVoto: 0 };
  for (const i of d.indicesTriangulos ?? []) { const t = tecido[i]!; if (t === 1) c.gengiva++; else if (t === 2) c.esmalte++; else if (t === 3) c.cervical++; else c.semVoto++; }
  let larg: number | null = null, alt: number | null = null; try { const mm = medirDente(d.regiao); larg = mm.larguraMm; alt = mm.alturaCoroaVisivelMm; } catch { /* sem face labial: medida fica nula, declarada */ }
  return { id: d.id, fdiProvisorio: d.fdiProvisorio, fdiConfirmado: false, triangulos: d.triangulos, larguraMm: larg, alturaCoroaMm: alt, pintados: c, lente: { montada: false, motivo: "não existe receita de espessura gravada para este dente; a lente só nasce de receita do Dr. Caio" } };
}
const chaveTri = (t: Array<[number, number, number]>) => t.map((v) => v.map((x) => Math.round(x * 1000)).join(",")).sort().join("|");
export function comparar(m: ReturnType<typeof lerStlBinario>, manual: Record<Dente, Regiao>, pint: Record<Dente, Regiao>, fonte: Record<Dente, ComparacaoDente["fonte"]>, receitas: Record<Dente, Receita>, dentes: Dente[] = [11, 21]): ComparacaoDente[] {
  return dentes.map((d) => {
    const a = new Set(manual[d].tris.map(chaveTri)), b = new Set(pint[d].tris.map(chaveTri)); let comum = 0; for (const k of a) if (b.has(k)) comum++;
    const mm = medirDente(manual[d]), mp = medirDente(pint[d]);
    const lm = construirLente(manual[d], receitas[d], `manual ${d}`), lp = construirLente(pint[d], receitas[d], `pintada ${d}`);
    return {
      fdi: d, triangulosManual: a.size, triangulosPintado: b.size, emComum: comum, somenteManual: a.size - comum, somentePintado: b.size - comum, jaccard: Math.round((comum / (a.size + b.size - comum || 1)) * 1e4) / 1e4,
      manual: { larguraMm: mm.larguraMm, alturaMm: mm.alturaCoroaVisivelMm, zMargemMm: mm.zMargemMm }, pintado: { larguraMm: mp.larguraMm, alturaMm: mp.alturaCoroaVisivelMm, zMargemMm: mp.zMargemMm },
      margemGengivalDeslocadaMm: Math.round((mp.zMargemMm - mm.zMargemMm) * 100) / 100, fonte: fonte[d], lenteManual: resumirLente(lm, manual[d]), lentePintada: resumirLente(lp, pint[d]),
    };
  });
}

export async function executarPintura(exec: Executor, arm: ArmazenamentoOdonto, p: PedidoPintura): Promise<{ id: number; estado: string; custoUsd: number; motivo: string | null }> {
  const stl = await lerArquivoExame(exec, arm, p.empresaId, p.exameStlId), mal = lerStlBinario(stl.bytes);
  const ref = (await exec(sql`SELECT medidas FROM odonto_estudos_reais WHERE id = ${p.estudoReferenciaId} AND client_id = ${p.clientId}`)).rows[0] as { medidas?: { receitas?: Record<string, unknown> } } | undefined;
  // Dentes realmente presentes na arcada: lidos da separação do STL real (nunca uma lista fixa). 11 e 21 existem pelo corte manual e exigem receita gravada, como antes.
  const arcadaNome = arcadaDoNomeDoArquivo(stl.nome), arcadaDoStl = arcadaNome ?? "superior";
  // O separador PRÓPRIO antigo (lerArcadaReal) continua rodando só para (1) saber quais cortes manuais humanos (11 e 21) existem e (2) servir de COMPARAÇÃO explícita com o motor. Quem separa os dentes da pintura é o motor do DRESTEVES.
  const arc = lerArcadaReal(mal, arcadaDoStl), manuaisPresentes = arc.dentes.filter((d) => d.origem === "manual").map((d) => Number(d.id) as Dente);
  const receitas = {} as Record<Dente, Receita>; for (const d of manuaisPresentes) { const v = validarReceita(ref?.medidas?.receitas?.[String(d)]); if (!v.ok) throw new ErroOdonto(409, `Receita do dente ${d} ausente no estudo ${p.estudoReferenciaId}: ${v.motivo}`); receitas[d] = v.receita; }
  // Fotos reais do cliente (grupo Dentes e gengiva): a cor da pintura nasce delas. Sem nenhuma foto legível a pintura NÃO começa (nada é gasto).
  const fotos = await lerFotosDentesGengiva(exec, arm, p.empresaId, p.clientId);
  const cores: CoresPintura = fotos.paleta ? { gumColor: fotos.paleta.gumColor, gumName: "the patient's real gingival tone seen in the reference photographs", toothColor: fotos.paleta.toothColor, toothName: "the patient's real enamel tone seen in the reference photographs" } : CORES_PINTURA;
  const resumoFotos = { lidas: fotos.lidas, naoLidas: fotos.naoLidas, semVistaNaoUsadas: fotos.semVistaNaoUsadas, fotos: fotos.fotos, paleta: fotos.paleta, origemDasCores: fotos.paleta ? "fotos reais" : "padrão do código (nenhuma foto real lida)" };
  const id = Number((await exec(sql`INSERT INTO odonto_pinturas_arcada (empresa_id, client_id, exame_stl_id, stl_sha256, modelo, cores, criado_por) VALUES (${p.empresaId}, ${p.clientId}, ${p.exameStlId}, ${sha(stl.bytes)}, ${MODELO_IMAGEM}, ${j({ ...cores, fotosReaisLidas: fotos.lidas })}::jsonb, ${p.criadoPor}) RETURNING id`)).rows[0]!.id);
  const dir = `odonto/pinturas/${p.empresaId}/${id}`, vistasReg: unknown[] = [];
  const atualizar = async (campos: { estado?: string; motivo?: string | null; vistas?: unknown; marcas?: unknown; comparacao?: unknown; custo?: number; campanhaId?: number }) => { await exec(sql`UPDATE odonto_pinturas_arcada SET estado = COALESCE(${campos.estado ?? null}, estado), motivo = COALESCE(${campos.motivo ?? null}, motivo), vistas = COALESCE(${campos.vistas === undefined ? null : j(campos.vistas)}::jsonb, vistas), marcas = COALESCE(${campos.marcas === undefined ? null : j(campos.marcas)}::jsonb, marcas), comparacao = COALESCE(${campos.comparacao === undefined ? null : j(campos.comparacao)}::jsonb, comparacao), custo_usd = COALESCE(${campos.custo ?? null}, custo_usd), campanha_id = COALESCE(${campos.campanhaId ?? null}, campanha_id) WHERE id = ${id}`); };
  let campanhaId: number | null = null, custo = 0;
  try {
    // mapa por dente = motor do DRESTEVES (mesmo núcleo do Estúdio Matrix); a pintura decide o tecido. Falha do motor = pintura falhou (nunca cai em silêncio no separador antigo).
    const motor = separarArcadaMotor(mal, arcadaDoStl, arcadaNome ? [] : [`Arcada não identificada pelo nome do arquivo (${stl.nome}): tratada como superior, como antes.`]);
    const vistas = VISTAS_PINTURA.filter((v) => !p.vistas || p.vistas.includes(v.id));
    const votos = new Uint16Array(mal.n * 3), sat = saturacaoDoTom(cores.toothColor);
    if (!p.semFotosReais && fotos.lidas === 0) { await atualizar({ estado: "falhou", motivo: `Nenhuma foto real de dentes e gengiva pôde ser lida (${fotos.naoLidas} ilegível(is), ${fotos.semVistaNaoUsadas.length} sem vista confirmada). Nada foi enviado à IA.`, marcas: { fotosReais: resumoFotos } }); return { id, estado: "falhou", custoUsd: 0, motivo: "sem fotos reais legíveis" }; }
    if (!p.semCampanha) { campanhaId = await ligarCampanha(exec, p.empresaId); await atualizar({ campanhaId }); }
    const pintar = p.pintor ?? pintarVista; let incerta = false, falhou = 0;
    for (const v of vistas) {
      const rd = renderizarVista(mal, v, motor.dentePorTriangulo), reg: any = { vista: v.id, rotulo: v.rotulo, pixelsCobertos: rd.pixelsCobertos, fotoPath: `${dir}/${v.id}-foto.png`, mapaPath: `${dir}/${v.id}-mapa.png`, fotoSha256: sha(rd.fotoPng), mapaSha256: sha(rd.mapaPng) };
      await arm.gravar(reg.fotoPath, rd.fotoPng, "image/png"); await arm.gravar(reg.mapaPath, rd.mapaPng, "image/png");
      const resp = await pintar(exec, campanhaId ?? -1, v, rd.fotoPng, rd.mapaPng, { cores, referencias: fotos.referencias }); reg.recibo = resp.recibo; custo += resp.recibo.custoUsd;
      if (resp.png) { reg.pintadaPath = `${dir}/${v.id}-pintada.png`; await arm.gravar(reg.pintadaPath, resp.png, "image/png"); Object.assign(reg, { votos: somarVotos(votos, rd.ids, rd.largura, rd.altura, resp.png, sat) }); }
      else if (resp.recibo.estado === "incerta") incerta = true; else falhou++;
      vistasReg.push(reg); await atualizar({ vistas: vistasReg, custo });
      if (incerta) break; // resposta perdida: não reenviar nem seguir sem conferência humana
    }
    const usadas = vistasReg.filter((x: any) => x.pintadaPath).length;
    if (incerta) { await atualizar({ estado: "incerta", motivo: "Uma chamada ficou sem resposta confirmada: a reserva permanece e nada foi reenviado." }); return { id, estado: "incerta", custoUsd: custo, motivo: "chamada incerta" }; }
    if (usadas === 0) { await atualizar({ estado: "falhou", motivo: "Nenhuma vista foi pintada pela IA." }); return { id, estado: "falhou", custoUsd: custo, motivo: "nenhuma vista pintada" }; }
    const tec = votosParaTecido(votos, mal.n); await arm.gravar(`${dir}/tecido.bin`, Buffer.from(tec.tecido), "application/octet-stream");
    // Mapa de dentes do motor (1 byte por triângulo, ordem do arquivo): é a versão exata da separação que esta pintura usou; a lente de dente "M<fdi>" lê DAQUI, nunca recalcula.
    const mapaCaminho = `${dir}/dentes-motor.bin`, mapaBuf = Buffer.from(motor.dentePorTriangulo); await arm.gravar(mapaCaminho, mapaBuf, "application/octet-stream");
    const manual = separarDentes(mal), { regioes, fonte } = separarDentesPintados(mal, tec.tecido), comp = comparar(mal, manual, regioes, fonte, receitas, manuaisPresentes);
    const dentesMotor = motor.dentes.map((d) => resumirDenteMotor(d, tec.tecido)), automaticos = arc.dentes.filter((d) => d.origem === "automatica").map((d) => resumirDenteAutomatico(d, tec.tecido)), naoSeparados: DenteNaoSeparado[] = arc.naoSeparados;
    await atualizar({ estado: "concluida", motivo: failouTexto(falhou, vistasReg.length), marcas: { caminho: `${dir}/tecido.bin`, sha256: sha(Buffer.from(tec.tecido)), formato: "1 byte por triangulo do STL na ordem do arquivo: 0 sem voto ou sem maioria, 1 gengiva, 2 esmalte, 3 cervical", triangulos: mal.n, gengiva: tec.gengiva, esmalte: tec.esmalte, cervical: tec.cervical, semVoto: tec.semVoto, semMaioria: tec.semMaioria, vistasUsadas: usadas, faixaMaioria: 0.6, fotosReais: resumoFotos, mapaDentesCaminho: mapaCaminho, mapaDentesSha256: sha(mapaBuf), separacaoVersao: motor.motor.versao }, comparacao: { estudoReferenciaId: p.estudoReferenciaId, dentes: comp, separacao: { versao: motor.motor.versao, revisaoReferencia: motor.motor.revisaoReferencia, arcada: motor.arcada, formatoMapa: "1 byte por triangulo do STL na ordem do arquivo: 0 gengiva/sem identificacao, N = posicao em idPorIndice", idPorIndice: motor.idPorIndice, totalTriangulos: motor.totalTriangulos, descartados: motor.descartados, gengiva: motor.gengiva, semIdentificacao: motor.semIdentificacao, emDentes: motor.emDentes, ausentesFdi: motor.ausentesFdi, auditoria: motor.auditoria, avisos: motor.avisos, conferencias: motor.conferencias, segundos: motor.segundos }, dentesMotor, comparacaoSeparadores: { motorDentes: motor.dentes.length, separadorAntigoDentes: arc.dentes.length, separadorAntigoNaoSeparados: arc.naoSeparados.length, leitura: "o separador antigo (geo-cervical-v1, ids A<n>) ficou só como comparação; as pinturas anteriores a esta versão não têm o campo separacao e continuam lidas pelo separador antigo" }, dentesAutomaticos: automaticos, naoSeparados, avisosArcada: arc.avisos, lateralidade: "nao_confirmada: 11 e 21 sao nominais (corte em x da ficha); o FDI dos dentes automaticos e provisorio" }, custo });
    return { id, estado: "concluida", custoUsd: custo, motivo: null };
  } catch (e) { await atualizar({ estado: "falhou", motivo: String((e as Error)?.message ?? e).slice(0, 400), custo }); throw e; }
  finally { if (campanhaId !== null) await desligarCampanha(exec, campanhaId, `pintura ${id} encerrada`); }
}
const failouTexto = (f: number, n: number): string | null => (f ? `${f} de ${n} vistas não foram pintadas (sem cobrança nelas); o tecido usa só as vistas pintadas.` : null);
export type { ReciboPintura };
