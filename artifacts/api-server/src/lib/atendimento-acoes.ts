/**
 * Menu de ações da Central de Atendimento com herança global -> segmento -> clínica.
 * Cada ação tem código estável. Telegram usa teclado embutido (callback_data = "ac:<codigo>");
 * WhatsApp pela Evolution usa opção numerada, e a resposta numérica resolve a ação exata.
 * Nenhum botão nativo é presumido na Evolution. O adaptador oficial da Meta recebe a mesma lista pronta.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";

export type EscopoAcao = "global" | "segmento" | "clinica";
export type TipoAcao = "documento" | "orientacao" | "humano" | "texto";

export interface AcaoMenu {
  codigo: string; rotulo: string; aliases: string[]; tipoAcao: TipoAcao;
  parametros: Record<string, unknown>; ordem: number; ativo: boolean; escopo: EscopoAcao;
}

const ORDEM_ESCOPO: Record<EscopoAcao, number> = { global: 0, segmento: 1, clinica: 2 };

export const SEGMENTOS = ["medicina", "odontologia", "fisioterapia", "estetica"] as const;

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

/** Camadas mais específicas vencem por código. Ação inativa numa camada remove a herdada. */
export function combinarCamadas(linhas: AcaoMenu[]): AcaoMenu[] {
  const porCodigo = new Map<string, AcaoMenu>();
  for (const l of [...linhas].sort((a, b) => ORDEM_ESCOPO[a.escopo] - ORDEM_ESCOPO[b.escopo])) porCodigo.set(l.codigo, l);
  return [...porCodigo.values()].filter((a) => a.ativo).sort((a, b) => a.ordem - b.ordem || a.codigo.localeCompare(b.codigo));
}

export function montarTecladoTelegram(acoes: AcaoMenu[]) {
  return { inline_keyboard: acoes.map((a) => [{ text: a.rotulo.slice(0, 60), callback_data: `ac:${a.codigo}`.slice(0, 64) }]) };
}

export function montarMenuNumerado(acoes: AcaoMenu[], titulo: string): string {
  return `${titulo}\n${acoes.map((a, i) => `${i + 1}. ${a.rotulo}`).join("\n")}\n\nResponda com o número da opção.`;
}

/** Resposta numérica do cliente ("2", "2.", "opção 2"). Fora do intervalo = nenhuma ação (nunca adivinha). */
export function resolverOpcaoNumerada(texto: string, acoes: AcaoMenu[]): AcaoMenu | null {
  const m = /^\s*(?:opcao|opção)?\s*(\d{1,2})\s*[.)]?\s*$/i.exec(texto.normalize("NFC"));
  if (!m) return null;
  return acoes[Number(m[1]) - 1] ?? null;
}

export function resolverCallbackTelegram(data: string, acoes: AcaoMenu[]): AcaoMenu | null {
  if (!data.startsWith("ac:")) return null;
  const codigo = data.slice(3);
  return acoes.find((a) => a.codigo === codigo) ?? null;
}

/** Texto livre por rótulo ou alias exato (normalizado). Sem correspondência exata = null (atendimento humano). */
export function resolverPorAlias(texto: string, acoes: AcaoMenu[]): AcaoMenu | null {
  const t = norm(texto);
  if (!t) return null;
  const achadas = acoes.filter((a) => [a.rotulo, ...a.aliases].some((x) => norm(x) === t));
  return achadas.length === 1 ? achadas[0] : null;
}

interface Exec { execute(q: SQL): Promise<{ rows: unknown[] }> }

export async function migrarAcoes(exec: Exec): Promise<void> {
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS atendimento_acoes (
    id BIGSERIAL PRIMARY KEY, escopo TEXT NOT NULL CHECK (escopo IN ('global','segmento','clinica')),
    escopo_ref TEXT NOT NULL DEFAULT '', codigo TEXT NOT NULL, rotulo TEXT NOT NULL,
    aliases TEXT[] NOT NULL DEFAULT '{}', tipo_acao TEXT NOT NULL CHECK (tipo_acao IN ('documento','orientacao','humano','texto')),
    parametros JSONB NOT NULL DEFAULT '{}'::jsonb, ordem INTEGER NOT NULL DEFAULT 100, ativo BOOLEAN NOT NULL DEFAULT TRUE,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_por INTEGER,
    UNIQUE (escopo, escopo_ref, codigo))`);
  // Sementes globais (somente se a tabela estiver vazia): o texto fica editável na tela de curadoria.
  const n = (await exec.execute(sql`SELECT COUNT(*)::int AS n FROM atendimento_acoes`)).rows[0] as { n: number };
  if (n.n === 0) {
    const sementes: Array<[string, string, string[], TipoAcao, Record<string, unknown>, number]> = [
      ["segunda_via_formula", "Segunda via da última fórmula", ["segunda via receita", "ultima formula", "reenviar receita"], "documento", { tipo: "prescricao", posicao: "ultimo" }, 10],
      ["protocolo_anterior", "Protocolo anterior", ["penultimo protocolo", "protocolo anterior"], "documento", { tipo: "protocolo", posicao: "penultimo" }, 20],
      ["nota_fiscal", "Nota fiscal", ["nfse", "nota fiscal", "segunda via nota"], "documento", { tipo: "nota_fiscal", posicao: "ultimo" }, 30],
      ["substancias_utilizadas", "Substâncias utilizadas", ["o que eu tomei", "quais substancias"], "orientacao", { assunto: "substancias" }, 40],
      ["endereco", "Endereço da clínica", ["onde fica", "localizacao"], "orientacao", { assunto: "endereco" }, 50],
      ["retorno", "Marcar retorno", ["retorno", "voltar na clinica"], "orientacao", { assunto: "retorno" }, 60],
      ["falar_equipe", "Falar com a equipe", ["atendente", "humano"], "humano", {}, 90],
    ];
    for (const [codigo, rotulo, aliases, tipo, par, ordem] of sementes) {
      await exec.execute(sql`INSERT INTO atendimento_acoes (escopo,escopo_ref,codigo,rotulo,aliases,tipo_acao,parametros,ordem)
        VALUES ('global','',${codigo},${rotulo},${`{${aliases.map((a) => `"${a}"`).join(",")}}`}::text[],${tipo},${JSON.stringify(par)}::jsonb,${ordem})
        ON CONFLICT DO NOTHING`);
    }
  }
}

let pronto: Promise<void> | null = null;
export const garantirAcoes = () => (pronto ??= migrarAcoes(db).catch((e) => { pronto = null; throw e; }));

export async function segmentoDaClinica(empresaId: number): Promise<string> {
  const r = await db.execute(sql`SELECT area_atuacao FROM empresas WHERE id=${empresaId}`);
  const a = norm(String((r.rows[0] as { area_atuacao?: string | null } | undefined)?.area_atuacao ?? ""));
  return (SEGMENTOS as readonly string[]).includes(a) ? a : "medicina";
}

export async function menuDaClinica(empresaId: number, opcoes: { incluirInativas?: boolean } = {}): Promise<{ segmento: string; acoes: AcaoMenu[] }> {
  await garantirAcoes();
  const segmento = await segmentoDaClinica(empresaId);
  const r = await db.execute(sql`SELECT escopo,codigo,rotulo,aliases,tipo_acao,parametros,ordem,ativo FROM atendimento_acoes
    WHERE escopo='global' OR (escopo='segmento' AND escopo_ref=${segmento}) OR (escopo='clinica' AND escopo_ref=${String(empresaId)})`);
  const linhas = (r.rows as Array<Record<string, unknown>>).map((x): AcaoMenu => ({
    escopo: x.escopo as EscopoAcao, codigo: String(x.codigo), rotulo: String(x.rotulo), aliases: (x.aliases as string[]) ?? [],
    tipoAcao: x.tipo_acao as TipoAcao, parametros: (x.parametros as Record<string, unknown>) ?? {}, ordem: Number(x.ordem), ativo: x.ativo === true,
  }));
  return { segmento, acoes: opcoes.incluirInativas ? linhas : combinarCamadas(linhas) };
}

export async function salvarAcao(empresaId: number, escopo: EscopoAcao, a: {
  codigo: string; rotulo: string; aliases: string[]; tipoAcao: TipoAcao; ordem?: number; ativo?: boolean; parametros?: Record<string, unknown>;
}, por: number | null, segmento?: string): Promise<void> {
  await garantirAcoes();
  if (!/^[a-z0-9_]{2,40}$/.test(a.codigo)) throw new Error("codigo_invalido");
  const ref = escopo === "global" ? "" : escopo === "segmento" ? String(segmento ?? "") : String(empresaId);
  const lista = a.aliases.map((x) => x.trim()).filter(Boolean).slice(0, 30);
  await db.execute(sql`INSERT INTO atendimento_acoes (escopo,escopo_ref,codigo,rotulo,aliases,tipo_acao,parametros,ordem,ativo,atualizado_por)
    VALUES (${escopo},${ref},${a.codigo},${a.rotulo.trim().slice(0, 80)},${`{${lista.map((x) => `"${x.replace(/["\\]/g, "")}"`).join(",")}}`}::text[],
      ${a.tipoAcao},${JSON.stringify(a.parametros ?? {})}::jsonb,${a.ordem ?? 100},${a.ativo !== false},${por})
    ON CONFLICT (escopo,escopo_ref,codigo) DO UPDATE SET rotulo=EXCLUDED.rotulo,aliases=EXCLUDED.aliases,tipo_acao=EXCLUDED.tipo_acao,
      parametros=EXCLUDED.parametros,ordem=EXCLUDED.ordem,ativo=EXCLUDED.ativo,atualizado_em=NOW(),atualizado_por=EXCLUDED.atualizado_por`);
}
