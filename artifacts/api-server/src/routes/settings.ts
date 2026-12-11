import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import multer, { MulterError } from "multer";
import {
  UpdateCompanySettingsBody,
  UpdateClinicsSettingsBody,
  UpdatePaymentGatewaySettingsBody,
  UpdateESignatureSettingsBody,
} from "@workspace/api-zod";
import { db, pool, professionalsTable, empresasTable } from "@workspace/db";
import { categoriasDasEmpresas } from "../lib/empresa-segmentos.js";
import { eq, sql } from "drizzle-orm";
import {
  normalizeMatriz,
  permissoesDefault,
  PAPEIS,
  GRUPOS,
  type Matriz,
  podeUsar,
  matrizEfetiva,
  normalizeReducoes,
  normalizeVagas,
  normalizePrecos,
  resumoVagas,
} from "@workspace/governanca";
import { CHAVE_TETO, CHAVE_PRECOS, chaveReducoes, chaveVagas } from "../lib/governanca-efetiva";
import { requireCollaborator } from "./collaborator";
import { requireCeoInstance, requirePlatformOwner } from "../middleware/tenantContext";
import { sessionEmpresaId } from "../lib/exam-tenant";
import {
  lerVisibilidadePreliminarExames,
  salvarVisibilidadePreliminarExames,
} from "../lib/exam-preliminary-visibility";
import { ClinicalIdentityError } from "../lib/clinical-emitter";
import { getPrescriptionCertificateStatus, inspectPrescriptionCertificate } from "../lib/prescription-signing";
import { getTelegramBotInfo, setTelegramBotName } from "../lib/telegram";
import {
  getJsonSetting,
  setJsonSetting,
  getSetting,
  setSetting,
  getSecretStatus,
  setSecret,
} from "../lib/secure-settings";
import {
  getCertificateStatus,
  readCertMetaSync,
  saveCertificate,
  validatePfx,
  refreshCertCache,
} from "../lib/cert-source";

// ===========================================================================
// CONFIGURACOES (anti-hardcode) — tudo que antes vivia cravado no codigo agora
// e editavel aqui: dados da empresa, clinicas, certificado A1, assinatura
// eletronica (ZapSign) e porta de pagamento (Asaas). Segredos vao para o cofre
// cifrado; nao-sensiveis para app_settings. TODA rota exige requireCollaborator.
// ===========================================================================

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // .pfx e pequeno; 5MB sobra
  fileFilter: (_req, file, cb) => {
    const name = (file.originalname || "").toLowerCase();
    const ok = name.endsWith(".pfx") || name.endsWith(".p12");
    if (!ok) {
      cb(new MulterError("LIMIT_UNEXPECTED_FILE", "file"));
      return;
    }
    cb(null, true);
  },
});

// Traduz erros do multer (tamanho/tipo de arquivo) em 400 com mensagem clara,
// em vez de cair no handler genérico de 500.
function certUploadMw(req: Request, res: Response, next: NextFunction): void {
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof MulterError) {
      const msg =
        err.code === "LIMIT_FILE_SIZE"
          ? "Arquivo maior que 5 MB. Envie um .pfx/.p12 menor."
          : err.code === "LIMIT_UNEXPECTED_FILE"
            ? "Arquivo invalido. Envie um certificado .pfx ou .p12."
            : "Falha no envio do arquivo.";
      res.status(400).json({ error: msg });
      return;
    }
    if (err) {
      res.status(400).json({ error: "Falha no envio do arquivo." });
      return;
    }
    next();
  });
}

const DEFAULT_ASAAS_BASE_URL = "https://api.asaas.com/v3";

function actor(req: Parameters<Parameters<IRouter["get"]>[1]>[0]): string | undefined {
  const c = (req as { collaborator?: { professionalId?: number; role?: string } }).collaborator;
  return c ? `${c.role ?? "?"}:${c.professionalId ?? "?"}` : undefined;
}

// ---------------------------------------------------------------- EMPRESA ----
router.get("/settings/company", requireCollaborator, async (_req, res): Promise<void> => {
  const data = (await getJsonSetting<Record<string, unknown>>("company")) ?? {};
  res.json(data);
});

router.put("/settings/company", requireCollaborator, async (req, res): Promise<void> => {
  const parsed = UpdateCompanySettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados invalidos", details: parsed.error.issues });
    return;
  }
  await setJsonSetting("company", parsed.data);
  res.json(parsed.data);
});

// ---------------------------------------------------------------- CLINICAS ---
router.get("/settings/clinics", requireCollaborator, async (_req, res): Promise<void> => {
  const data = (await getJsonSetting<{ clinics: unknown[] }>("clinics")) ?? { clinics: [] };
  res.json(data);
});

router.put("/settings/clinics", requireCollaborator, async (req, res): Promise<void> => {
  const parsed = UpdateClinicsSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados invalidos", details: parsed.error.issues });
    return;
  }
  await setJsonSetting("clinics", parsed.data);
  res.json(parsed.data);
});

// ------------------------------------------------------- PORTA DE PAGAMENTO ---
async function paymentGatewayPayload(): Promise<unknown> {
  const baseUrl =
    (await getSetting("asaas.baseUrl")) || process.env.ASAAS_BASE_URL || DEFAULT_ASAAS_BASE_URL;
  const [apiKeyStatus, webhookTokenStatus] = await Promise.all([
    getSecretStatus("asaas.apiKey"),
    getSecretStatus("asaas.webhookToken"),
  ]);
  return { provider: "asaas", baseUrl, apiKeyStatus, webhookTokenStatus };
}

router.get("/settings/payment-gateway", requireCollaborator, requirePlatformOwner, async (_req, res): Promise<void> => {
  res.json(await paymentGatewayPayload());
});

router.put("/settings/payment-gateway", requireCollaborator, requirePlatformOwner, async (req, res): Promise<void> => {
  const parsed = UpdatePaymentGatewaySettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados invalidos", details: parsed.error.issues });
    return;
  }
  const { baseUrl, apiKey, webhookToken } = parsed.data;
  if (typeof baseUrl === "string" && baseUrl.trim()) await setSetting("asaas.baseUrl", baseUrl.trim());
  if (typeof apiKey === "string" && apiKey.trim()) await setSecret("asaas.apiKey", apiKey.trim(), actor(req));
  if (typeof webhookToken === "string" && webhookToken.trim())
    await setSecret("asaas.webhookToken", webhookToken.trim(), actor(req));
  res.json(await paymentGatewayPayload());
});

// Conta sandbox é independente da produção. Valores sempre entram no cofre e
// respostas expõem somente metadados; campo vazio nunca remove a credencial.
router.get("/settings/payment-gateway/sandbox", requireCollaborator, requirePlatformOwner, requireCeoInstance, async (_req, res): Promise<void> => {
  const [apiKeyStatus, webhookTokenStatus] = await Promise.all([
    getSecretStatus("asaas.sandbox.apiKey"),
    getSecretStatus("asaas.sandbox.webhookToken"),
  ]);
  res.json({ provider: "asaas", ambiente: "sandbox", baseUrl: "https://api-sandbox.asaas.com/v3", apiKeyStatus, webhookTokenStatus });
});

router.put("/settings/payment-gateway/sandbox", requireCollaborator, requirePlatformOwner, requireCeoInstance, async (req, res): Promise<void> => {
  if (process.env.NODE_ENV === "production") {
    res.status(403).json({ error: "Configuração do sandbox está bloqueada nesta versão de produção." }); return;
  }
  const { apiKey, webhookToken } = req.body ?? {};
  if (apiKey !== undefined && typeof apiKey !== "string") {
    res.status(400).json({ error: "Chave do sandbox inválida." }); return;
  }
  if (webhookToken !== undefined && typeof webhookToken !== "string") {
    res.status(400).json({ error: "Token do webhook sandbox inválido." }); return;
  }
  const key = typeof apiKey === "string" ? apiKey.trim() : "";
  const token = typeof webhookToken === "string" ? webhookToken.trim() : "";
  if (!key && !token) {
    res.status(400).json({ error: "Preencha ao menos um campo. Campo vazio mantém o valor guardado." }); return;
  }
  if (/\$aact_prod_/i.test(key)) {
    res.status(400).json({ error: "Uma chave de produção não pode ser gravada no cofre do sandbox." }); return;
  }
  const actorInfo = (req as { collaborator?: { professionalId?: number } }).collaborator;
  const updatedBy = `colaborador:${actorInfo?.professionalId ?? "desconhecido"}`;
  if (key) await setSecret("asaas.sandbox.apiKey", key, updatedBy);
  if (token) await setSecret("asaas.sandbox.webhookToken", token, updatedBy);
  const [apiKeyStatus, webhookTokenStatus] = await Promise.all([
    getSecretStatus("asaas.sandbox.apiKey"),
    getSecretStatus("asaas.sandbox.webhookToken"),
  ]);
  res.json({ provider: "asaas", ambiente: "sandbox", apiKeyStatus, webhookTokenStatus });
});

// -------------------------------------------------- ASSINATURA ELETRONICA ----
async function esignaturePayload(): Promise<unknown> {
  const activeRaw = await getSetting("zapsign.active");
  const tokenStatus = await getSecretStatus("zapsign.token");
  return { provider: "zapsign", active: activeRaw === "true", tokenStatus };
}

router.get("/settings/esignature", requireCollaborator, requirePlatformOwner, async (_req, res): Promise<void> => {
  res.json(await esignaturePayload());
});

router.put("/settings/esignature", requireCollaborator, requirePlatformOwner, async (req, res): Promise<void> => {
  const parsed = UpdateESignatureSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Dados invalidos", details: parsed.error.issues });
    return;
  }
  const { active, token } = parsed.data;
  if (typeof active === "boolean") await setSetting("zapsign.active", active ? "true" : "false");
  if (typeof token === "string" && token.trim()) await setSecret("zapsign.token", token.trim(), actor(req));
  res.json(await esignaturePayload());
});

// ----------------------------------------------------------------- TELEGRAM ---
// Token do bot vai para o COFRE cifrado (telegram.botToken). Status devolve
// apenas {isSet, masked}; NUNCA o valor. Sem token => canal opera em MOCK.
async function telegramPayload(): Promise<unknown> {
  const activeRaw = await getSetting("telegram.active");
  const tokenStatus = await getSecretStatus("telegram.botToken");
  const webhookSecretStatus = await getSecretStatus("telegram.webhookSecret");
  return { provider: "telegram", active: activeRaw === "true", tokenStatus, webhookSecretStatus };
}

router.get("/settings/telegram", requireCollaborator, async (_req, res): Promise<void> => {
  res.json(await telegramPayload());
});

router.put("/settings/telegram", requireCollaborator, async (req, res): Promise<void> => {
  const active = req.body?.active;
  const token = req.body?.token;
  const webhookSecret = req.body?.webhookSecret;
  if (active !== undefined && typeof active !== "boolean") {
    res.status(400).json({ error: "active deve ser booleano" });
    return;
  }
  if (token !== undefined && typeof token !== "string") {
    res.status(400).json({ error: "token deve ser texto" });
    return;
  }
  if (webhookSecret !== undefined && typeof webhookSecret !== "string") {
    res.status(400).json({ error: "webhookSecret deve ser texto" });
    return;
  }
  if (typeof active === "boolean") await setSetting("telegram.active", active ? "true" : "false");
  if (typeof token === "string" && token.trim()) await setSecret("telegram.botToken", token.trim(), actor(req));
  if (typeof webhookSecret === "string" && webhookSecret.trim())
    await setSecret("telegram.webhookSecret", webhookSecret.trim(), actor(req));
  res.json(await telegramPayload());
});

// GET /settings/telegram/bot-info — público (retorna nome/username do bot via getMe)
// Usado pela tela de Comunicação Digital sem exigir login de colaborador.
router.get("/settings/telegram/bot-info", async (_req, res): Promise<void> => {
  res.json(await getTelegramBotInfo());
});

// POST /settings/telegram/set-name — bidirecional: o que o CEO muda na tela
// reflete no Telegram via setMyName. Exige colaborador para proteger a operação.
router.post("/settings/telegram/set-name", requireCollaborator, async (req, res): Promise<void> => {
  const { name } = (req.body ?? {}) as { name?: string };
  if (!name || typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "name obrigatório" });
    return;
  }
  res.json(await setTelegramBotName(name.trim()));
});

// ------------------------------------------------------------------ STRIPE ---
// Chave secreta do Stripe (pagamento internacional) vai para o COFRE cifrado
// (stripe.secretKey). Status devolve apenas {isSet, masked}; NUNCA o valor.
async function stripePayload(): Promise<unknown> {
  const activeRaw = await getSetting("stripe.active");
  const secretKeyStatus = await getSecretStatus("stripe.secretKey");
  return { provider: "stripe", active: activeRaw === "true", secretKeyStatus };
}

router.get("/settings/stripe", requireCollaborator, async (_req, res): Promise<void> => {
  res.json(await stripePayload());
});

router.put("/settings/stripe", requireCollaborator, async (req, res): Promise<void> => {
  const active = req.body?.active;
  const secretKey = req.body?.secretKey;
  if (active !== undefined && typeof active !== "boolean") {
    res.status(400).json({ error: "active deve ser booleano" });
    return;
  }
  if (secretKey !== undefined && typeof secretKey !== "string") {
    res.status(400).json({ error: "secretKey deve ser texto" });
    return;
  }
  if (typeof active === "boolean") await setSetting("stripe.active", active ? "true" : "false");
  if (typeof secretKey === "string" && secretKey.trim())
    await setSecret("stripe.secretKey", secretKey.trim(), actor(req));
  res.json(await stripePayload());
});

// ------------------------------------------------------------- CERTIFICADO ---
router.get("/settings/certificate", requireCollaborator, async (req, res): Promise<void> => {
  const professionalId = req.collaborator!.professionalId;
  const [professional] = await db.select({
    cpf: professionalsTable.cpf,
    professionalType: professionalsTable.professionalType,
  })
    .from(professionalsTable).where(eq(professionalsTable.id, professionalId)).limit(1);
  const [stored, validity] = await Promise.all([
    getCertificateStatus(professionalId),
    professional?.professionalType === "medico"
      ? getPrescriptionCertificateStatus(professionalId, professional.cpf ?? null)
      : Promise.resolve({ state: "missing", validFrom: null, validTo: null }),
  ]);
  res.json({ ...stored, ...validity, professionalType: professional?.professionalType ?? null });
});

// Espelho de certificados por empresa (SOMENTE LEITURA). Nada e digitado aqui: cada certificado
// vive no cadastro da empresa (e-CNPJ) ou do profissional (e-CPF). Empresa da sessao; dono da plataforma ve todas.
router.get("/settings/certificates-overview", requireCollaborator, async (req, res): Promise<void> => {
  const empresaSessao = sessionEmpresaId(req);
  const dono = Boolean(req.tenantContext?.isPlatformOwner);
  if (!dono && !empresaSessao) { res.status(403).json({ error: "Empresa da sessão não identificada." }); return; }
  const filtro = dono ? sql`` : sql`WHERE e.id = ${empresaSessao}`;
  const emp = await db.execute(sql`SELECT e.id, e.nome, e.cnpj, e.cert_tipo, e.cert_status, e.cert_validade, e.cert_file_name
    FROM empresas e ${filtro} ORDER BY e.nome`);
  const vinc = await db.execute(sql`SELECT p.id, p.name, p.cpf, p.professional_type, x.empresa_id
    FROM professionals p
    JOIN (SELECT id AS professional_id, empresa_id FROM professionals WHERE empresa_id IS NOT NULL
          UNION SELECT professional_id, empresa_id FROM professional_empresas) x ON x.professional_id = p.id
    WHERE p.active = true`);
  const porProf = new Map<number, { state: string; validTo: string | null; arquivo: string | null; cpf: string | null; senha: boolean }>();
  for (const v of vinc.rows as Array<{ id: number; cpf: string | null; professional_type: string }>) {
    if (porProf.has(v.id)) continue;
    const [guardado, validade] = await Promise.all([
      getCertificateStatus(v.id),
      getPrescriptionCertificateStatus(v.id, v.cpf ?? null).catch(() => ({ state: "unavailable", validTo: null })),
    ]);
    porProf.set(v.id, { state: guardado.isSet ? (validade as { state: string }).state : "missing", validTo: (validade as { validTo: string | null }).validTo ?? null, arquivo: guardado.fileName, cpf: guardado.cpf, senha: guardado.hasPassword });
  }
  const g = readCertMetaSync();
  const gFim = g ? Date.parse(g.validTo) : NaN;
  const globalCert = g
    ? { existe: true, titular: g.assinante, cpf: g.cpf, validTo: g.validTo, estado: Number.isFinite(gFim) && gFim < Date.now() ? "expired" : "valid" }
    : { existe: false, titular: null, cpf: null, validTo: null, estado: "missing" };
  const categoriasPorEmpresa = await categoriasDasEmpresas(pool, (emp.rows as Array<{ id: number }>).map((e) => Number(e.id)));
  res.json({
    global: globalCert,
    empresas: (emp.rows as Array<Record<string, unknown>>).map((e) => ({
      id: e.id, nome: e.nome, cnpj: e.cnpj, categorias: categoriasPorEmpresa.get(Number(e.id)) ?? [],
      ecnpj: { cadastrado: Boolean(e.cert_file_name), arquivo: e.cert_file_name ?? null, validade: e.cert_validade ?? null, status: e.cert_status ?? null },
      profissionais: (vinc.rows as Array<{ id: number; name: string; cpf: string | null; professional_type: string; empresa_id: number }>)
        .filter((v) => v.empresa_id === e.id && (v.professional_type === "medico" || (porProf.get(v.id)?.state ?? "missing") !== "missing"))
        .map((v) => ({ id: v.id, nome: v.name, cpf: v.cpf ?? null, tipo: v.professional_type, ecpf: porProf.get(v.id) ?? { state: "missing", validTo: null, arquivo: null, cpf: null, senha: false } })),
    })),
  });
});

// Upload do .pfx (multipart): campo "file" + "password" (+ opcional "cpf").
router.post(
  "/settings/certificate",
  requireCollaborator,
  certUploadMw,
  async (req, res): Promise<void> => {
    const file = req.file;
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!file || !file.buffer?.length) {
      res.status(400).json({ error: "Arquivo .pfx ausente." });
      return;
    }
    if (!password) {
      res.status(400).json({ error: "Senha do certificado ausente." });
      return;
    }
    const check = validatePfx(file.buffer, password);
    if (!check.ok) {
      res.status(400).json({ error: "Nao foi possivel abrir o certificado com a senha informada." });
      return;
    }
    const professionalId = req.collaborator!.professionalId;
    const [professional] = await db.select().from(professionalsTable)
      .where(eq(professionalsTable.id, professionalId)).limit(1);
    if (!professional?.active || professional.professionalType !== "medico") {
      res.status(403).json({ error: "Somente o médico ativo pode cadastrar seu certificado." }); return;
    }
    try {
      const meta = inspectPrescriptionCertificate(file.buffer, password, professional.cpf);
      await saveCertificate(file.buffer, file.originalname || "certificado.pfx", password, meta.cpf, actor(req), professionalId);
      res.json(await getCertificateStatus(professionalId));
    } catch (err) {
      if (err instanceof ClinicalIdentityError) { res.status(err.status).json({ error: err.message }); return; }
      throw err;
    }
  },
);

// ------------------------------------------------- EXAMES (validacao humana) ---
// Toggle global da evolução profissional. O portal do cliente mantém a regra C2
// e tem uma opção independente, escopada por clínica, para resultados preliminares.
// Chave existente: exames.exigirValidacaoHumana; não reutilizar para o portal.
interface ExamesConfig {
  exigirValidacaoHumana: boolean;
  exibirResultadosPreliminaresAreaCliente: boolean;
  triagemAtiva: boolean;
  autoCriarDescoberto: boolean;
  autoAbsorverApelidoAltaConfianca: boolean;
  // Motor Multi-IA: cada flag ativa o respectivo provedor na cadeia de extração.
  // Gemini = provedor primário (default true). Claude/OpenAI = encadeados opcionalmente.
  llmGeminiAtivo: boolean;
  llmClaudeAtivo: boolean;
  llmOpenaiAtivo: boolean;
}

// Cada chave ausente => padrao SEGURO/ligado (true) para os existentes;
// novos LLMs secundários default FALSE (nao ativar sem config explícita).
async function examesPayload(empresaId: number | null): Promise<ExamesConfig> {
  const [ev, preliminares, ta, ac, aa, lg, lc, lo] = await Promise.all([
    getSetting("exames.exigirValidacaoHumana"),
    lerVisibilidadePreliminarExames(empresaId),
    getSetting("exames.triagemAtiva"),
    getSetting("exames.autoCriarDescoberto"),
    getSetting("exames.autoAbsorverApelidoAltaConfianca"),
    getSetting("exames.llmGeminiAtivo"),
    getSetting("exames.llmClaudeAtivo"),
    getSetting("exames.llmOpenaiAtivo"),
  ]);
  return {
    exigirValidacaoHumana: ev === null ? true : ev === "true",
    exibirResultadosPreliminaresAreaCliente: preliminares,
    triagemAtiva: ta === null ? true : ta === "true",
    autoCriarDescoberto: ac === null ? true : ac === "true",
    autoAbsorverApelidoAltaConfianca: aa === null ? true : aa === "true",
    llmGeminiAtivo: lg === null ? true : lg === "true",
    llmClaudeAtivo: lc === null ? false : lc === "true",
    llmOpenaiAtivo: lo === null ? false : lo === "true",
  };
}

router.get("/settings/exames", requireCollaborator, async (req, res): Promise<void> => {
  res.json(await examesPayload(sessionEmpresaId(req)));
});

router.put("/settings/exames", requireCollaborator, requirePlatformOwner, async (req, res): Promise<void> => {
  const chaves: Record<string, string> = {
    exigirValidacaoHumana: "exames.exigirValidacaoHumana",
    triagemAtiva: "exames.triagemAtiva",
    autoCriarDescoberto: "exames.autoCriarDescoberto",
    autoAbsorverApelidoAltaConfianca: "exames.autoAbsorverApelidoAltaConfianca",
    llmGeminiAtivo: "exames.llmGeminiAtivo",
    llmClaudeAtivo: "exames.llmClaudeAtivo",
    llmOpenaiAtivo: "exames.llmOpenaiAtivo",
  };
  const preliminares = req.body?.exibirResultadosPreliminaresAreaCliente;
  if (preliminares !== undefined && typeof preliminares !== "boolean") {
    res.status(400).json({ error: "exibirResultadosPreliminaresAreaCliente deve ser booleano" });
    return;
  }
  if (preliminares !== undefined && Object.keys(chaves).some((campo) => req.body?.[campo] !== undefined)) {
    res.status(400).json({ error: "Atualize a visibilidade preliminar separadamente das outras configurações." });
    return;
  }
  const empresaId = sessionEmpresaId(req);
  if (preliminares !== undefined && (!empresaId || !req.tenantContext.professionalId)) {
    res.status(403).json({ error: "Não foi possível confirmar a clínica e o autor desta alteração." });
    return;
  }
  for (const campo of Object.keys(chaves)) {
    const v = req.body?.[campo];
    if (v !== undefined && typeof v !== "boolean") {
      res.status(400).json({ error: `${campo} deve ser booleano` });
      return;
    }
  }
  // aceita atualizacao parcial: so grava as chaves booleanas enviadas.
  let tocou = false;
  for (const [campo, settingKey] of Object.entries(chaves)) {
    const v = req.body?.[campo];
    if (v === undefined) continue;
    await setSetting(settingKey, v ? "true" : "false");
    tocou = true;
  }
  if (preliminares !== undefined && empresaId && req.tenantContext.professionalId) {
    await salvarVisibilidadePreliminarExames({
      empresaId,
      habilitado: preliminares,
      professionalId: req.tenantContext.professionalId,
    });
    tocou = true;
  }
  if (!tocou) {
    res.status(400).json({ error: "Nenhuma configuração de exames enviada" });
    return;
  }
  res.json(await examesPayload(empresaId));
});

// -------------------------------------------------------------- GOVERNANCA ---
// Matriz Ferramenta x Papel (quem pode o que). Fonte unica em app_settings,
// chave `governanca.matriz`. GET semeia o default de forma NAO destrutiva (so
// quando a chave nao existe). PUT so o proprietário global (isPlatformOwner) — senao 403.
async function governancaPayload(): Promise<{ matriz: Matriz; papeis: typeof PAPEIS; ferramentas: typeof GRUPOS }> {
  const stored = await getJsonSetting<Matriz>("governanca.matriz");
  const matriz = stored ? normalizeMatriz(stored) : permissoesDefault();
  if (!stored) await setJsonSetting("governanca.matriz", matriz);
  return { matriz, papeis: PAPEIS, ferramentas: GRUPOS };
}

async function isCeo(req: Request): Promise<boolean> {
  const c = (req as { collaborator?: { professionalId?: number } }).collaborator;
  if (!c?.professionalId) return false;
  const [prof] = await db
    .select({ isPlatformOwner: professionalsTable.isPlatformOwner })
    .from(professionalsTable)
    .where(eq(professionalsTable.id, c.professionalId))
    .limit(1);
  return Boolean(prof?.isPlatformOwner);
}

router.get("/settings/governanca", requireCollaborator, async (_req, res): Promise<void> => {
  res.json(await governancaPayload());
});

router.put("/settings/governanca", requireCollaborator, async (req, res): Promise<void> => {
  if (!(await isCeo(req))) {
    res.status(403).json({ error: "Só o CEO altera as permissões." });
    return;
  }
  const matriz = req.body?.matriz;
  if (!matriz || typeof matriz !== "object") {
    res.status(400).json({ error: "matriz é obrigatória" });
    return;
  }
  // normalizeMatriz descarta chaves desconhecidas e forca soCeo=false: seguro.
  const limpa = normalizeMatriz(matriz);
  await setJsonSetting("governanca.matriz", limpa);
  res.json(await governancaPayload());
});

// ---------------------------------------------- GOVERNANCA POR EMPRESA ---
// Teto (CEO) menos reducoes (empresa). Vagas por empresa e preco por cargo: so o CEO grava.
// A empresa so enxerga e reduz o que esta dentro do teto e das vagas contratadas.
function idEmpresaRota(req: Request): number | null {
  const n = Number(req.params.id);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function categoriaDoAtor(req: Request): Promise<string> {
  const id = (req as { collaborator?: { professionalId?: number } }).collaborator?.professionalId;
  if (!id) return "";
  const [p] = await db.select({ c: professionalsTable.category }).from(professionalsTable).where(eq(professionalsTable.id, id)).limit(1);
  return p?.c ?? "";
}

async function contarUsadas(empresaId: number): Promise<Record<string, number>> {
  const r = await db.execute(sql`SELECT p.category AS categoria, COUNT(DISTINCT p.id)::int AS n
    FROM professionals p
    WHERE p.active = true AND p.is_platform_owner IS NOT TRUE
      AND (p.empresa_id = ${empresaId} OR EXISTS (SELECT 1 FROM professional_empresas pe WHERE pe.professional_id = p.id AND pe.empresa_id = ${empresaId}))
    GROUP BY p.category`);
  const out: Record<string, number> = {};
  for (const row of r.rows as Array<{ categoria: string; n: number }>) out[row.categoria] = row.n;
  return out;
}

type AcessoEmpresa = { ok: true; empresaId: number; ceo: boolean } | { ok: false; status: number; error: string };
async function acessoEmpresa(req: Request): Promise<AcessoEmpresa> {
  const empresaId = idEmpresaRota(req);
  if (!empresaId) return { ok: false, status: 400, error: "Empresa inválida." };
  const ceo = await isCeo(req);
  if (!ceo && sessionEmpresaId(req) !== empresaId) return { ok: false, status: 403, error: "Você só acessa a governança da sua própria empresa." };
  const [emp] = await db.select({ id: empresasTable.id }).from(empresasTable).where(eq(empresasTable.id, empresaId)).limit(1);
  if (!emp) return { ok: false, status: 404, error: "Empresa não encontrada." };
  return { ok: true, empresaId, ceo };
}

async function payloadEmpresa(empresaId: number, ceo: boolean, categoria: string) {
  const teto = normalizeMatriz(await getJsonSetting<Matriz>(CHAVE_TETO));
  const reducoes = normalizeReducoes(await getJsonSetting<unknown>(chaveReducoes(empresaId)));
  const vagas = normalizeVagas(await getJsonSetting<unknown>(chaveVagas(empresaId)));
  const precos = normalizePrecos(await getJsonSetting<unknown>(CHAVE_PRECOS));
  const usadas = await contarUsadas(empresaId);
  const efetiva = matrizEfetiva(teto, reducoes);
  const resumo = resumoVagas(vagas, precos, usadas);
  const podeReduzir = ceo || podeUsar(efetiva, "gerenciar_liberacoes_clinicas", categoria);
  // Visão da empresa: só os cargos contratados (vagas > 0). O CEO vê todos.
  const papeisVisiveis = ceo ? PAPEIS.map((p) => p.id) : PAPEIS.filter((p) => (vagas[p.id] ?? 0) > 0).map((p) => p.id);
  return { empresaId, visao: ceo ? "ceo" : "empresa", teto, reducoes, efetiva, vagas, precos, usadas, resumo, papeisVisiveis, podeEditarTeto: ceo, podeReduzir };
}

router.get("/settings/governanca/empresa/:id", requireCollaborator, async (req, res): Promise<void> => {
  const a = await acessoEmpresa(req);
  if (!a.ok) { res.status(a.status).json({ error: a.error }); return; }
  res.json(await payloadEmpresa(a.empresaId, a.ceo, await categoriaDoAtor(req)));
});

router.put("/settings/governanca/empresa/:id/reducoes", requireCollaborator, async (req, res): Promise<void> => {
  const a = await acessoEmpresa(req);
  if (!a.ok) { res.status(a.status).json({ error: a.error }); return; }
  const categoria = await categoriaDoAtor(req);
  const atual = await payloadEmpresa(a.empresaId, a.ceo, categoria);
  if (!atual.podeReduzir) { res.status(403).json({ error: "Seu cargo não pode reduzir telas desta empresa." }); return; }
  const corpo = req.body?.reducoes;
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) { res.status(400).json({ error: "reducoes é obrigatório." }); return; }
  const nova = normalizeReducoes(corpo);
  // A empresa só enxerga cargos contratados: reduções fora deles não são aceitas (o CEO pode tudo).
  if (!a.ceo) {
    for (const f of Object.keys(nova)) for (const p of Object.keys(nova[f])) {
      if (!(atual.papeisVisiveis as string[]).includes(p)) { res.status(403).json({ error: "Este cargo não está contratado pela empresa." }); return; }
    }
  }
  await setJsonSetting(chaveReducoes(a.empresaId), nova);
  res.json(await payloadEmpresa(a.empresaId, a.ceo, categoria));
});

router.put("/settings/governanca/empresa/:id/vagas", requireCollaborator, async (req, res): Promise<void> => {
  const a = await acessoEmpresa(req);
  if (!a.ok) { res.status(a.status).json({ error: a.error }); return; }
  if (!a.ceo) { res.status(403).json({ error: "Só o CEO altera as vagas." }); return; }
  const bruto = req.body?.vagas;
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) { res.status(400).json({ error: "vagas é obrigatório." }); return; }
  const limpo = normalizeVagas(bruto);
  if (Object.keys(limpo).length !== Object.keys(bruto).filter((k) => PAPEIS.some((p) => p.id === k)).length) {
    res.status(400).json({ error: "Cada vaga deve ser um número inteiro de 0 a 1000." }); return;
  }
  await setJsonSetting(chaveVagas(a.empresaId), { ...normalizeVagas(await getJsonSetting<unknown>(chaveVagas(a.empresaId))), ...limpo });
  res.json(await payloadEmpresa(a.empresaId, true, ""));
});

router.put("/settings/governanca/precos", requireCollaborator, async (req, res): Promise<void> => {
  if (!(await isCeo(req))) { res.status(403).json({ error: "Só o CEO altera os preços." }); return; }
  const bruto = req.body?.precos;
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) { res.status(400).json({ error: "precos é obrigatório." }); return; }
  const limpo = normalizePrecos(bruto);
  if (Object.keys(limpo).length !== Object.keys(bruto).filter((k) => PAPEIS.some((p) => p.id === k)).length) {
    res.status(400).json({ error: "Cada preço deve ser um valor inteiro em centavos, de 0 a 100.000.000." }); return;
  }
  const novo = { ...normalizePrecos(await getJsonSetting<unknown>(CHAVE_PRECOS)), ...limpo };
  await setJsonSetting(CHAVE_PRECOS, novo);
  res.json({ precos: novo });
});

// ─── Toggle Boas-vindas WPP (Kaizen B) ────────────────────────────────────────
router.get("/settings/boas_vindas_wpp", requireCollaborator, async (_req, res): Promise<void> => {
  const valor = await getSetting("boas_vindas_wpp_ativo");
  res.json({ chave: "boas_vindas_wpp_ativo", valor: valor ?? "true" });
});

router.put("/settings/boas_vindas_wpp", requireCollaborator, async (req, res): Promise<void> => {
  const { valor } = req.body ?? {};
  if (typeof valor !== "string") { res.status(400).json({ error: "valor é string obrigatório" }); return; }
  await setSetting("boas_vindas_wpp_ativo", valor);
  res.json({ ok: true, valor });
});

export default router;
