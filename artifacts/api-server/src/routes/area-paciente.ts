import { Router, type IRouter, Request, Response } from "express";
import { eq, and, gte, lte, asc, desc, sql } from "drizzle-orm";
import {
  db,
  pool,
  clientsTable,
  protocolsTable,
  protocolItemsTable,
  substancesTable,
  sessionsTable,
  substanceApplicationsTable,
  paymentsTable,
  rasTable,
  examRequestPdfsTable,
  professionalsTable,
  validationCodesTable,
  agendaResourcesTable,
} from "@workspace/db";
import { verifyPortalToken, createPortalToken } from "../lib/portal-token";
import { dosePrescritaParaDocumento, nomeSubstanciaNoProtocolo } from "../lib/protocol-dose-presentation";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE, LOGIN_MAX_FAILED_ATTEMPTS, LOGIN_LOCK_MINUTES } from "@workspace/password-policy";
import { verifyPassword, hashPassword } from "../lib/patient-auth.js";
import { revogarSessoesDoCliente } from "../lib/area-paciente-sessao.js";
import { contaExcluida } from "../lib/area-paciente-conta.js";
import { computeResourceSlots, bookSession, rescheduleSession } from "../lib/agenda-booking";
import { refreshAfterReschedule } from "../lib/session-google-sync";
import { enviarMensagemPaxter } from "../lib/messaging/index.js";
import { codigoTelegramSemantico } from "../lib/telegram-codigo";
import { BOT_USERNAME, BOT_LINK, emitirLinkMagico } from "../lib/telegram-magic-link";
import { contarCadastrosComCodigo } from "../lib/telegram-contato";
import { z } from "zod/v4";
import { lerEstadoPreCadastro, pendentesDe, CAMPOS_PRE_CADASTRO } from "../lib/pre-cadastro";

// ===========================================================================
// AREA DO PACIENTE (token-bound, sem auth de admin)
// Todos os endpoints derivam o clientId do TOKEN do paciente (HMAC, 30min).
// NUNCA aceitam clientId vindo do client (query/body) -> evita IDOR.
// Os GET /pdf NAO geram nem assinam documento aqui (ver bloco DOWNLOAD abaixo).
// ===========================================================================

import { criarTokenExame } from "../lib/exam-link";
import { registrarAcesso } from "../lib/acesso-registro";
const router: IRouter = Router();

// Le o token SOMENTE de Authorization: Bearer <token> (Apple App Store 3.7/4.6:
// credencial nunca viaja na URL). Retorna o clientId ou null.
function getClientId(req: Request): number | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith("Bearer ")) return null;
  return verifyPortalToken(auth.slice(7));
}

function unauthorized(res: Response) {
  res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." });
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── Pré-cadastro obrigatório ────────────────────────────────────────────────
// Convidado com cadastro incompleto não abre nenhuma rota da área (428), exceto
// as de entrada e a do próprio pré-cadastro. Token inválido segue para a rota,
// que responde 401 como sempre.
const ROTAS_LIVRES_PRE_CADASTRO = ["/area-paciente/login", "/area-paciente/trocar-senha", "/area-paciente/definir-senha", "/area-paciente/pre-cadastro"];
router.use("/area-paciente", async (req: Request, res: Response, next) => {
  const caminho = `/area-paciente${req.path === "/" ? "" : req.path}`;
  if (ROTAS_LIVRES_PRE_CADASTRO.includes(caminho)) { next(); return; }
  const clientId = getClientId(req);
  if (clientId === null) { next(); return; }
  try {
    const est = await lerEstadoPreCadastro(clientId);
    if (est && !est.completo) {
      res.status(428).json({ error: "Complete seu cadastro para continuar.", codigo: "PRE_CADASTRO_PENDENTE", pendentes: est.pendentes });
      return;
    }
    next();
  } catch (err) {
    console.error("[Area] Falha ao conferir pré-cadastro:", err instanceof Error ? err.message : err);
    res.status(503).json({ error: "Não foi possível conferir seu cadastro. Tente novamente." });
  }
});

router.get("/area-paciente/pre-cadastro", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }
  const est = await lerEstadoPreCadastro(clientId);
  if (!est) { res.status(404).json({ error: "Cadastro não encontrado." }); return; }
  res.json({ ...est, campos: CAMPOS_PRE_CADASTRO });
});

const preCadastroBody = z.object({
  birthDate: z.string().trim(),
  phone: z.string().trim(),
  email: z.string().trim(),
  sexoBiologico: z.string().trim(),
  address: z.string().trim(),
});

router.post("/area-paciente/pre-cadastro", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }
  const parsed = preCadastroBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Dados inválidos." }); return; }
  const v = { ...parsed.data, sexoBiologico: parsed.data.sexoBiologico.toUpperCase() };
  const pendentes = pendentesDe(v);
  if (pendentes.length > 0) { res.status(400).json({ error: "Preencha todos os campos obrigatórios.", pendentes }); return; }
  const est = await lerEstadoPreCadastro(clientId);
  if (!est) { res.status(404).json({ error: "Cadastro não encontrado." }); return; }
  if (!est.exigido) { res.status(409).json({ error: "Este cadastro não exige pré-cadastro." }); return; }
  await db.execute(sql`
    UPDATE clients SET birth_date = ${v.birthDate}, phone = ${v.phone}, email = ${v.email},
      sexo_biologico = ${v.sexoBiologico}, address = ${v.address},
      pre_cadastro_completo_em = NOW(), updated_at = NOW()
    WHERE id = ${clientId}`);
  res.json({ ok: true });
});

// Erro GENERICO de acesso (linha vermelha 4 — anti-enumeracao: nunca revela se o
// CPF existe ou se a senha e que esta errada).
// Decisao do CEO (21/11/2026): a tela diz exatamente o que esta errado (CPF ou senha).
function badCredentials(res: Response, motivo: "cpf" | "senha" = "cpf") {
  res.status(401).json({ error: motivo === "senha" ? "Senha errada." : "CPF errado." });
}
function semSenhaCadastrada(res: Response) {
  res.status(401).json({ error: "Este CPF ainda não tem senha. Entre com a data de nascimento." });
}

// Acha o cadastro por CPF comparando so DIGITOS (independe de mascara). Retorna
// o primeiro; colisao de CPF (2+ cadastros) e tratada na triagem, nao aqui.
// Identificador da Área do Cliente: CPF (11 dígitos) ou e-mail, conforme os métodos ativos da conta.
// E-mail repetido em mais de um cadastro nunca identifica ninguém (evita entrar na conta errada).
async function findClientByCpf(identificador: string) {
  const bruto = (identificador ?? "").trim();
  if (bruto.includes("@")) {
    const email = bruto.toLowerCase();
    const achados = await db
      .select()
      .from(clientsTable)
      .where(sql`lower(btrim(coalesce(${clientsTable.email}, ''))) = ${email} AND ${clientsTable.loginPorEmail} = true`)
      .limit(2);
    return achados.length === 1 ? achados[0] : null;
  }
  const digits = bruto.replace(/\D/g, "");
  if (digits.length !== 11) return null;
  const achadosCpf = await db
    .select()
    .from(clientsTable)
    .where(sql`regexp_replace(coalesce(${clientsTable.cpf}, ''), '[^0-9]', '', 'g') = ${digits} AND ${clientsTable.loginPorCpf} = true`)
    .limit(2);
  // CPF em mais de um cadastro nunca identifica ninguém (mesma regra do e-mail): vai para conferência humana.
  return achadosCpf.length === 1 ? achadosCpf[0] : null;
}

// --- BLOCO D: ACESSO POR CPF + SENHA ---------------------------------------
// Metodo ADICIONAL de entrada (R11/R15): nao substitui o CPF + data de nascimento.
// Senha SEMPRE com hash; erros genericos; nunca logar senha/PII (linhas vermelhas).

// Login por CPF + senha. Se a senha for provisoria (mustChangePassword), NAO emite
// o token de sessao — devolve { mustChangePassword: true } e o front OBRIGA a troca
// antes de qualquer acao (R13).
router.post("/area-paciente/login", async (req: Request, res: Response): Promise<void> => {
  try {
    const cpf = typeof req.body?.cpf === "string" ? req.body.cpf : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!cpf || !password) { badCredentials(res); return; }

    const client = await findClientByCpf(cpf);
    if (!client) { badCredentials(res); return; }
    if (await contaExcluida(pool, client.id)) { badCredentials(res); return; }
    if (!client.passwordHash) { semSenhaCadastrada(res); return; }
    if (client.lockedUntil && client.lockedUntil.getTime() > Date.now()) {
      res.status(429).json({ error: `Acesso bloqueado por tentativas erradas. Tente novamente em ${LOGIN_LOCK_MINUTES} minutos.` });
      return;
    }
    if (!verifyPassword(password, client.passwordHash)) {
      const tentativas = (client.failedLoginAttempts ?? 0) + 1;
      const bloquear = tentativas >= LOGIN_MAX_FAILED_ATTEMPTS;
      await db.update(clientsTable).set({
        failedLoginAttempts: bloquear ? 0 : tentativas,
        lockedUntil: bloquear ? new Date(Date.now() + LOGIN_LOCK_MINUTES * 60_000) : client.lockedUntil,
      }).where(eq(clientsTable.id, client.id));
      badCredentials(res, "senha");
      return;
    }
    if (client.failedLoginAttempts || client.lockedUntil) {
      await db.update(clientsTable).set({ failedLoginAttempts: 0, lockedUntil: null }).where(eq(clientsTable.id, client.id));
    }

    if (client.mustChangePassword) {
      // Senha provisoria valida: exige troca antes de liberar a Area (sem token).
      res.json({ mustChangePassword: true });
      return;
    }

    await registrarAcesso("cliente", client.id, "login_senha");
    res.json({
      id: client.id,
      name: client.name,
      cpf: client.cpf,
      token: createPortalToken(client.id),
    });
  } catch (err) {
    req.log.error({ err: String(err) }, "Erro no login por senha");
    res.status(500).json({ error: "Erro interno" });
  }
});

// Troca de senha no 1o acesso (R13): confere a senha provisoria atual, grava a nova
// (hash), zera mustChangePassword e o token de definicao, e ja emite o token de
// sessao para o paciente entrar direto.
router.post("/area-paciente/trocar-senha", async (req: Request, res: Response): Promise<void> => {
  try {
    const cpf = typeof req.body?.cpf === "string" ? req.body.cpf : "";
    const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (!cpf || !currentPassword) { badCredentials(res); return; }

    const client = await findClientByCpf(cpf);
    if (!client) { badCredentials(res); return; }
    if (!client.passwordHash) { semSenhaCadastrada(res); return; }
    if (!verifyPassword(currentPassword, client.passwordHash)) { badCredentials(res, "senha"); return; }

    if (!isAppPasswordValid(newPassword)) {
      res.status(400).json({ error: PASSWORD_POLICY_MESSAGE });
      return;
    }
    if (verifyPassword(newPassword, client.passwordHash)) {
      res.status(400).json({ error: "A nova senha precisa ser diferente da atual." });
      return;
    }

    await db
      .update(clientsTable)
      .set({
        passwordHash: hashPassword(newPassword),
        mustChangePassword: false,
        passwordSetToken: null,
        passwordSetTokenExpiresAt: null,
      })
      .where(eq(clientsTable.id, client.id));
    // Senha nova invalida os celulares que já estavam com sessão persistente.
    await revogarSessoesDoCliente(pool, client.id).catch((err) => req.log.error({ err: String(err) }, "Sessões persistentes não revogadas"));

    await registrarAcesso("cliente", client.id, "troca_senha");
    res.json({
      id: client.id,
      name: client.name,
      cpf: client.cpf,
      token: createPortalToken(client.id),
    });
  } catch (err) {
    req.log.error({ err: String(err) }, "Erro ao trocar senha");
    res.status(500).json({ error: "Erro interno" });
  }
});

// Definir/recuperar acesso pelo token do e-mail (R14 / caso extremo 6): valida o
// passwordSetToken (com validade), grava a nova senha e emite o token de sessao.
router.post("/area-paciente/definir-senha", async (req: Request, res: Response): Promise<void> => {
  try {
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";
    if (!token) { res.status(400).json({ error: "Link inválido ou expirado." }); return; }
    if (!isAppPasswordValid(newPassword)) {
      res.status(400).json({ error: PASSWORD_POLICY_MESSAGE });
      return;
    }

    const [client] = await db
      .select()
      .from(clientsTable)
      .where(eq(clientsTable.passwordSetToken, token))
      .limit(1);
    if (
      !client ||
      !client.passwordSetTokenExpiresAt ||
      client.passwordSetTokenExpiresAt.getTime() < Date.now()
    ) {
      res.status(400).json({ error: "Link inválido ou expirado." });
      return;
    }

    await db
      .update(clientsTable)
      .set({
        passwordHash: hashPassword(newPassword),
        mustChangePassword: false,
        passwordSetToken: null,
        passwordSetTokenExpiresAt: null,
      })
      .where(eq(clientsTable.id, client.id));
    // Senha nova invalida os celulares que já estavam com sessão persistente.
    await revogarSessoesDoCliente(pool, client.id).catch((err) => req.log.error({ err: String(err) }, "Sessões persistentes não revogadas"));

    await registrarAcesso("cliente", client.id, "definir_senha");
    res.json({
      id: client.id,
      name: client.name,
      cpf: client.cpf,
      token: createPortalToken(client.id),
    });
  } catch (err) {
    req.log.error({ err: String(err) }, "Erro ao definir senha");
    res.status(500).json({ error: "Erro interno" });
  }
});

// --- RESUMO -----------------------------------------------------------------
router.get("/area-paciente/resumo", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  try {
    const [client] = await db.select().from(clientsTable).where(eq(clientsTable.id, clientId));
    if (!client) { res.status(404).json({ error: "Cliente não encontrado" }); return; }

    const protocols = await db.select().from(protocolsTable).where(eq(protocolsTable.clientId, clientId));
    const activeProtocols = protocols.filter((p) => p.status !== "cancelled" && p.status !== "completed");

    const upcoming = await db
      .select()
      .from(sessionsTable)
      .where(and(eq(sessionsTable.clientId, clientId), eq(sessionsTable.agendaArchived, false), gte(sessionsTable.scheduledDate, todayISO())))
      .orderBy(asc(sessionsTable.scheduledDate), asc(sessionsTable.scheduledTime));

    const nextSession = upcoming.find((s) => s.status === "scheduled" || s.status === "confirmed") ?? upcoming[0] ?? null;

    const totalSessions = protocols.reduce((acc, p) => acc + (p.totalSessions || 0), 0);
    const completedSessions = protocols.reduce((acc, p) => acc + (p.completedSessions || 0), 0);

    res.json({
      client: { id: client.id, name: client.name, cpf: client.cpf, email: client.email, phone: client.phone },
      protocolsCount: protocols.length,
      activeProtocolsCount: activeProtocols.length,
      totalSessions,
      completedSessions,
      nextSession: nextSession
        ? {
            id: nextSession.id,
            scheduledDate: nextSession.scheduledDate,
            scheduledTime: nextSession.scheduledTime,
            unit: nextSession.unit,
            status: nextSession.status,
          }
        : null,
    });
  } catch (err: any) {
    console.error("[AreaPaciente] resumo:", err.message);
    res.status(500).json({ error: "Erro ao carregar resumo" });
  }
});

// --- MINHA CATEGORIA --------------------------------------------------------
// Projecao minima para a aba Minha Categoria: SO o nivel comercial (clients.plano) do proprio cliente do token.
// Separado do resumo clinico de proposito e SEM relacao com o Grupo VIP (que nao le nivel algum).
// So devolve um dos quatro niveis existentes; qualquer outro valor (nulo, "legado:*", desconhecido)
// vira null e a tela diz que a categoria nao esta disponivel.
const NIVEIS_CATEGORIA = ["prata", "ouro", "platinum", "diamond"] as const;
router.get("/area-paciente/minha-categoria", async (req: Request, res: Response): Promise<void> => {
  // Somente cabecalho Authorization (nunca ?token=, que vaza em log e historico).
  const auth = req.headers.authorization;
  const clientId = auth && auth.startsWith("Bearer ") ? verifyPortalToken(auth.slice(7)) : null;
  if (clientId === null) { unauthorized(res); return; }
  try {
    const [row] = await db.select({ plano: clientsTable.plano }).from(clientsTable).where(eq(clientsTable.id, clientId)).limit(1);
    if (!row) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
    const nivel = (NIVEIS_CATEGORIA as readonly string[]).includes(row.plano) ? row.plano : null;
    res.set("Cache-Control", "private, no-store");
    res.json({ nivel });
  } catch (err) {
    req.log.error({ err: String(err) }, "Falha ao carregar a categoria do cliente");
    res.status(500).json({ error: "Não foi possível carregar sua categoria agora." });
  }
});

// --- COMUNICACAO (Telegram) -------------------------------------------------
// Mostra ao proprio cliente (token do portal) como ativar o Telegram. O caminho principal
// e o LINK INDIVIDUAL (POST abaixo): nao exige saber codigo nenhum. O codigo de validacao
// do cadastro e o caminho alternativo e SO e mostrado se for unico entre cadastros ativos
// (um codigo repetido nunca vincula; nesse caso so o link serve). clientId vem do token.
router.get("/area-paciente/comunicacao", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }
  try {
    const [c] = await db.select({
      name: clientsTable.name, cpf: clientsTable.cpf,
      telegramChatId: clientsTable.telegramChatId, validationPassword: clientsTable.validationPassword,
    }).from(clientsTable).where(eq(clientsTable.id, clientId)).limit(1);
    if (!c) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
    const vinculado = Boolean(c.telegramChatId);
    let senha: string | null = null;
    if (!vinculado) {
      const existente = c.validationPassword ?? null;
      const candidata = existente ?? (c.cpf && c.cpf.replace(/\D/g, "").length === 11 ? codigoTelegramSemantico(c.name, c.cpf) : null);
      if (candidata && (await contarCadastrosComCodigo(candidata, clientId)) === 0) {
        senha = candidata;
        if (!existente) {
          await db.update(clientsTable)
            .set({ validationPassword: candidata, validationPasswordSentAt: new Date() })
            .where(and(eq(clientsTable.id, clientId), sql`${clientsTable.validationPassword} IS NULL`));
        }
      }
    }
    // Identificador publico da clinica do proprio cliente: so serve para o manual abrir com a
    // marca certa (?tenant=). Falha aqui nunca derruba a tela (manual cai no texto neutro).
    let clinicaSlug: string | null = null;
    try {
      const r = await db.execute(sql`SELECT e.slug FROM clients c JOIN empresas e ON e.id = c.empresa_id WHERE c.id = ${clientId} LIMIT 1`);
      const slug = (r.rows[0] as { slug: string | null } | undefined)?.slug;
      clinicaSlug = slug ?? null;
    } catch { clinicaSlug = null; }
    res.json({ vinculado, senha, botUsername: BOT_USERNAME, botLink: BOT_LINK, clinicaSlug });
  } catch (err) {
    req.log.error({ err: String(err) }, "Erro ao carregar comunicacao");
    res.status(500).json({ error: "Erro ao carregar dados" });
  }
});

// Gera o link individual do PROPRIO cliente (uso unico, 7 dias). Nao envia nada.
router.post("/area-paciente/comunicacao/link", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }
  try {
    const [c] = await db.select({ telegramChatId: clientsTable.telegramChatId, status: clientsTable.status })
      .from(clientsTable).where(eq(clientsTable.id, clientId)).limit(1);
    if (!c || c.status !== "active") { res.status(404).json({ error: "Cliente não encontrado" }); return; }
    if (c.telegramChatId) { res.status(409).json({ error: "Seu Telegram já está ativo." }); return; }
    const link = await emitirLinkMagico(clientId);
    if (!link) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
    res.json({ url: link.url, expiraEm: link.expiraEm.toISOString() });
  } catch (err) {
    req.log.error({ err: String(err) }, "Erro ao gerar link individual");
    res.status(500).json({ error: "Erro ao gerar o link" });
  }
});

// --- PROTOCOLOS -------------------------------------------------------------
router.get("/area-paciente/protocolos", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  try {
    const protocols = await db
      .select()
      .from(protocolsTable)
      .where(eq(protocolsTable.clientId, clientId))
      .orderBy(desc(protocolsTable.startDate));

    const allSubstances = await db.select().from(substancesTable);
    const subMap = new Map(allSubstances.map((s) => [s.id, s]));

    const result = [];
    for (const p of protocols) {
      const items = await db.select().from(protocolItemsTable).where(eq(protocolItemsTable.protocolId, p.id));
      result.push({
        id: p.id,
        title: p.title,
        status: p.status,
        startDate: p.startDate,
        endDate: p.endDate,
        unit: p.unit,
        serviceType: p.serviceType,
        totalSessions: p.totalSessions,
        completedSessions: p.completedSessions,
        totalValue: p.totalValue,
        items: items.map((it) => {
          const sub = subMap.get(it.substanceId);
          return {
            id: it.id,
            substanceName: nomeSubstanciaNoProtocolo(sub?.name ?? `Substância ${it.substanceId}`),
            color: sub?.color ?? "yellow",
            procedureType: sub?.procedureType ?? "iv",
            dose: dosePrescritaParaDocumento(it.dose),
            totalSessions: it.totalSessions,
            completedSessions: it.completedSessions,
            intervalDays: it.intervalDays,
            startDate: it.startDate,
            frequency: it.frequency,
            mainFunction: sub?.mainFunction ?? null,
          };
        }),
      });
    }

    res.json(result);
  } catch (err: any) {
    console.error("[AreaPaciente] protocolos:", err.message);
    res.status(500).json({ error: "Erro ao carregar protocolos" });
  }
});

// --- SESSOES / AGENDA -------------------------------------------------------
router.get("/area-paciente/sessoes", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  try {
    const sessions = await db
      .select()
      .from(sessionsTable)
      .where(and(eq(sessionsTable.clientId, clientId), eq(sessionsTable.agendaArchived, false)))
      .orderBy(asc(sessionsTable.scheduledDate), asc(sessionsTable.scheduledTime));

    const allSubstances = await db.select().from(substancesTable);
    const subMap = new Map(allSubstances.map((s) => [s.id, s]));

    const protos = await db
      .select({ id: protocolsTable.id, title: protocolsTable.title })
      .from(protocolsTable)
      .where(eq(protocolsTable.clientId, clientId));
    const protoMap = new Map(protos.map((p) => [p.id, p.title]));

    const result = [];
    for (const s of sessions) {
      const apps = await db
        .select()
        .from(substanceApplicationsTable)
        .where(eq(substanceApplicationsTable.sessionId, s.id));
      result.push({
        id: s.id,
        scheduledDate: s.scheduledDate,
        scheduledTime: s.scheduledTime,
        status: s.status,
        unit: s.unit,
        serviceType: s.serviceType,
        weekNumber: s.weekNumber,
        protocolTitle: s.protocolId == null ? null : protoMap.get(s.protocolId) ?? null,
        substances: apps.map((a) => {
          const sub = subMap.get(a.substanceId);
          return {
            substanceName: nomeSubstanciaNoProtocolo(sub?.name ?? `Substância ${a.substanceId}`),
            color: sub?.color ?? "yellow",
            dose: dosePrescritaParaDocumento(a.dose),
            sessionNumber: a.sessionNumber,
            totalSessions: a.totalSessions,
            status: a.status,
            availability: a.availability,
          };
        }),
      });
    }

    res.json(result);
  } catch (err: any) {
    console.error("[AreaPaciente] sessoes:", err.message);
    res.status(500).json({ error: "Erro ao carregar agenda" });
  }
});

// --- FINANCEIRO -------------------------------------------------------------
router.get("/area-paciente/financeiro", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  try {
    const payments = await db
      .select()
      .from(paymentsTable)
      .where(eq(paymentsTable.clientId, clientId))
      .orderBy(desc(paymentsTable.createdAt));

    const totalPago = payments.filter((p) => p.status === "paid").reduce((a, p) => a + p.amount, 0);
    const totalPendente = payments.filter((p) => p.status !== "paid").reduce((a, p) => a + p.amount, 0);

    res.json({
      totalPago,
      totalPendente,
      payments: payments.map((p) => ({
        id: p.id,
        amount: p.amount,
        method: p.method,
        status: p.status,
        dueDate: p.dueDate,
        paidAt: p.paidAt,
        description: p.description,
        installments: p.installments,
        cardLabel: p.cardLabel,
      })),
    });
  } catch (err: any) {
    console.error("[AreaPaciente] financeiro:", err.message);
    res.status(500).json({ error: "Erro ao carregar financeiro" });
  }
});

// --- EXAMES (solicitacoes) --------------------------------------------------
router.get("/area-paciente/exames", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  try {
    const exams = await db
      .select({
        id: examRequestPdfsTable.id,
        token: examRequestPdfsTable.token,
        tipo: examRequestPdfsTable.tipo,
        fileName: examRequestPdfsTable.fileName,
        examCount: examRequestPdfsTable.examCount,
        observacao: examRequestPdfsTable.observacao,
        createdAt: examRequestPdfsTable.createdAt,
      })
      .from(examRequestPdfsTable)
      .where(eq(examRequestPdfsTable.clientId, clientId))
      .orderBy(desc(examRequestPdfsTable.createdAt));

    // Uso dentro do aplicativo autenticado: o acesso é um link novo de curta duração (1 dia), não o código legado;
    // assim a transição dos links antigos nunca quebra o botão do próprio cliente.
    res.json(exams.map((e) => ({ ...e, token: criarTokenExame({ pdfId: e.id, clientId, ttlDias: 1 }) })));
  } catch (err: any) {
    console.error("[AreaPaciente] exames:", err.message);
    res.status(500).json({ error: "Erro ao carregar exames" });
  }
});

// --- DOCUMENTOS (lista RAS + protocolos para download) ----------------------
router.get("/area-paciente/conversa/documentos/:tipo/:id", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const { garantirChat, resolverContexto, validarVinculoDocumental, registrarAcessoOriginalCam, VinculoBloqueado, ChatInvalido } = await import("../lib/paxcare-chat");
  try {
    await garantirChat();
    const empresa = req.query.empresaId == null ? undefined : Number(req.query.empresaId);
    const contexto = await resolverContexto(clientId, empresa);
    if (!contexto.clienteLocalId || !contexto.locationId) { res.status(404).json({ error: "Original indisponível nesta clínica." }); return; }
    await validarVinculoDocumental(contexto);
    const { lerOriginalCatalogado } = await import("../lib/cam-documento-original");
    const original = await lerOriginalCatalogado({ clienteId: contexto.clienteLocalId, empresaId: contexto.empresaId, locationId: contexto.locationId },
      { tipo: String(req.params.tipo), id: Number(req.params.id) });
    if (!original) { res.status(404).json({ error: "Original indisponível nesta clínica." }); return; }
    const referencia = { tipo: String(req.params.tipo), id: Number(req.params.id) };
    const acessoId = await registrarAcessoOriginalCam(contexto, referencia, "original_autorizado");
    res.setHeader("X-Cam-Acesso", acessoId);
    res.once("finish", () => {
      if (res.statusCode === 200) void registrarAcessoOriginalCam(contexto, referencia, "original_resposta_concluida")
        .catch(() => console.warn("[CAM] Falha ao registrar conclusão da resposta documental; não presumir leitura do cliente."));
    });
    if (original.tipo === "link_oficial") { res.json({ tipo: "link_oficial", url: original.url }); return; }
    res.attachment(original.nome).type(original.contentType).send(original.bytes);
  } catch (err) {
    if (err instanceof VinculoBloqueado) { res.status(403).json({ error: "Documento bloqueado: falta vínculo ativo e inequívoco com esta clínica." }); return; }
    if (err instanceof ChatInvalido) { res.status(400).json({ error: "Contexto da clínica inválido." }); return; }
    res.status(500).json({ error: "Não foi possível acessar o documento original." });
  }
});

router.get("/area-paciente/documentos", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  try {
    const { garantirChat, resolverContexto, validarVinculoDocumental } = await import("../lib/paxcare-chat");
    await garantirChat();
    const contexto = await resolverContexto(clientId, req.query.empresaId == null ? undefined : Number(req.query.empresaId));
    await validarVinculoDocumental(contexto);
    if (!contexto.clienteLocalId) { res.json({ ras: [], protocols: [] }); return; }
    const rasList = await db
      .select({
        id: rasTable.id,
        serviceDate: rasTable.serviceDate,
        unit: rasTable.unit,
        serviceType: rasTable.serviceType,
        professionalName: rasTable.professionalName,
      })
      .from(rasTable)
      .where(and(eq(rasTable.clientId, contexto.clienteLocalId), eq(rasTable.empresaId, contexto.empresaId)))
      .orderBy(desc(rasTable.serviceDate));

    const protocols = await db
      .select({
        id: protocolsTable.id,
        title: protocolsTable.title,
        startDate: protocolsTable.startDate,
        status: protocolsTable.status,
      })
      .from(protocolsTable)
      .where(and(eq(protocolsTable.clientId, contexto.clienteLocalId), eq(protocolsTable.empresaId, contexto.empresaId)))
      .orderBy(desc(protocolsTable.startDate));

    res.json({ ras: rasList, protocols });
  } catch (err: any) {
    const { VinculoBloqueado, ChatInvalido } = await import("../lib/paxcare-chat");
    if (err instanceof VinculoBloqueado) { res.status(403).json({error:"Documentos bloqueados: falta vínculo ativo e inequívoco com esta clínica."});return; }
    if (err instanceof ChatInvalido) { res.status(400).json({error:"Clínica inválida."});return; }
    console.error("[AreaPaciente] documentos:", err.message);
    res.status(500).json({ error: "Erro ao carregar documentos" });
  }
});

// --- DOWNLOAD RAS / PROTOCOLO — BLOQUEADO NA AREA DO CLIENTE -------------------
// Estas rotas geravam o PDF na hora e o assinavam com o certificado GLOBAL da
// plataforma, sem nenhum medico logado: assinatura de quem nao emitiu o documento.
// Regra vigente: assina somente o medico, logado, com o PROPRIO certificado. Como o
// sistema ainda nao guarda o PDF ja emitido, o cliente recebe a orientacao abaixo
// ate a entrega do documento emitido (nunca um PDF assinado por terceiro).
const DOCUMENTO_INDISPONIVEL =
  "Este documento é emitido e assinado pelo seu médico. Peça a segunda via à clínica.";

router.get("/area-paciente/ras/:id/pdf", (req: Request, res: Response): void => {
  if (getClientId(req) === null) { unauthorized(res); return; }
  res.status(409).json({ error: DOCUMENTO_INDISPONIVEL });
});

router.get("/area-paciente/protocolo/:id/pdf", (req: Request, res: Response): void => {
  if (getClientId(req) === null) { unauthorized(res); return; }
  res.status(409).json({ error: DOCUMENTO_INDISPONIVEL });
});

// --- VALIDAR CÓDIGO DE PRESENÇA -----------------------------------------
// Aceita: código do dia (validation_codes) OU senha permanente (clients.validationPassword)
// Retorna { ok, mensagem, sessaoId? }
router.post("/area-paciente/validar-codigo", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  const { codigo } = req.body as { codigo?: string };
  if (!codigo || typeof codigo !== "string" || codigo.trim().length === 0) {
    res.status(400).json({ ok: false, error: "Código obrigatório" });
    return;
  }

  const codigoLimpo = codigo.trim().toUpperCase();

  try {
    // 1) Verificar se é a senha permanente do protocolo (validationPassword do cliente)
    const [client] = await db
      .select({ id: clientsTable.id, validationPassword: clientsTable.validationPassword })
      .from(clientsTable)
      .where(eq(clientsTable.id, clientId));

    if (!client) { unauthorized(res); return; }

    if (client.validationPassword && client.validationPassword.toUpperCase() === codigoLimpo) {
      res.json({ ok: true, mensagem: "Senha permanente verificada. Obrigado!" });
      return;
    }

    // 2) Verificar nos códigos diários (tabela validation_codes)
    // Aceita código não expirado e ainda não utilizado
    const now = new Date();
    const [vcode] = await db
      .select()
      .from(validationCodesTable)
      .where(
        and(
          eq(validationCodesTable.clientId, clientId),
          eq(validationCodesTable.code, codigoLimpo),
          eq(validationCodesTable.used, false),
          gte(validationCodesTable.expiresAt, now)
        )
      )
      .limit(1);

    if (!vcode) {
      res.status(400).json({ ok: false, mensagem: "Código inválido ou expirado. Verifique o WhatsApp e tente novamente." });
      return;
    }

    // Marcar como usado
    await db
      .update(validationCodesTable)
      .set({ used: true, usedAt: now })
      .where(eq(validationCodesTable.id, vcode.id));

    res.json({
      ok: true,
      sessaoId: vcode.sessionId,
      mensagem: "Presença confirmada com sucesso. Bom atendimento!",
    });
  } catch (err: any) {
    req.log?.error({ err }, "[AreaPaciente] validar-codigo error");
    res.status(500).json({ ok: false, error: "Erro interno" });
  }
});

// --- AGENDA: recursos disponiveis para o paciente escolher (F4) -------------
router.get("/area-paciente/agenda-recursos", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  try {
    const rows = await db
      .select()
      .from(agendaResourcesTable)
      .where(eq(agendaResourcesTable.active, true))
      .orderBy(asc(agendaResourcesTable.sortOrder));
    res.json(
      rows.map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        modality: r.modality,
        color: r.color,
      })),
    );
  } catch (err: any) {
    console.error("[AreaPaciente] agenda-recursos:", err.message);
    res.status(500).json({ error: "Erro ao carregar agendas" });
  }
});

// --- AGENDA: horarios abertos de um recurso/data (F4) -----------------------
router.get("/area-paciente/agenda-slots", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  const resourceId = parseInt(String(req.query.resourceId ?? ""), 10);
  const date = String(req.query.date ?? "");
  if (isNaN(resourceId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    res.status(400).json({ error: "resourceId e date (YYYY-MM-DD) são obrigatórios" });
    return;
  }

  try {
    const computed = await computeResourceSlots(resourceId, date, null);
    if (!computed) { res.status(404).json({ error: "Agenda não encontrada" }); return; }
    // Paciente so enxerga horarios ABERTOS (nunca ocupados/bloqueados de outros).
    const slots = computed.result.slots
      .filter((s) => s.state === "aberto")
      .map((s) => ({ time: s.time }));
    res.json({ resourceId, date, reason: computed.result.reason, slots });
  } catch (err: any) {
    console.error("[AreaPaciente] agenda-slots:", err.message);
    res.status(500).json({ error: "Erro ao carregar horários" });
  }
});

// --- AGENDA: autoagendamento do paciente (F4) -------------------------------
// O protocolo NUNCA vem do corpo (anti-IDOR): derivamos o protocolo ativo do cliente do token.
const agendarSchema = z.object({
  resourceId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date inválida (YYYY-MM-DD)"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "horário inválido (HH:mm)"),
  simulate: z.boolean().optional(),
});

router.post("/area-paciente/agendar", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  const parsed = agendarSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "dados inválidos" });
    return;
  }
  const { resourceId, date, time, simulate } = parsed.data;

  try {
    const protocols = await db
      .select()
      .from(protocolsTable)
      .where(eq(protocolsTable.clientId, clientId))
      .orderBy(desc(protocolsTable.startDate));
    const active = protocols.find((p) => p.status !== "cancelled" && p.status !== "completed");
    if (!active) {
      res.status(409).json({ error: "Nenhum protocolo ativo para agendar. Fale com a recepção." });
      return;
    }

    const r = await bookSession({
      resourceId,
      clientId,
      protocolId: active.id,
      date,
      time,
      syncGoogle: true,
      simulate: simulate ?? false,
    });
    if (!r.ok) {
      res.status(r.status).json({ error: r.error });
      return;
    }
    res.status(201).json({
      session: {
        id: r.session!.id,
        scheduledDate: r.session!.scheduledDate,
        scheduledTime: r.session!.scheduledTime,
        unit: r.session!.unit,
        status: r.session!.status,
      },
      googleEventId: r.googleEventId ?? null,
      googleSyncWarning: r.googleSyncWarning,
      mensagem: "Agendamento confirmado. Até lá!",
    });
  } catch (err: any) {
    console.error("[AreaPaciente] agendar:", err.message);
    res.status(500).json({ error: "Erro ao agendar" });
  }
});

// --- AGENDA: reagendamento pela cliente (Onda 2) ---------------------------
// A cliente move UMA sessao futura sua para nova data/horario. O id da sessao vem
// do corpo, mas a posse e checada contra o clientId do TOKEN (anti-IDOR). Regras de
// negocio (antecedencia, janela, limite) recusam com mensagem clara.
const REAGENDAR_MIN_LEAD_H = 24; // antecedencia minima da sessao ATUAL
const REAGENDAR_JANELA_DIAS = 90; // nova data ate 90 dias a frente
const REAGENDAR_LIMITE = 2; // maximo de remarcacoes pela cliente

const reagendarSchema = z.object({
  sessionId: z.number().int().positive(),
  resourceId: z.number().int().positive(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date inválida (YYYY-MM-DD)"),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "horário inválido (HH:mm)"),
});

router.post("/area-paciente/reagendar", async (req: Request, res: Response): Promise<void> => {
  const clientId = getClientId(req);
  if (clientId === null) { unauthorized(res); return; }

  const parsed = reagendarSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "dados inválidos" });
    return;
  }
  const { sessionId, resourceId, date, time } = parsed.data;

  try {
    const [session] = await db.select().from(sessionsTable).where(eq(sessionsTable.id, sessionId));
    // Mensagem generica (nao revela se a sessao existe nem que e de outra cliente) -> anti-IDOR
    if (!session || session.agendaArchived || session.clientId !== clientId) {
      res.status(404).json({ error: "Sessão não encontrada." });
      return;
    }
    if (session.status !== "scheduled") {
      res.status(409).json({ error: "Só é possível remarcar atendimentos agendados." });
      return;
    }

    // R5.3 limite de remarcacoes feitas pela cliente
    if ((session.rescheduleCount ?? 0) >= REAGENDAR_LIMITE) {
      res.status(409).json({ error: `Limite de ${REAGENDAR_LIMITE} remarcações atingido. Fale com a clínica.` });
      return;
    }

    // R5.1 antecedencia minima da sessao ATUAL (nao remarcar em cima da hora)
    // Ancorar o horario da sessao no fuso da clinica (BRT = UTC-3) para nao errar a borda de 24h
    // quando o servidor roda em UTC.
    const agora = new Date();
    const inicioAtual = new Date(`${session.scheduledDate}T${(session.scheduledTime || "00:00").slice(0, 5)}:00-03:00`);
    const horasAteAtual = (inicioAtual.getTime() - agora.getTime()) / 36e5;
    if (horasAteAtual < REAGENDAR_MIN_LEAD_H) {
      res.status(409).json({ error: `A remarcação exige ao menos ${REAGENDAR_MIN_LEAD_H} horas de antecedência. Fale com a clínica.` });
      return;
    }

    // R5.2 nova data: de amanha ate a janela permitida
    const hoje = todayISO();
    if (date <= hoje) {
      res.status(409).json({ error: "Escolha uma data futura (a partir de amanhã)." });
      return;
    }
    const limite = new Date(agora);
    limite.setDate(limite.getDate() + REAGENDAR_JANELA_DIAS);
    if (date > limite.toISOString().slice(0, 10)) {
      res.status(409).json({ error: `Escolha uma data dentro dos próximos ${REAGENDAR_JANELA_DIAS} dias.` });
      return;
    }

    // R5.2 nova data nao pode cair depois do fim do protocolo (quando o protocolo tem fim definido)
    // Consulta avulsa (sem protocolo) não tem fim de protocolo para respeitar.
    const [proto] = session.protocolId == null ? [] : await db
      .select({ endDate: protocolsTable.endDate })
      .from(protocolsTable)
      .where(eq(protocolsTable.id, session.protocolId));
    if (proto?.endDate && /^\d{4}-\d{2}-\d{2}/.test(proto.endDate) && date > proto.endDate.slice(0, 10)) {
      res.status(409).json({ error: "A nova data não pode ser depois do fim do protocolo. Fale com a clínica." });
      return;
    }

    const r = await rescheduleSession({ sessionId, clientId, resourceId, date, time, syncGoogle: true });
    if (!r.ok) { res.status(r.status).json({ error: r.error }); return; }
    // Visita de protocolo ja no Google: o MESMO evento acompanha o novo horario (aviso, nunca bloqueio).
    if (r.googleRefreshNeeded && r.session?.empresaId != null) {
      r.googleSyncWarning = await refreshAfterReschedule(r.session.id, r.session.empresaId);
    }

    // R7.2 e-mail de confirmacao (best-effort; nunca trava a remarcacao)
    try {
      const [client] = await db.select().from(clientsTable).where(eq(clientsTable.id, clientId));
      if (client?.email) {
        const dataBr = date.split("-").reverse().join("/");
        const local = r.session?.unit ? ` (${r.session.unit})` : "";
        await enviarMensagemPaxter(
          {
            eyebrow: `Olá, ${client.name}`,
            titulo: "Remarcação confirmada",
            paragrafos: [
              `Seu atendimento foi remarcado para ${dataBr} às ${time}${local}.`,
              "Se não foi você quem solicitou, entre em contato com a clínica.",
            ],
            assunto: `Instituto Padua | Remarcacao confirmada | ${dataBr} ${time}`,
          },
          { email: client.email, nome: client.name },
          ["EMAIL"],
        );
      }
    } catch (e: any) {
      req.log?.warn({ err: e }, "[AreaPaciente] reagendar: e-mail de confirmacao falhou");
    }

    // R7.3 log da clinica (notificacao simples; cartao/Trello fica para onda futura)
    req.log?.info({ sessionId, clientId, date, time, by: "cliente" }, "[AreaPaciente] sessao remarcada pela cliente");

    res.json({
      session: {
        id: r.session!.id,
        scheduledDate: r.session!.scheduledDate,
        scheduledTime: r.session!.scheduledTime,
        unit: r.session!.unit,
        status: r.session!.status,
      },
      googleSyncWarning: r.googleSyncWarning,
      mensagem: "Remarcação confirmada.",
    });
  } catch (err: any) {
    console.error("[AreaPaciente] reagendar:", err.message);
    res.status(500).json({ error: "Erro ao remarcar" });
  }
});

export default router;

