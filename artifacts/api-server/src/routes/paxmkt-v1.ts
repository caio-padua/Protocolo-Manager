import { Router, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { NOMES_SUBMODULOS, SUBMODULOS, comEmpresa, estadoDaLicenca, paxmktGuard } from "../lib/paxmkt";

/**
 * Contrato PAXMKT v1 (adaptador para o frontend Lovable). Prefixo /api/paxmkt/v1. As rotas anteriores continuam intactas.
 * Regras: login obrigatório (Bearer do colaborador); empresa SEMPRE validada no servidor; organização sem vínculo = 404 (sem enumerar);
 * recurso ainda não construído responde estado explícito "not_connected" (nunca número ou item inventado).
 */
const router = Router();
const v1 = "/paxmkt/v1";
const bd = () => pool;
const ehDono = (req: Request) => req.tenantContext.isPlatformOwner === true;

/** Empresas ativas às quais o usuário tem vínculo (dono da plataforma: todas as ativas). Só id e nome da empresa. */
async function organizacoesDoUsuario(req: Request): Promise<{ id: number; name: string }[]> {
  const ctx = req.tenantContext;
  if (ehDono(req)) {
    const r = await pool.query(`SELECT id, nome FROM empresas WHERE ativa=true AND status='ATIVO' ORDER BY id`);
    return r.rows.map((x) => ({ id: x.id, name: x.nome }));
  }
  const r = await pool.query(
    `SELECT e.id, e.nome FROM empresas e
      WHERE e.ativa=true AND e.status='ATIVO' AND (
        e.id = (SELECT empresa_id FROM professionals WHERE id=$1)
        OR e.id IN (SELECT empresa_id FROM professional_empresas WHERE professional_id=$1))
      ORDER BY e.id`, [ctx.professionalId]);
  return r.rows.map((x) => ({ id: x.id, name: x.nome }));
}
async function comLicenca(o: { id: number; name: string }) {
  const l = await comEmpresa(pool, o.id, (db) => estadoDaLicenca(db, o.id));
  return { id: o.id, name: o.name, license: { state: l.state, modules: l.modules } };
}
const falha = (res: Response, e: unknown, req: Request) => { req.log?.error({ err: e }, "paxmkt v1"); res.status(503).json({ error: "Não foi possível confirmar o acesso. O acesso permanece bloqueado." }); };

router.get(`${v1}/session`, requireCollaborator, async (req, res) => {
  try {
    const ctx = req.tenantContext;
    const l = await comEmpresa(pool, ctx.empresaId, (db) => estadoDaLicenca(db, ctx.empresaId));
    res.json({
      version: "v1", authenticated: true, role: "corporate", // cliente final não usa este login (sessão própria da Área do Cliente)
      professionalId: ctx.professionalId, organizationId: ctx.empresaId,
      permissions: { manageLicense: ctx.isPlatformOwner, manageAccess: ctx.perfilPlataforma === "admin" || ctx.perfilPlataforma === "platform_owner" },
      license: { state: l.state, modules: l.modules },
    });
  } catch (e) { falha(res, e, req); }
});

router.get(`${v1}/organizations`, requireCollaborator, async (req, res) => {
  try { res.json({ items: await Promise.all((await organizacoesDoUsuario(req)).map(comLicenca)) }); } catch (e) { falha(res, e, req); }
});
router.get(`${v1}/organizations/:id`, requireCollaborator, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const o = Number.isSafeInteger(id) ? (await organizacoesDoUsuario(req)).find((x) => x.id === id) : undefined;
    if (!o) { res.status(404).json({ error: "Organização não encontrada." }); return; }
    res.json(await comLicenca(o));
  } catch (e) { falha(res, e, req); }
});

// Licença da organização selecionada (cabeçalho x-empresa-id, validado pelo servidor).
router.get(`${v1}/license`, requireCollaborator, async (req, res) => {
  try {
    const e = req.tenantContext.empresaId;
    const l = await comEmpresa(pool, e, (db) => estadoDaLicenca(db, e));
    res.json({ organizationId: e, state: l.state, modules: SUBMODULOS.map((m) => ({ id: m, name: NOMES_SUBMODULOS[m], included: l.modules.includes(m), status: "under_construction" })) });
  } catch (err) { falha(res, err, req); }
});

// Recursos com licença ativa, ainda sem construção/credencial: estado explícito, nunca dado inventado.
const NAO_CONECTADO: [string, Record<string, unknown>][] = [
  ["sources", { items: [] }], ["growth-plan", { plan: null }], ["metrics", { metrics: [] }], ["subscription", { subscription: null, billing: "not_enabled" }],
];
for (const [nome, corpo] of NAO_CONECTADO) {
  router.get(`${v1}/${nome}`, requireCollaborator, paxmktGuard(bd), (req, res) => {
    res.json({ organizationId: req.tenantContext.empresaId, state: "not_connected", ...corpo });
  });
}
// Criação ainda não implementada: recusa explícita e rastreável (não finge aceitar).
for (const nome of ["activation-requests", "plan-requests"]) {
  router.all(`${v1}/${nome}`, requireCollaborator, (_req, res) => { res.status(501).json({ error: "Ainda não implementado nesta etapa.", code: "not_implemented" }); });
}

export default router;
