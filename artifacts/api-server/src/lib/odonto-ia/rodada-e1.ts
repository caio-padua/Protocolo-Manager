// PX-E1-24F: RODADA de 3 inferências (visão -> projeto -> auditoria) com serviço real por papel, reserva ANTES da rede, recibo por chamada e limite de custo AUTORIZADO.
//
// Garantias (cada uma tem teste):
//   escopo        clínica, ordem, dente e revisão nascem no SERVIDOR (sessão + banco); o corpo da requisição nunca os define;
//   reserva       a chamada é gravada como "reservada" e o limite de custo é debitado de forma atômica ANTES de qualquer rede; nenhuma transação fica aberta durante a chamada;
//   recibo        modelo pedido e resolvido, uso em tokens, latência, hashes e status ficam gravados mesmo quando a chamada falha (recibo parcial);
//   incerteza     timeout ou queda depois do envio vira "incerta": nunca reenvia no escuro, só uma reconciliação explícita libera nova tentativa;
//   duas abas     índice único parcial: no máximo UMA tentativa viva por papel; a segunda aba encontra a primeira e não duplica;
//   edição        entrada idêntica (mesmo hash) reaproveita a chamada concluída; só o que depende da mudança é refeito;
//   dublê         só entra por injeção explícita (testes/ensaio offline), marcado duble=true em todo registro; falha de serviço real NUNCA cai em dublê;
//   limite        sem limite ativo cadastrado = BLOQUEADO (padrão). O código não inventa limite, não compra crédito e não debita dentista.
import { sql } from "drizzle-orm";
import { ErroOdonto, type Executor } from "../odonto/odonto-servico";
import { hashDe } from "../odonto/manifesto-tipos";
import { logAiUsage } from "../ai-central";
import { CONTRATOS, PAPEIS_IA, VERSAO_CONTRATO_IA, executarIA, type PapelIA, type Provedor } from "./contratos";
import { ErroTransporte, ambienteIA, classificarOrigem, integracaoPresente, transporteReal, type ImagemIA, type RespostaTransporte, type ServicoIA, type Transporte } from "./transportes";
import { piorCustoUsd } from "./orcamento-e1";
import { compararRevisoesPorDente, hashDoEnvelope, type Anexo, type DecisaoDente, type PacoteVisual } from "./canal-visual-e1";
import { createHash } from "node:crypto";
import { CAMPO_RECONSTRUIDO, gravarVinculos, reconstruirParaAuditoria, vinculosDe } from "./reconstrucao-peca-e1";
import { CAMPO_POR_REGIAO } from "../odonto-4d/ajuste";

export interface DepsRodada {
  exec: Executor;
  /** SÓ para ensaio offline e testes. Presente = TODA chamada é dublê declarado (duble=true). Ausente = serviço real. */
  transporteDuble?: (servico: ServicoIA) => Transporte;
  /** SÓ para ensaio offline contra servidor LOCAL declarado (testes). A rota nunca liga isto. Chamada local é gravada como origem local_declarado e NUNCA torna a rodada "real". */
  permitirOrigemLocal?: boolean;
  /** SÓ para teste: gerador alternativo dos 8 arquivos da peça (prova que arquivo servido diferente do pedido é recusado). */
  geradorArquivosDuble?: (c: string, f: number, v: import("./canal-visual-e1").VarianteVisual) => import("./canal-visual-e1").ArquivosDente;
}
export type ModoRodada = "real" | "local_declarado" | "duble";
export interface PedidoRodada { empresaId: number; profissionalId: number | null; casoChave: string; fdi: number; pacote: PacoteVisual; testeCego?: boolean }
export interface ChamadaResumo {
  id: number; papel: PapelIA; tentativa: number; estado: string; servico: string; modeloPedido: string; modeloResolvido: string | null; duble: boolean; testeCego: boolean;
  recibo: string | null; tokensEntrada: number | null; tokensSaida: number | null; latenciaMs: number | null; custoUsd: number | null; motivo: string | null; reaproveitada: boolean;
  origemTipo: string | null; destino: string | null; reaproveitadaDe: number | null; reciboHash: string | null;
}
export type EstadoRodada = "consolidada" | "em_andamento" | "bloqueada" | "incerta" | "falhou" | "preservada_anterior";
export interface ResultadoRodada {
  estado: EstadoRodada; rodadaId: number; revisao: number; nova: boolean; real: boolean; modo: ModoRodada | null; motivo: string | null;
  chamadas: ChamadaResumo[]; compartilhaModelo: boolean; decisaoPorDente: DecisaoDente[] | null;
}

const ORDEM: readonly PapelIA[] = ["visao", "projeto", "auditoria"];
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
const resumirRecibo = (r: string | null) => (r ? (r.length > 14 ? `${r.slice(0, 6)}...${r.slice(-4)}` : r) : null);

// ---------- instruções FIXAS (o teste cego depende de elas nunca mudarem entre rodadas) ----------
export const INSTRUCOES_FIXAS: Readonly<Record<PapelIA, string>> = {
  visao: "Você é a IA 1 (visão) de um fluxo odontológico SINTÉTICO. Descreva em 2D normalizado (0 a 1) os segmentos visíveis nas imagens recebidas. Marque origem observado só para o que aparece nos pixels. Liste em naoVisto os dentes que não consegue ver. Nunca devolva coordenadas 3D, nunca identifique pessoas. Responda SOMENTE com um objeto JSON válido, sem markdown.",
  projeto: "Você é a IA 2 (projeto). Com a segmentação e as medidas recebidas, proponha a receita em milímetros dentro do vocabulário do contrato. Cada medida citada na justificativa precisa existir na receita. Você não escreve malha 3D e não libera fabricação. Responda SOMENTE com um objeto JSON válido, sem markdown.",
  auditoria: "Você é a IA 3 (auditoria), independente do projeto. Compare as imagens originais, as reprojeções da peça e as medidas. Aponte achados com evidência textual; se a imagem não oferece evidência confiável (ruído, oclusão), ABSTENHA-SE: devolva um único achado de severidade info cuja descrição começa com 'Abstenção:'. Se a localização do defeito mudou entre as imagens e o projeto, aponte o dente correto. Você nunca libera fabricação. Responda SOMENTE com um objeto JSON válido, sem markdown.",
};
const esquemaSaida = (papel: PapelIA) => JSON.stringify(Object.values(CONTRATOS[papel]).map((c) => ({ saida: c.saida, naoFaz: c.naoFaz })));

/** Contexto que o SERVIDOR declara ao modelo: dentes permitidos (escopo da ordem) e a lista ORDENADA das imagens realmente anexadas. Nada aqui vem do corpo da requisição. */
export interface ContextoContrato { fdis?: readonly number[]; imagens?: ReadonlyArray<{ id: string; tipo: string }> }
const lista = (v: readonly (number | string)[]) => v.join(", ");
const LIM_INCISAL = Object.values(CAMPO_POR_REGIAO).find((d) => d?.campo === CAMPO_RECONSTRUIDO)!;
const num = (n: number) => String(n).replace(".", ",");
/** FORMATO EXATO da saída de cada papel: nomes de campos, tipos, enums, faixas e regras de validação do servidor. Só descreve o formato: não sugere valor, dente nem resultado. */
export function contratoExato(papel: PapelIA, ctx: ContextoContrato = {}): string {
  const fdis = ctx.fdis?.length ? lista(ctx.fdis) : "os dentes informados na ENTRADA";
  const imagens = ctx.imagens?.length ? `IMAGENS ANEXADAS, NESTA ORDEM (a imagem de número N é a N-ésima da lista):\n${ctx.imagens.map((x, i) => `${i + 1}. ${x.id} (${x.tipo})`).join("\n")}\n\n` : "";
  if (papel === "visao") return `${imagens}FORMATO EXATO DA SAÍDA (objeto JSON único; qualquer campo fora desta lista é recusado):
{"versaoContrato": 1, "papel": "visao",
 "segmentos": [{"fdi": <inteiro, um de: ${fdis}>, "tipo": "dente" | "gengiva" | "papila", "confianca": <número de 0 a 1>, "origem": "observado" | "inferido", "vista": "<id exato de uma das imagens anexadas>", "caixa2d": {"x": <0 a 1>, "y": <0 a 1>, "largura": <0 a 1>, "altura": <0 a 1>}}],
 "naoVisto": [<inteiros FDI, entre ${fdis}, que você não consegue ver; lista vazia se vê todos>]}
REGRAS: coordenadas normalizadas (0 a 1) com x + largura <= 1 e y + altura <= 1; para gengiva ou papila use o FDI do dente vizinho da lista; "inferido" só para o que não aparece nos pixels; nenhum outro FDI além de ${fdis} é aceito; nenhuma coordenada 3D.`;
  if (papel === "projeto") return `FORMATO EXATO DA SAÍDA (objeto JSON único; qualquer campo fora desta lista é recusado):
{"versaoContrato": 1, "papel": "projeto",
 "propostas": [{"fdi": <inteiro, um de: ${fdis}; no máximo UMA proposta por dente>, "confiancaDeclarada": <inteiro de 0 a 100>, "justificativa": "<texto de 1 a 400 caracteres>", "receita": [{"campo": "${CAMPO_RECONSTRUIDO}", "valorMm": <número>, "unidade": "mm"}]}]}
ÚNICO CAMPO QUE O MOTOR MATERIALIZA NA PEÇA: "${CAMPO_RECONSTRUIDO}" (espessura incisal, altura da lente), unidade "mm", faixa efetiva de ${num(LIM_INCISAL.minMm)} a ${num(LIM_INCISAL.maxMm)} mm (valor fora da faixa é recusado). Cada proposta traz a receita com esse campo uma única vez. Use o nome do campo exatamente como escrito; outros nomes (como margemDistalMm, espessuraCervicalMm ou espessuraMeioMm) existem no vocabulário geral mas NÃO são materializados: a rodada seria bloqueada antes da auditoria.
REGRAS: pode propor para um, vários ou todos os dentes de ${fdis}; dente sem proposta permanece como está; toda medida em mm escrita na justificativa precisa ser igual a um valor da receita do mesmo dente; não escreva coordenadas, malha ou liberação de fabricação.`;
  return `${imagens}FORMATO EXATO DA SAÍDA (objeto JSON único; qualquer campo fora desta lista é recusado):
{"versaoContrato": 1, "papel": "auditoria", "parecer": "sem_ressalva" | "com_ressalva" | "recomenda_nao_seguir",
 "achados": [{"fdi": <inteiro, um de: ${fdis}>, "severidade": "info" | "atencao" | "bloqueio", "descricao": "<texto de 1 a 400 caracteres>", "evidencia": ["<texto de 1 a 200 caracteres>", ...]}]}
REGRAS: "achados" pode ser lista vazia; todo achado tem ao menos um item em "evidencia" (achado sem evidência é recusado); qualquer achado "bloqueio" exige parecer "recomenda_nao_seguir"; parecer "sem_ressalva" só é aceito se todos os achados forem "info"; você pode apontar qualquer dente de ${fdis}, inclusive um dente sem proposta; "parecer" é sempre obrigatório, mesmo na abstenção; nenhuma palavra de liberação ou aprovação de fabricação como campo.`;
}

/** O que o MODELO enxerga: nenhum hash (de imagem, de saída ou de entrada) e nenhum identificador de variante. Hashes e validações ficam só no servidor. */
function semHashes(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(semHashes);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => !/sha256|hash/i.test(k)).map(([k, x]) => [k, semHashes(x)]));
  return v;
}
export function montarUsuario(papel: PapelIA, entrada: unknown, extras: unknown, ctx?: ContextoContrato): string {
  const vista = papel === "auditoria" ? { ...(entrada as object), projeto: semJustificativa((entrada as { projeto?: unknown }).projeto) } : entrada;
  return `ENTRADA (contrato v${VERSAO_CONTRATO_IA}):\n${JSON.stringify(semHashes(vista))}\n\nEVIDÊNCIAS LOCAIS:\n${JSON.stringify(semHashes(extras))}\n\nCONTRATO DE SAÍDA:\n${esquemaSaida(papel)}${ctx ? `\n\n${contratoExato(papel, ctx)}` : ""}`;
}
function semJustificativa(projeto: unknown): unknown {
  if (!projeto || typeof projeto !== "object") return projeto;
  const p = structuredClone(projeto) as { propostas?: Array<Record<string, unknown>> };
  if (Array.isArray(p.propostas)) for (const x of p.propostas) delete x.justificativa;
  return p;
}
interface Contexto { resposta: RespostaTransporte | null; erro: unknown; latenciaMs: number | null }
const paraImagens = (a: readonly Anexo[]): ImagemIA[] => a.map((x) => ({ mime: x.mime, base64: x.bytes.toString("base64") }));
const rotularImagens = (a: readonly Anexo[], tipo: string) => a.map((x) => ({ id: x.id, tipo }));
function extrasDe(papel: PapelIA, p: PacoteVisual): { extras: unknown; anexos: Anexo[]; imagens: Array<{ id: string; tipo: string }> } {
  if (papel === "visao") return { extras: { pose: p.pose, parametros: p.parametros }, anexos: p.vistas, imagens: rotularImagens(p.vistas, "vista fotográfica") };
  if (papel === "projeto") return { extras: { medidas: p.medidas, parametros: p.parametros }, anexos: [], imagens: [] };
  // auditor independente: originais + reprojeções + medidas; a justificativa do projeto é removida da entrada (ver montarProvedor)
  // PX-E1-24H: as medidas e as imagens da peça vêm da peça RECONSTRUÍDA e REABERTA depois da receita da IA 2 (ver reconstrucao-peca-e1.ts), nunca do texto da receita
  const mapas = p.mapas ?? [];
  return { extras: { medidas: p.medidas, imagensOriginais: p.vistas.map((v) => v.id), reprojecoes: p.reprojecoes.map((v) => v.id), ...(mapas.length ? { mapasDaPeca: mapas.map((v) => v.id), legendaDosMapas: "profundidade-N: vista de cima da peça do dente N, pose e janela comuns (0 = vazio; 255 = topo da janela de 4 mm). corte-N: seção no meio do dente N, janela fixa de 4 mm." } : {}), justificativaDoProjeto: "não fornecida ao auditor" }, anexos: [...p.vistas, ...p.reprojecoes, ...mapas] , imagens: [...rotularImagens(p.vistas, "imagem original"), ...rotularImagens(p.reprojecoes, "reprojeção da peça reconstruída"), ...rotularImagens(mapas, "mapa de profundidade ou corte da peça")] };
}
function extrairJson(texto: string): unknown {
  let s = texto.trim();
  const f = s.match(/```(?:json)?\s*([\s\S]*?)```/i); if (f) s = f[1]!.trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("resposta sem objeto JSON");
  return JSON.parse(s.slice(a, b + 1));
}
function montarProvedor(args: { papel: PapelIA; servico: ServicoIA; modelo: string; maxTokens: number; timeoutMs: number; empresaId: number; transporte: Transporte; duble: boolean; extras: unknown; anexos: Anexo[]; ctx: Contexto; bytesMax: number; contrato: ContextoContrato }): Provedor {
  const { papel, ctx } = args;
  const fn = (async (entrada: unknown) => {
    const t0 = Date.now(), ac = new AbortController(), timer = setTimeout(() => ac.abort(), args.timeoutMs);
    const usuario = montarUsuario(papel, entrada, args.extras, args.contrato);
    try {
      // guarda do pior caso: o texto realmente enviado nunca passa do que foi reservado (senão nada sai)
      if (Buffer.byteLength(INSTRUCOES_FIXAS[papel], "utf8") + Buffer.byteLength(usuario, "utf8") > args.bytesMax) throw new ErroTransporte("texto acima do pior caso reservado: nada foi enviado", true);
      const r = await args.transporte({ empresaId: args.empresaId, modelo: args.modelo, sistema: INSTRUCOES_FIXAS[papel], usuario, imagens: paraImagens(args.anexos), maxTokens: args.maxTokens, sinal: ac.signal });
      ctx.resposta = r; ctx.latenciaMs = Date.now() - t0; (fn as Provedor).modelo = r.modeloResolvido;
      return extrairJson(r.texto);
    } catch (e) {
      if (!ctx.resposta) { ctx.erro = e; ctx.latenciaMs = Date.now() - t0; }
      throw e;
    } finally { clearTimeout(timer); }
  }) as Provedor;
  fn.identificacao = `${args.servico}${args.duble ? ":duble" : ""}`; fn.duble = args.duble; fn.modelo = args.modelo;
  return fn;
}

// ---------- escopo e configuração (tudo vem do servidor) ----------
export async function lerEscopo(exec: Executor, empresaId: number, casoChave: string, fdi: number): Promise<number[]> {
  const c = await exec(sql`SELECT id FROM protetico_casos WHERE clinica_empresa_id = ${empresaId} AND ordem_ref = ${casoChave} ORDER BY id`);
  if (!c.rows[0]) throw new ErroOdonto(404, "Ordem não encontrada nesta clínica.");
  if (c.rows.length > 1) throw new ErroOdonto(409, "A ordem foi enviada a mais de um laboratório: não há um único escopo para a rodada.");
  const p = await exec(sql`SELECT DISTINCT fdi FROM protetico_caso_pecas WHERE caso_id = ${Number(c.rows[0].id)} ORDER BY fdi`);
  const fdis = p.rows.map((x) => Number(x.fdi));
  if (!fdis.includes(fdi)) throw new ErroOdonto(400, `O dente ${fdi} não faz parte da ordem ${casoChave} (dentes da ordem: ${fdis.join(", ") || "nenhum"}).`);
  return fdis;
}
interface Config { servico: ServicoIA; modelo: string; precoIn: number | null; precoOut: number | null; maxTokens: number; timeoutMs: number; precoFonte: string | null; precoVerificadoEm: string | null }
async function lerConfig(exec: Executor, papel: PapelIA): Promise<Config | null> {
  const r = await exec(sql`SELECT servico, modelo, preco_entrada_usd_por_mtok::float8 AS pi, preco_saida_usd_por_mtok::float8 AS po, max_tokens_saida, timeout_ms, to_jsonb(odonto_ia_config) ->> 'preco_fonte' AS pf, to_jsonb(odonto_ia_config) ->> 'preco_verificado_em' AS pv FROM odonto_ia_config WHERE papel = ${papel} AND ativo`);
  const x = r.rows[0]; if (!x) return null;
  return { servico: x.servico as ServicoIA, modelo: String(x.modelo), precoIn: x.pi === null ? null : Number(x.pi), precoOut: x.po === null ? null : Number(x.po), maxTokens: Number(x.max_tokens_saida), timeoutMs: Number(x.timeout_ms), precoFonte: x.pf ?? null, precoVerificadoEm: x.pv ?? null };
}
const custoDe = (c: Config, r: RespostaTransporte | null): number | null => (r && r.tokensEntrada !== null && r.tokensSaida !== null && c.precoIn !== null && c.precoOut !== null ? (r.tokensEntrada * c.precoIn + r.tokensSaida * c.precoOut) / 1e6 : null);

// ---------- rodada ----------
async function abrirRodada(exec: Executor, p: PedidoRodada, identidadeSha: string, identidade: unknown, modo: ModoRodada, entradas: unknown, metricas: unknown): Promise<{ r: any; nova: boolean }> {
  for (let i = 0; i < 5; i++) {
    const ins = await exec(sql`INSERT INTO odonto_ia_rodadas (empresa_id, caso_chave, fdi, revisao, envelope_sha256, entradas_sha256, metricas, criado_por, modo, identidade)
      SELECT ${p.empresaId}, ${p.casoChave}, ${p.fdi}, COALESCE(max(r.revisao), 0) + 1, ${identidadeSha}, ${JSON.stringify(entradas)}::jsonb, ${JSON.stringify(metricas)}::jsonb, ${p.profissionalId}, ${modo}, ${JSON.stringify(identidade)}::jsonb
      FROM (SELECT 1) u LEFT JOIN odonto_ia_rodadas r ON r.empresa_id = ${p.empresaId} AND r.caso_chave = ${p.casoChave} AND r.fdi = ${p.fdi}
      ON CONFLICT DO NOTHING RETURNING *`);
    if (ins.rows[0]) return { r: ins.rows[0], nova: true };
    const ex = await exec(sql`SELECT * FROM odonto_ia_rodadas WHERE empresa_id = ${p.empresaId} AND caso_chave = ${p.casoChave} AND fdi = ${p.fdi} AND envelope_sha256 = ${identidadeSha}`);
    if (ex.rows[0]) return { r: ex.rows[0], nova: false };
  }
  throw new ErroOdonto(409, "Outra rodada deste dente foi aberta ao mesmo tempo. Tente de novo.");
}
async function bloquearPeloVinculo(exec: Executor, p: PedidoRodada, rodadaId: number, motivo: string, pronto: (e: EstadoRodada, m: string | null) => Promise<ResultadoRodada>): Promise<ResultadoRodada> {
  const m = motivo.slice(0, 500);
  await exec(sql`UPDATE odonto_ia_rodadas SET estado = 'bloqueada', motivo = ${m} WHERE id = ${rodadaId} AND empresa_id = ${p.empresaId} AND estado = 'aberta'`);
  return pronto("falhou", m);
}
/** Devolve a reserva NÃO USADA. Campanha: sai de `reservado` (nada vira `pago`). Limite da clínica: como no 24F. Dublê: nada a devolver. */
async function devolverReserva(exec: Executor, empresaId: number, reservado: number, duble: boolean, campanhaId: number | null = null, nadaSaiu = false): Promise<void> {
  if (duble || !(reservado > 0)) return;
  if (campanhaId !== null) { await exec(sql`UPDATE odonto_ia_campanhas SET reservado_usd = GREATEST(0, reservado_usd - ${reservado}), chamadas_reservadas = GREATEST(0, chamadas_reservadas - ${nadaSaiu ? 1 : 0}) WHERE id = ${campanhaId} AND empresa_id = ${empresaId}`); return; }
  await exec(sql`UPDATE odonto_ia_limites SET usado_usd = GREATEST(0, usado_usd - ${reservado}), chamadas_usadas = GREATEST(0, chamadas_usadas - 1) WHERE empresa_id = ${empresaId}`);
}
/** Varredura de pendências: reserva abandonada antes do envio vira "falhou" (nada saiu); envio sem resposta registrada vira "incerta" (pode ter saído; a reserva PERMANECE). */
async function varrer(exec: Executor, empresaId: number, rodadaId: number): Promise<void> {
  const a = await exec(sql`UPDATE odonto_ia_chamadas SET estado = 'falhou', motivo = 'reserva abandonada antes do envio: nada foi enviado'
    WHERE rodada_id = ${rodadaId} AND empresa_id = ${empresaId} AND estado = 'reservada' AND reservada_em < now() - interval '120 seconds' RETURNING custo_reservado_usd::float8 AS r, duble, campanha_id`);
  for (const x of a.rows) await devolverReserva(exec, empresaId, Number(x.r), Boolean(x.duble), x.campanha_id === null ? null : Number(x.campanha_id), true);
  await exec(sql`UPDATE odonto_ia_chamadas c SET estado = 'incerta', motivo = 'enviada sem resposta registrada: conferir com o serviço antes de qualquer novo envio'
    WHERE c.rodada_id = ${rodadaId} AND c.empresa_id = ${empresaId} AND c.estado = 'enviada'
      AND c.enviada_em < now() - ((SELECT COALESCE(max(cf.timeout_ms), 90000) FROM odonto_ia_config cf WHERE cf.papel = c.papel) / 1000.0 + 30) * interval '1 second'`);
}
const VIVAS = ["reservada", "enviada", "incerta", "concluida", "reconciliada"];
async function chamadasDe(exec: Executor, empresaId: number, rodadaId: number): Promise<ChamadaResumo[]> {
  const r = await exec(sql`SELECT * FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND empresa_id = ${empresaId} ORDER BY id`);
  return r.rows.map((x) => ({
    id: Number(x.id), papel: x.papel as PapelIA, tentativa: Number(x.tentativa), estado: String(x.estado), servico: String(x.servico), modeloPedido: String(x.modelo_pedido), modeloResolvido: x.modelo_resolvido ?? null,
    duble: Boolean(x.duble), testeCego: Boolean(x.teste_cego), recibo: resumirRecibo(x.recibo_id ?? null), tokensEntrada: x.tokens_entrada === null ? null : Number(x.tokens_entrada), tokensSaida: x.tokens_saida === null ? null : Number(x.tokens_saida),
    latenciaMs: x.latencia_ms === null ? null : Number(x.latencia_ms), custoUsd: x.custo_usd === null ? null : Number(x.custo_usd), motivo: x.motivo ?? null, reaproveitada: x.reaproveitada_de !== null && x.reaproveitada_de !== undefined,
    origemTipo: x.origem_tipo ?? null, destino: x.destino ?? null, reaproveitadaDe: x.reaproveitada_de === null || x.reaproveitada_de === undefined ? null : Number(x.reaproveitada_de), reciboHash: x.recibo_sha256 ? `${String(x.recibo_sha256).slice(0, 8)}...` : null,
  }));
}

type SaidaPapel = { estado: "ok"; saida: Record<string, unknown>; chamadaId: number } | { estado: "parou"; como: Exclude<EstadoRodada, "consolidada" | "preservada_anterior">; motivo: string };

async function executarPapel(deps: DepsRodada, p: PedidoRodada, rodada: any, papel: PapelIA, fdisOrdem: number[], anterior: Record<string, unknown>): Promise<SaidaPapel> {
  const { exec } = deps, duble = !!deps.transporteDuble, rodadaId = Number(rodada.id);
  // 1) já existe tentativa viva para este papel? (outra aba, ou execução anterior desta rodada)
  const viva = (await exec(sql`SELECT id, estado FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND papel = ${papel} AND estado IN ('reservada', 'enviada', 'incerta', 'concluida', 'reconciliada')`)).rows[0];
  if (viva?.estado === "concluida" || viva?.estado === "reconciliada") {
    const s = (await exec(sql`SELECT saida FROM odonto_ia_saidas WHERE chamada_id = ${Number(viva.id)} AND empresa_id = ${p.empresaId}`)).rows[0];
    if (s) return { estado: "ok", saida: s.saida as Record<string, unknown>, chamadaId: Number(viva.id) };
    return { estado: "parou", como: "falhou", motivo: `chamada ${papel} concluída sem saída gravada: inconsistência` };
  }
  if (viva?.estado === "incerta") return { estado: "parou", como: "incerta", motivo: `A chamada de ${papel} está INCERTA (sem resposta confirmada). Nada será reenviado até a reconciliação explícita.` };
  if (viva) return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} já está em andamento (outra aba ou execução).` };

  // 2) entrada do papel, montada no servidor a partir da saída anterior da MESMA rodada
  const base = { versaoContrato: VERSAO_CONTRATO_IA, casoChave: p.casoChave, sintetico: true };
  const entrada = papel === "visao" ? { ...base, vistas: p.pacote.vistas.map((v) => ({ id: v.id, sha256: v.sha256, formato: v.formato })) }
    : papel === "projeto" ? { ...base, dentes: fdisOrdem, segmentacao: anterior.visao }
    : { ...base, projeto: anterior.projeto };
  const { extras, anexos, imagens } = extrasDe(papel, p.pacote);
  const contrato: ContextoContrato = { fdis: fdisOrdem, imagens };
  const cfg = await lerConfig(exec, papel);
  // origem EFETIVA da chamada: dublê injetado, origem oficial (lista fechada por ambiente), local declarado (só ensaio offline) ou não autorizada
  const origem = duble ? { tipo: "duble" as const, destino: null as string | null, loopback: false } : cfg ? classificarOrigem(cfg.servico) : { tipo: "ausente" as const, destino: null, loopback: false };
  const origemTipo: string = duble ? "duble" : origem.tipo === "oficial" ? "oficial" : origem.tipo === "nao_oficial" && deps.permitirOrigemLocal && origem.loopback ? "local_declarado" : origem.tipo;
  const entradaSha = hashDe({ entrada, extras, anexos: anexos.map((a) => a.sha256), instrucoes: sha(INSTRUCOES_FIXAS[papel]), formatoExato: sha(contratoExato(papel, contrato)), contrato: VERSAO_CONTRATO_IA, servico: cfg?.servico ?? null, modelo: cfg?.modelo ?? null, maxTokens: cfg?.maxTokens ?? null, origemTipo });
  const origemHash = papel === "projeto" ? hashDe((entrada as { segmentacao: unknown }).segmentacao) : papel === "auditoria" ? hashDe((entrada as { projeto: unknown }).projeto) : null;
  const registrarBloqueio = async (motivo: string): Promise<SaidaPapel> => {
    const u = (await exec(sql`SELECT estado, motivo FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND papel = ${papel} ORDER BY tentativa DESC LIMIT 1`)).rows[0];
    if (!(u?.estado === "bloqueada" && u.motivo === motivo)) {
      await exec(sql`INSERT INTO odonto_ia_chamadas (rodada_id, empresa_id, papel, tentativa, estado, servico, modelo_pedido, duble, teste_cego, entrada_sha256, origem_sha256, motivo, origem_tipo, destino)
        SELECT ${rodadaId}, ${p.empresaId}, ${papel}, COALESCE(max(tentativa), 0) + 1, 'bloqueada', ${cfg?.servico ?? "não configurado"}, ${cfg?.modelo ?? "não configurado"}, ${duble}, ${p.testeCego === true}, ${entradaSha}, ${origemHash}, ${motivo}, ${origemTipo}, ${origem.destino}
        FROM (SELECT 1) u LEFT JOIN odonto_ia_chamadas c ON c.rodada_id = ${rodadaId} AND c.papel = ${papel}`);
    }
    return { estado: "parou", como: "bloqueada", motivo };
  };
  if (!cfg) return registrarBloqueio(`Nenhum serviço de IA configurado para o papel ${papel} (odonto_ia_config). Nada foi enviado.`);

  // 3) reaproveitamento: mesma entrada, mesmo modelo, mesmo modo, mesmo dente/ordem
  const ant = (await exec(sql`SELECT c.id FROM odonto_ia_chamadas c JOIN odonto_ia_rodadas r ON r.id = c.rodada_id AND r.empresa_id = c.empresa_id
    WHERE c.empresa_id = ${p.empresaId} AND r.caso_chave = ${p.casoChave} AND r.fdi = ${p.fdi} AND c.papel = ${papel} AND c.entrada_sha256 = ${entradaSha} AND c.modelo_pedido = ${cfg.modelo}
      AND c.duble = ${duble} AND c.servico = ${cfg.servico} AND c.origem_tipo = ${origemTipo} AND c.reaproveitada_de IS NULL
      AND (c.origem_tipo <> 'oficial' OR (c.recibo_id IS NOT NULL AND c.recibo_sha256 IS NOT NULL AND c.modelo_resolvido IS NOT NULL))
      AND c.estado IN ('concluida', 'reconciliada') AND c.rodada_id <> ${rodadaId} ORDER BY c.id DESC LIMIT 1`)).rows[0];
  if (ant) {
    const r = await exec(sql`WITH nova AS (
        INSERT INTO odonto_ia_chamadas (rodada_id, empresa_id, papel, tentativa, estado, servico, modelo_pedido, modelo_resolvido, duble, teste_cego, entrada_sha256, origem_sha256, saida_sha256, recibo_id, recibo_sha256, tokens_entrada, tokens_saida, latencia_ms, custo_usd, motivo, concluida_em, origem_tipo, destino, reaproveitada_de)
        SELECT ${rodadaId}, o.empresa_id, o.papel, (SELECT COALESCE(max(tentativa), 0) + 1 FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND papel = ${papel}), 'concluida', o.servico, o.modelo_pedido, o.modelo_resolvido, o.duble, ${p.testeCego === true}, o.entrada_sha256, ${origemHash}, o.saida_sha256, o.recibo_id, o.recibo_sha256, o.tokens_entrada, o.tokens_saida, o.latencia_ms, 0,
          ${"reaproveitada da chamada " + Number(ant.id) + ": entrada idêntica (nenhuma chamada nova, custo zero)"}, now(), o.origem_tipo, o.destino, o.id
        FROM odonto_ia_chamadas o WHERE o.id = ${Number(ant.id)} ON CONFLICT DO NOTHING RETURNING id, empresa_id, papel)
      INSERT INTO odonto_ia_saidas (empresa_id, caso_chave, papel, saida, saida_sha256, provedor_identificacao, duble, fdis, entrada_sha256, contrato_versao, modelo, origem_sha256, rodada_id, chamada_id)
      SELECT s.empresa_id, s.caso_chave, s.papel, s.saida, s.saida_sha256, s.provedor_identificacao, s.duble, s.fdis, s.entrada_sha256, s.contrato_versao, s.modelo, ${origemHash}, ${rodadaId}, n.id
      FROM nova n JOIN odonto_ia_saidas s ON s.chamada_id = ${Number(ant.id)} RETURNING chamada_id, saida`);
    if (r.rows[0]) return { estado: "ok", saida: r.rows[0].saida as Record<string, unknown>, chamadaId: Number(r.rows[0].chamada_id) };
    return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} foi tomada por outra aba durante o reaproveitamento.` };
  }

  // 4) bloqueios ANTES de reservar
  if (!duble && !integracaoPresente(cfg.servico)) return registrarBloqueio(`Integração ${cfg.servico} ausente neste ambiente (papel ${papel}). Nada foi enviado e nenhum dublê foi usado no lugar.`);
  if (!duble && origemTipo !== "oficial" && origemTipo !== "local_declarado") return registrarBloqueio(`Destino de ${cfg.servico} (${origem.destino ?? "desconhecido"}) não é uma origem oficial autorizada para o ambiente ${ambienteIA()}: nada foi enviado e nenhum dublê foi usado no lugar.`);
  const fdisPapel = fdisOrdem; // o auditor pode apontar QUALQUER dente da ordem (defeito que mudou de lugar); o servidor ainda recusa dente fora da ordem
  const usuarioPrevio = montarUsuario(papel, entrada, extras, contrato);
  const bytesTexto = Buffer.byteLength(INSTRUCOES_FIXAS[papel], "utf8") + Buffer.byteLength(usuarioPrevio, "utf8");

  // 5) RESERVA (uma instrução atômica). Sem rede e sem transação aberta.
  //    dublê: sem custo. local_declarado: limite da clínica (24F). oficial: livro-caixa da CAMPANHA, pelo PIOR custo possível, ANTES da rede.
  let chamadaId: number, reservado = 0, campanhaId: number | null = null;
  if (duble) {
    const r = await exec(sql`INSERT INTO odonto_ia_chamadas (rodada_id, empresa_id, papel, tentativa, estado, servico, modelo_pedido, duble, teste_cego, entrada_sha256, origem_sha256, origem_tipo)
      SELECT ${rodadaId}, ${p.empresaId}, ${papel}, COALESCE(max(tentativa), 0) + 1, 'reservada', ${cfg.servico}, ${cfg.modelo}, true, ${p.testeCego === true}, ${entradaSha}, ${origemHash}, 'duble'
      FROM (SELECT 1) u LEFT JOIN odonto_ia_chamadas c ON c.rodada_id = ${rodadaId} AND c.papel = ${papel} ON CONFLICT DO NOTHING RETURNING id`);
    if (!r.rows[0]) return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} foi reservada por outra aba.` };
    chamadaId = Number(r.rows[0].id);
  } else if (origemTipo === "oficial") {
    const camp = (await exec(sql`SELECT id, ativo, preco_verificado_em, cota_verificada_em, cota_desconhecida_autorizada_em, cota_desconhecida_max_chamadas, chamadas_reservadas, bloqueio FROM odonto_ia_campanhas WHERE empresa_id = ${p.empresaId} AND ativo ORDER BY id DESC LIMIT 1`)).rows[0];
    if (!camp) return registrarBloqueio("Sem campanha de inferência AUTORIZADA e ativa para esta clínica (padrão: bloqueado). Nada foi enviado, nenhum crédito foi comprado e nenhum dublê foi usado no lugar.");
    // L10: cota verificada OU autorização explícita e restrita de tentativa limitada com cota desconhecida (a plataforma decide a disponibilidade; cota_verificada_em nunca é preenchida por isso)
    const cotaDesconhecidaOk = !camp.cota_verificada_em && !!camp.cota_desconhecida_autorizada_em && Number(camp.chamadas_reservadas) + 1 <= Number(camp.cota_desconhecida_max_chamadas);
    if (!camp.cota_verificada_em && !cotaDesconhecidaOk) return registrarBloqueio(camp.cota_desconhecida_autorizada_em ? `Autorização de cota desconhecida esgotada (${camp.chamadas_reservadas} de ${camp.cota_desconhecida_max_chamadas} chamadas). Nada foi enviado.` : "Cota de créditos NÃO verificada em fonte oficial: chamada oficial bloqueada. Nada foi enviado.");
    if (!camp.preco_verificado_em || !cfg.precoFonte || !cfg.precoVerificadoEm) return registrarBloqueio(`Preço do modelo ${cfg.modelo} não verificado em fonte oficial: sem pior custo estimável. Nada foi enviado.`);
    const pc = piorCustoUsd({ servico: cfg.servico, bytesTexto, imagens: anexos.length, maxTokensSaida: cfg.maxTokens, precoEntradaUsdMtok: cfg.precoIn, precoSaidaUsdMtok: cfg.precoOut });
    if (!pc.ok) return registrarBloqueio(`Pior custo não estimável: ${pc.motivo}. Nada foi enviado.`);
    const r = await exec(sql`WITH l AS (
        UPDATE odonto_ia_campanhas SET reservado_usd = reservado_usd + ${pc.usd}, chamadas_reservadas = chamadas_reservadas + 1
        WHERE id = ${Number(camp.id)} AND empresa_id = ${p.empresaId} AND ativo AND (cota_verificada_em IS NOT NULL OR (cota_desconhecida_autorizada_em IS NOT NULL AND chamadas_reservadas + 1 <= cota_desconhecida_max_chamadas)) AND pago_usd + reservado_usd + ${pc.usd} <= teto_total_usd
          -- L10: limites mais restritos da clínica (se existirem e ativos) também valem para a chamada oficial: custo máximo por chamada e quantidade de chamadas da campanha (contador na própria linha da campanha, seguro em corrida). Leitura apenas: a tabela de limites não é alterada.
          AND NOT EXISTS (SELECT 1 FROM odonto_ia_limites li WHERE li.empresa_id = ${p.empresaId} AND li.ativo
            AND (${pc.usd} > li.custo_max_chamada_usd OR odonto_ia_campanhas.chamadas_reservadas + 1 > li.teto_chamadas))
          AND NOT EXISTS (SELECT 1 FROM odonto_ia_chamadas v WHERE v.rodada_id = ${rodadaId} AND v.papel = ${papel} AND v.estado IN ('reservada', 'enviada', 'incerta', 'concluida', 'reconciliada'))
        RETURNING id),
      ins AS (
        INSERT INTO odonto_ia_chamadas (rodada_id, empresa_id, papel, tentativa, estado, servico, modelo_pedido, duble, teste_cego, entrada_sha256, origem_sha256, custo_reservado_usd, origem_tipo, destino, campanha_id)
        SELECT ${rodadaId}, ${p.empresaId}, ${papel}, (SELECT COALESCE(max(tentativa), 0) + 1 FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND papel = ${papel}), 'reservada', ${cfg.servico}, ${cfg.modelo}, false, ${p.testeCego === true}, ${entradaSha}, ${origemHash}, ${pc.usd}, 'oficial', ${origem.destino}, l.id
        FROM l ON CONFLICT DO NOTHING RETURNING id)
      SELECT (SELECT count(*) FROM l)::int AS consumiu, (SELECT id FROM ins) AS id`);
    const x = r.rows[0];
    if (!x.id) {
      if (Number(x.consumiu) > 0) { await devolverReserva(exec, p.empresaId, pc.usd, false, Number(camp.id), true); return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} foi reservada por outra aba.` }; }
      const viva2 = (await exec(sql`SELECT 1 FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND papel = ${papel} AND estado IN ('reservada', 'enviada', 'incerta', 'concluida', 'reconciliada')`)).rows[0];
      if (viva2) return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} foi reservada por outra aba.` };
      const lim2 = (await exec(sql`SELECT custo_max_chamada_usd::float8 AS cm, teto_chamadas AS tc, (SELECT chamadas_reservadas FROM odonto_ia_campanhas WHERE id = ${Number(camp.id)}) AS feitas FROM odonto_ia_limites WHERE empresa_id = ${p.empresaId} AND ativo`)).rows[0];
      if (lim2 && pc.usd > Number(lim2.cm)) return registrarBloqueio(`Pior custo desta chamada (${pc.usd.toFixed(4)} USD) passa do custo máximo por chamada da clínica (${Number(lim2.cm).toFixed(4)} USD). Nada foi enviado.`);
      if (lim2 && Number(lim2.feitas) + 1 > Number(lim2.tc)) return registrarBloqueio(`Quantidade de chamadas da clínica atingida (${lim2.feitas} de ${lim2.tc}). Nada foi enviado.`);
      const c2 = (await exec(sql`SELECT pago_usd::float8 AS pago, reservado_usd::float8 AS res, teto_total_usd::float8 AS teto FROM odonto_ia_campanhas WHERE id = ${Number(camp.id)}`)).rows[0];
      return registrarBloqueio(`Teto cumulativo da campanha atingido: pago ${Number(c2.pago).toFixed(4)} + reservado ${Number(c2.res).toFixed(4)} + pior custo desta chamada ${pc.usd.toFixed(4)} passaria de ${Number(c2.teto).toFixed(2)} USD. Nada foi enviado.`);
    }
    chamadaId = Number(x.id); reservado = pc.usd; campanhaId = Number(camp.id);
  } else {
    const r = await exec(sql`WITH l AS (
        UPDATE odonto_ia_limites SET usado_usd = usado_usd + custo_max_chamada_usd, chamadas_usadas = chamadas_usadas + 1
        WHERE empresa_id = ${p.empresaId} AND ativo AND usado_usd + custo_max_chamada_usd <= teto_custo_usd AND chamadas_usadas + 1 <= teto_chamadas
          AND NOT EXISTS (SELECT 1 FROM odonto_ia_chamadas v WHERE v.rodada_id = ${rodadaId} AND v.papel = ${papel} AND v.estado IN ('reservada', 'enviada', 'incerta', 'concluida', 'reconciliada'))
        RETURNING custo_max_chamada_usd),
      ins AS (
        INSERT INTO odonto_ia_chamadas (rodada_id, empresa_id, papel, tentativa, estado, servico, modelo_pedido, duble, teste_cego, entrada_sha256, origem_sha256, custo_reservado_usd, origem_tipo, destino)
        SELECT ${rodadaId}, ${p.empresaId}, ${papel}, (SELECT COALESCE(max(tentativa), 0) + 1 FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND papel = ${papel}), 'reservada', ${cfg.servico}, ${cfg.modelo}, false, ${p.testeCego === true}, ${entradaSha}, ${origemHash}, l.custo_max_chamada_usd, 'local_declarado', ${origem.destino}
        FROM l ON CONFLICT DO NOTHING RETURNING id, custo_reservado_usd)
      SELECT (SELECT count(*) FROM l)::int AS consumiu, (SELECT id FROM ins) AS id, (SELECT custo_reservado_usd::float8 FROM ins) AS reservado, (SELECT custo_max_chamada_usd::float8 FROM l) AS max`);
    const x = r.rows[0];
    if (!x.id) {
      if (Number(x.consumiu) > 0) { await devolverReserva(exec, p.empresaId, Number(x.max), false); return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} foi reservada por outra aba.` }; }
      const lim = (await exec(sql`SELECT ativo, usado_usd::float8 AS u, teto_custo_usd::float8 AS t, chamadas_usadas AS cu, teto_chamadas AS tc FROM odonto_ia_limites WHERE empresa_id = ${p.empresaId}`)).rows[0];
      const viva2 = (await exec(sql`SELECT 1 FROM odonto_ia_chamadas WHERE rodada_id = ${rodadaId} AND papel = ${papel} AND estado IN ('reservada', 'enviada', 'incerta', 'concluida', 'reconciliada')`)).rows[0];
      if (viva2) return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} foi reservada por outra aba.` };
      return registrarBloqueio(!lim || !lim.ativo ? "Sem limite de custo de IA AUTORIZADO e ativo para esta clínica (padrão: bloqueado). Nada foi enviado, nenhum crédito foi comprado e nenhum dublê foi usado no lugar."
        : `Limite de custo autorizado atingido (usado ${Number(lim.u).toFixed(4)} de ${Number(lim.t).toFixed(4)} USD; chamadas ${lim.cu} de ${lim.tc}). Nada foi enviado.`);
    }
    chamadaId = Number(x.id); reservado = Number(x.reservado);
  }

  // 6) marcar ENVIADA (confirma a posse) e só então chamar a rede
  const env = await exec(sql`UPDATE odonto_ia_chamadas SET estado = 'enviada', enviada_em = now() WHERE id = ${chamadaId} AND empresa_id = ${p.empresaId} AND estado = 'reservada' RETURNING id`);
  if (!env.rows[0]) { await devolverReserva(exec, p.empresaId, reservado, duble, campanhaId, true); return { estado: "parou", como: "em_andamento", motivo: `A chamada de ${papel} mudou de estado antes do envio.` }; }
  const transporte = duble ? deps.transporteDuble!(cfg.servico) : transporteReal(cfg.servico, origemTipo === "local_declarado");
  const ctx: Contexto = { resposta: null, erro: null, latenciaMs: null };
  const prov = montarProvedor({ papel, servico: cfg.servico, modelo: cfg.modelo, maxTokens: cfg.maxTokens, timeoutMs: cfg.timeoutMs, empresaId: p.empresaId, transporte, duble, extras, anexos, ctx, bytesMax: bytesTexto, contrato });
  const exe = await executarIA(papel, entrada, prov, { fdiAutorizados: fdisPapel, ...(papel === "auditoria" ? { auditoriaTodaAOrdem: true } : {}) });

  // 7) desfecho: recibo SEMPRE gravado (parcial inclusive)
  const rc = ctx.resposta, custo = custoDe(cfg, rc), reciboHash = rc ? sha(rc.texto) : null;
  const recibo = sql`modelo_resolvido = ${rc?.modeloResolvido ?? null}, recibo_id = ${rc?.reciboId ?? null}, recibo_sha256 = ${reciboHash}, tokens_entrada = ${rc?.tokensEntrada ?? null}, tokens_saida = ${rc?.tokensSaida ?? null}, latencia_ms = ${ctx.latenciaMs}, custo_usd = ${custo}`;
  // liquidação: campanha oficial move reservado -> pago (custo real, nunca acima do que foi reservado; desconhecido = o pior caso reservado); limite local ajusta pelo custo real
  const ajustarLimite = async () => {
    if (duble || !(reservado > 0)) return;
    if (campanhaId !== null) { const pago = custo !== null ? Math.min(custo, reservado) : reservado; await exec(sql`UPDATE odonto_ia_campanhas SET pago_usd = pago_usd + ${pago}, reservado_usd = GREATEST(0, reservado_usd - ${reservado}) WHERE id = ${campanhaId} AND empresa_id = ${p.empresaId}`); return; }
    if (custo !== null) await exec(sql`UPDATE odonto_ia_limites SET usado_usd = GREATEST(0, usado_usd - ${reservado} + ${custo}) WHERE empresa_id = ${p.empresaId}`);
  };
  if (!duble && rc) void logAiUsage({ empresaId: p.empresaId, provider: cfg.servico, tipo: "other", ...(rc.tokensEntrada !== null ? { inputTokens: rc.tokensEntrada } : {}), ...(rc.tokensSaida !== null ? { outputTokens: rc.tokensSaida } : {}), ...(custo !== null ? { custoUsd: custo } : {}) });
  if (exe.estado === "executado") {
    const saidaSha = hashDe(exe.saida), fdis = JSON.stringify(exe.fdiAutorizados ?? []);
    const r = await exec(sql`WITH c AS (UPDATE odonto_ia_chamadas SET estado = 'concluida', ${recibo}, saida_sha256 = ${saidaSha}, concluida_em = now()
        WHERE id = ${chamadaId} AND empresa_id = ${p.empresaId} AND estado IN ('enviada', 'incerta') RETURNING id)
      INSERT INTO odonto_ia_saidas (empresa_id, caso_chave, papel, saida, saida_sha256, provedor_identificacao, duble, fdis, entrada_sha256, contrato_versao, modelo, origem_sha256, rodada_id, chamada_id)
      SELECT ${p.empresaId}, ${p.casoChave}, ${papel}, ${JSON.stringify(exe.saida)}::jsonb, ${saidaSha}, ${exe.provedor.identificacao}, ${exe.provedor.duble}, ARRAY(SELECT jsonb_array_elements_text(${fdis}::jsonb)::int), ${hashDe(entrada)}, ${VERSAO_CONTRATO_IA}, ${rc?.modeloResolvido ?? cfg.modelo}, ${origemHash}, ${rodadaId}, c.id FROM c RETURNING id`);
    if (!r.rows[0]) return { estado: "parou", como: "falhou", motivo: `A chamada de ${papel} não pôde ser concluída (estado alterado durante a resposta).` };
    await ajustarLimite();
    return { estado: "ok", saida: exe.saida, chamadaId };
  }
  const motivo = exe.estado === "falha_provedor" ? exe.erro : exe.estado === "nao_executado" ? exe.motivo : exe.problemas.join(" | ").slice(0, 500);
  const definitivo = ctx.erro instanceof ErroTransporte && ctx.erro.definitivo;
  if (exe.estado === "falha_provedor" && !rc && !definitivo) {
    // pode ter saído: INCERTA (reserva mantida, nada de reenvio automático)
    await exec(sql`UPDATE odonto_ia_chamadas SET estado = 'incerta', latencia_ms = ${ctx.latenciaMs}, motivo = ${("Resultado incerto após o envio (" + motivo + "). Reconciliar antes de reenviar.").slice(0, 500)} WHERE id = ${chamadaId} AND empresa_id = ${p.empresaId} AND estado = 'enviada'`);
    return { estado: "parou", como: "incerta", motivo: `A chamada de ${papel} ficou INCERTA: ${motivo}` };
  }
  await exec(sql`UPDATE odonto_ia_chamadas SET estado = 'falhou', ${recibo}, motivo = ${String(motivo).slice(0, 500)} WHERE id = ${chamadaId} AND empresa_id = ${p.empresaId} AND estado IN ('enviada', 'incerta')`);
  // L10: a plataforma recusou por crédito, limite ou permissão (402, 403, 429): a campanha se DESLIGA sozinha; nada é reenviado nem contornado
  if (campanhaId !== null && ctx.erro instanceof ErroTransporte && [402, 403, 429].includes(ctx.erro.http ?? 0)) {
    await exec(sql`UPDATE odonto_ia_campanhas SET ativo = false, encerrada_em = COALESCE(encerrada_em, now()), motivo_encerramento = ${`desligada: a plataforma recusou a chamada de ${papel} (HTTP ${ctx.erro.http}); disponibilidade de crédito decidida pela plataforma`}, bloqueio = ${`A plataforma recusou a chamada de ${papel} (HTTP ${ctx.erro.http}): possível falta de crédito ou limite de uso. Nenhuma nova tentativa.`} WHERE id = ${campanhaId} AND empresa_id = ${p.empresaId}`);
  }
  if (!rc) await devolverReserva(exec, p.empresaId, reservado, duble, campanhaId); else await ajustarLimite();
  return { estado: "parou", como: "falhou", motivo: `A chamada de ${papel} falhou: ${motivo}` };
}

// ---------- orquestração ----------
export async function executarRodada(deps: DepsRodada, p: PedidoRodada): Promise<ResultadoRodada> {
  const { exec } = deps;
  const fdisOrdem = await lerEscopo(exec, p.empresaId, p.casoChave, p.fdi); // escopo do SERVIDOR; o corpo da requisição não decide nada disto
  // IDENTIDADE da rodada (PX-E1-24G): arquivos + modo efetivo + versão de contrato + instruções + configuração efetiva por papel (serviço, modelo, teto de saída, destino; o PRAZO fica de fora de propósito: mudar o prazo não pode abrir outra rodada e contornar uma chamada incerta) + escopo.
  // Trocar o modo, o modelo ou o serviço com os MESMOS arquivos gera outra rodada; nunca reaproveita a de outro modo.
  const cfgs = await Promise.all(ORDEM.map((x) => lerConfig(exec, x)));
  const origens = cfgs.map((c) => (c ? classificarOrigem(c.servico) : null));
  const duble = !!deps.transporteDuble;
  const modo: ModoRodada = duble ? "duble" : origens.every((o) => o?.tipo === "oficial") ? "real" : deps.permitirOrigemLocal ? "local_declarado" : "real";
  const identidade = {
    envelope: hashDoEnvelope(p.pacote), modo, contrato: VERSAO_CONTRATO_IA, ambiente: ambienteIA(), fdisOrdem,
    instrucoes: Object.fromEntries(ORDEM.map((x) => [x, sha(INSTRUCOES_FIXAS[x])])),
    configuracao: Object.fromEntries(ORDEM.map((x, i) => [x, cfgs[i] ? { servico: cfgs[i]!.servico, modelo: cfgs[i]!.modelo, maxTokens: cfgs[i]!.maxTokens, destino: duble ? null : origens[i]!.destino, origem: duble ? "duble" : origens[i]!.tipo } : null])),
  };
  const entradasBase = { vistas: p.pacote.vistas.map((v) => v.sha256), reprojecoes: p.pacote.reprojecoes.map((v) => v.sha256), instrucoes: identidade.instrucoes, fdisOrdem };
  const { r: rodada, nova } = await abrirRodada(exec, p, hashDe(identidade), identidade, modo, entradasBase, p.pacote.metricasPorDente);
  const rodadaId = Number(rodada.id);
  const pronto = async (estado: EstadoRodada, motivo: string | null, decisao: DecisaoDente[] | null = null): Promise<ResultadoRodada> => {
    const atual = (await exec(sql`SELECT revisao, real, modo FROM odonto_ia_rodadas WHERE id = ${rodadaId} AND empresa_id = ${p.empresaId}`)).rows[0];
    const ch = await chamadasDe(exec, p.empresaId, rodadaId);
    const vivos = ch.filter((c) => VIVAS.includes(c.estado) && c.modeloResolvido);
    return { estado, rodadaId, revisao: Number(atual.revisao), nova, real: Boolean(atual.real), modo: (atual.modo ?? null) as ModoRodada | null, motivo, chamadas: ch, compartilhaModelo: new Set(vivos.map((c) => c.modeloResolvido)).size < vivos.length, decisaoPorDente: decisao };
  };
  if (rodada.estado === "consolidada") return pronto("consolidada", null);
  if (rodada.estado === "bloqueada") return pronto("preservada_anterior", String(rodada.motivo ?? "revisão bloqueada"));
  await varrer(exec, p.empresaId, rodadaId);
  const saidas: Record<string, unknown> = {};
  let pEfetivo: PedidoRodada = p; // PX-E1-24H: depois da IA 2 o pacote passa a ser o da peça RECONSTRUÍDA e reaberta
  for (const papel of ORDEM) {
    if (papel === "auditoria") {
      // reconstruir de verdade a peça da receita da IA 2, reabrir STL4 e GLB4, medir, gerar mapas, gravar o vínculo imutável; sem isto a IA 3 NÃO é chamada
      const rec = reconstruirParaAuditoria(p.pacote, saidas.projeto, deps.geradorArquivosDuble);
      if (!rec.ok) return bloquearPeloVinculo(exec, p, rodadaId, `Peça da IA 2 não conferida: ${rec.motivo}`, pronto);
      const gv = await gravarVinculos(exec, { empresaId: p.empresaId, casoChave: p.casoChave, rodadaId, revisao: Number(rodada.revisao), projetoSaidaSha256: rec.projetoSaidaSha256, vinculos: vinculosDe(rec) });
      if (!gv.ok) return bloquearPeloVinculo(exec, p, rodadaId, `Vínculo da peça divergente: ${gv.motivo}`, pronto);
      await exec(sql`UPDATE odonto_ia_rodadas SET metricas = ${JSON.stringify(rec.pacote.metricasPorDente)}::jsonb WHERE id = ${rodadaId} AND empresa_id = ${p.empresaId} AND estado = 'aberta'`);
      pEfetivo = { ...p, pacote: rec.pacote };
    }
    const r = await executarPapel(deps, pEfetivo, rodada, papel, fdisOrdem, saidas);
    if (r.estado === "parou") return pronto(r.como, r.motivo);
    saidas[papel] = r.saida;
  }
  // comparação por dente com a última revisão consolidada: piorou, preserva a anterior (esta fica bloqueada, com os recibos guardados)
  const prev = (await exec(sql`SELECT metricas FROM odonto_ia_rodadas WHERE empresa_id = ${p.empresaId} AND caso_chave = ${p.casoChave} AND fdi = ${p.fdi} AND estado = 'consolidada' AND id <> ${rodadaId} ORDER BY revisao DESC LIMIT 1`)).rows[0];
  const decisao = prev?.metricas ? compararRevisoesPorDente(prev.metricas as never, pEfetivo.pacote.metricasPorDente) : null;
  if (decisao?.some((d) => d.decisao === "preservar_anterior")) {
    const motivo = `Revisão preservada: ${decisao.filter((d) => d.decisao === "preservar_anterior").map((d) => `dente ${d.fdi} (${d.motivos.join("; ")})`).join(" | ")}`.slice(0, 500);
    await exec(sql`UPDATE odonto_ia_rodadas SET estado = 'bloqueada', motivo = ${motivo} WHERE id = ${rodadaId} AND empresa_id = ${p.empresaId} AND estado = 'aberta'`);
    return pronto("preservada_anterior", motivo, decisao);
  }
  // consolidação ATÔMICA (uma instrução): três papéis concluídos, com saída gravada, e a cadeia visão -> projeto -> auditoria íntegra
  const c = await exec(sql`UPDATE odonto_ia_rodadas r SET estado = 'consolidada', consolidada_em = now(),
      -- "real" SÓ com as 3 chamadas oficiais, NOVAS (não reaproveitadas), com recibo, hash da resposta, modelo resolvido e uso em tokens; qualquer dublê, local ou reaproveitada tira o rótulo
      real = NOT EXISTS (SELECT 1 FROM odonto_ia_chamadas d WHERE d.rodada_id = r.id AND d.estado IN ('concluida', 'reconciliada')
        AND (d.duble OR d.origem_tipo IS DISTINCT FROM 'oficial' OR d.reaproveitada_de IS NOT NULL OR d.recibo_id IS NULL OR d.recibo_sha256 IS NULL OR d.modelo_resolvido IS NULL OR d.tokens_entrada IS NULL OR d.tokens_saida IS NULL))
    WHERE r.id = ${rodadaId} AND r.empresa_id = ${p.empresaId} AND r.estado = 'aberta'
      AND (SELECT count(*) FROM odonto_ia_vinculos_peca v WHERE v.rodada_id = r.id AND v.empresa_id = r.empresa_id AND v.revisao = r.revisao) = ${fdisOrdem.length}
      AND (SELECT count(DISTINCT c.papel) FROM odonto_ia_chamadas c JOIN odonto_ia_saidas s ON s.chamada_id = c.id AND s.empresa_id = c.empresa_id WHERE c.rodada_id = r.id AND c.estado IN ('concluida', 'reconciliada')) = 3
      AND EXISTS (SELECT 1 FROM odonto_ia_chamadas a JOIN odonto_ia_chamadas b ON b.rodada_id = a.rodada_id AND b.papel = 'visao' WHERE a.rodada_id = r.id AND a.papel = 'projeto' AND a.estado IN ('concluida', 'reconciliada') AND b.estado IN ('concluida', 'reconciliada') AND a.origem_sha256 = b.saida_sha256)
      AND EXISTS (SELECT 1 FROM odonto_ia_chamadas a JOIN odonto_ia_chamadas b ON b.rodada_id = a.rodada_id AND b.papel = 'projeto' WHERE a.rodada_id = r.id AND a.papel = 'auditoria' AND a.estado IN ('concluida', 'reconciliada') AND b.estado IN ('concluida', 'reconciliada') AND a.origem_sha256 = b.saida_sha256)
    RETURNING id`);
  if (!c.rows[0]) {
    const de = (await exec(sql`SELECT estado FROM odonto_ia_rodadas WHERE id = ${rodadaId} AND empresa_id = ${p.empresaId}`)).rows[0];
    if (de?.estado === "consolidada") return pronto("consolidada", null, decisao);
    return pronto("falhou", "Consolidação recusada: cadeia visão -> projeto -> auditoria incompleta ou inconsistente.", decisao);
  }
  return pronto("consolidada", null, decisao);
}

export async function lerRodada(exec: Executor, empresaId: number, rodadaId: number): Promise<Omit<ResultadoRodada, "nova" | "decisaoPorDente"> & { casoChave: string; fdi: number }> {
  const r = (await exec(sql`SELECT * FROM odonto_ia_rodadas WHERE id = ${rodadaId} AND empresa_id = ${empresaId}`)).rows[0];
  if (!r) throw new ErroOdonto(404, "Rodada não encontrada nesta clínica.");
  const ch = await chamadasDe(exec, empresaId, rodadaId), vivos = ch.filter((c) => VIVAS.includes(c.estado) && c.modeloResolvido);
  const estado: EstadoRodada = r.estado === "consolidada" ? "consolidada" : r.estado === "bloqueada" ? "preservada_anterior" : ch.some((c) => c.estado === "incerta") ? "incerta" : ch.some((c) => c.estado === "reservada" || c.estado === "enviada") ? "em_andamento" : "bloqueada";
  return { estado, rodadaId, revisao: Number(r.revisao), real: Boolean(r.real), modo: (r.modo ?? null) as ModoRodada | null, motivo: r.motivo ?? null, chamadas: ch, compartilhaModelo: new Set(vivos.map((c) => c.modeloResolvido)).size < vivos.length, casoChave: String(r.caso_chave), fdi: Number(r.fdi) };
}

/** Reconciliação EXPLÍCITA de chamada incerta: quem confere decide. Descartar libera uma nova tentativa (a reserva de custo permanece: pode ter sido cobrada). */
export async function reconciliarChamada(exec: Executor, empresaId: number, chamadaId: number, motivo: string): Promise<{ estado: "descartada" }> {
  const m = motivo.trim();
  if (m.length < 10 || m.length > 400) throw new ErroOdonto(400, "Informe o motivo da reconciliação (10 a 400 caracteres).");
  const r = await exec(sql`UPDATE odonto_ia_chamadas SET estado = 'falhou', motivo = ${("Descartada na reconciliação: " + m).slice(0, 500)} WHERE id = ${chamadaId} AND empresa_id = ${empresaId} AND estado = 'incerta' RETURNING id`);
  if (!r.rows[0]) throw new ErroOdonto(404, "Chamada incerta não encontrada nesta clínica.");
  return { estado: "descartada" };
}
export { PAPEIS_IA };
