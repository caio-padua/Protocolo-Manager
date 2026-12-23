// Linha Única 3D gravada: caso por clínica + versões que só crescem. O servidor NORMALIZA o caso, RECALCULA a validação e
// ignora qualquer métrica enviada pelo navegador. Nesta onda só casos SINTÉTICOS são gravados (dado clínico real é proibido).
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { canonico, ErroLinha, lerCaso, superficiePorTipo, validarCaso, type CasoLinha, type Validacao } from "@workspace/linha-unica";
import { ErroOdonto, type Executor } from "./odonto-servico";

export const SOMENTE_SINTETICO = true;
export const chaveCasoValida = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9:_-]{3,80}$/.test(v);

export interface VersaoLinha { id: number; versao: number; nome: string; criado_em: string; profissional_id: number | null; impressao: string; payload: CasoLinha; validacao: Validacao }
export interface ResumoCaso { chave: string; nome: string; criado_em: string; ultima_versao: number; ultima_em: string }

/** Lê e VALIDA o caso. Recalcula a validação com a superfície que o servidor conhece. Falha mecânica = recusa 422. */
export function prepararCaso(bruto: unknown): { caso: CasoLinha; validacao: Validacao; impressao: string } {
  let caso: CasoLinha;
  try { caso = lerCaso((bruto as { caso?: unknown } | null)?.caso); } catch (e) {
    if (e instanceof ErroLinha) throw new ErroOdonto(400, e.message);
    throw e;
  }
  if (!chaveCasoValida(caso.chave)) throw new ErroOdonto(400, "Caso inválido: chave fora do formato permitido.");
  if (SOMENTE_SINTETICO && !caso.sintetico) throw new ErroOdonto(422, "Nesta fase só casos sintéticos podem ser gravados.");
  const validacao = validarCaso(caso, superficiePorTipo(caso.superficie.tipo));
  if (validacao.falhas.length > 0) throw new ErroOdonto(422, `Linha com falha mecânica não pode ser gravada: ${validacao.falhas[0]!.detalhe}`);
  return { caso, validacao, impressao: createHash("sha256").update(canonico(caso)).digest("hex") };
}

export async function listarCasos(exec: Executor, empresaId: number): Promise<ResumoCaso[]> {
  const r = await exec(sql`SELECT c.chave, c.nome, c.criado_em::text AS criado_em, max(v.versao)::int AS ultima_versao, max(v.criado_em)::text AS ultima_em
    FROM odonto_linha_unica_casos c JOIN odonto_linha_unica_versoes v ON v.caso_id = c.id
    WHERE c.empresa_id = ${empresaId} GROUP BY c.id ORDER BY max(v.criado_em) DESC LIMIT 50`);
  return r.rows as ResumoCaso[];
}

export async function listarVersoes(exec: Executor, empresaId: number, chave: string): Promise<VersaoLinha[]> {
  const c = await exec(sql`SELECT id FROM odonto_linha_unica_casos WHERE empresa_id = ${empresaId} AND chave = ${chave}`);
  if (c.rows.length === 0) throw new ErroOdonto(404, "Caso não encontrado nesta clínica.");
  const r = await exec(sql`SELECT id, versao, nome, criado_em::text AS criado_em, profissional_id, impressao, payload, validacao FROM odonto_linha_unica_versoes
    WHERE empresa_id = ${empresaId} AND caso_id = ${Number(c.rows[0].id)} ORDER BY versao DESC LIMIT 30`);
  return r.rows as VersaoLinha[];
}

/** Grava versão nova. Conteúdo idêntico à última versão devolve a existente (duplo clique não duplica). */
export async function gravarVersao(exec: Executor, empresaId: number, profissionalId: number | null, chave: string, nome: string | undefined, bruto: unknown): Promise<{ id: number; versao: number; repetido: boolean; validacao: Validacao }> {
  const { caso, validacao, impressao } = prepararCaso(bruto);
  if (caso.chave !== chave) throw new ErroOdonto(400, "A chave do caso não confere com o endereço.");
  await exec(sql`INSERT INTO odonto_linha_unica_casos (empresa_id, chave, nome) VALUES (${empresaId}, ${chave}, ${caso.nome}) ON CONFLICT (empresa_id, chave) DO NOTHING`);
  const c = await exec(sql`SELECT id FROM odonto_linha_unica_casos WHERE empresa_id = ${empresaId} AND chave = ${chave}`);
  const casoId = Number(c.rows[0].id);
  const ult = await exec(sql`SELECT id, versao, impressao FROM odonto_linha_unica_versoes WHERE caso_id = ${casoId} ORDER BY versao DESC LIMIT 1`);
  if (ult.rows[0]?.impressao === impressao) return { id: Number(ult.rows[0].id), versao: Number(ult.rows[0].versao), repetido: true, validacao };
  const payload = JSON.stringify(caso), val = JSON.stringify(validacao);
  const rotulo = (nome ?? "").trim().slice(0, 80) || "Linha Única";
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    try {
      const r = await exec(sql`INSERT INTO odonto_linha_unica_versoes (caso_id, empresa_id, versao, profissional_id, nome, payload, validacao, impressao)
        VALUES (${casoId}, ${empresaId}, COALESCE((SELECT MAX(versao) FROM odonto_linha_unica_versoes WHERE caso_id = ${casoId}), 0) + 1, ${profissionalId}, ${rotulo}, ${payload}::jsonb, ${val}::jsonb, ${impressao})
        RETURNING id, versao`);
      return { id: Number(r.rows[0].id), versao: Number(r.rows[0].versao), repetido: false, validacao };
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e; // corrida de duas gravações: tenta a próxima versão
    }
  }
  throw new ErroOdonto(409, "Outra gravação simultânea impediu a versão. Tente novamente.");
}
