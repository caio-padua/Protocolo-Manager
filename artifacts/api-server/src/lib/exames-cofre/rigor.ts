import { createHash, createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import type { Rigor } from "./conferencia-identidade";

export type Perfil = "medico" | "odontologico";
export const PERFIS: Perfil[] = ["medico", "odontologico"];
export const RIGOR_PADRAO: Rigor = "nome";
export const VERSAO_TERMO = "2026-12-15.1";

export const TERMO_RIGOR_NOME = `DECLARAÇÃO DE ENVIO COM CONFERÊNCIA MÍNIMA (versão ${VERSAO_TERMO})
1. Estou enviando arquivos para o MEU cofre pessoal de exames no PaxCare.
2. O nível de conferência de identidade aplicado a este envio é o MÍNIMO: o sistema confere apenas o NOME. Não exige CPF nem data de nascimento nos arquivos.
3. Esse nível foi definido pela regra da plataforma ou da clínica, e eu sou informado dele antes do envio.
4. Declaro que os arquivos enviados são meus, ou de pessoa que represento legalmente, e assumo a responsabilidade pela titularidade e pela correção do que envio.
5. Fica registrado o dia, a hora, o endereço de rede e o texto desta declaração.`;

export interface RegraRigor { rigor: Rigor; origem: "ceo" | "empresa" | "padrao_ceo" | "padrao" }

type Linha = { escopo: string; empresa_id: number | null; rigor: Rigor; forcado: boolean };
const linhas = async (perfil: Perfil, empresaId: number | null): Promise<Linha[]> => {
  const r = await db.execute(sql`SELECT escopo, empresa_id, rigor, forcado FROM exame_rigor_config WHERE perfil = ${perfil} AND (escopo = 'global' OR empresa_id = ${empresaId})`);
  return (r as unknown as { rows: Linha[] }).rows;
};

/** O rigor do CEO, quando FORÇADO, vence o da clínica. Sem forçar, vale o da clínica; depois o padrão do CEO; depois "nome". */
export function resolverRegra(l: Linha[]): RegraRigor {
  const g = l.find((x) => x.escopo === "global"), e = l.find((x) => x.escopo === "empresa");
  if (g?.forcado) return { rigor: g.rigor, origem: "ceo" };
  if (e) return { rigor: e.rigor, origem: "empresa" };
  if (g) return { rigor: g.rigor, origem: "padrao_ceo" };
  return { rigor: RIGOR_PADRAO, origem: "padrao" };
}
export const regraEfetiva = async (perfil: Perfil, empresaId: number | null): Promise<RegraRigor> => resolverRegra(await linhas(perfil, empresaId));

export async function gravarConfig(o: { escopo: "global" | "empresa"; empresaId: number | null; perfil: Perfil; rigor: Rigor; forcado: boolean; por: string }): Promise<void> {
  const ant = await db.execute(sql`SELECT rigor FROM exame_rigor_config WHERE escopo = ${o.escopo} AND COALESCE(empresa_id,0) = ${o.empresaId ?? 0} AND perfil = ${o.perfil}`);
  const rigorAnterior = (ant as unknown as { rows: Array<{ rigor: string }> }).rows[0]?.rigor ?? null;
  await db.execute(sql`INSERT INTO exame_rigor_config (escopo, empresa_id, perfil, rigor, forcado, atualizado_por)
    VALUES (${o.escopo}, ${o.empresaId}, ${o.perfil}, ${o.rigor}, ${o.forcado}, ${o.por})
    ON CONFLICT (escopo, COALESCE(empresa_id, 0), perfil) DO UPDATE SET rigor = EXCLUDED.rigor, forcado = EXCLUDED.forcado, atualizado_por = EXCLUDED.atualizado_por, updated_at = now()`);
  await db.execute(sql`INSERT INTO exame_rigor_historico (escopo, empresa_id, perfil, rigor_anterior, rigor_novo, forcado, atualizado_por) VALUES (${o.escopo}, ${o.empresaId}, ${o.perfil}, ${rigorAnterior}, ${o.rigor}, ${o.forcado}, ${o.por})`);
}

export const hashTexto = (t: string): string => createHash("sha256").update(t).digest("hex");

// Selo: prova assinada de que o servidor conferiu estes arquivos (vale 30 min, amarrado ao cliente, perfil e grupo).
const SEGREDO = process.env.SESSION_SECRET || "dev-selo-cofre";
const assinar = (p: string): string => createHmac("sha256", SEGREDO).update(p).digest("hex");
export interface Selo { clientId: number; perfil: Perfil; grupo: string; status: "confirmado" | "nao_confirmado"; rigor: Rigor; consentimentoId: number; exp: number }
export function criarSelo(s: Selo): string {
  const p = [s.clientId, s.perfil, s.grupo, s.status, s.rigor, s.consentimentoId, s.exp].join("|");
  return Buffer.from(`${p}|${assinar(p)}`).toString("base64url");
}
export function lerSelo(t: string): Selo | null {
  try {
    const partes = Buffer.from(t, "base64url").toString().split("|");
    if (partes.length !== 8) return null;
    const p = partes.slice(0, 7).join("|");
    if (assinar(p) !== partes[7]) return null;
    const [clientId, perfil, grupo, status, rigor, consentimentoId, exp] = partes;
    if (Date.now() > Number(exp) || !PERFIS.includes(perfil as Perfil) || !["confirmado", "nao_confirmado"].includes(status) || !["nome", "completo"].includes(rigor)) return null;
    return { clientId: Number(clientId), perfil: perfil as Perfil, grupo, status: status as Selo["status"], rigor: rigor as Rigor, consentimentoId: Number(consentimentoId), exp: Number(exp) };
  } catch { return null; }
}
