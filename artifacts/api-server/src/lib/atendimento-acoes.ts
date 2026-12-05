/**
 * Menu de ações da Central de Atendimento com herança global -> segmento -> clínica.
 * Cada ação tem código estável. Telegram usa teclado embutido (callback_data = "ac:<codigo>");
 * WhatsApp pela Evolution usa opção numerada, e a resposta numérica resolve a ação exata.
 * Nenhum botão nativo é presumido na Evolution. O adaptador oficial da Meta recebe a mesma lista pronta.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";

export type EscopoAcao = "global" | "segmento" | "especialidade" | "clinica";
export type TipoAcao = "documento" | "orientacao" | "humano" | "texto" | "modulo";

export interface AcaoMenu {
  codigo: string; rotulo: string; aliases: string[]; tipoAcao: TipoAcao;
  parametros: Record<string, unknown>; ordem: number; ativo: boolean; escopo: EscopoAcao;
  /** Identificador numérico estável da pergunta/ação na curadoria. */
  id?: number; escopoRef?: string;
}

const ORDEM_ESCOPO: Record<EscopoAcao, number> = { global: 0, segmento: 1, especialidade: 2, clinica: 3 };

export const SEGMENTOS = ["medicina", "odontologia", "fisioterapia", "estetica", "pilates", "nutricao", "personal_trainer"] as const;
export type Segmento = typeof SEGMENTOS[number];

/**
 * Nomes comerciais aprovados pelo proprietário, mapeados aos identificadores técnicos (estes NÃO mudam:
 * ficam gravados em ações e configurações). Rótulo de tela sempre sai daqui, nunca do identificador.
 */
export const ROTULO_SEGMENTO: Record<Segmento, string> = {
  medicina: "Medicina", odontologia: "Odontologia", fisioterapia: "Fisioterapia", estetica: "Estética", pilates: "Pilates",
  nutricao: "PAXCARE – Nutrição", personal_trainer: "PAXCARE Personal Trainer",
};
export const ROTULO_MODULO: Record<string, string> = {
  paxcare_nutrition: "PAXCARE – Nutrição", paxcare_fit: "PAXCARE Personal Trainer",
};

/**
 * Extensão real: segmentos que dependem de módulo próprio ainda não construído. A Central só aponta para o módulo
 * (sem copiar plano alimentar nem treino); enquanto o módulo não existir, a ação vira encaminhamento humano.
 */
export const INTEGRACAO_SEGMENTO: Partial<Record<Segmento, { modulo: string; implementado: boolean }>> = {
  // Fonte já existente: Órgão Dieta (plano alimentar) e Órgão Treino (ficha). Os apps comerciais PAXCARE ainda não existem como produto.
  nutricao: { modulo: "paxcare_nutrition", implementado: true },
  personal_trainer: { modulo: "paxcare_fit", implementado: true },
};

/** Pergunta de um segmento só aparece se a clínica oferece o segmento (ou a especialidade "segmento/especialidade"). */
export function filtrarPorHabilitacao(linhas: AcaoMenu[], habilitados: { segmentos: string[]; especialidades: string[] }): AcaoMenu[] {
  return linhas.filter((l) =>
    l.escopo === "global" || l.escopo === "clinica"
    || (l.escopo === "segmento" && habilitados.segmentos.includes(l.escopoRef ?? ""))
    || (l.escopo === "especialidade" && habilitados.especialidades.includes(l.escopoRef ?? "")));
}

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
    id BIGSERIAL PRIMARY KEY, escopo TEXT NOT NULL, escopo_ref TEXT NOT NULL DEFAULT '', codigo TEXT NOT NULL, rotulo TEXT NOT NULL,
    aliases TEXT[] NOT NULL DEFAULT '{}', tipo_acao TEXT NOT NULL,
    parametros JSONB NOT NULL DEFAULT '{}'::jsonb, ordem INTEGER NOT NULL DEFAULT 100, ativo BOOLEAN NOT NULL DEFAULT TRUE,
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_por INTEGER,
    UNIQUE (escopo, escopo_ref, codigo))`);
  // Restrições ampliadas (segmentos novos, especialidade e ação de módulo). Só troca regra; nenhuma linha é alterada.
  await exec.execute(sql`ALTER TABLE atendimento_acoes DROP CONSTRAINT IF EXISTS atendimento_acoes_escopo_check`);
  await exec.execute(sql`ALTER TABLE atendimento_acoes DROP CONSTRAINT IF EXISTS atendimento_acoes_tipo_acao_check`);
  await exec.execute(sql`ALTER TABLE atendimento_acoes DROP CONSTRAINT IF EXISTS atendimento_acoes_escopo_v2`);
  await exec.execute(sql`ALTER TABLE atendimento_acoes DROP CONSTRAINT IF EXISTS atendimento_acoes_tipo_v2`);
  await exec.execute(sql`ALTER TABLE atendimento_acoes ADD CONSTRAINT atendimento_acoes_escopo_v2 CHECK (escopo IN ('global','segmento','especialidade','clinica'))`);
  await exec.execute(sql`ALTER TABLE atendimento_acoes ADD CONSTRAINT atendimento_acoes_tipo_v2 CHECK (tipo_acao IN ('documento','orientacao','humano','texto','modulo'))`);
  // Habilitação por clínica: várias categorias (clínica multidisciplinar). Configuração da clínica, não dado de paciente.
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS empresa_atendimento_segmentos (
    empresa_id INTEGER NOT NULL, segmento TEXT NOT NULL, especialidade TEXT NOT NULL DEFAULT '',
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), atualizado_por INTEGER,
    PRIMARY KEY (empresa_id, segmento, especialidade))`);

  const semente = async (escopo: EscopoAcao, ref: string, codigo: string, rotulo: string, aliases: string[], tipo: TipoAcao, par: Record<string, unknown>, ordem: number) =>
    exec.execute(sql`INSERT INTO atendimento_acoes (escopo,escopo_ref,codigo,rotulo,aliases,tipo_acao,parametros,ordem)
      VALUES (${escopo},${ref},${codigo},${rotulo},${`{${aliases.map((a) => `"${a}"`).join(",")}}`}::text[],${tipo},${JSON.stringify(par)}::jsonb,${ordem})
      ON CONFLICT DO NOTHING`);
  // Regras gerais da plataforma (valem para qualquer segmento).
  await semente("global", "", "nota_fiscal", "Nota fiscal", ["nfse", "nota fiscal", "segunda via nota"], "documento", { tipo: "nota_fiscal", posicao: "ultimo", fonte: "financeiro" }, 30);
  await semente("global", "", "endereco", "Endereço da clínica", ["onde fica", "localizacao"], "orientacao", { assunto: "endereco" }, 50);
  await semente("global", "", "retorno", "Marcar retorno", ["retorno", "voltar na clinica"], "orientacao", { assunto: "retorno" }, 60);
  await semente("global", "", "falar_equipe", "Falar com a equipe", ["atendente", "humano"], "humano", {}, 90);
  // Perguntas do prontuário clínico (prescrição, protocolo, substâncias) pertencem a medicina e estética; antes eram globais.
  await exec.execute(sql`UPDATE atendimento_acoes SET escopo='segmento', escopo_ref='medicina'
    WHERE escopo='global' AND codigo IN ('segunda_via_formula','protocolo_anterior','substancias_utilizadas')
      AND NOT EXISTS (SELECT 1 FROM atendimento_acoes b WHERE b.escopo='segmento' AND b.escopo_ref='medicina' AND b.codigo=atendimento_acoes.codigo)`);
  for (const seg of ["medicina", "estetica"]) {
    await semente("segmento", seg, "segunda_via_formula", "Segunda via da última fórmula", ["segunda via receita", "ultima formula", "reenviar receita"], "documento", { tipo: "prescricao", posicao: "ultimo", fonte: "prontuario" }, 10);
    await semente("segmento", seg, "protocolo_anterior", "Protocolo anterior", ["penultimo protocolo", "protocolo anterior"], "documento", { tipo: "protocolo", posicao: "penultimo", fonte: "prontuario" }, 20);
    await semente("segmento", seg, "substancias_utilizadas", "Substâncias utilizadas", ["o que eu tomei", "quais substancias"], "orientacao", { assunto: "substancias", fonte: "prontuario" }, 40);
  }
  // Perguntas próprias de cada segmento: só orientações ratificadas pela clínica respondem; sem match = equipe.
  await semente("segmento", "odontologia", "odonto_marcar_avaliacao", "Marcar avaliação odontológica", ["avaliacao dentaria", "marcar dentista"], "orientacao", { assunto: "odonto_avaliacao" }, 15);
  await semente("segmento", "odontologia", "odonto_pos_procedimento", "Orientações após procedimento odontológico", ["pos extracao", "cuidados apos tratamento dentario"], "orientacao", { assunto: "odonto_pos" }, 25);
  await semente("segmento", "fisioterapia", "fisio_marcar_sessao", "Marcar sessão de fisioterapia", ["sessao de fisio", "marcar fisioterapia"], "orientacao", { assunto: "fisio_sessao" }, 15);
  await semente("segmento", "fisioterapia", "fisio_exercicios_casa", "Exercícios orientados para casa", ["exercicios da fisio", "alongamentos"], "orientacao", { assunto: "fisio_exercicios" }, 25);
  await semente("segmento", "pilates", "pilates_horarios", "Horários das aulas de pilates", ["aula de pilates", "grade do pilates"], "orientacao", { assunto: "pilates_horarios" }, 15);
  await semente("segmento", "nutricao", "nutri_plano_alimentar", "Meu plano alimentar", ["minha dieta", "plano alimentar"], "modulo", { modulo: "paxcare_nutrition", funcao: "plano_alimentar", tipo: "plano_alimentar", posicao: "ultimo", fonte: "orgao_dieta" }, 15);
  await semente("segmento", "personal_trainer", "fit_meu_treino", "Meu treino", ["minha ficha de treino", "treino da semana"], "modulo", { modulo: "paxcare_fit", funcao: "treino", tipo: "treino", posicao: "ultimo", fonte: "orgao_treino" }, 15);
  // Ações já semeadas antes da ligação: só completam o apontamento (sem trocar rótulo, aliases nem ordem).
  await exec.execute(sql`UPDATE atendimento_acoes SET parametros = parametros || '{"tipo":"plano_alimentar","posicao":"ultimo","fonte":"orgao_dieta"}'::jsonb WHERE codigo='nutri_plano_alimentar' AND NOT (parametros ? 'tipo')`);
  await exec.execute(sql`UPDATE atendimento_acoes SET parametros = parametros || '{"tipo":"treino","posicao":"ultimo","fonte":"orgao_treino"}'::jsonb WHERE codigo='fit_meu_treino' AND NOT (parametros ? 'tipo')`);
}

let pronto: Promise<void> | null = null;
export const garantirAcoes = () => (pronto ??= migrarAcoes(db).catch((e) => { pronto = null; throw e; }));

export interface Habilitacao { segmentos: string[]; especialidades: string[]; origem: "configurada" | "derivada_do_cadastro" }

/** Categorias habilitadas da clínica. Sem configuração, deriva de empresas.area_atuacao (medicina por padrão). */
export async function habilitacaoDaClinica(empresaId: number): Promise<Habilitacao> {
  await garantirAcoes();
  const r = await db.execute(sql`SELECT segmento,especialidade FROM empresa_atendimento_segmentos WHERE empresa_id=${empresaId}`);
  const linhas = r.rows as Array<{ segmento: string; especialidade: string }>;
  if (linhas.length) {
    return {
      segmentos: [...new Set(linhas.map((x) => x.segmento))],
      especialidades: linhas.filter((x) => x.especialidade).map((x) => `${x.segmento}/${x.especialidade}`), origem: "configurada",
    };
  }
  const a = await db.execute(sql`SELECT area_atuacao FROM empresas WHERE id=${empresaId}`);
  const area = norm(String((a.rows[0] as { area_atuacao?: string | null } | undefined)?.area_atuacao ?? "")).replace(/ /g, "_");
  const seg = (SEGMENTOS as readonly string[]).includes(area) ? area : "medicina";
  return { segmentos: [seg], especialidades: [], origem: "derivada_do_cadastro" };
}

export async function definirHabilitacao(empresaId: number, itens: Array<{ segmento: string; especialidade?: string }>, por: number | null): Promise<void> {
  await garantirAcoes();
  const validos = itens.filter((i) => (SEGMENTOS as readonly string[]).includes(i.segmento));
  if (!validos.length) throw new Error("segmento_invalido");
  // Reescreve apenas a configuração da clínica (nenhum dado de paciente ou ação é tocado).
  await db.execute(sql`DELETE FROM empresa_atendimento_segmentos WHERE empresa_id=${empresaId}`);
  for (const i of validos) {
    await db.execute(sql`INSERT INTO empresa_atendimento_segmentos (empresa_id,segmento,especialidade,atualizado_por)
      VALUES (${empresaId},${i.segmento},${(i.especialidade ?? "").trim().slice(0, 60)},${por}) ON CONFLICT DO NOTHING`);
  }
}

export async function segmentoDaClinica(empresaId: number): Promise<string> {
  return (await habilitacaoDaClinica(empresaId)).segmentos.join(",");
}

export async function menuDaClinica(empresaId: number, opcoes: { incluirInativas?: boolean } = {}): Promise<{ segmento: string; segmentos: string[]; acoes: AcaoMenu[] }> {
  await garantirAcoes();
  const hab = await habilitacaoDaClinica(empresaId);
  const r = await db.execute(sql`SELECT id,escopo,escopo_ref,codigo,rotulo,aliases,tipo_acao,parametros,ordem,ativo FROM atendimento_acoes
    WHERE escopo IN ('global','segmento','especialidade') OR (escopo='clinica' AND escopo_ref=${String(empresaId)})`);
  const todas = (r.rows as Array<Record<string, unknown>>).map((x): AcaoMenu => ({
    id: Number(x.id), escopoRef: String(x.escopo_ref),
    escopo: x.escopo as EscopoAcao, codigo: String(x.codigo), rotulo: String(x.rotulo), aliases: (x.aliases as string[]) ?? [],
    tipoAcao: x.tipo_acao as TipoAcao, parametros: (x.parametros as Record<string, unknown>) ?? {}, ordem: Number(x.ordem), ativo: x.ativo === true,
  }));
  const linhas = filtrarPorHabilitacao(todas, hab);
  return { segmento: hab.segmentos.join(", "), segmentos: hab.segmentos, acoes: opcoes.incluirInativas ? linhas : combinarCamadas(linhas) };
}

export async function salvarAcao(empresaId: number, escopo: EscopoAcao, a: {
  codigo: string; rotulo: string; aliases: string[]; tipoAcao: TipoAcao; ordem?: number; ativo?: boolean; parametros?: Record<string, unknown>;
}, por: number | null, segmento?: string): Promise<void> {
  await garantirAcoes();
  if (!/^[a-z0-9_]{2,40}$/.test(a.codigo)) throw new Error("codigo_invalido");
  if (escopo === "global") throw new Error("escopo_invalido");
  if (escopo !== "clinica") {
    const hab = await habilitacaoDaClinica(empresaId);
    if (!segmento || !hab.segmentos.includes(segmento.split("/")[0])) throw new Error("segmento_nao_habilitado");
  }
  const ref = escopo === "clinica" ? String(empresaId) : String(segmento ?? "");
  const lista = a.aliases.map((x) => x.trim()).filter(Boolean).slice(0, 30);
  await db.execute(sql`INSERT INTO atendimento_acoes (escopo,escopo_ref,codigo,rotulo,aliases,tipo_acao,parametros,ordem,ativo,atualizado_por)
    VALUES (${escopo},${ref},${a.codigo},${a.rotulo.trim().slice(0, 80)},${`{${lista.map((x) => `"${x.replace(/["\\]/g, "")}"`).join(",")}}`}::text[],
      ${a.tipoAcao},${JSON.stringify(a.parametros ?? {})}::jsonb,${a.ordem ?? 100},${a.ativo !== false},${por})
    ON CONFLICT (escopo,escopo_ref,codigo) DO UPDATE SET rotulo=EXCLUDED.rotulo,aliases=EXCLUDED.aliases,tipo_acao=EXCLUDED.tipo_acao,
      parametros=EXCLUDED.parametros,ordem=EXCLUDED.ordem,ativo=EXCLUDED.ativo,atualizado_em=NOW(),atualizado_por=EXCLUDED.atualizado_por`);
}

/** Ação de módulo ainda não construído nunca finge resposta: devolve motivo para encaminhar à equipe. */
export function resolverExecucaoAcao(a: AcaoMenu): { executavel: boolean; motivo: string | null } {
  if (a.tipoAcao !== "modulo") return { executavel: true, motivo: null };
  const mod = String(a.parametros.modulo ?? "");
  const conhecido = Object.values(INTEGRACAO_SEGMENTO).find((x) => x?.modulo === mod);
  return conhecido?.implementado ? { executavel: true, motivo: null } : { executavel: false, motivo: `modulo_${mod || "desconhecido"}_nao_implementado` };
}
