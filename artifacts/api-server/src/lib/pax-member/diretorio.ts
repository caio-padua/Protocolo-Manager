/**
 * PAX MEMBER — diretório de clínicas por categoria e especialidade, visto pelo titular no PAXCARE.
 * Somente LEITURA. Não concede acesso, não cria vínculo e não toca prontuário: mostra o que a rede oferece
 * e marca onde a pessoa JÁ é cliente, lendo as três fontes que já existem:
 *   1. cadastro original (clients.empresa_id, a empresa protetora, nunca muda)
 *   2. vínculo adicional de clínica (cliente_clinicas_vinculadas, ativo = sem data de revogação)
 *   3. vínculo PAX Member aceito (pax_member_vinculos, estado "ativo")
 * Categorias e especialidades vêm do cadastro (segmentos_catalogo / segmentos_especialidades), nunca digitadas aqui.
 * Só entram empresas do tipo clínica, ativas. A cópia oculta de segurança (genesis_seed) nunca aparece.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirPaxMember } from "./schema";

type Linhas<T> = { rows: T[] };
const rows = async <T>(q: SQL): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;

export type OrigemCliente = "cadastro" | "vinculo_adicional" | "pax_member";
export const ROTULO_ORIGEM: Record<OrigemCliente, string> = {
  cadastro: "Cadastro original",
  vinculo_adicional: "Vínculo adicional",
  pax_member: "Vínculo PAX Member",
};
const ORDEM_ORIGEM: OrigemCliente[] = ["cadastro", "vinculo_adicional", "pax_member"];

/** Linha crua: uma empresa em uma categoria (e, se houver, uma especialidade). */
export interface LinhaClinica {
  empresaId: number; nome: string; cidade: string | null; estado: string | null;
  segmentoId: number; segmentoSlug: string; segmentoNome: string; segmentoOrdem: number;
  especialidadeId: number | null; especialidadeNome: string | null; especialidadeOrdem: number | null;
}

export interface ClinicaDto {
  empresaId: number; nome: string; cidade: string | null; estado: string | null;
  especialidades: string[]; souCliente: boolean; origens: { codigo: OrigemCliente; rotulo: string }[];
}
export interface EspecialidadeDto { id: number | null; nome: string; clinicas: number; souClienteEm: number }
export interface CategoriaDto {
  id: number; slug: string; nome: string; clinicas: number; souClienteEm: number;
  especialidades: EspecialidadeDto[]; lista: ClinicaDto[];
}
export interface DiretorioDto {
  totais: { clinicas: number; categorias: number; souClienteEm: number };
  categorias: CategoriaDto[];
}

const SEM_ESPECIALIDADE = "Sem especialidade informada";
const cmp = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });

/** Monta o diretório. Função pura: recebe linhas e mapa de origens e devolve a árvore categoria → especialidade → clínica. */
export function montarDiretorio(linhas: LinhaClinica[], origens: Map<number, Set<OrigemCliente>>): DiretorioDto {
  const porCategoria = new Map<number, { cat: LinhaClinica; clinicas: Map<number, { c: LinhaClinica; esp: Map<string, number | null> }> }>();
  for (const l of linhas) {
    let g = porCategoria.get(l.segmentoId);
    if (!g) { g = { cat: l, clinicas: new Map() }; porCategoria.set(l.segmentoId, g); }
    let c = g.clinicas.get(l.empresaId);
    if (!c) { c = { c: l, esp: new Map() }; g.clinicas.set(l.empresaId, c); }
    c.esp.set(l.especialidadeNome ?? SEM_ESPECIALIDADE, l.especialidadeId);
  }
  const todas = new Set<number>(); const minhas = new Set<number>();
  const categorias: CategoriaDto[] = [...porCategoria.values()]
    .sort((a, b) => a.cat.segmentoOrdem - b.cat.segmentoOrdem || cmp(a.cat.segmentoNome, b.cat.segmentoNome))
    .map(({ cat, clinicas }) => {
      const lista: ClinicaDto[] = [...clinicas.values()].map(({ c, esp }) => {
        const o = origens.get(c.empresaId) ?? new Set<OrigemCliente>();
        todas.add(c.empresaId); if (o.size > 0) minhas.add(c.empresaId);
        return {
          empresaId: c.empresaId, nome: c.nome, cidade: c.cidade, estado: c.estado,
          especialidades: [...esp.keys()].sort(cmp), souCliente: o.size > 0,
          origens: ORDEM_ORIGEM.filter((k) => o.has(k)).map((k) => ({ codigo: k, rotulo: ROTULO_ORIGEM[k] })),
        };
      }).sort((a, b) => Number(b.souCliente) - Number(a.souCliente) || cmp(a.nome, b.nome));
      const espMap = new Map<string, EspecialidadeDto>();
      for (const [, { c, esp }] of clinicas) {
        const cliente = (origens.get(c.empresaId)?.size ?? 0) > 0;
        for (const [nome, id] of esp) {
          const e = espMap.get(nome) ?? { id, nome, clinicas: 0, souClienteEm: 0 };
          e.clinicas += 1; if (cliente) e.souClienteEm += 1; espMap.set(nome, e);
        }
      }
      return {
        id: cat.segmentoId, slug: cat.segmentoSlug, nome: cat.segmentoNome, clinicas: lista.length,
        souClienteEm: lista.filter((x) => x.souCliente).length,
        especialidades: [...espMap.values()].sort((a, b) => cmp(a.nome, b.nome)), lista,
      };
    });
  return { totais: { clinicas: todas.size, categorias: categorias.length, souClienteEm: minhas.size }, categorias };
}

export async function diretorioDoTitular(clientId: number): Promise<DiretorioDto> {
  await garantirPaxMember();
  const brutas = await rows<{
    empresa_id: number; nome: string; cidade: string | null; estado: string | null;
    seg_id: number; seg_slug: string; seg_nome: string; seg_ordem: number;
    esp_id: number | null; esp_nome: string | null; esp_ordem: number | null;
  }>(sql`
    SELECT e.id AS empresa_id, e.nome, e.cidade, e.estado,
           sc.id AS seg_id, sc.slug AS seg_slug, sc.nome AS seg_nome, sc.ordem AS seg_ordem,
           se.id AS esp_id, se.nome AS esp_nome, se.ordem AS esp_ordem
      FROM empresas e
      JOIN empresa_segmentos es ON es.empresa_id = e.id
      JOIN segmentos_catalogo sc ON sc.id = es.segmento_id AND sc.ativo
      LEFT JOIN segmentos_especialidades se ON se.id = es.especialidade_id
     WHERE e.ativa AND e.status = 'ATIVO' AND e.tipo = 'clinic'`);
  const linhas: LinhaClinica[] = brutas.map((r) => ({
    empresaId: r.empresa_id, nome: r.nome, cidade: r.cidade, estado: r.estado,
    segmentoId: r.seg_id, segmentoSlug: r.seg_slug, segmentoNome: r.seg_nome, segmentoOrdem: r.seg_ordem,
    especialidadeId: r.esp_id, especialidadeNome: r.esp_nome, especialidadeOrdem: r.esp_ordem,
  }));

  return montarDiretorio(linhas, await origensDoCliente(clientId));
}

/** Empresas onde a pessoa é cliente, com a origem de cada vínculo. Fonte única do diretório, das recomendações e das avaliações. */
export async function origensDoCliente(clientId: number): Promise<Map<number, Set<OrigemCliente>>> {
  const origens = new Map<number, Set<OrigemCliente>>();
  const marcar = (empresaId: number, o: OrigemCliente) => { const s = origens.get(empresaId) ?? new Set<OrigemCliente>(); s.add(o); origens.set(empresaId, s); };
  for (const r of await rows<{ empresa_id: number | null }>(sql`SELECT empresa_id FROM clients WHERE id = ${clientId} AND deleted_at IS NULL`)) {
    if (r.empresa_id) marcar(r.empresa_id, "cadastro");
  }
  for (const r of await rows<{ empresa_id: number }>(sql`SELECT empresa_id FROM cliente_clinicas_vinculadas WHERE client_id = ${clientId} AND revogado_em IS NULL`)) {
    marcar(r.empresa_id, "vinculo_adicional");
  }
  for (const r of await rows<{ empresa_id: number }>(sql`SELECT empresa_id FROM pax_member_vinculos WHERE client_id = ${clientId} AND estado = 'ativo' AND revogado_em IS NULL`)) {
    marcar(r.empresa_id, "pax_member");
  }
  return origens;
}
