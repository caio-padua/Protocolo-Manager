import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { drizzle } from "drizzle-orm/node-postgres";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { createTableFromSchema } from "./helpers/schema-ddl";

// Banco PostgreSQL descartável, 100% sintético: testa a rota real
// POST /api/protocols/:id/scheduling/confirm contra o índice único real de substance_applications.
const state = vi.hoisted(() => ({ database: null as any }));
const slackMock = vi.hoisted(() => ({ postSlackAlert: vi.fn() }));

vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const db = new Proxy({}, {
    get(_target, key) {
      const value = state.database?.[key];
      return typeof value === "function" ? value.bind(state.database) : value;
    },
  });
  return { ...schema, db };
});
vi.mock("../lib/google-calendar.js", () => ({
  createCalendarEvent: vi.fn(), deleteCalendarEvent: vi.fn(), verifyClinicAccount: vi.fn(),
}));
vi.mock("../middleware/moduleGuard", () => ({ moduleGuard: () => (_r: any, _s: any, n: any) => n() }));
vi.mock("../middleware/tenantContext", () => ({ resolveEmpresaId: () => 5 }));
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (r: any, s: any, n: any) => {
    if (r.headers.authorization !== "Bearer synthetic-session") { s.sendStatus(401); return; }
    r.collaborator = { professionalId: 98 };
    n();
  },
}));
vi.mock("../lib/clinical-emitter", () => ({
  ClinicalIdentityError: class extends Error {},
  resolveClinicalMember: async () => ({ clinic: { id: 8, empresaId: 5 } }),
}));
vi.mock("../lib/clinic-unit", () => ({
  comNomeDaClinica: async (m: any) => ({ ...m, clinic: { ...m.clinic, name: "Clínica sintética" } }),
  nomeDaClinica: async () => "Clínica sintética",
  unidadePertenceAClinica: async () => true,
  MENSAGEM_UNIDADE_FORA_DA_CLINICA: "Unidade fora da clínica.",
}));
vi.mock("../lib/slack-reporter", () => ({ postSlackAlert: slackMock.postSlackAlert }));
vi.mock("../lib/google-drive", () => ({
  ensureClientFolderStructure: vi.fn(), uploadFileToDrive: vi.fn(), uploadToFolderById: vi.fn(),
  shareWithClient: vi.fn(), isDriveConnected: vi.fn(), formatPhysicalRASFileName: vi.fn(),
}));
vi.mock("../lib/pdf-signer", () => ({
  generateProtocolDocumentPdf: vi.fn(), generatePhysicalRASPdf: vi.fn(), getCertInfo: vi.fn(),
}));
vi.mock("../lib/pdf-carta-tratamento", () => ({
  generateProtocolLetterPdf: vi.fn(), buildCartaTratamentoDto: vi.fn(),
}));
vi.mock("../lib/prescription-signing", () => ({ withLoggedDoctorCertificate: vi.fn(), resolveProtocolDoctor: vi.fn() }));
vi.mock("../lib/assinatura/service", () => ({ enviarAssinatura: vi.fn() }));
vi.mock("../lib/cadernos-resolver", () => ({ resolverCodigosCadernos: vi.fn() }));
vi.mock("../lib/ras-fap-alert", () => ({ notifySlackRasFapFailure: vi.fn() }));
vi.mock("../lib/google-gmail", () => ({ isGmailConnected: vi.fn(async () => true) }));
vi.mock("../lib/email-service", () => ({
  sendProtocolEmail: vi.fn(), sendCartaTratamentoEmail: vi.fn(),
  sendProtocolOnboardingEmail: vi.fn(async () => ({ success: true })),
}));
vi.mock("../lib/session-ics", () => ({ buildEventsForSessions: vi.fn(async () => []) }));
vi.mock("../lib/ics", () => ({ buildVCalendar: vi.fn() }));

import {
  agendaResourcesTable, agendaWindowsTable, agendaSettingsTable, agendaExceptionsTable,
  locationsTable, locationProfessionalsTable, professionalsTable, professionalEmpresasTable,
  empresasTable, sessionsTable, substanceApplicationsTable, clientsTable, protocolsTable,
  protocolItemsTable, substancesTable, clientPreferredAgendasTable,
  clientVisitPreferenceRevisionsTable, protocolEmissoesTable, paymentsTable,
} from "@workspace/db/schema";
import schedulingRouter from "../routes/protocol-scheduling";

let isolated: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const query = (text: string, values?: unknown[]) => isolated.pool.query(text, values);
const rows = async (text: string, values?: unknown[]) => (await query(text, values)).rows;

const app = express();
app.use(express.json());
app.use((r, _s, n) => { r.log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as any; n(); });
app.use("/api", schedulingRouter);
app.use((err: Error, _r: any, s: any, _n: any) => s.status(500).json({ error: err.message }));

const post = (path: string, body: unknown = {}) =>
  request(app).post(path).set("Authorization", "Bearer synthetic-session").send(body as object);

const MON1 = "2030-03-04";
const MON2 = "2030-03-11";
const NOW = "2030-03-01T12:00:00-03:00";
const IM = 1;
const IV = 2;
let nextProtocol = 500;
const originalSlackChannel = process.env.PADAXOR_SLACK_CHANNEL_ID;

async function newProtocol(
  items: { substanceId: number; total: number; interval?: number; startDate?: string }[],
) {
  const id = nextProtocol++;
  await query(
    `INSERT INTO protocols(id,client_id,professional_id,title,status,start_date,empresa_id,unit,service_type)
     VALUES($1,21,77,'Protocolo duplicata sintética','suggested',$2,5,'Local sintético A','clinic')`,
    [id, MON1],
  );
  for (const item of items) {
    await query(
      `INSERT INTO protocol_items(protocol_id,substance_id,dose,total_sessions,interval_days,start_date)
       VALUES($1,$2,$3,$4,$5,$6)`,
      [id, item.substanceId, `dose ${item.substanceId}`, item.total, item.interval ?? 7, item.startDate ?? MON1],
    );
  }
  return id;
}

beforeAll(async () => {
  isolated = await startIsolatedPostgres();
  state.database = drizzle(isolated.pool);
  for (const table of [
    agendaResourcesTable, agendaWindowsTable, agendaSettingsTable, agendaExceptionsTable,
    locationsTable, locationProfessionalsTable, professionalsTable, professionalEmpresasTable,
    empresasTable, sessionsTable, substanceApplicationsTable, clientsTable, protocolsTable,
    protocolItemsTable, substancesTable, clientPreferredAgendasTable,
    clientVisitPreferenceRevisionsTable, protocolEmissoesTable, paymentsTable,
  ]) {
    await query(createTableFromSchema(table));
  }
  await query(`
    CREATE UNIQUE INDEX substance_applications_session_substance_num_uidx
      ON substance_applications(session_id, substance_id, session_number);
    CREATE TABLE agenda_personal_owners(location_id INTEGER, empresa_id INTEGER, professional_id INTEGER);
    CREATE TABLE agenda_google_sync(enabled BOOLEAN, location_id INTEGER, last_success TIMESTAMPTZ, error TEXT);
    CREATE TABLE agenda_compromissos(id INTEGER, titulo TEXT, inicio TIMESTAMPTZ, fim TIMESTAMPTZ, dia_inteiro BOOLEAN,
      recorrencia TEXT, origem TEXT, location_id INTEGER, status TEXT, chave TEXT, google_calendar_id TEXT);
    CREATE TABLE protocolo_planos_pit_stop(id SERIAL PRIMARY KEY, protocol_id INTEGER, status TEXT);
    INSERT INTO empresas(id,nome,tipo,ativa,status) VALUES (5,'Clínica sintética','clinic',true,'ATIVO');
    INSERT INTO locations(id,name,empresa_id,active) VALUES (8,'Local sintético A',5,'true');
    INSERT INTO professionals(id,name,category,professional_type,active) VALUES (77,'Médico sintético','medico','medico',true);
    INSERT INTO agenda_resources(id,name,kind,modality,slot_minutes,location_id,professional_id,active) VALUES
      (1,'Enfermagem sintética','enfermagem','local',20,8,NULL,true),
      (6,'Agenda médica sintética','medico','local',60,8,77,true);
    INSERT INTO agenda_settings(id,block_minutes,trigger_percent,min_lead_hours) VALUES (1,120,60,24);
    INSERT INTO agenda_windows(resource_id,weekday,start_time,end_time,repeat_weeks,anchor_date,active) VALUES
      (1,1,'09:00','11:00',1,NULL,true),
      (1,3,'09:00','11:00',1,NULL,true);
    INSERT INTO clients(id,name,empresa_id,clinica_origem_empresa_id,agenda_enfermagem_padrao_id,agenda_medico_padrao_id)
      VALUES (21,'Cliente sintético 21',5,5,1,6);
    INSERT INTO substances(id,name,category,color,procedure_type,doctor_participation,duration_minutes,precise_duration_seconds) VALUES
      (${IM},'IM sintética','x','#000','im',false,3,150),
      (${IV},'IV sintética','x','#000','iv',false,30,1800);
  `);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
}, 60_000);

beforeEach(async () => {
  vi.clearAllMocks();
  await query(`DROP TRIGGER IF EXISTS synthetic_non_23505_error ON substance_applications`);
  await query(`TRUNCATE sessions, substance_applications, protocol_items, protocols RESTART IDENTITY`);
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  if (originalSlackChannel === undefined) {
    delete process.env.PADAXOR_SLACK_CHANNEL_ID;
  } else {
    process.env.PADAXOR_SLACK_CHANNEL_ID = originalSlackChannel;
  }
});

afterAll(async () => {
  vi.useRealTimers();
  state.database = null;
  if (isolated) await isolated.stop();
}, 60_000);

describe("POST /api/protocols/:id/scheduling/confirm — alerta e 409 em aplicação duplicada (23505)", () => {
  it("retorna 409 duplicate_application, envia alerta no Slack com canal configurado e reverte a transação (DISP)", async () => {
    process.env.PADAXOR_SLACK_CHANNEL_ID = "C_ALERT_CUSTOM";
    const protocolId = await newProtocol([{ substanceId: IM, total: 2 }]);

    const previewRes = await post(`/api/protocols/${protocolId}/scheduling/preview`, {});
    expect(previewRes.status, JSON.stringify(previewRes.body)).toBe(200);
    const fingerprint = previewRes.body.preview.fingerprint as string;

    // Pré-insere linha colidente para a próxima session_id (1 após RESTART IDENTITY),
    // mesma substância (IM) e session_number = 1.
    await query(
      `INSERT INTO substance_applications(session_id,substance_id,dose,session_number,total_sessions,status,availability)
       VALUES (1,$1,'dose 1',1,2,'pending','disp')`,
      [IM],
    );

    const confirmRes = await post(`/api/protocols/${protocolId}/scheduling/confirm`, { fingerprint });
    expect(confirmRes.status, JSON.stringify(confirmRes.body)).toBe(409);
    expect(confirmRes.body).toMatchObject({ code: "duplicate_application" });
    expect(String(confirmRes.body.error)).toContain("1");

    expect(slackMock.postSlackAlert).toHaveBeenCalledTimes(1);
    const [channel, message] = slackMock.postSlackAlert.mock.calls[0];
    expect(channel).toBe("C_ALERT_CUSTOM");
    expect(message).toContain(`#${protocolId}`);
    expect(message).toContain("#1");
    expect(message).toContain(String(IM));

    // Transação revertida: nenhuma sessão criada e protocolo continua 'suggested'.
    expect((await rows(`SELECT count(*)::int AS n FROM sessions`))[0].n).toBe(0);
    expect((await rows(`SELECT status FROM protocols WHERE id = $1`, [protocolId]))[0].status).toBe("suggested");
    expect((await rows(`SELECT count(*)::int AS n FROM substance_applications`))[0].n).toBe(1);
  });

  it("retorna 409 duplicate_application e usa o canal Slack padrão em duplicata PROX (session_number = 0)", async () => {
    delete process.env.PADAXOR_SLACK_CHANNEL_ID;
    // IM começa na segunda (MON1); IV começa 7 dias depois (MON2, fora da tolerância de ±4 dias)
    // -> na visita 1 (MON1), IV é gravada como PROX (session_number = 0).
    const protocolId = await newProtocol([
      { substanceId: IM, total: 2, startDate: MON1 },
      { substanceId: IV, total: 1, startDate: MON2 },
    ]);

    const previewRes = await post(`/api/protocols/${protocolId}/scheduling/preview`, {});
    expect(previewRes.status, JSON.stringify(previewRes.body)).toBe(200);
    const fingerprint = previewRes.body.preview.fingerprint as string;

    await query(
      `INSERT INTO substance_applications(session_id,substance_id,dose,session_number,total_sessions,status,availability)
       VALUES (1,$1,'dose 2',0,1,'pending','prox')`,
      [IV],
    );

    const confirmRes = await post(`/api/protocols/${protocolId}/scheduling/confirm`, { fingerprint });
    expect(confirmRes.status, JSON.stringify(confirmRes.body)).toBe(409);
    expect(confirmRes.body).toMatchObject({ code: "duplicate_application" });

    expect(slackMock.postSlackAlert).toHaveBeenCalledTimes(1);
    const [channel, message] = slackMock.postSlackAlert.mock.calls[0];
    expect(channel).toBe("C0BLW5S7GQL");
    expect(message).toContain(`#${protocolId}`);
    expect(message).toContain("#1");
    expect(message).toContain(String(IV));

    expect((await rows(`SELECT count(*)::int AS n FROM sessions`))[0].n).toBe(0);
    expect((await rows(`SELECT status FROM protocols WHERE id = $1`, [protocolId]))[0].status).toBe("suggested");
  });

  it("não mascara erros de banco diferentes de 23505 como 409 nem dispara alerta de duplicata", async () => {
    const protocolId = await newProtocol([{ substanceId: IM, total: 1 }]);
    const previewRes = await post(`/api/protocols/${protocolId}/scheduling/preview`, {});
    expect(previewRes.status, JSON.stringify(previewRes.body)).toBe(200);
    const fingerprint = previewRes.body.preview.fingerprint as string;

    await query(`
      CREATE OR REPLACE FUNCTION synthetic_non_23505_error_fn() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'synthetic non-unique failure'; END $$;
      CREATE TRIGGER synthetic_non_23505_error
        BEFORE INSERT ON substance_applications
        FOR EACH ROW EXECUTE FUNCTION synthetic_non_23505_error_fn();
    `);

    const confirmRes = await post(`/api/protocols/${protocolId}/scheduling/confirm`, { fingerprint });
    expect(confirmRes.status).toBe(500);
    expect(slackMock.postSlackAlert).not.toHaveBeenCalled();
    expect((await rows(`SELECT count(*)::int AS n FROM sessions`))[0].n).toBe(0);
    expect((await rows(`SELECT status FROM protocols WHERE id = $1`, [protocolId]))[0].status).toBe("suggested");
  });
});
