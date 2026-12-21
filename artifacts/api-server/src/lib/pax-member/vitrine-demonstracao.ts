/**
 * PAX MEMBER — vitrines e avaliações DEMONSTRATIVAS (somente desenvolvimento).
 * Escolhe clínicas JÁ cadastradas (nunca cria empresa), publica uma vitrine marcada `sintetico` e liga o módulo.
 * Regra de Ouro: nada é sobrescrito nem apagado. Clínica que já tem registro de vitrine fica como está; avaliação demonstrativa só entra
 * em clínica que ainda não tem nenhuma demonstrativa. Avaliação demonstrativa não tem cliente (client_id nulo) e nunca mostra nome.
 * Sem preço, sem cobrança, sem envio: o módulo é só uma chave liga/desliga.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirVitrine } from "./vitrine-schema";

type Linhas<T> = { rows: T[] };
const rows = async <T>(q: SQL): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;

export const ATIVADO_POR_DEMONSTRACAO = "demonstracao-dev";
/** Clínicas que a demonstração sempre inclui, se existirem como clínica ativa (Instituto Pádua, Padumann, Esteves). */
export const CLINICAS_FIXAS: readonly number[] = [5, 14, 15];
const POR_CATEGORIA = 2;

interface TextoCategoria { chamada: string; diferencial: string; destaques: string[]; sobre: string }
/** Textos de demonstração por categoria (slug do cadastro). Categoria sem texto próprio usa o genérico. Tudo editável na aba "Vitrine PAX Member". */
export const TEXTOS: Readonly<Record<string, TextoCategoria>> = {
  medicina: {
    chamada: "Cuidado médico contínuo, com plano claro e acompanhamento próximo.",
    diferencial: "Consulta longa, plano de cuidado escrito e retorno programado: o cliente sabe o que será feito e quando será reavaliado.",
    destaques: ["Plano de cuidado por escrito", "Retorno programado", "Exames explicados na consulta"],
    sobre: "Clínica médica parceira do PAX Member, com equipe que acompanha o cliente entre uma consulta e outra.",
  },
  odontologia: {
    chamada: "Sorriso planejado antes do primeiro procedimento.",
    diferencial: "Planejamento digital apresentado ao cliente antes de começar, com etapas e prazos combinados.",
    destaques: ["Planejamento do sorriso", "Etapas e prazos combinados", "Retorno de manutenção"],
    sobre: "Clínica odontológica parceira do PAX Member, com foco em planejamento e manutenção.",
  },
  "educacao-fisica": {
    chamada: "Treino ajustado ao seu corpo e à sua rotina.",
    diferencial: "Avaliação física inicial e reavaliações periódicas, com metas combinadas com o cliente.",
    destaques: ["Avaliação física inicial", "Reavaliação periódica", "Metas combinadas"],
    sobre: "Espaço de treino parceiro do PAX Member, com acompanhamento individual.",
  },
  nutricao: {
    chamada: "Alimentação possível de manter no dia a dia.",
    diferencial: "Plano alimentar montado a partir da rotina real do cliente, com ajustes a cada retorno.",
    destaques: ["Plano a partir da rotina real", "Ajuste a cada retorno", "Orientação para compras"],
    sobre: "Clínica de nutrição parceira do PAX Member, com retornos curtos e frequentes.",
  },
  fisioterapia: {
    chamada: "Movimento de volta, com metas que você acompanha.",
    diferencial: "Avaliação funcional no início e a cada ciclo, com metas de movimento registradas e mostradas ao cliente.",
    destaques: ["Avaliação funcional", "Metas de movimento", "Orientação para casa"],
    sobre: "Clínica de fisioterapia parceira do PAX Member, com plano individual de reabilitação.",
  },
  "biomedicina-estetica": {
    chamada: "Estética com indicação clara e resultado combinado.",
    diferencial: "Avaliação prévia e plano por etapas, sem pacote fechado antes de entender o que o cliente precisa.",
    destaques: ["Avaliação prévia", "Plano por etapas", "Retorno para ajuste"],
    sobre: "Clínica de estética parceira do PAX Member, com avaliação antes de qualquer procedimento.",
  },
};
const TEXTO_GENERICO: TextoCategoria = {
  chamada: "Atendimento próximo e plano combinado com o cliente.",
  diferencial: "Primeira conversa para entender o objetivo do cliente e plano combinado por escrito, com retornos programados.",
  destaques: ["Plano combinado", "Retornos programados"],
  sobre: "Clínica parceira do PAX Member.",
};
const COMENTARIOS: readonly string[] = [
  "Fui bem recebido e o plano ficou claro desde o primeiro dia.",
  "Atendimento atencioso e pontual.",
  "Explicaram cada etapa com calma e responderam às minhas dúvidas.",
  "Ambiente organizado e equipe educada.",
  "Gostei do acompanhamento depois da consulta.",
  "Resolveram o que eu precisava sem enrolação.",
];

export interface AvaliacaoDemo { atendimento: number; qualidade: number; comentario: string }
/**
 * Avaliações deterministas para uma clínica (mesmas entradas, mesma saída). Retorna lista vazia para algumas clínicas de propósito:
 * assim a tela mostra também o estado "Sem avaliações".
 */
export function avaliacoesDemonstrativas(empresaId: number): AvaliacaoDemo[] {
  if (empresaId % 4 === 3) return [];
  const qtd = 3 + (empresaId % 5); // 3 a 7
  const lista: AvaliacaoDemo[] = [];
  for (let i = 0; i < qtd; i++) {
    const base = 3 + ((empresaId + i * 2) % 3); // 3, 4 ou 5
    const atendimento = Math.min(5, base + (i % 2 === 0 ? 1 : 0));
    const qualidade = Math.max(1, Math.min(5, base + ((empresaId + i) % 4 === 0 ? -1 : 0)));
    lista.push({ atendimento, qualidade, comentario: i < 3 ? COMENTARIOS[(empresaId + i) % COMENTARIOS.length]! : "" });
  }
  return lista;
}

interface Candidata { id: number; estado: string | null; slug: string }

/**
 * Escolhe até `porCategoria` clínicas ativas por categoria, em estados diferentes, mais as fixas. Determinístico (ordem por id).
 * As fixas NÃO ocupam vaga da categoria: quem já é cliente delas deixa de vê-las como recomendação, e a categoria precisa continuar com opções.
 */
export function escolherClinicas(candidatas: Candidata[], fixas: readonly number[], porCategoria: number): number[] {
  const fixasExistentes = new Set<number>(fixas.filter((id) => candidatas.some((c) => c.id === id)));
  const escolhidas = new Set<number>(fixasExistentes);
  const porSlug = new Map<string, Candidata[]>();
  for (const c of [...candidatas].sort((a, b) => a.id - b.id)) { const l = porSlug.get(c.slug) ?? []; l.push(c); porSlug.set(c.slug, l); }
  for (const lista of porSlug.values()) {
    const ufs = new Set<string>(); let n = 0;
    for (const c of lista) { if (escolhidas.has(c.id) && !fixasExistentes.has(c.id)) { n++; if (c.estado) ufs.add(c.estado.toUpperCase()); } }
    for (const c of lista) {
      if (n >= porCategoria) break;
      const uf = (c.estado ?? "").toUpperCase();
      if (escolhidas.has(c.id) || !uf || ufs.has(uf)) continue;
      escolhidas.add(c.id); ufs.add(uf); n++;
    }
  }
  return [...escolhidas].sort((a, b) => a - b);
}

export interface ResultadoDemonstracao { clinicas: number[]; vitrinesNovas: number[]; vitrinesJaExistentes: number[]; avaliacoesNovas: number }

export async function semearVitrinesDemonstracao(): Promise<ResultadoDemonstracao> {
  if (process.env["NODE_ENV"] === "production") throw new Error("Demonstração não roda em produção.");
  await garantirVitrine();
  const cand = await rows<{ id: number; estado: string | null; slug: string }>(sql`
    SELECT DISTINCT e.id, e.estado, sc.slug FROM empresas e
      JOIN empresa_segmentos es ON es.empresa_id = e.id JOIN segmentos_catalogo sc ON sc.id = es.segmento_id AND sc.ativo
     WHERE e.ativa = true AND e.status = 'ATIVO' AND e.tipo = 'clinic'`);
  const clinicas = escolherClinicas(cand, CLINICAS_FIXAS, POR_CATEGORIA);
  const novas: number[] = []; const jaTinham: number[] = []; let aval = 0;
  for (const id of clinicas) {
    const slugs = cand.filter((c) => c.id === id).map((c) => c.slug).sort();
    const t = slugs.map((s) => TEXTOS[s]).find(Boolean) ?? TEXTO_GENERICO;
    const ins = await rows<{ empresa_id: number }>(sql`
      INSERT INTO empresa_vitrine (empresa_id, modulo_ativo, modulo_ativado_em, modulo_ativado_por, publicada, chamada, diferencial, sobre, destaques, sintetico)
      VALUES (${id}, true, NOW(), ${ATIVADO_POR_DEMONSTRACAO}, true, ${t.chamada}, ${t.diferencial}, ${t.sobre}, ${sql`ARRAY[${sql.join(t.destaques.map((d) => sql`${d}`), sql`, `)}]::text[]`}, true)
      ON CONFLICT (empresa_id) DO NOTHING RETURNING empresa_id`);
    (ins[0] ? novas : jaTinham).push(id);
    const jaTemDemo = await rows<{ n: number }>(sql`SELECT COUNT(*)::int AS n FROM empresa_avaliacoes WHERE empresa_id = ${id} AND sintetico = true AND client_id IS NULL`);
    if ((jaTemDemo[0]?.n ?? 0) === 0) {
      for (const a of avaliacoesDemonstrativas(id)) {
        await db.execute(sql`INSERT INTO empresa_avaliacoes (empresa_id, client_id, atendimento, qualidade, comentario, sintetico) VALUES (${id}, NULL, ${a.atendimento}, ${a.qualidade}, ${a.comentario}, true)`);
        aval++;
      }
    }
  }
  return { clinicas, vitrinesNovas: novas, vitrinesJaExistentes: jaTinham, avaliacoesNovas: aval };
}
