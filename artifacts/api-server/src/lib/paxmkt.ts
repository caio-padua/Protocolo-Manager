import type { NextFunction, Request, Response } from "express";
import type { Pool } from "pg";

export const SUBMODULOS = ["paxtraffic", "paxlead", "paxcrm", "paxbrand"] as const;
export type Submodulo = (typeof SUBMODULOS)[number];
export const NOMES_SUBMODULOS: Record<Submodulo, string> = { paxtraffic: "PAXTRAFFIC", paxlead: "PAXLEAD", paxcrm: "PAXCRM", paxbrand: "PAXBRAND" };

export class ErroPaxmkt extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type Db = Pick<Pool, "query">;

/**
 * Executa fn numa transação com o papel SEM privilégio (paxmkt_app) e a empresa informada: o RLS do banco passa a valer.
 * Qualquer falha (papel ausente, banco fora) propaga o erro e desfaz tudo: falha fechada.
 */
export async function comEmpresa<T>(pool: Pick<Pool, "connect">, empresaId: number, fn: (db: Db) => Promise<T>): Promise<T> {
  if (!Number.isSafeInteger(empresaId) || empresaId < 1) throw new ErroPaxmkt(400, "Empresa inválida.");
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL ROLE paxmkt_app");
    await c.query("SELECT set_config('app.paxmkt_empresa', $1, true)", [String(empresaId)]);
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    c.release();
  }
}

/**
 * Serialização por empresa: toda ALTERAÇÃO de licença (geral ou de módulo) pega o cadeado exclusivo; toda LEITURA autorizada de dado
 * pega o cadeado compartilhado até o fim da transação. Assim a revogação espera as leituras em andamento e nenhuma leitura
 * começa com autorização velha (sem acesso residual). Cadeados são liberados sozinhos no COMMIT/ROLLBACK.
 */
export const CLASSE_CADEADO_LICENCA = 7101;
export async function travarLicenca(db: Db, empresaId: number, exclusivo: boolean) {
  await db.query(`SELECT ${exclusivo ? "pg_advisory_xact_lock" : "pg_advisory_xact_lock_shared"}($1, $2)`, [CLASSE_CADEADO_LICENCA, empresaId]);
}

/** Licença ativa? SEM linha = não contratado (bloqueado). Lê o banco a cada chamada: revogação vale na hora. */
export async function licencaDaEmpresa(db: Db, empresaId: number): Promise<{ ativa: boolean; submodulos: string[] }> {
  const r = await db.query(`SELECT status, submodulos FROM paxmkt_licencas WHERE empresa_id=$1`, [empresaId]);
  const l = r.rows[0];
  return l && l.status === "ativa" ? { ativa: true, submodulos: l.submodulos } : { ativa: false, submodulos: [] };
}

export type EstadoLicenca = "active" | "blocked" | "revoked";
/** Estado completo para o contrato v1: sem linha = blocked (não contratado); revogada = revoked. */
export async function estadoDaLicenca(db: Db, empresaId: number): Promise<{ state: EstadoLicenca; modules: string[] }> {
  const r = await db.query(`SELECT status, submodulos FROM paxmkt_licencas WHERE empresa_id=$1`, [empresaId]);
  const l = r.rows[0];
  if (!l) return { state: "blocked", modules: [] };
  return l.status === "ativa" ? { state: "active", modules: l.submodulos } : { state: "revoked", modules: [] };
}

/** Só o dono da plataforma concede ou revoga licença; revogar preserva o registro. */
export async function definirLicenca(db: Db, empresaId: number, status: "ativa" | "revogada", submodulos: string[], ator: number | null, origem: "dono" | "sincronia" = "dono") {
  if (!Number.isSafeInteger(empresaId) || empresaId < 1) throw new ErroPaxmkt(400, "Empresa inválida.");
  if (status !== "ativa" && status !== "revogada") throw new ErroPaxmkt(400, "Situação inválida.");
  if (!Array.isArray(submodulos) || submodulos.some((s) => !(SUBMODULOS as readonly string[]).includes(s))) throw new ErroPaxmkt(400, "Submódulo desconhecido.");
  await travarLicenca(db, empresaId, true);
  const e = await db.query(`SELECT 1 FROM empresas WHERE id=$1 AND ativa=true`, [empresaId]);
  if (!e.rowCount) throw new ErroPaxmkt(404, "Empresa não encontrada ou inativa.");
  const unicos = [...new Set(submodulos)];
  await db.query(
    `INSERT INTO paxmkt_licencas (empresa_id, status, submodulos, concedida_em, revogada_em, atualizado_por, atualizado_em, revogada_pelo_dono)
     VALUES ($1,$2,$3, CASE WHEN $2='ativa' THEN now() END, CASE WHEN $2='revogada' THEN now() END, $4, now(), ($2='revogada' AND $5='dono'))
     ON CONFLICT (empresa_id) DO UPDATE SET status=EXCLUDED.status, submodulos=EXCLUDED.submodulos,
       concedida_em = CASE WHEN EXCLUDED.status='ativa' THEN now() ELSE paxmkt_licencas.concedida_em END,
       revogada_em = CASE WHEN EXCLUDED.status='revogada' THEN now() ELSE NULL END,
       revogada_pelo_dono=EXCLUDED.revogada_pelo_dono, atualizado_por=EXCLUDED.atualizado_por, atualizado_em=now()`,
    [empresaId, status, unicos, ator, origem]);
  await evento(db, empresaId, status === "ativa" ? "licenca_concedida" : "licenca_revogada", { submodulos: unicos }, ator);
  return { empresaId, status, submodulos: unicos };
}

export async function evento(db: Db, empresaId: number, acao: string, detalhe: Record<string, unknown>, ator: number | null) {
  await db.query(`INSERT INTO paxmkt_eventos (empresa_id, acao, detalhe, ator) VALUES ($1,$2,$3,$4)`, [empresaId, acao, JSON.stringify(detalhe), ator]);
}

export async function definirPerfil(db: Db, empresaId: number, p: { tipoPessoa?: unknown; categoria?: unknown; corporate?: unknown }, ator: number | null) {
  if (p.tipoPessoa !== "PF" && p.tipoPessoa !== "PJ") throw new ErroPaxmkt(400, "Informe PF (profissional autônomo) ou PJ (empresa).");
  if (typeof p.categoria !== "string") throw new ErroPaxmkt(400, "Informe a categoria profissional.");
  if (typeof p.corporate !== "boolean") throw new ErroPaxmkt(400, "Informe se o acesso é corporate (sim ou não).");
  const c = await db.query(`SELECT 1 FROM paxmkt_categorias WHERE slug=$1 AND ativo=true`, [p.categoria]);
  if (!c.rowCount) throw new ErroPaxmkt(400, "Categoria profissional desconhecida.");
  await db.query(
    `INSERT INTO paxmkt_perfil_empresa (empresa_id, tipo_pessoa, categoria_slug, corporate, atualizado_por, atualizado_em) VALUES ($1,$2,$3,$4,$5,now())
     ON CONFLICT (empresa_id) DO UPDATE SET tipo_pessoa=EXCLUDED.tipo_pessoa, categoria_slug=EXCLUDED.categoria_slug, corporate=EXCLUDED.corporate, atualizado_por=EXCLUDED.atualizado_por, atualizado_em=now()`,
    [empresaId, p.tipoPessoa, p.categoria, p.corporate, ator]);
  await evento(db, empresaId, "perfil_atualizado", { tipoPessoa: p.tipoPessoa, categoria: p.categoria, corporate: p.corporate }, ator);
}

/** Concede acesso SOMENTE a alguém da própria empresa (profissional vinculado ou cliente da empresa). */
export async function concederAcesso(db: Db, empresaId: number, alvo: { tipo: unknown; id: unknown }, ator: number | null) {
  const id = Number(alvo.id);
  if ((alvo.tipo !== "corporate" && alvo.tipo !== "cliente") || !Number.isSafeInteger(id) || id < 1) throw new ErroPaxmkt(400, "Informe o tipo de acesso e a pessoa.");
  if (alvo.tipo === "corporate") {
    const v = await db.query(
      `SELECT 1 FROM professionals p WHERE p.id=$1 AND p.active=true AND (p.empresa_id=$2 OR EXISTS (SELECT 1 FROM professional_empresas pe WHERE pe.professional_id=p.id AND pe.empresa_id=$2))`, [id, empresaId]);
    if (!v.rowCount) throw new ErroPaxmkt(404, "Profissional não encontrado nesta empresa.");
  } else {
    const v = await db.query(`SELECT 1 FROM clients WHERE id=$1 AND empresa_id=$2`, [id, empresaId]);
    if (!v.rowCount) throw new ErroPaxmkt(404, "Cliente não encontrado nesta empresa.");
  }
  const col = alvo.tipo === "corporate" ? "professional_id" : "client_id";
  const ja = await db.query(`SELECT id FROM paxmkt_acessos WHERE empresa_id=$1 AND ${col}=$2 AND revogado_em IS NULL`, [empresaId, id]);
  if (ja.rowCount) return { id: ja.rows[0].id as number, criado: false };
  const r = await db.query(`INSERT INTO paxmkt_acessos (empresa_id, tipo, ${col}, concedido_por) VALUES ($1,$2,$3,$4) RETURNING id`, [empresaId, alvo.tipo, id, ator]);
  await evento(db, empresaId, "acesso_concedido", { tipo: alvo.tipo, id }, ator);
  return { id: r.rows[0].id as number, criado: true };
}

export async function revogarAcesso(db: Db, empresaId: number, acessoId: number, ator: number | null) {
  const r = await db.query(`UPDATE paxmkt_acessos SET revogado_em=now(), revogado_por=$3 WHERE id=$1 AND empresa_id=$2 AND revogado_em IS NULL RETURNING id`, [acessoId, empresaId, ator]);
  if (!r.rowCount) throw new ErroPaxmkt(404, "Acesso não encontrado nesta empresa (ou já revogado).");
  await evento(db, empresaId, "acesso_revogado", { acessoId }, ator);
}

export async function temAcesso(db: Db, empresaId: number, tipo: "corporate" | "cliente", id: number): Promise<boolean> {
  const col = tipo === "corporate" ? "professional_id" : "client_id";
  const r = await db.query(`SELECT 1 FROM paxmkt_acessos WHERE empresa_id=$1 AND tipo=$2 AND ${col}=$3 AND revogado_em IS NULL`, [empresaId, tipo, id]);
  return !!r.rowCount;
}

/**
 * Guarda de licença: exige login (feito antes por requireCollaborator) e licença ATIVA.
 * Diferente do moduleGuard legado: vazio = bloqueado; dono da plataforma NÃO ganha atalho aqui (a licença vale para a empresa selecionada).
 * Falha ao ler = 503 (fail-closed).
 */
export function paxmktGuard(pool: () => Pick<Pool, "connect">, submodulo?: Submodulo) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const ctx = req.tenantContext;
    if (!ctx?.authenticated || !ctx.empresaId) { res.status(401).json({ error: "Acesso restrito: faça login." }); return; }
    try {
      const l = await comEmpresa(pool(), ctx.empresaId, (db) => licencaDaEmpresa(db, ctx.empresaId));
      if (!l.ativa || (submodulo && !l.submodulos.includes(submodulo))) {
        res.status(403).json({ error: "PAXMKT não contratado para esta empresa.", modulo: submodulo ?? "paxmkt" }); return;
      }
      next();
    } catch (e) {
      req.log?.error({ err: e }, "paxmktGuard");
      res.status(503).json({ error: "Não foi possível confirmar a licença do PAXMKT. Tente novamente." });
    }
  };
}
