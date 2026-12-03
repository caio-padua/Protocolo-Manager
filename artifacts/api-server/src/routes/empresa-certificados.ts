import { randomUUID } from "node:crypto";
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import multer, { MulterError } from "multer";
import { sql, eq } from "drizzle-orm";
import { db, professionalsTable } from "@workspace/db";
import { requireCollaborator } from "./collaborator";
import { ObjectStorageService } from "../lib/objectStorage";
import { getJsonSetting, setJsonSetting, setSecret, getSecret } from "../lib/secure-settings";
import { saveCertificate, type CertMeta } from "../lib/cert-source";
import { lerPfx, type PfxInfo } from "../lib/pfx-info";

// Certificados do cadastro da empresa: e-CNPJ da empresa e e-CPF do responsável empresarial (dono).
// Arquivo e senha ficam no armazenamento privado e no cofre cifrado; a tela nunca recebe a senha.
const router: IRouter = Router();
const storage = new ObjectStorageService();
const upload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_r, f, cb) => { const n = (f.originalname || "").toLowerCase(); n.endsWith(".pfx") || n.endsWith(".p12") ? cb(null, true) : cb(new MulterError("LIMIT_UNEXPECTED_FILE", "file")); },
});
function recebe(req: Request, res: Response, next: NextFunction): void {
  upload.single("file")(req, res, (err: unknown) => {
    if (err) { res.status(400).json({ error: err instanceof MulterError && err.code === "LIMIT_FILE_SIZE" ? "Arquivo maior que 5 MB." : "Envie um certificado .pfx ou .p12." }); return; }
    next();
  });
}
function donoPlataforma(req: Request, res: Response): number | null {
  const prof = req.collaborator?.professionalId;
  if (!prof || !req.tenantContext?.authenticated || req.tenantContext.professionalId !== prof) { res.status(401).json({ error: "Faça login novamente." }); return null; }
  if (req.tenantContext.perfilPlataforma !== "platform_owner") { res.status(403).json({ error: "Somente o CEO da PaxMed altera certificados." }); return null; }
  return prof;
}
const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

interface Guardado extends PfxInfo { arquivo: string; objectPath: string; enviadoEm: string }
const chaveEmpresa = (id: number) => `certificate.empresa.${id}.meta`;
const chaveProf = (id: number) => `certificate.professional.${id}.detalhes`;

function publico(g: Guardado | null) {
  if (!g) return null;
  const hoje = new Date().toISOString().slice(0, 10);
  return { arquivo: g.arquivo, titular: g.titular, documento: g.documento, tipo: g.tipo, modelo: "A1", emissor: g.emissor, serial: g.serial,
    inicio: g.inicio, validade: g.validade, situacao: g.validade < hoje ? "vencido" : g.inicio > hoje ? "ainda_nao_vigente" : "valido", enviadoEm: g.enviadoEm };
}

async function responsavelEmpresarialId(empresaId: number): Promise<number | null> {
  const r = (await db.execute(sql`SELECT administrador_professional_id AS adm FROM empresa_responsaveis WHERE empresa_id = ${empresaId}`)).rows[0] as { adm: number | null } | undefined;
  return r?.adm ?? null;
}
async function tecnicoId(empresaId: number): Promise<number | null> {
  const r = (await db.execute(sql`SELECT responsavel_tecnico_professional_id AS rt FROM empresa_responsaveis WHERE empresa_id = ${empresaId}`)).rows[0] as { rt: number | null } | undefined;
  return r?.rt ?? null;
}
/** e-CPF do médico responsável técnico: vem do cadastro do próprio médico (aqui só leitura). Datas lidas do arquivo quando a senha guardada abre. */
async function ecpfDoCadastro(profId: number): Promise<Guardado | null> {
  const meta = await getJsonSetting<CertMeta>(`certificate.professional.${profId}.meta`);
  if (!meta?.objectPath) return null;
  const detalhes = await getJsonSetting<Guardado>(chaveProf(profId));
  if (detalhes?.objectPath === meta.objectPath) return detalhes;
  const senha = await getSecret(`certificate.professional.${profId}.password`);
  const info = senha ? lerPfx(await storage.readPrivateObject(meta.objectPath), senha) : null;
  if (!info) return null;
  return { ...info, arquivo: meta.fileName, objectPath: meta.objectPath, enviadoEm: meta.updatedAt };
}
async function empresa(id: number) {
  const r = (await db.execute(sql`SELECT id, nome, cnpj FROM empresas WHERE id = ${id}`)).rows[0] as { id: number; nome: string; cnpj: string | null } | undefined;
  return r ?? null;
}

router.get("/ceo/empresas/:empresaId/certificados", requireCollaborator, async (req, res): Promise<void> => {
  if (donoPlataforma(req, res) === null) return;
  const id = Number(req.params.empresaId);
  if (!Number.isSafeInteger(id) || !(await empresa(id))) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  const adm = await responsavelEmpresarialId(id);
  const [p] = adm ? await db.select().from(professionalsTable).where(eq(professionalsTable.id, adm)).limit(1) : [];
  res.json({
    ecnpj: publico(await getJsonSetting<Guardado>(chaveEmpresa(id))),
    tecnico: await (async () => {
      const t = await tecnicoId(id);
      if (!t) return null;
      const [m] = await db.select().from(professionalsTable).where(eq(professionalsTable.id, t)).limit(1);
      const meta = await getJsonSetting<CertMeta>(`certificate.professional.${t}.meta`);
      const g = await ecpfDoCadastro(t);
      return { id: t, nome: m?.name ?? "", cpf: m?.cpf ?? null, ecpf: publico(g), arquivoCadastrado: meta?.fileName ?? null };
    })(),
    responsavel: p ? { id: p.id, nome: p.name, cpf: p.cpf ?? null, ecpf: publico(await getJsonSetting<Guardado>(chaveProf(p.id))) } : null,
  });
});

async function validar(req: Request, res: Response): Promise<{ info: PfxInfo; file: Express.Multer.File; password: string } | null> {
  const file = req.file; const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!file?.buffer?.length) { res.status(400).json({ error: "Escolha o arquivo .pfx ou .p12." }); return null; }
  if (!password) { res.status(400).json({ error: "Digite a senha do certificado." }); return null; }
  const info = lerPfx(file.buffer, password);
  if (!info) { res.status(400).json({ error: "Não foi possível abrir o certificado com essa senha." }); return null; }
  return { info, file, password };
}

router.post("/ceo/empresas/:empresaId/certificados/ecnpj", requireCollaborator, recebe, async (req, res): Promise<void> => {
  const por = donoPlataforma(req, res); if (por === null) return;
  const id = Number(req.params.empresaId); const emp = Number.isSafeInteger(id) ? await empresa(id) : null;
  if (!emp) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  const v = await validar(req, res); if (!v) return;
  if (v.info.tipo !== "e-CNPJ") { res.status(400).json({ error: "Este arquivo é um e-CPF (pessoa física). Aqui vai o e-CNPJ da empresa." }); return; }
  if (digitos(emp.cnpj) && digitos(emp.cnpj) !== v.info.documento) {
    res.status(409).json({ error: `O CNPJ do certificado (${v.info.documento}) é diferente do CNPJ cadastrado da empresa (${digitos(emp.cnpj)}).` }); return;
  }
  const objectPath = `certs/pfx/${randomUUID()}.pfx`;
  await storage.savePrivateObject(objectPath, v.file.buffer, "application/x-pkcs12");
  await setSecret(`certificate.empresa.${id}.password`, v.password, String(por));
  const g: Guardado = { ...v.info, arquivo: v.file.originalname, objectPath, enviadoEm: new Date().toISOString() };
  await setJsonSetting(chaveEmpresa(id), g);
  const status = g.validade < new Date().toISOString().slice(0, 10) ? "vencido" : "valido";
  await db.execute(sql`UPDATE empresas SET cert_tipo = 'a1', cert_file_name = ${g.arquivo}, cert_valido_desde = ${g.inicio}, cert_validade = ${g.validade}, cert_status = ${status} WHERE id = ${id}`);
  res.json({ ecnpj: publico(g) });
});

router.post("/ceo/empresas/:empresaId/certificados/ecpf-responsavel", requireCollaborator, recebe, async (req, res): Promise<void> => {
  const por = donoPlataforma(req, res); if (por === null) return;
  const id = Number(req.params.empresaId); const emp = Number.isSafeInteger(id) ? await empresa(id) : null;
  if (!emp) { res.status(404).json({ error: "Empresa não encontrada." }); return; }
  const adm = await responsavelEmpresarialId(id);
  const [p] = adm ? await db.select().from(professionalsTable).where(eq(professionalsTable.id, adm)).limit(1) : [];
  if (!p) { res.status(409).json({ error: "Defina primeiro o responsável empresarial desta empresa." }); return; }
  const v = await validar(req, res); if (!v) return;
  if (v.info.tipo !== "e-CPF") { res.status(400).json({ error: "Este arquivo é um e-CNPJ (empresa). Aqui vai o e-CPF do responsável." }); return; }
  if (digitos(p.cpf) && digitos(p.cpf) !== v.info.documento) {
    res.status(409).json({ error: "O CPF do certificado é diferente do CPF do responsável cadastrado." }); return;
  }
  const meta = await saveCertificate(v.file.buffer, v.file.originalname, v.password, v.info.documento, String(por), p.id);
  const g: Guardado = { ...v.info, arquivo: v.file.originalname, objectPath: meta.objectPath, enviadoEm: meta.updatedAt };
  await setJsonSetting(chaveProf(p.id), g);
  res.json({ ecpf: publico(g) });
});

router.get("/ceo/empresas/:empresaId/certificados/:tipo/arquivo", requireCollaborator, async (req, res): Promise<void> => {
  if (donoPlataforma(req, res) === null) return;
  const id = Number(req.params.empresaId);
  let g: Guardado | null = null;
  if (req.params.tipo === "ecnpj") g = await getJsonSetting<Guardado>(chaveEmpresa(id));
  else if (req.params.tipo === "ecpf-responsavel") { const adm = await responsavelEmpresarialId(id); g = adm ? await getJsonSetting<Guardado>(chaveProf(adm)) : null; }
  else if (req.params.tipo === "ecpf-tecnico") { const t = await tecnicoId(id); g = t ? await ecpfDoCadastro(t) : null; }
  else { res.status(404).json({ error: "Tipo inválido." }); return; }
  if (!g) { res.status(404).json({ error: "Nenhum certificado enviado." }); return; }
  const buf = await storage.readPrivateObject(g.objectPath);
  res.setHeader("Content-Type", "application/x-pkcs12");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(g.arquivo)}`);
  res.send(buf);
});

// e-CPF do profissional (Corpo Clínico): o próprio profissional ou o CEO da PaxMed leem e baixam. Envio continua em /settings/certificate.
function acessoProfissional(req: Request, res: Response): number | null {
  const prof = req.collaborator?.professionalId;
  if (!prof || !req.tenantContext?.authenticated || req.tenantContext.professionalId !== prof) { res.status(401).json({ error: "Faça login novamente." }); return null; }
  const alvo = Number(req.params.profissionalId);
  if (!Number.isSafeInteger(alvo)) { res.status(400).json({ error: "Profissional inválido." }); return null; }
  if (alvo !== prof && req.tenantContext.perfilPlataforma !== "platform_owner") { res.status(403).json({ error: "Só o próprio profissional ou o CEO vê este certificado." }); return null; }
  return alvo;
}
router.get("/profissionais/:profissionalId/certificado", requireCollaborator, async (req, res): Promise<void> => {
  const id = acessoProfissional(req, res); if (id === null) return;
  const [m] = await db.select().from(professionalsTable).where(eq(professionalsTable.id, id)).limit(1);
  if (!m) { res.status(404).json({ error: "Profissional não encontrado." }); return; }
  const meta = await getJsonSetting<CertMeta>(`certificate.professional.${id}.meta`);
  res.json({ id, nome: m.name, cpf: m.cpf ?? null, ecpf: publico(await ecpfDoCadastro(id)), arquivoCadastrado: meta?.fileName ?? null });
});
router.get("/profissionais/:profissionalId/certificado/arquivo", requireCollaborator, async (req, res): Promise<void> => {
  const id = acessoProfissional(req, res); if (id === null) return;
  const meta = await getJsonSetting<CertMeta>(`certificate.professional.${id}.meta`);
  if (!meta?.objectPath) { res.status(404).json({ error: "Nenhum certificado enviado." }); return; }
  res.setHeader("Content-Type", "application/x-pkcs12");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(meta.fileName)}`);
  res.send(await storage.readPrivateObject(meta.objectPath));
});

export default router;
