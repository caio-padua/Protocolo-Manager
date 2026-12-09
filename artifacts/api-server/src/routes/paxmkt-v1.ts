import { Router, type NextFunction, type Request, type Response } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { pool } from "@workspace/db";
import { verifyCollaboratorToken } from "../lib/collaborator-auth";
import { perfilPlataformaDaCategoria } from "../middleware/tenantContext";
import { ErroPaxmkt, comEmpresa } from "../lib/paxmkt";
import {
  ESTADOS_V1, FONTES, MODULOS_V1, assinaturaDaEmpresa, categoriaV1, desdeV1, gravarEstado, licencasDaEmpresa, pedirAtivacao,
  podePedirAtivacao, podeTrocarLicenca, type EstadoV1, type ModuloV1, type PapelCliente, type PapelCorporate,
} from "../lib/paxmkt-v1";
import {
  aprovarCriativo, campanhas, podeEscrever, criarCriativo, criarNegocio, criativos, exigirModuloAtivo, exigirProdutoAtivo, listarLeads, moverNegocio, negocios, paginasDeCaptura, periodo, serieTrafego, visaoGeral,
} from "../lib/paxmkt-v11";

/**
 * Contrato PAXMKT v1 do Lovable (pacote de 09/12/2026). Base: <origem>/api/paxmkt/v1.
 * Autonomo: nao usa o contexto de clinica do restante da API. Cada chamada confere (nesta ordem):
 * credencial de servico -> versao do contrato -> sessao relida no banco -> vinculo com a empresa -> papel.
 * Dado ainda inexistente responde vazio; nada e inventado nem simulado como conectado.
 */
const router = Router();
const V1 = "/paxmkt/v1";
const ENVELOPE = (data: unknown) => ({ data, origin: "manager" as const, updatedAt: new Date().toISOString() });

type Sessao =
  | { kind: "corporate"; professionalId: number; name: string; role: PapelCorporate }
  | { kind: "client"; professionalId: number; name: string; memberships: { organizationId: string; role: PapelCliente }[] };
declare global { namespace Express { interface Request { paxmktSessao?: Sessao; paxmktToken?: { hash: string; exp: number } } } }

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

function credencialDeServico(req: Request, res: Response, next: NextFunction): void {
  res.setHeader("Cache-Control", "no-store");
  const esperada = process.env.PAXMKT_SERVICE_KEY ?? "";
  if (esperada.length < 16) { res.status(503).json({ error: "Serviço PAXMKT não configurado." }); return; }
  const enviada = String(req.headers["x-paxmkt-service-key"] ?? "");
  const a = Buffer.from(hash(enviada)), b = Buffer.from(hash(esperada));
  if (!timingSafeEqual(a, b)) { res.status(403).json({ error: "Credencial de serviço inválida." }); return; }
  if (req.headers["x-paxmkt-contract"] !== "v1") { res.status(400).json({ error: "Versão do contrato não suportada." }); return; }
  next();
}
router.use(V1, credencialDeServico);

/** Vínculos ATIVOS da pessoa: empresa de origem, vínculos adicionais e locais. Só ids. */
async function empresasDoProfissional(id: number): Promise<{ home: number | null; extras: number[] }> {
  const r = await pool.query(
    `SELECT p.empresa_id AS home,
            COALESCE((SELECT array_agg(DISTINCT x) FROM (
               SELECT empresa_id AS x FROM professional_empresas WHERE professional_id=p.id
               UNION SELECT l.empresa_id FROM location_professionals lp JOIN locations l ON l.id=lp.location_id WHERE lp.professional_id=p.id AND l.active='true' AND l.empresa_id IS NOT NULL) u), '{}') AS extras
       FROM professionals p WHERE p.id=$1`, [id]);
  const row = r.rows[0];
  const ativas = new Set<number>((await pool.query(`SELECT id FROM empresas WHERE ativa=true AND status='ATIVO'`)).rows.map((x) => x.id));
  const home = row?.home && ativas.has(row.home) ? (row.home as number) : null;
  return { home, extras: ((row?.extras ?? []) as number[]).filter((e) => e !== home && ativas.has(e)) };
}

/** Sessão relida do banco a cada chamada: desativar, trocar senha ou revogar derruba o acesso na hora. */
async function lerSessao(token: string): Promise<{ sessao: Sessao; exp: number } | null> {
  const claims = verifyCollaboratorToken(token);
  if (!claims) return null;
  const rev = await pool.query(`SELECT 1 FROM paxmkt_sessoes_revogadas WHERE token_hash=$1`, [hash(token)]);
  if (rev.rowCount) return null;
  const r = await pool.query(`SELECT id, name, category, active, is_platform_owner, credential_version FROM professionals WHERE id=$1`, [claims.professionalId]);
  const p = r.rows[0];
  if (!p || !p.active || (p.credential_version ?? 0) !== (claims.credentialVersion ?? 0)) return null;
  const exp = Number(Buffer.from(token, "base64url").toString().split(":")[4]) || 0;
  if (p.is_platform_owner) return { exp, sessao: { kind: "corporate", professionalId: p.id, name: p.name, role: "proprietario" } };
  const { home, extras } = await empresasDoProfissional(p.id);
  const admin = perfilPlataformaDaCategoria(p.category, false) === "admin";
  const m: { organizationId: string; role: PapelCliente }[] = [];
  if (home) m.push({ organizationId: String(home), role: admin ? "titular" : "colaborador" });
  for (const e of extras) m.push({ organizationId: String(e), role: admin ? "gestor" : "colaborador" });
  return { exp, sessao: { kind: "client", professionalId: p.id, name: p.name, memberships: m } };
}

async function exigirSessao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const a = req.headers.authorization ?? "";
    const token = a.startsWith("Bearer ") ? a.slice(7).trim() : "";
    const s = token ? await lerSessao(token) : null;
    if (!s) { res.status(401).json({ error: "Sessão ausente ou expirada." }); return; }
    req.paxmktSessao = s.sessao; req.paxmktToken = { hash: hash(token), exp: s.exp };
    next();
  } catch (e) { falha(req, res, e); }
}
function falha(req: Request, res: Response, e: unknown): void {
  if (e instanceof ErroPaxmkt) { res.status(e.status).json({ error: e.message }); return; }
  req.log?.error({ err: e }, "paxmkt v1");
  res.status(503).json({ error: "Indisponível. O acesso permanece fechado." });
}
const rota = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response) => { try { await fn(req, res); } catch (e) { falha(req, res, e); } };

// ---- Sessão --------------------------------------------------------------------------------------------------
router.get(`${V1}/session`, exigirSessao, (req, res) => {
  const s = req.paxmktSessao!;
  res.json(ENVELOPE(s.kind === "corporate" ? { kind: "corporate", name: s.name, role: s.role } : { kind: "client", name: s.name, memberships: s.memberships }));
});

router.post(`${V1}/session`, rota(async (req, res) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password) { res.status(400).json({ error: "E-mail e senha são obrigatórios." }); return; }
  // Reaproveita o login oficial (bloqueio por tentativas, auditoria, troca obrigatória): uma única fonte da verdade.
  const r = await fetch(`http://127.0.0.1:${process.env.PORT}/api/collaborator/login`, {
    method: "POST", headers: { "Content-Type": "application/json", ...(req.headers["x-forwarded-for"] ? { "x-forwarded-for": String(req.headers["x-forwarded-for"]) } : {}) },
    body: JSON.stringify({ identifier: email, password }), redirect: "manual", signal: AbortSignal.timeout(8000),
  });
  const j = (await r.json().catch(() => ({}))) as { token?: string; mustChangePassword?: boolean };
  if (r.status >= 500) { res.status(503).json({ error: "Indisponível." }); return; }
  if (r.status === 429 || j.mustChangePassword) { res.status(403).json({ error: "Acesso bloqueado ou senha a trocar no PaxMed." }); return; }
  if (!r.ok || !j.token) { res.status(401).json({ error: "E-mail ou senha não conferem." }); return; }
  const s = await lerSessao(j.token);
  if (!s) { res.status(401).json({ error: "E-mail ou senha não conferem." }); return; }
  res.json({ token: j.token, expiresAt: new Date(s.exp).toISOString() });
}));

router.delete(`${V1}/session`, exigirSessao, rota(async (req, res) => {
  const t = req.paxmktToken!;
  await pool.query(`DELETE FROM paxmkt_sessoes_revogadas WHERE expira_em < now()`);
  await pool.query(`INSERT INTO paxmkt_sessoes_revogadas (token_hash, professional_id, expira_em) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
    [t.hash, req.paxmktSessao!.professionalId, new Date(t.exp || Date.now() + 12 * 3600_000)]);
  res.status(204).end();
}));

// ---- Empresas ------------------------------------------------------------------------------------------------
async function organizacao(id: number) {
  const e = await pool.query(`SELECT id, nome, cidade, estado, criado_em FROM empresas WHERE id=$1 AND ativa=true AND status='ATIVO'`, [id]);
  if (!e.rowCount) return null;
  const x = e.rows[0];
  const { perfil, licencas } = await comEmpresa(pool, id, async (db) => ({
    perfil: (await db.query(`SELECT tipo_pessoa, categoria_slug FROM paxmkt_perfil_empresa WHERE empresa_id=$1`, [id])).rows[0],
    licencas: await licencasDaEmpresa(db, id),
  }));
  return {
    id: String(id), name: String(x.nome).slice(0, 400), legalType: perfil?.tipo_pessoa === "PF" ? "pf" : "pj",
    categories: [categoriaV1(perfil?.categoria_slug)], city: [x.cidade, x.estado].filter(Boolean).join(", ").slice(0, 400),
    since: desdeV1(x.criado_em ? new Date(x.criado_em) : null), licenses: licencas,
  };
}

/** Empresa pedida: corporate vê qualquer empresa ativa (404 se não existe); cliente só as vinculadas (403 sem revelar existência). */
async function empresaPermitida(req: Request, res: Response): Promise<{ id: number; papel: PapelCliente | PapelCorporate; corporate: boolean } | null> {
  const s = req.paxmktSessao!;
  const raw = String(req.params.id);
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  if (s.kind === "corporate") {
    const ok = id !== null && (await pool.query(`SELECT 1 FROM empresas WHERE id=$1 AND ativa=true AND status='ATIVO'`, [id])).rowCount;
    if (!ok) { res.status(404).json({ error: "Empresa não encontrada." }); return null; }
    return { id: id!, papel: s.role, corporate: true };
  }
  const v = s.memberships.find((m) => m.organizationId === raw);
  if (!v || id === null) { res.status(403).json({ error: "Sem permissão para esta empresa." }); return null; }
  return { id, papel: v.role, corporate: false };
}

router.get(`${V1}/organizations`, exigirSessao, rota(async (req, res) => {
  const s = req.paxmktSessao!;
  const ids = s.kind === "corporate"
    ? (await pool.query(`SELECT id FROM empresas WHERE ativa=true AND status='ATIVO' ORDER BY id`)).rows.map((r) => r.id as number)
    : s.memberships.map((m) => Number(m.organizationId));
  const itens = (await Promise.all(ids.map(organizacao))).filter(Boolean);
  res.json(ENVELOPE(itens));
}));
router.get(`${V1}/organizations/:id`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  const o = await organizacao(p.id);
  if (!o) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  res.json(ENVELOPE(o));
}));

// ---- Licenças ------------------------------------------------------------------------------------------------
const modulo = (req: Request, res: Response): ModuloV1 | null => {
  const m = String(req.params.module);
  if ((MODULOS_V1 as readonly string[]).includes(m)) return m as ModuloV1;
  res.status(404).json({ error: "Módulo não encontrado." }); return null;
};

router.post(`${V1}/organizations/:id/modules/:module/activation-requests`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  const m = modulo(req, res); if (!m) return;
  if (!podePedirAtivacao(p.papel, p.corporate)) { res.status(403).json({ error: "Este acesso não pode pedir ativação." }); return; }
  const estado = await comEmpresa(pool, p.id, (db) => pedirAtivacao(db, p.id, m, req.paxmktSessao!.professionalId));
  res.status(201).json(ENVELOPE(estado));
}));

router.put(`${V1}/organizations/:id/modules/:module/license`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  const m = modulo(req, res); if (!m) return;
  if (!p.corporate || !podeTrocarLicenca(p.papel as PapelCorporate)) { res.status(403).json({ error: "Somente a equipe PAXMKT troca a licença." }); return; }
  const novo = req.body?.state as EstadoV1;
  if (!(ESTADOS_V1 as readonly string[]).includes(novo)) { res.status(400).json({ error: "Situação de licença inválida." }); return; }
  await comEmpresa(pool, p.id, (db) => gravarEstado(db, p.id, m, novo, req.paxmktSessao!.professionalId, "licenca_alterada"));
  res.json(ENVELOPE(novo));
}));

// ---- Leituras ------------------------------------------------------------------------------------------------
router.get(`${V1}/organizations/:id/sources`, exigirSessao, rota(async (req, res) => {
  if (!(await empresaPermitida(req, res))) return;
  res.json(ENVELOPE(FONTES));
}));
// Ainda não há plano real cadastrado (o do pacote foi inventado): lista vazia, nunca item de exemplo.
router.get(`${V1}/organizations/:id/growth-plan`, exigirSessao, rota(async (req, res) => {
  if (!(await empresaPermitida(req, res))) return;
  res.json(ENVELOPE([]));
}));
// Nenhuma fonte conectada: sem números ainda (estado vazio do contrato).
router.get(`${V1}/organizations/:id/modules/:module/metrics`, exigirSessao, rota(async (req, res) => {
  if (!(await empresaPermitida(req, res))) return;
  if (!modulo(req, res)) return;
  res.json(ENVELOPE({ figures: [] }));
}));
router.get(`${V1}/organizations/:id/subscription`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  const a = await comEmpresa(pool, p.id, (db) => assinaturaDaEmpresa(db, p.id));
  res.json(ENVELOPE(a.subscription));
}));

// ---- Extensão v1.1: telas ricas (mesmo envelope, mesmos cabeçalhos e códigos) ---------------------------------
// Sempre: empresa permitida -> (módulo ativo) -> leitura sob RLS da empresa. Fonte ausente = vazio ou null, nunca número inventado.
const ator11 = (req: Request) => req.paxmktSessao!.professionalId;

function leituraDeModulo(caminho: string, m: ModuloV1, ler: (db: Pick<import("pg").Pool, "query">, id: number, req: Request) => Promise<unknown>) {
  router.get(`${V1}/organizations/:id/modules/${m}/${caminho}`, exigirSessao, rota(async (req, res) => {
    const p = await empresaPermitida(req, res); if (!p) return;
    const dados = await comEmpresa(pool, p.id, async (db) => { await exigirModuloAtivo(db, p.id, m); return ler(db, p.id, req); });
    res.json(ENVELOPE(dados));
  }));
}

router.get(`${V1}/organizations/:id/overview`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  const dias = periodo(req.query.days);
  res.json(ENVELOPE(await comEmpresa(pool, p.id, async (db) => { await exigirProdutoAtivo(db, p.id); return visaoGeral(db, p.id, dias); })));
}));
leituraDeModulo("series", "traffic", (db, id, req) => serieTrafego(db, id, periodo(req.query.days)));
leituraDeModulo("campaigns", "traffic", (db, id) => campanhas(db, id));
leituraDeModulo("landing-pages", "lead", (db, id) => paginasDeCaptura(db, id));
leituraDeModulo("leads", "lead", (db, id, req) => listarLeads(db, id, req.query.limit, ator11(req)));
leituraDeModulo("deals", "crm", (db, id) => negocios(db, id));
leituraDeModulo("creatives", "brand", (db, id) => criativos(db, id));

router.post(`${V1}/organizations/:id/modules/crm/deals`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  if (!podeEscrever(p)) { res.status(403).json({ error: "Este acesso não pode alterar negócios." }); return; }
  const d = await comEmpresa(pool, p.id, async (db) => { await exigirModuloAtivo(db, p.id, "crm"); return criarNegocio(db, p.id, (req.body ?? {}) as Record<string, unknown>, ator11(req)); });
  res.status(201).json(ENVELOPE(d));
}));
router.patch(`${V1}/organizations/:id/modules/crm/deals/:dealId`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  if (!podeEscrever(p)) { res.status(403).json({ error: "Este acesso não pode alterar negócios." }); return; }
  const d = await comEmpresa(pool, p.id, async (db) => { await exigirModuloAtivo(db, p.id, "crm"); return moverNegocio(db, p.id, String(req.params.dealId), req.body?.stage, ator11(req)); });
  res.json(ENVELOPE(d));
}));
router.post(`${V1}/organizations/:id/modules/brand/creatives`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  if (!podeEscrever(p)) { res.status(403).json({ error: "Este acesso não pode cadastrar peças." }); return; }
  const d = await comEmpresa(pool, p.id, async (db) => { await exigirModuloAtivo(db, p.id, "brand"); return criarCriativo(db, p.id, (req.body ?? {}) as Record<string, unknown>, ator11(req)); });
  res.status(201).json(ENVELOPE(d));
}));
router.put(`${V1}/organizations/:id/modules/brand/creatives/:creativeId/approval`, exigirSessao, rota(async (req, res) => {
  const p = await empresaPermitida(req, res); if (!p) return;
  if (!podePedirAtivacao(p.papel, p.corporate)) { res.status(403).json({ error: "Somente titular, gestor ou equipe PAXMKT aprovam peças." }); return; }
  const d = await comEmpresa(pool, p.id, async (db) => { await exigirModuloAtivo(db, p.id, "brand"); return aprovarCriativo(db, p.id, String(req.params.creativeId), req.body?.status, ator11(req)); });
  res.json(ENVELOPE(d));
}));

// ---- Catálogo e Painel Master (equipe PAXMKT) --------------------------------------------------------------------
router.get(`${V1}/catalog`, exigirSessao, rota(async (_req, res) => {
  const v = await pool.query(`SELECT versao FROM paxmkt_precos WHERE vigente_desde <= current_date GROUP BY versao ORDER BY max(vigente_desde) DESC, versao DESC LIMIT 1`);
  if (!v.rowCount) { res.status(503).json({ error: "Tabela de preços indisponível." }); return; }
  const versao = v.rows[0].versao as string;
  const p = await pool.query(`SELECT modulo, implantacao_centavos, mensalidade_centavos FROM paxmkt_precos WHERE versao=$1 ORDER BY modulo`, [versao]);
  const d = await pool.query(`SELECT min_modulos, percentual FROM paxmkt_descontos WHERE versao=$1 ORDER BY min_modulos`, [versao]);
  res.json(ENVELOPE({
    version: versao,
    modules: p.rows.map((r) => ({ id: r.modulo, setup: Number(r.implantacao_centavos) / 100, monthly: Number(r.mensalidade_centavos) / 100 })),
    discounts: d.rows.map((r) => ({ minModules: r.min_modulos, percent: r.percentual })),
  }));
}));

const soCorporate = (req: Request, res: Response): Extract<Sessao, { kind: "corporate" }> | null => {
  const s = req.paxmktSessao!;
  if (s.kind !== "corporate") { res.status(403).json({ error: "Somente a equipe PAXMKT." }); return null; }
  return s;
};
/** Empresas com alguma relação comercial (algum módulo fora de "não contratado"). */
async function empresasComRelacao(): Promise<number[]> {
  const r = await pool.query(`SELECT DISTINCT m.empresa_id FROM paxmkt_licenca_modulo m JOIN empresas e ON e.id=m.empresa_id AND e.ativa=true AND e.status='ATIVO' WHERE m.estado <> 'nao_contratado' ORDER BY 1`);
  return r.rows.map((x) => x.empresa_id as number);
}
router.get(`${V1}/corporate/summary`, exigirSessao, rota(async (req, res) => {
  const s = soCorporate(req, res); if (!s) return;
  const ids = await empresasComRelacao();
  let pf = 0, pj = 0, ativos = 0, implantando = 0, suspensos = 0, pedidos = 0, receita = 0;
  for (const id of ids) {
    await comEmpresa(pool, id, async (db) => {
      const per = (await db.query(`SELECT tipo_pessoa FROM paxmkt_perfil_empresa WHERE empresa_id=$1`, [id])).rows[0];
      if (per?.tipo_pessoa === "PF") pf++; else pj++;
      const l = await licencasDaEmpresa(db, id);
      for (const m of MODULOS_V1) { if (l[m] === "ativo") ativos++; else if (l[m] === "em_implantacao") implantando++; else if (l[m] === "suspenso") suspensos++; else if (l[m] === "solicitado") pedidos++; }
      if (["proprietario", "financeiro"].includes(s.role)) receita += (await assinaturaDaEmpresa(db, id)).subscription.monthly;
    });
  }
  const verReceita = ["proprietario", "financeiro"].includes(s.role);
  res.json(ENVELOPE({ clients: ids.length, pf, pj, monthlyRevenue: verReceita ? receita : null, activeModules: ativos, inSetup: implantando, suspended: suspensos, activationRequests: pedidos }));
}));
router.get(`${V1}/corporate/sources`, exigirSessao, rota(async (req, res) => {
  if (!soCorporate(req, res)) return;
  const ids = await empresasComRelacao();
  res.json(ENVELOPE(ids.flatMap((id) => FONTES.map((f) => ({ ...f, organizationId: String(id) })))));
}));
router.get(`${V1}/corporate/activation-requests`, exigirSessao, rota(async (req, res) => {
  if (!soCorporate(req, res)) return;
  const r = await pool.query(
    `SELECT m.empresa_id, m.modulo, m.atualizado_em, m.atualizado_por, p.name FROM paxmkt_licenca_modulo m
       JOIN empresas e ON e.id=m.empresa_id AND e.ativa=true AND e.status='ATIVO' LEFT JOIN professionals p ON p.id=m.atualizado_por
      WHERE m.estado='solicitado' ORDER BY m.atualizado_em, m.empresa_id`);
  res.json(ENVELOPE(r.rows.map((x) => ({ organizationId: String(x.empresa_id), module: x.modulo, requestedAt: new Date(x.atualizado_em).toISOString(), requestedBy: x.name ?? "" }))));
}));

export default router;
