// IA 1 classifica a VISTA das fotos clínicas já gravadas (sem reimportar). Persiste proposta + evidência + confiança + recibo.
// Confiança >= 80 e sem ambiguidade: aplica a vista na MESMA linha (auditável, corrigível). O restante fica "revisão humana". Nunca marca dente (FDI) nem inventa vista.
import { sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { ErroOdonto, type Executor } from "../odonto/odonto-servico";
import { GRUPOS_FOTOS, classificarFotoClinica, formatoDaImagem } from "../odonto/fotos-clinicas";
import { chamarPapel, desligarCampanha, ligarCampanha, ParadaEstudo, type DepsEstudo, type ReciboChamada } from "./estudo-real-e1";

export const CONFIANCA_MINIMA_AUTO = 80;
const VISTAS = GRUPOS_FOTOS.flatMap((g) => g.vistas.map((v) => ({ id: v.id, rotulo: v.rotulo })));
const IDS = new Set(VISTAS.map((v) => v.id));
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

const SISTEMA = `Você é a IA 1 (visão) de um sistema odontológico REAL, usado por dentista. Você recebe fotos clínicas de um paciente adulto (foto-1, foto-2, ...). Para CADA foto, diga qual VISTA fotográfica ela mostra, escolhendo exatamente uma entre as vistas permitidas, ou "indefinida" quando os pixels não bastam. Descreva SOMENTE o que aparece na imagem. Não identifique pessoas, não diagnostique, não meça em milímetros e NÃO numere dentes. Se duas vistas forem plausíveis, marque ambigua=true e cite a outra em alternativa. Responda SOMENTE com um objeto JSON válido, sem markdown.`;
const formato = (n: number) => `VISTAS PERMITIDAS (use o id): ${VISTAS.map((v) => `"${v.id}" (${v.rotulo})`).join(", ")}, ou "indefinida".
FORMATO EXATO DA SAÍDA (campo fora desta lista é recusado):
{"versaoContrato": 1, "papel": "classificacao_vista", "fotos": [{"id": "foto-1" ... exatamente ${n} itens, um por foto, na ordem, "vista": "<id permitido>" | "indefinida", "confianca": <inteiro 0 a 100>, "evidencia": "<10 a 300 caracteres: o que aparece na imagem e justifica a vista>", "ambigua": true | false, "alternativa": "<id permitido>" | null}]}`;

export interface PropostaVista { id: string; vista: string; confianca: number; evidencia: string; ambigua: boolean; alternativa: string | null }
export function validarClassificacao(x: unknown, n: number): string[] {
  const p: string[] = [];
  if (!x || typeof x !== "object" || Array.isArray(x)) return ["saída não é objeto"];
  const o = x as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!["versaoContrato", "papel", "fotos"].includes(k)) p.push(`campo "${k}" não existe no contrato`);
  if (o.versaoContrato !== 1) p.push("versaoContrato deve ser 1"); if (o.papel !== "classificacao_vista") p.push('papel deve ser "classificacao_vista"');
  if (!Array.isArray(o.fotos) || o.fotos.length !== n) return [...p, `fotos deve ter exatamente ${n} itens`];
  o.fotos.forEach((f, i) => {
    if (!f || typeof f !== "object") { p.push(`fotos[${i}] inválida`); return; }
    const r = f as Record<string, unknown>;
    for (const k of Object.keys(r)) if (!["id", "vista", "confianca", "evidencia", "ambigua", "alternativa"].includes(k)) p.push(`fotos[${i}]: campo "${k}" não existe`);
    if (r.id !== `foto-${i + 1}`) p.push(`fotos[${i}].id deve ser foto-${i + 1}`);
    if (r.vista !== "indefinida" && !IDS.has(String(r.vista))) p.push(`fotos[${i}].vista inválida`);
    if (typeof r.confianca !== "number" || !Number.isInteger(r.confianca) || r.confianca < 0 || r.confianca > 100) p.push(`fotos[${i}].confianca inválida`);
    if (typeof r.evidencia !== "string" || r.evidencia.trim().length < 10 || r.evidencia.length > 300) p.push(`fotos[${i}].evidencia precisa de 10 a 300 caracteres`);
    if (typeof r.ambigua !== "boolean") p.push(`fotos[${i}].ambigua inválida`);
    if (!(r.alternativa === null || (typeof r.alternativa === "string" && IDS.has(r.alternativa)))) p.push(`fotos[${i}].alternativa inválida`);
  });
  return p;
}
/** Decisão pura: só aplica sozinha quando a IA tem vista definida, confiança suficiente e nenhuma ambiguidade declarada. */
export const decidirProposta = (f: PropostaVista): "aplicada_automatica" | "revisao_humana" => (f.vista !== "indefinida" && !f.ambigua && f.confianca >= CONFIANCA_MINIMA_AUTO ? "aplicada_automatica" : "revisao_humana");

export interface ResultadoClassificacao { exameId: number; vista: string; confianca: number; ambigua: boolean; estado: string; evidencia: string; alternativa: string | null }
export async function classificarFotosComIa1(deps: DepsEstudo, p: { empresaId: number; clientId: number; exameIds: number[]; criadoPor: string }): Promise<{ resultados: ResultadoClassificacao[]; recibos: ReciboChamada[]; custoUsd: number }> {
  const { exec } = deps;
  const ids = [...new Set(p.exameIds)]; if (ids.length < 1 || ids.length > 8) throw new ErroOdonto(400, "Informe de 1 a 8 fotos distintas.");
  const linhas = (await exec(sql`SELECT id, sha256, storage_path, subtipo FROM odonto_exames WHERE empresa_id = ${p.empresaId} AND client_id = ${p.clientId} AND categoria = 'photo' AND area = 'odontologia' AND id = ANY(${sql.raw(`ARRAY[${ids.map((i) => Math.trunc(i)).join(",")}]::int[]`)}) ORDER BY id`)).rows as Array<{ id: number; sha256: string; storage_path: string; subtipo: string | null }>;
  if (linhas.length !== ids.length) throw new ErroOdonto(404, "Alguma foto não pertence a este cliente nesta clínica.");
  if (linhas.some((l) => l.subtipo)) throw new ErroOdonto(409, "Alguma foto já tem vista definida: a decisão humana não é sobrescrita pela IA.");
  const imagens: Array<{ id: string; mime: string; bytes: Buffer }> = [];
  for (const [i, l] of linhas.entries()) {
    const bytes = await deps.armazenamento.ler(l.storage_path), h = createHash("sha256").update(bytes).digest("hex"), f = formatoDaImagem(bytes);
    if (h !== l.sha256) throw new ErroOdonto(409, `Foto ${l.id}: hash dos bytes lidos diverge do registro. Nada foi enviado.`);
    if (!f) throw new ErroOdonto(409, `Foto ${l.id}: o conteúdo não é uma imagem válida. Nada foi enviado.`);
    imagens.push({ id: `foto-${i + 1}`, mime: MIME[f], bytes });
  }
  const recibos: ReciboChamada[] = []; let campanhaId: number | null = null;
  try {
    if (!deps.transporteDuble) campanhaId = await ligarCampanha(exec, p.empresaId);
    const saida = await chamarPapel(deps, campanhaId, p.empresaId, "classificacao", `ENTRADA: ${imagens.length} fotos na ordem foto-1 a foto-${imagens.length}.\n\n${formato(imagens.length)}`, imagens, recibos, undefined,
      { cfgPapel: "visao", rotulo: "classificacao", sistema: SISTEMA, validar: (x) => validarClassificacao(x, imagens.length), tentativasMax: 2 });
    const fotos = (saida as { fotos: PropostaVista[] }).fotos, resultados: ResultadoClassificacao[] = [];
    const recibo = recibos.map((r) => ({ tentativa: r.tentativa, estado: r.estado, servico: r.servico, modelo: r.modeloResolvido ?? r.modeloPedido, recibo: r.recibo, tokensEntrada: r.tokensEntrada, tokensSaida: r.tokensSaida, custoUsd: r.custoUsd, custoEstado: r.custoEstado }));
    for (const [i, f] of fotos.entries()) {
      const l = linhas[i]!, estado = decidirProposta(f);
      await exec(sql`INSERT INTO odonto_fotos_propostas_vista (empresa_id, client_id, exame_id, foto_sha256, vista_proposta, confianca, evidencia, ambigua, alternativa, estado, recibo)
        VALUES (${p.empresaId}, ${p.clientId}, ${l.id}, ${l.sha256}, ${f.vista}, ${f.confianca}, ${f.evidencia.trim()}, ${f.ambigua}, ${f.alternativa}, ${estado}, ${JSON.stringify(recibo)}::jsonb)`);
      if (estado === "aplicada_automatica") await classificarFotoClinica(exec, p.empresaId, p.clientId, l.id, f.vista, `IA 1 (proposta com confianca ${f.confianca}%), conferida por ${p.criadoPor}`);
      resultados.push({ exameId: l.id, vista: f.vista, confianca: f.confianca, ambigua: f.ambigua, estado, evidencia: f.evidencia, alternativa: f.alternativa });
    }
    return { resultados, recibos, custoUsd: recibos.reduce((s, r) => s + r.custoUsd, 0) };
  } catch (e) {
    if (e instanceof ParadaEstudo) throw new ErroOdonto(502, `${e.message} (recibos: ${e.recibos.length}; custo registrado US$ ${e.recibos.reduce((s, r) => s + r.custoUsd, 0).toFixed(4)})`);
    throw e;
  } finally { if (campanhaId !== null) await desligarCampanha(exec, campanhaId, "classificação de vistas encerrada: campanha desligada ao final"); }
}
