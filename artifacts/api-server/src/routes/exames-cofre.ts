import express, { Router, type IRouter, type Request, type Response } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { clientsTable, db } from "@workspace/db";
import { verifyPatientToken } from "../lib/portal-token";
import { requirePlatformOwner } from "../middleware/tenantContext";
import { sessionEmpresaId } from "../lib/exam-tenant";
import { ObjectStorageService } from "../lib/objectStorage";
import { extractPdfText } from "../lib/exam-extraction/pdf-text";
import { driveDownloadFile } from "../lib/google-drive";
import { ErroOdonto, exigirCliente, registrarExame, type Executor } from "../lib/odonto/odonto-servico";
import { GRUPOS_FOTOS, aplicarVistaDaFotoDoCofre, vistaDaFotoDoCofre } from "../lib/odonto/fotos-clinicas";
import { conferirIdentidade, type Fonte, type Rigor } from "../lib/exames-cofre/conferencia-identidade";
import { PERFIS, criarSelo, gravarConfig, lerSelo, regraEfetiva, type Perfil } from "../lib/exames-cofre/rigor";
import { AREAS, NATUREZAS, ROTULO_NATUREZA } from "../lib/exames-cofre/catalogo";
import { pedidasDe, clinicasDoCliente, definirLiberacao, ErroLiberacao, liberarNoEnvio, matrizDoCliente, validarPedido } from "../lib/exames-cofre/liberacao";
import { visivelParaEmpresa } from "../lib/exames-cofre/visibilidade";
import { assinarTermo, assinaturaVigente, listarTermos, lerPdfTermo, mesmoNome, termoDoCliente } from "../lib/exames-cofre/termo-servico";

// Cofre de exames do cliente (PaxCare, B2C) ligado ao cadastro da clínica (PaxMed, B2B).
// O cliente envia; o SERVIDOR confere a identidade conforme o rigor vigente e carimba (selo) o resultado.
const router: IRouter = Router();
const exec: Executor = (q) => db.execute(q) as unknown as Promise<{ rows: any[] }>;
const upPdfs = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 20 } });
const bruto = express.raw({ type: "application/octet-stream", limit: "50mb" });
const storage = new ObjectStorageService();
const arm = { gravar: async (c: string, b: Buffer, t: string) => { await storage.savePrivateObject(c, b, t); }, ler: (c: string) => storage.readPrivateObject(c) };

const perfilDe = (v: unknown): Perfil | null => (PERFIS.includes(v as Perfil) ? (v as Perfil) : null);
const txt = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

async function pacienteAutenticado(req: Request, res: Response) {
  const h = req.headers.authorization;
  const id = h?.startsWith("Bearer ") ? verifyPatientToken(h.slice(7).trim()) : null;
  if (id === null) { res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." }); return null; }
  const [c] = await db.select({ id: clientsTable.id, name: clientsTable.name, cpf: clientsTable.cpf, birthDate: clientsTable.birthDate, empresaId: clientsTable.empresaId, status: clientsTable.status }).from(clientsTable).where(eq(clientsTable.id, id)).limit(1);
  if (!c || c.status !== "active" || c.empresaId == null) { res.status(404).json({ error: "Cadastro não encontrado." }); return null; }
  return { ...c, empresaId: c.empresaId as number, birthDate: c.birthDate as unknown as string | null };
}

type Quem = { id: number; name: string; cpf: string | null; birthDate: string | null; empresaId: number; origem: "paciente" | "clinica" };
/** Cliente da sessão da CLÍNICA (colaborador autenticado): sempre da própria empresa. */
async function clienteDaClinica(req: Request, res: Response): Promise<Quem | null> {
  const emp = sessionEmpresaId(req);
  if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return null; }
  const id = Number(req.params.clientId);
  const [c] = Number.isSafeInteger(id) && id > 0 ? await db.select({ id: clientsTable.id, name: clientsTable.name, cpf: clientsTable.cpf, birthDate: clientsTable.birthDate }).from(clientsTable).where(and(eq(clientsTable.id, id), eq(clientsTable.empresaId, emp))).limit(1) : [];
  if (!c) { res.status(404).json({ error: "Cliente não encontrado nesta clínica." }); return null; }
  return { ...c, empresaId: emp, birthDate: c.birthDate as unknown as string | null, origem: "clinica" };
}

const textoRegra = async (c: Quem, rigor: Rigor, origem: string) => {
  const assinado = c.origem === "paciente" ? await assinaturaVigente(c.id, rigor) : null;
  return { rigor, origem, termo: c.origem === "paciente" ? await termoDoCliente(c, rigor) : null, assinado: assinado ? { id: assinado.id, aceitoEm: assinado.aceito_em } : null };
};

// ---- Cliente: regra vigente ----
router.get("/client-portal/cofre/regra", async (req, res) => {
  const c = await pacienteAutenticado(req, res); if (!c) return;
  const perfil = perfilDe(req.query.perfil);
  if (!perfil) { res.status(400).json({ error: "Perfil inválido." }); return; }
  const r = await regraEfetiva(perfil, c.empresaId);
  res.json(await textoRegra({ ...c, origem: "paciente" }, r.rigor, r.origem));
});

// ---- Cliente: conferir (e, com aceite, carimbar) ----
const conferirHandler = (resolver: (req: Request, res: Response) => Promise<Quem | null>) => async (req: Request, res: Response) => {
  try {
    const c = await resolver(req, res); if (!c) return;
    const perfil = perfilDe(req.body.perfil);
    if (!perfil) { res.status(400).json({ error: "Perfil inválido." }); return; }
    let nomes: string[] = [];
    try { nomes = JSON.parse(String(req.body.nomes ?? "[]")); } catch { res.status(400).json({ error: "Lista de nomes ilegível." }); return; }
    if (!Array.isArray(nomes) || nomes.some((n) => typeof n !== "string")) { res.status(400).json({ error: "Lista de nomes inválida." }); return; }
    const grupo = txt(req.body.grupo, 80) ?? randomUUID();
    const fontes: Fonte[] = nomes.slice(0, 200).map((n) => ({ nome: n.slice(0, 300) }));
    const lidos: string[] = [], naoLidos: string[] = [];
    for (const f of (req.files as Express.Multer.File[] | undefined) ?? []) {
      try { fontes.push({ nome: f.originalname, texto: (await extractPdfText(f.buffer)).text }); lidos.push(f.originalname); }
      catch { naoLidos.push(f.originalname); }
    }
    const regra = await regraEfetiva(perfil, c.empresaId);
    const resultado = conferirIdentidade({ fontes, clienteNome: c.name, clienteCpf: c.cpf, clienteNascimento: c.birthDate, rigor: regra.rigor });
    const base = { resultado, regra: await textoRegra(c, regra.rigor, regra.origem), grupo, pdfsLidos: lidos, pdfsNaoLidos: naoLidos };
    const aceite = String(req.body.aceite) === "true";
    const bloqueado = regra.rigor !== "nome" && resultado.status !== "confirmado";
    if (!aceite || bloqueado || resultado.status === "sem_arquivo") { res.json({ ...base, selo: null, bloqueado }); return; }
    let consentimentoId = 0;
    // O termo é do próprio cliente: só ele assina. Envio feito pela equipe da clínica não gera termo em nome dele.
    if (c.origem === "paciente") {
      const vigente = await assinaturaVigente(c.id, regra.rigor);
      if (vigente) consentimentoId = vigente.id;
      else {
        const digitado = txt(req.body.assinatura, 200);
        if (!digitado || !mesmoNome(digitado, c.name)) { res.status(400).json({ error: "Para assinar o termo, digite o seu nome completo exatamente como está no cadastro." }); return; }
        consentimentoId = await assinarTermo({ cliente: c, perfil, rigor: regra.rigor, origemRegra: regra.origem, nomeDigitado: digitado, ip: req.ip ?? null, dispositivo: txt(req.headers["user-agent"], 300) ?? null });
      }
    }
    const selo = criarSelo({ clientId: c.id, perfil, grupo, status: resultado.status as "confirmado" | "nao_confirmado", rigor: regra.rigor, consentimentoId, exp: Date.now() + 30 * 60 * 1000 });
    res.json({ ...base, selo, bloqueado: false, consentimentoId });
  } catch (e) { console.error("[Cofre] conferir:", (e as Error).message); res.status(500).json({ error: "Não consegui conferir os arquivos." }); }
};
const comoPaciente = async (req: Request, res: Response): Promise<Quem | null> => { const c = await pacienteAutenticado(req, res); return c ? { ...c, origem: "paciente" } : null; };
router.post("/client-portal/cofre/conferir", upPdfs.array("pdfs", 20), conferirHandler(comoPaciente));
router.post("/clients/:clientId/cofre-exames/conferir", upPdfs.array("pdfs", 20), conferirHandler(clienteDaClinica));

// ---- Cliente: gravar um arquivo odontológico no cofre (exige selo do servidor) ----
const odontoHandler = (resolver: (req: Request, res: Response) => Promise<Quem | null>) => async (req: Request, res: Response) => {
  try {
    const c = await resolver(req, res); if (!c) return;
    const selo = lerSelo(String(req.query.selo ?? ""));
    const grupo = txt(req.query.grupo, 80);
    if (!selo || selo.clientId !== c.id || selo.perfil !== "odontologico" || selo.grupo !== grupo) { res.status(403).json({ error: "Conferência ausente, vencida ou de outro envio. Confira os arquivos de novo." }); return; }
    const regra = await regraEfetiva("odontologico", c.empresaId);
    if (regra.rigor !== "nome" && selo.status !== "confirmado") { res.status(422).json({ error: "Identidade não confirmada no nível de conferência vigente. Arquivo não gravado." }); return; }
    if (selo.rigor !== regra.rigor) { res.status(409).json({ error: "O nível de conferência mudou. Confira os arquivos de novo." }); return; }
    if (c.origem === "paciente" && selo.consentimentoId === 0) { res.status(422).json({ error: "Falta a assinatura do termo de responsabilidade." }); return; }
    const subtipoPedido = txt(req.query.subtipo, 60);
    if (subtipoPedido === "request" || subtipoPedido === "report") { res.status(400).json({ error: "Pedido e laudo odontológicos são DOCUMENTO e LAUDO: escolha a natureza correspondente." }); return; }
    const corpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    // foto: a vista (campo exato da aba Arquivos) é obrigatória e validada ANTES de gravar qualquer coisa
    const vistaFoto = vistaDaFotoDoCofre(txt(req.query.categoria, 40), txt(req.query.subtipo, 60), corpo, txt(req.query.dataExame, 20));
    const r = await registrarExame(exec, arm, c.empresaId, {
      clientId: c.id, nomeArquivo: String(req.query.nome ?? ""), categoria: txt(req.query.categoria, 40), bytes: corpo, criadoPor: null,
      nomeOrigem: txt(req.query.nomeOrigem, 300), grupoImportacao: grupo, dataExame: txt(req.query.dataExame, 20), papel: txt(req.query.papel, 60),
    });
    await db.execute(sql`UPDATE odonto_exames SET perfil = 'odontologico', area = 'odontologia', natureza = 'exame', subtipo = CASE WHEN ${vistaFoto !== null}::boolean THEN subtipo ELSE ${txt(req.query.subtipo, 60) ?? null} END, origem = ${c.origem}, conferencia = ${selo.status},
      conferencia_detalhe = ${JSON.stringify({ rigor: selo.rigor })}::jsonb, consentimento_id = ${selo.consentimentoId || null} WHERE id = ${r.id} AND empresa_id = ${c.empresaId} AND client_id = ${c.id}`);
    const vistaGravada = vistaFoto ? await aplicarVistaDaFotoDoCofre(exec, c.empresaId, c.id, r.id, vistaFoto, c.origem === "paciente" ? "cliente no PaxCare" : "equipe da clínica") : null;
    const liberadoPara = c.origem === "paciente" ? await liberarNoEnvio(c.id, "odontologia", "exame", pedidasDe(req.query.libera)) : [];
    res.status(r.duplicado ? 200 : 201).json({ ...r, conferencia: selo.status, liberadoPara, vista: vistaGravada });
  } catch (e) {
    if (e instanceof ErroOdonto) { res.status(e.status).json({ error: e.message }); return; }
    console.error("[Cofre] odonto:", (e as Error).message); res.status(500).json({ error: "Não consegui gravar o arquivo no cofre." });
  }
};
// Catálogo das vistas de foto (fonte única no servidor): a tela de envio lista daqui, nada fixo no front.
router.get("/client-portal/cofre/odonto/vistas", async (req, res) => { const c = await pacienteAutenticado(req, res); if (!c) return; res.json({ grupos: GRUPOS_FOTOS }); });
router.get("/clients/:clientId/cofre-exames/odonto/vistas", async (req, res) => { const c = await clienteDaClinica(req, res); if (!c) return; res.json({ grupos: GRUPOS_FOTOS }); });
router.post("/client-portal/cofre/odonto", bruto, odontoHandler(comoPaciente));
router.post("/clients/:clientId/cofre-exames/odonto", bruto, odontoHandler(clienteDaClinica));

// ---- Termos assinados: download pelo cliente (PaxCare) e pela clínica (PaxMed) ----
const enviarPdf = (res: Response, t: { pdf: Buffer; nome: string }) =>
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(t.nome)}`).type("application/pdf").send(t.pdf);
router.get("/client-portal/cofre/termos", async (req, res) => {
  const c = await pacienteAutenticado(req, res); if (!c) return;
  res.json({ termos: await listarTermos(c.id, null) });
});
router.get("/client-portal/cofre/termos/:id/pdf", async (req, res) => {
  const c = await pacienteAutenticado(req, res); if (!c) return;
  const t = await lerPdfTermo(Number(req.params.id), c.id, null);
  if (!t) { res.status(404).json({ error: "Termo não encontrado." }); return; }
  enviarPdf(res, t);
});
router.get("/clients/:clientId/cofre-exames/termos", async (req, res) => {
  const c = await clienteDaClinica(req, res); if (!c) return;
  res.json({ termos: await listarTermos(c.id, c.empresaId) });
});
router.get("/clients/:clientId/cofre-exames/termos/:id/pdf", async (req, res) => {
  const c = await clienteDaClinica(req, res); if (!c) return;
  const t = await lerPdfTermo(Number(req.params.id), c.id, c.empresaId);
  if (!t) { res.status(404).json({ error: "Termo não encontrado." }); return; }
  enviarPdf(res, t);
});

// ---- Clínica: lista unificada do cofre do cliente (aba EXAMES do cadastro) ----
router.get("/clients/:clientId/cofre-exames", async (req, res) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const clientId = Number(req.params.clientId);
  try {
    if (!Number.isSafeInteger(clientId) || clientId <= 0) throw new ErroOdonto(400, "Cliente inválido.");
    await exigirCliente(exec, emp, clientId);
    const odo = await db.execute(sql`SELECT o.id, o.subtipo, o.papel, o.categoria, o.nome_arquivo, o.data_exame, o.created_at::text AS criado_em, o.origem, o.conferencia, o.bytes, o.area, o.natureza FROM odonto_exames o WHERE o.empresa_id = ${emp} AND o.client_id = ${clientId} AND ${visivelParaEmpresa("o", emp)} ORDER BY o.created_at DESC, o.id DESC LIMIT 500`);
    const med = await db.execute(sql`SELECT 'cofre' AS fonte, p.id, p.tipo, p.nome_arquivo, p.data_exame, p.created_at::text AS criado_em, p.origem, p.conferencia, (p.drive_file_id IS NOT NULL) AS tem_arquivo, p.area, p.natureza FROM paciente_exames_cofre p WHERE p.client_id = ${clientId} AND ${visivelParaEmpresa("p", emp)}
      UNION ALL SELECT 'doc', d.id, COALESCE(d.exam_kind, 'exame_sangue'), d.file_name, d.collection_date::text, d.created_at::text, COALESCE(d.origin, 'clinica'), NULL, (d.source_pdf_drive_id IS NOT NULL), 'medicina', 'exame' FROM exam_documents d WHERE d.client_id = ${clientId} AND d.status <> 'ignorado' AND NOT EXISTS (SELECT 1 FROM paciente_exames_cofre p WHERE p.exam_documento_id = d.id)
      ORDER BY criado_em DESC LIMIT 500`);
    const regras = { medico: await regraEfetiva("medico", emp), odontologico: await regraEfetiva("odontologico", emp) };
    res.json({ odontologico: (odo as unknown as { rows: unknown[] }).rows, medico: (med as unknown as { rows: unknown[] }).rows, regras });
  } catch (e) {
    if (e instanceof ErroOdonto) { res.status(e.status).json({ error: e.message }); return; }
    console.error("[Cofre] lista:", (e as Error).message); res.status(500).json({ error: "Não consegui listar os exames do cliente." });
  }
});

router.get("/clients/:clientId/cofre-exames/medico/:fonte/:id/arquivo", async (req, res) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const clientId = Number(req.params.clientId), id = Number(req.params.id);
  try {
    await exigirCliente(exec, emp, clientId);
    const q = req.params.fonte === "cofre"
      ? sql`SELECT p.drive_file_id AS drive, p.nome_arquivo AS nome FROM paciente_exames_cofre p WHERE p.id = ${id} AND p.client_id = ${clientId} AND ${visivelParaEmpresa("p", emp)}`
      : sql`SELECT source_pdf_drive_id AS drive, file_name AS nome FROM exam_documents WHERE id = ${id} AND client_id = ${clientId}`;
    const linha = (await db.execute(q) as unknown as { rows: Array<{ drive: string | null; nome: string }> }).rows[0];
    if (!linha?.drive) { res.status(404).json({ error: "Arquivo não disponível para download." }); return; }
    const bytes = await driveDownloadFile(linha.drive);
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(linha.nome)}`).type("application/octet-stream").send(bytes);
  } catch (e) {
    if (e instanceof ErroOdonto) { res.status(e.status).json({ error: e.message }); return; }
    console.error("[Cofre] arquivo medico:", (e as Error).message); res.status(500).json({ error: "Não consegui baixar o arquivo." });
  }
});

// ---- Cliente: catálogo ÁREA -> NATUREZA -> TIPO (fonte única; a tela só lê) ----
router.get("/client-portal/cofre/catalogo", async (req, res) => {
  const c = await pacienteAutenticado(req, res); if (!c) return;
  res.json({ naturezas: NATUREZAS.map((id) => ({ id, rotulo: ROTULO_NATUREZA[id] })), areas: AREAS });
});

// ---- Cliente: quem vê o quê (clínica x área x natureza) ----
router.get("/client-portal/cofre/liberacao", async (req, res) => {
  const c = await pacienteAutenticado(req, res); if (!c) return;
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ clinicas: await clinicasDoCliente(c.id), liberados: await matrizDoCliente(c.id) });
});
router.put("/client-portal/cofre/liberacao", express.json({ limit: "5kb" }), async (req, res) => {
  const c = await pacienteAutenticado(req, res); if (!c) return;
  const b = req.body as { empresaId?: number; area?: string; natureza?: string; liberado?: boolean };
  const ped = validarPedido(b.area, b.natureza);
  if (!ped || typeof b.liberado !== "boolean" || !Number.isSafeInteger(b.empresaId)) { res.status(400).json({ error: "Dados inválidos." }); return; }
  if (!(await clinicasDoCliente(c.id)).some((x) => x.empresaId === b.empresaId)) { res.status(403).json({ error: "Esta clínica não está vinculada ao seu cadastro." }); return; }
  try { await definirLiberacao({ clientId: c.id, empresaId: b.empresaId as number, area: ped.area, natureza: ped.natureza, liberado: b.liberado, por: "cliente" }); }
  catch (e) { if (e instanceof ErroLiberacao) { res.status(409).json({ error: e.message }); return; } throw e; }
  res.json({ ok: true, liberados: await matrizDoCliente(c.id) });
});

// ---- CEO: seletor de rigor ----
router.get("/exames-rigor/config", requirePlatformOwner, async (_req, res) => {
  const r = await db.execute(sql`SELECT c.escopo, c.empresa_id, e.nome AS empresa_nome, c.perfil, c.rigor, c.forcado, c.atualizado_por, c.updated_at::text AS atualizado_em FROM exame_rigor_config c LEFT JOIN empresas e ON e.id = c.empresa_id ORDER BY c.escopo, c.empresa_id NULLS FIRST, c.perfil`);
  res.json({ config: (r as unknown as { rows: unknown[] }).rows });
});
router.put("/exames-rigor/config", requirePlatformOwner, express.json({ limit: "5kb" }), async (req, res) => {
  const b = req.body as { escopo?: string; empresaId?: number | null; perfil?: string; rigor?: string; forcado?: boolean };
  const perfil = perfilDe(b.perfil);
  if (!perfil || (b.rigor !== "nome" && b.rigor !== "nome_cpf" && b.rigor !== "completo") || (b.escopo !== "global" && b.escopo !== "empresa")) { res.status(400).json({ error: "Dados inválidos." }); return; }
  const empresaId = b.escopo === "empresa" ? Number(b.empresaId) : null;
  if (b.escopo === "empresa" && (!Number.isSafeInteger(empresaId) || (empresaId as number) <= 0)) { res.status(400).json({ error: "Empresa inválida." }); return; }
  await gravarConfig({ escopo: b.escopo, empresaId, perfil, rigor: b.rigor, forcado: b.escopo === "global" && b.forcado === true, por: "CEO" });
  res.json({ ok: true });
});

// ---- Situação do rigor para a tela do cadastro (CEO e dono/administrador da clínica) ----
router.get("/exames-rigor/situacao", async (req, res) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const ctx = req.tenantContext;
  const perfis: Record<string, unknown> = {};
  for (const perfil of PERFIS) {
    const rows = (await db.execute(sql`SELECT escopo, empresa_id, rigor, forcado FROM exame_rigor_config WHERE perfil = ${perfil} AND (escopo = 'global' OR empresa_id = ${emp})`) as unknown as { rows: Array<{ escopo: string; rigor: string; forcado: boolean }> }).rows;
    perfis[perfil] = { efetiva: await regraEfetiva(perfil, emp), clinica: rows.find((r) => r.escopo === "empresa")?.rigor ?? null, global: (() => { const g = rows.find((r) => r.escopo === "global"); return g ? { rigor: g.rigor, forcado: g.forcado } : null; })() };
  }
  res.json({ isCeo: ctx.isPlatformOwner, podeEditarClinica: ctx.isPlatformOwner || ctx.perfilPlataforma === "admin", empresaId: emp, perfis });
});

// Dono/administrador da clínica escolhe o rigor da PRÓPRIA clínica; o CEO, quando força, vence.
router.put("/exames-rigor/clinica", express.json({ limit: "5kb" }), async (req, res) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const ctx = req.tenantContext;
  if (!ctx.isPlatformOwner && ctx.perfilPlataforma !== "admin") { res.status(403).json({ error: "Só o administrador da clínica ou o CEO altera o rigor." }); return; }
  const b = req.body as { perfil?: string; rigor?: string };
  const perfil = perfilDe(b.perfil);
  if (!perfil || (b.rigor !== "nome" && b.rigor !== "nome_cpf" && b.rigor !== "completo")) { res.status(400).json({ error: "Dados inválidos." }); return; }
  const g = (await db.execute(sql`SELECT forcado FROM exame_rigor_config WHERE escopo = 'global' AND perfil = ${perfil}`) as unknown as { rows: Array<{ forcado: boolean }> }).rows[0];
  if (g?.forcado && !ctx.isPlatformOwner) { res.status(409).json({ error: "O CEO forçou o rigor deste perfil. A clínica não pode alterá-lo." }); return; }
  await gravarConfig({ escopo: "empresa", empresaId: emp, perfil, rigor: b.rigor, forcado: false, por: ctx.isPlatformOwner ? "CEO" : `admin:${ctx.professionalId ?? "?"}` });
  res.json({ ok: true });
});

export default router;
