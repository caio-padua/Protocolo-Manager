import { Router, type NextFunction, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import {
  ErroPaxmkt, NOMES_SUBMODULOS, comEmpresa, SUBMODULOS, concederAcesso, definirLicenca, definirPerfil, licencaDaEmpresa, paxmktGuard, revogarAcesso,
} from "../lib/paxmkt";
import { brtISODate } from "../lib/brt";
import { assinaturaDaEmpresa, ESTADOS_V1, FONTES, gravarEstado, licencasDaEmpresa, MODULOS_V1, pedirAtivacao, type EstadoV1, type ModuloV1 } from "../lib/paxmkt-v1";
import {
  agendaDaEmpresa, aprovarCriativo, decidirKaizen, gerarKaizen, proporKaizenManual, propostasKaizen, extratoCredits, lancarCredito, campanhas, criarCriativo, criarNegocio, criativos, exigirModuloAtivo, listarLeads, moverNegocio, negocios, paginasDeCaptura, periodo, serieTrafego, visaoGeral,
} from "../lib/paxmkt-v11";

const router = Router();
// Resolve o pool a cada chamada (não congela a conexão na montagem do roteador).
const bd = () => pool;
const emp = (req: Request) => req.tenantContext.empresaId;

function tratar(res: Response, e: unknown): void {
  if (e instanceof ErroPaxmkt) { res.status(e.status).json({ error: e.message }); return; }
  throw e;
}
const soAdmin = (req: Request, res: Response, next: NextFunction) => {
  const p = req.tenantContext.perfilPlataforma;
  if (p !== "admin" && p !== "platform_owner") { res.status(403).json({ error: "Somente administrador da empresa." }); return; }
  next();
};
const soDono = (req: Request, res: Response, next: NextFunction) => {
  if (!req.tenantContext.isPlatformOwner) { res.status(403).json({ error: "Somente o dono da plataforma." }); return; }
  next();
};
const ator = (req: Request) => req.tenantContext.professionalId ?? null;

// Situação da licença da empresa atual. Só exige login: serve para a tela mostrar "bloqueado" com honestidade.
router.get("/paxmkt/licenca", requireCollaborator, async (req, res) => {
  const l = await comEmpresa(pool, emp(req), (db) => licencaDaEmpresa(db, emp(req)));
  res.json({ contratado: l.ativa, submodulos: l.submodulos });
});

// Entrada PAXMKT: só com login e licença ativa. Lista os quatro nomes; nenhum dado de marketing é inventado.
router.get("/paxmkt/entrada", requireCollaborator, paxmktGuard(bd), async (req, res) => {
  const l = await comEmpresa(pool, emp(req), (db) => licencaDaEmpresa(db, emp(req)));
  res.json({
    produto: "PAXMKT",
    empresaId: req.tenantContext.empresaId,
    submodulos: SUBMODULOS.map((s) => ({ id: s, nome: NOMES_SUBMODULOS[s], contratado: l.submodulos.includes(s), estado: "em_construcao" })),
  });
});

router.get("/paxmkt/categorias", requireCollaborator, async (req, res) => {
  const r = await comEmpresa(pool, emp(req), (db) => db.query(`SELECT slug, nome FROM paxmkt_categorias WHERE ativo=true ORDER BY ordem, nome`));
  res.json(r.rows);
});

// Concessão e revogação de licença: exclusivo do dono da plataforma. Nenhum valor, plano ou cobrança.
router.put("/paxmkt/licenca/:empresaId", requireCollaborator, soDono, async (req, res) => {
  try {
    const b = (req.body ?? {}) as { status?: unknown; submodulos?: unknown };
    const alvo = Number(req.params.empresaId);
    res.json({ ok: true, ...(await comEmpresa(pool, alvo, (db) => definirLicenca(db, alvo, b.status as "ativa", (b.submodulos ?? []) as string[], ator(req)))) });
  } catch (e) { tratar(res, e); }
});

router.get("/paxmkt/perfil", requireCollaborator, paxmktGuard(bd), async (req, res) => {
  const r = await comEmpresa(pool, emp(req), (db) => db.query(`SELECT tipo_pessoa AS "tipoPessoa", categoria_slug AS categoria, corporate FROM paxmkt_perfil_empresa WHERE empresa_id=$1`, [emp(req)]));
  res.json(r.rows[0] ?? null);
});
router.put("/paxmkt/perfil", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try {
    const b = (req.body ?? {}) as { tipoPessoa?: unknown; categoria?: unknown; corporate?: unknown };
    await comEmpresa(pool, emp(req), (db) => definirPerfil(db, emp(req), b, ator(req)));
    res.json({ ok: true });
  } catch (e) { tratar(res, e); }
});

router.get("/paxmkt/acessos", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  const r = await comEmpresa(pool, emp(req), (db) => db.query(
    `SELECT id, tipo, professional_id AS "professionalId", client_id AS "clientId", concedido_em AS "concedidoEm", revogado_em AS "revogadoEm"
       FROM paxmkt_acessos WHERE empresa_id=$1 ORDER BY id DESC LIMIT 500`, [emp(req)]));
  res.json(r.rows);
});
router.post("/paxmkt/acessos", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try {
    const b = (req.body ?? {}) as { tipo?: unknown; id?: unknown };
    const r = await comEmpresa(pool, emp(req), (db) => concederAcesso(db, emp(req), { tipo: b.tipo, id: b.id }, ator(req)));
    res.status(r.criado ? 201 : 200).json({ ok: true, ...r });
  } catch (e) { tratar(res, e); }
});
router.delete("/paxmkt/acessos/:id", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try {
    await comEmpresa(pool, emp(req), (db) => revogarAcesso(db, emp(req), Number(req.params.id), ator(req)));
    res.json({ ok: true });
  } catch (e) { tratar(res, e); }
});

// ---- Painel (telas da central PAXMKT no PAXMED): mesmas funções do contrato v1.1, escopo = empresa selecionada ----
// Sempre: login -> licença do produto -> módulo ATIVO (licença v1) -> leitura sob RLS. Fonte ausente = vazio/null.
const MODULO_DA_SECAO = { traffic: "traffic", lead: "lead", crm: "crm", brand: "brand" } as const;
const noModulo = (m: ModuloV1, fn: (db: Pick<typeof pool, "query">, req: Request) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    const out = await comEmpresa(pool, emp(req), async (db) => { await exigirModuloAtivo(db, emp(req), m); return fn(db, req); });
    res.json(out);
  } catch (e) { tratar(res, e); }
};
router.get("/paxmkt/painel/overview", requireCollaborator, paxmktGuard(bd), async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => visaoGeral(db, emp(req), periodo(req.query.days)))); } catch (e) { tratar(res, e); }
});
router.get("/paxmkt/painel/modulos", requireCollaborator, paxmktGuard(bd), async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => licencasDaEmpresa(db, emp(req)))); } catch (e) { tratar(res, e); }
});
router.get("/paxmkt/painel/traffic", requireCollaborator, paxmktGuard(bd), noModulo(MODULO_DA_SECAO.traffic, async (db, req) => ({ series: await serieTrafego(db, emp(req), periodo(req.query.days)), campaigns: await campanhas(db, emp(req)) })));
router.get("/paxmkt/painel/lead", requireCollaborator, paxmktGuard(bd), noModulo(MODULO_DA_SECAO.lead, async (db, req) => ({ pages: await paginasDeCaptura(db, emp(req)), leads: await listarLeads(db, emp(req), req.query.limit, ator(req)) })));
router.get("/paxmkt/painel/crm", requireCollaborator, paxmktGuard(bd), noModulo(MODULO_DA_SECAO.crm, (db, req) => negocios(db, emp(req))));
router.get("/paxmkt/painel/brand", requireCollaborator, paxmktGuard(bd), noModulo(MODULO_DA_SECAO.brand, (db, req) => criativos(db, emp(req))));
router.post("/paxmkt/painel/crm/deals", requireCollaborator, paxmktGuard(bd), noModulo("crm", (db, req) => criarNegocio(db, emp(req), (req.body ?? {}) as Record<string, unknown>, ator(req))));
router.patch("/paxmkt/painel/crm/deals/:id", requireCollaborator, paxmktGuard(bd), noModulo("crm", (db, req) => moverNegocio(db, emp(req), String(req.params.id), req.body?.stage, ator(req))));
router.post("/paxmkt/painel/brand/creatives", requireCollaborator, paxmktGuard(bd), noModulo("brand", (db, req) => criarCriativo(db, emp(req), (req.body ?? {}) as Record<string, unknown>, ator(req))));
router.put("/paxmkt/painel/brand/creatives/:id/approval", requireCollaborator, paxmktGuard(bd), soAdmin, noModulo("brand", (db, req) => aprovarCriativo(db, emp(req), String(req.params.id), req.body?.status, ator(req))));
router.get("/paxmkt/painel/credits", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => extratoCredits(db, emp(req), req.query.limit))); } catch (e) { tratar(res, e); }
});
router.post("/paxmkt/painel/credits", requireCollaborator, paxmktGuard(bd), soDono, async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => lancarCredito(db, emp(req), (req.body ?? {}) as Record<string, unknown>, ator(req)))); } catch (e) { tratar(res, e); }
});

const moduloDe = (raw: string): ModuloV1 => {
  if (!(MODULOS_V1 as readonly string[]).includes(raw)) throw new ErroPaxmkt(404, "Módulo não encontrado.");
  return raw as ModuloV1;
};
// Onda 2: licenciamento. Ver, pedir ativação (administrador) e trocar situação (só dono). Nada aqui cobra: o preço é cálculo de leitura.
router.get("/paxmkt/painel/licenca", requireCollaborator, paxmktGuard(bd), async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), async (db) => ({ modules: await licencasDaEmpresa(db, emp(req)), ...(await assinaturaDaEmpresa(db, emp(req))) }))); } catch (e) { tratar(res, e); }
});
router.post("/paxmkt/painel/licenca/:modulo/ativacao", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try { const m = moduloDe(String(req.params.modulo)); res.status(201).json({ state: await comEmpresa(pool, emp(req), (db) => pedirAtivacao(db, emp(req), m, ator(req))) }); } catch (e) { tratar(res, e); }
});
router.put("/paxmkt/painel/licenca/:modulo", requireCollaborator, paxmktGuard(bd), soDono, async (req, res) => {
  try {
    const m = moduloDe(String(req.params.modulo));
    const novo = req.body?.state as EstadoV1;
    if (!(ESTADOS_V1 as readonly string[]).includes(novo)) throw new ErroPaxmkt(400, "Situação de licença inválida.");
    await comEmpresa(pool, emp(req), (db) => gravarEstado(db, emp(req), m, novo, ator(req), "licenca_alterada"));
    res.json({ state: novo });
  } catch (e) { tratar(res, e); }
});
// Onda 5 (parte honesta): fontes. Nenhum conector é simulado; sem credencial homologada tudo consta desconectada.
router.get("/paxmkt/painel/fontes", requireCollaborator, paxmktGuard(bd), (_req, res) => { res.json(FONTES); });

// Onda 6: Kaizen. Ler = qualquer colaborador com licença; gerar/propor = administrador; decidir = administrador.
router.get("/paxmkt/painel/kaizen", requireCollaborator, paxmktGuard(bd), async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => propostasKaizen(db, emp(req)))); } catch (e) { tratar(res, e); }
});
router.post("/paxmkt/painel/kaizen/gerar", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => gerarKaizen(db, emp(req), ator(req)))); } catch (e) { tratar(res, e); }
});
router.post("/paxmkt/painel/kaizen", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => proporKaizenManual(db, emp(req), (req.body ?? {}) as Record<string, unknown>, ator(req)))); } catch (e) { tratar(res, e); }
});
router.put("/paxmkt/painel/kaizen/:id/decisao", requireCollaborator, paxmktGuard(bd), soAdmin, async (req, res) => {
  try { res.json(await comEmpresa(pool, emp(req), (db) => decidirKaizen(db, emp(req), String(req.params.id), req.body?.decision, req.body?.reason, ator(req)))); } catch (e) { tratar(res, e); }
});

// Onda 7: CAM e agenda. Leitura agregada da agenda existente (pool direto: a tabela é do PAXMED; filtro explícito pela empresa da sessão).
router.get("/paxmkt/painel/agenda", requireCollaborator, paxmktGuard(bd), async (req, res) => {
  try { res.json(await agendaDaEmpresa(pool, emp(req), req.query.days === undefined ? undefined : req.query.days, brtISODate())); } catch (e) { tratar(res, e); }
});

export default router;
