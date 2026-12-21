/**
 * PAX MEMBER — rotas. Quatro frentes:
 *  1. recepção/colaborador (/pax-member/recepcao/*)
 *  2. titular autenticado no PAXCARE (/area-paciente/pax-member/*)
 *  3. link/terminal público com prova de identidade (/pax-member/aceite/:token)
 *  4. Corporate, só titular da plataforma (/ceo/pax-member/*)
 * Nenhuma rota envia mensagem real nem chama a ZapSign.
 */
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db } from "@workspace/db";
import { verifyPatientToken } from "../lib/portal-token";
import { requireCollaborator } from "./collaborator.js";
import { isPlatformOwner } from "../lib/clinical-access";
import { empresaIdsDoProfissional } from "../lib/professional-empresas";
import * as M from "../lib/pax-member/servico";
import { garantirPaxMember } from "../lib/pax-member/schema";
import { MARCAS, GRUPOS, INSTITUTOS_IDS } from "../lib/pax-member/catalogo";
import * as R from "../lib/pax-member/reconhecimento";
import * as VC from "../lib/pax-member/vinculo-clinica";
import * as VT from "../lib/pax-member/vitrine";
import { UNIDADES_RECONHECIMENTO } from "../lib/pax-member/catalogo";
import { semearSinteticos } from "../lib/pax-member/sinteticos";
import { statusTolerante } from "../lib/pax-member/conector";
import * as PO from "../lib/pax-member/paxone";
import { diretorioDoTitular } from "../lib/pax-member/diretorio";
import * as CAD from "../lib/cadastro-titular";
import { gerarPdfTermoVigente } from "../lib/pax-member/termo-pdf";
import { CLAUSULAS, TERMO_TITULO, TERMO_VERSAO, DECLARACAO, anexoMarcas } from "../lib/pax-member/termo";

const router: IRouter = Router();

type Rows<T> = { rows: T[] };
const rows = async <T>(q: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(q)) as unknown as Rows<T>).rows;

function tratar(res: Response, e: unknown): void {
  if (e instanceof M.ErroMember) { res.status(e.http).json({ error: e.message, codigo: e.codigo }); return; }
  res.status(500).json({ error: "Falha interna no PAX Member." });
}
const envolve = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response): void => {
  res.setHeader("Cache-Control", "private, no-store");
  void fn(req, res).catch((e) => tratar(res, e));
};
const ip = (req: Request) => (req.ip ?? null);

// Limite simples por IP para as rotas públicas (memória do processo).
const janela = new Map<string, { n: number; ate: number }>();
function limite(chave: string, max: number, ms: number): boolean {
  const agora = Date.now(); const j = janela.get(chave);
  if (!j || j.ate < agora) { janela.set(chave, { n: 1, ate: agora + ms }); return true; }
  j.n += 1; return j.n <= max;
}

function exigePaciente(req: Request, res: Response, next: NextFunction): void {
  const a = req.headers.authorization;
  const id = a && a.startsWith("Bearer ") ? verifyPatientToken(a.slice(7)) : null;
  if (id === null) { res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." }); return; }
  (req as Request & { cliId?: number }).cliId = id; next();
}
const cid = (req: Request) => (req as Request & { cliId?: number }).cliId!;
const prof = (req: Request) => Number(req.collaborator?.professionalId);

async function contexto(req: Request) {
  const p = prof(req); const owner = await isPlatformOwner(p);
  const emp = await empresaIdsDoProfissional(p);
  return { p, owner, emp, permitidas: (id: number) => owner ? (INSTITUTOS_IDS as readonly number[]).includes(id) || emp.has(id) : emp.has(id) };
}
function empresaAlvo(req: Request, emp: Set<number>, owner: boolean): number {
  const q = Number(req.query["empresaId"] ?? req.body?.empresaId);
  if (Number.isSafeInteger(q) && q > 0 && (owner || emp.has(q))) return q;
  const primeira = [...emp][0];
  if (!primeira) throw new M.ErroMember(403, "empresa", "Profissional sem empresa vinculada.");
  return primeira;
}

// ------------------------------------------------------------ 1. RECEPÇÃO
router.post("/pax-member/recepcao/localizar", requireCollaborator, envolve(async (req, res) => {
  const b = z.object({ cpf: z.string(), nome: z.string().optional(), nascimento: z.string().optional(), empresaId: z.number().int().optional() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe o CPF." }); return; }
  const c = await contexto(req); const empresaId = empresaAlvo(req, c.emp, c.owner);
  res.json({ empresaId, ...(await M.localizar({ empresaId, cpf: b.data.cpf, nome: b.data.nome, nascimento: b.data.nascimento })) });
}));

router.post("/pax-member/recepcao/pedidos", requireCollaborator, envolve(async (req, res) => {
  const b = z.object({ clientId: z.number().int().positive(), empresaId: z.number().int().optional(), empresasSolicitadas: z.array(z.number().int()).optional(),
    canal: z.enum(["paxcare", "email", "whatsapp", "telegram", "presencial"]), documentoTipo: z.string().trim().max(40).optional() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Dados do pedido inválidos." }); return; }
  const c = await contexto(req); const empresaId = empresaAlvo(req, c.emp, c.owner);
  // Clínica comum só pede para a própria empresa; titular da plataforma pode incluir os dois Institutos.
  const sol = b.data.empresasSolicitadas?.length ? b.data.empresasSolicitadas : [empresaId];
  if (!c.owner && sol.some((x) => x !== empresaId)) { res.status(403).json({ error: "Sua clínica só pode pedir vínculo para ela mesma.", codigo: "empresa_nao_permitida" }); return; }
  const cli = await rows<{ empresa_id: number | null }>(sql`SELECT empresa_id FROM clients WHERE id=${b.data.clientId} AND deleted_at IS NULL`);
  if (!cli[0] || (!c.owner && cli[0].empresa_id !== empresaId)) { res.status(404).json({ error: "Cliente não encontrado nesta clínica." }); return; }
  const r = await M.criarPedido({ clientId: b.data.clientId, empresaId, empresasSolicitadas: sol, canal: b.data.canal, por: `colab:${c.p}`,
    docConferido: b.data.documentoTipo ? { tipo: b.data.documentoTipo, conferidoPor: c.p, em: new Date().toISOString() } as { tipo: string } : null, permitidas: c.permitidas });
  // O link é entregue ao paciente. Nunca é devolvido para canal remoto: só o terminal presencial o recebe.
  res.status(201).json({ pedidoId: r.pedidoId, expiraEm: r.expiraEm, reenvio: r.reenvio, canal: b.data.canal,
    ...(b.data.canal === "presencial" ? { caminhoTerminal: `/pax-member/aceite/${r.token}` } : { mensagem: "Mensagem preparada na fila de saída. Nada foi enviado (ambiente de desenvolvimento)." }) });
}));

router.get("/pax-member/recepcao/pedidos", requireCollaborator, envolve(async (req, res) => {
  const c = await contexto(req); const empresaId = empresaAlvo(req, c.emp, c.owner);
  res.json({ empresaId, pedidos: await M.listarPedidosDaEmpresa(empresaId) });
}));
router.post("/pax-member/recepcao/pedidos/:id/cancelar", requireCollaborator, envolve(async (req, res) => {
  const c = await contexto(req);
  await M.cancelarPedido(Number(req.params["id"]), c.owner ? null : empresaAlvo(req, c.emp, false), `colab:${c.p}`);
  res.json({ ok: true });
}));
router.get("/pax-member/recepcao/status/:clientId", requireCollaborator, envolve(async (req, res) => {
  const c = await contexto(req); const empresaId = empresaAlvo(req, c.emp, c.owner);
  const cli = await rows<{ empresa_id: number | null }>(sql`SELECT empresa_id FROM clients WHERE id=${Number(req.params["clientId"])} AND deleted_at IS NULL`);
  if (!cli[0] || (!c.owner && cli[0].empresa_id !== empresaId)) { res.status(404).json({ error: "Cliente não encontrado nesta clínica." }); return; }
  res.json(await statusTolerante(Number(req.params["clientId"]), empresaId));
}));

// ------------------------------------------------------------ 2. PAXCARE
router.get("/area-paciente/pax-member", exigePaciente, envolve(async (req, res) => { res.json(await M.carteira(cid(req))); }));
router.get("/area-paciente/pax-member/pedidos/:id/termo", exigePaciente, envolve(async (req, res) => { res.json(await M.termoDoPedidoAutenticado(cid(req), Number(req.params["id"]))); }));
const Esc = z.object({ adesao: z.enum(["SIM", "NAO"]).optional(), reconhecimento: z.enum(["SIM", "NAO"]).optional(), vinculos: z.record(z.string(), z.enum(["SIM", "NAO"])).optional(), ofertas: z.enum(["SIM", "NAO"]).optional(), canais: z.array(z.string()).optional() });
router.post("/area-paciente/pax-member/pedidos/:id/decidir", exigePaciente, envolve(async (req, res) => {
  const b = z.object({ leuTermo: z.boolean(), escolhas: Esc }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Respostas inválidas." }); return; }
  const out = await M.decidir({ pedidoId: Number(req.params["id"]), clientIdAutenticado: cid(req), prova: { metodo: "paxcare_autenticado" }, leuTermo: b.data.leuTermo, escolhas: b.data.escolhas, ip: ip(req), dispositivo: String(req.headers["user-agent"] ?? "").slice(0, 200) });
  const zap = out.estado === "aceito" ? await M.enfileirarFormalizacaoPorEmail(cid(req)) : null;
  res.json({ ...out, formalizacaoPorEmail: zap });
}));
// Diretório de clínicas por categoria e especialidade, com marca onde o titular já é cliente (somente leitura).
router.get("/area-paciente/pax-member/clinicas", exigePaciente, envolve(async (req, res) => { res.json(await diretorioDoTitular(cid(req))); }));
router.post("/area-paciente/pax-member/iniciar", exigePaciente, envolve(async (req, res) => { res.json(await M.iniciarAdesaoTitular(cid(req))); }));

// PAXONE (círculo por convite do PAXCARE)
router.get("/area-paciente/pax-member/paxone", exigePaciente, envolve(async (req, res) => { res.json(await PO.estadoDoTitular(cid(req))); }));
router.post("/area-paciente/pax-member/paxone/convites/:id/decidir", exigePaciente, envolve(async (req, res) => {
  const b = z.object({ decisao: z.enum(["SIM", "NAO"]) }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Responda SIM ou NÃO." }); return; }
  res.json(await PO.decidirConvite({ clientId: cid(req), conviteId: Number(req.params["id"]), decisao: b.data.decisao }));
}));
router.post("/area-paciente/pax-member/paxone/sair", exigePaciente, envolve(async (req, res) => { res.json(await PO.sairDoPaxOne(cid(req))); }));
// Convite do PAXCARE: só o titular da plataforma
const soTitular = async (req: Request, res: Response): Promise<boolean> => {
  if (!(await isPlatformOwner(prof(req)))) { res.status(403).json({ error: "Somente o titular da plataforma convida para o PAXONE." }); return false; }
  return true;
};
router.get("/pax-member/paxone/convites", requireCollaborator, envolve(async (req, res) => { if (!(await soTitular(req, res))) return; res.json({ convites: await PO.listarConvites() }); }));
router.post("/pax-member/paxone/convites", requireCollaborator, envolve(async (req, res) => {
  if (!(await soTitular(req, res))) return;
  const b = z.object({ cpf: z.string() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe o CPF." }); return; }
  res.json(await PO.convidar({ cpf: b.data.cpf, por: `titular_${prof(req)}` }));
}));
router.post("/pax-member/paxone/convites/:id/cancelar", requireCollaborator, envolve(async (req, res) => { if (!(await soTitular(req, res))) return; res.json(await PO.cancelarConvite(Number(req.params["id"]), `titular_${prof(req)}`)); }));
router.post("/area-paciente/pax-member/revogar", exigePaciente, envolve(async (req, res) => {
  const b = z.object({ alvo: z.enum(["adesao", "vinculo", "reconhecimento"]), empresaId: z.number().int().optional() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe o que revogar." }); return; }
  res.json(await M.revogar({ clientId: cid(req), alvo: b.data.alvo, empresaId: b.data.empresaId, ip: ip(req) }));
}));
router.put("/area-paciente/pax-member/preferencias", exigePaciente, envolve(async (req, res) => {
  const b = z.object({ ofertas: z.boolean(), canais: z.array(z.string()) }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Preferências inválidas." }); return; }
  res.json(await M.salvarPreferencias({ clientId: cid(req), ...b.data }));
}));

// ------------------------------------------------------------ 2b. RECONHECIMENTO TRANSVERSAL (qualquer unidade PAX)
// Operador autorizado: em DEV, somente o titular da plataforma (cadastro de operadores por unidade = pendência documentada).
async function operadorDeUnidade(req: Request): Promise<string> {
  const p = prof(req);
  if (!(await isPlatformOwner(p))) throw new M.ErroMember(403, "operador", "Operador não autorizado para consultar o PAX Member.");
  return `colab:${p}`;
}
router.get("/pax-member/unidades", requireCollaborator, envolve(async (req, res) => {
  await operadorDeUnidade(req);
  res.json({ unidades: UNIDADES_RECONHECIMENTO.map((u) => ({ id: u.id, nome: u.nome, onboardingProprio: !!u.onboardingProprio })) });
}));
const Rec = z.object({ cpf: z.string(), nascimento: z.string(), contexto: z.enum(["cadastro", "checkout", "atendimento"]).default("atendimento") });
router.post("/pax-member/unidades/:unidade/reconhecer", requireCollaborator, envolve(async (req, res) => {
  const operador = await operadorDeUnidade(req);
  const b = Rec.safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe CPF e data de nascimento." }); return; }
  res.json(await R.reconhecer({ unidadeId: String(req.params["unidade"]), operador, ...b.data }));
}));
router.post("/pax-member/unidades/:unidade/solicitar-vinculo", requireCollaborator, envolve(async (req, res) => {
  const operador = await operadorDeUnidade(req);
  const b = Rec.extend({ finalidade: z.string() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe CPF, nascimento e finalidade." }); return; }
  res.status(201).json(await R.solicitarVinculoUnidade({ unidadeId: String(req.params["unidade"]), operador, cpf: b.data.cpf, nascimento: b.data.nascimento, finalidade: b.data.finalidade }));
}));
router.get("/area-paciente/pax-member/reconhecimento/:unidade", exigePaciente, envolve(async (req, res) => { res.json(await R.reconhecimentoDoTitular(cid(req), String(req.params["unidade"]))); }));
router.get("/area-paciente/pax-member/unidade-pedidos", exigePaciente, envolve(async (req, res) => { res.json({ pedidos: await R.pedidosDeUnidadeDoTitular(cid(req)) }); }));
router.post("/area-paciente/pax-member/unidade-pedidos/:id/decidir", exigePaciente, envolve(async (req, res) => {
  const b = z.object({ decisao: z.enum(["SIM", "NAO"]) }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Responda SIM ou NÃO." }); return; }
  res.json(await R.decidirVinculoUnidade({ clientId: cid(req), pedidoId: Number(req.params["id"]), decisao: b.data.decisao, ip: ip(req) }));
}));
router.post("/area-paciente/pax-member/unidade-vinculos/:unidade/revogar", exigePaciente, envolve(async (req, res) => { res.json(await R.revogarVinculoUnidade({ clientId: cid(req), unidadeId: String(req.params["unidade"]) })); }));

// ------------------------------------------------------------ 2c. VÍNCULO DE CLÍNICA (recepção pede, só o titular aceita)
/** Clínica comum age só pela própria casa; o dono da plataforma age por qualquer clínica ativa. Pedir por outra clínica = 403, nunca troca em silêncio. */
async function clinicaDoOperador(req: Request, res: Response): Promise<{ empresaId: number; c: Awaited<ReturnType<typeof contexto>> } | null> {
  const c = await contexto(req);
  const pedida = req.body?.empresaId ?? req.query["empresaId"];
  if (pedida !== undefined && pedida !== null && pedida !== "") {
    const id = Number(pedida);
    if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: "Clínica inválida." }); return null; }
    if (!c.owner && !c.emp.has(id)) { res.status(403).json({ error: "Você não pode agir em nome desta clínica.", codigo: "empresa_nao_permitida" }); return null; }
    return { empresaId: id, c };
  }
  return { empresaId: empresaAlvo(req, c.emp, c.owner), c };
}
router.post("/pax-member/recepcao/vinculo-clinica", requireCollaborator, envolve(async (req, res) => {
  const b = z.object({ cpf: z.string().min(1), nascimento: z.string().min(1), finalidade: z.string().optional(), empresaId: z.number().int().optional() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe o CPF e a data de nascimento." }); return; }
  const o = await clinicaDoOperador(req, res); if (!o) return;
  res.status(201).json(await VC.solicitarVinculoClinica({ empresaId: o.empresaId, cpf: b.data.cpf, nascimento: b.data.nascimento, finalidade: b.data.finalidade, operador: `colab:${o.c.p}` }));
}));
router.get("/pax-member/recepcao/vinculo-clinica", requireCollaborator, envolve(async (req, res) => {
  const o = await clinicaDoOperador(req, res); if (!o) return;
  res.json({ empresaId: o.empresaId, clinica: await VC.nomeClinicaDoOperador(o.empresaId), pedidos: await VC.listarPedidosClinicaDaEmpresa(o.empresaId) });
}));
router.post("/pax-member/recepcao/vinculo-clinica/:id/cancelar", requireCollaborator, envolve(async (req, res) => {
  // Mesma regra da lista e do pedido: clínica comum só age pela própria casa (403 se pedir outra); o dono da plataforma cancela por qualquer clínica.
  const o = await clinicaDoOperador(req, res); if (!o) return;
  res.json(await VC.cancelarPedidoClinica(Number(req.params["id"]), o.c.owner ? null : o.empresaId, `colab:${o.c.p}`));
}));
router.get("/area-paciente/pax-member/pedidos-clinica", exigePaciente, envolve(async (req, res) => { res.json({ pedidos: await VC.pedidosClinicaDoTitular(cid(req)) }); }));
router.post("/area-paciente/pax-member/pedidos-clinica/:id/decidir", exigePaciente, envolve(async (req, res) => {
  const b = z.object({ decisao: z.enum(["SIM", "NAO"]) }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Responda SIM ou NÃO." }); return; }
  res.json(await VC.decidirVinculoClinica({ clientId: cid(req), pedidoId: Number(req.params["id"]), decisao: b.data.decisao, ip: ip(req) }));
}));

// ------------------------------------------------------------ 2d. VITRINE, RECOMENDAÇÕES E NOTA
const texto = (v: unknown): string | undefined => (typeof v === "string" && v.trim() && v.length <= 80 ? v : undefined);
router.get("/area-paciente/pax-member/recomendacoes", exigePaciente, envolve(async (req, res) => {
  const q = req.query;
  res.json(await VT.recomendacoesDoTitular(cid(req), { categoria: texto(q["categoria"]), especialidade: texto(q["especialidade"]), regiao: texto(q["regiao"]), estado: texto(q["estado"]), cidade: texto(q["cidade"]) }));
}));
router.get("/area-paciente/pax-member/vitrine/:empresaId", exigePaciente, envolve(async (req, res) => { res.json(await VT.vitrineParaTitular(cid(req), Number(req.params["empresaId"]))); }));
router.get("/area-paciente/pax-member/clinicas/:empresaId/avaliacao", exigePaciente, envolve(async (req, res) => { res.json(await VT.avaliacaoDoTitular(cid(req), Number(req.params["empresaId"]))); }));
router.put("/area-paciente/pax-member/clinicas/:empresaId/avaliacao", exigePaciente, envolve(async (req, res) => { res.json(await VT.avaliarClinica(cid(req), Number(req.params["empresaId"]), req.body)); }));

/** Edição da vitrine: dono da plataforma ou colaborador vinculado àquela clínica. O módulo pago só o dono liga. */
async function podeEditarVitrine(req: Request, res: Response): Promise<{ empresaId: number; owner: boolean; p: number } | null> {
  const empresaId = Number(req.params["empresaId"]);
  if (!Number.isSafeInteger(empresaId) || empresaId <= 0) { res.status(400).json({ error: "Clínica inválida." }); return null; }
  const c = await contexto(req);
  if (!c.owner && !c.emp.has(empresaId)) { res.status(403).json({ error: "Você não pode editar a vitrine desta clínica.", codigo: "empresa_nao_permitida" }); return null; }
  return { empresaId, owner: c.owner, p: c.p };
}
router.get("/pax-member/vitrine/:empresaId", requireCollaborator, envolve(async (req, res) => {
  const o = await podeEditarVitrine(req, res); if (!o) return;
  res.json({ ...(await VT.lerVitrineAdmin(o.empresaId)), podeAlterarModulo: o.owner });
}));
router.put("/pax-member/vitrine/:empresaId", requireCollaborator, envolve(async (req, res) => {
  const o = await podeEditarVitrine(req, res); if (!o) return;
  res.json({ ...(await VT.salvarVitrine(o.empresaId, req.body)), podeAlterarModulo: o.owner });
}));
router.put("/pax-member/vitrine/:empresaId/modulo", requireCollaborator, envolve(async (req, res) => {
  const o = await podeEditarVitrine(req, res); if (!o) return;
  if (!o.owner) { res.status(403).json({ error: "Somente o titular da plataforma liga ou desliga o módulo.", codigo: "so_titular" }); return; }
  const b = z.object({ ativo: z.boolean() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Informe se o módulo fica ativo." }); return; }
  res.json({ ...(await VT.definirModulo(o.empresaId, b.data.ativo, `titular_${o.p}`)), podeAlterarModulo: true });
}));

// ------------------------------------------------------------ cadastro único (PAXCARE <-> PAXMED)
const tratarCad = (res: Response, e: unknown): void => { if (e instanceof CAD.ErroCadastro) { res.status(e.http).json({ error: e.message }); return; } res.status(500).json({ error: "Falha interna no cadastro." }); };
router.get("/area-paciente/pax-member/cadastro", exigePaciente, (req, res): void => {
  res.setHeader("Cache-Control", "private, no-store");
  void CAD.lerCadastro(cid(req)).then((d) => res.json(d)).catch((e) => tratarCad(res, e));
});
router.put("/area-paciente/pax-member/cadastro", exigePaciente, (req, res): void => {
  res.setHeader("Cache-Control", "private, no-store");
  const corpo = req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
  void CAD.alterarCadastroTitular(cid(req), corpo).then((d) => res.json(d)).catch((e) => tratarCad(res, e));
});
// ------------------------------------------------------------ 2b. TERMO VIGENTE (público, sem dado de pessoa)
router.get("/pax-member/termo-vigente", envolve(async (req, res) => {
  if (!limite(`tv:${ip(req)}`, 60, 60_000)) { res.status(429).json({ error: "Muitas consultas. Aguarde um minuto." }); return; }
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json({ versao: TERMO_VERSAO, titulo: TERMO_TITULO, clausulas: CLAUSULAS, declaracao: DECLARACAO, anexo: anexoMarcas([]) });
}));
router.get("/pax-member/termo-vigente.pdf", envolve(async (req, res) => {
  if (!limite(`tp:${ip(req)}`, 20, 60_000)) { res.status(429).json({ error: "Muitas consultas. Aguarde um minuto." }); return; }
  const pdf = await gerarPdfTermoVigente();
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="Termo-para-Adesao-Gratuita-ao-PAX-Member.pdf"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(pdf);
}));
// ------------------------------------------------------------ 3. LINK / TERMINAL
router.get("/pax-member/aceite/:token", envolve(async (req, res) => {
  if (!limite(`g:${ip(req)}`, 60, 60_000)) { res.status(429).json({ error: "Muitas consultas. Aguarde um minuto." }); return; }
  res.json(await M.verPedidoPorLink(String(req.params["token"]), ip(req)));
}));
router.post("/pax-member/aceite/:token", envolve(async (req, res) => {
  if (!limite(`p:${ip(req)}`, 20, 60_000)) { res.status(429).json({ error: "Muitas tentativas. Aguarde um minuto." }); return; }
  const b = z.object({ cpf: z.string(), nascimento: z.string(), leuTermo: z.boolean(), escolhas: Esc }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Respostas inválidas." }); return; }
  res.json(await M.decidir({ token: String(req.params["token"]), prova: { metodo: "link", cpf: b.data.cpf, nascimento: b.data.nascimento }, leuTermo: b.data.leuTermo, escolhas: b.data.escolhas, ip: ip(req), dispositivo: String(req.headers["user-agent"] ?? "").slice(0, 200) }));
}));

// ------------------------------------------------------------ 4. CORPORATE (só titular da plataforma)
async function soOwner(req: Request): Promise<void> {
  if (!(await isPlatformOwner(prof(req)))) throw new M.ErroMember(403, "owner", "Acesso restrito ao titular da plataforma.");
}
router.get("/ceo/pax-member/corporate", requireCollaborator, envolve(async (req, res) => {
  await soOwner(req); await garantirPaxMember();
  const emp = Number(req.query["empresaId"]) || null;
  const f = emp ? sql`AND empresa_origem_id=${emp}` : sql``;
  const real = sql`AND sintetico=FALSE`;
  const cand = await rows<{ estado: string; n: string }>(sql`SELECT estado, COUNT(*) n FROM pax_member_candidatos WHERE TRUE ${f} ${real} GROUP BY 1`);
  const ped = await rows<{ estado: string; n: string }>(sql`SELECT estado, COUNT(*) n FROM pax_member_pedidos WHERE TRUE ${emp ? sql`AND empresa_id=${emp}` : sql``} ${real} GROUP BY 1`);
  const idt = await rows<{ n: string }>(sql`SELECT COUNT(*) n FROM pax_member_identidades WHERE estado='ativa' AND sintetico=FALSE`);
  const vin = await rows<{ empresa_id: number; n: string }>(sql`SELECT empresa_id, COUNT(*) n FROM pax_member_vinculos WHERE estado='ativo' ${real} GROUP BY 1`);
  const form = await rows<{ status: string; n: string }>(sql`SELECT status, COUNT(*) n FROM pax_member_formalizacoes WHERE TRUE ${real} GROUP BY 1`);
  const sint = await rows<{ n: string }>(sql`SELECT (SELECT COUNT(*) FROM pax_member_identidades WHERE sintetico) + (SELECT COUNT(*) FROM pax_member_pedidos WHERE sintetico) n`);
  const empresas = await rows<{ id: number; nome: string; razao_social: string | null; cnpj: string | null }>(sql`SELECT id, nome, razao_social, cnpj FROM empresas WHERE id IN (5, 14) ORDER BY id`);
  const mapa = (a: { n: string }[], k: string) => Object.fromEntries((a as Array<Record<string, string>>).map((r) => [String(r[k]), Number(r["n"])]));
  const c = mapa(cand, "estado"); const p = mapa(ped, "estado");
  res.json({
    filtro: emp, empresas: empresas.map((e) => ({ id: e.id, nome: e.nome, razaoSocial: e.razao_social, cnpj: e.cnpj })),
    contagens: {
      pessoasUnicas: Number(idt[0]?.n ?? 0), candidatos: c["candidato"] ?? 0, semCpf: (c["sem_cpf"] ?? 0) + (c["cpf_invalido"] ?? 0), conflitosCpf: c["conflito_cpf"] ?? 0,
      convitesPendentes: p["pendente"] ?? 0, convitesAceitos: p["aceito"] ?? 0, convitesRecusados: p["recusado"] ?? 0, convitesExpirados: p["expirado"] ?? 0,
      vinculosAtivosPorEmpresa: Object.fromEntries(vin.map((v) => [v.empresa_id, Number(v.n)])),
      formalizacoes: mapa(form, "status"), registrosSinteticosExcluidos: Number(sint[0]?.n ?? 0),
    },
    termoVersoes: await rows<{ versao: string; vigente: boolean; hash_base: string }>(sql`SELECT versao, vigente, hash_base FROM pax_member_termo_versoes ORDER BY registrado_em`),
    catalogo: { grupos: GRUPOS, marcas: MARCAS },
    aviso: "Catálogo informativo. Não é permissão, não cria empresa e não identifica contratante.",
  });
}));
router.post("/ceo/pax-member/preparar-candidatos", requireCollaborator, envolve(async (req, res) => {
  await soOwner(req);
  res.json(await M.prepararCandidatos({ ator: `colab:${prof(req)}` }));
}));

router.post("/ceo/pax-member/sinteticos", requireCollaborator, envolve(async (req, res) => {
  await soOwner(req);
  if (process.env["NODE_ENV"] === "production") { res.status(403).json({ error: "Indisponível em produção." }); return; }
  res.json({ exemplos: await semearSinteticos() });
}));

// Prova de teste: evento simulado do provedor. Somente em desenvolvimento e só para o titular da plataforma.
router.post("/ceo/pax-member/formalizacoes/:id/evento-teste", requireCollaborator, envolve(async (req, res) => {
  await soOwner(req);
  if (process.env["NODE_ENV"] === "production") { res.status(403).json({ error: "Indisponível em produção." }); return; }
  const b = z.object({ evento: z.enum(["envelope_criado", "assinatura_parcial", "documento_assinado", "recusado", "falha"]), estadoFinalDocumento: z.string().nullable().optional() }).safeParse(req.body);
  if (!b.success) { res.status(400).json({ error: "Evento inválido." }); return; }
  res.json(await M.registrarEventoProvedor({ formalizacaoId: Number(req.params["id"]), ...b.data, teste: true, ator: `colab:${prof(req)}` }));
}));

export default router;
