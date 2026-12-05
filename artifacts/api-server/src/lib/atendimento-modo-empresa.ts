/**
 * Modo do atendimento automático POR EMPRESA e POR CANAL (multiclínica).
 * Resolve o bloqueio global: antes, o interruptor `atendimento.ia.modo` valia para todas as clínicas.
 * Regra: se a clínica tem linha própria para o canal, ela manda; sem linha, vale o padrão global antigo (preservado).
 * "modo" decide QUEM é atendido (desligado | lista | ligado). Quem escreve o texto continua sendo a curadoria
 * aprovada; a IA de classificação tem interruptor próprio (atendimento_clinica_config.ia_classificacao_habilitada).
 * Migração aditiva. Toda mudança é auditada (quem, quando, antes, depois).
 */
import { pool } from "@workspace/db";

export type ModoAtendimento3 = "desligado" | "lista" | "ligado";
export type CanalModo = "whatsapp" | "telegram";
export const MODOS_VALIDOS: ModoAtendimento3[] = ["desligado", "lista", "ligado"];

let pronto: Promise<void> | null = null;
export function garantirModoEmpresa(): Promise<void> {
  pronto ??= (async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("SELECT pg_advisory_xact_lock(19872029)");
      await c.query(`CREATE TABLE IF NOT EXISTS atendimento_modo_empresa (
        empresa_id INTEGER NOT NULL,
        canal TEXT NOT NULL CHECK (canal IN ('whatsapp','telegram')),
        modo TEXT NOT NULL CHECK (modo IN ('desligado','lista','ligado')),
        permitidos INTEGER[] NOT NULL DEFAULT '{}',
        atualizado_por INTEGER,
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (empresa_id, canal))`);
      await c.query(`CREATE TABLE IF NOT EXISTS atendimento_modo_empresa_log (
        id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, canal TEXT NOT NULL,
        modo_anterior TEXT, modo_novo TEXT NOT NULL, motivo TEXT NOT NULL, alterado_por INTEGER,
        alterado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => undefined);
      pronto = null;
      throw e;
    } finally { c.release(); }
  })();
  return pronto;
}

export async function lerModoEmpresa(empresaId: number, canal: CanalModo): Promise<{ modo: ModoAtendimento3; permitidos: Set<number> } | null> {
  await garantirModoEmpresa();
  const r = await pool.query(`SELECT modo,permitidos FROM atendimento_modo_empresa WHERE empresa_id=$1 AND canal=$2`, [empresaId, canal]);
  const x = r.rows[0] as { modo: ModoAtendimento3; permitidos: number[] } | undefined;
  return x ? { modo: x.modo, permitidos: new Set(x.permitidos.filter((n) => Number.isSafeInteger(n) && n > 0)) } : null;
}

export class ModoInvalido extends Error {}

export async function definirModoEmpresa(p: {
  empresaId: number; canal: CanalModo; modo: ModoAtendimento3; permitidos?: number[]; motivo: string; usuarioId: number | null;
}): Promise<void> {
  await garantirModoEmpresa();
  const motivo = (p.motivo ?? "").trim();
  if (motivo.length < 3 || motivo.length > 300) throw new ModoInvalido("motivo_obrigatorio");
  if (!MODOS_VALIDOS.includes(p.modo)) throw new ModoInvalido("modo_invalido");
  if (!["whatsapp", "telegram"].includes(p.canal)) throw new ModoInvalido("canal_invalido");
  const lista = [...new Set(p.permitidos ?? [])];
  if (!lista.every((n) => Number.isSafeInteger(n) && n > 0)) throw new ModoInvalido("permitidos_invalidos");
  if (lista.length) {
    // Só clientes da própria clínica podem entrar na lista (isolamento entre empresas).
    const r = await pool.query(`SELECT COUNT(*)::int AS n FROM clients WHERE empresa_id=$1 AND id=ANY($2::int[])`, [p.empresaId, lista]);
    if (r.rows[0].n !== lista.length) throw new ModoInvalido("cliente_de_outra_clinica");
  }
  if (p.modo === "lista" && lista.length === 0) throw new ModoInvalido("lista_vazia");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const ant = await c.query(`SELECT modo FROM atendimento_modo_empresa WHERE empresa_id=$1 AND canal=$2 FOR UPDATE`, [p.empresaId, p.canal]);
    await c.query(
      `INSERT INTO atendimento_modo_empresa (empresa_id,canal,modo,permitidos,atualizado_por) VALUES ($1,$2,$3,$4::int[],$5)
       ON CONFLICT (empresa_id,canal) DO UPDATE SET modo=EXCLUDED.modo,permitidos=EXCLUDED.permitidos,atualizado_por=EXCLUDED.atualizado_por,atualizado_em=NOW()`,
      [p.empresaId, p.canal, p.modo, lista, p.usuarioId]);
    await c.query(
      `INSERT INTO atendimento_modo_empresa_log (empresa_id,canal,modo_anterior,modo_novo,motivo,alterado_por) VALUES ($1,$2,$3,$4,$5,$6)`,
      [p.empresaId, p.canal, ant.rows[0]?.modo ?? null, p.modo, motivo, p.usuarioId]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally { c.release(); }
}

export async function lerModosEmpresa(empresaId: number) {
  await garantirModoEmpresa();
  const [estado, historico] = await Promise.all([
    pool.query(`SELECT canal,modo,permitidos,atualizado_por,atualizado_em FROM atendimento_modo_empresa WHERE empresa_id=$1 ORDER BY canal`, [empresaId]),
    pool.query(`SELECT canal,modo_anterior,modo_novo,motivo,alterado_por,alterado_em FROM atendimento_modo_empresa_log WHERE empresa_id=$1 ORDER BY id DESC LIMIT 50`, [empresaId]),
  ]);
  return { estado: estado.rows, historico: historico.rows };
}
