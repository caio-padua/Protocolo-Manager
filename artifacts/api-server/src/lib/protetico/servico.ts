// Pax Protético (Coroa): regras puras e consultas por empresa. Tudo lido do banco; nada de texto de negócio fixo aqui.
import { sql } from "drizzle-orm";
import type { Executor } from "../odonto/odonto-servico";

export class ErroProtetico extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export const ROTULO_MAX = 40;
export const ROTULOS_PERMITIDOS = ["botao_recepcao"] as const;

/** Estoque abaixo do mínimo (mínimo 0 = sem controle). */
export const abaixoDoMinimo = (quantidade: number, minimo: number): boolean => minimo > 0 && quantidade < minimo;

/** Espessura mínima crítica (< 0,30 mm) citada na referência de produção; lente fina pede atenção. */
export const ESPESSURA_ATENCAO_MM = 0.3;
export const espessuraCritica = (mm: number | null): boolean => mm !== null && mm < ESPESSURA_ATENCAO_MM;

/** Minutos restantes do lote no forno; null quando ainda não iniciou. Nunca negativo. */
export function minutosRestantes(iniciadoEm: string | null, duracaoMin: number, agora: Date): number | null {
  if (!iniciadoEm) return null;
  const t = new Date(iniciadoEm).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, duracaoMin - Math.floor((agora.getTime() - t) / 60000));
}

export function rotuloValido(v: unknown): string {
  if (typeof v !== "string" || !v.trim()) throw new ErroProtetico(400, "Rótulo obrigatório.");
  const t = v.trim();
  if (t.length > ROTULO_MAX) throw new ErroProtetico(400, `Rótulo deve ter no máximo ${ROTULO_MAX} caracteres.`);
  return t;
}

export interface NovoCaso { clinicaOrigemNome?: string; clienteRef: string; dente: string; servico: string; material?: string; cor?: string; prazo?: string }

export function casoValido(b: Record<string, unknown>): NovoCaso {
  const txt = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const clienteRef = txt(b.clienteRef, 80), dente = txt(b.dente, 40), servico = txt(b.servico, 80);
  if (!clienteRef || !dente || !servico) throw new ErroProtetico(400, "Informe cliente, dente e serviço.");
  const prazo = txt(b.prazo, 10);
  if (prazo && !/^\d{4}-\d{2}-\d{2}$/.test(prazo)) throw new ErroProtetico(400, "Prazo deve ser AAAA-MM-DD.");
  return { clinicaOrigemNome: txt(b.clinicaOrigemNome, 80), clienteRef, dente, servico, material: txt(b.material, 60), cor: txt(b.cor, 20), prazo };
}

export async function panorama(exec: Executor, empresaId: number) {
  const [rotulos, etapas, casos, estoque, forno] = await Promise.all([
    exec(sql`SELECT chave, valor FROM protetico_rotulos WHERE empresa_id = ${empresaId}`),
    exec(sql`SELECT ordem, rotulo FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ativa ORDER BY ordem`),
    exec(sql`SELECT id, clinica_origem_nome, cliente_ref, dente, servico, material, cor, etapa_ordem, to_char(prazo,'YYYY-MM-DD') AS prazo,
               espessura_min_mm::float8 AS espessura_min_mm, simulado
             FROM protetico_casos WHERE empresa_id = ${empresaId} ORDER BY etapa_ordem DESC, prazo NULLS LAST, id`),
    exec(sql`SELECT id, item, cor, unidade, quantidade::float8 AS quantidade, minimo::float8 AS minimo, custo_centavos
             FROM protetico_estoque WHERE empresa_id = ${empresaId} AND ativo ORDER BY item, cor`),
    exec(sql`SELECT id, programa, casos, duracao_min, iniciado_em FROM protetico_forno_lotes WHERE empresa_id = ${empresaId} ORDER BY id`),
  ]);
  const agora = new Date();
  return {
    empresaId,
    rotulos: Object.fromEntries(rotulos.rows.map((r: any) => [r.chave, r.valor])),
    etapas: etapas.rows.map((r: any) => ({ ordem: Number(r.ordem), rotulo: r.rotulo })),
    casos: casos.rows.map((r: any) => ({
      id: Number(r.id), clinicaOrigemNome: r.clinica_origem_nome, clienteRef: r.cliente_ref, dente: r.dente, servico: r.servico,
      material: r.material, cor: r.cor, etapaOrdem: Number(r.etapa_ordem), prazo: r.prazo, espessuraMinMm: r.espessura_min_mm,
      espessuraCritica: espessuraCritica(r.espessura_min_mm), simulado: Boolean(r.simulado),
    })),
    estoque: estoque.rows.map((r: any) => ({
      id: Number(r.id), item: r.item, cor: r.cor, unidade: r.unidade, quantidade: r.quantidade, minimo: r.minimo,
      custoCentavos: Number(r.custo_centavos), abaixoDoMinimo: abaixoDoMinimo(r.quantidade, r.minimo),
    })),
    forno: forno.rows.map((r: any) => ({
      id: Number(r.id), programa: r.programa, casos: Number(r.casos), duracaoMin: Number(r.duracao_min),
      iniciadoEm: r.iniciado_em ? new Date(r.iniciado_em).toISOString() : null,
      minutosRestantes: minutosRestantes(r.iniciado_em ? new Date(r.iniciado_em).toISOString() : null, Number(r.duracao_min), agora),
    })),
  };
}

export async function avancarEtapa(exec: Executor, empresaId: number, casoId: number) {
  const c = await exec(sql`SELECT etapa_ordem FROM protetico_casos WHERE id = ${casoId} AND empresa_id = ${empresaId}`);
  if (!c.rows[0]) throw new ErroProtetico(404, "Caso não encontrado.");
  const max = await exec(sql`SELECT max(ordem)::int AS m FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ativa`);
  const atual = Number(c.rows[0].etapa_ordem);
  if (atual >= Number(max.rows[0]?.m ?? 0)) throw new ErroProtetico(409, "O caso já está na última etapa.");
  // Condição na própria atualização: dois cliques simultâneos não pulam etapa.
  const r = await exec(sql`UPDATE protetico_casos SET etapa_ordem = ${atual + 1}, atualizado_em = now()
    WHERE id = ${casoId} AND empresa_id = ${empresaId} AND etapa_ordem = ${atual} RETURNING etapa_ordem`);
  if (!r.rows[0]) throw new ErroProtetico(409, "O caso mudou de etapa em outra tela. Atualize.");
  return { id: casoId, etapaOrdem: Number(r.rows[0].etapa_ordem) };
}

export async function registrarCaso(exec: Executor, empresaId: number, n: NovoCaso) {
  const r = await exec(sql`INSERT INTO protetico_casos (empresa_id, clinica_origem_nome, cliente_ref, dente, servico, material, cor, etapa_ordem, prazo, simulado)
    VALUES (${empresaId}, ${n.clinicaOrigemNome ?? null}, ${n.clienteRef}, ${n.dente}, ${n.servico}, ${n.material ?? null}, ${n.cor ?? null}, 0, ${n.prazo ?? null}::date, true)
    RETURNING id`);
  return { id: Number(r.rows[0].id) };
}

export async function trocarRotulo(exec: Executor, empresaId: number, chave: string, valor: string) {
  if (!(ROTULOS_PERMITIDOS as readonly string[]).includes(chave)) throw new ErroProtetico(400, "Rótulo desconhecido.");
  await exec(sql`INSERT INTO protetico_rotulos (empresa_id, chave, valor) VALUES (${empresaId}, ${chave}, ${valor})
    ON CONFLICT (empresa_id, chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`);
  return { chave, valor };
}
