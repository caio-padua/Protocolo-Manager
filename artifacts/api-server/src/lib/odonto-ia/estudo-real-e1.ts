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
import type { ReciboAvaliado, UsoBruto, Liquidacao } from "./recibo-uso";
import { medirEspessuraRealLenteV2, type MedicaoRealLenteV2 } from "./medicao-lente-reaberta";
import { medirLentesSalvas, type MedicaoEstudo } from "./medicao-lentes-salvas";
import { triangulosDoStl } from "../odonto/espessura-stl";
import { liquidarChamada, maxTokensEfetivo, type CustoEstado } from "./liquidacao-chamada";
import { brtDateTime, brtDisplayDate, brtISODate } from "../brt";
import {
  conferirLente, construirLente, corteVertical, espessuraEm, LIMITES_RECEITA, mapaEspessuraFrontal, medirDente, separarDentes, validarReceita,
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
/** Reparo SINTÁTICO e restrito: remove fechamento de chave/colchete que não casa com a abertura pendente (erro típico de modelo: um "}" a mais). Não muda nenhum valor, nome ou número; a saída reparada ainda passa pela validação rígida do contrato. Máximo de 3 remoções. */
export function repararFechamentosSobrando(texto: string): { texto: string; removidos: number } {
  const pilha: string[] = []; let out = "", dentro = false, esc = false, removidos = 0;
  for (const ch of texto) {
    if (dentro) { out += ch; if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') dentro = false; continue; }
    if (ch === '"') { dentro = true; out += ch; continue; }
    if (ch === "{" || ch === "[") { pilha.push(ch === "{" ? "}" : "]"); out += ch; continue; }
    if (ch === "}" || ch === "]") { if (pilha.length && pilha[pilha.length - 1] === ch) { pilha.pop(); out += ch; } else if (removidos < 3) { removidos++; } else out += ch; continue; }
    out += ch;
  }
  return { texto: out, removidos };
}
export function extrairJson(texto: string): unknown {
  let s = texto.trim(); const f = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (f) s = f[1]!.trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b <= a) throw new Error("resposta sem objeto JSON");
  return JSON.parse(s.slice(a, b + 1));
}

// ---------------------------------------------------------------- livro-caixa ----------------------------------------------------------------
export async function ligarCampanha(exec: Executor, empresaId: number): Promise<number> {
  const r = await exec(sql`UPDATE odonto_ia_campanhas c SET ativo = true, bloqueio = NULL, encerrada_em = NULL, motivo_encerramento = NULL
    WHERE c.chave = ${CHAVE_CAMPANHA_REAL} AND c.empresa_id = ${empresaId} AND NOT c.ativo AND c.preco_verificado_em IS NOT NULL AND c.cota_desconhecida_autorizada_em IS NOT NULL AND c.pago_usd + c.reservado_usd <= c.teto_total_usd
      AND NOT EXISTS (SELECT 1 FROM odonto_ia_campanhas o WHERE o.ativo AND o.id <> c.id) AND NOT EXISTS (SELECT 1 FROM odonto_ia_chamadas x WHERE x.campanha_id = c.id AND x.estado IN ('reservada','enviada','incerta'))
    RETURNING c.id`);
  if (!r.rows[0]) throw new ErroOdonto(409, "A campanha do estudo real não pôde ser ligada (já está ligada, outra campanha está ativa, falta autorização ou há chamada incerta).");
  return Number(r.rows[0].id);
}
export async function desligarCampanha(exec: Executor, id: number, motivo: string): Promise<void> {
  await exec(sql`UPDATE odonto_ia_campanhas SET ativo = false, encerrada_em = COALESCE(encerrada_em, now()), motivo_encerramento = ${motivo.slice(0, 300)} WHERE id = ${id}`);
}
export async function reservar(exec: Executor, campanhaId: number, usd: number): Promise<boolean> {
  const r = await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = reservado_usd + ${usd}, chamadas_reservadas = chamadas_reservadas + 1
    WHERE id = ${campanhaId} AND ativo AND pago_usd + reservado_usd + ${usd} <= teto_total_usd AND chamadas_reservadas < cota_desconhecida_max_chamadas RETURNING id`);
  return !!r.rows[0];
}
export async function liquidar(exec: Executor, campanhaId: number, reservado: number, pago: number): Promise<void> {
  await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = GREATEST(0, reservado_usd - ${reservado}), pago_usd = pago_usd + ${pago} WHERE id = ${campanhaId}`);
}
/** Recibo incompleto cujo piso conhecido já passa da reserva: a reserva sobe até o piso (nada é pago, nada é liberado). */
async function elevarReserva(exec: Executor, campanhaId: number, usd: number): Promise<void> {
  if (usd > 0) await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = reservado_usd + ${usd} WHERE id = ${campanhaId}`);
}
export async function devolver(exec: Executor, campanhaId: number, reservado: number): Promise<void> {
  await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = GREATEST(0, reservado_usd - ${reservado}), chamadas_reservadas = GREATEST(0, chamadas_reservadas - 1) WHERE id = ${campanhaId}`);
}

// ---------------------------------------------------------------- chamada de uma IA ----------------------------------------------------------------
export interface ReciboChamada {
  /** Primeiros 2.000 caracteres da saída RECUSADA (só em recibo inválido): prova do que a IA devolveu e por que foi recusada. */ saidaAmostra?: string;
  papel: PapelReal | "classificacao"; tentativa: number; servico: string; modeloPedido: string; modeloResolvido: string | null; estado: "concluida" | "invalida" | "falhou" | "incerta" | "bloqueada";
  recibo: string | null; tokensEntrada: number | null; tokensSaida: number | null; finalizacao?: string | null; tokensRaciocinio?: number | null; /** Uso bruto repassado pelo transporte e avaliação do recibo (só chamadas novas; legado = não avaliado). Não altera o custo já liquidado. */ uso?: UsoBruto | null; reciboAvaliacao?: ReciboAvaliado | null; liquidacao?: Liquidacao | null; custoEstado?: CustoEstado; maxTokensPedido?: number; latenciaMs: number | null; custoUsd: number; reservadoUsd: number; duble: boolean; promptSha256: string; saidaSha256: string | null; motivo: string | null;
}
export interface DepsEstudo { exec: Executor; armazenamento: ArmazenamentoOdonto; transporteDuble?: (s: ServicoIA) => Transporte; salvarCofre?: (clientId: number, nome: string, bytes: Buffer) => Promise<string> }
interface Cfg { servico: ServicoIA; modelo: string; precoIn: number | null; precoOut: number | null; maxTokens: number; timeoutMs: number }
async function lerCfg(exec: Executor, papel: PapelReal): Promise<Cfg | null> {
  const r = (await exec(sql`SELECT servico, modelo, preco_entrada_usd_por_mtok::float8 AS pi, preco_saida_usd_por_mtok::float8 AS po, max_tokens_saida, timeout_ms FROM odonto_ia_config WHERE papel = ${papel} AND ativo`)).rows[0];
  return r ? { servico: r.servico, modelo: String(r.modelo), precoIn: r.pi === null ? null : Number(r.pi), precoOut: r.po === null ? null : Number(r.po), maxTokens: Number(r.max_tokens_saida), timeoutMs: Math.max(Number(r.timeout_ms), 240_000) } : null;
}
export class ParadaEstudo extends Error { constructor(public readonly estado: "falhou" | "incerto", message: string, public readonly recibos: ReciboChamada[]) { super(message); } }

/** Variante de papel (ex.: classificação de vistas): usa a configuração de um papel existente, mas com instrução, validação e rótulo próprios. */
export interface ExtPapel { cfgPapel: PapelReal; rotulo: "classificacao"; sistema: string; validar: (x: unknown) => string[]; tentativasMax?: number }
export async function chamarPapel(deps: DepsEstudo, campanhaId: number | null, empresaId: number, papelIn: PapelReal | "classificacao", usuario: string, imagens: Array<{ id: string; mime: string; bytes: Buffer }>, recibos: ReciboChamada[], gravar?: () => Promise<void>, ext?: ExtPapel): Promise<Obj> {
  const papel = papelIn as PapelReal, rotulo = ext ? ext.rotulo : papel;
  const cfg = await lerCfg(deps.exec, ext ? ext.cfgPapel : papel);
  if (!cfg) throw new ParadaEstudo("falhou", `Nenhum serviço de IA configurado para o papel ${papel}. Nada foi enviado.`, recibos);
  const duble = !!deps.transporteDuble;
  if (!duble) {
    if (!integracaoPresente(cfg.servico)) throw new ParadaEstudo("falhou", `Integração ${cfg.servico} ausente neste ambiente (papel ${papel}). Nada foi enviado e nenhum dublê foi usado.`, recibos);
    const o = classificarOrigem(cfg.servico); if (o.tipo !== "oficial") throw new ParadaEstudo("falhou", `Destino de ${cfg.servico} não é origem oficial autorizada (${o.destino ?? "desconhecido"}). Nada foi enviado.`, recibos);
  }
  // cada recibo entra na lista e é gravado na ficha na hora (por tentativa), logo depois da liquidação no livro-caixa
  const empurrar = async (r: ReciboChamada) => { recibos.push(r); if (gravar) await gravar(); };
  const transporte = deps.transporteDuble ? deps.transporteDuble(cfg.servico) : transporteReal(cfg.servico);
  const sistema = ext ? ext.sistema : INSTRUCOES[papel];
  let erros: string[] = [], textoAnterior: string | null = null;
  const maxTokens = maxTokensEfetivo(cfg.servico, cfg.maxTokens); // Gemini: mínimo de 24 mil (raciocínio conta dentro do teto); configuração maior prevalece
  for (let tentativa = 1; tentativa <= (ext?.tentativasMax ?? 2); tentativa++) {
    const corpo = tentativa === 1 ? usuario : `${usuario}\n\nSUA RESPOSTA ANTERIOR FOI RECUSADA PELO SERVIDOR PELOS MOTIVOS ABAIXO. Responda de novo, só com o objeto JSON corrigido, no formato exato.\nMOTIVOS:\n${erros.map((e) => `- ${e}`).join("\n")}\nRESPOSTA ANTERIOR:\n${(textoAnterior ?? "").slice(0, 3000)}`;
    const pc = piorCustoUsd({ servico: cfg.servico, bytesTexto: Buffer.byteLength(sistema + corpo, "utf8"), imagens: imagens.length, maxTokensSaida: maxTokens, precoEntradaUsdMtok: cfg.precoIn, precoSaidaUsdMtok: cfg.precoOut });
    if (!pc.ok) throw new ParadaEstudo("falhou", `Sem pior custo estimável para ${papel}: ${pc.motivo}`, recibos);
    const base: ReciboChamada = { papel: rotulo, tentativa, servico: cfg.servico, modeloPedido: cfg.modelo, modeloResolvido: null, estado: "bloqueada", recibo: null, tokensEntrada: null, tokensSaida: null, latenciaMs: null, custoUsd: 0, reservadoUsd: duble ? 0 : pc.usd, duble, promptSha256: sha(sistema + corpo), saidaSha256: null, motivo: null };
    if (!duble && campanhaId !== null && !(await reservar(deps.exec, campanhaId, pc.usd))) { await empurrar({ ...base, motivo: "teto da campanha, cota de chamadas ou campanha desligada: nada foi enviado" }); throw new ParadaEstudo("falhou", `Livro-caixa recusou a reserva de US$ ${pc.usd.toFixed(4)} para ${papel} (teto, número de chamadas ou campanha desligada). Nada foi enviado.`, recibos); }
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), cfg.timeoutMs), t0 = Date.now();
    let resp;
    try {
      resp = await transporte({ empresaId, modelo: cfg.modelo, sistema, usuario: corpo, imagens: imagens.map<ImagemIA>((i) => ({ mime: i.mime, base64: i.bytes.toString("base64") })), maxTokens, sinal: ac.signal });
    } catch (e) {
      clearTimeout(timer); const lat = Date.now() - t0, definitivo = e instanceof ErroTransporte && e.definitivo;
      if (definitivo) { if (!duble && campanhaId !== null) await devolver(deps.exec, campanhaId, pc.usd); await empurrar({ ...base, estado: "falhou", latenciaMs: lat, reservadoUsd: 0, motivo: `serviço recusou (nada cobrado): ${(e as Error).message}`.slice(0, 300) }); throw new ParadaEstudo("falhou", `${papel}: o serviço recusou o pedido (${(e as Error).message.slice(0, 160)}). Reserva devolvida.`, recibos); }
      await empurrar({ ...base, estado: "incerta", latenciaMs: lat, motivo: `envio sem resposta confirmada: ${String((e as Error).message ?? e).slice(0, 200)}; a reserva PERMANECE e nada será reenviado` });
      throw new ParadaEstudo("incerto", `${papel}: o envio pode ter saído, mas a resposta não chegou. A reserva permanece no livro-caixa e nada foi reenviado.`, recibos);
    }
    clearTimeout(timer); const lat = Date.now() - t0;
    // Custo REAL por provedor (recibo-uso). Completo: paga o custo real. Incompleto: não paga, não libera; a reserva fica e o valor mostrado é estimativa.
    const lq = liquidarChamada(cfg.servico, resp, { precoIn: cfg.precoIn, precoOut: cfg.precoOut }, pc.usd);
    if (!duble && campanhaId !== null) {
      if (lq.custoEstado === "liquidado") await liquidar(deps.exec, campanhaId, pc.usd, lq.liquidacao.pagoUsd);
      else await elevarReserva(deps.exec, campanhaId, Math.max(0, lq.liquidacao.manterReservadoUsd - pc.usd));
    }
    const rec: ReciboChamada = { ...base, modeloResolvido: resp.modeloResolvido, recibo: resp.reciboId, tokensEntrada: resp.tokensEntrada, tokensSaida: resp.tokensSaida, finalizacao: resp.finalizacao ?? null, tokensRaciocinio: resp.tokensRaciocinio ?? null, uso: lq.uso, reciboAvaliacao: lq.reciboAvaliacao, liquidacao: lq.liquidacao, custoEstado: lq.custoEstado, maxTokensPedido: maxTokens, latenciaMs: lat, custoUsd: duble ? 0 : lq.custoUsd, reservadoUsd: lq.custoEstado === "liquidado" ? 0 : Math.max(pc.usd, lq.liquidacao.manterReservadoUsd), saidaSha256: sha(resp.texto), estado: "concluida" };
    if (resp.texto.trim() === "") { // resposta vazia: reenviar daria o mesmo resultado e cobraria de novo
      await empurrar({ ...rec, estado: "invalida", motivo: `resposta vazia do serviço (término: ${resp.finalizacao ?? "não informado"}; raciocínio: ${resp.tokensRaciocinio ?? "?"} tokens)` });
      throw new ParadaEstudo("falhou", `${papel}: o serviço devolveu resposta vazia (término: ${resp.finalizacao ?? "não informado"}; tokens de raciocínio: ${resp.tokensRaciocinio ?? "?"}). Nada foi reenviado e nada foi inventado.`, recibos);
    }
    let json: unknown, problemas: string[];
    let reparados = 0;
    try {
      try { json = extrairJson(resp.texto); } catch (e0) { const rp = repararFechamentosSobrando(resp.texto); if (!rp.removidos) throw e0; json = extrairJson(rp.texto); reparados = rp.removidos; }
      problemas = ext ? ext.validar(json) : validarSaida(papel, json);
    } catch (e) { json = null; problemas = [String((e as Error).message)]; }
    if (problemas.length === 0) { await empurrar(reparados ? { ...rec, motivo: `Saída com ${reparados} fechamento(s) de chave sobrando, removido(s) pelo servidor (reparo sintático; nenhum valor alterado); contrato validado depois do reparo.` } : rec); return json as Obj; }
    await empurrar({ ...rec, estado: "invalida", motivo: problemas.slice(0, 6).join("; ").slice(0, 400), saidaAmostra: resp.texto.slice(0, 2000) });
    erros = problemas.slice(0, 8); textoAnterior = resp.texto;
  }
  throw new ParadaEstudo("falhou", `${papel}: a saída ficou fora do contrato mesmo após o pedido de correção (${erros.slice(0, 3).join("; ")}). Nenhum resultado foi inventado.`, recibos);
}

// ---------------------------------------------------------------- montagem das entradas ----------------------------------------------------------------
export interface PedidoEstudo { /** Refino: reaproveita IA 1 (se o prompt e as entradas forem idênticos), mede a lente do estudo anterior por raio e entrega essa evidência à IA 2 e à IA 3. Entradas diferentes = recusa (nada é gasto). */ refinarDeEstudoId?: number; /** Retomada: reaproveita a IA 2 já paga de um estudo de refino que falhou DEPOIS dela (só se o prompt da tentativa 1 for idêntico). */ reaproveitarIa2DeEstudoId?: number; /** Reaproveita a IA 1 já paga de OUTRO estudo da mesma ficha, só com entradas (hash das fotos, vista e STL) e prompt da tentativa 1 idênticos. Útil quando a cadeia de refino perdeu o recibo da tentativa 1. */ reaproveitarIa1DeEstudoId?: number; empresaId: number; clientId: number; fotosExameIds: number[]; vistaStlExameId: number; stlExameId: number; criadoPor: string; stlSuperiorBytes?: Buffer }
export interface ResultadoEstudo { estudoId: number; numero: number; estado: "consolidado" | "falhou" | "incerto"; motivo: string | null; custoUsd: number; /** reservado por recibo incompleto: não é custo pago */ reservadoNaoLiquidadoUsd?: number; parecer: string | null; arquivos: Record<string, number>; recibos: ReciboChamada[] }

const NOTA_ALINHAMENTO = "NÃO alinhado: as fotos são oblíquas, com dedos no lábio e sem régua nem vista frontal; não existe pose rígida confirmada entre foto e modelo 3D. A comparação das fotos com o modelo é QUALITATIVA. A lateralidade 11/21 foi deduzida da orientação do arquivo STL (supõe arquivo não espelhado).";
const mimeDe = (b: Buffer) => (b[0] === 0x89 && b[1] === 0x50 ? "image/png" : b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : "application/octet-stream");

export function usuarioVisao(): string { return `ENTRADA: imagens na ordem foto-1, foto-2, foto-3, foto-4, vista-stl (5 imagens). Nenhuma medida em milímetros é pedida a você.\nAVISO DO SERVIDOR: ${NOTA_ALINHAMENTO}\n\n${FORMATO.visao}`; }
const r3 = (n: number | null, c = 3) => (n === null ? null : Math.round(n * 10 ** c) / 10 ** c);
/** Resumo para as IAs da medição por raio: valor pedido, valor ESPERADO no meio de cada terço (a espessura varia linearmente, então a mediana do terço não é o valor do ponto extremo), medido e cobertura. Amostral; nunca "mínimo contínuo". */
const pt = (q: { x: number; y: number; z: number; mm: number; regiao: string; distanciaContornoMm?: number }) => ({ regiao: q.regiao, mm: r3(q.mm), xMm: r3(q.x, 2), yMm: r3(q.y, 2), zMm: r3(q.z, 2), ...(q.distanciaContornoMm !== undefined ? { distanciaAoContornoMm: r3(q.distanciaContornoMm, 2) } : {}) });
/** Refino: a IA 2 recebe o parecer e os achados de atenção/bloqueio da IA 3 do estudo anterior e é OBRIGADA a tratá-los (a IA 3 continua independente: nunca vê a justificativa da IA 2). */
export function achadosAnt(ia3: Obj | null): string {
  if (!ia3) return "";
  const a = ((ia3.achados ?? []) as Array<{ fdi: number; severidade: string; descricao: string; evidencia: string[] }>).filter((x) => x.severidade === "atencao" || x.severidade === "bloqueio");
  if (!a.length) return "";
  return `\nPARECER DA IA 3 (auditoria independente) SOBRE A LENTE ANTERIOR: ${String(ia3.parecer ?? "?")}.\nACHADOS DE ATENÇÃO OU BLOQUEIO: ${JSON.stringify(a)}\nOBRIGAÇÃO: trate cada achado acima nas ressalvas e na justificativa. Diga, dente por dente, se a receita PODE corrigir o extremo apontado (a receita só define espessura linear por terço; ela não conserta irregularidade ou borda fina da malha original). Se alterar a receita, diga qual extremo a mudança deve reduzir e por quê; se não alterar, diga por que não resolve.`;
}
export function resumoMedicaoParaIa(m: Array<{ fdi: number; medicao: MedicaoRealLenteV2 | null }>) {
  const meio = { cervical: 0.165, meio: 0.5, incisal: 0.835 } as const;
  return m.map(({ fdi, medicao }) => !medicao ? { fdi, medicao: null } : { fdi, correspondenciaValidada: medicao.correspondenciaValidada, motivoFalha: medicao.motivoFalhaCorrespondencia, receitaPedidaMm: medicao.receitaPedido,
    interiorLongeDoContorno: medicao.interior ? { guardaMm: medicao.interior.guardaMm, faces: medicao.interior.faces, amostras: medicao.interior.global.amostras, minAmostralMm: r3(medicao.interior.global.minMm), p25Mm: r3(medicao.interior.global.p25Mm), medianaMm: r3(medicao.interior.global.medianaMm), p75Mm: r3(medicao.interior.global.p75Mm), p95Mm: r3(medicao.interior.global.p95Mm), maxAmostralMm: r3(medicao.interior.global.maxMm), menores: medicao.interior.extremos.menores.slice(0, 3).map(pt), maiores: medicao.interior.extremos.maiores.slice(0, 3).map(pt), facesNaFaixaDeGuarda: medicao.interior.facesMedidasNaFaixaDeGuarda } : undefined,
    extremosLocalizados: medicao.extremos ? { menores: medicao.extremos.menores.slice(0, 3).map(pt), maiores: medicao.extremos.maiores.slice(0, 3).map(pt) } : undefined,
    regioes: Object.fromEntries((["cervical", "meio", "incisal"] as const).map((r) => { const q = medicao.porRegiao[r]; return [r, { esperadoNoMeioDoTercoMm: r3(espessuraEm(meio[r], medicao.receitaPedido)), amostras: q.amostras, abstencoes: q.abstencoes, coberturaAmostralPct: r3(q.coberturaAmostral * 100, 1), coberturaAreaPct: r3(q.coberturaArea * 100, 1), minAmostralMm: r3(q.minMm), medianaMm: r3(q.medianaMm), p95Mm: r3(q.p95Mm), maxMm: r3(q.maxMm), motivosAbstencao: q.motivosAbstencao }]; })) });
}
const TEXTO_MEDICAO = "Medição por raio do servidor sobre a casca REABERTA do STL gravado: cada amostra parte do centro de um triângulo interno e vai até a PRIMEIRA face externa. É AMOSTRAL (não é espessura mínima contínua) e não é validação clínica. As regiões são terços da altura da coroa; como a espessura varia linearmente entre cervical, meio e incisal, a mediana de um terço fica perto do valor ESPERADO no meio do terço (campo esperadoNoMeioDoTercoMm), não do valor do ponto extremo da receita. Raios que batem na parede viram abstenção. Mínimo muito pequeno ou máximo muito grande indicam borda ou irregularidade da malha. O campo extremosLocalizados traz, por dente, até 3 amostras menores e 3 maiores com a coordenada (x, y, z em mm, no sistema do STL) e o terço onde caíram: use-o para dizer ONDE está cada extremo, sem inventar causa. Cada ponto traz distanciaAoContornoMm (distância aproximada ao contorno da superfície medida): perto do contorno o raio pode escapar pela borda ou cruzar a dobra da casca e o valor deixa de ser espessura. O campo interiorLongeDoContorno repete as estatísticas só para amostras a mais de guardaMm do contorno. Compare os extremos de borda com os do interior e declare só o que esses números sustentam, sem afirmar causa.";
function usuarioProjeto(med: MedidasDente[], ia1: Obj, extra?: string): string {
  const mp = medidasPersistidas(med);
  const resumo = { incisivosCentrais: ia1.incisivosCentrais, lateralidade: ia1.lateralidade, alinhamentoFotoModelo: ia1.alinhamentoFotoModelo, achadosRelevantes: ia1.achadosRelevantes };
  return `MEDIDAS DO MODELO 3D (STL real da arcada superior; medição do servidor sobre a face vestibular marcada por humano; margem gengival aproximada):\n${JSON.stringify(med.map((m) => ({ fdi: m.fdi, larguraMm: m.larguraMm, alturaCoroaVisivelMm: m.alturaCoroaVisivelMm, profundidadeLabialMm: m.profundidadeLabialMm, areaLabialMm2: m.areaLabialMm2, razaoLarguraAltura: m.razaoLarguraAltura })))}\n\nDESCRIÇÃO DA IA 1 (visão, sobre as fotos reais):\n${JSON.stringify(resumo)}\n\nREFERENCIAS PARA CITAR NA JUSTIFICATIVA (copie ref, fdi, regiao e valorMm):\n${JSON.stringify({ "11": referenciasParaIA(11, mp), "21": referenciasParaIA(21, mp) })}\n\n${extra ? `${extra}\n\n` : ""}IMAGEM ANEXADA: vista-stl (vista labial; 11 azul, 21 laranja).\nAVISO DO SERVIDOR: ${NOTA_ALINHAMENTO}\n\n${FORMATO.projeto}`;
}
function usuarioAuditoria(med: MedidasDente[], conf: Record<number, ConferenciaLente>, rec: Record<number, Receita>, legendas: string[], medicaoTxt?: string): string {
  return `IMAGENS NESTA ORDEM: 1 foto-1, 2 foto-2, 3 foto-3, 4 foto-4, 5 vista-stl, 6 mapa-visibilidade-receita (cor = espessura solicitada, nao medida), 7 corte-11, 8 corte-21.\nLEGENDAS:\n${legendas.map((l) => `- ${l}`).join("\n")}\n\nMEDIDAS DO MODELO 3D (servidor):\n${JSON.stringify(med.map((m) => ({ fdi: m.fdi, larguraMm: m.larguraMm, alturaCoroaVisivelMm: m.alturaCoroaVisivelMm, areaLabialMm2: m.areaLabialMm2, razaoLarguraAltura: m.razaoLarguraAltura })))}\n\nRECEITA PROPOSTA (apenas números; a justificativa não é fornecida a você):\n${JSON.stringify(Object.entries(rec).map(([fdi, r]) => ({ fdi: Number(fdi), ...r })))}\n\nLENTE RECONSTRUÍDA E REABERTA PELO SERVIDOR (medida sobre o STL gravado, não sobre o texto da receita):\n${JSON.stringify(Object.entries(conf).map(([fdi, c]) => ({ fdi: Number(fdi), malhaFechada: c.fechada, volumeMm3: c.volumeMm3, areaExternaMm2: c.areaExternaMm2, espessuraMediaPorVolumeMm: c.espessuraMediaProjetadaMm, coerenteComReceita: c.coerenteComReceita })))}${medicaoTxt ? `\n\nMEDIÇÃO POR RAIO DA LENTE REABERTA (servidor):\n${TEXTO_MEDICAO}\n${medicaoTxt}` : ""}\n\nAVISO DO SERVIDOR: ${NOTA_ALINHAMENTO}\n\n${FORMATO.auditoria}`;
}

// ---------------------------------------------------------------- relatório PDF ----------------------------------------------------------------
const latin = (s: string) => s.replace(/[–—]/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/→/g, "->").replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, "?");
function quebrar(f: PDFFont, t: string, tam: number, larg: number): string[] {
  const out: string[] = [];
  for (const par of latin(t).split("\n")) { let l = ""; for (const w of par.split(/\s+/)) { const c = l ? `${l} ${w}` : w; if (f.widthOfTextAtSize(c, tam) > larg && l) { out.push(l); l = w; } else l = c; } out.push(l); }
  return out;
}
export interface DadosRelatorio { numero: number; dataHora: string; clienteNome: string; clinica: string; medidas: MedidasDente[]; conferencias: Record<number, ConferenciaLente>; ia1: Obj; ia2: Obj; ia3: Obj; recibos: ReciboChamada[]; custoUsd: number; entradas: Array<{ nome: string; sha256: string }>; imagens: Buffer[]; legendas: string[]; medicao?: ReturnType<typeof resumoMedicaoParaIa> }
/** Justificativa estruturada (contrato novo) em texto para o relatório; o conteúdo continua sendo o que a IA enviou. */
function textoJustificativa(j: Obj): string { const c = Array.isArray(j.criterios) ? (j.criterios as unknown[]).join(", ") : "?", n = Array.isArray(j.citacoes) ? j.citacoes.length : 0; return `Criterios: ${c}; ${n} citacoes conferidas pelo servidor.${typeof j.comentario === "string" ? ` Comentario da IA: ${j.comentario}` : ""}`; }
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
  sec("4. IA 2 - Projeto (receita da lente)"); const i2 = d.ia2 as { propostas: Array<{ fdi: number; confiancaDeclarada: number; receita: Receita; justificativa: string | Obj }>; ressalvas: string[] };
  for (const p of i2.propostas) { linha(`Dente ${p.fdi}: cervical ${num(p.receita.espessuraCervicalMm)} mm; meio ${num(p.receita.espessuraMeioMm)} mm; incisal ${num(p.receita.espessuraIncisalMm)} mm (confianca declarada ${p.confiancaDeclarada}%).`, { bold: true }); linha(typeof p.justificativa === "string" ? p.justificativa : textoJustificativa(p.justificativa)); }
  for (const r of i2.ressalvas) linha(`Ressalva: ${r}`);
  sec("5. Lente reconstruida e reaberta pelo servidor"); for (const [fdi, c] of Object.entries(d.conferencias)) linha(`Dente ${fdi}: malha ${c.fechada ? "FECHADA" : "NAO fechada"}; volume ${num(c.volumeMm3)} mm3; area externa ${num(c.areaExternaMm2)} mm2; volume/area = ${num(c.espessuraMediaProjetadaMm)} mm; coerente com a receita: ${c.coerenteComReceita ? "sim" : "NAO"}. ${c.detalhe}`);
  if (d.medicao) {
    sec("5-B. Espessura medida por raio na lente reaberta (amostral)"); linha("Amostral, nao e minimo continuo e nao e validacao clinica. Terco = terco da altura da coroa; esperado = valor da receita no meio do terco.");
    for (const m of d.medicao) { if (!m.regioes) { linha(`Dente ${m.fdi}: medicao indisponivel.`); continue; } for (const [r, q] of Object.entries(m.regioes ?? {})) linha(`Dente ${m.fdi} ${r}: esperado ${num(q.esperadoNoMeioDoTercoMm ?? 0)} mm; mediana ${q.medianaMm === null ? "?" : num(q.medianaMm)} mm; minimo amostral ${q.minAmostralMm === null ? "?" : num(q.minAmostralMm)} mm; maximo ${q.maxMm === null ? "?" : num(q.maxMm)} mm; cobertura ${num(q.coberturaAmostralPct ?? 0)}% das amostras e ${num(q.coberturaAreaPct ?? 0)}% da area; abstencoes ${q.abstencoes}.`); }
  }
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
/** Custo PAGO de verdade: só recibo liquidado (registro legado sem custoEstado conta como liquidado). Estimativa com reserva mantida NÃO entra aqui. */
export const somaCusto = (r: ReciboChamada[]) => r.reduce((s, x) => s + (x.custoEstado === "estimativa_reserva_mantida" ? 0 : x.custoUsd), 0);
/** Valor ainda RESERVADO por recibo incompleto (estimativa, nunca fatura). O teto real é o livro-caixa da campanha (pago + reservado), lido à parte. */
export const somaReservadoNaoLiquidado = (r: ReciboChamada[]) => r.reduce((s, x) => s + (x.custoEstado === "estimativa_reserva_mantida" ? x.custoUsd : 0), 0);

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
  // Refino: o estudo anterior precisa ter as MESMAS entradas (hash de cada foto, da vista e do STL). Senão recusa antes de gastar qualquer centavo.
  let ant: { id: number; numero: number; ia1: Obj; ia3: Obj | null; chamadas: ReciboChamada[]; medicao: MedicaoEstudo } | null = null;
  if (p.refinarDeEstudoId !== undefined) {
    const a = (await exec(sql`SELECT id, numero, estado, entradas, ia1, ia3, chamadas FROM odonto_estudos_reais WHERE id = ${p.refinarDeEstudoId} AND empresa_id = ${p.empresaId} AND client_id = ${p.clientId}`)).rows[0];
    if (!a || a.estado !== "consolidado" || !a.ia1) throw new ErroOdonto(409, "O estudo a refinar não existe nesta ficha ou não está consolidado.");
    const e = a.entradas as { fotos: Array<{ sha256: string }>; vistaStl: { sha256: string }; stl: { sha256: string } };
    const igual = JSON.stringify(e.fotos.map((f) => f.sha256)) === JSON.stringify(fotos.map((x) => x.sha256)) && e.vistaStl.sha256 === vista.sha256 && e.stl.sha256 === stl.sha256;
    if (!igual) throw new ErroOdonto(409, "As entradas (fotos, vista ou STL) não são idênticas às do estudo a refinar: a IA 1 não pode ser reaproveitada. Nada foi gasto.");
    const medicao = await medirLentesSalvas(exec, deps.armazenamento, p.empresaId, a.id);
    if (!medicao.stlOriginal.confere || medicao.lentes.some((l) => !l.medicao?.correspondenciaValidada)) throw new ErroOdonto(409, "A lente do estudo anterior não reabriu com correspondência validada: nada foi gasto.");
    ant = { id: Number(a.id), numero: Number(a.numero), ia1: a.ia1 as Obj, ia3: (a.ia3 ?? null) as Obj | null, chamadas: (a.chamadas ?? []) as ReciboChamada[], medicao };
  }
  const dataRef = brtISODate(), agora = new Date();
  const ins = (await exec(sql`INSERT INTO odonto_estudos_reais (empresa_id, client_id, numero, data_ref, campanha_chave, entradas, criado_por)
    SELECT ${p.empresaId}, ${p.clientId}, COALESCE(max(numero), 0) + 1, ${dataRef}::date, ${CHAVE_CAMPANHA_REAL}, ${JSON.stringify({ ...(ant ? { refinaDe: { estudoId: ant.id, numero: ant.numero } } : {}), fotos: fotos.map((x) => ({ exameId: x.id, nome: x.nome, sha256: x.sha256 })), vistaStl: { exameId: vista.id, nome: vista.nome, sha256: vista.sha256 }, stl: { exameId: stl.id, nome: stl.nome, sha256: stl.sha256 } })}::jsonb, ${p.criadoPor}
    FROM odonto_estudos_reais WHERE empresa_id = ${p.empresaId} AND client_id = ${p.clientId} RETURNING id, numero`)).rows[0];
  const estudoId = Number(ins.id), numero = Number(ins.numero);
  await atualizar(exec, estudoId, { medidas: { dentes: medidas, arcada: { triangulosStl: mal.n, entradaSha256: stl.sha256 } }, alinhamento: { estado: "nao_alinhado", motivo: NOTA_ALINHAMENTO } });
  const recibos: ReciboChamada[] = []; let campanhaId: number | null = null;
  const imgsFotos = fotos.map((x, i) => ({ id: `foto-${i + 1}`, mime: mimeDe(x.bytes), bytes: x.bytes })), imgVista = { id: "vista-stl", mime: mimeDe(vista.bytes), bytes: vista.bytes };
  try {
    if (!deps.transporteDuble) campanhaId = await ligarCampanha(exec, p.empresaId);
    const gravar = () => atualizar(exec, estudoId, { chamadas: recibos, custo: somaCusto(recibos) });
    const promptVisao = sha(INSTRUCOES.visao + usuarioVisao());
    let fonteIa1: { ia1: Obj; chamadas: ReciboChamada[]; numero: number } | null = ant ? { ia1: ant.ia1, chamadas: ant.chamadas, numero: ant.numero } : null;
    if (ant && p.reaproveitarIa1DeEstudoId !== undefined) {
      const o = (await exec(sql`SELECT numero, ia1, chamadas, entradas FROM odonto_estudos_reais WHERE id = ${p.reaproveitarIa1DeEstudoId} AND empresa_id = ${p.empresaId} AND client_id = ${p.clientId} AND estado = 'consolidado'`)).rows[0];
      const eo = o?.entradas as { fotos: Array<{ sha256: string }>; vistaStl: { sha256: string }; stl: { sha256: string } } | undefined;
      const mesmas = !!eo && JSON.stringify(eo.fotos.map((f) => f.sha256)) === JSON.stringify(fotos.map((x) => x.sha256)) && eo.vistaStl.sha256 === vista.sha256 && eo.stl.sha256 === stl.sha256;
      if (!o?.ia1 || !mesmas) throw new ParadaEstudo("falhou", "A IA 1 do estudo indicado não pode ser reaproveitada (estudo inexistente, não consolidado ou entradas diferentes). Nada foi gasto.", recibos);
      fonteIa1 = { ia1: o.ia1 as Obj, chamadas: (o.chamadas ?? []) as ReciboChamada[], numero: Number(o.numero) };
    }
    const mesmoPromptBase = !!fonteIa1?.chamadas.some((r) => r.papel === "visao" && r.tentativa === 1 && r.promptSha256 === promptVisao), reciboIa1Ant = mesmoPromptBase ? fonteIa1?.chamadas.find((r) => r.papel === "visao" && r.estado === "concluida") : undefined; // a tentativa 2 leva o texto da recusa anexado: a identidade se prova pelo prompt da tentativa 1
    let ia1: Obj;
    if (ant && fonteIa1 && reciboIa1Ant) { // mesmas entradas e mesmo prompt: reaproveita a resposta paga (custo zero neste estudo; o recibo original fica no estudo de origem)
      ia1 = fonteIa1.ia1; recibos.push({ ...reciboIa1Ant, servico: reciboIa1Ant.servico, custoUsd: 0, reservadoUsd: 0, custoEstado: "liquidado", motivo: `IA 1 REAPROVEITADA do estudo ${fonteIa1.numero}: entradas e prompt idênticos (hashes conferidos); recibo original ${reciboIa1Ant.recibo ?? "?"}; nenhuma nova cobrança.` }); await gravar();
    } else ia1 = await chamarPapel(deps, campanhaId, p.empresaId, "visao", usuarioVisao(), [...imgsFotos, imgVista], recibos, gravar);
    await atualizar(exec, estudoId, { ia1, chamadas: recibos, custo: somaCusto(recibos) });
    const extraIa2 = ant ? `MEDIÇÃO REAL DA LENTE ANTERIOR (estudo ${ant.numero}; lente reaberta do arquivo gravado):\n${TEXTO_MEDICAO}\n${JSON.stringify(resumoMedicaoParaIa(ant.medicao.lentes.map((l) => ({ fdi: l.fdi, medicao: l.medicao }))))}\nVocê pode manter ou ajustar a receita; se mantiver, justifique com a medição. Mudança só com base nos números recebidos.${achadosAnt(ant.ia3)}` : undefined;
    const promptIa2 = sha(INSTRUCOES.projeto + usuarioProjeto(medidas, ia1, extraIa2));
    let ia2: Obj, ia2Reaproveitada = false;
    if (ant && p.reaproveitarIa2DeEstudoId !== undefined) {
      const r = (await exec(sql`SELECT ia2, chamadas, entradas FROM odonto_estudos_reais WHERE id = ${p.reaproveitarIa2DeEstudoId} AND empresa_id = ${p.empresaId} AND client_id = ${p.clientId}`)).rows[0];
      const rc = ((r?.chamadas ?? []) as ReciboChamada[]), r1 = rc.find((x) => x.papel === "projeto" && x.tentativa === 1), rOk = rc.find((x) => x.papel === "projeto" && x.estado === "concluida");
      if (!r?.ia2 || !r1 || !rOk || r1.promptSha256 !== promptIa2 || r.entradas?.refinaDe?.estudoId !== ant.id) throw new ParadaEstudo("falhou", "A IA 2 do estudo indicado não pode ser reaproveitada (prompt ou origem diferentes). Nada foi gasto.", recibos);
      ia2 = r.ia2 as Obj; ia2Reaproveitada = true;
      recibos.push({ ...rOk, custoUsd: 0, reservadoUsd: 0, custoEstado: "liquidado", motivo: `IA 2 REAPROVEITADA do estudo ${p.reaproveitarIa2DeEstudoId}: mesmo prompt (hash conferido) e mesmas entradas; recibo original ${rOk.recibo ?? "?"}; nenhuma nova cobrança.` }); await gravar();
    } else ia2 = await chamarPapel(deps, campanhaId, p.empresaId, "projeto", usuarioProjeto(medidas, ia1, extraIa2), [imgVista], recibos, gravar);
    void ia2Reaproveitada;
    await atualizar(exec, estudoId, { ia2, chamadas: recibos, custo: somaCusto(recibos) });
    // Conferência da justificativa estruturada (SEM nova chamada, sem bloquear o estudo): o resultado vira registro à parte; o texto original da IA 2 fica intacto.
    const avaliacaoJustificativa = avaliarPropostas(ia2.propostas, { fdisEsperados: [11, 21], medidas: medidasPersistidas(medidas), limitesMm: { min: LIMITES_RECEITA.min, max: LIMITES_RECEITA.max } }, "nova");
    // o motor materializa a lente de verdade e REABRE o STL gravado
    const receitas: Record<number, Receita> = {}, lentes = [], conferencias: Record<number, ConferenciaLente> = {};
    for (const pr of (ia2.propostas as Array<{ fdi: Dente; receita: Receita }>)) { const v = validarReceita(pr.receita); if (!v.ok) throw new ParadaEstudo("falhou", `Receita do dente ${pr.fdi} recusada pelo motor: ${v.motivo}`, recibos); receitas[pr.fdi] = v.receita; }
    for (const d of DENTES) { const l = construirLente(regioes[d], receitas[d]!, `estudo ${numero} dente ${d}`); const c = conferirLente(l); if (!c.fechada || !c.coerenteComReceita) throw new ParadaEstudo("falhou", `Lente do dente ${d} reprovada na conferência do servidor: ${c.detalhe}`, recibos); lentes.push(l); conferencias[d] = c; }
    const mapa = mapaEspessuraFrontal(mal, lentes, regioes), c11 = corteVertical(regioes[11], lentes[0]!), c21 = corteVertical(regioes[21], lentes[1]!);
    const legendas = ["foto-1 a foto-4: fotos intraorais reais", "vista-stl: vista labial do STL da arcada superior com 11 azul e 21 laranja", `mapa-visibilidade-receita: ${mapa.legenda}`, `corte-11: ${c11.legenda}`, `corte-21: ${c21.legenda}`];
    // Espessura REAL por raio sobre a casca REABERTA do STL gravado (campo aditivo; amostral, não validação clínica). Falha na reabertura vira registro, nunca medida inventada.
    const medicaoRaioV2: Record<number, MedicaoRealLenteV2> = {};
    for (const d of DENTES) { const t = triangulosDoStl(lentes[DENTES.indexOf(d)]!.stl); if (t) medicaoRaioV2[d] = medirEspessuraRealLenteV2(lentes[DENTES.indexOf(d)]!, t, regioes[d], { tMin: 1e-4, tMax: 10 }, "completo"); }
    const resumoMedicao = resumoMedicaoParaIa(DENTES.map((d) => ({ fdi: d, medicao: medicaoRaioV2[d] ?? null })));
    await atualizar(exec, estudoId, { medidas: { dentes: medidas, arcada: { triangulosStl: mal.n, entradaSha256: stl.sha256 }, lentes: conferencias, receitas, justificativaIa2: avaliacaoJustificativa, medicaoRaioV2 } });
    const ia3 = await chamarPapel(deps, campanhaId, p.empresaId, "auditoria", usuarioAuditoria(medidas, conferencias, receitas, legendas, JSON.stringify(resumoMedicao)), [...imgsFotos, imgVista, { id: "mapa-espessura", mime: "image/png", bytes: mapa.png }, { id: "corte-11", mime: "image/png", bytes: c11.png }, { id: "corte-21", mime: "image/png", bytes: c21.png }], recibos, gravar);
    await atualizar(exec, estudoId, { ia3, chamadas: recibos, custo: somaCusto(recibos) }); // resposta paga gravada ANTES de montar arquivos/PDF: nunca se perde por falha posterior
    const custo = somaCusto(recibos);
    // ---- gravação por DATA na ficha (registros NOVOS; o original nunca é tocado)
    const data = brtISODate(agora), sufixo = `estudo-${numero}-${data}`, grupo = `estudo-real-${numero}-${data}`;
    const salvar = async (nome: string, bytes: Buffer, categoria: string, papel: string, notas: string) => (await registrarExame(exec, deps.armazenamento, p.empresaId, { clientId: p.clientId, nomeArquivo: nome, bytes, categoria, nomeOrigem: "estudo-real-e1", grupoImportacao: grupo, dataExame: data, papel, notas: `${notas} Registrado por: ${p.criadoPor}.`, criadoPor: null })).id;
    const arquivos: Record<string, number> = {};
    // No refino, lente com bytes idênticos a um arquivo já registrado da ficha NÃO é gravada de novo (o slot aponta o mesmo arquivo).
    const salvarLente = async (nome: string, bytes: Buffer, papel: string, notas: string) => { if (ant) { const ja = (await exec(sql`SELECT id FROM odonto_exames WHERE empresa_id = ${p.empresaId} AND client_id = ${p.clientId} AND sha256 = ${sha(bytes)} AND categoria = 'scan' ORDER BY id LIMIT 1`)).rows[0]; if (ja) return Number(ja.id); } return salvar(nome, bytes, "scan", papel, notas); };
    arquivos.lente11Stl = await salvarLente(`lente-11-${sufixo}.stl`, lentes[0]!.stl, "LENTE PROPOSTA 11", `Casca fechada sobre a face vestibular real do 11 (estudo ${numero}); estudo, não fabricação.`);
    arquivos.lente21Stl = await salvarLente(`lente-21-${sufixo}.stl`, lentes[1]!.stl, "LENTE PROPOSTA 21", `Casca fechada sobre a face vestibular real do 21 (estudo ${numero}); estudo, não fabricação.`);
    arquivos.mapaEspessura = await salvar(`mapa-espessura-${sufixo}.png`, mapa.png, "report", "MAPA DE VISIBILIDADE (RECEITA)", mapa.legenda);
    arquivos.corte11 = await salvar(`corte-11-${sufixo}.png`, c11.png, "report", "CORTE 11", c11.legenda);
    arquivos.corte21 = await salvar(`corte-21-${sufixo}.png`, c21.png, "report", "CORTE 21", c21.legenda);
    const entradas = [...fotos.map((x) => ({ nome: x.nome, sha256: x.sha256 })), { nome: vista.nome, sha256: vista.sha256 }, { nome: stl.nome, sha256: stl.sha256 }];
    const pdf = await montarRelatorioPdf({ numero, dataHora: brtDateTime(agora), clienteNome: String(cli.name), clinica: String(emp?.nome ?? ""), medidas, conferencias, ia1, ia2, ia3, recibos, custoUsd: custo, entradas, imagens: [mapa.png, c11.png, c21.png], legendas: [mapa.legenda, c11.legenda, c21.legenda], medicao: resumoMedicao });
    arquivos.relatorioPdf = await salvar(`estudo-3-ias-${sufixo}.pdf`, pdf, "report", "RELATORIO DO ESTUDO", `Relatório do estudo ${numero} com as 3 IAs (${brtDisplayDate(agora)}).`);
    let cofreItemId: number | null = null;
    if (deps.salvarCofre) {
      const caminho = await deps.salvarCofre(p.clientId, `estudo-3-ias-${sufixo}.pdf`, pdf);
      cofreItemId = Number((await exec(sql`INSERT INTO paxcare_cofre_itens (client_id, tipo, titulo, data_ref, notas, arquivo, arquivo_tipo, arquivo_nome) VALUES (${p.clientId}, 'documento', ${`Estudo odontológico com 3 IAs nº ${numero} - ${brtDisplayDate(agora)}`}, ${data}::date, ${`Parecer da auditoria: ${(ia3 as { parecer: string }).parecer}. Estimativa de engenharia; a decisão final é do dentista.`}, ${caminho}, 'application/pdf', ${`estudo-3-ias-${sufixo}.pdf`}) RETURNING id`)).rows[0]!.id);
    }
    await atualizar(exec, estudoId, { estado: "consolidado", motivo: null, ia3, chamadas: recibos, custo, parecer: (ia3 as { parecer: string }).parecer, arquivos, cofreItemId });
    return { estudoId, numero, estado: "consolidado", motivo: null, custoUsd: custo, reservadoNaoLiquidadoUsd: somaReservadoNaoLiquidado(recibos), parecer: (ia3 as { parecer: string }).parecer, arquivos, recibos };
  } catch (e) {
    const estado = e instanceof ParadaEstudo ? e.estado : "falhou", motivo = e instanceof Error ? e.message.slice(0, 500) : String(e);
    await atualizar(exec, estudoId, { estado, motivo, chamadas: recibos, custo: somaCusto(recibos) });
    return { estudoId, numero, estado, motivo, custoUsd: somaCusto(recibos), reservadoNaoLiquidadoUsd: somaReservadoNaoLiquidado(recibos), parecer: null, arquivos: {}, recibos };
  } finally {
    if (campanhaId !== null) await desligarCampanha(exec, campanhaId, `estudo real ${numero} encerrado: campanha desligada ao final da execução`);
  }
}
/** Extrai upper.stl do ZIP original (somente leitura) — usado só pelo script de execução. */
export function extrairUpperDoZip(caminhoZip: string): Buffer { return execFileSync("unzip", ["-p", caminhoZip, "upper.stl"], { maxBuffer: 64 * 1024 * 1024 }); }
