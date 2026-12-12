import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { senhaProvisoriaCliente } from "@workspace/password-policy";
import { hashPassword } from "../lib/patient-auth";
import { codigoTelegramSemantico } from "../lib/telegram-codigo";
import { contarCadastrosComCodigo } from "../lib/telegram-contato";
import { carregarHorarioPadraoDaAgenda } from "../lib/agenda-horario-padrao";
import { eq, ilike, or, inArray, and, isNull, isNotNull } from "drizzle-orm";
import { resolveEmpresaId } from "../middleware/tenantContext";
import { db, clientsTable, clientPreferredAgendasTable, empresasTable, clientClinicAgendaDefaultsTable, agendaResourcesTable, locationsTable } from "@workspace/db";
import { sendWhatsapp, isWhatsappConfigured } from "../lib/whatsapp";
import { sendTelegramOnboardingEmail } from "../lib/email-service";
import { emitirLinkMagico, BOT_USERNAME, BOT_LINK } from "../lib/telegram-magic-link";
import { requireCollaborator } from "./collaborator";
import { REDES, RedesInvalidas, lerRedesDaTabela, normalizarRedes, salvarRedesNaTabela } from "../lib/redes-sociais";
import { getPreferredAgendas, setPreferredAgendas, validateClientLocation, validateDefaultAgenda, InvalidPreferredAgendas } from "../lib/client-preferred-agendas";
import { getVisitOptions, getVisitPreferences, setVisitPreferences, VisitPreferenceError } from "../lib/client-visit-preferences";
import { ClientProtocolAgendaError, loadClientProtocolAgendas } from "../lib/protocol-client-agendas";
import type { ClientVisitPreferences } from "@workspace/db";
import { logIntegracao } from "./agentes-integracoes";
import { sql } from "drizzle-orm";
import { cnpjValido } from "../lib/cnpj";
import { listarVinculos, acrescentarVinculo, revogarVinculo, ErroVinculoClinica } from "../lib/cliente-clinicas-vinculadas";
import {
  ListClientsQueryParams,
  CreateClientBody,
  GetClientParams,
  UpdateClientParams,
  UpdateClientBody,
} from "@workspace/api-zod";

const router: IRouter = Router();

// Boot migrations — colunas extras de Telegram e ativação.
// telegram_vinculado_em:    data de vinculação do bot pelo paciente.
// telegram_last_test_ok:    resultado do último envio real ao chatId do paciente
//                           (null=nunca testado, true=OK, false=falhou/suspeito).
// validation_password_sent_at: data em que a senha de ativação foi enviada ao paciente.
(async () => {
  const migrations = [
    { ddl: sql`ALTER TABLE clients ADD COLUMN IF NOT EXISTS telegram_vinculado_em TIMESTAMPTZ`,         label: "telegram_vinculado_em" },
    { ddl: sql`ALTER TABLE clients ADD COLUMN IF NOT EXISTS telegram_last_test_ok BOOLEAN`,             label: "telegram_last_test_ok" },
    { ddl: sql`ALTER TABLE clients ADD COLUMN IF NOT EXISTS validation_password_sent_at TIMESTAMPTZ`,   label: "validation_password_sent_at" },
    // Link mágico do Telegram — token de uso único enviado por e-mail.
    { ddl: sql`ALTER TABLE clients ADD COLUMN IF NOT EXISTS telegram_magic_token TEXT`,                 label: "telegram_magic_token" },
    { ddl: sql`ALTER TABLE clients ADD COLUMN IF NOT EXISTS telegram_magic_expira_em TIMESTAMPTZ`,      label: "telegram_magic_expira_em" },
    { ddl: sql`ALTER TABLE clients ADD COLUMN IF NOT EXISTS telegram_magic_usado_em TIMESTAMPTZ`,       label: "telegram_magic_usado_em" },
    { ddl: sql`CREATE UNIQUE INDEX IF NOT EXISTS uniq_clients_telegram_magic_token ON clients (telegram_magic_token) WHERE telegram_magic_token IS NOT NULL`, label: "uniq_clients_telegram_magic_token" },
    // Um celular = um paciente. Sem isto, dois links tocados no mesmo aparelho
    // criariam dois donos para o mesmo chat e o inbox misturaria prontuários.
    { ddl: sql`CREATE UNIQUE INDEX IF NOT EXISTS uniq_clients_telegram_chat_id ON clients (telegram_chat_id) WHERE telegram_chat_id IS NOT NULL`, label: "uniq_clients_telegram_chat_id" },
  ];
  for (const { ddl, label } of migrations) {
    try { await db.execute(ddl); }
    catch (e) { console.warn(`[clients] migration ${label}:`, e); }
  }
})();

type ClientRow = typeof clientsTable.$inferSelect;

// Clínica de origem é informativa: jamais altera a empresa que protege o prontuário.
async function validateClinicaOrigem(executor: Pick<typeof db, "select">, id: number | null | undefined) {
  if (id == null) throw new InvalidPreferredAgendas("Selecione uma clínica de origem.");
  const [company] = await executor.select({ id: empresasTable.id }).from(empresasTable).where(and(
    eq(empresasTable.id, id), eq(empresasTable.tipo, "clinic"),
    eq(empresasTable.ativa, true), eq(empresasTable.status, "ATIVO"),
  ));
  if (!company) throw new InvalidPreferredAgendas("A clínica de origem não existe ou está inativa.");
}

class ClinicaOrigemConflict extends Error {}

// Cadastro marcado como celular oficial da empresa: dados pessoais/clinicos ficam somente leitura tambem no servidor.
export class CanalOficialBloqueio extends Error {}
const CAMPOS_PESSOAIS_CANAL = ["cpf", "email", "birthDate", "address", "pais", "instagram", "comoConheceu", "notes", "complemento", "fichaClinica", "photoUrl"] as const;
function normalizarCampo(v: unknown): string {
  if (v === null || v === undefined) return "";
  return typeof v === "string" ? v.trim() : JSON.stringify(v);
}
export function validarBloqueioCanalOficial(existing: Record<string, unknown>, clientData: Record<string, unknown>, visitPreferences: unknown): void {
  if (existing.numeroOficialEmpresa !== true) return;
  const mudados = CAMPOS_PESSOAIS_CANAL.filter((k) => k in clientData && normalizarCampo(clientData[k]) !== normalizarCampo(existing[k]));
  if (visitPreferences !== undefined) mudados.push("visitPreferences" as never);
  if ("status" in clientData && clientData.status !== existing.status) mudados.push("status" as never);
  if (mudados.length) {
    throw new CanalOficialBloqueio(`Este cadastro é o celular oficial da empresa: dados pessoais ficam somente leitura (${mudados.join(", ")}).`);
  }
}

type AgendaUpdate = {
  clinicaOrigemEmpresaId?: number | null;
  agendaEnfermagemPadraoId?: number | null;
  agendaMedicoPadraoId?: number | null;
};
async function checkAgendaUpdate(
  tx: any, empresaId: number, existing: ClientRow, data: AgendaUpdate,
  expectedOrigin: number | null | undefined, expectedNursing: number | null | undefined,
  expectedDoctor: number | null | undefined,
) {
  const originChanged = data.clinicaOrigemEmpresaId !== undefined && data.clinicaOrigemEmpresaId !== existing.clinicaOrigemEmpresaId;
  const nursingChanged = data.agendaEnfermagemPadraoId !== undefined;
  const doctorChanged = data.agendaMedicoPadraoId !== undefined;
  if (!(originChanged || nursingChanged || doctorChanged)) return;
  const checkBoth = nursingChanged || doctorChanged || (originChanged && (existing.agendaEnfermagemPadraoId !== null || existing.agendaMedicoPadraoId !== null));
  if (expectedOrigin === undefined || expectedOrigin !== existing.clinicaOrigemEmpresaId ||
      (checkBoth && (expectedNursing === undefined || expectedNursing !== existing.agendaEnfermagemPadraoId ||
                     expectedDoctor === undefined || expectedDoctor !== existing.agendaMedicoPadraoId))) {
    throw new ClinicaOrigemConflict("A clínica ou uma agenda mudou. Recarregue o cadastro antes de salvar.");
  }
  const origin = data.clinicaOrigemEmpresaId === undefined ? existing.clinicaOrigemEmpresaId : data.clinicaOrigemEmpresaId;
  if (originChanged || nursingChanged) await validateDefaultAgenda(tx, empresaId, origin, data.agendaEnfermagemPadraoId === undefined ? existing.agendaEnfermagemPadraoId : data.agendaEnfermagemPadraoId, "enfermagem");
  if (originChanged || doctorChanged) await validateDefaultAgenda(tx, empresaId, origin, data.agendaMedicoPadraoId === undefined ? existing.agendaMedicoPadraoId : data.agendaMedicoPadraoId, "medico");
}

// Serializa um cliente para o contrato (datas em ISO, campos nullable normalizados) e
// anexa a lista de agendas preferenciais (junção client_preferred_agendas).
function serializeClient(c: ClientRow, preferredAgendaResourceIds: number[],
  visit?: { preferences: ClientVisitPreferences; revision: number }) {
  const {
    validationPassword,
    passwordHash: _passwordHash,
    passwordSetToken: _passwordSetToken,
    telegramMagicToken: _telegramMagicToken,
    ...safeClient
  } = c;
  return {
    ...safeClient,
    hasValidationPassword: Boolean(validationPassword),
    birthDate: c.birthDate ?? null,
    address: c.address ?? null,
    pais: c.pais ?? null,
    instagram: c.instagram ?? null,
    comoConheceu: c.comoConheceu ?? null,
    notes: c.notes ?? null,
    preferredAgendaResourceIds,
    ...(visit ? { visitPreferences: visit.preferences, visitPreferencesRevision: visit.revision } : {}),
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export function requireClientWriter(req: Request, res: Response, next: NextFunction) {
  requireCollaborator(req, res, () => {
    if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
      res.status(401).json({ error: "Entre com seu acesso profissional para alterar clientes." });
      return;
    }
    next();
  });
}

router.get("/clients", requireCollaborator, async (req, res): Promise<void> => {
  if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
    res.status(401).json({ error: "Entre com seu acesso profissional." });
    return;
  }
  const query = ListClientsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }

  const empresaId = req.tenantContext.empresaId;


  // Lista: filtra SÓ por empresa. Não existe "id" nesta rota.
  const tenantFilter = eq(clientsTable.empresaId, empresaId);

  // tab = "ativos" | "desativados" | "apagados" | undefined (padrão = ativos)
  const tab = (req.query.tab as string) ?? "ativos";

  const baseFilters = [tenantFilter];

  if (tab === "apagados") {
    baseFilters.push(isNotNull(clientsTable.deletedAt));
  } else {
    baseFilters.push(isNull(clientsTable.deletedAt));
    if (tab === "desativados") {
      baseFilters.push(eq(clientsTable.status, "inactive"));
    } else {
      baseFilters.push(eq(clientsTable.status, "active"));
    }
  }

  if (query.data.search) {
    const searchDigits = query.data.search.replace(/\D/g, "");
    baseFilters.push(
      or(
        ilike(clientsTable.name, `%${query.data.search}%`),
        ilike(clientsTable.cpf, `%${query.data.search}%`),
        ...(searchDigits.length >= 3
          ? [
              // CPF normalizado: "123.456.789-00" bate com "12345678900"
              sql`regexp_replace(coalesce(${clientsTable.cpf}::text, ''), '[^0-9]', '', 'g') ilike ${'%' + searchDigits + '%'}`,
              // Telefone normalizado: "(11) 99999-9999" bate com "11999"
              sql`regexp_replace(coalesce(${clientsTable.phone}::text, ''), '[^0-9]', '', 'g') ilike ${'%' + searchDigits + '%'}`,
            ]
          : []),
      )!
    );
  }

  const clients = await db
    .select()
    .from(clientsTable)
    .where(and(...baseFilters));

  const ids = clients.map((c) => c.id);
  const junctions = ids.length
    ? await db
        .select({
          clientId: clientPreferredAgendasTable.clientId,
          agendaResourceId: clientPreferredAgendasTable.agendaResourceId,
        })
        .from(clientPreferredAgendasTable)
        .where(and(inArray(clientPreferredAgendasTable.clientId, ids), eq(clientPreferredAgendasTable.active, true)))
    : [];
  const byClient = new Map<number, number[]>();
  for (const j of junctions) {
    const arr = byClient.get(j.clientId) ?? [];
    arr.push(j.agendaResourceId);
    byClient.set(j.clientId, arr);
  }

  res.json(clients.map((c) => serializeClient(c, byClient.get(c.id) ?? [])));
});

router.get("/clients/clinicas-origem", requireCollaborator, async (req, res): Promise<void> => {
  if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
    res.status(401).json({ error: "Entre com seu acesso profissional." }); return;
  }
  const clinicas = await db.select({
    id: empresasTable.id, nome: empresasTable.nome, nick: empresasTable.nick,
    razaoSocial: empresasTable.razaoSocial, cnpj: empresasTable.cnpj,
  }).from(empresasTable).where(and(
    eq(empresasTable.tipo, "clinic"), eq(empresasTable.ativa, true),
    eq(empresasTable.status, "ATIVO"),
  ));
  res.json({ empresaAtualId: req.tenantContext.empresaId, clinicas });
});

router.get("/clients/agenda-opcoes", requireClientWriter, async (req, res): Promise<void> => {
  const clinicaId = Number(req.query.clinicaId);
  if (!Number.isSafeInteger(clinicaId) || clinicaId <= 0) { res.status(400).json({ error: "Clínica inválida." }); return; }
  if (clinicaId !== req.tenantContext.empresaId) { res.status(403).json({ error: "Agendas desta clínica não estão autorizadas nesta sessão." }); return; }
  const locais = await db.select({ id: locationsTable.id, name: locationsTable.name }).from(locationsTable)
    .where(and(eq(locationsTable.empresaId, clinicaId), eq(locationsTable.active, "true"))).orderBy(locationsTable.name);
  const agendas = await db.select({ id: agendaResourcesTable.id, name: agendaResourcesTable.name,
    kind: agendaResourcesTable.kind, locationId: locationsTable.id }).from(agendaResourcesTable)
    .innerJoin(locationsTable, eq(locationsTable.id, agendaResourcesTable.locationId))
    .where(and(eq(locationsTable.empresaId, clinicaId), eq(locationsTable.active, "true"),
      eq(agendaResourcesTable.active, true)))
    .orderBy(agendaResourcesTable.sortOrder, agendaResourcesTable.name);
  const [defaults] = await db.select().from(clientClinicAgendaDefaultsTable)
    .where(eq(clientClinicAgendaDefaultsTable.empresaId, clinicaId));
  res.json({
    locais, agendas,
    enfermagemPadraoId: agendas.some(a => a.kind === "enfermagem" && a.id === defaults?.enfermagemResourceId) ? defaults!.enfermagemResourceId : null,
    medicoPadraoId: agendas.some(a => a.kind === "medico" && a.id === defaults?.medicoResourceId) ? defaults!.medicoResourceId : null,
  });
});

router.get("/clients/:id/protocol-agenda-options", requireClientWriter, async (req, res): Promise<void> => {
  const clientId = Number(req.params.id);
  if (!Number.isSafeInteger(clientId) || clientId <= 0) {
    res.status(400).json({ code: "cliente_invalido", error: "Cliente inválido." });
    return;
  }
  if (!req.tenantContext?.empresaId) {
    res.status(401).json({ code: "sessao_profissional_ausente", error: "Entre com seu acesso profissional." });
    return;
  }
  try {
    const options = await loadClientProtocolAgendas(clientId, req.tenantContext.empresaId);
    if (!options.medicalAgenda) {
      res.status(409).json({
        code: "agenda_medica_indefinida",
        error: "Vincule uma agenda médica ao cadastro do cliente antes de lançar o protocolo.",
      });
      return;
    }
    res.json({
      clientId,
      clinic: options.clinic,
      nursingAgendaId: options.nursingAgenda.id,
      medicalAgendaId: options.medicalAgenda.id,
      nursingAgendas: options.nursingAgendas,
      medicalAgendas: options.medicalAgendas,
      nursingAgenda: options.nursingAgenda,
      medicalAgenda: options.medicalAgenda,
      nurses: options.nurses,
      doctors: options.doctors,
      // Lido do cadastro de janelas da Agenda Configuração; null = a agenda não tem expediente cadastrado.
      horarioPadrao: {
        enfermagem: await carregarHorarioPadraoDaAgenda(options.nursingAgenda.id),
        medico: await carregarHorarioPadraoDaAgenda(options.medicalAgenda.id),
      },
    });
  } catch (error) {
    if (error instanceof ClientProtocolAgendaError) {
      res.status(error.status).json({ code: error.code, error: error.message });
      return;
    }
    throw error;
  }
});

router.get("/clients/visit-preference-options", requireCollaborator, async (req, res): Promise<void> => {
  if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
    res.status(401).json({ error: "Entre com seu acesso profissional." }); return;
  }
  res.json(await getVisitOptions(db, req.tenantContext.empresaId));
});

// Leitura individual usada pela tela de edição. A identidade e a empresa são
// verificadas no servidor antes de devolver os dados do cliente.
async function dadosEmpresaCanal(empresaId: number) {
  const [e] = await db.select({
    nome: empresasTable.nome, nomeFantasia: empresasTable.nomeFantasia, razaoSocial: empresasTable.razaoSocial,
    cnpj: empresasTable.cnpj, endereco: empresasTable.endereco, numero: empresasTable.numero, bairro: empresasTable.bairro,
    cidade: empresasTable.cidade, estado: empresasTable.estado, cep: empresasTable.cep,
  }).from(empresasTable).where(eq(empresasTable.id, empresaId)).limit(1);
  return e ?? null;
}

// Canal oficial da clinica: marca o cadastro que corresponde ao celular (WhatsApp/Telegram) da empresa.
// Leitura: qualquer profissional da clinica. Escrita: SOMENTE o CEO (administrador da plataforma).
// Nao altera nenhum outro campo (nome, CPF, telefone, chat do Telegram, situacao).
// Clínicas adicionais atendidas pelo cliente. Só a clínica dona lê; só o dono da plataforma acrescenta ou revoga.
function respostaVinculo(res: Response, err: unknown): void {
  if (err instanceof ErroVinculoClinica) { res.status(err.codigo === "cliente_nao_encontrado" || err.codigo === "vinculo_inexistente" ? 404 : 409).json({ error: err.message, codigo: err.codigo }); return; }
  throw err;
}
router.get("/clients/:id/clinicas-vinculadas", requireClientWriter, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: "Cliente inválido." }); return; }
  try { res.json({ principalId: req.tenantContext.empresaId, vinculos: await listarVinculos(id, req.tenantContext.empresaId), podeAlterar: req.tenantContext.isPlatformOwner === true }); }
  catch (err) { respostaVinculo(res, err); }
});
router.post("/clients/:id/clinicas-vinculadas", requireClientWriter, async (req, res): Promise<void> => {
  const id = Number(req.params.id); const alvo = Number(req.body?.empresaId);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(alvo) || alvo <= 0) { res.status(400).json({ error: "Dados inválidos." }); return; }
  if (req.tenantContext.isPlatformOwner !== true) { res.status(403).json({ error: "Somente o dono da plataforma acrescenta clínicas ao cliente." }); return; }
  try { await acrescentarVinculo({ clienteId: id, empresaDona: req.tenantContext.empresaId, empresaVinculada: alvo, por: req.collaborator?.professionalId ?? null }); res.status(201).json({ ok: true }); }
  catch (err) { respostaVinculo(res, err); }
});
router.delete("/clients/:id/clinicas-vinculadas/:empresaId", requireClientWriter, async (req, res): Promise<void> => {
  const id = Number(req.params.id); const alvo = Number(req.params.empresaId);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(alvo) || alvo <= 0) { res.status(400).json({ error: "Dados inválidos." }); return; }
  if (req.tenantContext.isPlatformOwner !== true) { res.status(403).json({ error: "Somente o dono da plataforma revoga vínculos de clínica." }); return; }
  try { await revogarVinculo({ clienteId: id, empresaDona: req.tenantContext.empresaId, empresaVinculada: alvo, por: req.collaborator?.professionalId ?? null }); res.json({ ok: true }); }
  catch (err) { respostaVinculo(res, err); }
});

router.get("/clients/:id/canal-clinica", requireClientWriter, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: "Cliente inválido." }); return; }
  const empresaId = req.tenantContext.empresaId;
  const [c] = await db.select({ ativo: clientsTable.numeroOficialEmpresa }).from(clientsTable)
    .where(and(eq(clientsTable.id, id), eq(clientsTable.empresaId, empresaId))).limit(1);
  if (!c) { res.status(404).json({ error: "Cliente não encontrado." }); return; }
  const e = c.ativo ? await dadosEmpresaCanal(empresaId) : null;
  res.json({ ativo: c.ativo, cnpj: e?.cnpj ?? null, empresa: e, podeAlterar: req.tenantContext.isPlatformOwner === true });
});

router.put("/clients/:id/canal-clinica", requireClientWriter, async (req, res): Promise<void> => {
  if (req.tenantContext.isPlatformOwner !== true) {
    res.status(403).json({ error: "Somente o CEO pode marcar o cadastro como celular oficial da empresa." });
    return;
  }
  const id = Number(req.params.id);
  const ativo = req.body?.ativo;
  const confirmarHistorico = req.body?.confirmarHistorico === true;
  if (!Number.isSafeInteger(id) || id <= 0 || typeof ativo !== "boolean") {
    res.status(400).json({ error: "Informe o cliente e ativo (verdadeiro ou falso)." });
    return;
  }
  const empresaId = req.tenantContext.empresaId;
  try {
    const out = await db.transaction(async (tx) => {
      const [atual] = await tx.select({ ativo: clientsTable.numeroOficialEmpresa }).from(clientsTable)
        .where(and(eq(clientsTable.id, id), eq(clientsTable.empresaId, empresaId), isNull(clientsTable.deletedAt))).for("update");
      if (!atual) return { status: 404 as const };
      const hist = await tx.execute(sql`SELECT (EXISTS (SELECT 1 FROM protocols WHERE client_id = ${id})
        OR EXISTS (SELECT 1 FROM exam_results WHERE client_id = ${id})) AS tem`);
      const temHistorico = (hist.rows[0] as { tem?: boolean } | undefined)?.tem === true;
      if (ativo && !atual.ativo) {
        const [emp] = await tx.select({ cnpj: empresasTable.cnpj }).from(empresasTable).where(eq(empresasTable.id, empresaId)).limit(1);
        if (!cnpjValido(emp?.cnpj)) return { status: 422 as const };
      }
      if (ativo && !atual.ativo && temHistorico && !confirmarHistorico) return { status: 409 as const, historico: true };
      if (atual.ativo === ativo) return { status: 200 as const, ativo };
      await tx.update(clientsTable).set({ numeroOficialEmpresa: ativo }).where(and(eq(clientsTable.id, id), eq(clientsTable.empresaId, empresaId)));
      await tx.execute(sql`INSERT INTO canal_clinica_auditoria (empresa_id, client_id, professional_id, acao, antes, depois, tinha_historico, confirmou_historico)
        VALUES (${empresaId}, ${id}, ${req.tenantContext.professionalId}, ${ativo ? "ligar" : "desligar"}, ${atual.ativo}, ${ativo}, ${temHistorico}, ${confirmarHistorico})`);
      return { status: 200 as const, ativo };
    });
    if (out.status === 404) { res.status(404).json({ error: "Cliente não encontrado ou removido." }); return; }
    if (out.status === 422) { res.status(422).json({ code: "CNPJ_INVALIDO", error: "CNPJ não cadastrado ou inválido na empresa. Cadastre o CNPJ em Empresas antes de ligar." }); return; }
    if (out.status === 409) {
      res.status(409).json({ code: "HISTORICO_CLINICO", error: "Este cadastro já tem histórico clínico (protocolos ou exames). Nada será apagado ou convertido; confirme para marcá-lo como celular oficial da empresa." });
      return;
    }
    const e = out.ativo ? await dadosEmpresaCanal(empresaId) : null;
    res.json({ ativo: out.ativo, cnpj: e?.cnpj ?? null, empresa: e, podeAlterar: true });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      res.status(409).json({ error: "Já existe outro cadastro marcado como celular oficial desta empresa. Desmarque-o primeiro." });
      return;
    }
    throw err;
  }
});

router.get("/clients/:id", requireCollaborator, async (req, res): Promise<void> => {
  if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
    res.status(401).json({ error: "Entre com seu acesso profissional." });
    return;
  }
  const params = GetClientParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [client] = await db.select().from(clientsTable).where(and(
    eq(clientsTable.id, params.data.id),
    eq(clientsTable.empresaId, req.tenantContext.empresaId),
    isNull(clientsTable.deletedAt),
  ));
  if (!client) {
    res.status(404).json({ error: "Cliente não encontrado." });
    return;
  }
  res.json(serializeClient(client, await getPreferredAgendas(client.id),
    await getVisitPreferences(db, req.tenantContext.empresaId, client.id)));
});

// ─── Ações em lote ─────────────────────────────────────────────────────────
// POST /api/clients/bulk
// body: { ids: number[], action: "activate" | "deactivate" | "delete" | "restore" }
// "delete"  → soft-delete (deleted_at = now)
// "restore" → restaura (deleted_at = null), máx 5 anos
// "activate" / "deactivate" → muda status (só clientes não apagados)
router.post("/clients/bulk", requireCollaborator, async (req, res): Promise<void> => {
  if (!req.tenantContext?.authenticated || req.tenantContext.professionalId !== req.collaborator?.professionalId) {
    res.status(401).json({ error: "Entre com seu acesso profissional." });
    return;
  }
  const { ids, action } = req.body ?? {};

  if (!Array.isArray(ids) || ids.length === 0) {
    res.status(400).json({ error: "ids deve ser array não-vazio" });
    return;
  }
  if (!["activate", "deactivate", "delete", "restore"].includes(action)) {
    res.status(400).json({ error: "action inválida" });
    return;
  }

  const safeIds = ids.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (safeIds.length === 0) {
    res.status(400).json({ error: "ids inválidos" });
    return;
  }

  const CINCO_ANOS_MS = 5 * 365.25 * 24 * 3600 * 1000;
  const sameCompany = eq(clientsTable.empresaId, req.tenantContext.empresaId);
  let affected = 0;

  if (action === "delete") {
    const changed = await db
      .update(clientsTable)
      .set({ deletedAt: new Date() })
      .where(and(inArray(clientsTable.id, safeIds), sameCompany, isNull(clientsTable.deletedAt)))
      .returning({ id: clientsTable.id });
    affected = changed.length;
  } else if (action === "restore") {
    // Só restaura dentro dos 5 anos
    const limite = new Date(Date.now() - CINCO_ANOS_MS);
    const changed = await db
      .update(clientsTable)
      .set({ deletedAt: null })
      .where(
        and(
          inArray(clientsTable.id, safeIds),
          sameCompany,
          isNotNull(clientsTable.deletedAt),
          sql`deleted_at > ${limite.toISOString()}`,
        )
      ).returning({ id: clientsTable.id });
    affected = changed.length;
  } else if (action === "activate") {
    const changed = await db
      .update(clientsTable)
      .set({ status: "active" })
      .where(and(inArray(clientsTable.id, safeIds), sameCompany, isNull(clientsTable.deletedAt)))
      .returning({ id: clientsTable.id });
    affected = changed.length;
  } else if (action === "deactivate") {
    const changed = await db
      .update(clientsTable)
      .set({ status: "inactive" })
      .where(and(inArray(clientsTable.id, safeIds), sameCompany, isNull(clientsTable.deletedAt)))
      .returning({ id: clientsTable.id });
    affected = changed.length;
  }

  res.json({ ok: true, affected });
});

// ATENCAO: as rotas abaixo foram restauradas em 14/08/2026 apos um merge automatico
// ter apagado o INSERT desta rota e transformado o PUT em um GET duplicado.
// Nao substituir o db.insert por db.select aqui: esta rota CADASTRA paciente novo.
router.post("/clients", requireClientWriter, async (req, res): Promise<void> => {
  const parsed = CreateClientBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { preferredAgendaResourceIds, visitPreferences, visitPreferencesRevision, clinicaOrigemEsperada: _expected, agendaEnfermagemEsperada: _nursing, agendaMedicoEsperada: _doctor, ...clientData } = parsed.data;
  const locationId = clientData.locationId ?? null;
  const empresaId = req.tenantContext.empresaId;

  try {
    const result = await db.transaction(async (tx) => {
      const clinicaOrigemEmpresaId = clientData.clinicaOrigemEmpresaId ?? empresaId;
      await validateClinicaOrigem(tx, clinicaOrigemEmpresaId);
      const [defaults] = clinicaOrigemEmpresaId === empresaId
        ? await tx.select().from(clientClinicAgendaDefaultsTable).where(eq(clientClinicAgendaDefaultsTable.empresaId, empresaId)) : [];
      const agendaEnfermagemPadraoId = clientData.agendaEnfermagemPadraoId === undefined ? (defaults?.enfermagemResourceId ?? null) : clientData.agendaEnfermagemPadraoId;
      const agendaMedicoPadraoId = clientData.agendaMedicoPadraoId === undefined ? (defaults?.medicoResourceId ?? null) : clientData.agendaMedicoPadraoId;
      await validateDefaultAgenda(tx, empresaId, clinicaOrigemEmpresaId, agendaEnfermagemPadraoId, "enfermagem");
      await validateDefaultAgenda(tx, empresaId, clinicaOrigemEmpresaId, agendaMedicoPadraoId, "medico");
      if (locationId !== null && clinicaOrigemEmpresaId !== empresaId) throw new InvalidPreferredAgendas("O local deve pertencer à clínica autorizada.");
      const [created] = await tx.insert(clientsTable)
        .values({
          ...clientData, empresaId, locationId, clinicaOrigemEmpresaId, agendaEnfermagemPadraoId, agendaMedicoPadraoId,
          // Senha provisoria (6 primeiros digitos do CPF) com troca obrigatoria; sem CPF completo nao cria senha.
          ...(senhaProvisoriaCliente(clientData.cpf) ? { passwordHash: hashPassword(senhaProvisoriaCliente(clientData.cpf)!), mustChangePassword: true } : {}),
        }).returning();
      if (!created) throw new Error("Falha ao criar cliente");
      await validateClientLocation(tx, empresaId, created.locationId);
      await setPreferredAgendas(tx, created, preferredAgendaResourceIds);
      const visit = await setVisitPreferences(tx, empresaId, created.id, req.tenantContext.professionalId!,
        visitPreferences, visitPreferencesRevision);
      return serializeClient(created, await getPreferredAgendas(created.id, tx), visit);
    });
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof VisitPreferenceError) { res.status(error.status).json({ error: error.message }); return; }
    if (error instanceof InvalidPreferredAgendas) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
});

router.put("/clients/:id", requireClientWriter, async (req, res): Promise<void> => {
  const params = UpdateClientParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateClientBody.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const empresaId = req.tenantContext.empresaId;
  const tenantWhere = and(eq(clientsTable.id, params.data.id), eq(clientsTable.empresaId, empresaId));
  const { preferredAgendaResourceIds, visitPreferences, visitPreferencesRevision, clinicaOrigemEsperada, agendaEnfermagemEsperada, agendaMedicoEsperada, ...clientData } = parsed.data;
  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(clientsTable).where(tenantWhere).for("update");
      if (!existing) return null;
      validarBloqueioCanalOficial(existing as Record<string, unknown>, clientData as Record<string, unknown>, visitPreferences);
      await checkAgendaUpdate(tx, empresaId, existing, clientData, clinicaOrigemEsperada, agendaEnfermagemEsperada, agendaMedicoEsperada);
      if (clientData.clinicaOrigemEmpresaId !== undefined) {
        if (clinicaOrigemEsperada === undefined || clinicaOrigemEsperada !== existing.clinicaOrigemEmpresaId) {
          throw new ClinicaOrigemConflict("A clínica de origem mudou ou não pôde ser conferida. Recarregue antes de salvar.");
        }
        if (clientData.clinicaOrigemEmpresaId !== existing.clinicaOrigemEmpresaId) {
          await validateClinicaOrigem(tx, clientData.clinicaOrigemEmpresaId);
          const location = clientData.locationId === undefined ? existing.locationId : clientData.locationId;
          if (location !== null) await validateClientLocation(tx, clientData.clinicaOrigemEmpresaId!, location);
        }
      }
      if (clientData.locationId !== undefined && clientData.locationId !== existing.locationId) {
        const origin = clientData.clinicaOrigemEmpresaId === undefined ? existing.clinicaOrigemEmpresaId : clientData.clinicaOrigemEmpresaId;
        if (clientData.locationId !== null && origin !== empresaId) throw new InvalidPreferredAgendas("O local deve pertencer à clínica autorizada.");
        await validateClientLocation(tx, empresaId, clientData.locationId);
      }
      if (preferredAgendaResourceIds === undefined && clientData.locationId !== undefined &&
          clientData.locationId !== existing.locationId &&
          (await getPreferredAgendas(existing.id, tx)).length > 0) {
        throw new InvalidPreferredAgendas("Ao trocar o local, confira e escolha novamente as agendas preferenciais.");
      }
      const [client] = Object.keys(clientData).length
        ? await tx.update(clientsTable).set(clientData).where(tenantWhere).returning()
        : [existing];
      await setPreferredAgendas(tx, client, preferredAgendaResourceIds);
      const visit = await setVisitPreferences(tx, empresaId, client.id, req.tenantContext.professionalId!,
        visitPreferences, visitPreferencesRevision);
      return serializeClient(client, await getPreferredAgendas(client.id, tx), visit);
    });
    if (!result) { res.status(404).json({ error: "Client not found" }); return; }
    res.json(result);
  } catch (error) {
    if (error instanceof CanalOficialBloqueio) { res.status(403).json({ error: error.message }); return; }
    if (error instanceof ClinicaOrigemConflict) { res.status(409).json({ error: error.message }); return; }
    if (error instanceof VisitPreferenceError) { res.status(error.status).json({ error: error.message }); return; }
    if (error instanceof InvalidPreferredAgendas) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
});


router.patch("/clients/:id", requireClientWriter, async (req, res): Promise<void> => {
  const params = UpdateClientParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateClientBody.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const empresaId = req.tenantContext.empresaId;
  const tenantWhere = and(eq(clientsTable.id, params.data.id), eq(clientsTable.empresaId, empresaId));
  const { preferredAgendaResourceIds, visitPreferences, visitPreferencesRevision, clinicaOrigemEsperada, agendaEnfermagemEsperada, agendaMedicoEsperada, ...clientData } = parsed.data;
  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(clientsTable).where(tenantWhere).for("update");
      if (!existing) return null;
      validarBloqueioCanalOficial(existing as Record<string, unknown>, clientData as Record<string, unknown>, visitPreferences);
      await checkAgendaUpdate(tx, empresaId, existing, clientData, clinicaOrigemEsperada, agendaEnfermagemEsperada, agendaMedicoEsperada);
      if (clientData.clinicaOrigemEmpresaId !== undefined) {
        if (clinicaOrigemEsperada === undefined || clinicaOrigemEsperada !== existing.clinicaOrigemEmpresaId) {
          throw new ClinicaOrigemConflict("A clínica de origem mudou ou não pôde ser conferida. Recarregue antes de salvar.");
        }
        if (clientData.clinicaOrigemEmpresaId !== existing.clinicaOrigemEmpresaId) {
          await validateClinicaOrigem(tx, clientData.clinicaOrigemEmpresaId);
          const location = clientData.locationId === undefined ? existing.locationId : clientData.locationId;
          if (location !== null) await validateClientLocation(tx, clientData.clinicaOrigemEmpresaId!, location);
        }
      }
      if (clientData.locationId !== undefined && clientData.locationId !== existing.locationId) {
        const origin = clientData.clinicaOrigemEmpresaId === undefined ? existing.clinicaOrigemEmpresaId : clientData.clinicaOrigemEmpresaId;
        if (clientData.locationId !== null && origin !== empresaId) throw new InvalidPreferredAgendas("O local deve pertencer à clínica autorizada.");
        await validateClientLocation(tx, empresaId, clientData.locationId);
      }
      if (preferredAgendaResourceIds === undefined && clientData.locationId !== undefined &&
          clientData.locationId !== existing.locationId &&
          (await getPreferredAgendas(existing.id, tx)).length > 0) {
        throw new InvalidPreferredAgendas("Ao trocar o local, confira e escolha novamente as agendas preferenciais.");
      }
      const [client] = Object.keys(clientData).length
        ? await tx.update(clientsTable).set(clientData).where(tenantWhere).returning()
        : [existing];
      await setPreferredAgendas(tx, client, preferredAgendaResourceIds);
      const visit = await setVisitPreferences(tx, empresaId, client.id, req.tenantContext.professionalId!,
        visitPreferences, visitPreferencesRevision);
      return serializeClient(client, await getPreferredAgendas(client.id, tx), visit);
    });
    if (!result) { res.status(404).json({ error: "Client not found" }); return; }
    res.json(result);
  } catch (error) {
    if (error instanceof CanalOficialBloqueio) { res.status(403).json({ error: error.message }); return; }
    if (error instanceof ClinicaOrigemConflict) { res.status(409).json({ error: error.message }); return; }
    if (error instanceof VisitPreferenceError) { res.status(error.status).json({ error: error.message }); return; }
    if (error instanceof InvalidPreferredAgendas) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
});

router.get("/cep/:cep", async (req, res): Promise<void> => {
  const cep = req.params.cep.replace(/\D/g, "");
  if (cep.length !== 8) {
    res.status(400).json({ error: "CEP invalido" });
    return;
  }
  try {
    const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
    const data = await response.json() as Record<string, string | boolean>;
    if (data.erro) {
      res.status(404).json({ error: "CEP nao encontrado" });
      return;
    }
    res.json({
      cep: data.cep,
      logradouro: data.logradouro,
      complemento: data.complemento,
      bairro: data.bairro,
      localidade: data.localidade,
      uf: data.uf,
    });
  } catch (err) {
    res.status(500).json({ error: "Erro ao consultar CEP" });
  }
});

// ── Código semântico Telegram ────────────────────────────────────────────────
// Determinístico: 3 últimas letras do sobrenome + 4 últimos dígitos do CPF.
// Exemplos: "CARLUCIA SANTOS FERNANDES" + CPF "···678-90" → "DES7890"
//           "JOAO SILVA"               + CPF "···432-10" → "VAS4321" ← usa 3 letras de SILVA
// Elimina dependência de e-mail: o CEO pode repassar o código verbalmente.

// ── GET /api/clients/:id/comunicacao ─────────────────────────────────────────
// Painel "Comunicação" do cadastro: estado do Telegram e da Área do Cliente.
// Somente leitura; colaborador autenticado; isolado por empresa.
router.get("/clients/:id/comunicacao", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "clientId inválido" }); return; }
  const [c] = await db
    .select({
      telegramChatId: clientsTable.telegramChatId,
      validationPassword: clientsTable.validationPassword,
      validationPasswordSentAt: clientsTable.validationPasswordSentAt,
      email: clientsTable.email,
      phone: clientsTable.phone,
      cpf: clientsTable.cpf,
      birthDate: clientsTable.birthDate,
      passwordHash: clientsTable.passwordHash,
    })
    .from(clientsTable)
    .where(and(eq(clientsTable.id, id), eq(clientsTable.empresaId, req.tenantContext.empresaId)))
    .limit(1);
  if (!c) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
  const codigoRepetido = c.validationPassword ? (await contarCadastrosComCodigo(c.validationPassword, id)) > 0 : false;
  res.json({
    botUsername: BOT_USERNAME,
    botLink: BOT_LINK,
    telegram: {
      vinculado: Boolean(c.telegramChatId),
      senhaGerada: Boolean(c.validationPassword),
      senha: c.validationPassword ?? null,
      senhaGeradaEm: c.validationPasswordSentAt ? c.validationPasswordSentAt.toISOString() : null,
      codigoRepetido,
    },
    contato: { temEmail: Boolean(c.email), temTelefone: Boolean(c.phone) },
    areaCliente: {
      temCpf: Boolean(c.cpf && c.cpf.replace(/\D/g, "").length === 11),
      temDataNascimento: Boolean(c.birthDate),
      temSenhaPropria: Boolean(c.passwordHash),
    },
  });
});

// ── POST /api/clients/:id/activate-telegram ───────────────────────────────────
// Gera código semântico (sobrenome + CPF), salva no banco e envia e-mail se
// disponível. Sem e-mail, retorna o código para o CEO repassar diretamente.
// Requer colaborador autenticado.
router.post("/clients/:id/activate-telegram", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "clientId inválido" });
    return;
  }
  const empresaId = req.tenantContext.empresaId;


  const tenantFilter = and(eq(clientsTable.id, id), eq(clientsTable.empresaId, empresaId));

  const [client] = await db
    .select({
      id:               clientsTable.id,
      name:             clientsTable.name,
      cpf:              clientsTable.cpf,
      email:            clientsTable.email,
      telegramChatId:   clientsTable.telegramChatId,
      validationPassword: clientsTable.validationPassword,
    })
    .from(clientsTable)
    .where(tenantFilter)
    .limit(1);

  if (!client) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
  // Sem e-mail: não bloqueia — CEO repassa o código diretamente ao paciente.
  if (client.telegramChatId) {
    res.status(409).json({ error: "Telegram já vinculado", chatId: client.telegramChatId });
    return;
  }

  // Código semântico determinístico — sobrenome + CPF.
  // O paciente pode receber verbalmente, sem esperar e-mail.
  const senha = codigoTelegramSemantico(client.name, client.cpf);

  // Persiste a senha no banco e registra o momento da geração.
  // Filtra por tenant também no UPDATE para garantia dupla.
  const now = new Date();
  const updated = await db
    .update(clientsTable)
    .set({ validationPassword: senha, validationPasswordSentAt: now })
    .where(tenantFilter)
    .returning({ id: clientsTable.id });

  if (updated.length === 0) {
    res.status(404).json({ error: "Cliente não encontrado ou sem permissão" });
    return;
  }

  // Gerar o código NÃO envia nada ao cliente. O e-mail só sai pelo botão explícito
  // "Enviar e-mail de ativação" (resend-telegram-onboarding); o link individual é gerado
  // em /clients/:id/telegram-link para a equipe repassar.
  const codigoRepetido = (await contarCadastrosComCodigo(senha, id)) > 0;
  res.json({ ok: true, code: senha, emailEnviado: false, codigoRepetido });
});

// ── Reenvio do onboarding Telegram com a senha existente ────────────────────
router.post("/clients/:id/resend-telegram-onboarding", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "clientId inválido" });
    return;
  }
  const empresaId = req.tenantContext.empresaId;


  const tenantFilter = and(eq(clientsTable.id, id), eq(clientsTable.empresaId, empresaId));

  const [client] = await db
    .select({
      id:               clientsTable.id,
      name:             clientsTable.name,
      email:            clientsTable.email,
      telegramChatId:   clientsTable.telegramChatId,
      validationPassword: clientsTable.validationPassword,
    })
    .from(clientsTable)
    .where(tenantFilter)
    .limit(1);

  if (!client) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
  if (!client.email) { res.status(422).json({ error: "Cliente sem e-mail cadastrado" }); return; }
  if (client.telegramChatId) {
    res.status(409).json({ error: "Telegram já vinculado", chatId: client.telegramChatId });
    return;
  }
  if (!client.validationPassword) {
    res.status(422).json({ error: "Nenhuma senha gerada ainda — use 'Ativar Telegram' primeiro" });
    return;
  }

  try {
    // Cada envio emite um link mágico novo — o e-mail mais recente é o que vale.
    const link = await emitirLinkMagico(id);
    const envio = await sendTelegramOnboardingEmail({
      clientName: client.name,
      clientEmail: client.email,
      validationPassword: client.validationPassword,
      magicLink: link?.url,
    });
    if (!envio.success) { res.status(502).json({ error: "O serviço de e-mail não aceitou o envio. Use o link individual." }); return; }
    res.json({ ok: true, message: "E-mail de ativação enviado ao cliente." });
  } catch (err) {
    res.status(500).json({ error: "erro_resend_telegram_onboarding", detalhe: String(err) });
  }
});

// ── POST /api/clients/:id/telegram-link ──────────────────────────────────────
// Gera o link individual de vinculação (uso único, 7 dias) para a equipe repassar.
// Não envia nada. Gerar de novo invalida o link anterior. Recusa se já vinculado.
router.post("/clients/:id/telegram-link", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: "clientId inválido" }); return; }
  const [c] = await db
    .select({ telegramChatId: clientsTable.telegramChatId, status: clientsTable.status })
    .from(clientsTable)
    .where(and(eq(clientsTable.id, id), eq(clientsTable.empresaId, req.tenantContext.empresaId)))
    .limit(1);
  if (!c) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
  if (c.status !== "active") { res.status(409).json({ error: "Cadastro inativo" }); return; }
  if (c.telegramChatId) { res.status(409).json({ error: "Telegram já vinculado" }); return; }
  const link = await emitirLinkMagico(id);
  if (!link) { res.status(404).json({ error: "Cliente não encontrado" }); return; }
  res.json({ url: link.url, expiraEm: link.expiraEm.toISOString() });
});

// ── DELETE /api/clients/:id/telegram ─────────────────────────────────────────
// Remove o vínculo Telegram do cliente (zera telegram_chat_id e telegram_vinculado_em)
// e revoga meios pendentes de ativação (link mágico e senha de validação),
// preservando todo o histórico de mensagens.
// Usar quando o paciente desvinculou o bot ou o CEO precisa resetar manualmente.
// Requer colaborador autenticado; isola por tenant.
router.delete("/clients/:id/telegram", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "clientId inválido" });
    return;
  }
  const empresaId = req.tenantContext.empresaId;


  try {
    const result = await db.execute(
      sql`UPDATE clients
          SET telegram_chat_id = NULL,
              telegram_vinculado_em = NULL,
              telegram_magic_token = NULL,
              telegram_magic_expira_em = NULL,
              telegram_magic_usado_em = NULL,
              validation_password = NULL,
              validation_password_sent_at = NULL
          WHERE id = ${id} AND empresa_id = ${empresaId}
          RETURNING id`
    );
    if ((result.rows as unknown[]).length === 0) {
      res.status(404).json({ error: "Cliente não encontrado ou sem permissão" });
      return;
    }
    res.json({ ok: true, message: "Vínculo Telegram removido com sucesso" });
  } catch (err) {
    res.status(500).json({ error: "erro_unlink_telegram", detalhe: String(err) });
  }
});

// ─── Boas-vindas automáticas por WPP (Kaizen B) ──────────────────────────────
async function dispararBoasVindas(clientId: number, nome: string, telefone: string | null) {
  if (!telefone) {
    await logIntegracao({ tipo: "wpp_boasvindas", client_id: clientId, status: "skip", detalhe: { motivo: "sem_telefone" } });
    return;
  }
  // Verificar toggle global
  const cfg = await db.execute(sql`SELECT valor FROM app_settings WHERE chave = 'boas_vindas_wpp_ativo' LIMIT 1`);
  const ativo = (cfg.rows[0] as any)?.valor;
  if (ativo === "false" || ativo === false) {
    await logIntegracao({ tipo: "wpp_boasvindas", client_id: clientId, status: "skip", detalhe: { motivo: "toggle_desativado" } });
    return;
  }
  if (!isWhatsappConfigured()) {
    await logIntegracao({ tipo: "wpp_boasvindas", client_id: clientId, status: "skip", detalhe: { motivo: "wpp_nao_configurado" } });
    return;
  }
  const nomeFormatado = nome.split(" ")[0]; // Primeiro nome
  const mensagem =
    `Olá, ${nomeFormatado}! 🌿\n\n` +
    `Bem-vindo(a) ao Instituto Padua — cuidado real, resultado clínico.\n\n` +
    `Seu cadastro foi concluído com sucesso. Em breve nossa equipe entrará em contato para agendar sua consulta de avaliação.\n\n` +
    `Qualquer dúvida, estamos aqui!\n— Equipe PaxMed`;
  try {
    const resultado = await sendWhatsapp(telefone, mensagem, { clienteId: clientId });
    await logIntegracao({
      tipo: "wpp_boasvindas", client_id: clientId,
      status: resultado.sent ? "ok" : "falhou",
      detalhe: { logId: resultado.logId, via: resultado.via },
    });
  } catch (err: any) {
    await logIntegracao({ tipo: "wpp_boasvindas", client_id: clientId, status: "falhou", detalhe: { erro: err.message } });
  }
}

// ── GET /api/clientes/:id/telegram-status ────────────────────────────────────
// Retorna se o cliente tem Telegram vinculado e a data de vinculação.
// Protegida por requireCollaborator (CEO/staff apenas).
router.get("/clientes/:id/telegram-status", requireCollaborator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "clientId inválido" });
    return;
  }
  const empresaId = req.tenantContext.empresaId;


  try {
    const result = await db.execute(
      sql`SELECT telegram_chat_id, telegram_vinculado_em
          FROM clients
          WHERE id = ${id} AND empresa_id = ${empresaId}
          LIMIT 1`
    );
    const row = result.rows[0] as
      | { telegram_chat_id: string | null; telegram_vinculado_em: string | null }
      | undefined;
    if (!row) {
      res.status(404).json({ error: "Cliente não encontrado" });
      return;
    }
    res.json({
      vinculado: row.telegram_chat_id !== null,
      desde: row.telegram_vinculado_em ?? null,
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// ─── Redes sociais do cliente (Instagram segue na coluna clients.instagram) ───
async function clienteDaEmpresa(req: Request, id: number) {
  const [c] = await db.select().from(clientsTable).where(and(
    eq(clientsTable.id, id), eq(clientsTable.empresaId, req.tenantContext.empresaId), isNull(clientsTable.deletedAt),
  ));
  return c ?? null;
}
router.get("/clients/:id/redes-sociais", requireClientWriter, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: "Cliente inválido." }); return; }
  const c = await clienteDaEmpresa(req, id);
  if (!c) { res.status(404).json({ error: "Cliente não encontrado." }); return; }
  const redes = await lerRedesDaTabela("cliente", id);
  if (c.instagram?.trim()) redes.instagram = c.instagram.trim();
  res.json({ catalogo: REDES, redes, somenteLeitura: c.numeroOficialEmpresa === true });
});
router.put("/clients/:id/redes-sociais", requireClientWriter, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) { res.status(400).json({ error: "Cliente inválido." }); return; }
  const c = await clienteDaEmpresa(req, id);
  if (!c) { res.status(404).json({ error: "Cliente não encontrado." }); return; }
  if (c.numeroOficialEmpresa === true) { res.status(409).json({ error: "Este cadastro é o celular oficial da empresa: redes sociais ficam somente leitura." }); return; }
  let redes: Record<string, string>;
  try { redes = normalizarRedes((req.body as { redes?: unknown } | undefined)?.redes); }
  catch (e) { if (e instanceof RedesInvalidas) { res.status(400).json({ error: e.message }); return; } throw e; }
  const { instagram, ...outras } = redes;
  await salvarRedesNaTabela("cliente", id, outras);
  if (instagram !== undefined) {
    await db.update(clientsTable).set({ instagram: instagram || null, updatedAt: new Date() })
      .where(and(eq(clientsTable.id, id), eq(clientsTable.empresaId, req.tenantContext.empresaId)));
  }
  const atuais = await lerRedesDaTabela("cliente", id);
  const [depois] = await db.select({ instagram: clientsTable.instagram }).from(clientsTable).where(eq(clientsTable.id, id));
  if (depois?.instagram?.trim()) atuais.instagram = depois.instagram.trim();
  res.json({ ok: true, redes: atuais });
});

export default router;
