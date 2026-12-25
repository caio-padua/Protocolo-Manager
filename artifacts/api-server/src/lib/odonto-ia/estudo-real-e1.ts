// ESTUDO REAL COM AS 3 IAs (24/12/2026). Dados REAIS do cliente (fotos + STL), supervisionado pelo dentista. Gravado por DATA na ficha.
//   IA 1 (visão)   lê as 4 fotos e a vista labial do STL; não mede, não desenha, não identifica pessoa.
//   IA 2 (projeto) propõe as 3 espessuras (cervical, meio, incisal) da lente de cada incisivo central; o motor materializa a casca de verdade.
//   IA 3 (auditoria) independente: recebe fotos, vista do STL, mapa de visibilidade (cor = espessura SOLICITADA na receita, NÃO medida) e cortes da lente REABERTA do STL gravado; nunca vê a justificativa da IA 2; nunca libera fabricação.
// Regras: reserva do pior custo no livro-caixa ANTES da rede; recibo por chamada; erro definitivo devolve a reserva; resultado incerto PARA (nunca reenvia no escuro);
// saída fora do contrato recebe UM pedido de correção (nova chamada paga, dentro do teto); falha de serviço real NUNCA vira dublê (dublê só por injeção explícita de teste).
// Alinhamento rígido foto-STL NÃO é feito aqui (fotos oblíquas, com dedos, sem régua): fica registrado como "não alinhado" e a comparação com as fotos é qualitativa.
import { sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { ErroOdonto, registrarExame, lerArquivoExame, type ArmazenamentoOdonto, type Executor } from "../odonto/odonto-servico";
import { lerStlBinario } from "../odonto/segmentacao-arcada";
import { classificarOrigem, ErroTransporte, integracaoPresente, transporteReal, type ImagemIA, type ServicoIA, type Transporte } from "./transportes";
import { piorCustoUsd } from "./orcamento-e1";
import { avaliarPropostas, referenciasParaIA } from "./justificativa-projeto";
import { medidasPersistidas } from "./justificativa-medidas";
import { avaliarRecibo, type ReciboAvaliado, type UsoBruto } from "./recibo-uso";
import { brtDateTime, brtDisplayDate, brtISODate } from "../brt";
import {
  conferirLente, construirLente, corteVertical, LIMITES_RECEITA, mapaEspessuraFrontal, medirDente, separarDentes, validarReceita,
  type ConferenciaLente, type Dente, type MedidasDente, type Receita,
} from "./lente-real";

export const CHAVE_CAMPANHA_REAL = "px-real-1924-20261224";
export type PapelReal = "visao" | "projeto" | "auditoria";
const DENTES: readonly Dente[] = [11, 21];
const sha = (t: string | Buffer) => createHash("sha256").update(t).digest("hex");
const curto = (h: string | null) => (h ? `${h.slice(0, 8)}...${h.slice(-4)}` : null);
const num = (n: number) => String(n).replace(".", ",");

// ---------------------------------------------------------------- contratos (formato exato) ----------------------------------------------------------------
export const ANGULOS = ["frontal", "lateral_direita_do_paciente", "lateral_esquerda_do_paciente", "obliqua", "indefinido"] as const;
export const SEVERIDADES = ["info", "atencao", "bloqueio"] as const;
export const PARECERES = ["sem_ressalva", "com_ressalva", "recomenda_nao_seguir"] as const;
const FDI_VALIDOS = new Set([...[1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((d) => q * 10 + d))]);

export const INSTRUCOES: Readonly<Record<PapelReal, string>> = {
  visao: "Você é a IA 1 (visão) de um estudo odontológico REAL, feito por dentista, com fotos reais de um paciente adulto. Você recebe 4 fotos intraorais (foto-1 a foto-4) e a imagem 'vista-stl' (vista labial do modelo 3D escaneado da arcada SUPERIOR, com o dente 11 em azul e o 21 em laranja; a lateralidade 11/21 foi deduzida da orientação do arquivo e NÃO está confirmada). Descreva SOMENTE o que aparece nos pixels. Não meça em milímetros, não identifique pessoas, não faça diagnóstico, não proponha tratamento. Se algo não é visível, diga que não é visível. Responda SOMENTE com um objeto JSON válido, sem markdown.",
  projeto: "Você é a IA 2 (projeto) de um estudo odontológico REAL supervisionado por dentista. Com as medidas do modelo 3D (STL) da arcada superior, a descrição da IA 1 e a vista labial do modelo, proponha a espessura de uma lente de contato dental fina sobre a face vestibular dos incisivos centrais 11 e 21, em três pontos da altura da coroa (cervical, meio, incisal), em milímetros. Seja conservador (preparo mínimo, lente fina), justifique com os números recebidos e declare ressalvas honestas. Você não escreve malha 3D, não libera fabricação e não faz diagnóstico. Responda SOMENTE com um objeto JSON válido, sem markdown.",
  auditoria: "Você é a IA 3 (auditoria), INDEPENDENTE de quem projetou. Compare as fotos reais, a vista labial do modelo 3D, o mapa de visibilidade da lente reconstruída (a COR representa a espessura SOLICITADA na receita; não é medição de espessura) e os cortes verticais com as medidas recebidas. Aponte achados com evidência textual concreta (o que você vê na imagem ou qual medida recebida). Se a imagem ou as medidas não bastam para concluir, ABSTENHA-SE naquele ponto e diga o que falta, em vez de supor. Você nunca libera fabricação, nunca faz diagnóstico, e a decisão final é do dentista. Responda SOMENTE com um objeto JSON válido, sem markdown.",
};

export const FORMATO: Readonly<Record<PapelReal, string>> = {
  visao: `FORMATO EXATO DA SAÍDA (objeto JSON único; campo fora desta lista é recusado):
{"versaoContrato": 1, "papel": "visao",
 "fotos": [{"id": "foto-1" | "foto-2" | "foto-3" | "foto-4" (exatamente as quatro, uma vez cada), "angulo": ${ANGULOS.map((a) => `"${a}"`).join(" | ")}, "qualidade": "boa" | "regular" | "ruim", "dentesVisiveis": [<inteiros FDI de 11 a 48 que você consegue ver>], "obstrucoes": ["<texto até 100 caracteres>", ... até 5], "observacao": "<texto de 1 a 300 caracteres>"}],
 "incisivosCentrais": {"11": {"fotosOndeAparece": ["foto-N", ...], "visivelParcial": true | false, "descricao": "<1 a 400 caracteres>"}, "21": {"fotosOndeAparece": [...], "visivelParcial": true | false, "descricao": "<1 a 400 caracteres>"}},
 "lateralidade": {"conclusao": "confirmada" | "nao_confirmada" | "contradiz", "justificativa": "<1 a 300 caracteres>"},
 "alinhamentoFotoModelo": {"possivel": "sim" | "parcial" | "nao", "justificativa": "<1 a 300 caracteres>"},
 "achadosRelevantes": ["<texto até 200 caracteres>", ... até 8],
 "naoVisto": [<inteiros FDI que você NÃO consegue ver nas fotos>]}
REGRAS: "dentesVisiveis" e "naoVisto" só com FDI reais (11 a 18, 21 a 28, 31 a 38, 41 a 48); nenhuma coordenada 3D, nenhum nome de pessoa; "contradiz" só se as fotos mostrarem que o 11 e o 21 do modelo estão trocados.`,
  projeto: `FORMATO EXATO DA SAÍDA (objeto JSON único; campo fora desta lista é recusado):
{"versaoContrato": 1, "papel": "projeto",
 "propostas": [{"fdi": 11, "confiancaDeclarada": <inteiro 0 a 100>, "receita": {"espessuraCervicalMm": <número>, "espessuraMeioMm": <número>, "espessuraIncisalMm": <número>}, "justificativa": <objeto abaixo>},
               {"fdi": 21, "confiancaDeclarada": <inteiro 0 a 100>, "receita": {...mesmos três campos...}, "justificativa": <objeto abaixo>}],
 "ressalvas": ["<texto até 200 caracteres>", ... até 6]}
REGRAS: exatamente UMA proposta para o 11 e UMA para o 21; cada espessura em mm entre ${num(LIMITES_RECEITA.min)} e ${num(LIMITES_RECEITA.max)}; cervical = na margem gengival, meio = no meio da altura da coroa, incisal = na borda; a espessura varia linearmente entre os três pontos; a justificativa é um OBJETO ESTRUTURADO: {"versao": 1, "criterios": [só entre "dentro_dos_limites", "espessura_uniforme", "aumenta_para_incisal", "diminui_para_incisal"], "citacoes": [{"ref": "<copie de REFERENCIAS>", "fdi": <dente>, "regiao": "cervical" | "meio" | "incisal" | null, "valorMm": <copie o valor>}], "comentario": "<opcional, até 500 caracteres; não vale como prova>"}. Cite as três regiões da receita do dente (ref "receita:<fdi>:<regiao>", com o valor que VOCÊ propôs) e ao menos uma medida do mesmo dente copiada de REFERENCIAS. O servidor confere cada número; texto livre não é prova.`,
  auditoria: `FORMATO EXATO DA SAÍDA (objeto JSON único; campo fora desta lista é recusado):
{"versaoContrato": 1, "papel": "auditoria", "parecer": ${PARECERES.map((p) => `"${p}"`).join(" | ")},
 "achados": [{"fdi": 11 | 21, "severidade": ${SEVERIDADES.map((s) => `"${s}"`).join(" | ")}, "descricao": "<1 a 400 caracteres>", "evidencia": ["<texto de 1 a 200 caracteres>", ... de 1 a 4]}],
 "recomendacaoAoDentista": "<1 a 400 caracteres>"}
REGRAS: "achados" pode ser lista vazia; todo achado traz ao menos uma evidência; achado "bloqueio" exige parecer "recomenda_nao_seguir"; parecer "sem_ressalva" só se todos os achados forem "info"; se faltar base para concluir algo, registre achado "info" cuja descrição começa com "Abstenção:"; nenhuma palavra de liberação ou aprovação de fabricação como campo.`,
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const txt = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
function soChaves(x: Obj, ok: readonly string[], onde: string, p: string[]) { for (const k of Object.keys(x)) if (!ok.includes(k)) p.push(`${onde}: campo "${k}" não existe no contrato`); }
const fdis = (v: unknown, onde: string, p: string[]) => { if (!Array.isArray(v) || v.length > 32 || !v.every((n) => typeof n === "number" && FDI_VALIDOS.has(n))) p.push(`${onde}: lista de FDI inválida`); };
const FOTOS = ["foto-1", "foto-2", "foto-3", "foto-4"];

export function validarSaida(papel: PapelReal, x: unknown): string[] {
  const p: string[] = [];
  if (!obj(x)) return ["a saída precisa ser um objeto"];
  if (x.versaoContrato !== 1) p.push("versaoContrato deve ser 1");
  if (x.papel !== papel) p.push(`papel deve ser "${papel}"`);
  if (papel === "visao") {
    soChaves(x, ["versaoContrato", "papel", "fotos", "incisivosCentrais", "lateralidade", "alinhamentoFotoModelo", "achadosRelevantes", "naoVisto"], "saida", p);
    const f = x.fotos;
    if (!Array.isArray(f) || f.length !== 4) p.push("fotos deve ter exatamente 4 itens");
    else {
      const ids = f.map((i) => (obj(i) ? i.id : null)); if (FOTOS.some((id) => ids.filter((j) => j === id).length !== 1)) p.push("fotos deve conter foto-1 a foto-4, uma vez cada");
      f.forEach((i, n) => {
        if (!obj(i)) { p.push(`fotos[${n}] inválida`); return; }
        soChaves(i, ["id", "angulo", "qualidade", "dentesVisiveis", "obstrucoes", "observacao"], `fotos[${n}]`, p);
        if (!ANGULOS.includes(i.angulo as never)) p.push(`fotos[${n}].angulo inválido`);
        if (!["boa", "regular", "ruim"].includes(String(i.qualidade))) p.push(`fotos[${n}].qualidade inválida`);
        fdis(i.dentesVisiveis, `fotos[${n}].dentesVisiveis`, p);
        if (!Array.isArray(i.obstrucoes) || i.obstrucoes.length > 5 || !i.obstrucoes.every((t) => txt(t, 100))) p.push(`fotos[${n}].obstrucoes inválida`);
        if (!txt(i.observacao, 300)) p.push(`fotos[${n}].observacao inválida`);
      });
    }
    const ic = x.incisivosCentrais;
    if (!obj(ic)) p.push("incisivosCentrais ausente");
    else { soChaves(ic, ["11", "21"], "incisivosCentrais", p); for (const d of ["11", "21"]) { const i = ic[d]; if (!obj(i)) { p.push(`incisivosCentrais.${d} ausente`); continue; } soChaves(i, ["fotosOndeAparece", "visivelParcial", "descricao"], `incisivosCentrais.${d}`, p); if (!Array.isArray(i.fotosOndeAparece) || !i.fotosOndeAparece.every((t) => FOTOS.includes(String(t)))) p.push(`incisivosCentrais.${d}.fotosOndeAparece inválida (só foto-1 a foto-4)`); if (typeof i.visivelParcial !== "boolean") p.push(`incisivosCentrais.${d}.visivelParcial deve ser booleano`); if (!txt(i.descricao, 400)) p.push(`incisivosCentrais.${d}.descricao inválida`); } }
    const lat = x.lateralidade; if (!obj(lat) || !["confirmada", "nao_confirmada", "contradiz"].includes(String(lat.conclusao)) || !txt(lat.justificativa, 300)) p.push("lateralidade inválida"); else soChaves(lat, ["conclusao", "justificativa"], "lateralidade", p);
    const al = x.alinhamentoFotoModelo; if (!obj(al) || !["sim", "parcial", "nao"].includes(String(al.possivel)) || !txt(al.justificativa, 300)) p.push("alinhamentoFotoModelo inválido"); else soChaves(al, ["possivel", "justificativa"], "alinhamentoFotoModelo", p);
    if (!Array.isArray(x.achadosRelevantes) || x.achadosRelevantes.length > 8 || !x.achadosRelevantes.every((t) => txt(t, 200))) p.push("achadosRelevantes inválido");
    fdis(x.naoVisto, "naoVisto", p);
  } else if (papel === "projeto") {
    soChaves(x, ["versaoContrato", "papel", "propostas", "ressalvas"], "saida", p);
    const pr = x.propostas;
    if (!Array.isArray(pr) || pr.length !== 2) p.push("propostas deve ter exatamente 2 itens (11 e 21)");
    else {
      for (const d of DENTES) if (pr.filter((i) => obj(i) && i.fdi === d).length !== 1) p.push(`deve haver exatamente uma proposta para o dente ${d}`);
      pr.forEach((i, n) => {
        if (!obj(i)) { p.push(`propostas[${n}] inválida`); return; }
        soChaves(i, ["fdi", "confiancaDeclarada", "receita", "justificativa"], `propostas[${n}]`, p);
        if (typeof i.confiancaDeclarada !== "number" || !Number.isInteger(i.confiancaDeclarada) || i.confiancaDeclarada < 0 || i.confiancaDeclarada > 100) p.push(`propostas[${n}].confiancaDeclarada inválida`);
        // forma mínima: objeto estruturado (contrato novo) ou texto (registro antigo). O conteúdo é conferido depois por avaliarPropostas, para não descartar a resposta paga.
        if (!obj(i.justificativa) && !txt(i.justificativa, 500)) p.push(`propostas[${n}].justificativa inválida`);
        if (obj(i.receita)) { soChaves(i.receita, ["espessuraCervicalMm", "espessuraMeioMm", "espessuraIncisalMm"], `propostas[${n}].receita`, p); const v = validarReceita(i.receita); if (!v.ok) p.push(`propostas[${n}].receita: ${v.motivo}`); } else p.push(`propostas[${n}].receita ausente`);
      });
    }
    if (!Array.isArray(x.ressalvas) || x.ressalvas.length > 6 || !x.ressalvas.every((t) => txt(t, 200))) p.push("ressalvas inválida");
  } else {
    soChaves(x, ["versaoContrato", "papel", "parecer", "achados", "recomendacaoAoDentista"], "saida", p);
    if (!PARECERES.includes(x.parecer as never)) p.push("parecer inválido");
    if (!txt(x.recomendacaoAoDentista, 400)) p.push("recomendacaoAoDentista inválida");
    const a = x.achados;
    if (!Array.isArray(a) || a.length > 12) p.push("achados inválido");
    else a.forEach((i, n) => {
      if (!obj(i)) { p.push(`achados[${n}] inválido`); return; }
      soChaves(i, ["fdi", "severidade", "descricao", "evidencia"], `achados[${n}]`, p);
      if (!DENTES.includes(i.fdi as Dente)) p.push(`achados[${n}].fdi deve ser 11 ou 21`);
      if (!SEVERIDADES.includes(i.severidade as never)) p.push(`achados[${n}].severidade inválida`);
      if (!txt(i.descricao, 400)) p.push(`achados[${n}].descricao inválida`);
      if (!Array.isArray(i.evidencia) || i.evidencia.length < 1 || i.evidencia.length > 4 || !i.evidencia.every((t) => txt(t, 200))) p.push(`achados[${n}].evidencia precisa de 1 a 4 textos (achado sem evidência é recusado)`);
    });
    if (Array.isArray(a) && obj(x)) {
      if (a.some((i) => obj(i) && i.severidade === "bloqueio") && x.parecer !== "recomenda_nao_seguir") p.push('achado "bloqueio" exige parecer "recomenda_nao_seguir"');
      if (x.parecer === "sem_ressalva" && a.some((i) => obj(i) && i.severidade !== "info")) p.push('parecer "sem_ressalva" só vale se todos os achados forem "info"');
    }
  }
  return p;
}
export function extrairJson(texto: string): unknown {
  let s = texto.trim(); const f = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (f) s = f[1]!.trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b <= a) throw new Error("resposta sem objeto JSON");
  return JSON.parse(s.slice(a, b + 1));
}

// ---------------------------------------------------------------- livro-caixa ----------------------------------------------------------------
async function ligarCampanha(exec: Executor, empresaId: number): Promise<number> {
  const r = await exec(sql`UPDATE odonto_ia_campanhas c SET ativo = true, bloqueio = NULL, encerrada_em = NULL, motivo_encerramento = NULL
    WHERE c.chave = ${CHAVE_CAMPANHA_REAL} AND c.empresa_id = ${empresaId} AND NOT c.ativo AND c.preco_verificado_em IS NOT NULL AND c.cota_desconhecida_autorizada_em IS NOT NULL AND c.pago_usd + c.reservado_usd <= c.teto_total_usd
      AND NOT EXISTS (SELECT 1 FROM odonto_ia_campanhas o WHERE o.ativo AND o.id <> c.id) AND NOT EXISTS (SELECT 1 FROM odonto_ia_chamadas x WHERE x.campanha_id = c.id AND x.estado IN ('reservada','enviada','incerta'))
    RETURNING c.id`);
  if (!r.rows[0]) throw new ErroOdonto(409, "A campanha do estudo real não pôde ser ligada (já está ligada, outra campanha está ativa, falta autorização ou há chamada incerta).");
  return Number(r.rows[0].id);
}
async function desligarCampanha(exec: Executor, id: number, motivo: string): Promise<void> {
  await exec(sql`UPDATE odonto_ia_campanhas SET ativo = false, encerrada_em = COALESCE(encerrada_em, now()), motivo_encerramento = ${motivo.slice(0, 300)} WHERE id = ${id}`);
}
async function reservar(exec: Executor, campanhaId: number, usd: number): Promise<boolean> {
  const r = await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = reservado_usd + ${usd}, chamadas_reservadas = chamadas_reservadas + 1
    WHERE id = ${campanhaId} AND ativo AND pago_usd + reservado_usd + ${usd} <= teto_total_usd AND chamadas_reservadas < cota_desconhecida_max_chamadas RETURNING id`);
  return !!r.rows[0];
}
async function liquidar(exec: Executor, campanhaId: number, reservado: number, pago: number): Promise<void> {
  await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = GREATEST(0, reservado_usd - ${reservado}), pago_usd = pago_usd + ${pago} WHERE id = ${campanhaId}`);
}
async function devolver(exec: Executor, campanhaId: number, reservado: number): Promise<void> {
  await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = GREATEST(0, reservado_usd - ${reservado}), chamadas_reservadas = GREATEST(0, chamadas_reservadas - 1) WHERE id = ${campanhaId}`);
}

// ---------------------------------------------------------------- chamada de uma IA ----------------------------------------------------------------
export interface ReciboChamada {
  papel: PapelReal; tentativa: number; servico: string; modeloPedido: string; modeloResolvido: string | null; estado: "concluida" | "invalida" | "falhou" | "incerta" | "bloqueada";
  recibo: string | null; tokensEntrada: number | null; tokensSaida: number | null; finalizacao?: string | null; tokensRaciocinio?: number | null; /** Uso bruto repassado pelo transporte e avaliação do recibo (só chamadas novas; legado = não avaliado). Não altera o custo já liquidado. */ uso?: UsoBruto | null; reciboAvaliacao?: ReciboAvaliado | null; latenciaMs: number | null; custoUsd: number; reservadoUsd: number; duble: boolean; promptSha256: string; saidaSha256: string | null; motivo: string | null;
}
export interface DepsEstudo { exec: Executor; armazenamento: ArmazenamentoOdonto; transporteDuble?: (s: ServicoIA) => Transporte; salvarCofre?: (clientId: number, nome: string, bytes: Buffer) => Promise<string> }
interface Cfg { servico: ServicoIA; modelo: string; precoIn: number | null; precoOut: number | null; maxTokens: number; timeoutMs: number }
async function lerCfg(exec: Executor, papel: PapelReal): Promise<Cfg | null> {
  const r = (await exec(sql`SELECT servico, modelo, preco_entrada_usd_por_mtok::float8 AS pi, preco_saida_usd_por_mtok::float8 AS po, max_tokens_saida, timeout_ms FROM odonto_ia_config WHERE papel = ${papel} AND ativo`)).rows[0];
  return r ? { servico: r.servico, modelo: String(r.modelo), precoIn: r.pi === null ? null : Number(r.pi), precoOut: r.po === null ? null : Number(r.po), maxTokens: Number(r.max_tokens_saida), timeoutMs: Math.max(Number(r.timeout_ms), 240_000) } : null;
}
export class ParadaEstudo extends Error { constructor(public readonly estado: "falhou" | "incerto", message: string, public readonly recibos: ReciboChamada[]) { super(message); } }

function avaliarUso(cfg: Cfg, r: { reciboId: string | null; tokensEntrada: number | null; tokensSaida: number | null; tokensRaciocinio?: number | null; tokensTotal?: number | null; tokensFerramenta?: number | null; tokensCachePrecoProprio?: number | null }): { uso: UsoBruto; reciboAvaliacao: ReciboAvaliado } {
  const uso: UsoBruto = { reciboId: r.reciboId, tokensEntrada: r.tokensEntrada, tokensSaida: r.tokensSaida, tokensRaciocinio: r.tokensRaciocinio ?? null, tokensTotal: r.tokensTotal ?? null, tokensFerramenta: r.tokensFerramenta, tokensCachePrecoProprio: r.tokensCachePrecoProprio };
  if (cfg.servico !== "gemini" && cfg.servico !== "anthropic" && cfg.servico !== "openai") return { uso, reciboAvaliacao: { estado: "incompleto", faltas: [`serviço ${cfg.servico} sem regra de recibo`], custoUsd: null, custoMinimoUsd: 0 } };
  return { uso, reciboAvaliacao: avaliarRecibo(cfg.servico, uso, { entradaUsdMtok: cfg.precoIn ?? NaN, saidaUsdMtok: cfg.precoOut ?? NaN }) };
}
async function chamarPapel(deps: DepsEstudo, campanhaId: number | null, empresaId: number, papel: PapelReal, usuario: string, imagens: Array<{ id: string; mime: string; bytes: Buffer }>, recibos: ReciboChamada[]): Promise<Obj> {
  const cfg = await lerCfg(deps.exec, papel);
  if (!cfg) throw new ParadaEstudo("falhou", `Nenhum serviço de IA configurado para o papel ${papel}. Nada foi enviado.`, recibos);
  const duble = !!deps.transporteDuble;
  if (!duble) {
    if (!integracaoPresente(cfg.servico)) throw new ParadaEstudo("falhou", `Integração ${cfg.servico} ausente neste ambiente (papel ${papel}). Nada foi enviado e nenhum dublê foi usado.`, recibos);
    const o = classificarOrigem(cfg.servico); if (o.tipo !== "oficial") throw new ParadaEstudo("falhou", `Destino de ${cfg.servico} não é origem oficial autorizada (${o.destino ?? "desconhecido"}). Nada foi enviado.`, recibos);
  }
  const transporte = deps.transporteDuble ? deps.transporteDuble(cfg.servico) : transporteReal(cfg.servico);
  const sistema = INSTRUCOES[papel];
  let erros: string[] = [], textoAnterior: string | null = null;
  const maxTokens = cfg.servico === "gemini" ? Math.max(cfg.maxTokens, 24_000) : cfg.maxTokens; // Gemini conta raciocínio dentro do teto: com 8192 a resposta saiu vazia (ensaio real de 24/12/2026)
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const corpo = tentativa === 1 ? usuario : `${usuario}\n\nSUA RESPOSTA ANTERIOR FOI RECUSADA PELO SERVIDOR PELOS MOTIVOS ABAIXO. Responda de novo, só com o objeto JSON corrigido, no formato exato.\nMOTIVOS:\n${erros.map((e) => `- ${e}`).join("\n")}\nRESPOSTA ANTERIOR:\n${(textoAnterior ?? "").slice(0, 3000)}`;
    const pc = piorCustoUsd({ servico: cfg.servico, bytesTexto: Buffer.byteLength(sistema + corpo, "utf8"), imagens: imagens.length, maxTokensSaida: maxTokens, precoEntradaUsdMtok: cfg.precoIn, precoSaidaUsdMtok: cfg.precoOut });
    if (!pc.ok) throw new ParadaEstudo("falhou", `Sem pior custo estimável para ${papel}: ${pc.motivo}`, recibos);
    const base: ReciboChamada = { papel, tentativa, servico: cfg.servico, modeloPedido: cfg.modelo, modeloResolvido: null, estado: "bloqueada", recibo: null, tokensEntrada: null, tokensSaida: null, latenciaMs: null, custoUsd: 0, reservadoUsd: duble ? 0 : pc.usd, duble, promptSha256: sha(sistema + corpo), saidaSha256: null, motivo: null };
    if (!duble && campanhaId !== null && !(await reservar(deps.exec, campanhaId, pc.usd))) { recibos.push({ ...base, motivo: "teto da campanha, cota de chamadas ou campanha desligada: nada foi enviado" }); throw new ParadaEstudo("falhou", `Livro-caixa recusou a reserva de US$ ${pc.usd.toFixed(4)} para ${papel} (teto, número de chamadas ou campanha desligada). Nada foi enviado.`, recibos); }
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), cfg.timeoutMs), t0 = Date.now();
    let resp;
    try {
      resp = await transporte({ empresaId, modelo: cfg.modelo, sistema, usuario: corpo, imagens: imagens.map<ImagemIA>((i) => ({ mime: i.mime, base64: i.bytes.toString("base64") })), maxTokens, sinal: ac.signal });
    } catch (e) {
      clearTimeout(timer); const lat = Date.now() - t0, definitivo = e instanceof ErroTransporte && e.definitivo;
      if (definitivo) { if (!duble && campanhaId !== null) await devolver(deps.exec, campanhaId, pc.usd); recibos.push({ ...base, estado: "falhou", latenciaMs: lat, reservadoUsd: 0, motivo: `serviço recusou (nada cobrado): ${(e as Error).message}`.slice(0, 300) }); throw new ParadaEstudo("falhou", `${papel}: o serviço recusou o pedido (${(e as Error).message.slice(0, 160)}). Reserva devolvida.`, recibos); }
      recibos.push({ ...base, estado: "incerta", latenciaMs: lat, motivo: `envio sem resposta confirmada: ${String((e as Error).message ?? e).slice(0, 200)}; a reserva PERMANECE e nada será reenviado` });
      throw new ParadaEstudo("incerto", `${papel}: o envio pode ter saído, mas a resposta não chegou. A reserva permanece no livro-caixa e nada foi reenviado.`, recibos);
    }
    clearTimeout(timer); const lat = Date.now() - t0;
    const saidaTotal = resp.tokensSaida === null && (resp.tokensRaciocinio ?? null) === null ? null : (resp.tokensSaida ?? 0) + (resp.tokensRaciocinio ?? 0);
    const custo = resp.tokensEntrada !== null && saidaTotal !== null && cfg.precoIn !== null && cfg.precoOut !== null ? (resp.tokensEntrada * cfg.precoIn + saidaTotal * cfg.precoOut) / 1e6 : pc.usd; // sem uso informado: cobra o pior caso (conservador)
    if (!duble && campanhaId !== null) await liquidar(deps.exec, campanhaId, pc.usd, custo);
    const rec: ReciboChamada = { ...base, modeloResolvido: resp.modeloResolvido, recibo: resp.reciboId, tokensEntrada: resp.tokensEntrada, tokensSaida: resp.tokensSaida, finalizacao: resp.finalizacao ?? null, tokensRaciocinio: resp.tokensRaciocinio ?? null, ...avaliarUso(cfg, resp), latenciaMs: lat, custoUsd: duble ? 0 : custo, reservadoUsd: 0, saidaSha256: sha(resp.texto), estado: "concluida" };
    if (resp.texto.trim() === "") { // resposta vazia: reenviar daria o mesmo resultado e cobraria de novo
      recibos.push({ ...rec, estado: "invalida", motivo: `resposta vazia do serviço (término: ${resp.finalizacao ?? "não informado"}; raciocínio: ${resp.tokensRaciocinio ?? "?"} tokens)` });
      throw new ParadaEstudo("falhou", `${papel}: o serviço devolveu resposta vazia (término: ${resp.finalizacao ?? "não informado"}; tokens de raciocínio: ${resp.tokensRaciocinio ?? "?"}). Nada foi reenviado e nada foi inventado.`, recibos);
    }
    let json: unknown, problemas: string[];
    try { json = extrairJson(resp.texto); problemas = validarSaida(papel, json); } catch (e) { json = null; problemas = [String((e as Error).message)]; }
    if (problemas.length === 0) { recibos.push(rec); return json as Obj; }
    recibos.push({ ...rec, estado: "invalida", motivo: problemas.slice(0, 6).join("; ").slice(0, 400) });
    erros = problemas.slice(0, 8); textoAnterior = resp.texto;
  }
  throw new ParadaEstudo("falhou", `${papel}: a saída ficou fora do contrato mesmo após o pedido de correção (${erros.slice(0, 3).join("; ")}). Nenhum resultado foi inventado.`, recibos);
}

// ---------------------------------------------------------------- montagem das entradas ----------------------------------------------------------------
export interface PedidoEstudo { empresaId: number; clientId: number; fotosExameIds: number[]; vistaStlExameId: number; stlExameId: number; criadoPor: string; stlSuperiorBytes?: Buffer }
export interface ResultadoEstudo { estudoId: number; numero: number; estado: "consolidado" | "falhou" | "incerto"; motivo: string | null; custoUsd: number; parecer: string | null; arquivos: Record<string, number>; recibos: ReciboChamada[] }

const NOTA_ALINHAMENTO = "NÃO alinhado: as fotos são oblíquas, com dedos no lábio e sem régua nem vista frontal; não existe pose rígida confirmada entre foto e modelo 3D. A comparação das fotos com o modelo é QUALITATIVA. A lateralidade 11/21 foi deduzida da orientação do arquivo STL (supõe arquivo não espelhado).";
const mimeDe = (b: Buffer) => (b[0] === 0x89 && b[1] === 0x50 ? "image/png" : b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : "application/octet-stream");

function usuarioVisao(): string { return `ENTRADA: imagens na ordem foto-1, foto-2, foto-3, foto-4, vista-stl (5 imagens). Nenhuma medida em milímetros é pedida a você.\nAVISO DO SERVIDOR: ${NOTA_ALINHAMENTO}\n\n${FORMATO.visao}`; }
function usuarioProjeto(med: MedidasDente[], ia1: Obj): string {
  const mp = medidasPersistidas(med);
  const resumo = { incisivosCentrais: ia1.incisivosCentrais, lateralidade: ia1.lateralidade, alinhamentoFotoModelo: ia1.alinhamentoFotoModelo, achadosRelevantes: ia1.achadosRelevantes };
  return `MEDIDAS DO MODELO 3D (STL real da arcada superior; medição do servidor sobre a face vestibular marcada por humano; margem gengival aproximada):\n${JSON.stringify(med.map((m) => ({ fdi: m.fdi, larguraMm: m.larguraMm, alturaCoroaVisivelMm: m.alturaCoroaVisivelMm, profundidadeLabialMm: m.profundidadeLabialMm, areaLabialMm2: m.areaLabialMm2, razaoLarguraAltura: m.razaoLarguraAltura })))}\n\nDESCRIÇÃO DA IA 1 (visão, sobre as fotos reais):\n${JSON.stringify(resumo)}\n\nREFERENCIAS PARA CITAR NA JUSTIFICATIVA (copie ref, fdi, regiao e valorMm):\n${JSON.stringify({ "11": referenciasParaIA(11, mp), "21": referenciasParaIA(21, mp) })}\n\nIMAGEM ANEXADA: vista-stl (vista labial; 11 azul, 21 laranja).\nAVISO DO SERVIDOR: ${NOTA_ALINHAMENTO}\n\n${FORMATO.projeto}`;
}
function usuarioAuditoria(med: MedidasDente[], conf: Record<number, ConferenciaLente>, rec: Record<number, Receita>, legendas: string[]): string {
  return `IMAGENS NESTA ORDEM: 1 foto-1, 2 foto-2, 3 foto-3, 4 foto-4, 5 vista-stl, 6 mapa-visibilidade-receita (cor = espessura solicitada, nao medida), 7 corte-11, 8 corte-21.\nLEGENDAS:\n${legendas.map((l) => `- ${l}`).join("\n")}\n\nMEDIDAS DO MODELO 3D (servidor):\n${JSON.stringify(med.map((m) => ({ fdi: m.fdi, larguraMm: m.larguraMm, alturaCoroaVisivelMm: m.alturaCoroaVisivelMm, areaLabialMm2: m.areaLabialMm2, razaoLarguraAltura: m.razaoLarguraAltura })))}\n\nRECEITA PROPOSTA (apenas números; a justificativa não é fornecida a você):\n${JSON.stringify(Object.entries(rec).map(([fdi, r]) => ({ fdi: Number(fdi), ...r })))}\n\nLENTE RECONSTRUÍDA E REABERTA PELO SERVIDOR (medida sobre o STL gravado, não sobre o texto da receita):\n${JSON.stringify(Object.entries(conf).map(([fdi, c]) => ({ fdi: Number(fdi), malhaFechada: c.fechada, volumeMm3: c.volumeMm3, areaExternaMm2: c.areaExternaMm2, espessuraMediaPorVolumeMm: c.espessuraMediaProjetadaMm, coerenteComReceita: c.coerenteComReceita })))}\n\nAVISO DO SERVIDOR: ${NOTA_ALINHAMENTO}\n\n${FORMATO.auditoria}`;
}

// ---------------------------------------------------------------- relatório PDF ----------------------------------------------------------------
const latin = (s: string) => s.replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/→/g, "->").replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "?");
function quebrar(f: PDFFont, t: string, tam: number, larg: number): string[] {
  const out: string[] = [];
  for (const par of latin(t).split("\n")) { let l = ""; for (const w of par.split(/\s+/)) { const c = l ? `${l} ${w}` : w; if (f.widthOfTextAtSize(c, tam) > larg && l) { out.push(l); l = w; } else l = c; } out.push(l); }
  return out;
}
export interface DadosRelatorio { numero: number; dataHora: string; clienteNome: string; clinica: string; medidas: MedidasDente[]; conferencias: Record<number, ConferenciaLente>; ia1: Obj; ia2: Obj; ia3: Obj; recibos: ReciboChamada[]; custoUsd: number; entradas: Array<{ nome: string; sha256: string }>; imagens: Buffer[]; legendas: string[] }
export async function montarRelatorioPdf(d: DadosRelatorio): Promise<Buffer> {
  const pdf = await PDFDocument.create(), f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 42; let pg = pdf.addPage([W, H]), y = H - M;
  const linha = (t: string, o: { bold?: boolean; size?: number; cor?: [number, number, number]; gap?: number } = {}) => { const size = o.size ?? 9.5, fonte = o.bold ? b : f; for (const l of quebrar(fonte, t, size, W - 2 * M)) { if (y < M + 14) { pg = pdf.addPage([W, H]); y = H - M; } pg.drawText(l, { x: M, y, size, font: fonte, color: rgb(...(o.cor ?? [0.1, 0.1, 0.1])) }); y -= size + 3.5; } y -= o.gap ?? 0; };
  const sec = (t: string) => { y -= 6; linha(t.toUpperCase(), { bold: true, size: 11, cor: [0.05, 0.2, 0.45], gap: 2 }); };
  linha("ESTUDO ODONTOLOGICO COM AS 3 IAs - ARCADA REAL", { bold: true, size: 15, cor: [0.05, 0.2, 0.45], gap: 2 });
  linha(`Estudo n. ${d.numero} | ${d.dataHora} (horario de Brasilia) | ${d.clienteNome} | ${d.clinica}`, { bold: true });
  linha("Estimativa de engenharia para apoio ao dentista. NAO e diagnostico e NAO libera fabricacao. A decisao final e sempre humana. Nenhuma IA liberou nada.", { gap: 2 });
  sec("1. Entradas reais (arquivos da ficha)"); for (const e of d.entradas) linha(`${e.nome}  (SHA-256 ${curto(e.sha256)})`);
  sec("2. Medidas do modelo 3D (STL real, superior)"); for (const m of d.medidas) linha(`Dente ${m.fdi}: largura ${num(m.larguraMm)} mm; altura da coroa visivel ${num(m.alturaCoroaVisivelMm)} mm (margem gengival aproximada); area vestibular ${num(m.areaLabialMm2)} mm2; razao largura/altura ${num(m.razaoLarguraAltura)}.`);
  sec("3. IA 1 - Visao (fotos reais)"); const i1 = d.ia1 as { fotos: Array<{ id: string; angulo: string; qualidade: string; observacao: string }>; incisivosCentrais: Record<string, { descricao: string }>; lateralidade: { conclusao: string; justificativa: string }; alinhamentoFotoModelo: { possivel: string; justificativa: string }; achadosRelevantes: string[] };
  for (const x of i1.fotos) linha(`${x.id} (${x.angulo}, qualidade ${x.qualidade}): ${x.observacao}`);
  linha(`Dente 11: ${i1.incisivosCentrais["11"]!.descricao}`); linha(`Dente 21: ${i1.incisivosCentrais["21"]!.descricao}`);
  linha(`Lateralidade: ${i1.lateralidade.conclusao} - ${i1.lateralidade.justificativa}`); linha(`Alinhamento foto x modelo: ${i1.alinhamentoFotoModelo.possivel} - ${i1.alinhamentoFotoModelo.justificativa}`);
  for (const a of i1.achadosRelevantes) linha(`- ${a}`);
  sec("4. IA 2 - Projeto (receita da lente)"); const i2 = d.ia2 as { propostas: Array<{ fdi: number; confiancaDeclarada: number; receita: Receita; justificativa: string }>; ressalvas: string[] };
  for (const p of i2.propostas) { linha(`Dente ${p.fdi}: cervical ${num(p.receita.espessuraCervicalMm)} mm; meio ${num(p.receita.espessuraMeioMm)} mm; incisal ${num(p.receita.espessuraIncisalMm)} mm (confianca declarada ${p.confiancaDeclarada}%).`, { bold: true }); linha(p.justificativa); }
  for (const r of i2.ressalvas) linha(`Ressalva: ${r}`);
  sec("5. Lente reconstruida e reaberta pelo servidor"); for (const [fdi, c] of Object.entries(d.conferencias)) linha(`Dente ${fdi}: malha ${c.fechada ? "FECHADA" : "NAO fechada"}; volume ${num(c.volumeMm3)} mm3; area externa ${num(c.areaExternaMm2)} mm2; volume/area = ${num(c.espessuraMediaProjetadaMm)} mm; coerente com a receita: ${c.coerenteComReceita ? "sim" : "NAO"}. ${c.detalhe}`);
  sec("6. IA 3 - Auditoria independente"); const i3 = d.ia3 as { parecer: string; achados: Array<{ fdi: number; severidade: string; descricao: string; evidencia: string[] }>; recomendacaoAoDentista: string };
  linha(`Parecer: ${i3.parecer}`, { bold: true }); for (const a of i3.achados) { linha(`Dente ${a.fdi} [${a.severidade}] ${a.descricao}`); for (const e of a.evidencia) linha(`   evidencia: ${e}`); } linha(`Recomendacao ao dentista: ${i3.recomendacaoAoDentista}`);
  sec("7. Limites declarados"); linha(NOTA_ALINHAMENTO); linha("A margem gengival e aproximada por curva; os cortes entre 11 e 21 foram lidos na vista labial por marcacao humana, nao por segmentacao automatica.");
  sec("8. Recibos e custo (livro-caixa)"); for (const r of d.recibos) linha(`${r.papel} tentativa ${r.tentativa}: ${r.servico}/${r.modeloResolvido ?? r.modeloPedido}; ${r.estado}; entrada ${r.tokensEntrada ?? "?"} / saida ${r.tokensSaida ?? "?"} tokens; ${r.latenciaMs ?? "?"} ms; US$ ${r.custoUsd.toFixed(4)}; recibo ${curto(r.recibo)}`);
  linha(`Custo total deste estudo: US$ ${d.custoUsd.toFixed(4)}`, { bold: true });
  for (let i = 0; i < d.imagens.length; i++) {
    pg = pdf.addPage([W, H]); y = H - M; linha(`Evidencia ${i + 1}`, { bold: true, size: 11 }); linha(d.legendas[i] ?? "", { size: 8.5 });
    const im = await pdf.embedPng(d.imagens[i]!), esc = Math.min((W - 2 * M) / im.width, (y - M) / im.height); pg.drawImage(im, { x: M, y: y - im.height * esc, width: im.width * esc, height: im.height * esc });
  }
  return Buffer.from(await pdf.save());
}

// ---------------------------------------------------------------- orquestração ----------------------------------------------------------------
async function atualizar(exec: Executor, id: number, campos: { estado?: string; motivo?: string | null; medidas?: unknown; alinhamento?: unknown; ia1?: unknown; ia2?: unknown; ia3?: unknown; chamadas?: unknown; custo?: number; parecer?: string | null; arquivos?: unknown; cofreItemId?: number | null }): Promise<void> {
  const j = (v: unknown) => JSON.stringify(v);
  await exec(sql`UPDATE odonto_estudos_reais SET
    estado = COALESCE(${campos.estado ?? null}, estado), motivo = CASE WHEN ${campos.motivo === undefined} THEN motivo ELSE ${campos.motivo ?? null} END,
    medidas = COALESCE(${campos.medidas === undefined ? null : j(campos.medidas)}::jsonb, medidas), alinhamento = COALESCE(${campos.alinhamento === undefined ? null : j(campos.alinhamento)}::jsonb, alinhamento),
    ia1 = COALESCE(${campos.ia1 === undefined ? null : j(campos.ia1)}::jsonb, ia1), ia2 = COALESCE(${campos.ia2 === undefined ? null : j(campos.ia2)}::jsonb, ia2), ia3 = COALESCE(${campos.ia3 === undefined ? null : j(campos.ia3)}::jsonb, ia3),
    chamadas = COALESCE(${campos.chamadas === undefined ? null : j(campos.chamadas)}::jsonb, chamadas), custo_usd = COALESCE(${campos.custo ?? null}, custo_usd), parecer = COALESCE(${campos.parecer ?? null}, parecer),
    arquivos = COALESCE(${campos.arquivos === undefined ? null : j(campos.arquivos)}::jsonb, arquivos), cofre_item_id = COALESCE(${campos.cofreItemId ?? null}, cofre_item_id)
    WHERE id = ${id}`);
}
const somaCusto = (r: ReciboChamada[]) => r.reduce((s, x) => s + x.custoUsd, 0);

export async function executarEstudoReal(deps: DepsEstudo, p: PedidoEstudo): Promise<ResultadoEstudo> {
  const { exec } = deps;
  const cli = (await exec(sql`SELECT id, name FROM clients WHERE id = ${p.clientId} AND empresa_id = ${p.empresaId}`)).rows[0];
  if (!cli) throw new ErroOdonto(404, "Cliente não encontrado nesta clínica.");
  const emp = (await exec(sql`SELECT nome FROM empresas WHERE id = ${p.empresaId}`)).rows[0];
  // entradas REAIS lidas da ficha (nada é gerado)
  const ler = async (id: number) => { const ex = (await exec(sql`SELECT id, nome_arquivo, sha256 FROM odonto_exames WHERE id = ${id} AND empresa_id = ${p.empresaId} AND client_id = ${p.clientId}`)).rows[0]; if (!ex) throw new ErroOdonto(404, `Arquivo ${id} não pertence a esta ficha.`); const a = await lerArquivoExame(exec, deps.armazenamento, p.empresaId, id); return { id, nome: String(ex.nome_arquivo), sha256: String(ex.sha256), bytes: a.bytes }; };
  const fotos = await Promise.all(p.fotosExameIds.map(ler)), vista = await ler(p.vistaStlExameId), stl = p.stlSuperiorBytes ? { id: p.stlExameId, nome: "upper.stl", sha256: sha(p.stlSuperiorBytes), bytes: p.stlSuperiorBytes } : await ler(p.stlExameId);
  if (fotos.length !== 4) throw new ErroOdonto(400, "O estudo real exige exatamente 4 fotos.");
  const mal = lerStlBinario(stl.bytes), regioes = separarDentes(mal), medidas = DENTES.map((d) => medirDente(regioes[d]));
  const dataRef = brtISODate(), agora = new Date();
  const ins = (await exec(sql`INSERT INTO odonto_estudos_reais (empresa_id, client_id, numero, data_ref, campanha_chave, entradas, criado_por)
    SELECT ${p.empresaId}, ${p.clientId}, COALESCE(max(numero), 0) + 1, ${dataRef}::date, ${CHAVE_CAMPANHA_REAL}, ${JSON.stringify({ fotos: fotos.map((x) => ({ exameId: x.id, nome: x.nome, sha256: x.sha256 })), vistaStl: { exameId: vista.id, nome: vista.nome, sha256: vista.sha256 }, stl: { exameId: stl.id, nome: stl.nome, sha256: stl.sha256 } })}::jsonb, ${p.criadoPor}
    FROM odonto_estudos_reais WHERE empresa_id = ${p.empresaId} AND client_id = ${p.clientId} RETURNING id, numero`)).rows[0];
  const estudoId = Number(ins.id), numero = Number(ins.numero);
  await atualizar(exec, estudoId, { medidas: { dentes: medidas, arcada: { triangulosStl: mal.n, entradaSha256: stl.sha256 } }, alinhamento: { estado: "nao_alinhado", motivo: NOTA_ALINHAMENTO } });
  const recibos: ReciboChamada[] = []; let campanhaId: number | null = null;
  const imgsFotos = fotos.map((x, i) => ({ id: `foto-${i + 1}`, mime: mimeDe(x.bytes), bytes: x.bytes })), imgVista = { id: "vista-stl", mime: mimeDe(vista.bytes), bytes: vista.bytes };
  try {
    if (!deps.transporteDuble) campanhaId = await ligarCampanha(exec, p.empresaId);
    const ia1 = await chamarPapel(deps, campanhaId, p.empresaId, "visao", usuarioVisao(), [...imgsFotos, imgVista], recibos);
    await atualizar(exec, estudoId, { ia1, chamadas: recibos, custo: somaCusto(recibos) });
    const ia2 = await chamarPapel(deps, campanhaId, p.empresaId, "projeto", usuarioProjeto(medidas, ia1), [imgVista], recibos);
    await atualizar(exec, estudoId, { ia2, chamadas: recibos, custo: somaCusto(recibos) });
    // Conferência da justificativa estruturada (SEM nova chamada, sem bloquear o estudo): o resultado vira registro à parte; o texto original da IA 2 fica intacto.
    const avaliacaoJustificativa = avaliarPropostas(ia2.propostas, { fdisEsperados: [11, 21], medidas: medidasPersistidas(medidas), limitesMm: { min: LIMITES_RECEITA.min, max: LIMITES_RECEITA.max } }, "nova");
    // o motor materializa a lente de verdade e REABRE o STL gravado
    const receitas: Record<number, Receita> = {}, lentes = [], conferencias: Record<number, ConferenciaLente> = {};
    for (const pr of (ia2.propostas as Array<{ fdi: Dente; receita: Receita }>)) { const v = validarReceita(pr.receita); if (!v.ok) throw new ParadaEstudo("falhou", `Receita do dente ${pr.fdi} recusada pelo motor: ${v.motivo}`, recibos); receitas[pr.fdi] = v.receita; }
    for (const d of DENTES) { const l = construirLente(regioes[d], receitas[d]!, `estudo ${numero} dente ${d}`); const c = conferirLente(l); if (!c.fechada || !c.coerenteComReceita) throw new ParadaEstudo("falhou", `Lente do dente ${d} reprovada na conferência do servidor: ${c.detalhe}`, recibos); lentes.push(l); conferencias[d] = c; }
    const mapa = mapaEspessuraFrontal(mal, lentes, regioes), c11 = corteVertical(regioes[11], lentes[0]!), c21 = corteVertical(regioes[21], lentes[1]!);
    const legendas = ["foto-1 a foto-4: fotos intraorais reais", "vista-stl: vista labial do STL da arcada superior com 11 azul e 21 laranja", `mapa-visibilidade-receita: ${mapa.legenda}`, `corte-11: ${c11.legenda}`, `corte-21: ${c21.legenda}`];
    await atualizar(exec, estudoId, { medidas: { dentes: medidas, arcada: { triangulosStl: mal.n, entradaSha256: stl.sha256 }, lentes: conferencias, receitas, justificativaIa2: avaliacaoJustificativa } });
    const ia3 = await chamarPapel(deps, campanhaId, p.empresaId, "auditoria", usuarioAuditoria(medidas, conferencias, receitas, legendas), [...imgsFotos, imgVista, { id: "mapa-espessura", mime: "image/png", bytes: mapa.png }, { id: "corte-11", mime: "image/png", bytes: c11.png }, { id: "corte-21", mime: "image/png", bytes: c21.png }], recibos);
    const custo = somaCusto(recibos);
    // ---- gravação por DATA na ficha (registros NOVOS; o original nunca é tocado)
    const data = brtISODate(agora), sufixo = `estudo-${numero}-${data}`, grupo = `estudo-real-${numero}-${data}`;
    const salvar = async (nome: string, bytes: Buffer, categoria: string, papel: string, notas: string) => (await registrarExame(exec, deps.armazenamento, p.empresaId, { clientId: p.clientId, nomeArquivo: nome, bytes, categoria, nomeOrigem: "estudo-real-e1", grupoImportacao: grupo, dataExame: data, papel, notas: `${notas} Registrado por: ${p.criadoPor}.`, criadoPor: null })).id;
    const arquivos: Record<string, number> = {};
    arquivos.lente11Stl = await salvar(`lente-11-${sufixo}.stl`, lentes[0]!.stl, "scan", "LENTE PROPOSTA 11", `Casca fechada sobre a face vestibular real do 11 (estudo ${numero}); estudo, não fabricação.`);
    arquivos.lente21Stl = await salvar(`lente-21-${sufixo}.stl`, lentes[1]!.stl, "scan", "LENTE PROPOSTA 21", `Casca fechada sobre a face vestibular real do 21 (estudo ${numero}); estudo, não fabricação.`);
    arquivos.mapaEspessura = await salvar(`mapa-espessura-${sufixo}.png`, mapa.png, "report", "MAPA DE VISIBILIDADE (RECEITA)", mapa.legenda);
    arquivos.corte11 = await salvar(`corte-11-${sufixo}.png`, c11.png, "report", "CORTE 11", c11.legenda);
    arquivos.corte21 = await salvar(`corte-21-${sufixo}.png`, c21.png, "report", "CORTE 21", c21.legenda);
    const entradas = [...fotos.map((x) => ({ nome: x.nome, sha256: x.sha256 })), { nome: vista.nome, sha256: vista.sha256 }, { nome: stl.nome, sha256: stl.sha256 }];
    const pdf = await montarRelatorioPdf({ numero, dataHora: brtDateTime(agora), clienteNome: String(cli.name), clinica: String(emp?.nome ?? ""), medidas, conferencias, ia1, ia2, ia3, recibos, custoUsd: custo, entradas, imagens: [mapa.png, c11.png, c21.png], legendas: [mapa.legenda, c11.legenda, c21.legenda] });
    arquivos.relatorioPdf = await salvar(`estudo-3-ias-${sufixo}.pdf`, pdf, "report", "RELATORIO DO ESTUDO", `Relatório do estudo ${numero} com as 3 IAs (${brtDisplayDate(agora)}).`);
    let cofreItemId: number | null = null;
    if (deps.salvarCofre) {
      const caminho = await deps.salvarCofre(p.clientId, `estudo-3-ias-${sufixo}.pdf`, pdf);
      cofreItemId = Number((await exec(sql`INSERT INTO paxcare_cofre_itens (client_id, tipo, titulo, data_ref, notas, arquivo, arquivo_tipo, arquivo_nome) VALUES (${p.clientId}, 'documento', ${`Estudo odontológico com 3 IAs nº ${numero} - ${brtDisplayDate(agora)}`}, ${data}::date, ${`Parecer da auditoria: ${(ia3 as { parecer: string }).parecer}. Estimativa de engenharia; a decisão final é do dentista.`}, ${caminho}, 'application/pdf', ${`estudo-3-ias-${sufixo}.pdf`}) RETURNING id`)).rows[0]!.id);
    }
    await atualizar(exec, estudoId, { estado: "consolidado", motivo: null, ia3, chamadas: recibos, custo, parecer: (ia3 as { parecer: string }).parecer, arquivos, cofreItemId });
    return { estudoId, numero, estado: "consolidado", motivo: null, custoUsd: custo, parecer: (ia3 as { parecer: string }).parecer, arquivos, recibos };
  } catch (e) {
    const estado = e instanceof ParadaEstudo ? e.estado : "falhou", motivo = e instanceof Error ? e.message.slice(0, 500) : String(e);
    await atualizar(exec, estudoId, { estado, motivo, chamadas: recibos, custo: somaCusto(recibos) });
    return { estudoId, numero, estado, motivo, custoUsd: somaCusto(recibos), parecer: null, arquivos: {}, recibos };
  } finally {
    if (campanhaId !== null) await desligarCampanha(exec, campanhaId, `estudo real ${numero} encerrado: campanha desligada ao final da execução`);
  }
}
/** Extrai upper.stl do ZIP original (somente leitura) — usado só pelo script de execução. */
export function extrairUpperDoZip(caminhoZip: string): Buffer { return execFileSync("unzip", ["-p", caminhoZip, "upper.stl"], { maxBuffer: 64 * 1024 * 1024 }); }
